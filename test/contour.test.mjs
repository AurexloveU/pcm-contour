import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { analyze } from "../src/contour.mjs";
import { decodeWav } from "../src/wav.mjs";
import { exampleWav, sequence } from "../examples/tones.mjs";

const { samples, sampleRate } = decodeWav(exampleWav());
const demo = analyze(samples, sampleRate);

test("tracks all three harmonic tones to within five cents in steady windows", () => {
  let start = 0;
  for (const part of sequence) {
    const interior = demo.frames.filter((f) => f.timeMs > start * 1000 + 42 && f.timeMs < part.until * 1000 - 42);
    assert.ok(interior.length > 4);
    for (const frame of interior) {
      if (part.hz) {
        assert.ok(frame.hz !== null);
        assert.ok(Math.abs(1200 * Math.log2(frame.hz / part.hz)) < 5);
        assert.ok(frame.correlation > 0.95);
      } else {
        assert.equal(frame.hz, null);
        assert.equal(frame.rms, 0);
      }
    }
    start = part.until;
  }
});

test("centers time on complete windows and includes unvoiced frames in the denominator", () => {
  assert.equal(demo.summary.frames, 69);
  assert.equal(demo.frames[0].timeMs, 40);
  assert.equal(demo.frames.at(-1).timeMs, 2760);
  const voiced = demo.frames.filter((f) => f.hz !== null);
  assert.equal(demo.summary.voicedFrames, voiced.length);
  assert.equal(demo.summary.voicedFraction, voiced.length / demo.frames.length);
  assert.ok(demo.summary.p10Hz <= demo.summary.medianHz && demo.summary.medianHz <= demo.summary.p90Hz);
});

test("DC offsets preserve pitch and constant input has no detected pitch", () => {
  const offset = analyze(Float32Array.from(samples, (v) => v + 0.22), sampleRate);
  assert.ok(Math.abs(offset.frames[3].hz - demo.frames[3].hz) < 0.01);
  const constant = analyze(new Float32Array(2000).fill(0.25), sampleRate);
  assert.equal(constant.summary.voicedFrames, 0);
  assert.equal(constant.summary.medianHz, null);
});

test("seeded noise and quiet tones are gated", () => {
  let state = 123456789;
  const noise = Float32Array.from({ length: 4000 }, () => {
    state = (Math.imul(1664525, state) + 1013904223) >>> 0;
    return state / 2147483648 - 1;
  });
  assert.equal(analyze(noise, sampleRate).summary.voicedFrames, 0);
  assert.equal(analyze(Float32Array.from(samples, (v) => v * 0.001), sampleRate).summary.voicedFrames, 0);
});

test("reports short inputs and rejects impossible timing or pitch ranges", () => {
  assert.deepEqual(analyze(new Float32Array(20), sampleRate).frames, []);
  assert.throws(() => analyze(samples, sampleRate, { windowMs: 10, hopMs: 10 }), /window/);
  assert.throws(() => analyze(samples, sampleRate, { maxHz: 5000 }), /invalid/);
});

function stereoWav(codec, bits) {
  const width = bits / 8;
  const data = Buffer.alloc(2 * width);
  const values = [-0.5, 0.25];
  values.forEach((value, index) => {
    const offset = index * width;
    if (codec === 3) data.writeFloatLE(value, offset);
    else if (bits === 8) data.writeUInt8(128 + value * 128, offset);
    else data.writeIntLE(value * 2 ** (bits - 1), offset, width);
  });
  const header = Buffer.from(exampleWav().subarray(0, 44));
  header.writeUInt32LE(36 + data.length, 4);
  header.writeUInt16LE(codec, 20);
  header.writeUInt16LE(2, 22);
  header.writeUInt32LE(sampleRate * 2 * width, 28);
  header.writeUInt16LE(2 * width, 32);
  header.writeUInt16LE(bits, 34);
  header.writeUInt32LE(data.length, 40);
  return Buffer.concat([header, data]);
}

test("decodes integer and IEEE float PCM, averaging corresponding stereo samples", () => {
  for (const [codec, bits] of [[1, 8], [1, 16], [1, 24], [1, 32], [3, 32]]) {
    const one = decodeWav(stereoWav(codec, bits));
    assert.equal(one.sampleRate, 8000);
    assert.deepEqual(Array.from(one.samples), [-0.125]);
  }
});

test("skips padded metadata and rejects truncated or compressed files", () => {
  const normal = exampleWav();
  const junk = Buffer.from([74, 85, 78, 75, 1, 0, 0, 0, 99, 0]);
  const padded = Buffer.concat([normal.subarray(0, 36), junk, normal.subarray(36)]);
  padded.writeUInt32LE(padded.length - 8, 4);
  assert.deepEqual(decodeWav(padded).samples, samples);
  assert.throws(() => decodeWav(normal.subarray(0, -2)), /length/);
  const compressed = Buffer.from(normal);
  compressed.writeUInt16LE(7, 20);
  assert.throws(() => decodeWav(compressed), /PCM/);
});

test("the file CLI reports the same values as the library", (t) => {
  const dir = mkdtempSync(join(tmpdir(), "pcm-test-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const path = join(dir, "example.wav");
  writeFileSync(path, exampleWav());
  const cli = fileURLToPath(new URL("../cli.mjs", import.meta.url));
  const run = spawnSync(process.execPath, [cli, path, "--summary"], { encoding: "utf8" });
  assert.equal(run.status, 0, run.stderr);
  assert.deepEqual(JSON.parse(run.stdout), demo.summary);
});
