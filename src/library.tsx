import {PlaylistActions,usePlaylistSelection,type PlaylistAction} from './PlaylistSelection';
import {SearchFilters,searchSpec,type Filters,type SearchSpec,type SearchSort} from './SearchFilters';
import {NavIcon} from "./NavIcon";
import {computeTrackerNavSplit} from './ui/trackerNav';
import {ProgressBar} from './ui/ProgressBar';
import {errorText,language,tr} from './language';
import {createPortal} from 'react-dom';
import {Fragment, memo, useEffect, useLayoutEffect, useMemo, useRef, useState, type PointerEvent} from 'react';
import {listen} from '@tauri-apps/api/event';
import {invoke} from '@tauri-apps/api/core';
import type {ComponentVariants} from './ui/layouts';
import type {ComponentVariant} from './ui/layouts';

import {catalogFolders,catalogGroups,catalogTracks,type FolderRow, type CatalogGroup,type CatalogScope,type GroupKind} from './catalog';

export type LibraryTrack = {
  title:string; artist:string; cover:number|null;
  addedAt?:number|null;played_at?:number;event?:number;
  id: number; album: string; genre: string; year: number | null; duration: number;
};
type List = {id:number; name:string; count:number; duration:number};
type Edit = {add_search:[number,SearchSpec]} | {add_collection:[number,CatalogScope]} | {create:string} | {rename:[number,string]} | {delete:number} | {add:[number,number]} | {remove:[number,number]} | {queue_list:number} | {queue_album:[string,string]};
type Sort = 'title' | 'artist' | 'album' | 'genre' | 'year' | 'recent';
export type PlaybackView={album:[string,string]|null;query:string;sort:Sort;list:number|null;scope?:CatalogScope;search?:SearchSpec};
type Report = {processed: number; indexed: number; skipped: number; unavailable: number};
const scanStages = {
  discovering: 'Поиск аудиофайлов…',
  reading: 'Чтение метаданных…',
  saving: 'Сохранение медиатеки…'
};
type ScanEvent =
  | {state: 'progress'; stage: keyof typeof scanStages; processed: number; total: number | null; found: number}
  | {state: 'completed'; report: Report}
  | {state: 'cancelled'}
  | {state: 'failed'; error: string};

