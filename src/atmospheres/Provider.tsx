import {cyberDefaults} from './studio';
import {createContext, useCallback, useContext, useLayoutEffect, useMemo, useRef, useState, type ReactNode} from 'react';
import {flushSync} from 'react-dom';
import {invoke} from '@tauri-apps/api/core';
import {legacyIds, registry, resolveAtmosphere} from './engine';
import {resetAtmosphere,restoreProfile,saveProfile,updateAtmosphere,type AtmosphereOverrides} from './storage';
import {cssTokenValues} from './cssTokens';
import {asciiDefaults,cybercoreControls,cybercoreId,type AeroAppearance,type AsciiSettings,type CybercoreAppearance} from './overrides';
import './transitions.css';
import './materials.css';

type Active = ReturnType<typeof resolveAtmosphere>;
type AppearanceSettings = {
  transitions: boolean;
  decorativeMotion: boolean;
  aero: Partial<AeroAppearance>|undefined;
  select: (id:string, patch?:AtmosphereOverrides)=>void;
  update: (id:string, patch:AtmosphereOverrides)=>void;
  reset: (id:string)=>void;
  setTransitions: (enabled:boolean)=>void;
  error: string;
};
const ActiveContext=createContext<Active>(null!);
const AppearanceContext=createContext<AppearanceSettings>(null!);
const AsciiContext=createContext<{settings:AsciiSettings; update:(patch:Partial<AsciiSettings>)=>void}>(null!);
const CybercoreContext=createContext<CybercoreAppearance|null>(null);
export const useAtmosphere=()=>useContext(ActiveContext);
export const useAppearanceSettings=()=>useContext(AppearanceContext);
export const useAsciiSettings=()=>useContext(AsciiContext);
export const useCybercoreAppearance=()=>useContext(CybercoreContext);

function applyAppearance({manifest, palette, tokens, surfaceStyle}: Active) {
  const root = document.documentElement;
  root.dataset.theme = manifest.components.variant;
  root.dataset.surface = surfaceStyle;
  for (const [key, value] of Object.entries(palette)) {
    root.style.setProperty('--' + key, key === 'opacity' ? value + '%' : String(value));
  }
  for (const [property, value] of Object.entries(cssTokenValues(tokens))) {
    if (value === undefined) root.style.removeProperty(property);
    else root.style.setProperty(property, value);
  }
  document.dispatchEvent(new Event('blindfold-theme'));
}

