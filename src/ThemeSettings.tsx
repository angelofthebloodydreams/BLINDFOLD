import {errorText,tr,language,setLanguage} from './language';
import {UpdateSettings} from './UpdateSettings';
import {AeroSettings,resetAero} from './Aero';
import {useLayoutEffect,useRef,useState} from 'react';
import {invoke} from '@tauri-apps/api/core';
import {fonts,initial,names,presets,readTheme,type Name,type Palette} from './themes';

export function ThemeSettings({audio,installUpdate,paused,visualRef}:{installUpdate:(version:string)=>Promise<void>;paused:boolean;audio:React.ReactNode;visualRef:(node:HTMLDivElement|null)=>void}){
  const [tab,setTab]=useState("Оформление");
  const [state,setState]=useState(initial);
  const [error,setError]=useState('');
  const dialog=useRef<HTMLDialogElement>(null);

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
  return <dialog ref={dialog} id="player-settings" className="theme-dialog player-settings" aria-label={tr("Настройки")}><div className="settings-heading"><h2>{tr("Настройки")}</h2><button aria-label={tr("Закрыть")} onClick={()=>dialog.current?.close()}>×</button></div><div className="settings-tabs">{["Оформление","Звук","Визуализатор","Обновления"].map(t=><button key={t} aria-pressed={tab===t} onClick={()=>setTab(t)}>{tr(t)}</button>)}</div><section hidden={tab!=="Оформление"}>
      <label>{tr("Тема ")}<select value={name} onChange={e=>setState({...state,name:e.target.value as Name})}>
        {names.map(n=><option key={n}>{n}</option>)}</select></label>
      {name==='Aero' && <label>{tr("Прозрачность стекла ")}{state.transparency}%
        <input aria-label={tr("Прозрачность стекла")} type="range" style={{"--fill":(100*(state.transparency-0)/(100-0))+"%"} as React.CSSProperties} min="0" max="100" value={state.transparency}
          onChange={e=>setState({...state,transparency:e.target.valueAsNumber})}/>
      </label>}
      {name==='Custom' && <fieldset>
        {(Object.keys(labels) as (keyof typeof labels)[]).map(k=><label key={k}>{tr(labels[k])}
          <input type="color" value={custom[k]} onChange={e=>edit({[k]:e.target.value})}/></label>)}
        <label>{tr("Непрозрачность ")}{custom.opacity}% <input type="range" style={{"--fill":(100*(custom.opacity-0)/(100-0))+"%"} as React.CSSProperties} min="0" max="100" value={custom.opacity} onChange={e=>edit({opacity:e.target.valueAsNumber})}/></label>
        <label>{tr("Шрифт ")}<select value={custom.font} onChange={e=>edit({font:e.target.value as Palette['font']})}>{fonts.map(f=><option key={f}>{f}</option>)}</select></label>
        <button onClick={async()=>{try{await invoke('export_theme',{json:JSON.stringify({version:1,palette:custom},null,2)});setError('')}catch(e){setError(String(e))}}}>{tr("Экспорт JSON")}</button>
      </fieldset>}
      <button onClick={async()=>{try{const json=await invoke<string|null>('import_theme');if(json!==null)setState({...state,name:'Custom',custom:readTheme(json)});setError('')}catch(e){setError(String(e))}}}>{tr("Импорт JSON")}</button>
      {error&&<p role="alert">{errorText(error)}</p>}
      <label>{language()==='ru'?'Язык':'Language'}<select value={language()} onChange={e=>setLanguage(e.target.value)}><option value="ru">Русский</option><option value="en">English</option></select></label>{name==="Aero"&&<AeroSettings/>}<button onClick={()=>{resetAero();setState({name:"Aero",custom:presets.Custom,transparency:100-presets.Aero.opacity})}}>{tr("Сбросить оформление")}</button></section><section hidden={tab!=="Звук"}>{audio}</section><section hidden={tab!=="Визуализатор"}><div ref={visualRef}/></section>
    <section hidden={tab!=="Обновления"}><UpdateSettings install={installUpdate} paused={paused} showUpdates={()=>{
      setTab("Обновления");
      if(!dialog.current?.open)dialog.current?.showModal();
    }}/></section></dialog>;
}
