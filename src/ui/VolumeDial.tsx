import {useState, type CSSProperties, type PointerEvent} from 'react';
import {useAtmosphere, useCybercoreAppearance} from '../atmospheres/Provider';
import {materialProps} from '../atmospheres/materials';
import {tr} from '../language';

export function VolumeDial({value, disabled, commit}: {
  value:number; disabled:boolean; commit:(value:number)=>void;
}) {
  const [draft,setDraft]=useState<number|null>(null);
  const {tokens}=useAtmosphere();
  const appearance=useCybercoreAppearance();
  const percent=draft??Math.round(value);

  function fromPointer(event:PointerEvent<HTMLInputElement>) {
    const box=event.currentTarget.getBoundingClientRect();
    const x=event.clientX-box.left-box.width/2;
    const y=event.clientY-box.top-box.height/2;
    if(Math.hypot(x,y)<box.width*.15)return percent;
    const degrees=Math.atan2(x,-y)*180/Math.PI;
    return Math.round(Math.max(0,Math.min(100,(degrees+135)/2.7)));
  }

  function finish(next:number) {
    setDraft(null);
    if(!disabled&&next!==Math.round(value))commit(next);
  }

  return <label className="volume-control volume-module">
    <span className="volume-readout" aria-hidden="true"><span>{tr('Громкость')}</span><strong>{percent}%</strong></span>
    <span className="volume-dial" style={{'--dial-angle':(percent*2.7-135)+'deg'} as CSSProperties}>
      <span {...materialProps('mechanical-metal',tokens?.materials.surfaces,appearance?.effects)} className="dial-face" aria-hidden="true"><span className="dial-needle"/></span>
      <input type="range" min={0} max={100} step={1} value={percent}
        aria-label={tr('Громкость')} aria-valuetext={percent+'%'} aria-disabled={disabled || undefined}
        onChange={event=>{if(!disabled)setDraft(event.currentTarget.valueAsNumber)}}
        onKeyDown={event=>{if(disabled&&['ArrowUp','ArrowDown','ArrowLeft','ArrowRight','PageUp','PageDown','Home','End'].includes(event.key))event.preventDefault()}}
        onKeyUp={event=>{if(draft!==null)finish(event.currentTarget.valueAsNumber)}}
        onBlur={()=>setDraft(null)}
        onPointerDown={event=>{
          if(event.button!==0||!event.isPrimary)return;
          event.preventDefault();
          if(disabled)return;
          event.currentTarget.focus();
          event.currentTarget.setPointerCapture(event.pointerId);
          setDraft(fromPointer(event));
        }}
        onPointerMove={event=>{
          if(event.currentTarget.hasPointerCapture(event.pointerId))setDraft(fromPointer(event));
        }}
        onPointerUp={event=>{
          if(event.currentTarget.hasPointerCapture(event.pointerId))finish(fromPointer(event));
        }}
        onPointerCancel={()=>setDraft(null)} onLostPointerCapture={()=>setDraft(null)}/>
    </span>
  </label>;
}
