import {aeroDefaults,aeroPresets} from './atmospheres/studio';
import {StudioPreset,StudioRange} from './ui/Studio';
import {errorText,tr} from './language';
import {useLayoutEffect,useMemo,useState} from 'react';
import {invoke} from '@tauri-apps/api/core';
import {legacyIds} from './atmospheres/engine';
import {useAppearanceSettings,useAtmosphere} from './atmospheres/Provider';
import {aeroControls as controls,backgroundOptions,type AeroAppearance} from './atmospheres/overrides';
const {transparency:defaultTransparency,...surfaceDefaults}=aeroDefaults;
const defaults:AeroAppearance={...surfaceDefaults,background:'Nature',brightness:100,blur:0,saturation:110,zoom:100,accent:'#33bec1',effects:2,wallpaper:68};
function useAppearance():AeroAppearance {
 const active=useAtmosphere();
 const {aero}=useAppearanceSettings();
 const {background,glass:{glass,gloss,shadows},tokens}=active;
 const wallpaper=tokens?.materials.wallpaper;
 const accent=tokens?.palette.sceneryAccent;
 const effects=tokens?.motion.sceneryEffects;
 const isAero=active.manifest.identity.id===legacyIds.Aero;
 return useMemo(()=>{
   const base={...defaults,
     background, glass:glass??defaults.glass, gloss:gloss??defaults.gloss, shadows:shadows??defaults.shadows,
     brightness:wallpaper?.brightness??defaults.brightness, blur:wallpaper?.blur??defaults.blur,
     saturation:wallpaper?.saturation??defaults.saturation, zoom:wallpaper?.zoom??defaults.zoom,
     wallpaper:wallpaper?.opacity??defaults.wallpaper, accent:accent??defaults.accent, effects:effects??defaults.effects,
   };
   return isAero?{...base,...aero}:base;
 },[background,glass,gloss,shadows,wallpaper,accent,effects,isAero,aero]);
}
function apply(a:AeroAppearance){
 const root=document.documentElement;
 root.dataset.wall=a.background;root.dataset.effects=String(a.effects);
 for(const [k,v] of Object.entries(a))root.style.setProperty('--aero-'+k,String(v));
}
export function AeroBackground({playing,image}:{playing:boolean;image:string}){
 const a=useAppearance();
 useLayoutEffect(()=>apply(a),[a]);
 useLayoutEffect(()=>()=>{
   const root=document.documentElement;
   delete root.dataset.wall;
   delete root.dataset.effects;
   for(const key of Object.keys(defaults))root.style.removeProperty('--aero-'+key);
 },[]);
 return <div className="scenery" data-playing={playing} aria-hidden="true"><div className="landscape" style={a.background==='Custom'&&image?{backgroundImage:'url('+image+')'}:undefined}/><div className="caustics"/><div className="bubbles">{Array.from({length:8},(_,i)=><i key={i} style={{left:(4+i*13)+'%',animationDelay:-i*4+'s',width:10+(i*17)%37}}/>)}</div></div>
}
export function AeroSettings(){
 const a=useAppearance(),[err,fail]=useState('');
 const {update:updateSettings}=useAppearanceSettings();
 function update(p:Partial<AeroAppearance>){updateSettings(legacyIds.Aero,{aero:p})}
 async function pick(){try{if(await invoke<boolean>('choose_background')){update({background:'Custom'});window.dispatchEvent(new Event('aero-image'));fail('')}}catch(e){fail(String(e))}}

 const transparency=100-useAtmosphere().palette.opacity;
 const apply=({transparency,...aero}:typeof aeroDefaults)=>updateSettings(legacyIds.Aero,{transparency,aero});
 const range=(key:typeof controls[number][0],hint:string)=>{
   const [,label,min,max]=controls.find(c=>c[0]===key)!;
   return <StudioRange token={'--aero-'+key} label={label} hint={hint} value={a[key]} reset={defaults[key]}
     min={min} max={max} unit={key==='glass'||key==='blur'?' px':'%'} change={value=>update({[key]:value})}/>;
 };
 return <fieldset className="studio-panel">
   <legend>Aero Studio 2.0</legend>
   <StudioPreset values={{...a,transparency}} defaults={aeroDefaults} presets={aeroPresets} apply={apply}/>
   <details open><summary>{tr('Материалы')}</summary>
     <StudioRange token="--opacity" label="Прозрачность стекла" hint="Видимость окружения за панелями" value={transparency}
       reset={defaultTransparency} change={value=>updateSettings(legacyIds.Aero,{transparency:value})}/>
     {range('glass','Фокус под стеклом')}
     {range('shadows','Тени под стеклянными панелями')}
     {range('pearl','Переливы панели инструментов')}
   </details>
   <details><summary>{tr('Освещение')}</summary>
     {range('gloss','Свет на поверхности стекла')}
     {range('edge','Свет вдоль кромок')}
     {range('shine','Блик на кнопке воспроизведения')}
     <label>{tr("Акцент ")}<input type="color" value={a.accent} onChange={e=>update({accent:e.target.value})}/></label>

   </details>
   <details><summary>{tr('Окружение')}</summary>
     <label>{tr("Фон ")}<select value={a.background} onChange={e=>{const background=backgroundOptions.find(option=>option===e.target.value);if(background==='Custom')void pick();else if(background)update({background})}}>{backgroundOptions.map(n=><option key={n} value={n}>{n==='Custom'?tr('Свой фон'):'Aero '+n}</option>)}</select></label>{a.background==='Custom'&&<button onClick={pick}>{tr("Выбрать изображение")}</button>}

     {err&&<p role="alert">{errorText(err)}</p>}
     {range('wallpaper','Сила природного фона или обоев')}
     {range('brightness','Освещённость обоев')}
     {range('blur','Мягкость деталей обоев')}
     {range('saturation','Насыщенность цвета обоев')}
     {range('zoom','Приближение изображения')}
   </details>
   <details><summary>{tr('Эффекты')}</summary>
     <label>{tr("Эффекты ")}<select value={a.effects} onChange={e=>update({effects:Number(e.target.value)})}>{['Выкл','Минимально','Сбалансировано','Максимально'].map((n,i)=><option key={n} value={i}>{tr(n)}</option>)}</select></label>
     {range('bubble','Размер и видимость пузырьков')}
     {range('water','Световые узоры на воде')}
   </details>
 </fieldset>;
}
