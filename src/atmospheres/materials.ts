import type {CSSProperties} from 'react';
import {isColor} from '../themes';

const limits = {
  reflection:100, depth:100, bevel:6, bevelLight:100, opacity:100, blur:18,
  texture:100, innerLight:100, glow:100, radius:32,
} as const;
type Numeric = keyof typeof limits;
export type MaterialTokens = Record<Numeric, number> & {glowColor:string};
const base: MaterialTokens = {
  reflection:45, depth:40, bevel:1, bevelLight:80, opacity:100, blur:0,
  texture:0, innerLight:18, glow:0, glowColor:'#8deaff', radius:12,
};
export const materials = {
  'vista-glass': {...base, opacity:42, blur:6, reflection:70},
  'frosted-glass': {...base, opacity:62, blur:16, reflection:24},
  'pearl-surface': {...base, reflection:35, depth:24, radius:7},
  'glossy-glass': {...base, reflection:76, bevel:2, radius:24, depth:64},
  'aqua-glass': {...base, opacity:75, blur:4, glow:40, glowColor:'#49ffcf', innerLight:46},
  'liquid-chrome': {...base, reflection:90, bevel:3, depth:82, radius:20},
  'brushed-titanium': {...base, reflection:24, texture:48, radius:6},
  'cobalt-polycarbonate': {...base, opacity:89, glow:48, glowColor:'#337eff', bevel:2, innerLight:54},
  'digital-lcd': {...base, reflection:12, texture:18, glow:28, depth:90, bevelLight:30, radius:8},
  'mechanical-metal': {...base, texture:36, bevel:3, reflection:50, radius:32, depth:76},
} satisfies Record<string,MaterialTokens>;
export type MaterialId = keyof typeof materials;
export type MaterialOverrides = Partial<Record<MaterialId,Partial<MaterialTokens>>>;

function object(value:unknown): value is Record<string,unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}
function validTokens(value:unknown): value is Partial<MaterialTokens> {
  return object(value) && Object.entries(value).every(([key,v]) =>
    key === 'glowColor' ? isColor(v) :
      Object.hasOwn(limits,key) && typeof v === 'number' && Number.isInteger(v) && v >= 0 && v <= limits[key as Numeric]);
}
export function validMaterials(value:unknown): value is MaterialOverrides {
  return object(value) && Object.entries(value).every(([id,v]) => Object.hasOwn(materials,id) && validTokens(v));
}

// Spread on an existing element. No wrappers, listeners or profile writes.
export function materialProps(id:MaterialId, overrides?:MaterialOverrides, effects=true) {
  if (!Object.hasOwn(materials,id)) id = 'pearl-surface';
  const patch = overrides?.[id];
  const t = {...materials[id], ...(validTokens(patch) ? patch : {})};
  const style:CSSProperties & Record<`--bf-${string}`,string|number> = {
    '--bf-reflection': t.reflection/100, '--bf-depth': t.depth/100,
    '--bf-bevel': t.bevel+'px', '--bf-edge': t.bevelLight/100,
    '--bf-opacity': t.opacity/100, '--bf-blur': t.blur+'px',
    '--bf-texture': t.texture/100, '--bf-light': t.innerLight/100,
    '--bf-glow': t.glow/100, '--bf-color': t.glowColor, '--bf-radius': t.radius+'px',
  };
  return {'data-bf-material':id,'data-bf-blur':effects && t.blur>0,'data-bf-effects':effects?'on':'off',style};
}
