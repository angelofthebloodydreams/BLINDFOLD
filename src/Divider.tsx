import {tr} from './language';
import {useLayoutEffect,useRef,useState} from 'react';
export function Divider(){
 const [width,set]=useState(()=>Number(localStorage.getItem('blindfold.panel.width'))||38);
 useLayoutEffect(()=>{document.documentElement.style.setProperty('--panel-width',width+'%');localStorage.setItem('blindfold.panel.width',String(width))},[width]);
 const drag=useRef({x:0,width:0});
 const resize=(w:number)=>set(Math.round(Math.min(58,Math.max(22,w))));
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
