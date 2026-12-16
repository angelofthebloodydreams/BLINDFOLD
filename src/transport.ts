import {useCallback,useEffect,useRef,useState} from 'react';
import {invoke} from '@tauri-apps/api/core';
import {player,type Frame} from './ipc';
import {readEqSettings,saveEqSettings,type EqParams} from './eq';

type Repeat = 'off'|'one'|'all';
const defaults = {volume:0.65,position:0,repeat:'off' as Repeat,shuffle:false, sequence:[] as number[],cursor:-1};
function readSession(){
  try {
    const s=JSON.parse(localStorage.getItem('blindfold.transport')??'null');
    if(s && Number.isFinite(s.volume) && s.volume>=0 && s.volume<=1 && Number.isFinite(s.position) && s.position>=0 &&
       ['off','one','all'].includes(s.repeat) && typeof s.shuffle==='boolean') return {...s,sequence:Array.isArray(s.sequence)&&s.sequence.every(Number.isSafeInteger)?s.sequence:[],cursor:Number.isInteger(s.cursor)?s.cursor:-1} as typeof defaults;
  }catch{}
  return defaults;
}

export function useTransport(){
  const [settings,setSettings]=useState(readSession);
  const [eq,setEq]=useState<EqParams>(()=>readEqSettings(localStorage));
  const [frame,setFrame]=useState<Frame>({track:null,seekable:false,playing:false,position:0,volume:settings.volume});
  const [error,setError]=useState('');
  const [busy,setBusy]=useState(true);
  const pending=useRef(true);
  const revision=useRef(0);
  const eqRevision=useRef(0);
  const eqInFlight=useRef(0);
  const handledEnd=useRef(false);
  const saved=useRef(settings);
  const visited=useRef<number[]>([]);

  const persist=useCallback(()=>{
    try{localStorage.setItem('blindfold.transport',JSON.stringify(saved.current))}catch(e){setError(String(e))}
  },[]);
  const accept=useCallback((next:Frame)=>{
    setFrame(previous=>({...next,minimized:next.minimized ?? previous.minimized}));
    if(next.eq && eqInFlight.current===0)setEq(next.eq);
    if(!next.ended)handledEnd.current=false;
    const position=next.ended?0:Math.floor(next.position);
    if(position!==saved.current.position || next.volume!==saved.current.volume){
      saved.current={...saved.current,position,volume:next.volume};persist();
    }
  },[]);
  const act=useCallback(async(job:()=>Promise<Frame|null>)=>{
    if(pending.current)return;
    pending.current=true;revision.current++;setBusy(true);setError('');
    try{const result=await job();if(result)accept(result)}catch(e){setError(String(e))}
    finally{pending.current=false;setBusy(false)}
  },[accept]);
  const step=useCallback(async(current:Frame,back:boolean,automatic=false)=>{
    const {repeat,shuffle}=saved.current;
    if(automatic && repeat==='one')return player.control('play');
    const session=saved.current;
    const aligned=!!current.library_id && session.sequence[session.cursor]===current.library_id;
    const sequence=aligned?session.sequence:(current.library_id?[current.library_id]:[]);
    const cursor=aligned?session.cursor:sequence.length-1;
    if(shuffle){
      const target=cursor+(back?-1:1);
      if(target>=0 && target<sequence.length){
        const next=await player.playTrack(sequence[target]);
        saved.current={...saved.current,sequence,cursor:target};persist();return next;
      }
      if(back && sequence.length)return null;
    }
    if(current.library_id && !visited.current.includes(current.library_id))visited.current.push(current.library_id);
    const view=JSON.parse(localStorage.getItem("blindfold.playback.view")??"null");
    let id=await invoke<number|null>('adjacent_track',{view,current:current.library_id??null,back,shuffle,wrap:!automatic||repeat==='all',visited:visited.current});
    if(id===null && shuffle && (!automatic||repeat==='all')){
      visited.current=[];
      id=await invoke<number|null>('adjacent_track',{view,current:current.library_id??null,back,shuffle,wrap:true,visited:[]});
    }
    if(id===null)return null;
    const next=await player.playTrack(id);
    if(shuffle){const updated=[...sequence,id];saved.current={...saved.current,sequence:updated,cursor:updated.length-1};persist()}
    return next;
  },[]);
  useEffect(()=>{
    let live=true;
    let timer:ReturnType<typeof setTimeout>;
    async function poll(){
      const turn=revision.current;
      if(!pending.current){
        try{
          const next=await player.read();
          if(live && turn===revision.current){
            accept(next);
            if(next.ended && !handledEnd.current){
              handledEnd.current=true;
              await act(()=>step(next,false,true));
            }
          }
        }catch(e){if(live)setError(String(e))}
      }
      if(live)timer=setTimeout(poll,400);
    }
    async function start(){
      try{
        await invoke('listening_enabled',{enabled:localStorage.getItem('blindfold.history')!=='off'}).catch(()=>{});
        const {volume,position}=saved.current;
        const output=localStorage.getItem('blindfold.output')??'';
        const initialEq=readEqSettings(localStorage);
        let next:Frame;
        try{next=await invoke<Frame>('restore_player',{volume,position,output,eq:initialEq})}
        catch(e){
          const message=String(e);
          if(!output || !message.startsWith('OUTPUT_UNAVAILABLE:'))throw e;
          next=await invoke<Frame>('restore_player',{volume,position,output:'',eq:initialEq});
          localStorage.removeItem('blindfold.output');
          window.dispatchEvent(new Event('blindfold-output-changed'));
          if(live)setError(message.slice('OUTPUT_UNAVAILABLE:'.length));
        }
        const resumeVersion=localStorage.getItem('blindfold.update.resume');
        if(resumeVersion && live){
          const {current}=await invoke<{current:string}>('update_info');
          localStorage.removeItem('blindfold.update.resume');
          if(current===resumeVersion && next.track)next=await player.control('play');
        }
        if(live)accept(next);
      }catch(e){if(live)setError(String(e))}
      if(live){pending.current=false;setBusy(false);void poll()}
    }
    void start();
    return()=>{live=false;clearTimeout(timer)};
  },[act,accept,step]);
  function options(change:Partial<Pick<typeof defaults,'shuffle'|'repeat'>>){
    if(change.shuffle!==undefined && change.shuffle!==saved.current.shuffle){visited.current=[];saved.current={...saved.current,sequence:[],cursor:-1}}
    saved.current={...saved.current,...change};setSettings(saved.current);persist();
  }
  const manual=useCallback((job:()=>Promise<Frame|null>)=>act(async()=>{const next=await job();if(next){visited.current=[];saved.current={...saved.current,sequence:next.library_id?[next.library_id]:[],cursor:next.library_id?0:-1};persist()}return next}),[act,persist]);
  async function installUpdate(version:string){
    if(pending.current)throw new Error('Дождитесь завершения операции плеера.');
    pending.current=true;revision.current++;setBusy(true);
    try {
      const current=await player.read();
      saved.current={...saved.current,position:current.ended?0:current.position,volume:current.volume};
      localStorage.setItem('blindfold.transport',JSON.stringify(saved.current));
      if(current.playing)localStorage.setItem('blindfold.update.resume',version);
      else localStorage.removeItem('blindfold.update.resume');
      await invoke('install_update');
    } catch(error) {
      localStorage.removeItem('blindfold.update.resume');
      throw error;
    } finally {pending.current=false;setBusy(false)}
  }
  const updateEq=useCallback(async(next:EqParams)=>{
    const rev=++eqRevision.current;
    eqInFlight.current++;
    setError('');
    try{
      const accepted=await player.eqSet(next);
      if(rev===eqRevision.current){
        setEq(accepted);
        setFrame(previous=>({...previous,eq:accepted}));
        saveEqSettings(localStorage,accepted);
      }
    }catch(e){
      if(rev===eqRevision.current){
        setError(String(e));
        try{
          const actual=await player.eqRead();
          if(rev===eqRevision.current){
            setEq(actual);
            setFrame(previous=>({...previous,eq:actual}));
          }
        }catch{}
      }
    }finally{eqInFlight.current--}
  },[]);
  return {frame,eq,eqOverload:!!frame.eq_overload,updateEq,error,busy,act,manual,options,settings,installUpdate,step:(back:boolean)=>act(()=>step(frame,back))};
}
