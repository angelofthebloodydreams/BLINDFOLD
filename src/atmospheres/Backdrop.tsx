import {useEffect,useState} from 'react';
import {invoke} from '@tauri-apps/api/core';
import {AeroBackground} from '../Aero';
import {useAppearanceSettings,useAtmosphere} from './Provider';

export function AtmosphereBackdrop({playing}: {playing:boolean}) {
  const {surfaceStyle}=useAtmosphere();
  const {aero}=useAppearanceSettings();
  const usesImage=aero?.background==='Custom';
  const [image,setImage]=useState('');
  const [revision,reload]=useState(0);
  useEffect(()=>{
    const changed=()=>reload(value=>value+1);
    window.addEventListener('aero-image',changed);
    return ()=>window.removeEventListener('aero-image',changed);
  },[]);
  useEffect(()=>{
    if (!usesImage) {setImage('');return}
    let live=true, object='';
    void invoke<ArrayBuffer>('read_background').then(bytes=>{
      if (!live) return;
      object=URL.createObjectURL(new Blob([bytes]));
      setImage(object);
    }).catch(()=>{if (live) setImage('')});
    return ()=>{live=false;if (object) URL.revokeObjectURL(object)};
  },[usesImage,revision]);
  return surfaceStyle==='aero' ? <AeroBackground playing={playing} image={image}/> : null;
}
