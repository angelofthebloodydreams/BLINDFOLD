import {tr} from './language';
import {getCurrentWindow} from '@tauri-apps/api/window';
import {useEffect,useState} from 'react';
import type {ComponentVariant} from './ui/layouts';
export function WindowBar({variant}:{variant:ComponentVariant}){
 const win=getCurrentWindow(),[max,setMax]=useState(false);
 useEffect(()=>{let live=true;async function read(){const value=await win.isMaximized();if(live)setMax(value)}
 void read();const handle=win.onResized(read);return()=>{live=false;void handle.then(off=>off())}},[]);
 return <div className="window-controls" data-variant={variant}><button title={tr("Свернуть")} aria-label={tr("Свернуть")} onClick={()=>win.minimize()}>─</button><button title={tr(max?'Восстановить':'Развернуть')} aria-label={tr(max?'Восстановить':'Развернуть')} onClick={()=>win.toggleMaximize()}>{max?'❐':'□'}</button><button title={tr("Закрыть")} aria-label={tr("Закрыть")} onClick={()=>win.close()}>×</button></div>
}
