import { Buffer } from "node:buffer";

export function decodeWav(bytes) {
  if (!Buffer.isBuffer(bytes)) throw new TypeError("expected a Buffer");
  const tag = (pos) => bytes.toString("latin1", pos, pos + 4);
  if (bytes.length < 12 || tag(0) !== "RIFF" || tag(8) !== "WAVE") throw new Error("expected a RIFF/WAVE file");
  const end = bytes.readUInt32LE(4) + 8;
  if (end > bytes.length || end < 12) throw new Error("invalid RIFF length");
  let format;
  let data;
  for (let pos = 12; pos < end;) {
    if (pos + 8 > end) throw new Error("incomplete WAV chunk header");
    const type = tag(pos);
    const length = bytes.readUInt32LE(pos + 4);
    const start = pos + 8;
    const next = start + length + (length % 2);
    if (next > end) throw new Error("incomplete WAV chunk");
    if (type === "fmt ") {
      if (format || length < 16) throw new Error("invalid WAV format chunk");
      format = {
        codec: bytes.readUInt16LE(start), channels: bytes.readUInt16LE(start + 2),
        sampleRate: bytes.readUInt32LE(start + 4), block: bytes.readUInt16LE(start + 12), bits: bytes.readUInt16LE(start + 14),
      };
    } else if (type === "data") {
      if (data) throw new Error("multiple WAV data chunks are unsupported");
      data = bytes.subarray(start, start + length);
    }
    pos = next;
  }
  if (!format || !data) throw new Error("missing WAV format or data chunk");
  const { codec, channels, bits, sampleRate, block } = format;
  const pcm = codec === 1 && [8, 16, 24, 32].includes(bits);
  if (!pcm && !(codec === 3 && bits === 32)) throw new Error("expected integer PCM or float32 WAV");
  const width = bits / 8;
  if (!channels || block !== channels * width || data.length % block !== 0) throw new Error("invalid PCM frame alignment");
  if (sampleRate < 2000 || sampleRate > 192000) throw new Error("unsupported WAV sample rate");

  const samples = new Float32Array(data.length / block);
  const scale = 2 ** (bits - 1);
  for (let frame = 0; frame < samples.length; frame++) {
    let sum = 0;
    for (let channel = 0; channel < channels; channel++) {
      const offset = frame * block + channel * width;
      let value;
      if (codec === 3) value = data.readFloatLE(offset);
      else if (bits === 8) value = (data[offset] - 128) / 128;
      else value = data.readIntLE(offset, width) / scale;
      if (!Number.isFinite(value)) throw new Error("WAV contains a non-finite sample");
      sum += value;
    }
    samples[frame] = sum / channels;
  }
  return { samples, sampleRate };
}
