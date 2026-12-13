import {useRef,useState} from 'react';
import {tr} from '../language';
import {presetName} from '../atmospheres/studio';

export function StudioPreset<T extends Record<string,number>>({values,defaults,presets,apply}:{
  values:Record<keyof T,number>;defaults:T;presets:Record<string,T>;apply:(patch:T)=>void;
}){
  return <label>{tr('Пресет материалов')}
    <select value={presetName(values,defaults,presets)} onChange={event=>{
      const key=event.target.value;
      if(key==='default')apply(defaults);
      else if(Object.hasOwn(presets,key))apply(presets[key]);
    }}>
      <option value="default">{tr('По умолчанию')}</option>
      {Object.keys(presets).map(name=><option key={name}>{name}</option>)}
      <option disabled value="custom">{tr('Свои параметры')}</option>
    </select>
  </label>;
}

export function StudioRange({token,label,hint,value:saved,reset,min=0,max=100,unit='%',change}:{
  token:string;label:string;hint:string;value:number;reset:number;min?:number;max?:number;unit?:string;change:(n:number)=>void;
}){
  // While dragging, patch only the CSS token and this row. Commit once on release.
  const [draft,setDraft]=useState<number|null>(null);
  const dragging=useRef(false);
  const pending=useRef<number|null>(null);
  const value=draft??saved;
  const name=tr(label);
  function commit(){
    dragging.current=false;
    if(pending.current===null)return;
    change(pending.current);
    pending.current=null;
    setDraft(null);
  }
  return <div className="studio-range">
    <span>{name}</span>
    <input type="range" min={min} max={max} value={value}
      aria-label={name} aria-description={tr(hint)} aria-valuetext={value+unit}
      style={{'--fill':100*(value-min)/(max-min)+'%'} as React.CSSProperties}
      onPointerDown={event=>{dragging.current=true;event.currentTarget.setPointerCapture(event.pointerId)}}
      onLostPointerCapture={commit} onBlur={commit}
      onChange={event=>{
        const next=event.target.valueAsNumber;
        if(!dragging.current){change(next);return}
        pending.current=next;
        setDraft(next);
        document.documentElement.style.setProperty(token,
          token==='--opacity'?(100-next)+'%':String(token.startsWith('--studio-')?next/100:next));
      }}/>
    <output aria-hidden="true">{value}{unit}</output>
    <button type="button" disabled={value===reset} onClick={()=>change(reset)}
      aria-label={tr('Сбросить')+' · '+name} title={tr('Сбросить')+' · '+reset+unit}>↺</button>
    <small>{tr(hint)}</small>
  </div>;
}
