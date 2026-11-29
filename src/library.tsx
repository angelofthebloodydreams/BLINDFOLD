import {NavIcon} from "./NavIcon";
import {errorText,tr} from './language';
import {createPortal} from 'react-dom';
import {useEffect, useLayoutEffect, useRef, useState} from 'react';
import {listen} from '@tauri-apps/api/event';
import {invoke} from '@tauri-apps/api/core';

type Album = {title: string; artist: string; cover: number | null; count: number};
export type LibraryTrack = Omit<Album, 'count'> & {
  id: number; album: string; genre: string; year: number | null; duration: number;
};
type List = {id:number; name:string; count:number};
type Edit = {create:string} | {rename:[number,string]} | {delete:number} | {add:[number,number]} | {remove:[number,number]} | {queue_list:number} | {queue_album:[string,string]};
type Sort = 'title' | 'artist' | 'album' | 'genre' | 'year';
export type PlaybackView={album:[string,string]|null;query:string;sort:Sort;list:number|null};
type Report = {indexed: number; skipped: number; unavailable: number};

export function Cover({id}: {id: number | null}) {
  const [url, setUrl] = useState('');
  useEffect(() => {
    setUrl('');
    if (id === null) return;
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
  }, [id]);
  return <span className="cover" aria-hidden="true">
    {url ? <img src={url} alt="" loading="lazy" onError={() => setUrl('')}/> : <span>♫</span>}
  </span>;
}

const pageSize = 60;
const sorts: Record<Sort, string> = {
  title: 'По названию', artist: 'По исполнителю', album: 'По альбому', genre: 'По жанру', year: 'По году',
};

export function formatTime(seconds: number) {
  const whole = Math.floor(seconds);
  return Math.floor(whole / 60) + ':' + String(whole % 60).padStart(2, '0');
}

