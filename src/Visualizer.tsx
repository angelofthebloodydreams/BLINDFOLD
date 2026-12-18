import {createPortal} from 'react-dom';
import {errorText,tr} from './language';
import {useEffect, useRef, useState} from 'react';
import {invoke} from '@tauri-apps/api/core';

import {glyphRenderer} from './glyphRenderer';
import {ModePicker} from "./ModePicker";
import {useAppearanceSettings,useAsciiSettings,useAtmosphere} from './atmospheres/Provider';
import {asciiPalettes} from './atmospheres/overrides';
import {scene,modes,symbols,type Mode,type Frame,type Bitmap} from "./scenes";
import {cyberGlyphs,cyberInks,cyberScene,isCyberMode,updateCobaltPeaks} from './cyberScenes';
import {SpectrumSmoother} from './visualSmoothing';
import {renderTrackerSpectrum,TRACKER_GLYPHS,TRACKER_RAINBOW} from './trackerSpectrum';
const silentFrame:Frame={spectrum:Array(64).fill(0),wave:Array.from({length:64},()=>[0,0])};
export function Visualizer({settingsHost,playing,minimized, track,coverId}: {settingsHost:HTMLDivElement|null;playing:boolean; minimized:boolean; track:string;coverId:number|null}) {
  const active=useAtmosphere();
  const isTracker=active.surfaceStyle==='tracker94';
  const {decorativeMotion}=useAppearanceSettings();
  const {settings:{mode,fps,gain,cell,smooth,glyphs,contrast,invert,original,palette,tint},update}=useAsciiSettings();
  const showCyber=active.manifest.identity.id==='cybercore'||isCyberMode(mode);
  const ornamentalMotion=mode==='ORBITAL SIGNAL'&&decorativeMotion;
  const [cover,setCover]=useState<Bitmap|null>(null);
  const phase=useRef(0);
  const palettes:Record<string,string[]>={"Радуга":isTracker?[...TRACKER_RAINBOW]:["#e85d68","#ef954c","#ebd056","#67d478","#4bc9d8","#5b9df0","#b07de8"],"Океан":["#558cab","#70bfc5","#99dfe1","#c7f5ed","#f4fff9"],"Закат":["#ab658e","#db8eae","#ffbb9a","#ffe3a9","#fff6df"],"Неон":["#977eef","#b582ff","#5cdaff","#68ffe3","#efffb9"],"Свой цвет":[tint]};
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
  const smoother=useRef(new SpectrumSmoother());
  const drawLoop=useRef<{draw:()=>void; visibility:()=>void}|null>(null);
  const visualRequest=useRef<Promise<Frame|null>|null>(null);
  useEffect(()=>{
    const draw=()=>drawLoop.current?.draw();
    const visibility=()=>drawLoop.current?.visibility();
    const observer=new ResizeObserver(draw);
    if(canvas.current)observer.observe(canvas.current);
    document.addEventListener('visibilitychange',visibility);
    document.addEventListener('blindfold-theme',draw);
    return ()=>{
      observer.disconnect();
      document.removeEventListener('visibilitychange',visibility);
      document.removeEventListener('blindfold-theme',draw);
    };
  },[]);
  useEffect(()=>{last.current=null;smoother.current.reset()},[track]);
  useEffect(()=>{
    const el=canvas.current;
    if(!el || minimized || mode==='Выкл') return;
    const ctx=el.getContext('2d');
    if(!ctx) return;
    const classic = glyphs === ".:-=+*#%@" || !glyphs;
    const cyber = isCyberMode(mode);
    let alphabet = glyphs;
    const trackerSpec = isTracker && mode === 'Spectrum';
    if (classic && cyber) alphabet = cyberGlyphs[mode];
    if (classic && trackerSpec) alphabet = TRACKER_GLYPHS;
    if (classic && mode === "Terrain") alphabet = "/─\\";
    if (classic && mode === "Matrix") alphabet = "0123456789ABCDEF";
    const chars=symbols(alphabet);
    let atlasKey="";
    let paint: ReturnType<typeof glyphRenderer>;
    let grid=new Float32Array(0), depth=new Float32Array(0);
    const peaks=new Float32Array(mode==='COBALT SPECTRUM'?silentFrame.spectrum.length:0);
    const reducedMotion=matchMedia('(prefers-reduced-motion: reduce)');
    function draw(){
      if(!el || !ctx || document.hidden) return;
      const width=el.clientWidth, height=el.clientHeight, scale=window.devicePixelRatio;
      if(el.width!==Math.round(width*scale)||el.height!==Math.round(height*scale)){
        el.width=Math.round(width*scale); el.height=Math.round(height*scale);
      }
      ctx.setTransform(scale,0,0,scale,0,0);
      ctx.globalAlpha=1;
      ctx.clearRect(0,0,width,height);
      const frame=last.current??(track||cyber||trackerSpec||mode==='Ocean'||mode==='Album ASCII'?silentFrame:null);
      if(!frame) return;
      const pitch=cyber?Math.max(cell*.82,width/144):mode==='Ocean'?cell*.60:cell;
      const rowPitch=cyber?pitch*1.14:trackerSpec?Math.max(7,Math.round(pitch*1.15)):pitch*1.6;
      ctx.fillStyle=getComputedStyle(el).getPropertyValue('--ascii').trim() || '#e6fffc';ctx.font=(pitch*(trackerSpec?1.25:1.5))+'px Consolas, monospace';
      const columns=Math.max(1,Math.floor(width/pitch)), rows=Math.max(1,Math.floor(height/rowPitch));
      const colors=cyber&&palette==='Цвет темы'?cyberInks[mode]:palettes[palette]??[String(ctx.fillStyle)];
      const key=[scale,pitch,rowPitch,...colors].join("|");
      if(key!==atlasKey){paint=glyphRenderer(ctx,chars,colors,pitch,scale,rowPitch);atlasKey=key}
      if(trackerSpec){
        renderTrackerSpectrum(ctx,width,height,pitch,frame.spectrum,paint);
        return;
      }
      if(cyber){
        ctx.translate((width-columns*pitch)/2,(height-rows*rowPitch)/2);
        cyberScene(mode,columns,rows,frame,peaks,ornamentalMotion&&!reducedMotion.matches?phase.current:0,paint);
        return;
      }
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
            if(palette==='Радуга') paint(x,y,0.5+0.5*level,level,columns>1?x/(columns-1):0);
            else paint(x,y,level);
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
        visualRequest.current??=invoke<Frame|null>('visual_frame').finally(()=>{visualRequest.current=null});
        const frame=await visualRequest.current;
        if(active && frame && !document.hidden){
          const now=performance.now(),dt=Math.min(.25,Math.max(0,(now-previousTime)/1000));
          previousTime=now;
          frame.spectrum=smoother.current.step(frame.spectrum,gain,smooth,dt);
          frame.wave=frame.wave.map(([a,b])=>[Math.max(-1,a*gain),Math.min(1,b*gain)]);
          updateCobaltPeaks(peaks,frame.spectrum,dt);
          phase.current+=Math.max(...frame.spectrum)*2.4*dt;last.current=frame;draw();setError('')}
      }catch(e){if(active)setError(String(e))}
      finally{pending=false;if(active && !document.hidden)timer=setTimeout(tick,1000/fps)}
    }
    function visibility(){clearTimeout(timer);if(!document.hidden){previousTime=performance.now();draw();void tick()}}
    drawLoop.current={draw,visibility};
    draw();void tick();
    return ()=>{active=false;clearTimeout(timer);drawLoop.current=null};
  },[minimized,mode,playing,track,fps,gain,smooth,glyphs,cell,cover,palette,tint,contrast,invert,original,ornamentalMotion,isTracker]);
  return <section className="visualizer" ref={panel} data-off={mode==='Выкл'} data-variant={active.variants.visualizer}>
    <div><ModePicker mode={mode} cyber={showCyber} select={mode=>update({mode})}/><button disabled={mode==='Выкл'} aria-label={tr("Полный экран")} onClick={()=>{
      const action=document.fullscreenElement?document.exitFullscreen():panel.current?.requestFullscreen();
      action?.catch(e=>setError(String(e)));
    }}><svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2"><path d="M4 10V4h6m4 0h6v6m0 4v6h-6m-4 0H4v-6"/></svg></button></div>
    <canvas ref={canvas} aria-label={mode} hidden={mode==='Выкл'}/>
    {mode==="Album ASCII" && coverId===null && <small>{tr("У трека нет доступной обложки")}</small>}
    {settingsHost&&createPortal(<div className="visual-settings"><label>{tr("Режим визуализации")}<select value={mode} onChange={e=>update({mode:e.target.value as Mode})}>{modes.filter(m=>showCyber||!isCyberMode(m)).map(m=><option key={m} value={m}>{m==="Ocean"?tr("Морская волна"):tr(m)}</option>)}</select></label>
      {mode==='Album ASCII'&&<><label>{tr('Контраст')}<input type="range" style={{"--fill":(100*(contrast-0.5)/(2-0.5))+"%"} as React.CSSProperties} min=".5" max="2" step=".05" value={contrast} onChange={e=>update({contrast:e.target.valueAsNumber})}/><output>{contrast}</output></label><label>{tr('Инверсия')}<input type="checkbox" checked={!!invert} onChange={e=>update({invert:+e.target.checked})}/></label><label>{tr('Цвета обложки')}<input type="checkbox" checked={!!original} onChange={e=>update({original:+e.target.checked})}/></label></>}<label>FPS <input type="range" style={{"--fill":(100*(fps-8)/(40-8))+"%"} as React.CSSProperties} min="8" max="40" value={fps} onChange={e=>update({fps:e.target.valueAsNumber})}/><output>{fps}</output></label>
      <label>{tr("Чувствительность ")}<input type="range" style={{"--fill":(100*(gain-0.5)/(2-0.5))+"%"} as React.CSSProperties} min="0.5" max="2" step=".05" value={gain} onChange={e=>update({gain:e.target.valueAsNumber})}/><output>{gain}</output></label>
      <label>{tr("Сглаживание ")}<input type="range" style={{"--fill":(100*(smooth-0)/(0.85-0))+"%"} as React.CSSProperties} min="0" max=".85" step=".05" value={smooth} onChange={e=>update({smooth:e.target.valueAsNumber})}/><output>{smooth}</output></label>
      <label>{tr("Размер символа ")}<input type="range" style={{"--fill":(100*(cell-6)/(12-6))+"%"} as React.CSSProperties} min="6" max="12" value={cell} onChange={e=>update({cell:e.target.valueAsNumber})}/><output>{cell}</output></label>
      <label>{tr("Палитра ")}<select value={palette} onChange={e=>update({palette:e.target.value as typeof palette})}>{asciiPalettes.map(p=><option key={p} value={p}>{tr(p)}</option>)}</select></label>
      {palette==="Свой цвет" && <input aria-label={tr("Цвет символов")} type="color" value={tint} onChange={e=>update({tint:e.target.value})}/>}
      <label>{tr("Набор ")}<select value="" onChange={e=>{if(e.target.value)update({glyphs:e.target.value})}}><option value="">{tr("Выбрать…")}</option><option value="·∘○◌◎◉●">{tr("Пузырьки")}</option><option value="⠁⠃⠇⠏⠟⠿⣿">{tr("Брайль")}</option><option value="·░▒▓█">{tr("Блоки")}</option><option value=".:-=+*#%@">{tr("Классика")}</option></select></label>
      <label>{tr("Символы ")}<input value={glyphs} maxLength={32} onChange={e=>update({glyphs:e.target.value})} /></label></div>,settingsHost)}
    {error && <small role="alert">{errorText(error)}</small>}
  </section>;
}
