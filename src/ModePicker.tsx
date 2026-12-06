import {tr} from './language';
import {useRef} from 'react';
import type {Mode} from './scenes';
import {cyberModes} from './cyberScenes';
const groups:[string,Mode[]][]=[
 ['Звук',['Spectrum','Waveform']],['Вода и рельеф',['Ocean','Fluid','Terrain','Водная рябь','Отблески']],
 ['Объём',['Torus','Sphere','Galaxy','Аэросферы']],['Символы',['Matrix','Particles','Album ASCII']]
];
const label=(m:Mode)=>m==='Ocean'?tr('Морская волна'):tr(m);
export function ModePicker({mode,select,cyber}:{mode:Mode;select:(m:Mode)=>void;cyber:boolean}){
 const dialog=useRef<HTMLDialogElement>(null);
 function choose(m:Mode){select(m);dialog.current?.close()}
 return <><button className="mode-trigger" aria-label={tr('Визуализатор: ')+label(mode)} aria-haspopup="dialog" onClick={()=>dialog.current?.showModal()}>{label(mode)} <svg width="14" height="14" viewBox="0 0 16 16" aria-hidden="true"><path d="m4 6 4 4 4-4" fill="none" stroke="currentColor" strokeWidth="1.7"/></svg></button>
 <dialog className="theme-dialog mode-picker" ref={dialog} aria-label={tr("Режим визуализации")}><header><h2>{tr("Визуализатор")}</h2><button aria-label={tr("Закрыть")} onClick={()=>dialog.current?.close()}>×</button></header>
 <div className="mode-groups">{(cyber?[['CYBERCORE',cyberModes] as const,...groups]:groups).map(([name,items])=><section key={name}><h3>{tr(name)}</h3>{items.map(m=><button key={m} aria-pressed={m===mode} onClick={()=>choose(m)}>{label(m)}</button>)}</section>)}</div>
 <button onClick={()=>choose('Выкл')}>{tr("Выключить")}</button></dialog></>
}
