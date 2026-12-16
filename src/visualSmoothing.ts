export const SMOOTH_REF_FPS = 25;
export const SILENCE_CONFIRM_FRAMES = 2;
export const SILENCE_TAIL_EPS = 0.00025;

/** Compute elapsed-time smoothing factor anchored to the 25 FPS reference curve, keeping rising attacks sharp. */
export function smoothFactor(smooth: number, dtSec: number, rising: boolean): number {
  if (smooth <= 0) return 0;
  const clamped = Math.min(0.99, smooth);
  const decayed = Math.pow(clamped, Math.max(0, dtSec) * SMOOTH_REF_FPS);
  return rising ? Math.min(clamped, decayed) : decayed;
}

/** Per-band elapsed-time spectrum smoother with confirmed-silence tail cleanup. */
export class SpectrumSmoother {
  private values: Float32Array | null = null;
  private silentFrames = new Uint16Array(0);

  reset(): void {
    this.values = null;
    this.silentFrames = new Uint16Array(0);
  }

  step(raw: readonly number[], gain: number, smooth: number, dtSec: number): number[] {
    const len = raw.length;
    const out = new Array<number>(len);
    if (!this.values || this.values.length !== len) {
      this.values = new Float32Array(len);
      this.silentFrames = new Uint16Array(len);
      for (let i = 0; i < len; i++) {
        const target = Math.min(1, Math.max(0, gain * raw[i]));
        this.values[i] = target;
        this.silentFrames[i] = target === 0 ? 1 : 0;
        out[i] = target;
      }
      return out;
    }

    for (let i = 0; i < len; i++) {
      const target = Math.min(1, Math.max(0, gain * raw[i]));
      const prev = this.values[i];
      if (target === 0) {
        if (this.silentFrames[i] < 0xffff) this.silentFrames[i]++;
      } else {
        this.silentFrames[i] = 0;
      }
      const factor = smoothFactor(smooth, dtSec, target > prev);
      let next = target * (1 - factor) + prev * factor;
      if (target === 0 && this.silentFrames[i] >= SILENCE_CONFIRM_FRAMES && next < SILENCE_TAIL_EPS) {
        next = 0;
      }
      this.values[i] = next;
      out[i] = next;
    }
    return out;
  }
}
