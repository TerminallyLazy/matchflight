import { randomUUID } from "node:crypto";
import { access, copyFile, mkdir, rename, rm } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

export const files = [
  [
    "node_modules/@fontsource/b612/files/b612-latin-400-normal.woff2",
    "public/fonts/B612-Regular.woff2",
  ],
  [
    "node_modules/@fontsource/b612/files/b612-latin-700-normal.woff2",
    "public/fonts/B612-Bold.woff2",
  ],
  [
    "node_modules/@fontsource/ibm-plex-mono/files/ibm-plex-mono-latin-400-normal.woff2",
    "public/fonts/IBMPlexMono-Regular.woff2",
  ],
  ["node_modules/@fontsource/b612/LICENSE", "public/fonts/LICENSE-B612.txt"],
  [
    "node_modules/@fontsource/ibm-plex-mono/LICENSE",
    "public/fonts/LICENSE-IBM-Plex-Mono.txt",
  ],
];

const repositoryRoot = fileURLToPath(new URL("../", import.meta.url));

export async function copyPublicFonts(root = repositoryRoot) {
  await Promise.all(files.map(([source]) => access(resolve(root, source))));

  for (const [source, destination] of files) {
    const sourcePath = resolve(root, source);
    const destinationPath = resolve(root, destination);
    const temporaryPath = `${destinationPath}.${process.pid}.${randomUUID()}.tmp`;

    await mkdir(dirname(destinationPath), { recursive: true });
    try {
      await copyFile(sourcePath, temporaryPath);
      await rename(temporaryPath, destinationPath);
    } finally {
      await rm(temporaryPath, { force: true });
    }
  }
}

const invokedPath = process.argv[1];
if (
  invokedPath !== undefined &&
  import.meta.url === pathToFileURL(resolve(invokedPath)).href
) {
  await copyPublicFonts();
}
