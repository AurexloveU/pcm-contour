import { exampleWav, sequence } from "./tones.mjs";
import { decodeWav } from "../src/wav.mjs";
import { analyze } from "../src/contour.mjs";

const { samples, sampleRate } = decodeWav(exampleWav());
const result = analyze(samples, sampleRate);
const output = process.argv.includes("--frames") ? { sequence, ...result } : result.summary;
console.log(JSON.stringify(output, null, 2));
