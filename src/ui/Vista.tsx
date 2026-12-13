import {useMemo} from 'react';
import {useAppearanceSettings, useAtmosphere} from '../atmospheres/Provider';
import {legacyIds} from '../atmospheres/engine';
import {materialProps} from '../atmospheres/materials';

// Keep decorative layers outside the scroll containers and the playback slots.
export function useVista() {
  const {manifest,tokens} = useAtmosphere();
  const {aero} = useAppearanceSettings();
  return useMemo(() => {
    if (manifest.identity.id !== legacyIds.Aero) return;
    const effects = (aero?.effects ?? tokens?.motion.sceneryEffects ?? 2) > 0;
    const overrides = tokens?.materials.surfaces;
    const surface = (id:Parameters<typeof materialProps>[0]) => materialProps(id,overrides,effects);
    return {
      play:surface('glossy-glass'),
      layers:<div aria-hidden="true" className="vista-layers">
        <div className="vista-rail" {...surface('vista-glass')}/>
        <div className="vista-paper" {...surface('frosted-glass')}/>
        <div className="vista-tools" {...surface('pearl-surface')}/>
        <div className="vista-listening" {...surface('aqua-glass')}/>
        <div className="vista-console" {...surface('vista-glass')}/>
      </div>,
    };
  },[manifest,tokens,aero?.effects]);
}

