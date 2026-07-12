import { readFile, writeFile, mkdir } from "node:fs/promises";
import { dirname } from "node:path";
import type { MatchFlightReport } from "./contracts.js";

export function parseNdjson(input: string): unknown[] {
  return input
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line, index) => {
      try {
        return JSON.parse(line) as unknown;
      } catch (error) {
        throw new Error(`Invalid NDJSON on line ${index + 1}: ${error instanceof Error ? error.message : String(error)}`);
      }
    });
}

export async function readNdjson(path: string): Promise<unknown[]> {
  return parseNdjson(await readFile(path, "utf8"));
}

export async function writeReport(path: string, report: MatchFlightReport): Promise<void> {
  await mkdir(dirname(path), { recursive: true });
  await writeFile(path, `${JSON.stringify(report, null, 2)}\n`, "utf8");
}
