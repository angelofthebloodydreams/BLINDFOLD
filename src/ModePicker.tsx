import {useRef} from 'react';
import type {Mode} from './scenes';
const groups:[string,Mode[]][]=[
 ['Звук',['Spectrum','Waveform']],['Вода и рельеф',['Ocean','Fluid','Terrain']],
 ['Объём',['Torus','Sphere','Galaxy']],['Символы',['Matrix','Particles','Album ASCII']]
];
const label=(m:Mode)=>m==='Ocean'?'Морская волна':m;
export function ModePicker({mode,select}:{mode:Mode;select:(m:Mode)=>void}){
 const dialog=useRef<HTMLDialogElement>(null);
 function choose(m:Mode){select(m);dialog.current?.close()}
 return <><button className="mode-trigger" aria-label={'Визуализатор: '+label(mode)} aria-haspopup="dialog" onClick={()=>dialog.current?.showModal()}>{label(mode)} ▦</button>
 <dialog className="theme-dialog mode-picker" ref={dialog} aria-label="Режим визуализации"><header><h2>Визуализатор</h2><button aria-label="Закрыть" onClick={()=>dialog.current?.close()}>×</button></header>
 <div className="mode-groups">{groups.map(([name,items])=><section key={name}><h3>{name}</h3>{items.map(m=><button key={m} aria-pressed={m===mode} onClick={()=>choose(m)}>{label(m)}</button>)}</section>)}</div>
 <button onClick={()=>choose('Выкл')}>Выключить</button></dialog></>
}
