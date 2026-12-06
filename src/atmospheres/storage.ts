import {colorKeys, fonts, isColor, isPercent, names, type Palette} from '../themes';
import {legacyIds, lookup, record, registry, type Preferences} from './engine';
import {cybercoreId,readAeroOverrides,readAsciiOverrides,readCybercoreOverrides,readLegacyAscii,type AeroAppearance,type AsciiSettings,type CybercoreAppearance} from './overrides';

export const preferenceKey = 'blindfold.atmosphere.v1';
const legacyKey = 'blindfold.theme.v1';
function readObject(storage: Storage, key: string) {
  try {
    const data: unknown = JSON.parse(storage.getItem(key) ?? 'null');
    return record(data) ? data : {};
  } catch { return {}; }
}
function readCustom(value: unknown): Partial<Palette> {
  const custom: Partial<Palette> = {};
  if (!record(value)) return custom;
  for (const key of colorKeys) {
    const color = value[key];
    if (isColor(color)) custom[key] = color;
  }
  if (isPercent(value.opacity)) custom.opacity = value.opacity;
  const font = fonts.find(item => item === value.font);
  if (font) custom.font = font;
  return custom;
}
export function restorePreferences(storage: Storage): Preferences {
  const legacy = readObject(storage, legacyKey);
  const saved = readObject(storage, preferenceKey);
  const current = saved.version === 1 ? saved : {};
  const legacyName = names.find(name => name === legacy.name) ?? 'Aero';
  const active = lookup(typeof current.activeId === 'string' ? current.activeId : legacyIds[legacyName]);
  // A v1 record owns its overrides, including an empty palette after an explicit reset.
  const source = saved.version === 1 ? saved : legacy;
  return {activeId: active.identity.id, custom: readCustom(source.custom),
    transparency: isPercent(source.transparency) ? source.transparency : undefined};
}
export function savePreferences(storage: Storage, prefs: Preferences, onlyIfMissing = false) {
  if (onlyIfMissing && storage.getItem(preferenceKey) !== null) return;
  storage.setItem(preferenceKey, JSON.stringify({version: 1, ...prefs}));
}

export const profileKey='blindfold.atmosphere.v2';
export type AtmosphereOverrides = {
  palette?:Partial<Palette>; transparency?:number; aero?:Partial<AeroAppearance>; ascii?:Partial<AsciiSettings>;
  cybercore?:Partial<CybercoreAppearance>;
};
export type AtmosphereProfile = {
  activeId:string; transitions:boolean; byId:Record<string,AtmosphereOverrides>;
};
export function restoreProfile(storage:Storage):AtmosphereProfile {
  const saved=readObject(storage,profileKey);
  if (saved.version===2) {
    const byId:AtmosphereProfile['byId']={};
    for (const id of registry.keys()) {
      const source=record(saved.byId)?saved.byId[id]:undefined;
      if (!record(source)) continue;
      byId[id]={
        palette:record(source.palette)?readCustom(source.palette):undefined,
        transparency:id===legacyIds.Aero && isPercent(source.transparency)?source.transparency:undefined,
        aero:id===legacyIds.Aero?readAeroOverrides(source.aero):undefined,
        ascii:readAsciiOverrides(source.ascii),
        ...(id===cybercoreId&&record(source.cybercore)?{cybercore:readCybercoreOverrides(source.cybercore)}:{}),
      };
    }
    return {activeId:lookup(typeof saved.activeId==='string'?saved.activeId:'').identity.id,transitions:saved.transitions!==false,byId};
  }
  const {activeId,custom,transparency}=restorePreferences(storage);
  const ascii=readLegacyAscii(storage);
  // The old preset applied to every theme. Seed independent overrides for the existing IDs.
  const byId:AtmosphereProfile['byId']=Object.fromEntries(
    Object.values(legacyIds).map(id=>[id,{ascii:{...ascii}}]),
  );
  byId[legacyIds.Custom].palette=custom;
  byId[legacyIds.Aero].transparency=transparency;
  byId[legacyIds.Aero].aero=readAeroOverrides(readObject(storage,'blindfold.aero.studio'));
  return {activeId,transitions:true,byId};
}
export function saveProfile(storage:Storage, profile:AtmosphereProfile, onlyIfMissing=false) {
  if (onlyIfMissing && storage.getItem(profileKey)!==null) return;
  storage.setItem(profileKey,JSON.stringify({version:2,...profile}));
}
export function resetAtmosphere(profile:AtmosphereProfile,id:string):AtmosphereProfile {
  if (!Object.hasOwn(profile.byId,id)) return profile;
  const byId={...profile.byId};
  delete byId[id];
  return {...profile,byId};
}
export function updateAtmosphere(profile:AtmosphereProfile,id:string,patch:AtmosphereOverrides):AtmosphereProfile {
  if (!registry.has(id)) return profile;
  const {cybercore,...overrides}=patch;
  const previous=profile.byId[id];
  const next={...previous,...overrides};
  if (patch.palette) next.palette={...previous?.palette,...patch.palette};
  if (patch.aero) next.aero={...previous?.aero,...patch.aero};
  if (patch.ascii) next.ascii={...previous?.ascii,...patch.ascii};
  if (id===cybercoreId && cybercore) next.cybercore={...previous?.cybercore,...readCybercoreOverrides(cybercore)};
  return {...profile,byId:{...profile.byId,[id]:next}};
}
