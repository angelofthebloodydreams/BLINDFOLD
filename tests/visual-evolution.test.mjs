import test from 'node:test';
import assert from 'node:assert/strict';
import { cobaltBandRange, cobaltBarCount, cyberScene, updateCobaltPeaks } from '../src/cyberScenes.ts';
import { SILENCE_CONFIRM_FRAMES, SpectrumSmoother, smoothFactor } from '../src/visualSmoothing.ts';

function fftBinsPerBand(hz, n = 2048, bands = 64) {
  const high = Math.max(21, Math.min(hz / 2, 20000));
  const df = hz / n;
  const counts = new Array(bands).fill(0);
  for (let k = 1; k <= n / 2; k++) {
    const f = k * df;
    if (f < 20 || f > high) continue;
    const idx = Math.min(bands - 1, Math.floor((Math.log(f / 20) / Math.log(high / 20)) * bands));
    counts[idx]++;
  }
  return counts;
}

function emptyCobaltBars(columns, hz) {
  const counts = fftBinsPerBand(hz);
  const bars = cobaltBarCount(columns, 64);
  const empty = [];
  for (let i = 0; i < bars; i++) {
    const [s, e] = cobaltBandRange(i, bars, 64);
    let sum = 0;
    for (let j = s; j < e; j++) sum += counts[j];
    if (sum === 0) empty.push(i);
  }
  return empty;
}

test('COBALT bass-merged layout eliminates structural gaps at 44.1/48 kHz and leaves honest 96 kHz FFT gaps', () => {
  // 500x240 -> 76 cols (25 bars); 564x102 -> 85 cols (28 bars); 800x240 -> 121 cols (28 bars)
  for (const cols of [76, 85, 121]) {
    assert.deepEqual(emptyCobaltBars(cols, 44100), [], `44.1k cols=${cols}`);
    assert.deepEqual(emptyCobaltBars(cols, 48000), [], `48k cols=${cols}`);
    assert.deepEqual(emptyCobaltBars(cols, 96000), [0, 2, 4], `96k cols=${cols}`);
  }
});

test('COBALT renders 0 cells on silence and preserves bass-to-mid monotonicity', () => {
  const zeroFrame = { spectrum: Array(64).fill(0), wave: Array.from({ length: 64 }, () => [0, 0]) };
  let cells = 0;
  cyberScene('COBALT SPECTRUM', 121, 32, zeroFrame, new Float32Array(64), 0, () => {
    cells++;
  });
  assert.equal(cells, 0);

  // Peak at band 7 (~45 Hz), 11 (~70 Hz), 16 (~120 Hz), 23 (~250 Hz) -> monotonic bar indices 1, 2, 4, 7
  const peaksAtBand = [7, 11, 16, 23].map((band) => {
    const spec = Array(64).fill(0);
    spec[band] = 0.85;
    const colsPerBar = new Array(cobaltBarCount(121, 64)).fill(0);
    const lefts = colsPerBar.map((_, i) => Math.floor((i * 121) / colsPerBar.length));
    cyberScene('COBALT SPECTRUM', 121, 32, { spectrum: spec, wave: [] }, new Float32Array(64), 0, (x, y) => {
      const idx = lefts.indexOf(x);
      if (idx >= 0) colsPerBar[idx] = Math.max(colsPerBar[idx], 32 - y);
    });
    return colsPerBar.indexOf(Math.max(...colsPerBar));
  });
  assert.deepEqual(peaksAtBand, [1, 2, 4, 7]);
});

