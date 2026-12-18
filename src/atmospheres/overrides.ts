import {modes, type Mode} from '../scenes';
import {isColor} from '../themes';
import {backgrounds, integerInRange, record} from './engine';
import {wallpaperRanges} from './wallpaper';

export const backgroundOptions = [...backgrounds,'Custom'] as const;
export const aeroControls = [
  ['wallpaper','Видимость фона',...wallpaperRanges.opacity],
  ['brightness','Яркость',...wallpaperRanges.brightness],
  ['blur','Размытие фона',...wallpaperRanges.blur],
  ['saturation','Насыщенность',...wallpaperRanges.saturation],
  ['zoom','Масштаб фона',...wallpaperRanges.zoom],
  ['glass','Размытие стекла',0,18],['gloss','Отражения',0,100],['shadows','Глубина стекла',0,100],
  ['edge','Краевые блики',0,100],['pearl','Перламутр',0,100],['shine','Глянец кнопок',0,100],
  ['bubble','Пузырьки',0,100],['water','Водные отражения',0,100],
] as const;
export type AeroAppearance = Record<typeof aeroControls[number][0],number> & {
  background:typeof backgroundOptions[number]; accent:string; effects:number;
};
export function readAeroOverrides(value:unknown):Partial<AeroAppearance> {
  if (!record(value)) return {};
  const result:Partial<AeroAppearance> = {};
  const background = backgroundOptions.find(option=>option===value.background);
  if (background) result.background=background;
  if (isColor(value.accent)) result.accent=value.accent;
  for (const [key,,min,max] of aeroControls) {
    const number=value[key];
    if (integerInRange(number,min,max)) result[key]=number;
  }
  if (integerInRange(value.effects,0,3)) result.effects=value.effects;
  return result;
}

export const cybercoreId='cybercore';
export const cybercoreControls = [
  ['chrome','Liquid Chrome'],
  ['titanium','Текстура титана'],
  ['cobalt','Световые каналы'],
  ['lcd','Яркость LCD'],
  ['glow','Свечение активных элементов'],
  ['bevel','Глубина фасок'],['reflection','Отражения'],['poly','Прозрачность поликарбоната'],['mechanical','Механическая отделка'],
] as const;
export type CybercoreAppearance = Record<typeof cybercoreControls[number][0],number> & {effects:boolean};

export function readCybercoreOverrides(value:unknown):Partial<CybercoreAppearance> {
  const result:Partial<CybercoreAppearance>={};
  if(!record(value))return result;
  for(const [key] of cybercoreControls){
    const number=value[key];
    if(integerInRange(number,0,100))result[key]=number;
  }
  if(typeof value.effects==='boolean')result.effects=value.effects;
  return result;
}

export const asciiPalettes = ['Цвет темы','Радуга','Океан','Закат','Неон','Свой цвет'] as const;
const asciiRanges = {
  fps:[8,40], gain:[0.5,2], cell:[6,12], smooth:[0,0.85], contrast:[0.5,2], invert:[0,1], original:[0,1],
} as const;
export type AsciiSettings = Record<keyof typeof asciiRanges,number> & {
  mode:Mode; glyphs:string; palette:typeof asciiPalettes[number]; tint:string;
};
export const asciiDefaults:AsciiSettings = {
  mode:'Ocean',fps:25,gain:1,cell:9,smooth:0.25,contrast:1.25,invert:0,original:1,
  glyphs:'.:-=+*#%@',palette:'Океан',tint:'#8cf0dd',
};
export function readAsciiOverrides(value:unknown, legacy=false):Partial<AsciiSettings> {
  if (!record(value)) return {};
  const result:Partial<AsciiSettings> = {};
  for (const key of Object.keys(asciiRanges) as (keyof typeof asciiRanges)[]) {
    const raw=value[key];
    const number=legacy && typeof raw==='string' && raw.trim() ? Number(raw) : raw;
    const [min,max]=asciiRanges[key];
    if (typeof number==='number' && Number.isFinite(number)) {
      if (legacy) result[key]=Math.max(min,Math.min(max,number));
      else if (number>=min && number<=max) result[key]=number;
    }
  }
  const mode=modes.find(option=>option===value.mode);
  const palette=asciiPalettes.find(option=>option===value.palette);
  if (mode) result.mode=mode;
  if (palette) result.palette=palette;
  if (typeof value.glyphs==='string' && (!legacy || value.glyphs)) result.glyphs=value.glyphs.slice(0,32);
  if (isColor(value.tint)) result.tint=value.tint;
  return result;
}
export function readLegacyAscii(storage:Pick<Storage,'getItem'>) {
  const fields:Record<string,string> = {};
  for (const key of Object.keys(asciiDefaults)) {
    const value=storage.getItem('blindfold.visual.'+key);
    if (value!==null) fields[key]=value;
  }
  return readAsciiOverrides(fields,true);
}
