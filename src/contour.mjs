// Frame-centered normalized autocorrelation for monophonic PCM.
function analyzeFrame(samples, sampleRate, minHz, maxHz, minRms, minCorrelation) {
  const n = samples.length;
  let sum = 0;
  for (const value of samples) {
    if (!Number.isFinite(value)) throw new TypeError("PCM contains a non-finite sample");
    sum += value;
  }
  const mean = sum / n;
  const centered = new Float32Array(n);
  let squareSum = 0;
  let crossings = 0;
  for (let i = 0; i < n; i++) {
    const value = samples[i] - mean;
    centered[i] = value;
    squareSum += value * value;
    if (i > 0 && (value >= 0) !== (centered[i - 1] >= 0)) crossings++;
  }
  const rms = Math.sqrt(squareSum / n);
  const frame = { rms, zeroCrossingRate: crossings / (n - 1), hz: null, correlation: 0 };
  if (rms < minRms || rms === 0) return frame;

  const minLag = Math.max(2, Math.floor(sampleRate / maxHz));
  const maxLag = Math.ceil(sampleRate / minHz);
  const corr = new Float64Array(maxLag + 2);
  let best = -1;
  for (let lag = minLag - 1; lag <= maxLag + 1; lag++) {
    let product = 0;
    let leftEnergy = 0;
    let rightEnergy = 0;
    for (let i = 0; i + lag < n; i++) {
      const left = centered[i];
      const right = centered[i + lag];
      product += left * right;
      leftEnergy += left * left;
      rightEnergy += right * right;
    }
    const denominator = Math.sqrt(leftEnergy * rightEnergy);
    corr[lag] = denominator ? product / denominator : 0;
    if (lag >= minLag && lag <= maxLag) best = Math.max(best, corr[lag]);
  }
  if (best < minCorrelation) return frame;

  // Harmonics recur at integer multiples of the fundamental period. Use the
  // earliest local peak within 0.03 of the best score, then interpolate its lag.
  for (let lag = minLag; lag <= maxLag; lag++) {
    const left = corr[lag - 1];
    const center = corr[lag];
    const right = corr[lag + 1];
    if (center < Math.max(minCorrelation, best - 0.03, left, right)) continue;
    const curvature = left - 2 * center + right;
    const offset = Math.abs(curvature) < 1e-9 ? 0 : Math.max(-0.5, Math.min(0.5, (left - right) / (2 * curvature)));
    const hz = sampleRate / (lag + offset);
    if (hz >= minHz && hz <= maxHz) {
      frame.hz = hz;
      frame.correlation = Math.min(1, center);
      break;
    }
  }
  return frame;
}

function quantile(sorted, fraction) {
  if (!sorted.length) return null;
  const index = (sorted.length - 1) * fraction;
  const lower = Math.floor(index);
  const upper = Math.ceil(index);
  return sorted[lower] + (index - lower) * (sorted[upper] - sorted[lower]);
}

export function analyze(samples, sampleRate, {
  minHz = 65, maxHz = 900, windowMs = 80, hopMs = 40, minRms = 0.008, minCorrelation = 0.45,
} = {}) {
  if (Array.isArray(samples)) samples = Float32Array.from(samples);
  if (!(samples instanceof Float32Array)) throw new TypeError("expected mono Float32Array PCM");
  if (!Number.isInteger(sampleRate) || sampleRate < 2000 || sampleRate > 192000) {
    throw new RangeError("sample rate must be between 2000 and 192000 Hz");
  }
  if (![minHz, maxHz, windowMs, hopMs, minRms, minCorrelation].every(Number.isFinite) ||
      minHz <= 0 || maxHz <= minHz || maxHz >= sampleRate / 2 || minRms < 0 ||
      minCorrelation < 0 || minCorrelation > 1 || hopMs <= 0 || hopMs > windowMs) {
    throw new RangeError("invalid pitch, timing or gate settings");
  }
  const windowSize = Math.round(sampleRate * windowMs / 1000);
  const hopSize = Math.round(sampleRate * hopMs / 1000);
  if (hopSize < 1 || windowSize < 2 * Math.ceil(sampleRate / minHz) + 2) {
    throw new RangeError("window must span at least two periods at minHz and hop must span at least one sample");
  }
  const frames = [];
  const pitches = [];
  for (let start = 0; start + windowSize <= samples.length; start += hopSize) {
    const frame = analyzeFrame(samples.subarray(start, start + windowSize), sampleRate, minHz, maxHz, minRms, minCorrelation);
    frames.push({ timeMs: (start + windowSize / 2) * 1000 / sampleRate, ...frame });
    if (frame.hz !== null) pitches.push(frame.hz);
  }
  pitches.sort((a, b) => a - b);
  const summary = {
    sampleRate, durationMs: samples.length * 1000 / sampleRate, frames: frames.length, voicedFrames: pitches.length,
    voicedFraction: frames.length ? pitches.length / frames.length : 0,
    p10Hz: quantile(pitches, 0.1), medianHz: quantile(pitches, 0.5), p90Hz: quantile(pitches, 0.9),
  };
  return { summary, frames };
}
