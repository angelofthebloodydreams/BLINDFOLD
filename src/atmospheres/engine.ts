import {validMaterials, type MaterialOverrides} from './materials';
import {modes, type Mode} from '../scenes';
import {colorKeys, fonts, isColor, isPercent, names, presets, type Name, type Palette} from '../themes';
import aero from './aero.json';
import cybercore from './cybercore.json';
import tracker94 from './tracker94.json';
import {componentAreas, isComponentVariant, isLayoutPreset, resolveComponentVariants, type ComponentVariant, type ComponentVariants, type LayoutPreset} from '../ui/layouts';
import {wallpaperRanges, type WallpaperTokens} from './wallpaper';

type Colors = Pick<Palette, typeof colorKeys[number]>;
export const backgrounds = ['Nature','Water','Gradient'] as const;
export type BackgroundPreset = typeof backgrounds[number];
type LegacyManifest = {
  schemaVersion: 1;
  identity: {id: string; name: string};
  palette: Partial<Colors>;
  materials: {opacity?: number; background?: BackgroundPreset};
  typography: {font?: Palette['font']};
  components: {variant: Name};
  motion: {preset: 'theme-css'};
  layout: {preset: LayoutPreset};
  visualizer: {mode?: Mode};
  window: {effect: 'none' | 'acrylic'};
};
type DesignTokens = {
  palette: LegacyManifest['palette'] & {rim?: string; sceneryAccent?: string};
  materials: LegacyManifest['materials'] & {
    surfaces?: MaterialOverrides;
    glassBlur?: number; chrome?: 'none' | 'aero' | 'liquid'; surfaceStyle?: 'neutral' | 'aero' | 'cybercore' | 'tracker94'; wallpaper?: WallpaperTokens;
  };
  lighting?: {gloss?: number};
  shadows?: {depth?: number};
  geometry?: {displayRadius?: number; frameRadius?: number};
  typography: LegacyManifest['typography'] & {settingsTitleSize?: number; settingsTitleWeight?: 400 | 500 | 600 | 700};
  components: {variant: ComponentVariant; overrides?: Partial<ComponentVariants>};
  motion: LegacyManifest['motion'] & {progressMs?: number; progressEasing?: 'linear' | 'ease-out'; sceneryEffects?: number};
  visualizer: LegacyManifest['visualizer'] & {cellSize?: number; palette?: 'theme' | 'rainbow'};
};
export type Manifest = LegacyManifest | (Omit<LegacyManifest, 'schemaVersion' | keyof DesignTokens>
  & DesignTokens & {schemaVersion: 2});

export function record(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}
function fields(value: unknown, keys: readonly string[]): value is Record<string, unknown> {
  return record(value) && Object.keys(value).every(key => keys.includes(key));
}
function member<T extends string>(choices: readonly T[], value: unknown): value is T {
  return typeof value === 'string' && choices.some(item => item === value);
}
export function integerInRange(value: unknown, min: number, max: number): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= min && value <= max;
}
function validWallpaper(value: unknown) {
  return fields(value, Object.keys(wallpaperRanges)) && Object.entries(wallpaperRanges).every(([key, [min,max]]) =>
    value[key] === undefined || integerInRange(value[key], min, max));
}
export function validManifest(m: unknown): m is Manifest {
  if (!record(m) || (m.schemaVersion !== 1 && m.schemaVersion !== 2)) return false;
  const extended = m.schemaVersion === 2;
  const keys = ['schemaVersion','identity','palette','materials','typography','components','motion','layout','visualizer','window'];
  if (!fields(m, extended ? [...keys,'lighting','shadows','geometry'] : keys)) return false;
  const {identity, palette, materials, lighting, shadows, geometry, typography, components, motion, layout, visualizer, window} = m;
  return fields(identity, ['id','name']) && typeof identity.id === 'string' && /^[a-z][a-z0-9-]{0,63}$/.test(identity.id)
    && typeof identity.name === 'string' && identity.name.trim().length > 0 && identity.name.length <= 80
    && fields(palette, extended ? [...colorKeys,'rim','sceneryAccent'] : colorKeys) && Object.values(palette).every(isColor)
    && fields(materials, extended ? ['opacity','background','glassBlur','chrome','surfaceStyle','wallpaper','surfaces'] : ['opacity','background'])
    && (materials.opacity === undefined || isPercent(materials.opacity))
    && (materials.background === undefined || member(backgrounds, materials.background))
    && (materials.glassBlur === undefined || integerInRange(materials.glassBlur, 0, 18))
    && (materials.chrome === undefined || member(['none','aero','liquid'], materials.chrome))
    && (materials.surfaceStyle === undefined || member(['neutral','aero','cybercore','tracker94'], materials.surfaceStyle))
    && (materials.surfaces === undefined || validMaterials(materials.surfaces))
    && (materials.wallpaper === undefined || validWallpaper(materials.wallpaper))
    && (lighting === undefined || (fields(lighting, ['gloss']) && (lighting.gloss === undefined || isPercent(lighting.gloss))))
    && (shadows === undefined || (fields(shadows, ['depth']) && (shadows.depth === undefined || isPercent(shadows.depth))))
    && (geometry === undefined || (fields(geometry, ['displayRadius','frameRadius'])
      && (geometry.displayRadius === undefined || integerInRange(geometry.displayRadius, 0, 32))
      && (geometry.frameRadius === undefined || integerInRange(geometry.frameRadius, 0, 32))))
    && fields(typography, extended ? ['font','settingsTitleSize','settingsTitleWeight'] : ['font'])
    && (typography.font === undefined || member(fonts, typography.font))
    && (typography.settingsTitleSize === undefined || integerInRange(typography.settingsTitleSize, 12, 32))
    && (typography.settingsTitleWeight === undefined || [400,500,600,700].some(weight => weight === typography.settingsTitleWeight))
    && fields(components, extended ? ['variant','overrides'] : ['variant'])
    && (extended ? isComponentVariant(components.variant) : member(names, components.variant))
    && (components.overrides === undefined || (fields(components.overrides, componentAreas)
      && Object.values(components.overrides).every(isComponentVariant)))
    && fields(motion, extended ? ['preset','progressMs','progressEasing','sceneryEffects'] : ['preset']) && motion.preset === 'theme-css'
    && (motion.progressMs === undefined || integerInRange(motion.progressMs, 0, 500))
    && (motion.progressEasing === undefined || member(['linear','ease-out'], motion.progressEasing))
    && (motion.sceneryEffects === undefined || integerInRange(motion.sceneryEffects, 0, 3))
    && fields(layout, ['preset']) && isLayoutPreset(layout.preset)
    && fields(visualizer, extended ? ['mode','cellSize','palette'] : ['mode']) && (visualizer.mode === undefined || member(modes, visualizer.mode))
    && (visualizer.cellSize === undefined || integerInRange(visualizer.cellSize, 6, 12))
    && (visualizer.palette === undefined || visualizer.palette === 'theme' || visualizer.palette === 'rainbow')
    && fields(window, ['effect']) && member(['none','acrylic'], window.effect);
}