test('elapsed-time smoothing matches 25 FPS decay across 8/15/25/30 FPS and keeps attacks sharp', () => {
  const pulse = (fps, smooth) => {
    const dt = 1 / fps;
    const smoother = new SpectrumSmoother();
    const peaks = new Float32Array(64);
    const n = Math.ceil(2.5 / dt) + 1;
    let litZeroMs = null;
    let capZeroMs = null;
    let decay10Ms = null;
    for (let k = 0; k < n; k++) {
      const tMs = k * dt * 1000;
      const raw = Array(64).fill(0);
      if (tMs < 50) raw[36] = 1.0;
      const sm = smoother.step(raw, 1, smooth, dt);
      updateCobaltPeaks(peaks, sm, dt);
      const lit = Math.ceil(Math.sqrt(sm[36]) * 32);
      const cap = Math.ceil(peaks[36] * 32);
      if (tMs >= 50 && decay10Ms === null && Math.sqrt(sm[36]) <= 0.1) decay10Ms = tMs;
      if (tMs >= 50 && litZeroMs === null && lit === 0) litZeroMs = tMs;
      if (tMs >= 50 && capZeroMs === null && cap === 0) capZeroMs = tMs;
    }
    return { litZeroMs, capZeroMs, decay10Ms };
  };

  for (const fps of [8, 15, 25, 30]) {
    const m25 = pulse(fps, 0.25);
    assert(m25.litZeroMs !== null && m25.litZeroMs <= 320, `0.25 @ ${fps} FPS litZero=${m25.litZeroMs}`);
    assert(m25.capZeroMs !== null && m25.capZeroMs <= 820, `0.25 @ ${fps} FPS capZero=${m25.capZeroMs}`);
    const m75 = pulse(fps, 0.75);
    assert(m75.decay10Ms !== null && m75.decay10Ms >= 640 && m75.decay10Ms <= 760, `0.75 @ ${fps} FPS decay10=${m75.decay10Ms}`);
    assert(m75.litZeroMs !== null && m75.litZeroMs >= 1180 && m75.litZeroMs <= 1260, `0.75 @ ${fps} FPS litZero=${m75.litZeroMs}`);
  }

  // Sharp rising attack at 30 FPS stays at least as responsive as 25 FPS reference
  assert.equal(smoothFactor(0.25, 1 / 30, true), 0.25);
  assert.equal(smoothFactor(0.75, 1 / 30, true), 0.75);
});

test('confirmed silence clears tails only after consecutive zeros without hiding quiet signals or leaking across reset', () => {
  assert.equal(SILENCE_CONFIRM_FRAMES, 2);
  const smoother = new SpectrumSmoother();
  const quiet = Array(64).fill(0);
  quiet[36] = 0.001;
  smoother.step(quiet, 1, 0.25, 1 / 25);

  const zeros = Array(64).fill(0);
  const z1 = smoother.step(zeros, 1, 0.25, 1 / 25);
  assert(z1[36] > 0, 'single zero frame must not snap');
  const z2 = smoother.step(zeros, 1, 0.25, 1 / 25);
  assert.equal(z2[36], 0, 'second consecutive zero below threshold snaps to exact 0');

  // Real quiet signal stays alive indefinitely
  const realQuiet = Array(64).fill(0);
  realQuiet[20] = 0.0001;
  realQuiet[36] = 0.0096;
  smoother.reset();
  let out = realQuiet;
  for (let i = 0; i < 40; i++) out = smoother.step(realQuiet, 1, 0.75, 1 / 25);
  assert(out[20] > 0.00009 && out[36] > 0.0095);

  // Track change reset clears old peaks completely
  smoother.reset();
  const afterTrackChange = smoother.step(zeros, 1, 0.75, 1 / 25);
  assert.equal(afterTrackChange[36], 0);
});

test('DIGITAL PULSE waveform scene remains silent on zero wave and active on signal', () => {
  const zeroWave = Array.from({ length: 64 }, () => [0, 0]);
  let nonCenter = 0;
  const centerRow = Math.round((32 - 1) / 2);
  cyberScene('DIGITAL PULSE', 121, 32, { spectrum: [], wave: zeroWave }, new Float32Array(0), 0, (_x, y, _i, shape) => {
    if (y !== centerRow || shape !== 0) nonCenter++;
  });
  assert.equal(nonCenter, 0);

  const sigWave = Array.from({ length: 64 }, (_, i) => [Math.sin(i * 0.2) * -0.7, Math.sin(i * 0.2) * 0.7]);
  let activeCells = 0;
  cyberScene('DIGITAL PULSE', 121, 32, { spectrum: [], wave: sigWave }, new Float32Array(0), 0, (_x, y, _i, shape) => {
    if (y !== centerRow || shape !== 0) activeCells++;
  });
  assert(activeCells > 100);
});
