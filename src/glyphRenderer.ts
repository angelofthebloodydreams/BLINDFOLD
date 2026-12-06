export type PaintCell = (x: number, y: number, intensity: number, shape?: number, color?: number) => void;

/** Rasterize the active glyph ramp once at the canvas pixel density. */
export function glyphRenderer(ctx: CanvasRenderingContext2D, chars: string[], colors: readonly string[], pitch: number, scale: number, rowPitch=pitch*1.6): PaintCell {
  const width = Math.ceil(pitch * scale);
  const height = Math.ceil(rowPitch * scale);
  const atlas = document.createElement('canvas');
  atlas.width = width * chars.length;
  atlas.height = height * colors.length;
  const ink = atlas.getContext('2d')!;
  ink.font = ctx.font.replace(/^[\d.]+px/, (parseFloat(ctx.font) * scale) + 'px');
  ink.textAlign = 'center';
  ink.textBaseline = 'middle';
  for (let color = 0; color < colors.length; color++) {
    ink.fillStyle = colors[color];
    chars.forEach((ch, i) => ink.fillText(ch, (i + .5) * width, (color + .5) * height, width));
  }
  return (x: number, y: number, intensity: number, shape = intensity, color = intensity) => {
    const light = Math.max(0, Math.min(1, intensity));
    const glyph = Math.min(chars.length - 1, Math.floor(Math.max(0, shape) * chars.length));
    const tone = Math.min(colors.length - 1, Math.floor(Math.max(0, color) * colors.length));
    ctx.globalAlpha = .35 + .65 * Math.sqrt(light);
    ctx.drawImage(atlas, glyph * width, tone * height, width, height, x * pitch, y * rowPitch, pitch, rowPitch);
  };
}
