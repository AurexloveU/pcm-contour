# PCM Contour

[![Tests](https://github.com/AurexloveU/pcm-contour/actions/workflows/test.yml/badge.svg)](https://github.com/AurexloveU/pcm-contour/actions/workflows/test.yml)

Measure dominant pitch, energy and zero-crossing rate in a local WAV file. Each frame carries its center time, centered RMS amplitude and correlation score. Gated frames have a null pitch, preserving the timing of pauses.

从 WAV 波形逐帧估计音高和能量。自带的 2.8 秒实验包含三个音高和一段静音，可直接对照输入频率与测量结果。

![Dominant pitch and RMS energy for generated 220, 330 and 440 Hz tones with a 400 ms pause. One transition frame falls to 110 Hz.](docs/contour.png)

The 110 Hz point at 2.0 s is visible in the output. Its 80 ms window straddles 330 Hz and 440 Hz, both multiples of 110 Hz. This illustrates how a strong correlation can pick a common period across a note change.

## Reproduce the figure data

Requires Node.js 22 or newer. The analyzer uses only built-in modules.

~~~sh
git clone https://github.com/AurexloveU/pcm-contour.git
cd pcm-contour
node examples/tones.mjs > example.wav
node cli.mjs example.wav --summary
node cli.mjs example.wav > contour.json
npm test
~~~

The generated WAV has 2.8 seconds of mono PCM at 8 kHz. The default settings produce 69 complete windows, of which 60 have a pitch estimate. The 10th, 50th and 90th percentiles of those estimates round to 220.00, 330.02 and 440.06 Hz.

Supply any local RIFF/WAVE file using 8-, 16-, 24- or 32-bit integer PCM or 32-bit IEEE float. The decoder averages channels before analysis, so out-of-phase stereo signals can cancel. `contour.json` contains a summary and one record per complete window.

## How the estimate is made

1. Center each 80 ms frame by removing its mean. Measure RMS and the fraction of adjacent samples that cross zero.
2. Evaluate normalized autocorrelation over lags corresponding to the requested pitch range. The defaults cover 65–900 Hz with a 40 ms hop.
3. Keep the earliest local peak within 0.03 of the best correlation and above the correlation gate. A three-point parabolic fit refines the lag between samples.
4. Return null pitch for frames below the RMS gate or without an accepted peak. Quantiles use frames with a pitch estimate. The voiced fraction uses every complete frame.

The correlation score measures periodicity. In mixed audio the dominant period may follow an instrument, a harmonic or a transition. The generated example gives the estimator a known reference, including a case where it misses the input note.

## Use decoded audio

~~~js
import { analyze } from "./src/contour.mjs";

const { summary, frames } = analyze(monoFloat32Samples, sampleRate, {
  minHz: 80,
  maxHz: 900,
  windowMs: 100,
  hopMs: 40,
});
~~~

`npm run demo` runs the WAV generator, decoder and analyzer in memory. To regenerate the figure as well, run `python3 examples/plot.py` in an environment with ReportLab, pypdfium2 and Pillow. The plot is computed from the same demo output.