export function createRegistry(manifests: readonly unknown[]): ReadonlyMap<string, Manifest> {
  const registry = new Map<string, Manifest>();
  for (const manifest of manifests) {
    if (!validManifest(manifest)) throw Error('Invalid atmosphere manifest');
    if (registry.has(manifest.identity.id)) throw Error('Duplicate atmosphere ID: ' + manifest.identity.id);
    registry.set(manifest.identity.id, manifest);
  }
  return registry;
}

export const legacyIds: Record<Name, string> = {Default:'default', Aero:'aero', Terminal:'terminal', Custom:'custom'};
const legacyManifests = names.map((name): Manifest => {
  if (name === 'Aero' && validManifest(aero) && aero.identity.id === legacyIds.Aero) return aero;
  const {font, opacity, ...palette} = presets[name];
  return {
    schemaVersion: 1, identity: {id: legacyIds[name], name}, palette,
    materials: {opacity, background:'Nature'}, typography: {font}, components: {variant: name},
    motion: {preset: 'theme-css'}, layout: {preset: 'player'}, visualizer: {mode: 'Ocean'},
    window: {effect: name === 'Aero' ? 'acrylic' : 'none'},
  };
});

export const registry = createRegistry([...legacyManifests, cybercore, tracker94]);
export function lookup(id: string) {
  return registry.get(id) ?? registry.get(legacyIds.Aero)!;
}

export type Preferences = {activeId: string; custom: Partial<Palette>; transparency?: number; paletteOverride?:Partial<Palette>};
export function resolveAtmosphere(prefs: Preferences, manifest = lookup(prefs.activeId)) {
  const palette: Palette = {...presets.Default,
    font: manifest.typography.font ?? presets.Default.font,
    opacity: manifest.materials.opacity ?? presets.Default.opacity};
  for (const key of colorKeys) palette[key] = manifest.palette[key] ?? presets.Default[key];
  if (manifest.identity.id === legacyIds.Custom) Object.assign(palette, prefs.custom);
  Object.assign(palette,prefs.paletteOverride);
  if (manifest.identity.id === legacyIds.Aero && prefs.transparency !== undefined) palette.opacity = 100 - prefs.transparency;
  const tokens = manifest.schemaVersion === 2 ? manifest : undefined;
  const surfaceStyle = tokens?.materials.surfaceStyle ?? (manifest.components.variant === 'Aero' ? 'aero' : 'neutral');
  const variants = resolveComponentVariants(manifest.components.variant, tokens?.components.overrides);
  const glass = {glass: tokens?.materials.glassBlur, gloss: tokens?.lighting?.gloss, shadows: tokens?.shadows?.depth};
  return {manifest, palette, tokens, variants, glass, surfaceStyle, background: manifest.materials.background ?? 'Nature',
    visualizerMode: manifest.visualizer.mode ?? 'Ocean', visualizerCell: tokens?.visualizer.cellSize ?? 9,
    visualizerPalette: tokens?.visualizer.palette};
}
