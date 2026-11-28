import {useCallback,useEffect,useRef,useState} from 'react';
import {invoke} from '@tauri-apps/api/core';
import {player,type Frame} from './ipc';

type Repeat = 'off'|'one'|'all';
const defaults = {volume:0.65,position:0,repeat:'off' as Repeat,shuffle:false};
function readSession(){
  try {
    const s=JSON.parse(localStorage.getItem('blindfold.transport')??'null');
    if(s && Number.isFinite(s.volume) && s.volume>=0 && s.volume<=1 && Number.isFinite(s.position) && s.position>=0 &&
       ['off','one','all'].includes(s.repeat) && typeof s.shuffle==='boolean') return s as typeof defaults;
  }catch{}
  return defaults;
}

export function useTransport(){
  const [settings,setSettings]=useState(readSession);
  const [frame,setFrame]=useState<Frame>({track:null,seekable:false,playing:false,position:0,volume:settings.volume});
  const [error,setError]=useState('');
  const [busy,setBusy]=useState(true);
  const pending=useRef(true);
  const revision=useRef(0);
  const handledEnd=useRef(false);
  const saved=useRef(settings);
  const visited=useRef<number[]>([]);
  const history=useRef<number[]>([]);
  function persist(){
    try{localStorage.setItem('blindfold.transport',JSON.stringify(saved.current))}catch(e){setError(String(e))}
  }
  const accept=useCallback((next:Frame)=>{
    setFrame(next);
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
    if(back && shuffle && history.current.length){
      const previous=history.current.pop()!;
      return player.playTrack(previous);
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
    if(shuffle && current.library_id!==null && current.library_id!==undefined) history.current.push(current.library_id);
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
        const {volume,position}=saved.current;
        const output=localStorage.getItem('blindfold.output')??'';
        let next:Frame;
        try{next=await invoke<Frame>('restore_player',{volume,position,output})}
        catch(e){if(!output)throw e;next=await invoke<Frame>('restore_player',{volume,position,output:''});localStorage.removeItem('blindfold.output');if(live)setError(String(e))}
        if(live)accept(next);
      }catch(e){if(live)setError(String(e))}
      if(live){pending.current=false;setBusy(false);void poll()}
    }
    void start();
    return()=>{live=false;clearTimeout(timer)};
  },[act,accept,step]);
  function options(change:Partial<Pick<typeof defaults,'shuffle'|'repeat'>>){
    saved.current={...saved.current,...change};visited.current=[];history.current=[];setSettings(saved.current);persist();
  }
  function manual(job:()=>Promise<Frame|null>){visited.current=[];history.current=[];return act(job)}
  return {frame,error,busy,act,manual,options,settings,step:(back:boolean)=>act(()=>step(frame,back))};
}
