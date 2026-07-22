export function resolveServeBinding(
  args: readonly string[],
  environment: Readonly<Record<string, string | undefined>>,
): { host: string; port: number } {
  const valueAfter = (flag: string): string | undefined => {
    const index = args.indexOf(flag);
    return index === -1 ? undefined : args[index + 1];
  };
  const host = valueAfter("--host") ?? environment.HOST ?? "127.0.0.1";
  const port = Number(valueAfter("--port") ?? environment.PORT ?? "4174");
  if (!Number.isInteger(port) || port < 1 || port > 65_535) {
    throw new Error("port must be 1-65535");
  }
  return { host, port };
}

export function resolveOptionalBoolean(
  value: string | undefined,
  name: string,
): boolean {
  if (value === undefined || value === "") return false;
  if (value === "true") return true;
  if (value === "false") return false;
  throw new Error(`${name} must be true or false`);
}
