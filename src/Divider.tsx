import {tr} from './language';
import {useLayoutEffect,useRef,useState} from 'react';
export function Divider({vista=false}:{vista?:boolean}){
 const [saved,set]=useState(()=>Number(localStorage.getItem('blindfold.panel.width'))||null);
 const [wide,setWide]=useState(()=>window.innerWidth>1000);
 useLayoutEffect(()=>{
   if(!vista || saved!==null)return;
   const query=window.matchMedia('(min-width:1001px)');
   const sync=()=>setWide(query.matches);
   sync();
   query.addEventListener('change',sync);
   return ()=>query.removeEventListener('change',sync);
 },[vista,saved]);
 const width=saved??(vista && wide?31:38);
 useLayoutEffect(()=>{
   document.documentElement.style.setProperty('--panel-width',width+'%');
 },[width]);
 const drag=useRef({x:0,width:0});
 const resize=(w:number)=>{
   const next=Math.round(Math.min(58,Math.max(22,w)));
   if(next===width)return;
   set(next);
   localStorage.setItem('blindfold.panel.width',String(next));
 };
 return <div className="divider" tabIndex={0} role="separator" aria-label={tr("Ширина визуализатора")} aria-orientation="vertical" aria-valuemin={22} aria-valuemax={58} aria-valuenow={width} onPointerDown={e=>{
   drag.current={x:e.clientX,width};
   e.currentTarget.setPointerCapture(e.pointerId);
 }} onPointerMove={e=>{
   if(!e.currentTarget.hasPointerCapture(e.pointerId))return;
   const panel=e.currentTarget.parentElement!.getBoundingClientRect();
   if(panel.width) resize(100*(panel.right-e.clientX)/panel.width);
   else {
     const shell=e.currentTarget.closest('main')!.getBoundingClientRect();
     resize(drag.current.width+100*(drag.current.x-e.clientX)/shell.width);
   }
 }} onKeyDown={e=>{if(e.key==='ArrowLeft'||e.key==='ArrowRight'){e.preventDefault();resize(width+(e.key==='ArrowLeft'?2:-2))}}}/>;
}
