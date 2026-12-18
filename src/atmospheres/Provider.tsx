import {cyberDefaults} from './studio';
import {createContext, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode} from 'react';
import {flushSync} from 'react-dom';
import {invoke} from '@tauri-apps/api/core';
import {legacyIds, registry, resolveAtmosphere} from './engine';
import {resetAtmosphere,restoreProfile,saveProfile,updateAtmosphere,type AtmosphereOverrides} from './storage';
import {cssTokenValues} from './cssTokens';
import {asciiDefaults,cybercoreControls,cybercoreId,type AeroAppearance,type AsciiSettings,type CybercoreAppearance} from './overrides';
import './transitions.css';
import './materials.css';

type Active = ReturnType<typeof resolveAtmosphere>;
export type SelectTransitionOptions = {
  wave?: { x: number; y: number; radius: number };
  onBeforeSwap?: () => void;
  onFinished?: () => void;
};
type AppearanceSettings = {
  transitions: boolean;
  decorativeMotion: boolean;
  aero: Partial<AeroAppearance>|undefined;
  select: (id:string, patch?:AtmosphereOverrides, options?:SelectTransitionOptions)=>void;
  finishTransition: ()=>void;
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
  const mountedRef=useRef(true);
  const transition=useRef<ViewTransition|null>(null);
  const transitioning=useRef(false);
  const sequence=useRef(0);
  const appliedEffect=useRef<'none'|'acrylic'|null>(null);
  const desiredEffect=useRef<'none'|'acrylic'>('none');
  const restoreTimers=useRef<number[]>([]);
  const skippedRef=useRef(false);

  const clearRestoreTimers=useCallback(()=>{
    for(const id of restoreTimers.current)window.clearTimeout(id);
    restoreTimers.current=[];
    if(typeof document!=='undefined')delete document.documentElement.dataset.aeroRestore;
  },[]);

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
  desiredEffect.current = effect;
  const applyWindowEffect = useCallback((nextEffect: 'none' | 'acrylic') => {
    if (appliedEffect.current === nextEffect) return;
    appliedEffect.current = nextEffect;
    setWindowError('');
    const root = document.documentElement;
    delete root.dataset.bfNative;
    void invoke<void>('aero_glass', {enabled: nextEffect === 'acrylic'}).catch(error => {
      if (!mountedRef.current) return;
      if (nextEffect === 'acrylic') root.dataset.bfNative = 'fallback';
      setWindowError(String(error));
    });
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      clearRestoreTimers();
      delete document.documentElement.dataset.bfNative;
    };
  }, [clearRestoreTimers]);

  useLayoutEffect(() => {
    if (!transitioning.current && !transition.current && restoreTimers.current.length === 0) {
      applyWindowEffect(effect);
    }
  }, [effect, applyWindowEffect]);

  const update=useCallback((id:string,patch:AtmosphereOverrides)=>setProfile(value=>updateAtmosphere(value,id,patch)),[]);
  const reset=useCallback((id:string)=>setProfile(value=>resetAtmosphere(value,id)),[]);
  const finishTransition=useCallback(()=>{
    skippedRef.current=true;
    clearRestoreTimers();
    if(typeof document!=='undefined'){
      const root=document.documentElement;
      delete root.dataset.transition;
      delete root.dataset.waveReady;
      root.style.removeProperty('--wave-x');
      root.style.removeProperty('--wave-y');
      root.style.removeProperty('--wave-r');
    }
    transition.current?.skipTransition();
    applyWindowEffect(desiredEffect.current);
  },[clearRestoreTimers,applyWindowEffect]);
  const setTransitions=useCallback((enabled:boolean)=>{
    if (!enabled) transition.current?.skipTransition();
    setProfile(value=>({...value,transitions:enabled}));
  },[]);
  const select=useCallback((id:string,patch?:AtmosphereOverrides,options?:SelectTransitionOptions)=>{
    if (!registry.has(id)) {
      options?.onFinished?.();
      return;
    }
    if (id===activeId && !patch) {
      options?.onFinished?.();
      return;
    }
    const request=++sequence.current;
    skippedRef.current=false;
    clearRestoreTimers();
    transition.current?.skipTransition();
    const root=document.documentElement;
    const clearWaveProps=()=>{
      delete root.dataset.transition;
      delete root.dataset.waveReady;
      root.style.removeProperty('--wave-x');
      root.style.removeProperty('--wave-y');
      root.style.removeProperty('--wave-r');
    };
    const commit=()=>setProfile(value=>{
      const next=patch?updateAtmosphere(value,id,patch):value;
      return next.activeId===id?next:{...next,activeId:id};
    });
    if (!transitions || document.hidden
        || matchMedia('(prefers-reduced-motion: reduce)').matches || !document.startViewTransition) {
      clearWaveProps();
      options?.onBeforeSwap?.();
      commit();
      options?.onFinished?.();
      return;
    }
    if (options?.wave) {
      root.dataset.transition='wave';
      root.style.setProperty('--wave-x', `${options.wave.x}px`);
      root.style.setProperty('--wave-y', `${options.wave.y}px`);
      root.style.setProperty('--wave-r', `${options.wave.radius}px`);
    } else {
      clearWaveProps();
    }
    transitioning.current=true;
    delete root.dataset.waveReady;
    const animation=document.startViewTransition(()=>{
      if (request!==sequence.current) return;
      flushSync(()=>{
        options?.onBeforeSwap?.();
        commit();
      });
    });
    transition.current=animation;
    // Superseded transitions can reject ready before the browser captures their snapshots.
    void animation.ready.then(()=>{
      if (transition.current===animation && root.dataset.transition==='wave') {
        root.dataset.waveReady='true';
      }
    },()=>{});
    const clear=()=>{
      if (transition.current===animation) {
        const wasWave=root.dataset.transition==='wave' && !skippedRef.current;
        transition.current=null;
        transitioning.current=false;
        skippedRef.current=false;
        if (wasWave && desiredEffect.current==='acrylic') {
          root.dataset.aeroRestore='1';
          clearWaveProps();
          restoreTimers.current=[
            window.setTimeout(()=>{root.dataset.aeroRestore='2'},35),
            window.setTimeout(()=>{root.dataset.aeroRestore='3'},70),
            window.setTimeout(()=>{root.dataset.aeroRestore='4'},105),
            window.setTimeout(()=>{root.dataset.aeroRestore='5'},140),
            window.setTimeout(()=>{applyWindowEffect('acrylic')},185),
            window.setTimeout(()=>{restoreTimers.current=[];delete root.dataset.aeroRestore},215),
          ];
        } else {
          clearRestoreTimers();
          clearWaveProps();
          restoreTimers.current=[
            window.setTimeout(()=>{restoreTimers.current=[];applyWindowEffect(desiredEffect.current)},20),
          ];
        }
        options?.onFinished?.();
      }
    };
    void animation.finished.then(clear,clear);
  },[activeId,transitions,applyWindowEffect,clearRestoreTimers]);
  const appearance=useMemo(()=>({transitions,decorativeMotion,aero,select,finishTransition,update,reset,setTransitions,error:storageError||windowError}),
    [transitions,decorativeMotion,aero,select,finishTransition,update,reset,setTransitions,storageError,windowError]);
  const asciiSettings=useMemo(()=>({
    settings:{...asciiDefaults,mode:active.visualizerMode,cell:active.visualizerCell,
      palette:active.visualizerPalette==='rainbow'?'Радуга':active.visualizerPalette==='theme'?'Цвет темы':asciiDefaults.palette,...ascii},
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
