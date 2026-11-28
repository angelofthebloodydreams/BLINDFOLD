import {useEffect, useRef, useState} from 'react';
import {invoke} from '@tauri-apps/api/core';

import {ModePicker} from "./ModePicker";
import {scene,modes,symbols,type Mode,type Frame,type Bitmap} from "./scenes";
function setting(key:string,fallback:number,min:number,max:number){
  const raw=localStorage.getItem("blindfold.visual."+key);
  const n=raw===null?fallback:Number(raw);return Number.isFinite(n)?Math.min(max,Math.max(min,n)):fallback;
}
export function Visualizer({playing, track,coverId}: {playing:boolean; track:string;coverId:number|null}) {
  const [mode,setMode]=useState<Mode>(()=>modes.find(m=>m===localStorage.getItem("blindfold.visual.mode"))??"Ocean");
  const [fps,setFps]=useState(()=>setting("fps",25,8,40));
  const [gain,setGain]=useState(()=>setting("gain",1,0.5,2));
  const [cell,setCell]=useState(()=>setting("cell",8,6,12));
  const [smooth,setSmooth]=useState(()=>setting("smooth",0.25,0,0.85));
  const [glyphs,setGlyphs]=useState(()=>localStorage.getItem("blindfold.visual.glyphs")||".:-=+*#%@");
  const [cover,setCover]=useState<Bitmap|null>(null);
  const phase=useRef(0);
  const [palette,setPalette]=useState(()=>localStorage.getItem("blindfold.visual.palette")??"Океан");
  const [tint,setTint]=useState(()=>localStorage.getItem("blindfold.visual.tint")??"#8cf0dd");
  const palettes:Record<string,string[]>={"Океан":["#558cab","#70bfc5","#99dfe1","#c7f5ed","#f4fff9"],"Закат":["#ab658e","#db8eae","#ffbb9a","#ffe3a9","#fff6df"],"Неон":["#977eef","#b582ff","#5cdaff","#68ffe3","#efffb9"],"Свой цвет":[tint]};
  useEffect(()=>{
    for(const [k,v] of Object.entries({mode,fps,gain,cell,smooth,glyphs,palette,tint}))localStorage.setItem("blindfold.visual."+k,String(v));
  },[mode,fps,gain,cell,smooth,glyphs,palette,tint]);
  useEffect(()=>{
    let active=true;setCover(null);
    if(mode==="Album ASCII"&&coverId!==null){
      void invoke<ArrayBuffer>("library_cover",{id:coverId}).then(async buffer=>{
        const image=await createImageBitmap(new Blob([buffer]));
        try{
          if(!active)return;
          const c=document.createElement("canvas");const scale=128/Math.max(image.width,image.height);
          c.width=Math.max(1,Math.round(image.width*scale));c.height=Math.max(1,Math.round(image.height*scale));
          const ctx=c.getContext("2d");if(ctx){ctx.drawImage(image,0,0,c.width,c.height);setCover(ctx.getImageData(0,0,c.width,c.height))}
        }finally{image.close()}
      }).catch(e=>{if(active)setError(String(e))});
    }
    return()=>{active=false};
  },[mode,coverId]);
  const [error,setError]=useState('');
  const canvas=useRef<HTMLCanvasElement>(null);
  const panel=useRef<HTMLElement>(null);
  const last=useRef<Frame|null>(null);
  useEffect(()=>{last.current=null},[track]);
  useEffect(()=>{
    const el=canvas.current;
    if(!el || mode==='Выкл') return;
    const ctx=el.getContext('2d');
    if(!ctx) return;
    function draw(){
      if(!el || !ctx || document.hidden) return;
      const width=el.clientWidth, height=el.clientHeight, scale=window.devicePixelRatio;
      if(el.width!==Math.round(width*scale)||el.height!==Math.round(height*scale)){
        el.width=Math.round(width*scale); el.height=Math.round(height*scale);
      }
      ctx.setTransform(scale,0,0,scale,0,0);
      ctx.clearRect(0,0,width,height);
      const frame=last.current;
      if(!frame) return;
      ctx.fillStyle=getComputedStyle(el).getPropertyValue('--ascii').trim() || '#e6fffc';ctx.font=(cell*1.5)+'px Consolas, monospace';
      const columns=Math.max(1,Math.floor(width/cell)), rows=Math.max(1,Math.floor(height/(cell*1.6)));
      const colors=palettes[palette]??[String(ctx.fillStyle)];
      const chars=symbols(glyphs);
      if(mode!=="Spectrum" && mode!=="Waveform"){scene(ctx,mode,columns,rows,frame,phase.current,glyphs||".:-=+*#%@",cover,cell,colors);return}
      for(let x=0;x<columns;x++){
        const band=frame.spectrum[Math.floor(x*frame.spectrum.length/columns)];
        const [low,high]=frame.wave[Math.floor(x*frame.wave.length/columns)];
        for(let y=0;y<rows;y++){
          const level=(rows-y-0.5)/rows;
          ctx.fillStyle=colors[Math.min(colors.length-1,Math.floor((mode==="Spectrum"?level:Math.abs(level*2-1))*colors.length))];
          if(mode==='Spectrum' && level<=band){
            ctx.fillText(chars[Math.min(chars.length-1,Math.floor(level*chars.length))],x*cell,(y+1)*cell*1.6);
          }else if(mode==='Waveform' && level>=(1+low)/2-0.5/rows && level<=(1+high)/2+0.5/rows){
            ctx.fillText(chars[Math.min(chars.length-1,Math.floor(Math.abs(level*2-1)*chars.length))],x*cell,(y+1)*cell*1.6);
          }
        }
      }
    }
    let active=true;
    let timer:ReturnType<typeof setTimeout>;
    let pending=false;
    async function tick(){
      if(!active || pending || !playing || document.hidden)return;
      pending=true;
      try{
        const frame=await invoke<Frame|null>('visual_frame');
        if(active && frame && !document.hidden){const previous=last.current;
          frame.spectrum=frame.spectrum.map((v,i)=>Math.min(1,gain*v)*(1-smooth)+(previous?.spectrum[i]??Math.min(1,gain*v))*smooth);
          frame.wave=frame.wave.map(([a,b])=>[Math.max(-1,a*gain),Math.min(1,b*gain)]);
          phase.current+=Math.max(...frame.spectrum)*2.4/fps;last.current=frame;draw();setError('')}
      }catch(e){if(active)setError(String(e))}
      finally{pending=false;if(active && !document.hidden)timer=setTimeout(tick,1000/fps)}
    }
    function visibility(){clearTimeout(timer);if(!document.hidden){draw();void tick()}}
    const observer=new ResizeObserver(draw);observer.observe(el);
    document.addEventListener('visibilitychange',visibility);document.addEventListener('blindfold-theme',draw);
    draw();void tick();
    return ()=>{active=false;clearTimeout(timer);observer.disconnect();document.removeEventListener('blindfold-theme',draw);document.removeEventListener('visibilitychange',visibility)};
  },[mode,playing,track,fps,gain,smooth,glyphs,cell,cover,palette,tint]);
  return <section className="visualizer" ref={panel} hidden={!track} data-off={mode==='Выкл'}>
    <div><ModePicker mode={mode} select={setMode}/><button disabled={mode==='Выкл'} aria-label="Полный экран" onClick={()=>{
      const action=document.fullscreenElement?document.exitFullscreen():panel.current?.requestFullscreen();
      action?.catch(e=>setError(String(e)));
    }}>⛶</button></div>
    {mode!=='Выкл' && <canvas ref={canvas} aria-label={mode}/>}
    {mode==="Album ASCII" && coverId===null && <small>У трека нет доступной обложки</small>}
    {mode!=="Выкл" && <details><summary>Параметры ASCII</summary>
      <label>FPS <input type="range" min="8" max="40" value={fps} onChange={e=>setFps(e.target.valueAsNumber)}/>{fps}</label>
      <label>Чувствительность <input type="range" min="0.5" max="2" step=".05" value={gain} onChange={e=>setGain(e.target.valueAsNumber)}/></label>
      <label>Сглаживание <input type="range" min="0" max=".85" step=".05" value={smooth} onChange={e=>setSmooth(e.target.valueAsNumber)}/></label>
      <label>Размер символа <input type="range" min="6" max="12" value={cell} onChange={e=>setCell(e.target.valueAsNumber)}/></label>
      <label>Палитра <select value={palette} onChange={e=>setPalette(e.target.value)}>{["Цвет темы",...Object.keys(palettes)].map(p=><option key={p}>{p}</option>)}</select></label>
      {palette==="Свой цвет" && <input aria-label="Цвет символов" type="color" value={tint} onChange={e=>setTint(e.target.value)}/>}
      <label>Набор <select value="" onChange={e=>{if(e.target.value)setGlyphs(e.target.value)}}><option value="">Выбрать…</option><option value="·∘○◌◎◉●">Пузырьки</option><option value="⠁⠃⠇⠏⠟⠿⣿">Брайль</option><option value="·░▒▓█">Блоки</option><option value=".:-=+*#%@">Классика</option></select></label>
      <label>Символы <input value={glyphs} maxLength={32} onChange={e=>setGlyphs(e.target.value)} /></label></details>}
    {error && <small role="alert">{error}</small>}
  </section>;
}
