import type {AeroAppearance,CybercoreAppearance} from './overrides';

// Presets deliberately exclude the wallpaper, accent, effects policy and ASCII profile.
export const aeroDefaults = {
  transparency:70,glass:6,gloss:55,shadows:45,edge:50,pearl:50,shine:50,bubble:50,water:50,
} satisfies Partial<AeroAppearance> & {transparency:number};
export const cyberDefaults = {
  chrome:64,titanium:50,cobalt:50,lcd:50,glow:50,bevel:50,reflection:50,poly:50,mechanical:50,
} satisfies Omit<CybercoreAppearance,'effects'>;

export const aeroPresets = {
  'Vista Classic':{transparency:50,glass:10,gloss:78,shadows:74,edge:84,pearl:65,shine:91,bubble:0,water:0},
  Aquatic:{transparency:88,glass:3,gloss:68,shadows:37,edge:61,pearl:28,shine:70,bubble:94,water:96},
  Crystal:{transparency:79,glass:1,gloss:92,shadows:68,edge:96,pearl:94,shine:82,bubble:15,water:26},
  'Soft Glass':{transparency:42,glass:16,gloss:22,shadows:19,edge:27,pearl:32,shine:20,bubble:10,water:15},
} satisfies Record<string,typeof aeroDefaults>;

export const cyberPresets = {
  'Mirror Chrome':{chrome:100,titanium:12,cobalt:58,lcd:66,glow:64,bevel:74,reflection:95,poly:45,mechanical:28},
  'Brushed Titanium':{chrome:22,titanium:98,cobalt:35,lcd:46,glow:25,bevel:56,reflection:18,poly:32,mechanical:85},
  'Deep Cobalt':{chrome:46,titanium:26,cobalt:97,lcd:78,glow:82,bevel:55,reflection:68,poly:12,mechanical:44},
  Industrial:{chrome:14,titanium:82,cobalt:19,lcd:38,glow:12,bevel:95,reflection:10,poly:74,mechanical:100},
} satisfies Record<string,typeof cyberDefaults>;

export function presetName<T extends Record<string,number>>(values:Record<keyof T,number>,defaults:T,presets:Record<string,T>){
  const matches=(target:T)=>Object.keys(defaults).every(key=>values[key as keyof T]===target[key]);
  return matches(defaults)?'default':Object.keys(presets).find(key=>matches(presets[key]))??'custom';
}
