import {useEffect, useState} from 'react';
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
  const [draft,setDraft]=useState('');
  const [creating,setCreating]=useState(false);
  const [editing,setEditing]=useState(false);
  const [album, setAlbum] = useState<Album | null>(null);
  const [query, setQuery] = useState('');
  const [sort, setSort] = useState<Sort>('title');
  const [page, setPage] = useState(0);
  const [revision, setRevision] = useState(0);
  const [scanning, setScanning] = useState(true);
  const [report, setReport] = useState('');
  const [error, setError] = useState('');
  const [loadError, setLoadError] = useState('');
  const [result, setResult] = useState<{albums: Album[]; tracks: LibraryTrack[]; more: boolean} | null>(null);

  async function scan(chooseFolder: boolean) {
    setScanning(true);
    setError('');
    try {
      const result = await invoke<Report | null>('scan_library', {chooseFolder});
      if (!result) return;
      if (chooseFolder || result.indexed || result.skipped || result.unavailable) {
        setReport(`Добавлено: ${result.indexed} · Пропущено: ${result.skipped} · Недоступных папок: ${result.unavailable}`);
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
    const handles=[listen<Report>("library-imported",({payload})=>{setRevision(v=>v+1);setReport("Добавлено: "+payload.indexed+" · Пропущено: "+payload.skipped)}),
      listen<string>("library-import-error",({payload})=>setError(payload))];
    handles.forEach(h=>h.catch(e=>setError(String(e))));
    return()=>{handles.forEach(h=>void h.then(stop=>stop()).catch(()=>{}))};
  },[]);
  const showAlbums = list===null && mode === 'albums' && !album;
  useEffect(() => {
    let active = true;
    setResult(null);
    setLoadError('');
    const offset = page * pageSize;
    const args = {query, offset};
    const timer = setTimeout(async () => {
      try {
        if (showAlbums) {
          const albums = await invoke<Album[]>('library_albums', args);
          if (active) setResult({albums: albums.slice(0, pageSize), tracks: [], more: albums.length > pageSize});
        } else {
          const tracks = list!==null ? await invoke<LibraryTrack[]>('list_tracks',{...args,list}) : await invoke<LibraryTrack[]>('library_tracks', {
            ...args, sort, album: album ? [album.title, album.artist] : null,
          });
          if (active) setResult({albums: [], tracks: tracks.slice(0, pageSize), more: tracks.length > pageSize});
        }
      } catch (e) {
        if (active) setLoadError(String(e));
      }
    }, 120);
    return () => { active = false; clearTimeout(timer); };
  }, [album, page, query, revision, showAlbums, sort,list]);

  function navigate(next: 'albums' | 'tracks') {
    setList(null);setEditing(false);setMode(next);
    setAlbum(null);
    setPage(0);
  }

  const empty = result && !result.albums.length && !result.tracks.length;
  return <div className="library-layout">
    <nav className="library-nav" aria-label="Медиатека">
      <button aria-pressed={list===null && mode === 'albums'} onClick={() => navigate('albums')}>Альбомы</button>
      <button aria-pressed={list===null && mode === 'tracks'} onClick={() => navigate('tracks')}>Треки</button>
      {lists.map(item=><button key={item.id} aria-pressed={list===item.id} onClick={()=>{setList(item.id);setAlbum(null);setPage(0);setEditing(false);setQuery('')}}>{item.name} · {item.count}</button>)}
      <button onClick={()=>{setDraft('');setCreating(!creating)}}>＋ Плейлист</button>
      {creating && <form onSubmit={async e=>{e.preventDefault();if(await edit({create:draft}))setCreating(false)}}><input autoFocus required placeholder="Название" aria-label="Название плейлиста" value={draft} onChange={e=>setDraft(e.target.value)}/><button>Создать</button></form>}
      <button disabled={scanning} onClick={() => void scan(false)}>Обновить папки</button>
    </nav>
    <section className="library-content" aria-label="Музыкальная коллекция">
      <div className="library-toolbar">
        <input type="search" aria-label="Поиск по медиатеке" placeholder="Поиск по медиатеке…" value={query}
          onChange={event => {setQuery(event.target.value); setPage(0);}}/>
        <button disabled={scanning} onClick={() => void scan(true)}>＋ Добавить папку</button>
      </div>
      <div className="library-heading">
        {album && <button onClick={() => navigate('albums')} aria-label="Назад к альбомам">←</button>}
        <h1>{activeList ? activeList.name : album ? album.title || 'Без альбома' : showAlbums ? 'Альбомы' : 'Треки'}</h1>
        {list===null && !showAlbums && <select aria-label="Сортировка" value={sort}
          onChange={event => {setSort(event.target.value as Sort); setPage(0);}}>
          {Object.entries(sorts).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
        </select>}
      </div>
      {album && list===null && <button onClick={async()=>{if(await edit({queue_album:[album.title,album.artist]}))setReport("Альбом добавлен в очередь")}}>Альбом в очередь</button>}
      {list!==null && list!==1 && <div className="list-actions"><button onClick={()=>void edit({queue_list:list})}>Всё в очередь</button>
        {list>2 && <button onClick={()=>{setEditing(!editing);setDraft(activeList?.name??'')}}>Изменить</button>}
        {editing && list>2 && <form onSubmit={async e=>{e.preventDefault();if(await edit({rename:[list,draft]}))setEditing(false)}}><input required aria-label="Новое название" value={draft} onChange={e=>setDraft(e.target.value)}/><button>Сохранить</button><button type="button" onClick={async()=>{if(confirm("Удалить этот плейлист?") && await edit({delete:list}))navigate("tracks")}}>Удалить плейлист</button></form>}
      </div>}
      <div className="library-status" role="status">{scanning ? 'Сканирование папок…' : report}</div>
      {(error || loadError) && <p role="alert">{error || loadError}</p>}
      {empty && !scanning && <p>{query ? 'Ничего не найдено.' : list!==null ? 'Список пока пуст.' : 'Добавьте папку с музыкой.'}</p>}
      {showAlbums && <div className="album-grid">
        {result?.albums.map(item => <button key={JSON.stringify([item.title, item.artist])} className="album-card"
          onClick={() => {setAlbum(item); setPage(0); setSort('title');}}>
          <Cover id={item.cover}/><strong>{item.title || 'Без альбома'}</strong>
          <small>{item.artist || 'Неизвестный исполнитель'} · {item.count}</small>
        </button>)}
      </div>}
      {!showAlbums && <ul className="track-list">
        {result?.tracks.map(track => <li key={track.id}>
          <button type="button" disabled={busy} aria-current={current === track.id ? 'true' : undefined} onClick={() => onPlay(track,{query,sort,list,album:album?[album.title,album.artist]:null})}>
            <span aria-hidden="true">▶</span>
            <span><strong>{track.title}</strong><small>{[track.artist, track.album, track.genre, track.year].filter(Boolean).join(' · ')}</small></span>
            <span>{track.duration > 0 ? formatTime(track.duration) : '—'}</span>
          </button>
          <select aria-label={'Действия: '+track.title} value="" onChange={async e=>{
            const value=e.target.value;
            if(value==='remove' && list!==null){if(await edit({remove:[list,track.id]}))setPage(0)}
            else if(value){if(await edit({add:[Number(value),track.id]}))setReport('Добавлено: '+track.title)}
          }}><option value="">＋</option>{lists.filter(item=>item.id!==list).map(item=><option key={item.id} value={item.id}>{item.name}</option>)}{list!==null&&<option value="remove">Убрать из списка</option>}</select>
        </li>)}
      </ul>}
      {(page > 0 || result?.more) && <div className="library-pages">
        <button disabled={page === 0} onClick={() => setPage(page - 1)}>Назад</button>
        <span>{page + 1}</span>
        <button disabled={!result?.more} onClick={() => setPage(page + 1)}>Далее</button>
      </div>}
    </section>
  </div>;
}
