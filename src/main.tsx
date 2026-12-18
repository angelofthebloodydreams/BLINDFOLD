import {errorText,language,tr} from './language';
import {useCallback,useEffect,useLayoutEffect,useRef,useState} from 'react';
import {createRoot} from 'react-dom/client';
import {listen} from '@tauri-apps/api/event';
import {invoke} from '@tauri-apps/api/core';
import {player,type Frame} from './ipc';
import {Library,type LibraryTrack,type PlaybackView} from './library';
import {useTransport} from './transport';
import './style.css';
import './library.css';
import './themes.css';
import './design.css';
import './atmospheres/aero.css';
import './atmospheres/cybercore.css';
import './ui/cyber-layout.css';
import './ui/cyber-components.css';
import './atmospheres/vista.css';
import './ui/orbital.css';
import './ui/catalog-surfaces.css';
import './ui/studio.css';
import './ui/eq.css';
import './ui/motion.css';
import './ui/atmosphere-universe.css';
import './ui/blindfold-mode.css';
import './ui/tracker-layout.css';
import {useVista} from './ui/Vista';
import {AtmosphereBackdrop} from './atmospheres/Backdrop';
import {WindowBar} from './WindowBar';
import {Divider} from './Divider';
import {ThemeSettings} from './ThemeSettings';
import {AtmosphereProvider,useAtmosphere} from './atmospheres/Provider';
import {Visualizer} from './Visualizer';

import {PlayerLayout} from './ui/PlayerLayout';
import {AudioOutput, NowPlaying, PlaybackControls} from './ui/PlaybackView';
import {EqSettings} from './ui/EqSettings';
import {AtmosphereUniverse} from './ui/AtmosphereUniverse';
import {BlindfoldOverlay} from './ui/BlindfoldOverlay';
import {shouldHideStageControls,shouldPollVisualizer,transitionBlindfold,type BlindfoldState} from './ui/blindfoldMode';

