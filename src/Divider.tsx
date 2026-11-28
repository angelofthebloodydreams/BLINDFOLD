import {tr} from './language';
import {useLayoutEffect,useState} from 'react';
export function Divider(){
 const [width,set]=useState(()=>Number(localStorage.getItem('blindfold.panel.width'))||38);
 useLayoutEffect(()=>{document.documentElement.style.setProperty('--panel-width',width+'%');localStorage.setItem('blindfold.panel.width',String(width))},[width]);
 const resize=(w:number)=>set(Math.round(Math.min(58,Math.max(22,w))));
 return <div className="divider" tabIndex={0} role="separator" aria-label={tr("Ширина визуализатора")} aria-orientation="vertical" aria-valuemin={22} aria-valuemax={58} aria-valuenow={width} onPointerDown={e=>e.currentTarget.setPointerCapture(e.pointerId)} onPointerMove={e=>{if(e.currentTarget.hasPointerCapture(e.pointerId)){const r=e.currentTarget.parentElement!.getBoundingClientRect();resize(100*(r.right-e.clientX)/r.width)}}} onKeyDown={e=>{if(e.key==='ArrowLeft'||e.key==='ArrowRight'){e.preventDefault();resize(width+(e.key==='ArrowLeft'?2:-2))}}}/>;
}
