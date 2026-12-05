import {errorText,tr} from './language';
import {useEffect,useLayoutEffect,useMemo,useState} from 'react';
import {invoke} from '@tauri-apps/api/core';
import {legacyIds} from './atmospheres/engine';
import {useAppearanceSettings,useAtmosphere} from './atmospheres/Provider';
import {aeroControls as controls,backgroundOptions,type AeroAppearance} from './atmospheres/overrides';
const defaults={background:'Nature',brightness:100,blur:0,saturation:110,zoom:100,glass:6,gloss:55,shadows:45,accent:'#33bec1',effects:2,wallpaper:68};
function useAppearance():AeroAppearance {
 const active=useAtmosphere();
 const {aero}=useAppearanceSettings();
 const {background,glass:{glass,gloss,shadows},tokens}=active;
 const wallpaper=tokens?.materials.wallpaper;
 const accent=tokens?.palette.sceneryAccent;
 const effects=tokens?.motion.sceneryEffects;
 const isAero=active.manifest.identity.id===legacyIds.Aero;
 return useMemo(()=>{
   const base={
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
   delete root.dataset.visible;
   for(const key of Object.keys(defaults))root.style.removeProperty('--aero-'+key);
 },[]);
 useEffect(()=>{
   const visible=()=>{document.documentElement.dataset.visible=String(!document.hidden)};visible();
   document.addEventListener('visibilitychange',visible);
   return ()=>document.removeEventListener('visibilitychange',visible);
 },[]);
 return <div className="scenery" data-playing={playing} aria-hidden="true"><div className="landscape" style={a.background==='Custom'&&image?{backgroundImage:'url('+image+')'}:undefined}/><div className="caustics"/><div className="bubbles">{Array.from({length:8},(_,i)=><i key={i} style={{left:(4+i*13)+'%',animationDelay:-i*4+'s',width:10+(i*17)%37}}/>)}</div></div>
}
export function AeroSettings(){
 const a=useAppearance(),[err,fail]=useState('');
 const {update:updateSettings}=useAppearanceSettings();
 function update(p:Partial<AeroAppearance>){updateSettings(legacyIds.Aero,{aero:p})}
 async function pick(){try{if(await invoke<boolean>('choose_background')){update({background:'Custom'});window.dispatchEvent(new Event('aero-image'));fail('')}}catch(e){fail(String(e))}}
 return <fieldset className="studio"><legend>Aero Glass</legend><label>{tr("Фон ")}<select value={a.background} onChange={e=>{const background=backgroundOptions.find(option=>option===e.target.value);if(background==='Custom')void pick();else if(background)update({background})}}>{backgroundOptions.map(n=><option key={n} value={n}>{n==='Custom'?'Custom Background':'Aero '+n}</option>)}</select></label>{a.background==='Custom'&&<button onClick={pick}>{tr("Выбрать изображение")}</button>}
 {controls.map(([key,label,min,max])=><label key={key}>{tr(label)}<input type="range" style={{"--fill":(100*(a[key]-min)/(max-min))+"%"} as React.CSSProperties} min={min} max={max} value={a[key]} onChange={e=>update({[key]:e.target.valueAsNumber})}/><output>{a[key]}</output></label>)}
 <label>{tr("Акцент ")}<input type="color" value={a.accent} onChange={e=>update({accent:e.target.value})}/></label>
 <label>{tr("Эффекты ")}<select value={a.effects} onChange={e=>update({effects:Number(e.target.value)})}>{['Выкл','Минимально','Сбалансировано','Максимально'].map((n,i)=><option key={n} value={i}>{tr(n)}</option>)}</select></label>{err&&<p role="alert">{errorText(err)}</p>}</fieldset>
}