export function Cover({id,variant,lazy=false}: {id: number | null; variant:ComponentVariant; lazy?:boolean}) {
  const element=useRef<HTMLSpanElement>(null);
  const [visible,setVisible]=useState(false);
  useEffect(()=>{
    if (!lazy || visible || !element.current) return;
    const observer=new IntersectionObserver(entries=>{
      if(entries.some(entry=>entry.isIntersecting)){setVisible(true);observer.disconnect()}
    },{rootMargin:"160px"});
    observer.observe(element.current);
    return ()=>observer.disconnect();
  },[lazy,visible]);
  const [url, setUrl] = useState('');
  useEffect(() => {
    setUrl('');
    if (id === null || (lazy && !visible)) return;
    let active = true;
    let objectUrl = '';
    void invoke<ArrayBuffer>('library_cover', {id}).then(data => {
      if (!active) return;
      objectUrl = URL.createObjectURL(new Blob([data]));
      setUrl(objectUrl);
    }).catch(() => {});
    return () => {
      active = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [id,lazy,visible]);
  return <span ref={element} className="cover" aria-hidden="true" data-variant={variant}>
    {url ? <img src={url} alt="" loading="lazy" onError={() => setUrl('')}/> : <span>♫</span>}
  </span>;
}

const pageSize = 60;
const sorts: Record<Exclude<Sort,'recent'>, string> = {
  title: 'По названию', artist: 'По исполнителю', album: 'По альбому', genre: 'По жанру', year: 'По году',
};

export function formatTime(seconds: number) {
  const whole = Math.floor(seconds);
  return Math.floor(whole / 60) + ':' + String(whole % 60).padStart(2, '0');
}

function ScanStatus({state, cancelling, minimized, onCancel}: {
  state: ScanEvent; cancelling: boolean; minimized: boolean; onCancel: () => void;
}) {
  if (state.state === 'failed') {
    return <p className="library-status" role="alert">{tr('Ошибка сканирования')}. {errorText(state.error)}</p>;
  }
  if (state.state === 'cancelled') {
    return <p className="library-status" role="status">{tr('Сканирование отменено')}</p>;
  }
  if (state.state === 'completed') {
    const {processed, indexed, skipped, unavailable} = state.report;
    return <p className="library-status" role="status">
      {tr('Сканирование завершено')} · {tr('Обработано:')} {processed} · {tr('Добавлено:')} {indexed} · {tr('Пропущено:')} {skipped} · {tr('Недоступных папок:')} {unavailable}
    </p>;
  }
  const stage = tr(scanStages[state.stage]);
  const percent = state.total === null ? undefined : state.total === 0 ? 100 : Math.floor(100 * state.processed / state.total);
  return <div className="scan-status">
    <div className="scan-status-copy">
      <strong role="status">{cancelling ? tr('Завершение сканирования…') : stage}</strong>
      <span>{state.total === null ? `${tr('Найдено:')} ${state.found}` : `${tr('Обработано:')} ${state.processed} / ${state.total} · ${percent}%`}</span>
    </div>
    <div className="scan-status-controls">
      <ProgressBar label={stage} paused={minimized} percent={percent}
        description={state.total === null ? undefined : `${tr("Обработано:")} ${state.processed} / ${state.total}`}/>
      <button type="button" disabled={cancelling} onClick={onCancel}>{tr('Отмена')}</button>
    </div>
  </div>;
}

function QueuePanel({revision, count, current, busy, open, onPlay, trackerMode}: {
  revision:number; count:number; current:number|null; busy:boolean; open:()=>void;
  onPlay:(track:LibraryTrack, view:PlaybackView)=>void; trackerMode?:boolean;
}) {
  const [rows,setRows]=useState<LibraryTrack[]>([]);
  const [error,setError]=useState('');
  useEffect(()=>{
    let active=true;
    invoke<LibraryTrack[]>('list_tracks',{list:1,query:'',offset:0}).then(result=>{
      if(active){setRows(result.slice(0,pageSize));setError('')}
    }).catch(e=>{if(active){setRows([]);setError(String(e))}});
    return ()=>{active=false};
  },[revision]);
  return <section className="queue-monitor" aria-label={tr('Очередь')}>
    <button className="queue-heading" onClick={open}>{tr('Очередь')} · {count}<span aria-hidden="true"> ↗</span></button>
    {error && <p role="alert">{errorText(error)}</p>}
    {count===0 && !error && <p>{tr('Список пока пуст.')}</p>}
    <ol>{rows.map((track,index)=><li key={track.id}><button type="button" aria-disabled={busy || undefined} title={track.title} aria-current={current===track.id ? 'true' : undefined}
      onClick={()=>{if(!busy)onPlay(track,{list:1,query:'',sort:'title',album:null})}}>
      <span className="queue-index" aria-hidden="true">{trackerMode && current===track.id ? '▶' : String(index+1).padStart(2,'0')}</span><strong>{track.title}</strong><time>{formatTime(track.duration)}</time>
    </button></li>)}</ol>
  </section>;
}

type ViewKind = GroupKind | 'tracks' | 'folders' | 'history' | 'recent' | 'search';
type Route = {kind:ViewKind; folder?:FolderRow; scope:CatalogScope; entity?:{kind:GroupKind; name:string}};
type HistoryFrame = {route:Route; query:string; sort:Sort; page:number; top:number};
const sections:Record<ViewKind,string>={artists:'Исполнители',albums:'Альбомы',genres:'Жанры',tracks:'Треки',folders:'Папки',history:'История прослушивания',recent:'Недавно добавленные',search:'Расширенный поиск'};
const unknown:Record<GroupKind,string>={artists:'Неизвестный исполнитель',albums:'Без альбома',genres:'Неизвестный жанр'};
function nameOf(kind:GroupKind,name:string) {return name.trim() ? name : tr(unknown[kind])}
function collectionDuration(seconds:number) {
  const total=Math.max(0,Math.floor(seconds));
  if(total>=3600) return `${Math.floor(total/3600)}:${String(Math.floor(total/60)%60).padStart(2,'0')}:${String(total%60).padStart(2,'0')}`;
  return formatTime(total);
}
function groupSummary(kind:GroupKind,row:CatalogGroup) {
  const number=new Intl.NumberFormat(language());
  return [
    kind==='genres' && `${tr('Исполнители')} ${number.format(row.artists)}`,
    kind!=='albums' && `${tr('Альбомы')} ${number.format(row.albums)}`,
    kind==='albums' && row.year!==null && row.year,
    `${number.format(row.tracks)} ${tr('тр.')}`,
    collectionDuration(row.duration),
    kind==='albums' && row.discs>0 && `${tr('Диски')} ${number.format(row.discs)}`,
  ].filter(Boolean).join(' · ');
}

function folderName(path:string) {
  return path.split(/[\\/]/).filter(Boolean).at(-1)??path;
}
function dateGroup(seconds:number|null|undefined, locale:string) {
  return seconds==null?tr('Дата добавления неизвестна'):new Date(seconds*1000).toLocaleDateString(locale,{dateStyle:'long'});
}

export const Library=memo(function Library({onPlay, busy, current, minimized, toolbarHost, variants, onOpenSettings, queuePanel, trackerMode=false, locale}: {
  onPlay: (track: LibraryTrack, view:PlaybackView) => void; busy: boolean; current: number | null; minimized: boolean;
  toolbarHost: HTMLDivElement|null; variants: ComponentVariants; onOpenSettings:()=>void; queuePanel:boolean; trackerMode?:boolean; locale:string;
}) {
  const [route,setRoute]=useState<Route>({kind:'albums',scope:{}});
  const [trackerPane,setTrackerPane]=useState<'library'|'queue'>('library');
  const navRef=useRef<HTMLElement>(null);
  const probeRef=useRef<HTMLDivElement>(null);
  const moreBtnRef=useRef<HTMLButtonElement>(null);
  const moreMenuRef=useRef<HTMLDivElement>(null);
  const [moreOpen,setMoreOpen]=useState(false);
  const [morePos,setMorePos]=useState<{top:number;right:number}>({top:0,right:8});
  const [visibleNavCount,setVisibleNavCount]=useState<number>(Infinity);
  const [history,setHistory]=useState<HistoryFrame[]>([]);
  const [recording,setRecording]=useState(()=>localStorage.getItem('blindfold.history')!=='off');
  const [confirmClear,setConfirmClear]=useState(false);
  const [historyRevision,setHistoryRevision]=useState(0);
  const [lists,setLists]=useState<List[]>([]);
  const [list,setList]=useState<number|null>(null);
  const playlistDialog=useRef<HTMLDialogElement>(null);
  const deleteDialog=useRef<HTMLDialogElement>(null);
  const [draft,setDraft]=useState('');
  const [creating,setCreating]=useState(false);
  const [editing,setEditing]=useState(false);
  const [query, setQuery] = useState('');
  const [sort, setSort] = useState<Sort>('title');
  const [filters,setFilters]=useState<Filters>({});
  const [searchSort,setSearchSort]=useState<SearchSort>('title');
  const [descending,setDescending]=useState(false);
  const [page, setPage] = useState(0);
  const section=useRef<HTMLElement>(null), sentinel=useRef<HTMLDivElement>(null);
  const restore=useRef<{top:number;page:number}|null>(null);
  const [revision, setRevision] = useState(0);
  const [scanState, setScanState] = useState<ScanEvent | null>(null);
  const [requesting, setRequesting] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const scanning = scanState?.state === 'progress';
  const [report, setReport] = useState('');
  const [error, setError] = useState('');
  const [loadError, setLoadError] = useState('');
  const [result,setResult]=useState<{groups:CatalogGroup[];folders:FolderRow[];tracks:LibraryTrack[];total:number|null;detail:CatalogGroup|null;more:boolean;key:string;base:string}|null>(null);

  async function scan(chooseFolder: boolean) {
    setRequesting(true);
    setError('');
    try {
      await invoke('scan_library', {chooseFolder});
    } catch (e) {
      setError(String(e));
    } finally {
      setRequesting(false);
    }
  }

  async function cancelScan() {
    setCancelling(true);
    try {
      await invoke<boolean>('cancel_library_scan');
    } catch (e) {
      setError(String(e));
      setCancelling(false);
    }
  }

  useEffect(()=>{let live=true;invoke<List[]>('lists').then(rows=>{if(live)setLists(rows)}).catch(e=>{if(live)setError(String(e))});return()=>{live=false}},[revision]);
  async function edit(action:Edit){
    try{await invoke('edit_list',{edit:action});setPage(0);setRevision(v=>v+1);setError('');return true}
    catch(e){setError(String(e));return false}
  }
  const activeList=lists.find(item=>item.id===list);
  useEffect(() => {
    let live = true;
    const handles = [
      listen<ScanEvent>('library-scan', ({payload}) => {
        if (!live) return;
        setScanState(payload);
        if (payload.state !== 'progress') setCancelling(false);
        if (payload.state === 'completed') {
          setPage(0);
          setRevision(value => value + 1);
        }
      }),
      listen<string>('library-import-error', ({payload}) => {
        if (live) setError(payload);
      })
    ];
    void Promise.all(handles).then(() => {
      if (live) void scan(false);
    }).catch(e => { if (live) setError(String(e)); });
    return () => {
      live = false;
      handles.forEach(handle => void handle.then(stop => stop()).catch(() => {}));
    };
  }, []);
  const {kind,scope,entity,folder}=route;
  // Locale changes must update the memoized library and its formatted dates.
  const userLocale=locale;
  const grouped=kind==='artists'||kind==='albums'||kind==='genres';
  const dated=kind==='history'||kind==='recent';
  const showTracks=list!==null || !grouped && (kind!=='folders'||!!folder);
  const searching=kind==='search';
  const spec=useMemo(()=>searchSpec(query,filters,searchSort,descending),[query,filters,searchSort,descending]);
  const canActOnCollection=!!entity||!!folder||searching;
  const rootKind=history[0]?.route.kind??kind;
  const baseKey=JSON.stringify([route,query,revision,sort,list,kind==='history'?historyRevision:null,searching?spec:null]);
  const resultKey=JSON.stringify([baseKey,page]);
  const visible=result?.base===baseKey?result:null;
  const inputs=JSON.stringify([query,searching?filters:null]);
  const debounce=useRef({inputs,until:0});
  const activeSort=kind==='recent'?'recent':scope.album?'title':sort;
  const [starting,setStarting]=useState(false);
  const [playlistBusy,setPlaylistBusy]=useState(false);
  const [dropTarget,setDropTarget]=useState<number|null>(null);
  const dragTrack=useRef<{pointer:number;list:number;track:number;x:number;y:number;moving:boolean}|null>(null);
  const suppressDragClick=useRef(false);
  const personal=list!==null&&list>2;
  const tracks=visible?.tracks;
  const trackIds=useMemo(()=>tracks?.map(track=>track.id)??[],[tracks]);
  const selection=usePlaylistSelection(JSON.stringify([list,query]),trackIds);
  const listDestinations=lists.filter(item=>item.id!==list);

  function playlistDragTarget(event:PointerEvent<HTMLUListElement>) {
    const row=document.elementFromPoint(event.clientX,event.clientY)?.closest<HTMLLIElement>('li[data-track]');
    return row && event.currentTarget.contains(row) ? row : null;
  }

  function endPlaylistDrag(event:PointerEvent<HTMLUListElement>,drop:boolean) {
    const drag=dragTrack.current;
    if(!drag||drag.pointer!==event.pointerId)return;
    dragTrack.current=null;
    setDropTarget(null);
    if(!drag.moving||!drop||list!==drag.list||query||playlistBusy)return;
    const row=playlistDragTarget(event);
    if(!row)return;
    const target=Number(row.dataset.track);
    if(target===drag.track)return;
    const bounds=row.getBoundingClientRect();
    const after=event.clientY>bounds.top+bounds.height/2;
    void playlistOperation('playlist_reorder',{list,track:drag.track,target,after});
  }

  async function playlistOperation(command:string,args:Record<string,unknown>,keepScroll=true){
    if(playlistBusy)return false;
    const key=baseKey;
    setPlaylistBusy(true);
    setError('');
    try {
      await invoke(command,args);
      if(keepScroll&&latest.current===key)restore.current={page,top:section.current?.scrollTop??0};
      setPage(0);
      setRevision(value=>value+1);
      return true;
    } catch (error) {
      setError(String(error));
      return false;
    } finally {setPlaylistBusy(false)}
  }
  async function batch(action:PlaylistAction){
    if(!personal||!selection.active)return;
    if(await playlistOperation('playlist_batch',{list,selection:{...selection.selection,query},action})){
      selection.clear();
    }
  }
  async function importPlaylist(){
    if(playlistBusy)return;
    setPlaylistBusy(true);
    setError('');
    try{
      const data=await invoke<{name:string;added:number;missing:number;duplicates:number}|null>('playlist_import');
      if(!data)return;
      setRevision(value=>value+1);
      setPage(0);
      setReport(tr('Импортировано: {added} · Пропущено: {missing} · Дубликаты: {duplicates}')
        .replace('{added}',String(data.added)).replace('{missing}',String(data.missing)).replace('{duplicates}',String(data.duplicates)));
      if(playlistDialog.current?.open)playlistDialog.current.close();
    }catch(error){setError(String(error))}
    finally{setPlaylistBusy(false)}
  }

  useEffect(() => {
    let active = true;
    setLoadError('');
    if(page===0)setResult(null);
    if(debounce.current.inputs!==inputs){
      debounce.current={inputs,until:performance.now()+(searching?200:120)};
    }
    const wait=Math.max(0,debounce.current.until-performance.now());
    const timer=setTimeout(async()=>{
      try {
        const offset=page*pageSize;
        const [groups,catalogRows,detail,folders,searchResult]=await Promise.all([
          list===null && grouped ? catalogGroups(kind,scope,query,offset) : [],
          list!==null ? invoke<LibraryTrack[]>('list_tracks',{list,query,offset})
            : kind==='history' ? invoke<LibraryTrack[]>('listening_page',{query,offset})
            : showTracks && !searching ? catalogTracks({scope,query,sort:activeSort,offset}) : [],
          page===0 && entity ? catalogGroups(entity.kind,scope,'',0) : [],
          kind==='folders'&&!folder?.file ? catalogFolders(scope.folder_root??null,folder?.path??null,query,offset):[],
          searching?invoke<{tracks:LibraryTrack[];total:number|null}>('search_tracks',{spec,offset}):null,
        ]);
        if(!active)return;
        const tracks=searchResult?.tracks??catalogRows;
        setResult(previous=>({
          key:resultKey,base:baseKey,total:page===0?searchResult?.total??null:previous?.total??null,
          groups:[...(page && previous?.base===baseKey ? previous.groups : []),...groups.slice(0,pageSize)],
          folders:[...(page && previous?.base===baseKey ? previous.folders : []),...folders.slice(0,pageSize)],
          tracks:[...(page && previous?.base===baseKey ? previous.tracks : []),...tracks.slice(0,pageSize)],
          detail:page===0 ? detail[0]??null : previous?.detail??null,
          more:groups.length>pageSize||tracks.length>pageSize||folders.length>pageSize,
        }));
      } catch (e) {
        if(active)setLoadError(String(e));
      }
    },wait);
    return ()=>{active=false;clearTimeout(timer)};
  },[route,page,query,revision,activeSort,list,baseKey,resultKey,searching,spec,inputs]);

  useLayoutEffect(()=>{
    if(!result||result.key!==resultKey||!sentinel.current)return;
    const pending=restore.current;
    if(pending){
      if(page<pending.page&&result.more){setPage(page+1);return}
      if(section.current)section.current.scrollTop=pending.top;
      restore.current=null;
    }
    if(!result.more)return;
    const observer=new IntersectionObserver(entries=>{
      if(entries[0].isIntersecting&&section.current?.dataset.resultKey===resultKey){
        observer.disconnect();
        setPage(page+1);
      }
    },{root:section.current,rootMargin:'100px'});
    observer.observe(sentinel.current);
    return ()=>observer.disconnect();
  },[result,resultKey,page]);

  function resetPage() {
    restore.current=null;
    setPage(0);
    if(section.current)section.current.scrollTop=0;
  }
  function navigate(next:ViewKind){
    setTrackerPane('library');
    setRoute({kind:next,scope:{}});
    setHistory([]);
    setList(null);
    setEditing(false);
    setQuery('');
    setSort('title');
    resetPage();
  }
  function openGroup(kind:GroupKind, group:CatalogGroup){
    setTrackerPane('library');
    const next={...scope};
    if(kind==='artists')next.artist=group.key;
    if(kind==='genres')next.genre=group.key;
    if(kind==='albums')next.album=[group.key,group.album_artist??''];
    setHistory(previous=>[...previous,{route,query,sort,page,top:section.current?.scrollTop??0}]);
    setRoute({kind:kind==='artists'?'albums':kind==='genres'?'artists':'tracks',scope:next,entity:{kind,name:group.title}});
    setQuery('');
    setSort('title');
    resetPage();
  }
  function openFolder(next:FolderRow) {
    setTrackerPane('library');
    setHistory(previous=>[...previous,{route,query,sort,page,top:section.current?.scrollTop??0}]);
    setRoute({kind:'folders',folder:next,scope:{folder_root:scope.folder_root??next.path,folder:next.file?undefined:next.path,recursive:scope.recursive}});
    setQuery('');
    resetPage();
  }
  useEffect(()=>{
    if(kind!=='history')return;
    const pending=listen('listening-changed',()=>{setPage(0);setHistoryRevision(v=>v+1)});
    return ()=>{void pending.then(stop=>stop()).catch(()=>{})};
  },[kind]);
  async function setHistoryEnabled(enabled:boolean) {
    try {
      await invoke('listening_enabled',{enabled});
      localStorage.setItem('blindfold.history',enabled?'on':'off');
      setRecording(enabled);
    }catch(error){setError(String(error))}
  }
  async function removeHistory(event:number|null) {
    try {
      await invoke('listening_remove',{event});
      setPage(0);
      setHistoryRevision(v=>v+1);
      setConfirmClear(false);
    }catch(error){setError(String(error))}
  }
  function back(index:number){
    const frame=history[index];
    if(!frame)return;
    setHistory(history.slice(0,index));
    setRoute(frame.route);
    setQuery(frame.query);
    setSort(frame.sort);
    setPage(0);
    restore.current={page:frame.page,top:frame.top};
  }
  function openList(id:number) {
    navigate('tracks');
    setList(id);
    setTrackerPane(id===1?'queue':'library');
  }
  function playView(search:string, order:Sort):PlaybackView {
    return {album:null,query:search,sort:order,list,scope,search:searching?spec:undefined};
  }
  async function playCollection(){
    setStarting(true);
    setError('');
    const key=baseKey;
    try{
      const [first]=list!==null?await invoke<LibraryTrack[]>('list_tracks',{list,query:'',offset:0}):searching?(await invoke<{tracks:LibraryTrack[]}>("search_tracks",{spec,offset:0})).tracks:await catalogTracks({scope});
      if(first && latest.current===key)onPlay(first,playView('','title'));
    }catch(error){if(latest.current===key)setError(String(error))}
    finally{setStarting(false)}
  }
  const latest=useRef(baseKey);
  useLayoutEffect(()=>{latest.current=baseKey},[baseKey]);
  const empty=visible && !visible.groups.length && !visible.tracks.length && !visible.folders.length;
  const queueCount=lists.find(item=>item.id===1)?.count??0;
  const activePane:'library'|'queue'=list===1?'queue':trackerPane;
  const navItems=useMemo(()=>{
    type IconName = Parameters<typeof NavIcon>[0]['name'];
    return [
      ...(['albums','tracks','artists','genres','folders','history','recent','search'] as const).map(item=>({
        key:'sec-'+item,section:item as ViewKind|undefined,icon:item as IconName,label:tr(sections[item]),active:list===null&&rootKind===item,
        title:undefined as string|undefined,onClick:()=>navigate(item),
      })),
      ...lists.map(item=>({
        key:'list-'+item.id,section:undefined as ViewKind|undefined,icon:(item.id===1?'queue':item.id===2?'heart':'list') as IconName,
        label:`${item.id<=2?tr(item.name):item.name} · ${item.count}`,active:list===item.id,
        title:queuePanel?(item.id<=2?tr(item.name):item.name):undefined,onClick:()=>openList(item.id),
      })),
      {key:'add-playlist',section:undefined as ViewKind|undefined,icon:'add' as IconName,label:tr('Плейлисты'),active:false,title:undefined as string|undefined,onClick:()=>{setDraft('');setCreating(prev=>!prev)}},
    ];
  },[list,rootKind,lists,queuePanel,userLocale]);
  useLayoutEffect(()=>{
    if(!trackerMode){setVisibleNavCount(Infinity);setMoreOpen(false);return}
    const measure=()=>{
      const nav=navRef.current,probe=probeRef.current;
      if(!nav||!probe)return;
      const items=Array.from(probe.querySelectorAll<HTMLElement>('[data-probe-item]'));
      const moreProbe=probe.querySelector<HTMLElement>('[data-probe-more]');
      const settingsProbe=probe.querySelector<HTMLElement>('[data-probe-settings]');
      const style=getComputedStyle(nav);
      const pad=(parseFloat(style.paddingLeft)||0)+(parseFloat(style.paddingRight)||0);
      const gap=parseFloat(style.columnGap||style.gap)||3;
      const settingsW=(settingsProbe?.getBoundingClientRect().width??90)+gap+4;
      const moreW=moreProbe?.getBoundingClientRect().width??78;
      const available=Math.max(0,nav.clientWidth-pad-settingsW);
      const widths=items.map(el=>el.getBoundingClientRect().width);
      const next=computeTrackerNavSplit(widths,available,moreW,gap);
      setVisibleNavCount(prev=>prev===next?prev:next);
      if(next>=items.length)setMoreOpen(false);
    };
    measure();
    const ro=new ResizeObserver(measure);
    if(navRef.current)ro.observe(navRef.current);
    return ()=>ro.disconnect();
  },[trackerMode,navItems]);
  useEffect(()=>{
    if(!moreOpen)return;
    const onPointer=(e:globalThis.PointerEvent)=>{
      const t=e.target as Node|null;
      if(moreMenuRef.current?.contains(t)||moreBtnRef.current?.contains(t))return;
      setMoreOpen(false);
    };
    const onKey=(e:KeyboardEvent)=>{
      if(e.key==='Escape'){e.preventDefault();e.stopPropagation();setMoreOpen(false);moreBtnRef.current?.focus()}
    };
    const onResize=()=>setMoreOpen(false);
    window.addEventListener('pointerdown',onPointer,true);
    window.addEventListener('keydown',onKey,true);
    window.addEventListener('resize',onResize);
    return ()=>{
      window.removeEventListener('pointerdown',onPointer,true);
      window.removeEventListener('keydown',onKey,true);
      window.removeEventListener('resize',onResize);
    };
  },[moreOpen]);
  const visibleItems=trackerMode?navItems.slice(0,visibleNavCount):navItems;
  const overflowItems=trackerMode?navItems.slice(visibleNavCount):[];
  const overflowHasActive=overflowItems.some(item=>item.active);
  useEffect(()=>{const sync=()=>{setPage(0);setRevision(v=>v+1)};window.addEventListener('lists-changed',sync);return()=>window.removeEventListener('lists-changed',sync)},[]);
  return <div className="library-layout" data-tracker-pane={trackerMode?activePane:undefined}>
    {trackerMode && <div className="tracker-pane-tabs" role="tablist" aria-label={tr('Панели трекера')}>
      <button type="button" role="tab" aria-selected={activePane==='library'} onClick={()=>{setTrackerPane('library');if(list===1)navigate('albums')}}>{tr('Медиатека')}</button>
      <button type="button" role="tab" aria-selected={activePane==='queue'} onClick={()=>setTrackerPane('queue')}>{tr('Очередь')} · {queueCount}</button>
    </div>}
    <nav ref={navRef} className="library-nav" aria-label={tr("Медиатека")} data-variant={variants.navigation}>
      {visibleItems.map(item=><button key={item.key} data-section={item.section} title={item.title}
        aria-pressed={item.key==='add-playlist'?undefined:item.active} onClick={item.onClick}><NavIcon name={item.icon}/>{item.label}</button>)}
      {trackerMode && overflowItems.length>0 && <button ref={moreBtnRef} type="button" className="tracker-more-btn"
        aria-haspopup="menu" aria-expanded={moreOpen} aria-label={tr('Дополнительные разделы')}
        data-has-active={overflowHasActive||undefined}
        onClick={()=>{
          if(moreOpen){setMoreOpen(false);return}
          const r=moreBtnRef.current?.getBoundingClientRect();
          if(r)setMorePos({top:Math.round(r.bottom+2),right:Math.max(6,Math.round(window.innerWidth-r.right))});
          setMoreOpen(true);
          requestAnimationFrame(()=>moreMenuRef.current?.querySelector<HTMLButtonElement>('[role="menuitem"]')?.focus());
        }}
        onKeyDown={e=>{
          if(e.key==='ArrowDown'){
            e.preventDefault();
            const r=moreBtnRef.current?.getBoundingClientRect();
            if(r)setMorePos({top:Math.round(r.bottom+2),right:Math.max(6,Math.round(window.innerWidth-r.right))});
            setMoreOpen(true);
            requestAnimationFrame(()=>moreMenuRef.current?.querySelector<HTMLButtonElement>('[role="menuitem"]')?.focus());
          }
        }}>{tr('Ещё')} ({overflowItems.length}) ▾</button>}
      {creating && <dialog className="theme-dialog playlist-dialog" ref={node=>{playlistDialog.current=node;if(node&&!node.open)node.showModal()}} aria-labelledby="playlist-heading" onClose={()=>setCreating(false)}>
        <form noValidate onSubmit={async e=>{e.preventDefault();const name=draft.trim();if(name && await edit({create:name}))playlistDialog.current?.close()}}>
          <h2 id="playlist-heading">{tr("Новый плейлист")}</h2>
          <label>{tr("Название")}<input autoFocus value={draft} onChange={e=>setDraft(e.target.value)}/></label>
          {error&&<small role="alert">{errorText(error)}</small>}
          <div><button type="button" disabled={playlistBusy} onClick={()=>void importPlaylist()}>{tr("Импорт M3U/M3U8")}</button><button type="button" onClick={()=>playlistDialog.current?.close()}>{tr("Отмена")}</button><button disabled={!draft.trim()}>{tr("Создать")}</button></div>
        </form></dialog>}
    <button className="settings-launch" onClick={onOpenSettings}><NavIcon name="settings"/>{tr("Настройки")}</button>
    {trackerMode && <div ref={probeRef} className="tracker-nav-probe" aria-hidden="true">
      {navItems.map(item=><span key={item.key} data-probe-item=""><NavIcon name={item.icon}/>{item.label}</span>)}
      <span data-probe-more="">{tr('Ещё')} ({navItems.length}) ▾</span>
      <span data-probe-settings=""><NavIcon name="settings"/>{tr("Настройки")}</span>
    </div>}</nav>
    {trackerMode && moreOpen && overflowItems.length>0 && createPortal(<div ref={moreMenuRef} className="tracker-more-menu" role="menu" aria-label={tr('Дополнительные разделы')}
      style={{top:morePos.top+'px',right:morePos.right+'px'}}
      onKeyDown={e=>{
        const items=Array.from(e.currentTarget.querySelectorAll<HTMLButtonElement>('[role="menuitem"]'));
        const idx=items.indexOf(document.activeElement as HTMLButtonElement);
        if(e.key==='ArrowDown'){e.preventDefault();items[(idx+1)%items.length]?.focus()}
        else if(e.key==='ArrowUp'){e.preventDefault();items[(idx-1+items.length)%items.length]?.focus()}
      }}>
      {overflowItems.map(item=><button key={item.key} type="button" role="menuitem" data-section={item.section} aria-pressed={item.key==='add-playlist'?undefined:item.active}
        onClick={()=>{setMoreOpen(false);item.onClick();requestAnimationFrame(()=>moreBtnRef.current?.focus())}}><NavIcon name={item.icon}/>{item.label}</button>)}
    </div>,document.body)}
    <section ref={section} data-result-key={resultKey} className="library-content" aria-label={tr("Музыкальная коллекция")}
      data-variant={list===1?variants.playbackQueue:variants.musicLibrary}
      tabIndex={0} aria-busy={!visible&&!loadError}
      onKeyDown={event=>{
        if(!personal||event.defaultPrevented)return;
        if(event.key==='Escape'){selection.clear();return}
        if(event.target instanceof HTMLElement&&event.target.closest('input[type=text],input[type=search],textarea,[contenteditable=true]'))return;
        if((event.ctrlKey||event.metaKey)&&event.key.toLowerCase()==='a'){
          event.preventDefault();
          selection.selectAll();
        }
      }}>
      {toolbarHost&&createPortal(<div className="library-toolbar">
        <input type="search" aria-label={tr("Поиск по медиатеке")} placeholder={tr(personal?"Поиск в плейлисте…":"Поиск по медиатеке…")} value={query}
          onChange={event => {setQuery(event.target.value); resetPage();}}/>
        <button disabled={scanning || requesting} onClick={() => void scan(true)}>{tr("＋ Добавить папку")}</button>
        <button disabled={scanning || requesting} aria-label={tr("Обновить папки")} title={tr("Обновить папки")} onClick={()=>void scan(false)}><NavIcon name="refresh"/></button>
      <button title={tr("Альбомы")} onClick={()=>navigate("albums")}>⊞</button><button title={tr("Треки")} onClick={()=>navigate("tracks")}>☷</button></div>,toolbarHost)}
      {history.length>0&&<nav className="catalog-breadcrumbs" aria-label={tr('Путь в медиатеке')}>
        <button className="album-back" onClick={()=>back(history.length-1)} aria-label={tr('Назад')}>←</button>
        {history.map((frame,index)=><button key={index} onClick={()=>back(index)}>
          {frame.route.folder?folderName(frame.route.folder.path):frame.route.entity?nameOf(frame.route.entity.kind,frame.route.entity.name):tr(sections[frame.route.kind])}</button>)}
        {(entity||folder)&&<span aria-current="page">{folder?folderName(folder.path):nameOf(entity!.kind,entity!.name)}</span>}
      </nav>}
      <div className={entity?.kind==='albums'?"library-heading album-heading":"library-heading"}>
        {entity&&visible?.detail&&entity.kind!=='genres'&&<Cover id={visible.detail.cover} variant={variants.albumArtwork}/>}
        <div className="library-heading-copy">
          <h1>{activeList ? (activeList.id<=2?tr(activeList.name):activeList.name) : folder ? folderName(folder.path) : entity ? nameOf(entity.kind,entity.name) : tr(sections[kind])}</h1>
          {activeList&&<small>{activeList.count} {tr("тр.")} · {collectionDuration(activeList.duration)}</small>}
          {entity&&visible?.detail&&<small>{[entity.kind==='albums'&&nameOf('artists',visible.detail.album_artist??''),groupSummary(entity.kind,visible.detail)].filter(Boolean).join(' · ')}</small>}
        </div>
        {list===null && kind==='tracks'&&!scope.album && <select aria-label={tr("Сортировка")} value={sort}
          onChange={event => {setSort(event.target.value as Sort); resetPage();}}>
          {Object.entries(sorts).map(([key,label])=><option key={key} value={key}>{tr(label)}</option>)}
        </select>}
      </div>
      {searching&&<SearchFilters filters={filters} update={value=>{setFilters(value);resetPage()}}
        sort={searchSort} changeSort={value=>{setSearchSort(value);resetPage()}}
        descending={descending} changeDirection={value=>{setDescending(value);resetPage()}} total={visible?.total??null}/>}
      {kind==='history'&&<div className="catalog-actions">
        <label><input type="checkbox" checked={recording} onChange={event=>void setHistoryEnabled(event.target.checked)}/> {tr('Вести историю')}</label>
        <button disabled={!visible?.tracks.length&&!query} onClick={()=>setConfirmClear(true)}>{tr('Очистить историю')}</button>
      </div>}
      {kind==='history'&&confirmClear&&<div className="catalog-actions" role="group" aria-label={tr('Очистить всю историю?')}>
        <span>{tr('Очистить всю историю?')}</span>
        <button onClick={()=>void removeHistory(null)}>{tr('Очистить историю')}</button>
        <button onClick={()=>setConfirmClear(false)}>{tr('Отмена')}</button>
      </div>}
      {folder&&!folder.file&&<label className="catalog-actions">
        <input type="checkbox" checked={scope.recursive??false} onChange={event=>{setRoute({...route,scope:{...scope,recursive:event.target.checked}});resetPage()}}/>
        {tr('Включить подпапки')}
      </label>}
      {canActOnCollection&&<div className="catalog-actions">
        <button disabled={busy||starting||(searching?!visible?.total:!folder&&!visible?.detail)} onClick={()=>void playCollection()}>{tr('Воспроизвести всё')}</button>
        <button disabled={searching?!visible?.total:!folder&&!visible?.detail} onClick={()=>void edit(searching?{add_search:[1,spec]}:{add_collection:[1,scope]})}>{tr('Всё в очередь')}</button>
        {lists.some(item=>item.id>2)&&<select aria-label={tr('Добавить всё в плейлист')} value="" disabled={searching?!visible?.total:!folder&&!visible?.detail}
          onChange={event=>void edit(searching?{add_search:[Number(event.target.value),spec]}:{add_collection:[Number(event.target.value),scope]})}>
          <option value="" disabled>{tr('Добавить всё в плейлист')}</option>
          {lists.filter(item=>item.id>2).map(item=><option key={item.id} value={item.id}>{item.name}</option>)}
        </select>}
      </div>}
      {entity&&entity.kind!=='albums'&&<div className="catalog-tabs" role="group" aria-label={tr('Раздел коллекции')}>
        {(entity.kind==='genres'?['artists','albums','tracks'] as const:['albums','tracks'] as const).map(tab=>
          <button key={tab} aria-pressed={kind===tab} onClick={()=>{setRoute({...route,kind:tab});resetPage()}}>{tr(sections[tab])}</button>)}
      </div>}
      {list!==null && <div className="list-actions">
        <button disabled={busy||starting||!activeList?.count} onClick={()=>void playCollection()}>{tr('Воспроизвести всё')}</button>
        {list!==1&&<button disabled={!activeList?.count} onClick={()=>void edit({queue_list:list})}>{tr("Всё в очередь")}</button>}
        {personal&&<button disabled={playlistBusy} onClick={()=>void playlistOperation('playlist_export',{list},false)}>{tr('Экспорт M3U/M3U8')}</button>}
        {list>2 && <button onClick={()=>{setEditing(!editing);setDraft(activeList?.name??'')}}>{tr("Изменить")}</button>}
        {editing && list>2 && <form onSubmit={async e=>{e.preventDefault();if(await edit({rename:[list,draft]}))setEditing(false)}}><input required aria-label={tr("Новое название")} value={draft} onChange={e=>setDraft(e.target.value)}/><button>{tr("Сохранить")}</button><button type="button" onClick={()=>deleteDialog.current?.showModal()}>{tr("Удалить плейлист")}</button></form>}
        {editing && list>2 && <dialog key={list} ref={deleteDialog} className="theme-dialog playlist-confirm" aria-labelledby="delete-playlist-title">
          <h2 id="delete-playlist-title">{tr("Удалить этот плейлист?")}</h2>
          <p>{activeList?.name}</p>
          <div>
            <button autoFocus onClick={()=>deleteDialog.current?.close()}>{tr("Отмена")}</button>
            <button onClick={async()=>{
              deleteDialog.current?.close();
              if(await edit({delete:list}))navigate("tracks");
            }}>{tr("Удалить плейлист")}</button>
          </div>
        </dialog>}
      </div>}
      {personal&&<div className="playlist-selection" role="group" aria-label={tr('Выделение треков')}>
        <button disabled={!visible?.tracks.length} onClick={selection.selectAll}>{tr(query?'Выделить все результаты':'Выделить весь плейлист')}</button>
        {selection.active&&<>
          <span role="status">{tr(selection.selection.all?(query?'Выделены все результаты':'Выделен весь плейлист'):'Треки выделены')}</span>
          <PlaylistActions lists={listDestinations} onAction={action=>void batch(action)} disabled={playlistBusy}/>
          <button onClick={selection.clear}>{tr('Снять выделение')}</button>
        </>}
      </div>}
      {personal&&selection.showMenu&&<dialog className="theme-dialog playlist-context" aria-label={tr('Действия с выбранными')}
        ref={node=>{if(node&&!node.open)node.showModal()}}
        onCancel={()=>selection.setShowMenu(false)} onClose={()=>selection.setShowMenu(false)}>
        <h2>{tr('Действия с выбранными')}</h2>
        <PlaylistActions lists={listDestinations} onAction={action=>void batch(action)} disabled={playlistBusy}/>
        <button onClick={()=>selection.setShowMenu(false)}>{tr('Закрыть')}</button>
      </dialog>}
      {!visible&&!loadError&&<p className="catalog-state" role="status">{tr('Загрузка медиатеки…')}</p>}
      {scanState && <ScanStatus state={scanState} cancelling={cancelling} minimized={minimized} onCancel={()=>void cancelScan()}/>}
      {report && <div className="library-status" role="status">{tr(report)}</div>}
      {(error || loadError) && <p role="alert">{errorText(error || loadError)}</p>}
      {empty && !scanning && <p className="catalog-state">{tr(query || searching ? 'Ничего не найдено.' : list!==null || dated || folder ? 'Список пока пуст.' : 'Добавьте папку с музыкой.')}</p>}
      {list===null && grouped && <div className={kind==='genres'?'catalog-genre-grid':kind==='artists'?'catalog-artist-list':'album-grid'}>
        {visible?.groups.map(group=><button key={JSON.stringify([group.key,group.album_artist])} className="album-card"
          title={[nameOf(kind,group.title),group.album_artist,groupSummary(kind,group)].filter(Boolean).join(' · ')}
          onClick={()=>openGroup(kind,group)}>
          {kind!=='genres'&&<Cover id={group.cover} variant={variants.albumArtwork} lazy/>}
          <span className="catalog-card-copy">
            <strong>{nameOf(kind,group.title)}</strong>
            {kind==='albums'&&<small>{nameOf('artists',group.album_artist??'')}</small>}
            <small className="catalog-summary">{groupSummary(kind,group)}</small>
          </span>
        </button>)}
      </div>}
      {kind==='folders'&&<div className="catalog-folder-list">
        {visible?.folders.map(item=><button key={item.path} title={item.path} onClick={()=>openFolder(item)}>
          <NavIcon name="folders"/> <strong>{folderName(item.path)}</strong>
          <small>{item.tracks} {tr('тр.')} · {tr('Подпапки')} {item.folders}</small>
        </button>)}
      </div>}
      {showTracks&&<ul className="track-list"
        onPointerDown={event=>{
          if(!event.isPrimary||event.button!==0)return;
          suppressDragClick.current=false;
          dragTrack.current=null;
          if(!personal||query||playlistBusy||event.pointerType==='touch'||event.ctrlKey||event.metaKey||event.shiftKey)return;
          if(!(event.target instanceof Element)||event.target.closest('input, select, option'))return;
          const row=playlistDragTarget(event);
          if(row)dragTrack.current={pointer:event.pointerId,list,track:Number(row.dataset.track),x:event.clientX,y:event.clientY,moving:false};
        }}
        onPointerMove={event=>{
          const drag=dragTrack.current;
          if(!drag||drag.pointer!==event.pointerId||!(event.buttons&1)||list!==drag.list||query||playlistBusy)return;
          if(!drag.moving){
            if(Math.hypot(event.clientX-drag.x,event.clientY-drag.y)<6)return;
            // Keep the Windows file-drop handler available for files from Explorer.
            event.currentTarget.setPointerCapture(event.pointerId);
            drag.moving=true;
            suppressDragClick.current=true;
          }
          event.preventDefault();
          const target=Number(playlistDragTarget(event)?.dataset.track);
          setDropTarget(Number.isFinite(target)&&target!==drag.track?target:null);
        }}
        onPointerUp={event=>endPlaylistDrag(event,true)}
        onPointerCancel={event=>endPlaylistDrag(event,false)}
        onLostPointerCapture={event=>endPlaylistDrag(event,false)}
        onClickCapture={event=>{
          if(!suppressDragClick.current||event.detail===0)return;
          suppressDragClick.current=false;
          event.preventDefault();
          event.stopPropagation();
        }}>
        {visible?.tracks.map((track,index)=>{
          const currentDate=track.played_at??track.addedAt;
          const previous=visible.tracks[index-1];
          const showDate=dated&&(index===0||dateGroup(currentDate,userLocale)!==dateGroup(previous?.played_at??previous?.addedAt,userLocale));
          return <Fragment key={track.event??track.id}>
          {showDate&&<li className="catalog-date">{dateGroup(currentDate,userLocale)}</li>}
          <li data-track={track.id} data-selected={personal&&selection.selected(track.id)||undefined}
            data-reorderable={personal&&!query&&!playlistBusy||undefined}
            data-drop-target={dropTarget===track.id||undefined}
            onContextMenu={event=>{
              if(!personal)return;
              event.preventDefault();
              if(!selection.selected(track.id))selection.choose(track.id,{ctrlKey:false,metaKey:false,shiftKey:false});
              selection.setShowMenu(true);
            }}>
          {personal&&<input className="playlist-check" type="checkbox" checked={selection.selected(track.id)}
            onClick={event=>selection.choose(track.id,event,true)} onChange={()=>{}}
            aria-label={tr('Выделить трек')+': '+track.title}/>}
          <button type="button" title={track.title} aria-disabled={busy || undefined} aria-current={current === track.id ? 'true' : undefined} onClick={event => {if(busy)return;if(personal&&(event.ctrlKey||event.metaKey||event.shiftKey))selection.choose(track.id,event);else onPlay(track,playView(query,activeSort));}}>
            <span className="track-index" aria-hidden="true">{trackerMode && current !== track.id ? String(index+1).padStart(2,'0') : '▶'}</span>
            <span><strong>{track.title}</strong><small>{[track.artist, track.album, track.genre, track.year, track.played_at===undefined?null:new Date(track.played_at*1000).toLocaleTimeString(language(),{hour:'2-digit',minute:'2-digit'})].filter(Boolean).join(' · ')}</small></span>
            <span>{track.duration > 0 ? formatTime(track.duration) : '—'}</span>
          </button>
          <select aria-label={tr('Действия: ')+track.title} value="" onChange={async e=>{
            const value=e.target.value;
            if(value==='remove' && list!==null){if(await edit({remove:[list,track.id]}))setPage(0)}
            else if(value){if(await edit({add:[Number(value),track.id]}))setReport(tr('Добавлено: ')+track.title)}
          }}><option value="">＋</option>{lists.filter(item=>item.id!==list).map(item=><option key={item.id} value={item.id}>{item.id<=2?tr(item.name):item.name}</option>)}{list!==null&&<option value="remove">{tr("Убрать из списка")}</option>}</select>
        {track.event!==undefined&&<button className="history-remove" onClick={()=>void removeHistory(track.event!)} aria-label={tr('Удалить запись')} title={tr('Удалить запись')}>×</button>}
        </li></Fragment>})}
      </ul>}
      <div ref={sentinel} aria-hidden="true"/>
    </section>
    {queuePanel && list!==1 && <QueuePanel revision={revision} count={queueCount}
      current={current} busy={busy} trackerMode={trackerMode} onPlay={onPlay} open={()=>openList(1)}/>}
  </div>;
});