export function AtmosphereProvider({children}: {children: ReactNode}) {
  const [profile,setProfile]=useState(()=>restoreProfile(localStorage));
  const initial=useRef(profile);
  const {activeId,transitions}=profile;
  const {palette:custom,transparency,ascii,cybercore}=profile.byId[activeId]??{};
  const aero=profile.byId[legacyIds.Aero]?.aero;
  const active=useMemo(()=>resolveAtmosphere({activeId,custom:{},paletteOverride:custom,transparency}),[activeId,custom,transparency]);
  const gloss=active.tokens?.lighting?.gloss;
  const cyberAppearance=useMemo<CybercoreAppearance|null>(()=>activeId===cybercoreId?
    {...cyberDefaults,chrome:gloss??cyberDefaults.chrome,effects:true,...cybercore}:null,[activeId,gloss,cybercore]);
  const decorativeMotion=transitions && cyberAppearance?.effects!==false &&
    (activeId!==legacyIds.Aero || aero?.effects!==0);
  const [storageError, setStorageError] = useState('');
  const [windowError, setWindowError] = useState('');
  const nativeWindow=useRef<Promise<void>|undefined>(undefined);
  const transition=useRef<ViewTransition|null>(null);
  const sequence=useRef(0);

  useLayoutEffect(()=>{
    const root=document.documentElement;
    const visible=()=>{root.dataset.visible=String(!document.hidden)};
    visible();
    document.addEventListener('visibilitychange',visible);
    return ()=>{document.removeEventListener('visibilitychange',visible);delete root.dataset.visible};
  },[]);
  useLayoutEffect(() => applyAppearance(active), [active]);
  useLayoutEffect(() => {document.documentElement.dataset.decorativeMotion=decorativeMotion?'on':'off'},[decorativeMotion]);
  useLayoutEffect(() => {
    const root=document.documentElement;
    for(const [key] of cybercoreControls){
      const property='--studio-'+key;
      if(cyberAppearance)root.style.setProperty(property,String(cyberAppearance[key]/100));
      else root.style.removeProperty(property);
    }
  },[cyberAppearance]);
  useLayoutEffect(() => {
    try {
      saveProfile(localStorage,profile,profile===initial.current);
      setStorageError('');
    } catch { setStorageError('Не удалось сохранить оформление'); }
  }, [profile]);
  const effect = active.manifest.window.effect;
  useLayoutEffect(() => {
    let mounted = true;
    setWindowError('');
    const root = document.documentElement;
    delete root.dataset.bfNative;
    nativeWindow.current=invoke<void>('aero_glass', {enabled: effect === 'acrylic'}).catch(error => {
      if (!mounted) return;
      if (effect === 'acrylic') root.dataset.bfNative = 'fallback';
      setWindowError(String(error));
    });
    return () => { mounted = false; delete root.dataset.bfNative; };
  }, [effect]);

  const update=useCallback((id:string,patch:AtmosphereOverrides)=>setProfile(value=>updateAtmosphere(value,id,patch)),[]);
  const reset=useCallback((id:string)=>setProfile(value=>resetAtmosphere(value,id)),[]);
  const setTransitions=useCallback((enabled:boolean)=>{
    if (!enabled) transition.current?.skipTransition();
    setProfile(value=>({...value,transitions:enabled}));
  },[]);
  const select=useCallback((id:string,patch?:AtmosphereOverrides)=>{
    if (!registry.has(id)) return;
    const request=++sequence.current;
    transition.current?.skipTransition();
    const commit=()=>setProfile(value=>{
      const next=patch?updateAtmosphere(value,id,patch):value;
      return next.activeId===id?next:{...next,activeId:id};
    });
    if (id===activeId || !transitions || document.hidden
        || matchMedia('(prefers-reduced-motion: reduce)').matches || !document.startViewTransition) {
      commit();
      return;
    }
    const animation=document.startViewTransition(()=>{
      if (request!==sequence.current) return;
      flushSync(commit);
      return nativeWindow.current;
    });
    transition.current=animation;
    // Superseded transitions can reject ready before the browser captures their snapshots.
    void animation.ready.catch(()=>{});
    const clear=()=>{if (transition.current===animation) transition.current=null};
    void animation.finished.then(clear,clear);
  },[activeId,transitions]);
  const appearance=useMemo(()=>({transitions,decorativeMotion,aero,select,update,reset,setTransitions,error:storageError||windowError}),
    [transitions,decorativeMotion,aero,select,update,reset,setTransitions,storageError,windowError]);
  const asciiSettings=useMemo(()=>({
    settings:{...asciiDefaults,mode:active.visualizerMode,cell:active.visualizerCell,
      palette:active.visualizerPalette==='theme'?'Цвет темы':asciiDefaults.palette,...ascii},
    update:(patch:Partial<AsciiSettings>)=>update(activeId,{ascii:patch}),
  }),[activeId,active.visualizerMode,active.visualizerCell,active.visualizerPalette,ascii,update]);
  return <ActiveContext.Provider value={active}>
    <AppearanceContext.Provider value={appearance}>
      <AsciiContext.Provider value={asciiSettings}>
        <CybercoreContext.Provider value={cyberAppearance}>{children}</CybercoreContext.Provider>
      </AsciiContext.Provider>
    </AppearanceContext.Provider>
  </ActiveContext.Provider>;
}