function App(){
  const {manifest,variants}=useAtmosphere();
  const vista=useVista();
  const settingsDialog=useRef<HTMLDialogElement>(null);
  const [universeOpen,setUniverseOpen]=useState(false);
  const [blindfold,setBlindfold]=useState<BlindfoldState>('off');
  const [stageIdle,setStageIdle]=useState(false);
  const [blackoutVisible,setBlackoutVisible]=useState(false);
  const [controlsFocused,setControlsFocused]=useState(false);
  const prevBlindfold=useRef<BlindfoldState>('off');
  const returnFocusRef=useRef<HTMLElement|null>(null);
  const libraryScrollRef=useRef(0);
  const navScrollRef=useRef(0);
  const stageIdleTimer=useRef<ReturnType<typeof setTimeout>|undefined>(undefined);
  const blackoutTimer=useRef<ReturnType<typeof setTimeout>|undefined>(undefined);
  const [libraryTools,setLibraryTools]=useState<HTMLDivElement|null>(null);
  const [visualSettings,setVisualSettings]=useState<HTMLDivElement|null>(null);
  const [,updateLanguage]=useState(0);useEffect(()=>{const update=()=>updateLanguage(v=>v+1);window.addEventListener('language-change',update);return()=>window.removeEventListener('language-change',update)},[]);
  const [systemError,setSystemError]=useState('');
  const {frame,eq,eqOverload,updateEq,error,busy,act,manual,settings,options,step,installUpdate}=useTransport();
  const enterBlindfold=useCallback(()=>{
    returnFocusRef.current=document.activeElement instanceof HTMLElement?document.activeElement:null;
    libraryScrollRef.current=document.querySelector('.library-content')?.scrollTop??0;
    navScrollRef.current=document.querySelector('.library-nav')?.scrollTop??0;
    if(settingsDialog.current?.open)settingsDialog.current.close();
    setUniverseOpen(false);
    setControlsFocused(false);
    setStageIdle(false);
    setBlindfold(prev=>transitionBlindfold(prev,'enter'));
  },[]);
  useLayoutEffect(()=>{
    const prev=prevBlindfold.current;
    prevBlindfold.current=blindfold;
    if(prev!=='off' && blindfold==='off'){
      const lib=document.querySelector<HTMLElement>('.library-content');
      const nav=document.querySelector<HTMLElement>('.library-nav');
      if(lib)lib.scrollTop=libraryScrollRef.current;
      if(nav)nav.scrollTop=navScrollRef.current;
      const target=returnFocusRef.current?.isConnected?returnFocusRef.current:document.querySelector<HTMLElement>('.blindfold-launch');
      target?.focus();
    }
  },[blindfold]);
  useEffect(()=>{
    clearTimeout(stageIdleTimer.current);
    clearTimeout(blackoutTimer.current);
    if(blindfold==='off'){setStageIdle(false);setBlackoutVisible(false);setControlsFocused(false);return}
    if(blindfold==='stage'){
      setBlackoutVisible(false);
      const schedule=()=>{
        clearTimeout(stageIdleTimer.current);
        if(frame.playing && !controlsFocused){
          stageIdleTimer.current=setTimeout(()=>setStageIdle(true),2800);
        }
      };
      if(!frame.playing || controlsFocused){
        if(controlsFocused || (!busy && !frame.ended))setStageIdle(false);
      } else schedule();
      const wake=()=>{setStageIdle(false);schedule()};
      const wakeOnTab=(e:KeyboardEvent)=>{if(e.key==='Tab')wake()};
      window.addEventListener('pointermove',wake);
      window.addEventListener('pointerdown',wake);
      window.addEventListener('keydown',wakeOnTab,true);
      return ()=>{
        clearTimeout(stageIdleTimer.current);
        window.removeEventListener('pointermove',wake);
        window.removeEventListener('pointerdown',wake);
        window.removeEventListener('keydown',wakeOnTab,true);
      };
    }
    const showAndSchedule=()=>{
      setBlackoutVisible(true);
      clearTimeout(blackoutTimer.current);
      if(!controlsFocused){
        blackoutTimer.current=setTimeout(()=>setBlackoutVisible(false),2500);
      }
    };
    const hideIfUnfocused=()=>{
      clearTimeout(blackoutTimer.current);
      if(!controlsFocused)blackoutTimer.current=setTimeout(()=>setBlackoutVisible(false),2500);
    };
    if(controlsFocused)setBlackoutVisible(true);
    else hideIfUnfocused();
    const wakeBlackoutOnTab=(e:KeyboardEvent)=>{if(e.key==='Tab')showAndSchedule()};
    window.addEventListener('pointermove',showAndSchedule);
    window.addEventListener('pointerdown',showAndSchedule);
    window.addEventListener('keydown',wakeBlackoutOnTab,true);
    return ()=>{
      clearTimeout(blackoutTimer.current);
      window.removeEventListener('pointermove',showAndSchedule);
      window.removeEventListener('pointerdown',showAndSchedule);
      window.removeEventListener('keydown',wakeBlackoutOnTab,true);
    };
  },[blindfold,frame.playing,frame.ended,busy,controlsFocused]);
  useEffect(()=>{
    if(blindfold==='off')return;
    function onEscape(e:KeyboardEvent){
      if(e.key==='Escape'){
        e.preventDefault();
        e.stopPropagation();
        setControlsFocused(false);
        setStageIdle(false);
        setBlindfold(prev=>transitionBlindfold(prev,'escape'));
      }
    }
    window.addEventListener('keydown',onEscape,true);
    return ()=>window.removeEventListener('keydown',onEscape,true);
  },[blindfold]);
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
  async function toggleFavorite(){
    if(!id)return;
    try{
      await invoke('edit_list',{edit:{[detail[1]?'remove':'add']:[2,id]}});
      setDetail([detail[0],!detail[1]]);
      window.dispatchEvent(new Event('lists-changed'));
    }catch(e){setSystemError(String(e))}
  }
  const openLibrarySettings=useCallback(()=>settingsDialog.current?.showModal(),[]);
  const playLibraryTrack=useCallback((track:LibraryTrack,view:PlaybackView)=>void manual(async()=>{
    const next=await player.playTrack(track.id);
    localStorage.setItem("blindfold.playback.view",JSON.stringify(view));
    return next;
  }),[manual]);
  const alert=error||systemError;
  return <>
    <AtmosphereBackdrop playing={frame.playing}/>
    <PlayerLayout vistaLayers={vista?.layers} preset={manifest.layout.preset} motionPaused={!!frame.minimized}
      blindfold={blindfold}
      blindfoldOverlay={<BlindfoldOverlay
        mode={blindfold}
        frame={frame}
        album={detail[0]}
        artVariant={variants.albumArtwork}
        busy={busy}
        hideControls={shouldHideStageControls({mode:blindfold,playing:frame.playing,idle:stageIdle,controlsFocused})}
        blackoutControlsVisible={blackoutVisible || controlsFocused}
        onStep={step}
        onPlayPause={()=>void act(()=>player.control(frame.playing?'pause':'play'))}
        onVolume={value=>void act(()=>player.control({volume:value/100}))}
        onAudioOnly={()=>{setControlsFocused(false);setBlackoutVisible(false);setBlindfold(prev=>transitionBlindfold(prev,'audio-only'));requestAnimationFrame(()=>document.querySelector<HTMLElement>('.blindfold-blackout')?.focus())}}
        onBackToStage={()=>{setControlsFocused(false);setStageIdle(false);setBlindfold(prev=>transitionBlindfold(prev,'back-to-stage'))}}
        onExit={()=>{setControlsFocused(false);setStageIdle(false);setBlindfold(prev=>transitionBlindfold(prev,'exit'))}}
        onControlsFocusChange={setControlsFocused}
      />}
      status={alert&&<aside role="alert">{errorText(alert)}</aside>} slots={{
      brand:<div className="brand" data-tauri-drag-region><img src="/art/brand-dark.svg" alt="BLINDFOLD"/><small>Close your eyes. Open your ears.</small>{(manifest.layout.preset==='cybercore'||manifest.layout.preset==='tracker94') && <b className="model-plate">{manifest.identity.name}</b>}</div>,
      libraryTools:<div id="library-tools" ref={setLibraryTools}/>,
      settings:<ThemeSettings dialog={settingsDialog} installUpdate={installUpdate} paused={!!frame.minimized} visualRef={setVisualSettings}
        onOpenUniverse={()=>setUniverseOpen(true)}
        audio={<><label>{tr("Устройство вывода")}<select aria-label={tr("Устройство вывода")} disabled={busy} value={output} onFocus={()=>void refreshDevices()}
          onChange={e=>{const id=e.target.value;void act(async()=>{const next=await invoke<Frame>("set_output",{id});localStorage.setItem("blindfold.output",id);setOutput(id);return next})}}>
          <option value="">{tr("Системное устройство")}</option><option value="wasapi-exclusive">WASAPI Exclusive · 24/96</option>{devices.map(([id,name])=><option key={id} value={id}>{name}</option>)}</select></label><EqSettings value={eq} overload={eqOverload} onChange={next=>void updateEq(next)}/></>}/>,
      openFile:<div className="header-actions"><button type="button" className="blindfold-launch" onClick={enterBlindfold}>Blindfold Mode</button><button disabled={busy} onClick={()=>manual(player.open)}>{tr("＋ Открыть файл")}</button></div>,
      windowControls:<WindowBar variant={variants.windowControls}/>,
      library:<Library toolbarHost={libraryTools} queuePanel={manifest.layout.preset==='cybercore'||manifest.layout.preset==='tracker94'} trackerMode={manifest.layout.preset==='tracker94'} busy={busy} current={id??null} minimized={!!frame.minimized}
        variants={variants} locale={language()} onOpenSettings={openLibrarySettings} onPlay={playLibraryTrack}/>,
      divider:<Divider vista={!!vista}/>,
      visualizer:<Visualizer minimized={!shouldPollVisualizer({mode:blindfold,minimized:!!frame.minimized,visualizerOff:false})} settingsHost={visualSettings} coverId={frame.cover??null} playing={frame.playing} track={t?.name??""}/>,
      nowPlaying:<NowPlaying frame={frame} album={detail[0]} favorite={detail[1]} onFavorite={toggleFavorite}
        artVariant={variants.albumArtwork} infoVariant={variants.trackInformation}/>,
      playbackControls:<PlaybackControls playSurface={vista?.play} frame={frame} busy={busy} shuffle={settings.shuffle} repeat={settings.repeat} variant={variants.playbackControls}
        onShuffle={()=>options({shuffle:!settings.shuffle})} onRepeat={()=>options({repeat:settings.repeat==='off'?'all':settings.repeat==='all'?'one':'off'})}
        onStep={step} onPlayPause={()=>act(()=>player.control(frame.playing?'pause':'play'))} onStop={()=>act(()=>player.control('stop'))}
        onSeek={seek=>act(()=>player.control({seek}))}/>,
      audioOutput:<AudioOutput frame={frame} busy={busy} split={manifest.layout.preset==='cybercore'} onVolume={value=>act(()=>player.control({volume:value/100}))}/>,
    }}/>
    <AtmosphereUniverse open={universeOpen} motionPaused={!!frame.minimized} onClose={()=>{
      setUniverseOpen(false);
      requestAnimationFrame(()=>document.querySelector<HTMLElement>('.settings-launch')?.focus());
    }}/>
  </>;
}
createRoot(document.getElementById('root')!).render(<AtmosphereProvider><App/></AtmosphereProvider>);

