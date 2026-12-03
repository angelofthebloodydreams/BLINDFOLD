import {createPortal} from 'react-dom';
import {errorText,tr} from './language';
import {useEffect, useRef, useState} from 'react';
import {invoke} from '@tauri-apps/api/core';

import {glyphRenderer} from './glyphRenderer';
import {ModePicker} from "./ModePicker";
import {scene,modes,symbols,type Mode,type Frame,type Bitmap} from "./scenes";
const silentFrame:Frame={spectrum:Array(64).fill(0),wave:Array.from({length:64},()=>[0,0])};
function setting(key:string,fallback:number,min:number,max:number){
  const raw=localStorage.getItem("blindfold.visual."+key);
  const n=raw===null?fallback:Number(raw);return Number.isFinite(n)?Math.min(max,Math.max(min,n)):fallback;
}
export function Visualizer({settingsHost,playing,minimized, track,coverId}: {settingsHost:HTMLDivElement|null;playing:boolean; minimized:boolean; track:string;coverId:number|null}) {
  const [mode,setMode]=useState<Mode>(()=>modes.find(m=>m===localStorage.getItem("blindfold.visual.mode"))??"Ocean");
  const [fps,setFps]=useState(()=>setting("fps",25,8,40));
  const [gain,setGain]=useState(()=>setting("gain",1,0.5,2));
  const [cell,setCell]=useState(()=>setting("cell",9,6,12));
  const [smooth,setSmooth]=useState(()=>setting("smooth",0.25,0,0.85));
  const [glyphs,setGlyphs]=useState(()=>localStorage.getItem("blindfold.visual.glyphs")||".:-=+*#%@");
  const [cover,setCover]=useState<Bitmap|null>(null);
  const [contrast,setContrast]=useState(()=>setting("contrast",1.25,0.5,2));
  const [invert,setInvert]=useState(()=>setting("invert",0,0,1));
  const [original,setOriginal]=useState(()=>setting("original",1,0,1));
  const phase=useRef(0);
  const [palette,setPalette]=useState(()=>localStorage.getItem("blindfold.visual.palette")??"Океан");
  const [tint,setTint]=useState(()=>localStorage.getItem("blindfold.visual.tint")??"#8cf0dd");
  const palettes:Record<string,string[]>={"Океан":["#558cab","#70bfc5","#99dfe1","#c7f5ed","#f4fff9"],"Закат":["#ab658e","#db8eae","#ffbb9a","#ffe3a9","#fff6df"],"Неон":["#977eef","#b582ff","#5cdaff","#68ffe3","#efffb9"],"Свой цвет":[tint]};
  useEffect(()=>{
    for(const [k,v] of Object.entries({mode,fps,gain,cell,smooth,glyphs,palette,tint,contrast,invert,original}))localStorage.setItem("blindfold.visual."+k,String(v));
  },[mode,fps,gain,cell,smooth,glyphs,palette,tint,contrast,invert,original]);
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
    if(!el || minimized || mode==='Выкл') return;
    const ctx=el.getContext('2d');
    if(!ctx) return;
    const classic = glyphs === ".:-=+*#%@" || !glyphs;
    let alphabet = glyphs;
    if (classic && mode === "Terrain") alphabet = "/─\\";
    if (classic && mode === "Matrix") alphabet = "0123456789ABCDEF";
    const chars=symbols(alphabet);
    let atlasKey="";
    let paint: ReturnType<typeof glyphRenderer>;
    let grid=new Float32Array(0), depth=new Float32Array(0);
    function draw(){
      if(!el || !ctx || document.hidden) return;
      const width=el.clientWidth, height=el.clientHeight, scale=window.devicePixelRatio;
      if(el.width!==Math.round(width*scale)||el.height!==Math.round(height*scale)){
        el.width=Math.round(width*scale); el.height=Math.round(height*scale);
      }
      ctx.setTransform(scale,0,0,scale,0,0);
      ctx.globalAlpha=1;
      ctx.clearRect(0,0,width,height);
      const frame=last.current??(track||mode==='Ocean'||mode==='Album ASCII'?silentFrame:null);
      if(!frame) return;
      const pitch=mode==='Ocean'?cell*.60:cell;
      ctx.fillStyle=getComputedStyle(el).getPropertyValue('--ascii').trim() || '#e6fffc';ctx.font=(pitch*1.5)+'px Consolas, monospace';
      const columns=Math.max(1,Math.floor(width/pitch)), rows=Math.max(1,Math.floor(height/(pitch*1.6)));
      const colors=palettes[palette]??[String(ctx.fillStyle)];
      const key=[scale,pitch,...colors].join("|");
      if(key!==atlasKey){paint=glyphRenderer(ctx,chars,colors,pitch,scale);atlasKey=key}
      if(mode==='Album ASCII'){
        if(!cover)return;
        const fit=Math.min(width/cover.width,height/cover.height);
        const left=(width-cover.width*fit)/2,top=(height-cover.height*fit)/2;
        for(let row=0;row<rows;row++)for(let col=0;col<columns;col++){
          const x=Math.floor(((col+.5)*cell-left)/fit),y=Math.floor(((row+.5)*cell*1.6-top)/fit);
          if(x<0||x>=cover.width||y<0||y>=cover.height)continue;
          const i=(y*cover.width+x)*4,[r,g,b]=cover.data.subarray(i,i+3);
          let lum=Math.max(0,Math.min(1,((r*.2126+g*.7152+b*.0722)/255-.5)*contrast+.5));
          if(invert)lum=1-lum;
          if(!original){paint(col,row,lum);continue}
          ctx.fillStyle='rgb('+r+' '+g+' '+b+')';
          ctx.fillText(chars[Math.round(lum*(chars.length-1))],col*cell,(row+1)*cell*1.6,cell);
        }
        return;
      }
      if(mode!=="Spectrum" && mode!=="Waveform"){ 
        if(grid.length!==columns*rows)grid=new Float32Array(columns*rows);
        if((mode==="Torus"||mode==="Sphere")&&depth.length!==grid.length)depth=new Float32Array(grid.length);
        scene(mode,columns,rows,frame,phase.current,grid,depth,paint);return}
      for(let x=0;x<columns;x++){
        const band=frame.spectrum[Math.floor(x*frame.spectrum.length/columns)];
        const [low,high]=frame.wave[Math.floor(x*frame.wave.length/columns)];
        for(let y=0;y<rows;y++){
          const level=(rows-y-0.5)/rows;
          if(mode==='Spectrum' && level<=band){
            paint(x,y,level);
          }else if(mode==='Waveform' && level>=(1+low)/2-0.5/rows && level<=(1+high)/2+0.5/rows){
            paint(x,y,Math.abs(level*2-1));
          }
        }
      }
    }
    let active=true;
    let timer:ReturnType<typeof setTimeout>;
    let pending=false;
    let previousTime=performance.now();
    async function tick(){
      if(!active || pending || !playing || mode==='Album ASCII' || document.hidden)return;
      pending=true;
      try{
        const frame=await invoke<Frame|null>('visual_frame');
        if(active && frame && !document.hidden){const previous=last.current;
          frame.spectrum=frame.spectrum.map((v,i)=>Math.min(1,gain*v)*(1-smooth)+(previous?.spectrum[i]??Math.min(1,gain*v))*smooth);
          frame.wave=frame.wave.map(([a,b])=>[Math.max(-1,a*gain),Math.min(1,b*gain)]);
          const now=performance.now(),dt=Math.min(.25,(now-previousTime)/1000);
          previousTime=now;
          phase.current+=Math.max(...frame.spectrum)*2.4*dt;last.current=frame;draw();setError('')}
      }catch(e){if(active)setError(String(e))}
      finally{pending=false;if(active && !document.hidden)timer=setTimeout(tick,1000/fps)}
    }
    function visibility(){clearTimeout(timer);if(!document.hidden){previousTime=performance.now();draw();void tick()}}
    const observer=new ResizeObserver(draw);observer.observe(el);
    document.addEventListener('visibilitychange',visibility);document.addEventListener('blindfold-theme',draw);
    draw();void tick();
    return ()=>{active=false;clearTimeout(timer);observer.disconnect();document.removeEventListener('blindfold-theme',draw);document.removeEventListener('visibilitychange',visibility)};
  },[minimized,mode,playing,track,fps,gain,smooth,glyphs,cell,cover,palette,tint,contrast,invert,original]);
  return <section className="visualizer" ref={panel} data-off={mode==='Выкл'}>
    <div><ModePicker mode={mode} select={setMode}/><button disabled={mode==='Выкл'} aria-label={tr("Полный экран")} onClick={()=>{
      const action=document.fullscreenElement?document.exitFullscreen():panel.current?.requestFullscreen();
      action?.catch(e=>setError(String(e)));
    }}><svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2"><path d="M4 10V4h6m4 0h6v6m0 4v6h-6m-4 0H4v-6"/></svg></button></div>
    {mode!=='Выкл' && <canvas ref={canvas} aria-label={mode}/>}
    {mode==="Album ASCII" && coverId===null && <small>{tr("У трека нет доступной обложки")}</small>}
    {settingsHost&&createPortal(<div className="visual-settings"><label>{tr("Режим визуализации")}<select value={mode} onChange={e=>setMode(e.target.value as Mode)}>{modes.map(m=><option key={m} value={m}>{m==="Ocean"?tr("Морская волна"):tr(m)}</option>)}</select></label>
      {mode==='Album ASCII'&&<><label>{tr('Контраст')}<input type="range" style={{"--fill":(100*(contrast-0.5)/(2-0.5))+"%"} as React.CSSProperties} min=".5" max="2" step=".05" value={contrast} onChange={e=>setContrast(e.target.valueAsNumber)}/><output>{contrast}</output></label><label>{tr('Инверсия')}<input type="checkbox" checked={!!invert} onChange={e=>setInvert(+e.target.checked)}/></label><label>{tr('Цвета обложки')}<input type="checkbox" checked={!!original} onChange={e=>setOriginal(+e.target.checked)}/></label></>}<label>FPS <input type="range" style={{"--fill":(100*(fps-8)/(40-8))+"%"} as React.CSSProperties} min="8" max="40" value={fps} onChange={e=>setFps(e.target.valueAsNumber)}/><output>{fps}</output></label>
      <label>{tr("Чувствительность ")}<input type="range" style={{"--fill":(100*(gain-0.5)/(2-0.5))+"%"} as React.CSSProperties} min="0.5" max="2" step=".05" value={gain} onChange={e=>setGain(e.target.valueAsNumber)}/><output>{gain}</output></label>
      <label>{tr("Сглаживание ")}<input type="range" style={{"--fill":(100*(smooth-0)/(0.85-0))+"%"} as React.CSSProperties} min="0" max=".85" step=".05" value={smooth} onChange={e=>setSmooth(e.target.valueAsNumber)}/><output>{smooth}</output></label>
      <label>{tr("Размер символа ")}<input type="range" style={{"--fill":(100*(cell-6)/(12-6))+"%"} as React.CSSProperties} min="6" max="12" value={cell} onChange={e=>setCell(e.target.valueAsNumber)}/><output>{cell}</output></label>
      <label>{tr("Палитра ")}<select value={palette} onChange={e=>setPalette(e.target.value)}>{["Цвет темы",...Object.keys(palettes)].map(p=><option key={p} value={p}>{tr(p)}</option>)}</select></label>
      {palette==="Свой цвет" && <input aria-label={tr("Цвет символов")} type="color" value={tint} onChange={e=>setTint(e.target.value)}/>}
      <label>{tr("Набор ")}<select value="" onChange={e=>{if(e.target.value)setGlyphs(e.target.value)}}><option value="">{tr("Выбрать…")}</option><option value="·∘○◌◎◉●">{tr("Пузырьки")}</option><option value="⠁⠃⠇⠏⠟⠿⣿">{tr("Брайль")}</option><option value="·░▒▓█">{tr("Блоки")}</option><option value=".:-=+*#%@">{tr("Классика")}</option></select></label>
      <label>{tr("Символы ")}<input value={glyphs} maxLength={32} onChange={e=>setGlyphs(e.target.value)} /></label></div>,settingsHost)}
    {error && <small role="alert">{errorText(error)}</small>}
  </section>;
}
