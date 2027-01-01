import { createHash } from "node:crypto";
import { lstat, readFile, readdir } from "node:fs/promises";
import { dirname, join, posix, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const PUBLIC_SURFACE_ALLOWLIST = [
  ".nojekyll",
  ".well-known/matchflight-agent.json",
  "app.js",
  "artifacts/correction-receipt.json",
  "artifacts/correction-report.json",
  "assets/landing/hero.webm",
  "assets/landing/hero.webp",
  "assets/landing/matchflight.svg",
  "assets/landing/relays.webp",
  "contract.js",
  "demo-sequence.json",
  "demo-sequence.json.sha256",
  "fixtures/correction-goal.ndjson",
  "fonts/B612-Bold.woff2",
  "fonts/B612-Regular.woff2",
  "fonts/IBMPlexMono-Regular.woff2",
  "fonts/LICENSE-B612.txt",
  "fonts/LICENSE-IBM-Plex-Mono.txt",
  "health",
  "index.html",
  "llms.txt",
  "styles.css",
].sort();
const PUBLIC_SURFACE_HASHES = JSON.parse(
  await readFile(new URL("./public-surface-hashes.json", import.meta.url), "utf8"),
);

const ALLOWED_DIRECTORIES = new Set(
  PUBLIC_SURFACE_ALLOWLIST.flatMap((relativePath) => {
    const directories = [];
    let directory = posix.dirname(relativePath);
    while (directory !== ".") {
      directories.push(directory);
      directory = posix.dirname(directory);
    }
    return directories;
  }),
);

const CREDENTIAL_NAMES = [
  "TXLINE_GUEST_JWT",
  "TXLINE_API_TOKEN",
  "MATCHFLIGHT_WRITE_TOKEN",
];
const CREDENTIAL_NAME_PATTERN = new RegExp(CREDENTIAL_NAMES.join("|"), "i");
const POSIX_ABSOLUTE_PATH_PATTERN =
  /(?:^|[\s"'`(=:,\[>])\/(?!\/)(?=(?:[A-Za-z\d._~-]|[^\x00-\x7f\s]))[^\s"'`<>)\]},;]*/m;
const WINDOWS_OR_FILE_PATH_PATTERN =
  /(?:(?:^|[\s"'`(=>])(?:[A-Za-z]:[\\/]|\\\\[^\\/\s]+[\\/][^\\/\s]+)|\bfile:(?:\/\/)?(?:\/|[A-Za-z]:[\\/]))/im;
const HTTP_URL_PATTERN = /\bhttps?:\/\/[^\s"'`<>\\]+/gi;
const REVIEWED_ROOT_PATHS = [
  "/api/scores/stream",
  "/api/scores/historical/{fixtureId}",
  "/api/scores/stat-validation",
];
const REVIEWED_FAVICON =
  "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 944 944' role='img' aria-label='MatchFlight'%3E %3Cg transform='translate(-154 -150)'%3E %3Cpath fill='%23ff5016' fill-rule='evenodd' d='M156 555C186 329 382 157 627 157C854 157 1040 317 1081 531Q1127 624 1061 715C1017 926 837 1086 611 1086C493 1086 383 1043 300 962C472 994 647 894 764 776C891 650 997 623 1058 683C1024 569 873 540 722 628C659 667 595 687 496 692C370 699 258 693 159 683Q156 666 154 634C327 663 575 641 704 584C493 610 291 598 156 555Z M810 485a52 52 0 1 0 104 0a52 52 0 1 0 -104 0Z M177 763Q395 766 631 714C531 797 358 857 230 873Q196 827 177 763Z'/%3E %3C/g%3E %3C/svg%3E";
const REVIEWED_HTML_LOADS = ["brand", "favicon", "hero-motion", "hero-poster", "module-script", "relay-atlas", "stylesheet"];
const REVIEWED_FONT_LOADS = [
  "./fonts/B612-Bold.woff2",
  "./fonts/B612-Regular.woff2",
  "./fonts/IBMPlexMono-Regular.woff2",
].sort();

const HTML_AUTOMATIC_ATTRIBUTES = new Map([
  ["audio", ["src"]],
  ["embed", ["src"]],
  ["iframe", ["src"]],
  ["img", ["src", "srcset"]],
  ["input", ["src"]],
  ["link", ["href"]],
  ["object", ["data"]],
  ["script", ["src"]],
  ["source", ["src", "srcset"]],
  ["track", ["src"]],
  ["video", ["src", "poster"]],
]);
const FORBIDDEN_BROWSER_NETWORK_CAPABILITIES = new Set([
  "eventsource",
  "sendbeacon",
  "sharedworker",
  "websocket",
  "worker",
  "xmlhttprequest",
]);
const DOM_RESOURCE_PROPERTIES = new Set([
  "action",
  "data",
  "formaction",
  "href",
  "poster",
  "src",
  "srcset",
]);
const DYNAMIC_RESOURCE_ELEMENTS = new Set([
  ...HTML_AUTOMATIC_ATTRIBUTES.keys(),
  "form",
  "image",
  "use",
]);

function surfaceError(message, relativePath) {
  return new Error(`${message} in ${relativePath}`);
}

function tokenizeSource(text, { lineComments, hyphenIdentifiers = false }) {
  const tokens = [];
  let cursor = 0;

  while (cursor < text.length) {
    const character = text[cursor];
    if (/\s/.test(character)) {
      cursor += 1;
      continue;
    }
    if (character === "/" && text[cursor + 1] === "*") {
      const end = text.indexOf("*/", cursor + 2);
      cursor = end === -1 ? text.length : end + 2;
      continue;
    }
    if (lineComments && character === "/" && text[cursor + 1] === "/") {
      const end = text.indexOf("\n", cursor + 2);
      cursor = end === -1 ? text.length : end + 1;
      continue;
    }
    if (character === '"' || character === "'" || character === "`") {
      const quote = character;
      const start = cursor;
      let value = "";
      let isStatic = true;
      cursor += 1;
      while (cursor < text.length && text[cursor] !== quote) {
        if (text[cursor] === "\\") {
          isStatic = false;
          cursor += Math.min(2, text.length - cursor);
          continue;
        }
        if (quote === "`" && text[cursor] === "$" && text[cursor + 1] === "{") {
          isStatic = false;
        }
        value += text[cursor];
        cursor += 1;
      }
      if (cursor >= text.length) {
        isStatic = false;
      } else {
        cursor += 1;
      }
      tokens.push({
        type: "string",
        value,
        static: isStatic,
        raw: text.slice(start, cursor),
      });
      continue;
    }
    const identifierPattern = hyphenIdentifiers
      ? /[A-Za-z_$-][A-Za-z\d_$-]*/y
      : /[A-Za-z_$][A-Za-z\d_$]*/y;
    identifierPattern.lastIndex = cursor;
    const identifier = identifierPattern.exec(text);
    if (identifier) {
      tokens.push({
        type: "identifier",
        value: identifier[0],
        static: true,
        raw: identifier[0],
      });
      cursor = identifierPattern.lastIndex;
      continue;
    }
    if (text.startsWith("?.", cursor)) {
      tokens.push({ type: "punctuation", value: "?.", static: true, raw: "?." });
      cursor += 2;
      continue;
    }
    tokens.push({
      type: "punctuation",
      value: character,
      static: true,
      raw: character,
    });
    cursor += 1;
  }

  return tokens;
}

function automaticTargetError(relativePath) {
  throw surfaceError(
    "public text contains an external or unverifiable automatic resource target",
    relativePath,
  );
}

function assertSelfTarget(target, relativePath, { allowData = false } = {}) {
  const normalized = target.trim();
  if (allowData && normalized.toLowerCase().startsWith("data:")) {
    return;
  }
  if (
    normalized.length === 0 ||
    normalized.startsWith("//") ||
    normalized.startsWith("\\") ||
    normalized.includes("\\") ||
    /^[A-Za-z][A-Za-z\d+.-]*:/.test(normalized)
  ) {
    automaticTargetError(relativePath);
  }
}

function assertFetchCall(tokens, openIndex, relativePath) {
  const target = tokens[openIndex + 1];
  const delimiter = tokens[openIndex + 2]?.value;
  if (
    target?.type !== "string" ||
    !target.static ||
    (delimiter !== "," && delimiter !== ")")
  ) {
    throw surfaceError(
      "public text contains an external or unverifiable fetch target",
      relativePath,
    );
  }
  try {
    assertSelfTarget(target.value, relativePath);
  } catch {
    throw surfaceError(
      "public text contains an external or unverifiable fetch target",
      relativePath,
    );
  }
}

function staticStringExpression(tokens, start, end) {
  let value = "";
  let expectString = true;
  for (let index = start; index < end; index += 1) {
    const token = tokens[index];
    if (expectString) {
      if (token?.type !== "string" || !token.static) {
        return null;
      }
      value += token.value;
    } else if (token?.value !== "+") {
      return null;
    }
    expectString = !expectString;
  }
  return expectString ? null : value;
}

function bracketExpression(tokens, openIndex) {
  let depth = 1;
  for (let index = openIndex + 1; index < tokens.length; index += 1) {
    if (tokens[index]?.value === "[") {
      depth += 1;
    } else if (tokens[index]?.value === "]") {
      depth -= 1;
      if (depth === 0) {
        return {
          closeIndex: index,
          value: staticStringExpression(tokens, openIndex + 1, index),
        };
      }
    }
  }
  return null;
}

function assignmentAt(tokens, index) {
  const compoundOperators = [
    [">", ">", ">", "="],
    ["*", "*", "="],
    ["<", "<", "="],
    [">", ">", "="],
    ["&", "&", "="],
    ["|", "|", "="],
    ["?", "?", "="],
    ["+", "="],
    ["-", "="],
    ["*", "="],
    ["/", "="],
    ["%", "="],
    ["&", "="],
    ["^", "="],
    ["|", "="],
  ];
  for (const operator of compoundOperators) {
    if (operator.every((value, offset) => tokens[index + offset]?.value === value)) {
      return { compound: true, valueIndex: index + operator.length };
    }
  }
  if (tokens[index]?.value === "=" && tokens[index + 1]?.value !== "=") {
    return { compound: false, valueIndex: index + 1 };
  }
  return null;
}

function callArgumentRanges(tokens, openIndex) {
  const ranges = [];
  let start = openIndex + 1;
  let parentheses = 1;
  let brackets = 0;
  let braces = 0;

  for (let index = openIndex + 1; index < tokens.length; index += 1) {
    const value = tokens[index]?.value;
    if (value === "(") parentheses += 1;
    else if (value === ")") parentheses -= 1;
    else if (value === "[") brackets += 1;
    else if (value === "]") brackets -= 1;
    else if (value === "{") braces += 1;
    else if (value === "}") braces -= 1;

    if (parentheses === 0) {
      ranges.push([start, index]);
      return ranges;
    }
    if (
      value === "," &&
      parentheses === 1 &&
      brackets === 0 &&
      braces === 0
    ) {
      ranges.push([start, index]);
      start = index + 1;
    }
  }
  return null;
}

function staticCallArgument(tokens, openIndex, argumentIndex) {
  const ranges = callArgumentRanges(tokens, openIndex);
  const range = ranges?.[argumentIndex];
  return range ? staticStringExpression(tokens, range[0], range[1]) : null;
}

function computedMemberBase(tokens, openIndex) {
  const previous = tokens[openIndex - 1];
  return (
    (previous?.type === "identifier" &&
      !["const", "let", "var"].includes(previous.value)) ||
    previous?.value === ")" ||
    previous?.value === "]"
  );
}

function assertNoBrowserNetworkCapability(tokens, index, relativePath) {
  const token = tokens[index];
  if (token?.type === "identifier" && token.value === "import") {
    if (tokens[index + 1]?.value === "(") {
      throw surfaceError(
        "public text contains a forbidden browser network capability",
        relativePath,
      );
    }
    return;
  }

  if (token?.value === "[") {
    const expression = bracketExpression(tokens, index);
    if (
      expression?.value !== null &&
      FORBIDDEN_BROWSER_NETWORK_CAPABILITIES.has(expression.value.toLowerCase())
    ) {
      throw surfaceError(
        "public text contains a forbidden browser network capability",
        relativePath,
      );
    }
  }

  const isIdentifier = token?.type === "identifier";
  const isComputedProperty =
    token?.type === "string" &&
    token.static &&
    tokens[index - 1]?.value === "[" &&
    tokens[index + 1]?.value === "]";
  if (
    (isIdentifier || isComputedProperty) &&
    FORBIDDEN_BROWSER_NETWORK_CAPABILITIES.has(token.value.toLowerCase())
  ) {
    throw surfaceError(
      "public text contains a forbidden browser network capability",
      relativePath,
    );
  }
}

function assertNoDomMutationMetaprogramming(tokens, index, relativePath) {
  const method = tokens[index];
  if (
    method?.type !== "identifier" ||
    tokens[index - 1]?.value !== "." ||
    tokens[index + 1]?.value !== "("
  ) {
    return;
  }
  const base = tokens[index - 2];
  const forbidden =
    (base?.value === "Object" &&
      ["assign", "defineProperties", "defineProperty"].includes(method.value)) ||
    (base?.value === "Reflect" && ["defineProperty", "set"].includes(method.value));
  if (forbidden) {
    throw surfaceError("public text contains a forbidden DOM resource sink", relativePath);
  }
}

function assertNoDomResourcePropertyAssignment(tokens, index, relativePath) {
  const token = tokens[index];
  if (
    token?.type === "identifier" &&
    DOM_RESOURCE_PROPERTIES.has(token.value.toLowerCase()) &&
    [".", "?."].includes(tokens[index - 1]?.value) &&
    assignmentAt(tokens, index + 1)
  ) {
    throw surfaceError("public text contains a forbidden DOM resource sink", relativePath);
  }

  if (token?.value !== "[") return;
  const expression = bracketExpression(tokens, index);
  if (!expression || !computedMemberBase(tokens, index)) return;
  const assignment = assignmentAt(tokens, expression.closeIndex + 1);
  if (
    assignment &&
    (expression.value === null ||
      DOM_RESOURCE_PROPERTIES.has(expression.value.toLowerCase()))
  ) {
    throw surfaceError("public text contains a forbidden DOM resource sink", relativePath);
  }
}

function assertNoDomResourceAttributeCall(tokens, index, relativePath) {
  const method = tokens[index];
  if (
    method?.type !== "identifier" ||
    !["setattribute", "setattributens"].includes(method.value.toLowerCase()) ||
    ![".", "?."].includes(tokens[index - 1]?.value) ||
    tokens[index + 1]?.value !== "("
  ) {
    return;
  }
  const attributeIndex = method.value.toLowerCase() === "setattributens" ? 1 : 0;
  const attribute = staticCallArgument(tokens, index + 1, attributeIndex);
  if (attribute !== null && DOM_RESOURCE_PROPERTIES.has(attribute.toLowerCase())) {
    throw surfaceError("public text contains a forbidden DOM resource sink", relativePath);
  }
}

function assertNoDynamicResourceElement(tokens, index, relativePath) {
  const method = tokens[index];
  if (method?.value === "[") {
    const expression = bracketExpression(tokens, index);
    if (
      expression?.value?.toLowerCase() === "createelement" &&
      tokens[expression.closeIndex + 1]?.value === "("
    ) {
      const name = staticCallArgument(tokens, expression.closeIndex + 1, 0);
      if (name === null || DYNAMIC_RESOURCE_ELEMENTS.has(name.toLowerCase())) {
        throw surfaceError(
          "public text contains dynamic creation of a resource-loading element",
          relativePath,
        );
      }
    }
    return;
  }
  if (
    method?.type !== "identifier" ||
    !["createelement", "createelementns"].includes(method.value.toLowerCase()) ||
    tokens[index + 1]?.value !== "("
  ) {
    return;
  }
  const nameIndex = method.value.toLowerCase() === "createelementns" ? 1 : 0;
  const name = staticCallArgument(tokens, index + 1, nameIndex);
  const unverifiableHtmlName =
    method.value.toLowerCase() === "createelement" && name === null;
  if (
    unverifiableHtmlName ||
    (name !== null && DYNAMIC_RESOURCE_ELEMENTS.has(name.toLowerCase()))
  ) {
    throw surfaceError(
      "public text contains dynamic creation of a resource-loading element",
      relativePath,
    );
  }
}

function methodCheck(tokens, index) {
  const token = tokens[index];
  const tokenIsMethod =
    (token?.type === "identifier" || (token?.type === "string" && token.static)) &&
    token.value.toLowerCase() === "method";

  if (tokenIsMethod && tokens[index + 1]?.value === ":") {
    return { context: "property", valueIndex: index + 2, unverifiableKey: false };
  }
  const directAssignment =
    tokenIsMethod && tokens[index - 1]?.value === "."
      ? assignmentAt(tokens, index + 1)
      : null;
  if (directAssignment) {
    return {
      context: "assignment",
      valueIndex: directAssignment.valueIndex,
      unverifiableAssignment: directAssignment.compound,
      unverifiableKey: false,
    };
  }
  if (token?.value !== "[") {
    return null;
  }

  const expression = bracketExpression(tokens, index);
  if (!expression) {
    return null;
  }
  const delimiterIndex = expression.closeIndex + 1;
  const previous = tokens[index - 1];
  const objectProperty =
    tokens[delimiterIndex]?.value === ":" &&
    (previous?.value === "{" || previous?.value === ",");
  const memberBase =
    (previous?.type === "identifier" &&
      !["const", "let", "var"].includes(previous.value)) ||
    previous?.value === ")" ||
    previous?.value === "]";
  const computedAssignment = assignmentAt(tokens, delimiterIndex);
  const memberAssignment = computedAssignment !== null && memberBase;
  if (!objectProperty && !memberAssignment) {
    return null;
  }
  if (expression.value === null) {
    return {
      context: objectProperty ? "property" : "assignment",
      valueIndex: objectProperty
        ? delimiterIndex + 1
        : computedAssignment.valueIndex,
      unverifiableAssignment: memberAssignment && computedAssignment.compound,
      unverifiableKey: true,
    };
  }
  if (expression.value.toLowerCase() !== "method") {
    return null;
  }
  return {
    context: objectProperty ? "property" : "assignment",
    valueIndex: objectProperty
      ? delimiterIndex + 1
      : computedAssignment.valueIndex,
    unverifiableAssignment: memberAssignment && computedAssignment.compound,
    unverifiableKey: false,
  };
}

function assertReadOnlyMethod(tokens, check, relativePath) {
  if (check.unverifiableAssignment || check.unverifiableKey) {
    throw surfaceError("public text contains an unverifiable HTTP method", relativePath);
  }
  const value = tokens[check.valueIndex];
  if (value?.type !== "string" || !value.static) {
    throw surfaceError("public text contains an unverifiable HTTP method", relativePath);
  }
  const following = tokens[check.valueIndex + 1]?.value;
  const allowedDelimiter =
    check.context === "property"
      ? following === "," || following === "}"
      : following === undefined || following === ";" || following === "}";
  if (!allowedDelimiter) {
    throw surfaceError("public text contains an unverifiable HTTP method", relativePath);
  }
  if (value.value.toUpperCase() !== "GET" && value.value.toUpperCase() !== "HEAD") {
    throw surfaceError("public text contains a write HTTP method", relativePath);
  }
}

function scanJavaScript(text, relativePath) {
  const tokens = tokenizeSource(text, { lineComments: true });

  for (let index = 0; index < tokens.length; index += 1) {
    assertNoBrowserNetworkCapability(tokens, index, relativePath);
    assertNoDomResourcePropertyAssignment(tokens, index, relativePath);
    assertNoDomResourceAttributeCall(tokens, index, relativePath);
    assertNoDomMutationMetaprogramming(tokens, index, relativePath);
    assertNoDynamicResourceElement(tokens, index, relativePath);

    if (
      tokens[index]?.type === "identifier" &&
      tokens[index]?.value.toLowerCase() === "fetch"
    ) {
      const previous = tokens[index - 1]?.value;
      const directCall =
        tokens[index + 1]?.value === "(" &&
        previous !== "." &&
        previous !== "?." &&
        previous !== "function" &&
        previous !== "new";
      if (!directCall) {
        throw surfaceError("public text contains an indirect fetch reference", relativePath);
      }
      assertFetchCall(tokens, index + 1, relativePath);
    } else if (tokens[index]?.value === "[") {
      const expression = bracketExpression(tokens, index);
      const previous = tokens[index - 1];
      const globalBase =
        previous?.type === "identifier"
          ? previous.value
          : previous?.value === "?." && tokens[index - 2]?.type === "identifier"
            ? tokens[index - 2].value
            : null;
      if (["globalThis", "self", "window"].includes(globalBase)) {
        throw surfaceError(
          "public text contains an unverifiable global computed fetch reference",
          relativePath,
        );
      }
      if (expression?.value?.toLowerCase() === "fetch") {
        throw surfaceError("public text contains an indirect fetch reference", relativePath);
      }
    }

    const check = methodCheck(tokens, index);
    if (check) {
      assertReadOnlyMethod(tokens, check, relativePath);
    }
  }
}

function htmlAttribute(tagSource, attribute) {
  const pattern = new RegExp(
    `\\b${attribute}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`,
    "i",
  );
  const match = pattern.exec(tagSource);
  return match ? decodeHtmlEntities(match[1] ?? match[2] ?? match[3] ?? "") : null;
}

function decodeHtmlEntities(value) {
  const named = new Map([
    ["amp", "&"],
    ["apos", "'"],
    ["colon", ":"],
    ["gt", ">"],
    ["lt", "<"],
    ["nbsp", "\u00a0"],
    ["quot", '"'],
    ["sol", "/"],
  ]);
  return value.replace(
    /&(?:#(\d+)|#x([\da-f]+)|([a-z][\da-z]+));?/gi,
    (entity, decimal, hexadecimal, name) => {
      const codePoint = decimal
        ? Number.parseInt(decimal, 10)
        : hexadecimal
          ? Number.parseInt(hexadecimal, 16)
          : null;
      if (codePoint !== null) {
        try {
          return String.fromCodePoint(codePoint);
        } catch {
          return "\ufffd";
        }
      }
      return named.get(name.toLowerCase()) ?? entity;
    },
  );
}

function htmlTagStructure(tagSource) {
  let quote = null;
  return [...tagSource]
    .map((character) => {
      if (quote !== null) {
        if (character === quote) quote = null;
        return " ";
      }
      if (character === '"' || character === "'") {
        quote = character;
        return " ";
      }
      return character;
    })
    .join("");
}

function* htmlStartTags(text, relativePath) {
  let cursor = 0;
  while (cursor < text.length) {
    const start = text.indexOf("<", cursor);
    if (start === -1) return;

    let nameStart = start + 1;
    while (/\s/.test(text[nameStart] ?? "")) nameStart += 1;
    const name = /^[A-Za-z][\w-]*/.exec(text.slice(nameStart))?.[0];
    if (!name || !/[\s/>]/.test(text[nameStart + name.length] ?? "")) {
      cursor = start + 1;
      continue;
    }

    let quote = null;
    for (let end = nameStart + name.length; end < text.length; end += 1) {
      const character = text[end];
      if (quote !== null) {
        if (character === quote) quote = null;
        continue;
      }
      if (character === '"' || character === "'") {
        quote = character;
        continue;
      }
      if (character === ">") {
        yield {
          source: text.slice(start, end + 1),
          tagName: name.toLowerCase(),
        };
        cursor = end + 1;
        break;
      }
    }
    if (cursor <= start) {
      throw surfaceError(
        "public HTML contains an executable or unverifiable start tag",
        relativePath,
      );
    }
  }
}

function scanHtml(text, relativePath) {
  const withoutComments = text.replace(/<!--[\s\S]*?-->/g, " ");
  const loads = [];
  for (const { source, tagName } of htmlStartTags(withoutComments, relativePath)) {
    if (
      /\s(?:on[a-z\d_-]+|srcdoc|style)(?=\s|=|\/?>)/i.test(
        htmlTagStructure(source),
      )
    ) {
      throw surfaceError(
        "public HTML contains an executable or unverifiable context",
        relativePath,
      );
    }
    if (tagName === "base") {
      throw surfaceError("public HTML contains a base element", relativePath);
    }
    if (tagName === "style") {
      throw surfaceError(
        "public HTML contains an executable or unverifiable style context",
        relativePath,
      );
    }
    if (
      tagName === "meta" &&
      htmlAttribute(source, "http-equiv")?.trim().toLowerCase() === "refresh"
    ) {
      throw surfaceError("public HTML contains a forbidden meta refresh", relativePath);
    }
    if (tagName === "script") {
      const scriptSource = htmlAttribute(source, "src");
      const type = htmlAttribute(source, "type")?.trim().toLowerCase();
      if (scriptSource !== "./app.js" || type !== "module") {
        automaticTargetError(relativePath);
      }
      loads.push("module-script");
      continue;
    }
    if (tagName === "link") {
      const href = htmlAttribute(source, "href");
      const relation = htmlAttribute(source, "rel")?.trim().toLowerCase();
      if (relation === "stylesheet" && href === "./styles.css") {
        loads.push("stylesheet");
      } else if (relation === "icon" && href === REVIEWED_FAVICON) {
        loads.push("favicon");
      } else {
        automaticTargetError(relativePath);
      }
      continue;
    }

    const attributes = HTML_AUTOMATIC_ATTRIBUTES.get(tagName) ?? [];
    for (const attribute of attributes) {
      const value = htmlAttribute(source, attribute);
      if (tagName === "img" && attribute === "src" && value === "./assets/landing/matchflight.svg") {
        loads.push("brand");
      } else if (tagName === "img" && attribute === "src" && value === "./assets/landing/hero.webp") {
        loads.push("hero-poster");
      } else if (tagName === "img" && attribute === "src" && value === "./assets/landing/relays.webp") {
        loads.push("relay-atlas");
      } else if (tagName === "video" && attribute === "src" && value === "./assets/landing/hero.webm") {
        loads.push("hero-motion");
      } else if (value !== null) {
        automaticTargetError(relativePath);
      }
    }
    if (tagName === "form") {
      const method = htmlAttribute(source, "method");
      if (method !== null && !new Set(["GET", "HEAD"]).has(method.toUpperCase())) {
        throw surfaceError("public text contains a write HTTP method", relativePath);
      }
    }
  }
  if (loads.sort().join("\n") !== REVIEWED_HTML_LOADS.join("\n")) {
    throw surfaceError(
      "public HTML does not contain the exact reviewed automatic loads",
      relativePath,
    );
  }
}

function cssUrlTarget(tokens, urlIndex, relativePath) {
  if (tokens[urlIndex + 1]?.value !== "(") {
    return null;
  }
  let closeIndex = urlIndex + 2;
  while (closeIndex < tokens.length && tokens[closeIndex]?.value !== ")") {
    if (tokens[closeIndex]?.value === "(") {
      automaticTargetError(relativePath);
    }
    closeIndex += 1;
  }
  if (closeIndex >= tokens.length) {
    automaticTargetError(relativePath);
  }
  const content = tokens.slice(urlIndex + 2, closeIndex);
  const target =
    content.length === 1 && content[0]?.type === "string" && content[0]?.static
      ? content[0].value
      : content.map((token) => token.raw).join("");
  if (target.length === 0) {
    automaticTargetError(relativePath);
  }
  return { closeIndex, target };
}

function cssFontLoadError(relativePath) {
  throw surfaceError(
    "public CSS automatic resource target is outside the exact reviewed font loads",
    relativePath,
  );
}

function scanCss(text, relativePath) {
  const tokens = tokenizeSource(text, {
    lineComments: false,
    hyphenIdentifiers: true,
  });
  const fontLoads = [];
  for (let index = 0; index < tokens.length; index += 1) {
    if (
      tokens[index]?.value === "@" &&
      tokens[index + 1]?.type === "identifier" &&
      tokens[index + 1]?.value.toLowerCase() === "import"
    ) {
      throw surfaceError(
        "public CSS contains a forbidden CSS import automatic resource target",
        relativePath,
      );
    }
    if (
      tokens[index]?.type === "identifier" &&
      ["image-set", "-webkit-image-set"].includes(
        tokens[index]?.value.toLowerCase(),
      ) &&
      tokens[index + 1]?.value === "("
    ) {
      throw surfaceError("public CSS contains a forbidden image-set", relativePath);
    }
    if (
      tokens[index]?.type === "identifier" &&
      tokens[index]?.value.toLowerCase() === "url"
    ) {
      const result = cssUrlTarget(tokens, index, relativePath);
      if (result !== null) {
        if (!REVIEWED_FONT_LOADS.includes(result.target)) {
          cssFontLoadError(relativePath);
        }
        fontLoads.push(result.target);
        index = result.closeIndex;
      }
    }
  }
  if (fontLoads.sort().join("\n") !== REVIEWED_FONT_LOADS.join("\n")) {
    cssFontLoadError(relativePath);
  }
}

function maskReviewedPathContexts(text) {
  let masked = text.replace(HTTP_URL_PATTERN, (url) => " ".repeat(url.length));
  for (const route of REVIEWED_ROOT_PATHS) {
    const escaped = route.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const quotedRoute = new RegExp(`(["'\`])${escaped}\\1`, "g");
    masked = masked.replace(quotedRoute, (literal) => " ".repeat(literal.length));
  }
  return masked;
}

function scanTextAsset(text, relativePath) {
  const activeCredentialValues = CREDENTIAL_NAMES.map((name) => process.env[name]).filter(
    (value) => typeof value === "string" && value.length > 0,
  );
  if (
    CREDENTIAL_NAME_PATTERN.test(text) ||
    activeCredentialValues.some((value) => text.includes(value))
  ) {
    throw surfaceError("public text contains forbidden credential material", relativePath);
  }
  const browserText = relativePath.endsWith(".html") ? decodeHtmlEntities(text) : text;
  const pathText = maskReviewedPathContexts(browserText);
  if (
    POSIX_ABSOLUTE_PATH_PATTERN.test(pathText) ||
    WINDOWS_OR_FILE_PATH_PATTERN.test(pathText)
  ) {
    throw surfaceError("public text contains a machine-local path", relativePath);
  }
  if (relativePath.endsWith(".js")) {
    scanJavaScript(text, relativePath);
  } else if (relativePath.endsWith(".html")) {
    scanHtml(text, relativePath);
  } else if (relativePath.endsWith(".css")) {
    scanCss(text, relativePath);
  }
}

async function collectSurfaceFiles(root) {
  const files = [];

  async function walk(directory, relativeDirectory = "") {
    const entries = (await readdir(directory)).sort();
    for (const entry of entries) {
      const relativePath = relativeDirectory ? `${relativeDirectory}/${entry}` : entry;
      const absolutePath = join(directory, entry);
      const stats = await lstat(absolutePath);

      if (stats.isSymbolicLink()) {
        throw surfaceError("public surface contains a symlink", relativePath);
      }
      if (stats.isDirectory()) {
        if (!ALLOWED_DIRECTORIES.has(relativePath)) {
          throw surfaceError("public surface contains an unexpected directory", relativePath);
        }
        await walk(absolutePath, relativePath);
        continue;
      }
      if (!stats.isFile()) {
        throw surfaceError("public surface contains a non-file entry", relativePath);
      }
      files.push(relativePath);
    }
  }

  await walk(root);
  return files.sort();
}

export async function verifyPublicSurface(root) {
  const rootStats = await lstat(root);
  if (rootStats.isSymbolicLink()) {
    throw new Error("public root must not be a symlink");
  }
  if (!rootStats.isDirectory()) {
    throw new Error("public root must be a directory");
  }

  const files = await collectSurfaceFiles(root);
  const missingCount = PUBLIC_SURFACE_ALLOWLIST.filter((path) => !files.includes(path)).length;
  const unexpectedCount = files.filter((path) => !PUBLIC_SURFACE_ALLOWLIST.includes(path)).length;
  if (missingCount > 0 || unexpectedCount > 0) {
    throw new Error(
      `public surface does not match the exact allowlist (${missingCount} missing, ${unexpectedCount} unexpected)`,
    );
  }

  const manifestPaths = Object.keys(PUBLIC_SURFACE_HASHES).sort();
  if (manifestPaths.join("\n") !== PUBLIC_SURFACE_ALLOWLIST.join("\n")) {
    throw new Error("public surface hash manifest does not match the exact allowlist");
  }

  const assets = [];
  for (const relativePath of files) {
    const bytes = await readFile(join(root, ...relativePath.split("/")));
    assets.push({ bytes, relativePath });
    if (!/\.(?:woff2|webp|webm)$/.test(relativePath)) {
      scanTextAsset(bytes.toString("utf8"), relativePath);
    }
  }

  for (const { bytes, relativePath } of assets) {
    const actualHash = createHash("sha256").update(bytes).digest("hex");
    if (actualHash !== PUBLIC_SURFACE_HASHES[relativePath]) {
      throw surfaceError("public bytes do not match the reviewed byte hash", relativePath);
    }
  }

  return [...PUBLIC_SURFACE_ALLOWLIST];
}

const invokedPath = process.argv[1] ? resolve(process.argv[1]) : null;
if (invokedPath === fileURLToPath(import.meta.url)) {
  try {
    const arguments_ = process.argv.slice(2);
    if (arguments_.length > 1) {
      throw new Error("usage: verify-public-surface.mjs [root]");
    }
    const publicRoot = arguments_[0]
      ? resolve(arguments_[0])
      : fileURLToPath(new URL("../public/", import.meta.url));
    const files = await verifyPublicSurface(publicRoot);
    process.stdout.write(`${files.join("\n")}\n`);
  } catch (error) {
    process.stderr.write(
      `${error instanceof Error ? error.message : "public surface verification failed"}\n`,
    );
    process.exitCode = 1;
  }
}
