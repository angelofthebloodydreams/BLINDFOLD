import {invoke} from '@tauri-apps/api/core';
import type {EqParams} from './eq';
export type Frame = {minimized?:boolean;output_lost?:boolean;output_format?:{hz:number;channels:number;samples:string}|null;ended?:boolean;library_id?:number|null;artist?:string;cover?:number|null;seekable:boolean;track: null | {name:string;format:string;hz:number;bits:number|null;duration:number|null};playing:boolean;position:number;volume:number;eq?:EqParams;eq_overload?:boolean};
export type Action = 'play'|'pause'|'stop'|{seek:number}|{volume:number};
export const player = {
  playTrack: (id: number) => invoke<Frame>('play_library_track', {id}),
  read: () => invoke<Frame>('snapshot'),
  open: () => invoke<Frame | null>('open_file'),
  control: (action:Action) => invoke<Frame>('control',{action}),
  eqRead: () => invoke<EqParams>('eq_state'),
  eqSet: (params:EqParams) => invoke<EqParams>('set_eq',{params}),
};