export function Library({onPlay, busy, current}: {
  onPlay: (track: LibraryTrack, view:PlaybackView) => void; busy: boolean; current: number | null;
}) {
  const [mode, setMode] = useState<'albums' | 'tracks'>('albums');
  const [lists,setLists]=useState<List[]>([]);
  const [list,setList]=useState<number|null>(null);
  const playlistDialog=useRef<HTMLDialogElement>(null);
  const [draft,setDraft]=useState('');
  const [creating,setCreating]=useState(false);
  const [editing,setEditing]=useState(false);
  const [album, setAlbum] = useState<Album | null>(null);
  const [query, setQuery] = useState('');
  const [sort, setSort] = useState<Sort>('title');
  const [page, setPage] = useState(0);
  const section=useRef<HTMLElement>(null), sentinel=useRef<HTMLDivElement>(null);
  const albumPosition=useRef({top:0,page:0}),restore=useRef(false);
  const [revision, setRevision] = useState(0);
  const [scanning, setScanning] = useState(true);
  const [report, setReport] = useState('');
  const [error, setError] = useState('');
  const [loadError, setLoadError] = useState('');
  const [result, setResult] = useState<{albums: Album[]; tracks: LibraryTrack[]; more: boolean; key:string} | null>(null);

  async function scan(chooseFolder: boolean) {
    setScanning(true);
    setError('');
    try {
      const result = await invoke<Report | null>('scan_library', {chooseFolder});
      if (!result) return;
      if (chooseFolder || result.indexed || result.skipped || result.unavailable) {
        setReport(`${tr("Добавлено:")} ${result.indexed} ${tr("· Пропущено:")} ${result.skipped} · ${tr("Недоступных папок:")} ${result.unavailable}`);
      }
      setPage(0);
      setRevision(value => value + 1);
    } catch (e) {
      setError(String(e));
    } finally {
      setScanning(false);
    }
  }

  useEffect(() => { void scan(false); }, []);
  useEffect(()=>{let live=true;invoke<List[]>('lists').then(rows=>{if(live)setLists(rows)}).catch(e=>{if(live)setError(String(e))});return()=>{live=false}},[revision]);
  async function edit(action:Edit){
    try{await invoke('edit_list',{edit:action});setRevision(v=>v+1);setError('');return true}
    catch(e){setError(String(e));return false}
  }
  const activeList=lists.find(item=>item.id===list);
  useEffect(()=>{
    const handles=[listen<Report>("library-imported",({payload})=>{setRevision(v=>v+1);setReport(tr("Добавлено: ")+payload.indexed+tr(" · Пропущено: ")+payload.skipped)}),
      listen<string>("library-import-error",({payload})=>setError(payload))];
    handles.forEach(h=>h.catch(e=>setError(String(e))));
    return()=>{handles.forEach(h=>void h.then(stop=>stop()).catch(()=>{}))};
  },[]);
  const showAlbums = list===null && mode === 'albums' && !album;
  const resultKey=JSON.stringify([album,page,query,revision,showAlbums,sort,list]);
  useEffect(() => {
    let active = true;
    if(page===0)setResult(null);
    setLoadError('');

    const timer = setTimeout(async () => {
      try {
        const args={query,offset:page*pageSize};
        if (showAlbums) {
          const albums = await invoke<Album[]>('library_albums', args);
          if(active)setResult(prev=>({key:resultKey,albums:[...(page?prev?.albums.slice(0,page*pageSize)??[]:[]),...albums.slice(0,pageSize)],tracks:[],more:albums.length>pageSize}));
        } else {
          const tracks = list!==null ? await invoke<LibraryTrack[]>('list_tracks',{...args,list}) : await invoke<LibraryTrack[]>('library_tracks', {
            ...args, sort, album: album ? [album.title, album.artist] : null,
          });
          if(active)setResult(prev=>({key:resultKey,albums:[],tracks:[...(page?prev?.tracks.slice(0,page*pageSize)??[]:[]),...tracks.slice(0,pageSize)],more:tracks.length>pageSize}));
        }
      } catch (e) {
        if (active) setLoadError(String(e));
      }
    }, 120);
    return () => { active = false; clearTimeout(timer); };
  }, [album, page, query, revision, showAlbums, sort,list]);

  useLayoutEffect(()=>{
    if(!result||result.key!==resultKey||!sentinel.current)return;
    if(restore.current&&showAlbums){
      if(page<albumPosition.current.page&&result.more){setPage(page+1);return}
      if(section.current)section.current.scrollTop=albumPosition.current.top;
      restore.current=false;
    }
    if(!result.more)return;
    const observer=new IntersectionObserver(entries=>{if(entries[0].isIntersecting&&section.current?.dataset.resultKey===resultKey){observer.disconnect();setPage(page+1)}},{root:section.current,rootMargin:'100px'});
    observer.observe(sentinel.current);return()=>observer.disconnect();
  },[result,resultKey]);
  function navigate(next: 'albums' | 'tracks') {
    restore.current=!!album&&next==="albums";setList(null);setEditing(false);setMode(next);
    setAlbum(null);
    setPage(0);
  }

  const empty = result && !result.albums.length && !result.tracks.length;
  useEffect(()=>{const sync=()=>setRevision(v=>v+1);window.addEventListener('lists-changed',sync);return()=>window.removeEventListener('lists-changed',sync)},[]);
  return <div className="library-layout">
    <nav className="library-nav" aria-label={tr("Медиатека")}>
      <button aria-pressed={list===null && mode === 'albums'} onClick={() => navigate('albums')}><NavIcon name="albums"/>{tr("Альбомы")}</button>
      <button aria-pressed={list===null && mode === 'tracks'} onClick={() => navigate('tracks')}><NavIcon name="tracks"/>{tr("Треки")}</button>
      {lists.map(item=><button key={item.id} aria-pressed={list===item.id} onClick={()=>{setList(item.id);setAlbum(null);setPage(0);setEditing(false);setQuery('')}}><NavIcon name={item.id===1?"queue":item.id===2?"heart":"list"}/>{item.id<=2?tr(item.name):item.name} · {item.count}</button>)}
      <button onClick={()=>{setDraft('');setCreating(!creating)}}><NavIcon name="add"/>{tr("Плейлисты")}</button>
      {creating && <dialog className="theme-dialog playlist-dialog" ref={node=>{playlistDialog.current=node;if(node&&!node.open)node.showModal()}} aria-labelledby="playlist-heading" onClose={()=>setCreating(false)}>
        <form noValidate onSubmit={async e=>{e.preventDefault();const name=draft.trim();if(name && await edit({create:name}))playlistDialog.current?.close()}}>
          <h2 id="playlist-heading">{tr("Новый плейлист")}</h2>
          <label>{tr("Название")}<input autoFocus value={draft} onChange={e=>setDraft(e.target.value)}/></label>
          {error&&<small role="alert">{errorText(error)}</small>}
          <div><button type="button" onClick={()=>playlistDialog.current?.close()}>{tr("Отмена")}</button><button disabled={!draft.trim()}>{tr("Создать")}</button></div>
        </form></dialog>}
    <button className="settings-launch" onClick={()=>document.querySelector<HTMLDialogElement>("#player-settings")?.showModal()}><NavIcon name="settings"/>{tr("Настройки")}</button></nav>
    <section ref={section} data-result-key={resultKey} className="library-content" aria-label={tr("Музыкальная коллекция")}>
      {document.getElementById("library-tools")&&createPortal(<div className="library-toolbar">
        <input type="search" aria-label={tr("Поиск по медиатеке")} placeholder={tr("Поиск по медиатеке…")} value={query}
          onChange={event => {setQuery(event.target.value); setPage(0);}}/>
        <button disabled={scanning} onClick={() => void scan(true)}>{tr("＋ Добавить папку")}</button>
        <button disabled={scanning} aria-label={tr("Обновить папки")} title={tr("Обновить папки")} onClick={()=>void scan(false)}><NavIcon name="refresh"/></button>
      <button title={tr("Альбомы")} onClick={()=>navigate("albums")}>⊞</button><button title={tr("Треки")} onClick={()=>navigate("tracks")}>☷</button></div>,document.getElementById("library-tools")!)}
      <div className={album?"library-heading album-heading":"library-heading"}>
        {album && <button className="album-back" onClick={()=>navigate('albums')} aria-label={tr("Назад к альбомам")}>←</button>}
        {album && <Cover id={album.cover}/>}
        <div className="library-heading-copy">
          <h1>{activeList ? (activeList.id<=2?tr(activeList.name):activeList.name) : album ? album.title || tr('Без альбома') : tr(showAlbums ? 'Альбомы' : 'Треки')}</h1>
          {album && <small>{[album.artist || tr("Неизвестный исполнитель"),album.count+" "+tr("тр.")].join(" · ")}</small>}
          {album && list===null && <button onClick={async()=>{if(await edit({queue_album:[album.title,album.artist]}))setReport("Альбом добавлен в очередь")}}>{tr("Альбом в очередь")}</button>}
        </div>
        {list===null && !showAlbums && <select aria-label={tr("Сортировка")} value={sort}
          onChange={event => {setSort(event.target.value as Sort); setPage(0);}}>
          {Object.entries(sorts).map(([key,label])=><option key={key} value={key}>{tr(label)}</option>)}
        </select>}
      </div>
      {list!==null && list!==1 && <div className="list-actions"><button onClick={()=>void edit({queue_list:list})}>{tr("Всё в очередь")}</button>
        {list>2 && <button onClick={()=>{setEditing(!editing);setDraft(activeList?.name??'')}}>{tr("Изменить")}</button>}
        {editing && list>2 && <form onSubmit={async e=>{e.preventDefault();if(await edit({rename:[list,draft]}))setEditing(false)}}><input required aria-label={tr("Новое название")} value={draft} onChange={e=>setDraft(e.target.value)}/><button>{tr("Сохранить")}</button><button type="button" onClick={async()=>{if(confirm(tr("Удалить этот плейлист?")) && await edit({delete:list}))navigate("tracks")}}>{tr("Удалить плейлист")}</button></form>}
      </div>}
      <div className="library-status" role="status">{scanning ? tr('Сканирование папок…') : tr(report)}</div>
      {(error || loadError) && <p role="alert">{errorText(error || loadError)}</p>}
      {empty && !scanning && <p>{tr(query ? 'Ничего не найдено.' : list!==null ? 'Список пока пуст.' : 'Добавьте папку с музыкой.')}</p>}
      {showAlbums && <div className="album-grid">
        {result?.albums.map(item => <button key={JSON.stringify([item.title, item.artist])} className="album-card" title={[item.title,item.artist].join(" — ")}
          onClick={() => {albumPosition.current={top:section.current?.scrollTop??0,page};if(section.current)section.current.scrollTop=0;setAlbum(item); setPage(0); setSort('title');}}>
          <Cover id={item.cover}/><strong>{item.title || tr('Без альбома')}</strong>
          <small>{item.artist || tr('Неизвестный исполнитель')} · {item.count}</small>
        </button>)}
      </div>}
      {!showAlbums && <ul className="track-list">
        {result?.tracks.map(track => <li key={track.id}>
          <button type="button" disabled={busy} aria-current={current === track.id ? 'true' : undefined} onClick={() => onPlay(track,{query,sort,list,album:album?[album.title,album.artist]:null})}>
            <span aria-hidden="true">▶</span>
            <span><strong>{track.title}</strong><small>{[track.artist, track.album, track.genre, track.year].filter(Boolean).join(' · ')}</small></span>
            <span>{track.duration > 0 ? formatTime(track.duration) : '—'}</span>
          </button>
          <select aria-label={tr('Действия: ')+track.title} value="" onChange={async e=>{
            const value=e.target.value;
            if(value==='remove' && list!==null){if(await edit({remove:[list,track.id]}))setPage(0)}
            else if(value){if(await edit({add:[Number(value),track.id]}))setReport(tr('Добавлено: ')+track.title)}
          }}><option value="">＋</option>{lists.filter(item=>item.id!==list).map(item=><option key={item.id} value={item.id}>{item.id<=2?tr(item.name):item.name}</option>)}{list!==null&&<option value="remove">{tr("Убрать из списка")}</option>}</select>
        </li>)}
      </ul>}
      <div ref={sentinel} aria-hidden="true"/>
    </section>
  </div>;
}
