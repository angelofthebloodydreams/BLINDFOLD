import {memo} from 'react';
import {useAtmosphere, useCybercoreAppearance} from '../atmospheres/Provider';
import {materialProps} from '../atmospheres/materials';

// These surfaces share the player's grid, without wrapping the live controls.
export const OrbitalLayers = memo(function OrbitalLayers() {
  const {tokens} = useAtmosphere();
  const appearance = useCybercoreAppearance();
  const surface = (id:Parameters<typeof materialProps>[0]) =>
    materialProps(id,tokens?.materials.surfaces,appearance?.effects);
  return <div className="orbital-layers" aria-hidden="true">
    <div className="orbital-cap" {...surface('brushed-titanium')}/>
    <div className="orbital-lcd" {...surface('digital-lcd')}/>
    <div className="orbital-bridge bf-bridge" {...surface('liquid-chrome')}/>
    <div className="orbital-well" {...surface('cobalt-polycarbonate')}/>
  </div>;
});
