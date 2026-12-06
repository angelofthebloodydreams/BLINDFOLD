import {tr} from '../language';
import {cybercoreControls,cybercoreId} from '../atmospheres/overrides';
import {useAppearanceSettings,useCybercoreAppearance} from '../atmospheres/Provider';

export function CybercoreStudio(){
  const appearance=useCybercoreAppearance();
  const {update}=useAppearanceSettings();
  if(!appearance)return null;
  return <fieldset className="cybercore-studio">
    <legend>CYBERCORE Studio</legend>
    {cybercoreControls.map(([key,label])=><label key={key}>
      <span>{tr(label)}</span>
      <input type="range" min={0} max={100} value={appearance[key]} aria-valuetext={appearance[key]+'%'}
        aria-label={tr(label)} onChange={event=>update(cybercoreId,{cybercore:{[key]:event.target.valueAsNumber}})}/>
      <output aria-hidden="true">{appearance[key]}%</output>
    </label>)}
    <label className="cybercore-effects">{tr('Декоративные эффекты')}
      <input type="checkbox" checked={appearance.effects} onChange={event=>update(cybercoreId,{cybercore:{effects:event.target.checked}})}/>
    </label>
  </fieldset>;
}
