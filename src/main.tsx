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
import {ThemeSettings} from './ThemeSettings';
import {Visualizer} from './Visualizer';

function Slider({value,max,label,commit,disabled=false}:{value:number;max:number;label:string;commit:(n:number)=>void;disabled?:boolean}) {
  const [draft,setDraft]=useState<number|null>(null);
  function finish(n:number){setDraft(null);commit(n)}
  return <input type="range" aria-label={label} min={0} max={max} step={0.1} disabled={disabled} value={draft??Math.min(value,max)}
    onChange={e=>setDraft(e.target.valueAsNumber)} onPointerUp={e=>finish(e.currentTarget.valueAsNumber)}
    onKeyUp={e=>{if(draft!==null)finish(e.currentTarget.valueAsNumber)}} onBlur={()=>setDraft(null)} onPointerCancel={()=>setDraft(null)}/>;
}
function App(){
  const [systemError,setSystemError]=useState('');
  const {frame,error,busy,act,manual,settings,options,step}=useTransport();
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
  useEffect(()=>{void refreshDevices()},[]);
  const t=frame.track;
  const duration=t?.duration??0;
  const info=t?[t.format,t.bits&&t.bits+' бит',(t.hz/1000).toLocaleString('ru')+' кГц'].filter(Boolean).join(' · '):'FLAC / MP3 / WAV';
  return <main className="shell">
    <header><div><b>BLINDFOLD</b><small>Close your eyes. Open your ears.</small></div><ThemeSettings/><button disabled={busy} onClick={()=>manual(player.open)}>＋ Открыть файл</button></header>
    <div className="workspace"><Library busy={busy} current={frame.library_id ?? null} onPlay={(track,view) => void manual(async()=>{const next=await player.playTrack(track.id);localStorage.setItem("blindfold.playback.view",JSON.stringify(view));return next})}/><Visualizer coverId={frame.cover??null} playing={frame.playing} track={t?.name ?? ""}/></div>
    {(error||systemError)&&<aside role="alert">{error||systemError}</aside>}
    <footer><div className="now-playing"><Cover id={frame.cover ?? null}/><div><strong>{t?.name ?? "Ничего не играет"}</strong><small>{[frame.artist, info].filter(Boolean).join(" · ")}</small></div></div><div className="timeline"><span>{time(frame.position)}</span><Slider value={frame.position} max={duration} disabled={busy||!frame.seekable} label="Позиция" commit={seek=>act(()=>player.control({seek}))}/><span>{duration?time(duration):'—:—'}</span></div>
    <div className="controls"><button className="play" disabled={!t||busy} aria-label={frame.playing?'Пауза':'Воспроизвести'} onClick={()=>act(()=>player.control(frame.playing?'pause':'play'))}>{frame.playing?'Ⅱ':'▶'}</button><button disabled={!t||busy} aria-label="Остановить" onClick={()=>act(()=>player.control('stop'))}>■</button><label>Громкость <Slider label="Громкость" value={frame.volume*100} max={100} disabled={busy} commit={v=>act(()=>player.control({volume:v/100}))}/></label></div>
    <div className="sequence"><button disabled={busy} onClick={()=>step(true)} aria-label="Предыдущий в очереди">◀◀</button><button disabled={busy} onClick={()=>step(false)} aria-label="Следующий в очереди">▶▶</button>
      <button aria-pressed={settings.shuffle} onClick={()=>options({shuffle:!settings.shuffle})}>Вразброс</button>
      <label>Повтор <select value={settings.repeat} onChange={e=>options({repeat:e.target.value as typeof settings.repeat})}><option value="off">Выкл</option><option value="one">Трек</option><option value="all">Очередь</option></select></label>
      <label>Вывод <select aria-label="Устройство вывода" disabled={busy} value={output} onFocus={()=>void refreshDevices()}
        onChange={e=>{const id=e.target.value;void act(async()=>{const next=await invoke<Frame>("set_output",{id});localStorage.setItem("blindfold.output",id);setOutput(id);return next})}}>
        <option value="">Системное устройство</option>{devices.map(([id,name])=><option key={id} value={id}>{name}</option>)}</select></label></div></footer>
  </main>;
}
createRoot(document.getElementById('root')!).render(<App/>);

