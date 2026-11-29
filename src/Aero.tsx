import {errorText,tr} from './language';
import {useEffect,useState} from 'react';
import {invoke} from '@tauri-apps/api/core';
const defaults={background:'Nature',brightness:100,blur:0,saturation:110,zoom:100,glass:6,gloss:55,shadows:45,accent:'#33bec1',effects:2,wallpaper:68};
type Appearance=typeof defaults;
const key='blindfold.aero.studio';
function read():Appearance{try{return {...defaults,...JSON.parse(localStorage.getItem(key)??'{}')}}catch{return defaults}}
function apply(a:Appearance){
 const root=document.documentElement;
 root.dataset.wall=a.background;root.dataset.effects=String(a.effects);
 for(const [k,v] of Object.entries(a))root.style.setProperty('--aero-'+k,String(v));
}
apply(read());
export function resetAero(){localStorage.removeItem(key);apply(defaults);window.dispatchEvent(new Event('aero-settings'))}
export function Background({playing}:{playing:boolean}){
 const [a,set]=useState(read),[url,setUrl]=useState(''),[rev,reload]=useState(0);
 useEffect(()=>{const update=()=>set(read());const image=()=>reload(v=>v+1);
 const visible=()=>{document.documentElement.dataset.visible=String(!document.hidden)};visible();
 document.addEventListener('visibilitychange',visible);window.addEventListener('aero-settings',update);window.addEventListener('aero-image',image);
 return()=>{document.removeEventListener('visibilitychange',visible);window.removeEventListener('aero-settings',update);window.removeEventListener('aero-image',image)}},[]);
 useEffect(()=>{if(a.background!=='Custom')return;let live=true,object='';
 invoke<ArrayBuffer>('read_background').then(b=>{if(live){object=URL.createObjectURL(new Blob([b]));setUrl(object)}}).catch(()=>setUrl(''));
 return()=>{live=false;if(object)URL.revokeObjectURL(object)}},[a.background,rev]);
 return <div className="scenery" data-playing={playing} aria-hidden="true"><div className="landscape" style={a.background==='Custom'&&url?{backgroundImage:'url('+url+')'}:undefined}/><div className="caustics"/><div className="bubbles">{Array.from({length:8},(_,i)=><i key={i} style={{left:(4+i*13)+'%',animationDelay:-i*4+'s',width:10+(i*17)%37}}/>)}</div></div>
}
const controls=[['wallpaper','Видимость фона',0,100],['brightness','Яркость',45,150],['blur','Размытие фона',0,16],['saturation','Насыщенность',0,180],['zoom','Масштаб фона',100,190],['glass','Размытие стекла',0,18],['gloss','Блики',0,100],['shadows','Тени',0,100]] as const;
export function AeroSettings(){
 const [a,set]=useState(read),[err,fail]=useState('');
 useEffect(()=>{const sync=()=>set(read());window.addEventListener('aero-settings',sync);return()=>window.removeEventListener('aero-settings',sync)},[]);
 function update(p:Partial<Appearance>){const next={...a,...p};apply(next);localStorage.setItem(key,JSON.stringify(next));window.dispatchEvent(new Event('aero-settings'))}
 async function pick(){try{if(await invoke<boolean>('choose_background')){update({background:'Custom'});window.dispatchEvent(new Event('aero-image'));fail('')}}catch(e){fail(String(e))}}
 return <fieldset className="studio"><legend>Aero Glass</legend><label>{tr("Фон ")}<select value={a.background} onChange={e=>e.target.value==='Custom'?void pick():update({background:e.target.value})}>{['Nature','Water','Gradient','Custom'].map(n=><option key={n} value={n}>{n==='Custom'?'Custom Background':'Aero '+n}</option>)}</select></label>{a.background==='Custom'&&<button onClick={pick}>{tr("Выбрать изображение")}</button>}
 {controls.map(([key,label,min,max])=><label key={key}>{tr(label)}<input type="range" style={{"--fill":(100*(a[key]-min)/(max-min))+"%"} as React.CSSProperties} min={min} max={max} value={a[key]} onChange={e=>update({[key]:e.target.valueAsNumber})}/><output>{a[key]}</output></label>)}
 <label>{tr("Акцент ")}<input type="color" value={a.accent} onChange={e=>update({accent:e.target.value})}/></label>
 <label>{tr("Эффекты ")}<select value={a.effects} onChange={e=>update({effects:Number(e.target.value)})}>{['Выкл','Минимально','Сбалансировано','Максимально'].map((n,i)=><option key={n} value={i}>{tr(n)}</option>)}</select></label>{err&&<p role="alert">{errorText(err)}</p>}</fieldset>
}
