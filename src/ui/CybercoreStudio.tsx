import {tr} from '../language';
import {cybercoreControls,cybercoreId,type CybercoreAppearance} from '../atmospheres/overrides';
import {cyberDefaults,cyberPresets} from '../atmospheres/studio';
import {useAppearanceSettings,useCybercoreAppearance} from '../atmospheres/Provider';
import {StudioPreset,StudioRange} from './Studio';

const groups = [
  ['Материалы',['chrome','titanium','bevel','mechanical']],
  ['Освещение',['reflection','cobalt','glow']],
  ['Окружение',['poly','lcd']],
] as const;
const hints = {
  chrome:'Зеркальность хромированного моста',titanium:'Плотность шлифовки корпуса',
  bevel:'Рельеф металлических кромок',mechanical:'Насечка на кнопках и диске',
  reflection:'Блики на корпусе и дисплее',cobalt:'Синий свет по краям панелей',
  glow:'Ореол активных кнопок',poly:'Просвечивание подложки медиатеки',lcd:'Светимость дисплея',
};
export function CybercoreStudio(){
  const appearance=useCybercoreAppearance();
  const {update}=useAppearanceSettings();
  if(!appearance)return null;
  const apply=(cybercore:Partial<CybercoreAppearance>)=>update(cybercoreId,{cybercore});
  return <fieldset className="studio-panel">
    <legend>CYBERCORE Studio 2.0</legend>
    <StudioPreset values={appearance} defaults={cyberDefaults} presets={cyberPresets} apply={apply}/>
    {groups.map(([group,keys],i)=><details key={group} open={i===0}>
      <summary>{tr(group)}</summary>
      {keys.map(key=><StudioRange token={'--studio-'+key} key={key} label={cybercoreControls.find(c=>c[0]===key)![1]}
        hint={hints[key]} value={appearance[key]} reset={cyberDefaults[key]} change={value=>apply({[key]:value})}/>)}
    </details>)}
    <details><summary>{tr('Эффекты')}</summary>
      <label>{tr('Декоративные эффекты')}
        <input type="checkbox" checked={appearance.effects} onChange={event=>apply({effects:event.target.checked})}/>
      </label>
    </details>
  </fieldset>;
}
