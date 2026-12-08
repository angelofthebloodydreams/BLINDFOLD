import {tr} from './language';

const fields = [
  ['artist','Исполнитель','text'], ['album','Альбом','text'], ['genre','Жанр','text'],
  ['yearFrom','Год от','number'], ['yearTo','Год до','number'],
  ['durationFrom','Длительность от, с','number'], ['durationTo','Длительность до, с','number'],
  ['addedFrom','Добавлено с','date'], ['addedBefore','Добавлено по','date'],
  ['format','Формат','format'], ['favorite','Только избранное','checkbox'],
] as const;
type Field = typeof fields[number][0];
export type Filters = Partial<Record<Field,string>>;
export type SearchSort = 'title'|'artist'|'album'|'year'|'duration'|'added'|'format';
export interface SearchSpec {
  query:string;
  artist?:string;
  album?:string;
  genre?:string;
  yearFrom?:number;
  yearTo?:number;
  durationFrom?:number;
  durationTo?:number;
  addedFrom?:number;
  addedBefore?:number;
  format?:string;
  favorite:boolean;
  sort:SearchSort;
  descending:boolean;
}

function localDay(value:string|undefined, next=false) {
  if(!value)return undefined;
  const date=new Date(value+'T00:00:00');
  if(!Number.isFinite(date.getTime()))return undefined;
  if(next)date.setDate(date.getDate()+1);
  return date.getTime()/1000;
}
function numeric(value:string|undefined) {
  return value && Number.isFinite(Number(value)) && Number(value)>=0 ? Number(value) : undefined;
}
export function searchSpec(query:string,f:Filters,sort:SearchSort,descending:boolean):SearchSpec {
  return {query,artist:f.artist,album:f.album,genre:f.genre,format:f.format,favorite:!!f.favorite,
    yearFrom:Number.isInteger(numeric(f.yearFrom))?numeric(f.yearFrom):undefined,yearTo:Number.isInteger(numeric(f.yearTo))?numeric(f.yearTo):undefined,durationFrom:numeric(f.durationFrom),
    durationTo:numeric(f.durationTo),addedFrom:localDay(f.addedFrom),addedBefore:localDay(f.addedBefore,true),
    sort,descending};
}

const orders:Record<SearchSort,string>={title:'По названию',artist:'По исполнителю',album:'По альбому',
  year:'По году',duration:'По длительности',added:'По дате добавления',format:'По формату'};

export function SearchFilters({filters,update,sort,changeSort,descending,changeDirection,total}:{
  filters:Filters;update:(value:Filters)=>void;sort:SearchSort;changeSort:(value:SearchSort)=>void;
  descending:boolean;changeDirection:(value:boolean)=>void;total:number|null;
}) {
  const updateField=(key:Field,value:string)=>update({...filters,[key]:value});
  const active=fields.filter(([key])=>filters[key]?.trim());
  return <>
    <div className="search-summary">
      <span role="status">{total===null?tr('Поиск…'):`${tr('Найдено:')} ${total.toLocaleString()}`}</span>
      <label>{tr('Сортировка')} <select value={sort} onChange={event=>changeSort(event.target.value as SearchSort)}>
        {Object.entries(orders).map(([v,label])=><option key={v} value={v}>{tr(label)}</option>)}
      </select></label>
      <button aria-pressed={descending} onClick={()=>changeDirection(!descending)}>{tr(descending?'По убыванию':'По возрастанию')}</button>
    </div>
    <details className="search-filters">
      <summary>{tr('Фильтры')}</summary>
      <div className="search-filter-fields">
        {fields.map(([key,label,type])=><label key={key}>
          {tr(label)}
          {type==='format'?<select value={filters[key]??''} onChange={e=>updateField(key,e.target.value)}>
            <option value="">{tr('Любой формат')}</option>
            {['FLAC','MP3','WAV'].map(value=><option key={value} value={value.toLowerCase()}>{value}</option>)}
          </select>:type==='checkbox'?<input type="checkbox" checked={!!filters[key]}
            onChange={e=>updateField(key,e.target.checked?'1':'')}/>
            :<input type={type} min={type==='number'?0:undefined} value={filters[key]??''} onChange={e=>updateField(key,e.target.value)}/>}
        </label>)}
      </div>
    </details>
    {active.length>0&&<div className="search-summary">
      {active.map(([key,label,type])=><button key={key} onClick={()=>updateField(key,'')}
        aria-label={`${tr('Убрать фильтр')}: ${tr(label)}`}>
        {tr(label)}{type==='checkbox'?'':` · ${filters[key]}`} ×
      </button>)}
      <button onClick={()=>update({})}>{tr('Сбросить фильтры')}</button>
    </div>}
  </>;
}
