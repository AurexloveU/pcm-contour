import { readFile } from "node:fs/promises";
import { analyze } from "./src/contour.mjs";
import { decodeWav } from "./src/wav.mjs";

const [file, flag, ...extra] = process.argv.slice(2);
if (!file || file.startsWith("--") || (flag && flag !== "--summary") || extra.length) {
  console.error("Usage: node cli.mjs FILE.wav [--summary]");
  process.exitCode = 2;
} else {
  try {
    const { samples, sampleRate } = decodeWav(await readFile(file));
    const result = analyze(samples, sampleRate);
    console.log(JSON.stringify(flag ? result.summary : result, null, 2));
  } catch (error) {
    console.error(error.message);
    process.exitCode = 2;
  }
}
