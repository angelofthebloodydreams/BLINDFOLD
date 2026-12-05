import {names, type Name} from '../themes';

const playerRegions = {
  header: ['brand','libraryTools','settings','openFile','windowControls'],
  workspace: ['library','divider','visualizer'],
  dock: ['nowPlaying','playbackControls','audioOutput'],
} as const;

type Region = keyof typeof playerRegions;
export type LayoutSlot = typeof playerRegions[Region][number];
type Layout = {className: string; regions: {[R in Region]: readonly (typeof playerRegions)[R][number][]}};

const layouts = {
  player: {className: 'shell redesigned', regions: playerRegions},
} as const satisfies Record<string, Layout>;
export type LayoutPreset = keyof typeof layouts;

export function isLayoutPreset(value: unknown): value is LayoutPreset {
  return typeof value === 'string' && Object.hasOwn(layouts, value);
}
export function resolveLayout(preset: unknown): Layout {
  return layouts[isLayoutPreset(preset) ? preset : 'player'];
}

export const componentAreas = [
  'playbackControls','trackInformation','albumArtwork','musicLibrary','playbackQueue',
  'visualizer','navigation','settings','windowControls',
] as const;
type ComponentArea = typeof componentAreas[number];
export type ComponentVariants = Record<ComponentArea, Name>;

export function resolveComponentVariants(theme: Name, overrides?: Partial<ComponentVariants>): ComponentVariants {
  return Object.fromEntries(componentAreas.map(area => {
    const variant = overrides?.[area];
    return [area, variant && names.includes(variant) ? variant : theme];
  })) as ComponentVariants;
}
