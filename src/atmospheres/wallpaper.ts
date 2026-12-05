export const wallpaperRanges = {
  brightness: [45,150],
  blur: [0,16],
  saturation: [0,180],
  zoom: [100,190],
  opacity: [0,100],
} as const;
export type WallpaperTokens = Partial<Record<keyof typeof wallpaperRanges, number>>;
