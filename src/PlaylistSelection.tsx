import {useEffect,useMemo,useRef,useState,type MouseEvent} from 'react';
import {tr} from './language';

type Selection = {all?:boolean;ids?:number[];excluded?:number[];range?:[number,number]};
export type PlaylistAction = 'remove'|{copy:number}|{move:number};
export function usePlaylistSelection(key:string, ids:number[]) {
  const [stored,setStored]=useState<{key:string;value:Selection}>({key,value:{}});
  const selection=stored.key===key?stored.value:{};
  const anchor=useRef<{key:string;id:number}|null>(null);
  const [showMenu,setShowMenu]=useState(false);
  useEffect(()=>{setShowMenu(false)},[key]);
  const positions=useMemo(()=>new Map(ids.map((id,index)=>[id,index])),[ids]);
  const selected=(id:number)=>{
    const range=selection.range?.map(item=>positions.get(item)??-1);
    const at=positions.get(id)??-1;
    return !selection.excluded?.includes(id) && !!(selection.all||selection.ids?.includes(id)||
      range?.every(i=>i>=0)&&at>=Math.min(...range)&&at<=Math.max(...range));
  };
  function set(value:Selection){setStored({key,value})}
  function clear(){set({});anchor.current=null;setShowMenu(false)}
  function choose(id:number,event:Pick<MouseEvent,'shiftKey'|'ctrlKey'|'metaKey'>,toggle=false){
    if(event.shiftKey&&anchor.current?.key===key){
      set({range:[anchor.current.id,id]});
      return;
    }
    anchor.current={key,id};
    if(toggle||event.ctrlKey||event.metaKey){
      if(selection.all||selection.range){
        set({...selection,ids:selected(id)?selection.ids:[...(selection.ids??[]),id],
          excluded:selected(id)?[...(selection.excluded??[]),id]:(selection.excluded??[]).filter(item=>item!==id)});
      }else{
        const ids=selection.ids??[];
        set({ids:ids.includes(id)?ids.filter(item=>item!==id):[...ids,id]});
      }
    }else set({ids:[id]});
  }
  return {selection,selected,choose,clear,selectAll:()=>set({all:true}),
    active:!!(selection.all||selection.range||selection.ids?.length),
    showMenu,setShowMenu};
}

export function PlaylistActions({lists,onAction,disabled}:{lists:{id:number;name:string}[];onAction:(action:PlaylistAction)=>void;disabled:boolean}){
  return <>
    <select aria-label={tr('Копировать выбранное')} disabled={disabled} value=""
      onChange={event=>onAction({copy:Number(event.target.value)})}>
      <option value="" disabled>{tr('Копировать выбранное')}</option>
      {lists.map(item=><option key={item.id} value={item.id}>{item.id<=2?tr(item.name):item.name}</option>)}
    </select>
    {lists.some(item=>item.id>2)&&<select aria-label={tr('Переместить выбранное')} disabled={disabled} value=""
      onChange={event=>onAction({move:Number(event.target.value)})}>
      <option value="" disabled>{tr('Переместить выбранное')}</option>
      {lists.filter(item=>item.id>2).map(item=><option key={item.id} value={item.id}>{item.name}</option>)}
    </select>}
    <button disabled={disabled} onClick={()=>onAction('remove')}>{tr('Убрать выбранное')}</button>
  </>;
}
