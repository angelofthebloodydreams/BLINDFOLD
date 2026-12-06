import {errorText,tr,language,setLanguage} from './language';
import {UpdateSettings} from './UpdateSettings';
import {AeroSettings} from './Aero';
import {useEffect,useRef,useState,type RefObject} from 'react';
import {invoke} from '@tauri-apps/api/core';
import {fonts,readTheme,type Palette} from './themes';
import {legacyIds,registry} from './atmospheres/engine';
import {useAppearanceSettings,useAtmosphere} from './atmospheres/Provider';
import {cybercoreId} from './atmospheres/overrides';
import {CybercoreStudio} from './ui/CybercoreStudio';

export function ThemeSettings({audio,installUpdate,paused,visualRef,dialog}:{installUpdate:(version:string)=>Promise<void>;paused:boolean;audio:React.ReactNode;visualRef:(node:HTMLDivElement|null)=>void;dialog:RefObject<HTMLDialogElement|null>}){
  const [tab,setTab]=useState("Оформление");
  const active=useAtmosphere();
  const {select,update,reset,transitions,setTransitions,error:appearanceError}=useAppearanceSettings();
  const [error,setError]=useState('');
  const [resetTarget,setResetTarget]=useState<string|null>(null);
  const resetButton=useRef<HTMLButtonElement>(null);
  const resetConfirmation=useRef<HTMLDivElement>(null);

  const name=active.manifest.components.variant;
  const {id:activeId,name:atmosphereName}=active.manifest.identity;
  useEffect(()=>{
    if(resetTarget===activeId)resetConfirmation.current?.scrollIntoView({block:'nearest'});
  },[resetTarget,activeId]);
  const isAero=activeId===legacyIds.Aero;
  const custom=active.palette;
  const transparency=100-active.palette.opacity;
  function edit(values:Partial<Palette>){update(legacyIds.Custom,{palette:values})}
  function closeReset(){setResetTarget(null);resetButton.current?.focus()}
  const labels={surface:'Фон',ink:'Текст',accent:'Акцент',ascii:'ASCII'};
  return <dialog ref={dialog} id="player-settings" className="theme-dialog player-settings" aria-label={tr("Настройки")} data-variant={active.variants.settings} onClose={()=>setResetTarget(null)}><div className="settings-heading"><h2>{tr("Настройки")}</h2><button aria-label={tr("Закрыть")} onClick={()=>dialog.current?.close()}>×</button></div><div className="settings-tabs">{["Оформление","Звук","Визуализатор","Обновления"].map(t=><button key={t} aria-pressed={tab===t} onClick={()=>setTab(t)}>{tr(t)}</button>)}</div><section hidden={tab!=="Оформление"}>
      <label>{tr("Атмосфера")}<select value={activeId} onChange={e=>{setResetTarget(null);select(e.target.value)}}>
        {Array.from(registry.values(), ({identity})=><option key={identity.id} value={identity.id}>{identity.name}</option>)}</select></label>
      <label>{tr("Плавные переходы")}<input type="checkbox" checked={transitions}
        onChange={event=>setTransitions(event.target.checked)}/></label>
      {isAero && <label>{tr("Прозрачность стекла ")}{transparency}%
        <input aria-label={tr("Прозрачность стекла")} type="range" style={{"--fill":transparency+"%"} as React.CSSProperties} min="0" max="100" value={transparency}
          onChange={e=>update(activeId,{transparency:e.target.valueAsNumber})}/>
      </label>}
      {!isAero && name!=='Custom' && <label>{tr("Непрозрачность ")}{custom.opacity}%
        <input type="range" min="0" max="100" value={custom.opacity}
          style={{"--fill":custom.opacity+"%"} as React.CSSProperties}
          onChange={event=>update(activeId,{palette:{opacity:event.target.valueAsNumber}})}/>
      </label>}
      {activeId===cybercoreId && <CybercoreStudio/>}
      {name==='Custom' && <fieldset>
        {(Object.keys(labels) as (keyof typeof labels)[]).map(k=><label key={k}>{tr(labels[k])}
          <input type="color" value={custom[k]} onChange={e=>edit({[k]:e.target.value})}/></label>)}
        <label>{tr("Непрозрачность ")}{custom.opacity}% <input type="range" style={{"--fill":(100*(custom.opacity-0)/(100-0))+"%"} as React.CSSProperties} min="0" max="100" value={custom.opacity} onChange={e=>edit({opacity:e.target.valueAsNumber})}/></label>
        <label>{tr("Шрифт ")}<select value={custom.font} onChange={e=>edit({font:e.target.value as Palette['font']})}>{fonts.map(f=><option key={f}>{f}</option>)}</select></label>
        <button onClick={async()=>{try{await invoke('export_theme',{json:JSON.stringify({version:1,palette:custom},null,2)});setError('')}catch(e){setError(String(e))}}}>{tr("Экспорт JSON")}</button>
      </fieldset>}
      <button onClick={async()=>{try{const json=await invoke<string|null>('import_theme');if(json!==null){setResetTarget(null);select(legacyIds.Custom,{palette:readTheme(json)})}setError('')}catch(e){setError(String(e))}}}>{tr("Импорт JSON")}</button>
      {(error||appearanceError)&&<p role="alert">{errorText(error||appearanceError)}</p>}
      <label>{language()==='ru'?'Язык':'Language'}<select value={language()} onChange={e=>setLanguage(e.target.value)}><option value="ru">Русский</option><option value="en">English</option></select></label>{isAero&&<AeroSettings/>}
      <button ref={resetButton} aria-expanded={resetTarget===activeId} onClick={()=>setResetTarget(activeId)}>{tr("Сбросить настройки атмосферы")}</button>
      {resetTarget===activeId&&<div ref={resetConfirmation} role="group" aria-labelledby="reset-atmosphere-confirm">
        <p id="reset-atmosphere-confirm">{tr("Сбросить настройки атмосферы {name}?").replace('{name}',atmosphereName)}</p>
        <button onClick={()=>{reset(activeId);closeReset()}}>{tr("Сбросить")}</button>
        <button onClick={closeReset}>{tr("Отмена")}</button>
      </div>}
      </section><section hidden={tab!=="Звук"}>{audio}</section><section hidden={tab!=="Визуализатор"}><div ref={visualRef}/></section>
    <section hidden={tab!=="Обновления"}><UpdateSettings install={installUpdate} paused={paused} showUpdates={()=>{
      setTab("Обновления");
      if(!dialog.current?.open)dialog.current?.showModal();
    }}/></section></dialog>;
}
