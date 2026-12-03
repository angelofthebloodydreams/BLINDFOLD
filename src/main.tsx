import {errorText,tr} from './language';
import {useEffect,useState} from 'react';
import {createRoot} from 'react-dom/client';
import {listen} from '@tauri-apps/api/event';
import {invoke} from '@tauri-apps/api/core';
import {player,type Frame} from './ipc';
import {Cover, Library, formatTime as time} from './library';
import {useTransport} from './transport';
import './style.css';
import './library.css';
import './themes.css';
import './design.css';
import {Background} from './Aero';
import {WindowBar} from './WindowBar';
import {Divider} from './Divider';
import {ThemeSettings} from './ThemeSettings';
import {Visualizer} from './Visualizer';

function Slider({value,max,label,commit,disabled=false}:{value:number;max:number;label:string;commit:(n:number)=>void;disabled?:boolean}) {
  const [draft,setDraft]=useState<number|null>(null);
  function finish(n:number){setDraft(null);commit(n)}
  return <input type="range" style={{"--fill":(max?100*(draft??Math.min(value,max))/max:0)+"%"} as React.CSSProperties} aria-label={label} min={0} max={max} step={0.1} disabled={disabled} value={draft??Math.min(value,max)}
    onChange={e=>setDraft(e.target.valueAsNumber)} onPointerUp={e=>finish(e.currentTarget.valueAsNumber)}
    onKeyUp={e=>{if(draft!==null)finish(e.currentTarget.valueAsNumber)}} onBlur={()=>setDraft(null)} onPointerCancel={()=>setDraft(null)}/>;
}
function App(){
  const [visualSettings,setVisualSettings]=useState<HTMLDivElement|null>(null);
  const [,updateLanguage]=useState(0);useEffect(()=>{const update=()=>updateLanguage(v=>v+1);window.addEventListener('language-change',update);return()=>window.removeEventListener('language-change',update)},[]);
  const [systemError,setSystemError]=useState('');
  const {frame,error,busy,act,manual,settings,options,step,installUpdate}=useTransport();
  useEffect(()=>{
    function key(e:KeyboardEvent){
      if(e.repeat || e.ctrlKey || e.shiftKey || (e.target instanceof Element && e.target.closest("input,select,button,textarea,dialog")))return;
      if(e.code==="Space" && frame.track){e.preventDefault();void act(()=>player.control(frame.playing?"pause":"play"))}
      if(e.altKey && ["ArrowLeft","ArrowRight"].includes(e.code)){e.preventDefault();void step(e.code==="ArrowLeft")}
    }
    document.addEventListener("keydown",key);
    const handle=listen<string>("media-button",({payload})=>{
      if(payload==="next" || payload==="previous")void step(payload==="previous");
      else if(payload==="play" || payload==="pause" || payload==="stop")void act(()=>player.control(payload));
    });
    void handle.catch(e=>setSystemError(String(e)));
    void invoke("media_status",{title:frame.track?.name??"",artist:frame.artist??"",playing:frame.playing}).catch(e=>setSystemError("Медиаклавиши: "+e));
    return()=>{document.removeEventListener("keydown",key);void handle.then(stop=>stop()).catch(()=>{})};
  },[frame.track?.name,frame.playing,frame.library_id,act]);
  const [devices,setDevices]=useState<[string,string][]>([]);
  const [output,setOutput]=useState(localStorage.getItem("blindfold.output")??"");
  async function refreshDevices(){
    try{setDevices(await invoke<[string,string][]>("outputs"));setOutput(localStorage.getItem("blindfold.output")??"")}
    catch(e){setSystemError("Устройства вывода: "+String(e))}
  }
  useEffect(()=>{
    const refresh=()=>void refreshDevices();
    refresh();
    window.addEventListener('blindfold-output-changed',refresh);
    return ()=>window.removeEventListener('blindfold-output-changed',refresh);
  },[]);
  const t=frame.track;
  const id=frame.library_id;
  const [detail,setDetail]=useState<[string,boolean]>(['',false]);
  useEffect(()=>{let live=true;setDetail(['',false]);if(id)invoke<[string,boolean]>('track_detail',{id}).then(v=>{if(live)setDetail(v)}).catch(e=>setSystemError(String(e)));return()=>{live=false}},[id]);
  const duration=t?.duration??0;
  const info=t?[t.format,t.bits&&t.bits+tr(' бит'),(t.hz/1000).toLocaleString('ru')+tr(' кГц')].filter(Boolean).join(' · '):'FLAC / MP3 / WAV';
  return <><Background playing={frame.playing}/><main className="shell redesigned">
    <header data-tauri-drag-region><div className="brand" data-tauri-drag-region><img src="/art/brand-dark.svg" alt="BLINDFOLD"/><small>Close your eyes. Open your ears.</small></div><div id="library-tools"/><ThemeSettings installUpdate={installUpdate} paused={!!frame.minimized} visualRef={setVisualSettings} audio={<label>{tr("Устройство вывода")}<select aria-label={tr("Устройство вывода")} disabled={busy} value={output} onFocus={()=>void refreshDevices()}
        onChange={e=>{const id=e.target.value;void act(async()=>{const next=await invoke<Frame>("set_output",{id});localStorage.setItem("blindfold.output",id);setOutput(id);return next})}}>
        <option value="">{tr("Системное устройство")}</option><option value="wasapi-exclusive">WASAPI Exclusive · 24/96</option>{devices.map(([id,name])=><option key={id} value={id}>{name}</option>)}</select></label>}/><button disabled={busy} onClick={()=>manual(player.open)}>{tr("＋ Открыть файл")}</button><WindowBar/></header>
    <div className="workspace"><Library minimized={!!frame.minimized} busy={busy} current={frame.library_id ?? null} onPlay={(track,view) => void manual(async()=>{const next=await player.playTrack(track.id);localStorage.setItem("blindfold.playback.view",JSON.stringify(view));return next})}/><Divider/><Visualizer minimized={!!frame.minimized} settingsHost={visualSettings} coverId={frame.cover??null} playing={frame.playing} track={t?.name ?? ""}/></div>
    {(error||systemError)&&<aside role="alert">{errorText(error||systemError)}</aside>}
    <footer className="dock"><div className="now-playing"><Cover id={frame.cover??null}/><div><strong>{t?.name??tr('Ничего не играет')}</strong><small>{[frame.artist,detail[0]].filter(Boolean).join(' — ')}</small></div><button disabled={!id} title={tr("Избранное")} aria-pressed={detail[1]} onClick={async()=>{try{await invoke('edit_list',{edit:{[detail[1]?'remove':'add']:[2,id]}});setDetail([detail[0],!detail[1]]);window.dispatchEvent(new Event('lists-changed'))}catch(e){setSystemError(String(e))}}}>{detail[1]?'♥':'♡'}</button></div>
    <div className="deck"><div className="transport-buttons"><button title={tr("Вразброс")} aria-label={tr("Вразброс")} aria-pressed={settings.shuffle} onClick={()=>options({shuffle:!settings.shuffle})}>⤨</button><button title={tr("Предыдущий трек")} aria-label={tr("Предыдущий трек")} disabled={busy} onClick={()=>step(true)}><svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M5 4h2v16H5z M19 4v16L8 12z"/></svg></button><button className="play" title={tr(frame.playing?'Пауза':'Воспроизвести')} aria-label={tr(frame.playing?'Пауза':'Воспроизвести')} disabled={!t||busy} onClick={()=>act(()=>player.control(frame.playing?'pause':'play'))}><svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d={frame.playing?"M5 4h5v16H5z M14 4h5v16h-5z":"M6 3l14 9-14 9z"}/></svg></button><button title={tr("Следующий трек")} aria-label={tr("Следующий трек")} disabled={busy} onClick={()=>step(false)}><svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M17 4h2v16h-2z M5 4l11 8-11 8z"/></svg></button><button title={tr("Остановить")} aria-label={tr("Остановить")} disabled={!t||busy} onClick={()=>act(()=>player.control('stop'))}><svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M5 5h14v14H5z"/></svg></button><button title={tr(settings.repeat==='one'?'Повтор одного трека':settings.repeat==='all'?'Повтор всех треков':'Повтор выключен')} aria-label={tr(settings.repeat==='one'?'Повтор одного трека':settings.repeat==='all'?'Повтор всех треков':'Повтор выключен')} aria-pressed={settings.repeat!=='off'} onClick={()=>options({repeat:settings.repeat==='off'?'all':settings.repeat==='all'?'one':'off'})}>{settings.repeat==='one'?'↻₁':'↻'}</button></div><div className="timeline"><span>{time(frame.position)}</span><Slider value={frame.position} max={duration} disabled={busy||!frame.seekable} label={tr("Позиция")} commit={seek=>act(()=>player.control({seek}))}/><span>{duration?'−'+time(Math.max(0,duration-frame.position)):'—:—'}</span></div></div>
    <div className="audio-output">{frame.output_lost&&<small role="status">{tr("Вывод отключён. Выберите устройство или нажмите ▶ для повтора.")}</small>}<small>{t&&tr("Файл")+" · "}{info}</small>{frame.output_format&&<small>{tr("Вывод")} · {!frame.output_format.samples.includes('Exclusive')&&tr('Обычный')+' · '}{(frame.output_format.hz/1000).toLocaleString(document.documentElement.lang)}{tr(" кГц")} · {frame.output_format.channels} {tr("кан.")} · {frame.output_format.samples.toUpperCase()}</small>}<label className="volume-control" title={tr("Громкость")}><svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M3 9h4l5-4v14l-5-4H3z"/>{frame.volume>0?<><path d="M15 8a6 6 0 0 1 0 8"/>{frame.volume>.5&&<path d="M18 5a10 10 0 0 1 0 14"/>}</>:<path d="m16 9 5 6m0-6-5 6"/>}</svg><Slider label={tr("Громкость")} value={frame.volume*100} max={100} disabled={busy} commit={v=>act(()=>player.control({volume:v/100}))}/></label></div></footer>
  </main></>;
}
createRoot(document.getElementById('root')!).render(<App/>);

