import { pathToFileURL } from "node:url";

export const sequence = [
  { until: 0.8, hz: 220, amplitude: 0.45 },
  { until: 1.2, hz: 0, amplitude: 0 },
  { until: 2.0, hz: 330, amplitude: 0.26 },
  { until: 2.8, hz: 440, amplitude: 0.38 },
];

export function exampleWav(sampleRate = 8000) {
  const count = Math.round(sequence.at(-1).until * sampleRate);
  const bytes = Buffer.alloc(44 + count * 2);
  bytes.write("RIFF", 0);
  bytes.writeUInt32LE(bytes.length - 8, 4);
  bytes.write("WAVEfmt ", 8);
  bytes.writeUInt32LE(16, 16);
  bytes.writeUInt16LE(1, 20);
  bytes.writeUInt16LE(1, 22);
  bytes.writeUInt32LE(sampleRate, 24);
  bytes.writeUInt32LE(sampleRate * 2, 28);
  bytes.writeUInt16LE(2, 32);
  bytes.writeUInt16LE(16, 34);
  bytes.write("data", 36);
  bytes.writeUInt32LE(count * 2, 40);
  let phase = 0;
  for (let i = 0; i < count; i++) {
    const part = sequence.find((row) => i / sampleRate < row.until);
    const value = part.amplitude * (Math.sin(phase) + 0.18 * Math.sin(2 * phase));
    bytes.writeInt16LE(Math.round(32767 * value), 44 + 2 * i);
    phase += 2 * Math.PI * part.hz / sampleRate;
  }
  return bytes;
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  process.stdout.write(exampleWav());
}
