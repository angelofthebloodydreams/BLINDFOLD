import {useState, type CSSProperties} from 'react';
import {tr} from '../language';
import {Cover, formatTime as time} from '../library';
import type {materialProps} from '../atmospheres/materials';
import type {Frame} from '../ipc';
import type {ComponentVariant} from './layouts';
import {VolumeDial} from './VolumeDial';

function Slider({value,max,label,commit,disabled=false}: {
  value:number; max:number; label:string; commit:(value:number)=>void; disabled?:boolean;
}) {
  const [draft,setDraft]=useState<number|null>(null);
  function finish(value:number){setDraft(null);commit(value)}
  return <input type="range" style={{"--fill":(max?100*(draft??Math.min(value,max))/max:0)+"%"} as CSSProperties}
    aria-label={label} min={0} max={max} step={0.1} disabled={disabled} value={draft??Math.min(value,max)}
    onChange={event=>setDraft(event.target.valueAsNumber)} onPointerUp={event=>finish(event.currentTarget.valueAsNumber)}
    onKeyUp={event=>{if(draft!==null)finish(event.currentTarget.valueAsNumber)}}
    onBlur={()=>setDraft(null)} onPointerCancel={()=>setDraft(null)}/>;
}

export function NowPlaying({frame,album,favorite,onFavorite,artVariant,infoVariant}: {
  frame:Frame; album:string; favorite:boolean; onFavorite:()=>void; artVariant:ComponentVariant; infoVariant:ComponentVariant;
}) {
  const title=frame.track?.name??tr('Ничего не играет');
  const detail=[frame.artist,album].filter(Boolean).join(' — ');
  return <div className="now-playing">
    <Cover id={frame.cover??null} variant={artVariant}/>
    <div data-variant={infoVariant}>
      <strong title={infoVariant==='CYBERCORE'||infoVariant==='Aero'||infoVariant==='TRACKER94'?title:undefined}>{title}</strong>
      <small title={infoVariant==='CYBERCORE'||infoVariant==='Aero'||infoVariant==='TRACKER94'?detail:undefined}>{detail}</small>
    </div>
    <button disabled={!frame.library_id} title={tr("Избранное")} aria-pressed={favorite} onClick={onFavorite}>{favorite?'♥':'♡'}</button>
  </div>;
}

export function PlaybackControls({playSurface,frame,busy,shuffle,repeat,variant,onShuffle,onRepeat,onStep,onPlayPause,onStop,onSeek}: {
  playSurface?:ReturnType<typeof materialProps>;
  frame:Frame; busy:boolean; shuffle:boolean; repeat:'off'|'one'|'all'; variant:ComponentVariant;
  onShuffle:()=>void; onRepeat:()=>void; onStep:(back:boolean)=>void;
  onPlayPause:()=>void; onStop:()=>void; onSeek:(position:number)=>void;
}) {
  const duration=frame.track?.duration??0;
  const playLabel=tr(frame.playing?'Пауза':'Воспроизвести');
  const repeatLabel=tr(repeat==='one'?'Повтор одного трека':repeat==='all'?'Повтор всех треков':'Повтор выключен');
  const controlLabel=(label:string)=>({
    'aria-label':label,
    ...(variant==='CYBERCORE'?{'data-tooltip':label}:{title:label}),
  });
  return <div className="deck" data-variant={variant}>
    <div className="transport-buttons">
      <button {...controlLabel(tr("Вразброс"))} aria-pressed={shuffle} onClick={onShuffle}>⤨</button>
      <button {...controlLabel(tr("Предыдущий трек"))} disabled={busy} onClick={()=>onStep(true)}>
        <svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M5 4h2v16H5z M19 4v16L8 12z"/></svg>
      </button>
      <button {...playSurface} className="play" data-playing={variant==='CYBERCORE'?frame.playing:undefined} {...controlLabel(playLabel)} disabled={!frame.track||busy} onClick={onPlayPause}>
        <svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d={frame.playing?"M5 4h5v16H5z M14 4h5v16h-5z":"M6 3l14 9-14 9z"}/></svg>
      </button>
      <button {...controlLabel(tr("Следующий трек"))} disabled={busy} onClick={()=>onStep(false)}>
        <svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M17 4h2v16h-2z M5 4l11 8-11 8z"/></svg>
      </button>
      <button {...controlLabel(tr("Остановить"))} disabled={!frame.track||busy} onClick={onStop}>
        <svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M5 5h14v14H5z"/></svg>
      </button>
      <button {...controlLabel(repeatLabel)} aria-pressed={repeat!=='off'} onClick={onRepeat}>{repeat==='one'?'↻₁':'↻'}</button>
    </div>
    <div className="timeline">
      <span>{time(frame.position)}</span>
      <Slider value={frame.position} max={duration} disabled={busy||!frame.seekable} label={tr("Позиция")} commit={onSeek}/>
      <span>{duration?'−'+time(Math.max(0,duration-frame.position)):'—:—'}</span>
    </div>
  </div>;
}

export function AudioOutput({frame,busy,onVolume,split=false}: {frame:Frame; busy:boolean; onVolume:(value:number)=>void; split?:boolean}) {
  const {track,output_format:output,volume}=frame;
  const info=track?[track.format,track.bits&&track.bits+tr(' бит'),(track.hz/1000).toLocaleString('ru')+tr(' кГц')].filter(Boolean).join(' · '):'FLAC / MP3 / WAV';
  const details = <>
    {frame.output_lost&&<small role="status">{tr("Вывод отключён. Выберите устройство или нажмите ▶ для повтора.")}</small>}
    <small>{track&&tr("Файл")+" · "}{info}</small>
    {output&&<small>{tr("Вывод")} · {!output.samples.includes('Exclusive')&&tr('Обычный')+' · '}{(output.hz/1000).toLocaleString(document.documentElement.lang)}{tr(" кГц")} · {output.channels} {tr("кан.")} · {output.samples.toUpperCase()}</small>}
  </>;
  return <div className="audio-output">
    {split?<div className="output-details">{details}</div>:details}
    {split?<VolumeDial value={volume*100} disabled={busy} commit={onVolume}/>:<label className="volume-control" title={tr("Громкость")}>
      <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
        <path d="M3 9h4l5-4v14l-5-4H3z"/>{volume>0?<><path d="M15 8a6 6 0 0 1 0 8"/>{volume>.5&&<path d="M18 5a10 10 0 0 1 0 14"/>}</>:<path d="m16 9 5 6m0-6-5 6"/>}
      </svg>
      <Slider label={tr("Громкость")} value={volume*100} max={100} disabled={busy} commit={onVolume}/>
    </label>}
  </div>;
}
