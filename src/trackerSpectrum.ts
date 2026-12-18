import type {PaintCell} from './glyphRenderer';

/** Calm 7-stop retro rainbow palette used exclusively by the TRACKER ’94 ASCII spectrum. */
export const TRACKER_RAINBOW = [
  '#d96b73',
  '#de9459',
  '#d8be62',
  '#6ec27e',
  '#56b7c7',
  '#6296df',
  '#a57cd6',
] as const;

/** Dense 4-level block ramp without lonely bottom dots. */
export const TRACKER_GLYPHS = '░▒▓█';

/** Static graphite baseline scale colors (never rainbow-colored, never confused with signal). */
export const TRACKER_BASELINE_COLOR = '#262f3d';
export const TRACKER_TICK_COLOR = '#3a4659';

/** Stage 3 bass-merged boundaries for 64-band FFT 2048 spectra so low bars always receive FFT bins. */
const BASS_EDGES = [0, 6, 10, 14, 16, 18, 20, 22] as const;
const SIGNAL_EPS = 0.002;

export function trackerCanonicalCount(totalBands: number): number {
  if (totalBands < 24) return Math.max(0, totalBands);
  return BASS_EDGES.length - 1 + (totalBands - 22);
}

function canonicalStart(index: number, totalBands: number): number {
  if (totalBands < 24) return index;
  const bassCount = BASS_EDGES.length - 1;
  return index < bassCount ? BASS_EDGES[index] : 22 + (index - bassCount);
}

function canonicalEnd(index: number, totalBands: number): number {
  if (totalBands < 24) return index + 1;
  const bassCount = BASS_EDGES.length - 1;
  return index < bassCount ? BASS_EDGES[index + 1] : Math.min(totalBands, 22 + (index - bassCount + 1));
}

/**
 * Returns the inclusive-exclusive source band range `[start, end)` mapped to column `bar`
 * out of `bars`. Every source band `0..totalBands-1` is covered by at least one column (zero dropped bands).
 */
export function trackerBandRange(bar: number, bars: number, totalBands: number): [number, number] {
  const total = trackerCanonicalCount(totalBands);
  if (total === 0 || bars <= 0) return [0, 0];
  const first = Math.floor((bar * total) / bars);
  const last = Math.max(first, Math.floor(((bar + 1) * total) / bars) - 1);
  return [canonicalStart(first, totalBands), canonicalEnd(last, totalBands)];
}

export function trackerBarCount(width: number, pitch: number, totalBands: number): number {
  const maxCanonical = Math.max(1, trackerCanonicalCount(totalBands));
  const byWidth = Math.max(12, Math.floor((width - 4) / (pitch + 1)));
  return Math.min(maxCanonical, byWidth);
}

/** Pool FFT bands into tracker bar heights using max pooling so no active band is ever dropped. */
export function computeTrackerBars(spectrum: readonly number[], bars: number): number[] {
  const out = new Array<number>(Math.max(0, bars));
  const len = spectrum.length;
  for (let i = 0; i < out.length; i++) {
    const [start, end] = trackerBandRange(i, out.length, len);
    let peak = 0;
    for (let j = start; j < end; j++) {
      const v = spectrum[j];
      if (v > peak) peak = v;
    }
    out[i] = Math.max(0, Math.min(1, peak));
  }
  return out;
}

export function renderTrackerSpectrum(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  pitch: number,
  spectrum: readonly number[],
  paint: PaintCell,
): void {
  if (width <= 8 || height <= 8) return;
  const rowPitch = Math.max(7, Math.round(pitch * 1.15));
  const padX = 2;
  const usableW = Math.max(1, width - padX * 2);
  const baselineY = height - 4;
  const meterHeight = Math.max(rowPitch, baselineY - 3);
  const meterRows = Math.max(3, Math.floor(meterHeight / rowPitch));
  const bars = trackerBarCount(width, pitch, spectrum.length);
  const step = usableW / bars;
  const values = computeTrackerBars(spectrum, bars);

  // Motionless graphite baseline scale + subtle per-column ticks
  ctx.save();
  ctx.globalAlpha = 1;
  ctx.fillStyle = TRACKER_BASELINE_COLOR;
  ctx.fillRect(padX, baselineY, usableW, 1);
  ctx.fillStyle = TRACKER_TICK_COLOR;
  for (let i = 0; i < bars; i++) {
    const cx = Math.round(padX + i * step + (step - pitch) / 2);
    const tw = Math.max(2, Math.round(pitch - 1));
    ctx.fillRect(cx, baselineY + 1, tw, 2);
  }
  ctx.restore();

  // Align grid flush to the baseline scale
  const topOffset = baselineY - 2 - meterRows * rowPitch;
  ctx.save();
  ctx.translate(padX, topOffset);
  for (let i = 0; i < bars; i++) {
    const level = values[i];
    if (level <= SIGNAL_EPS) continue;
    const xPos = (i * step + (step - pitch) / 2) / pitch;
    const colorPos = bars > 1 ? i / (bars - 1) : 0;
    const exact = level * meterRows;
    const full = Math.floor(exact);
    const frac = exact - full;

    for (let s = 0; s < full; s++) {
      const row = meterRows - 1 - s;
      const intensity = 0.68 + 0.32 * (s / Math.max(1, meterRows - 1));
      paint(xPos, row, intensity, 0.96, colorPos);
    }
    if (full < meterRows && (frac > 0.01 || full === 0)) {
      const row = meterRows - 1 - full;
      const shape = frac <= 0.25 ? 0.1 : frac <= 0.5 ? 0.38 : frac <= 0.75 ? 0.65 : 0.96;
      const intensity = 0.52 + 0.38 * Math.max(0.2, frac);
      paint(xPos, row, intensity, shape, colorPos);
    }
  }
  ctx.restore();
}
