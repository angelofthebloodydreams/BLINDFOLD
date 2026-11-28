import {useLayoutEffect,useRef,useState} from 'react';
import {invoke} from '@tauri-apps/api/core';
import {fonts,initial,names,presets,readTheme,type Name,type Palette} from './themes';

export function ThemeSettings(){
  const [state,setState]=useState(initial);
  const [error,setError]=useState('');
  const dialog=useRef<HTMLDialogElement>(null);
  const file=useRef<HTMLInputElement>(null);
  const {name,custom}=state;
  useLayoutEffect(()=>{
    let active=true;
    invoke("aero_glass",{enabled:name==="Aero"}).catch(e=>{if(active)setError(String(e))});
    return ()=>{active=false};
  },[name]);
  useLayoutEffect(()=>{
    const root=document.documentElement;
    const p=name==='Custom'?custom:presets[name];
    root.dataset.theme=name;
    for(const [key,value] of Object.entries(p)){
      root.style.setProperty('--'+key,key==='opacity'?value+'%':String(value));
    }
    if(name==='Aero')root.style.setProperty('--opacity',(100-state.transparency)+'%');
    document.dispatchEvent(new Event('blindfold-theme'));
    try{localStorage.setItem('blindfold.theme.v1',JSON.stringify(state))}
    catch{setError('Не удалось сохранить оформление')}
  },[state,name,custom]);
  function edit(values:Partial<Palette>){setState({...state,name:'Custom',custom:{...custom,...values}})}
  const labels={surface:'Фон',ink:'Текст',accent:'Акцент',ascii:'ASCII'};
  return <><button className="theme-trigger" onClick={()=>dialog.current?.showModal()}>Оформление</button>
    <dialog ref={dialog} className="theme-dialog" aria-label="Оформление">
      <h2>Оформление</h2>
      <label>Тема <select value={name} onChange={e=>setState({...state,name:e.target.value as Name})}>
        {names.map(n=><option key={n}>{n}</option>)}</select></label>
      {name==='Aero' && <label>Прозрачность стекла {state.transparency}%
        <input aria-label="Прозрачность стекла" type="range" min="0" max="100" value={state.transparency}
          onChange={e=>setState({...state,transparency:e.target.valueAsNumber})}/>
      </label>}
      {name==='Custom' && <fieldset>
        {(Object.keys(labels) as (keyof typeof labels)[]).map(k=><label key={k}>{labels[k]}
          <input type="color" value={custom[k]} onChange={e=>edit({[k]:e.target.value})}/></label>)}
        <label>Непрозрачность {custom.opacity}% <input type="range" min="0" max="100" value={custom.opacity} onChange={e=>edit({opacity:e.target.valueAsNumber})}/></label>
        <label>Шрифт <select value={custom.font} onChange={e=>edit({font:e.target.value as Palette['font']})}>{fonts.map(f=><option key={f}>{f}</option>)}</select></label>
        <button onClick={async()=>{try{await invoke('export_theme',{json:JSON.stringify({version:1,palette:custom},null,2)});setError('')}catch(e){setError(String(e))}}}>Экспорт JSON</button>
      </fieldset>}
      <input ref={file} hidden type="file" accept=".json,application/json" onChange={async e=>{
        const f=e.target.files?.[0];e.target.value='';if(!f)return;
        try{if(f.size>65536)throw Error('Файл темы слишком велик');setState({...state,name:'Custom',custom:readTheme(await f.text())});setError('')}catch(e){setError(String(e))}
      }}/>
      <button onClick={()=>file.current?.click()}>Импорт JSON</button>
      {error&&<p role="alert">{error}</p>}
      <button onClick={()=>dialog.current?.close()}>Готово</button>
    </dialog></>;
}
