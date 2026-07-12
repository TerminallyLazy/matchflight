import { resolve } from "node:path";
import { writeStaticDemoBundle } from "./static-demo.js";

const inputPath = resolve(process.argv[2] ?? "fixtures/correction-goal.ndjson");

await writeStaticDemoBundle(inputPath, resolve("public"));
console.log("Generated deterministic MatchFlight public bundle in public/");
