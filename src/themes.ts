export const names = ['Default','Aero','Terminal','Custom'] as const;
export type Name = typeof names[number];
export const fonts = ['Segoe UI','Consolas','Georgia','Arial'] as const;
export type Palette = {
  surface:string; ink:string; accent:string; ascii:string; opacity:number; font:typeof fonts[number];
};
export const presets: Record<Name,Palette> = {
  Default:{surface:'#202224',ink:'#eeeeeb',accent:'#d3d7d8',ascii:'#ffffff',opacity:100,font:'Segoe UI'},
  Aero:{surface:'#b9edf1',ink:'#073c4e',accent:'#147e82',ascii:'#e6fffc',opacity:30,font:'Segoe UI'},
  Terminal:{surface:'#07100a',ink:'#adf4bb',accent:'#48ce70',ascii:'#65ff88',opacity:100,font:'Consolas'},
  Custom:{surface:'#213446',ink:'#f4f5f2',accent:'#68d6ca',ascii:'#a5fcda',opacity:85,font:'Segoe UI'},
};
export function parsePalette(input:unknown):Palette {
  if(!input || typeof input!=='object') throw Error('В теме отсутствуют параметры');
  const p = input as Palette;
  for(const key of ['surface','ink','accent','ascii'] as const){
    if(typeof p[key]!=='string' || !/^#[0-9a-f]{6}$/i.test(p[key]))throw Error('Некорректный цвет: '+key);
  }
  if(!Number.isInteger(p.opacity)||p.opacity<0||p.opacity>100||!fonts.includes(p.font))throw Error('Проверьте прозрачность и шрифт темы');
  return {surface:p.surface,ink:p.ink,accent:p.accent,ascii:p.ascii,opacity:p.opacity,font:p.font};
}
export function readTheme(json:string){
  const data=JSON.parse(json);
  if(data?.version!==1)throw Error('Неизвестная версия темы');
  return parsePalette(data.palette);
}
const defaultTransparency = 100 - presets.Aero.opacity;
export function initial(){
  try {
    const data=JSON.parse(localStorage.getItem('blindfold.theme.v1')??'null');
    if(data && names.includes(data.name))return {name:data.name as Name,custom:parsePalette(data.custom),
      transparency:Number.isInteger(data.transparency) && data.transparency>=0 && data.transparency<=100 ? Number(data.transparency) : defaultTransparency};
  }catch{}
  return {name:'Aero' as Name, custom:presets.Custom, transparency:defaultTransparency};
}
