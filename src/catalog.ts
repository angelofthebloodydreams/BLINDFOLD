import {invoke} from '@tauri-apps/api/core';

export interface CatalogScope {
  folder?: string;
  folder_root?: string;
  recursive?: boolean;
  artist?: string;
  genre?: string;
  album?: [string, string];
}

export type GroupKind = 'artists' | 'albums' | 'genres';

export interface CatalogGroup {
  key: string;
  title: string;
  album_artist: string | null;
  cover: number | null;
  tracks: number;
  albums: number;
  artists: number;
  duration: number;
  year: number | null;
  discs: number;
}

export interface CatalogQuery {
  scope?: CatalogScope;
  artist?: string;
  albumArtist?: string;
  album?: string;
  genre?: string;
  folder?: string;
  year?: number;
  query?: string;
  sort?: 'title' | 'artist' | 'album' | 'genre' | 'year' | 'recent';
  offset?: number;
}

export interface CatalogTrack {
  id: number;
  title: string;
  artist: string;
  albumArtist: string;
  album: string;
  genre: string;
  year: number | null;
  disc: number | null;
  number: number | null;
  duration: number;
  path: string;
  format: string | null;
  folder: string | null;
  addedAt: number | null;
  modifiedAt: number | null;
  cover: number | null;
}

export function catalogTracks(query: CatalogQuery) {
  return invoke<CatalogTrack[]>('catalog_tracks', {query});
}

export function catalogGroups(kind: GroupKind, scope: CatalogScope, query: string, offset: number) {
  return invoke<CatalogGroup[]>('catalog_groups', {kind, scope, query, offset});
}


export interface FolderRow {
  path:string;
  tracks:number;
  folders:number;
  file:boolean;
}
export function catalogFolders(root:string|null,parent:string|null,query:string,offset:number) {
  return invoke<FolderRow[]>('folder_page',{root,parent,query,offset});
}
