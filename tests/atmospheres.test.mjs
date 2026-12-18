import assert from 'node:assert/strict';
import {after, test} from 'node:test';
import {createServer} from 'vite';
import {createElement} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';

const vite = await createServer({configFile:false, optimizeDeps:{noDiscovery:true}, server:{middlewareMode:true, ws:false, watch:null}});
after(() => vite.close());
const {createRegistry, registry, lookup, resolveAtmosphere, validManifest} = await vite.ssrLoadModule('/src/atmospheres/engine.ts');
const {restorePreferences, savePreferences, preferenceKey,restoreProfile,saveProfile,profileKey,updateAtmosphere,resetAtmosphere} = await vite.ssrLoadModule('/src/atmospheres/storage.ts');
const {cssTokenValues} = await vite.ssrLoadModule('/src/atmospheres/cssTokens.ts');
const {default:aeroFile} = await vite.ssrLoadModule('/src/atmospheres/aero.json');
const {resolveLayout, isLayoutPreset, componentAreas} = await vite.ssrLoadModule('/src/ui/layouts.ts');
const {PlayerLayout} = await vite.ssrLoadModule('/src/ui/PlayerLayout.tsx');
const {presets} = await vite.ssrLoadModule('/src/themes.ts');
const oldKey = 'blindfold.theme.v1';
function profile(entries = {}) {
  const values = new Map(Object.entries(entries));
  return {getItem: key => values.get(key) ?? null, setItem: (key, value) => values.set(key, value)};
}

test('all four legacy identities resolve to the original palettes and window effects', () => {
  for (const id of ['default','aero','terminal','custom']) {
    const manifest = registry.get(id);
    assert.ok(validManifest(JSON.parse(JSON.stringify(manifest))));
    assert.deepEqual(resolveAtmosphere({activeId:id, custom:{}}).palette, presets[manifest.components.variant]);
    assert.equal(manifest.window.effect, id === 'aero' ? 'acrylic' : 'none');
  }
  assert.equal(lookup('missing').identity.id, 'aero');
  assert.throws(() => createRegistry([lookup('aero'),lookup('aero')]), /Duplicate/);
});

test('schema rejects unsupported versions, unsafe values and extra keys', () => {
  const aero = lookup('aero');
  for (const bad of [null, [], {...aero,schemaVersion:3}, {...aero,script:'anything'},
    {...aero,identity:{id:'../x',name:'test'}}, {...aero,palette:{ink:'url(test)'}},
    {...aero,materials:{opacity:101}}, {...aero,materials:{background:'url(file:///test)'}}, {...aero,typography:{font:'inherit'}},
    {...aero,components:{variant:'unknown'}}, {...aero,layout:{preset:'html'}},
    {...aero,motion:{preset:'script'}}, {...aero,visualizer:{mode:'unknown'}},
    {...aero,window:{effect:'other'}}]) {
    assert.equal(validManifest(bad), false);
    assert.throws(() => createRegistry([bad]), /Invalid/);
  }
});

test('base defaults, manifest, and user overrides in order, including zero values', () => {
  const manifest = {...lookup('custom'),palette:{ink:'#223344'},materials:{background:'Water'},typography:{},visualizer:{mode:'Matrix'}};
  const resolved = resolveAtmosphere({activeId:'custom',custom:{accent:'#112233',opacity:0}},manifest);
  assert.deepEqual(resolved.palette,{...presets.Default,ink:'#223344',accent:'#112233',opacity:0});
  assert.equal(resolved.visualizerMode,'Matrix');
  assert.equal(resolved.background,'Water');
  assert.equal(resolveAtmosphere({activeId:'aero',custom:{},transparency:0}).palette.opacity,100);
});

test('new profile chooses Aero and preserves its inherited defaults', () => {
  const prefs=restorePreferences(profile());
  assert.equal(prefs.activeId,'aero');
  assert.deepEqual(resolveAtmosphere(prefs).palette,presets.Aero);
  assert.equal(resolveAtmosphere(prefs).visualizerMode,'Ocean');
});

test('0.1.2 migration is repeatable and leaves original settings intact', () => {
  for (const name of Object.keys(presets)) {
    const old = JSON.stringify({name,custom:{...presets.Custom,accent:'#111122'},transparency:0});
    const storage=profile({[oldKey]:old,'blindfold.aero.studio':'{"background":"Custom"}','blindfold.visual.mode':'Terrain'});
    const restored=restorePreferences(storage);
    assert.equal(restored.activeId,name.toLowerCase());
    assert.equal(restored.custom.accent,'#111122');
    assert.equal(restored.transparency,0);
    savePreferences(storage,restored,true);
    const saved=storage.getItem(preferenceKey);
    savePreferences(storage,restorePreferences(storage),true);
    assert.equal(storage.getItem(preferenceKey),saved);
    assert.deepEqual(restorePreferences(storage),restored);
    assert.equal(storage.getItem(oldKey),old);
    assert.equal(storage.getItem('blindfold.aero.studio'),'{"background":"Custom"}');
    assert.equal(storage.getItem('blindfold.visual.mode'),'Terrain');
    savePreferences(storage,{activeId:'terminal',custom:{}});
    assert.deepEqual(restorePreferences(storage),{activeId:'terminal',custom:{},transparency:undefined});
  }
});

test('broken and future profiles recover without overwriting the source at startup', () => {
  const old=JSON.stringify({name:'Terminal',custom:{accent:'#123456',ink:'bad',font:'bad'},transparency:21});
  for (const damaged of ['{','null','[]','{"version":2}']) {
    const storage=profile({[oldKey]:old,[preferenceKey]:damaged});
    const recovered=restorePreferences(storage);
    assert.deepEqual(recovered,{activeId:'terminal',custom:{accent:'#123456'},transparency:21});
    savePreferences(storage,recovered,true);
    assert.equal(storage.getItem(preferenceKey),damaged);
  }
  const storage=profile({[preferenceKey]:JSON.stringify({version:1,activeId:'constructor',transparency:-1,custom:{font:'Georgia',ink:'bad'}})});
  assert.deepEqual(restorePreferences(storage),{activeId:'aero',custom:{font:'Georgia'},transparency:undefined});
  assert.equal(restorePreferences(profile({[oldKey]:'{'})).activeId,'aero');
});

test('Aero v2 is loaded from JSON and preserves the existing Aero defaults', () => {
  assert.equal(lookup('aero').schemaVersion, 2);
  assert.deepEqual(lookup('aero'), aeroFile);
  const resolved = resolveAtmosphere({activeId:'aero',custom:{}});
  assert.deepEqual(resolved.glass, {glass:6,gloss:55,shadows:45});
  assert.equal(resolved.visualizerCell,9);
  assert.deepEqual(cssTokenValues(resolved.tokens), {
    '--token-rim':'242 255 255',
    '--token-chrome':'var(--aero-chrome-gradient)',
    '--token-polish':'var(--aero-polish-gradient)',
    '--token-gloss':'0.55',
    '--token-depth':'0.45',
    '--token-display-radius':'12px',
    '--token-frame-radius':'17px',
    '--token-settings-title-size':'22px',
    '--token-settings-title-weight':'600',
    '--token-progress-duration':'180ms',
    '--token-progress-easing':'ease-out',
  });
});

test('v1 and minimal v2 manifests resolve without borrowing any Aero effects', () => {
  const base = lookup('default');
  for (const candidate of [base, {...base,schemaVersion:2,palette:{},materials:{},typography:{},visualizer:{}}]) {
    assert.ok(validManifest(candidate));
    const active = resolveAtmosphere({activeId:'default',custom:{}},candidate);
    assert.deepEqual(active.palette,presets.Default);
    assert.deepEqual(active.glass,{glass:undefined,gloss:undefined,shadows:undefined});
    assert.ok(Object.values(cssTokenValues(active.tokens)).every(value => value === undefined));
    assert.equal(active.visualizerMode,'Ocean');
    assert.equal(active.visualizerCell,9);
    assert.equal(active.manifest.window.effect,'none');
  }
});

test('v2 accepts zero values and a chrome-free material', () => {
  const candidate = {...aeroFile,
    materials:{glassBlur:0,chrome:'none'}, lighting:{gloss:0}, shadows:{depth:0},
    geometry:{displayRadius:0}, motion:{preset:'theme-css',progressMs:0,progressEasing:'linear'},
    visualizer:{cellSize:6},
  };
  assert.ok(validManifest(candidate));
  const active = resolveAtmosphere({activeId:'aero',custom:{}},candidate);
  assert.deepEqual(active.glass,{glass:0,gloss:0,shadows:0});
  assert.equal(active.visualizerCell,6);
  const css = cssTokenValues(active.tokens);
  assert.equal(css['--token-chrome'],'none');
  assert.equal(css['--token-display-radius'],'0px');
  assert.equal(css['--token-progress-duration'],'0ms');
});

test('v2 rejects corrupted tokens and v1 rejects v2-only fields', () => {
  for (const patch of [
    {palette:{rim:'#f2ff'}}, {materials:{glassBlur:19}}, {materials:{glassBlur:'6'}},
    {materials:{chrome:'linear-gradient(red,blue)'}}, {lighting:{gloss:101}}, {shadows:{depth:-1}},
    {geometry:null}, {geometry:{displayRadius:33}}, {geometry:{extra:1}},
    {typography:{settingsTitleSize:11}}, {typography:{settingsTitleWeight:650}},
    {motion:{preset:'theme-css',progressMs:501}}, {motion:{preset:'theme-css',progressEasing:'steps(2)'}},
    {visualizer:{cellSize:5}}, {visualizer:{cellSize:8.5}},
  ]) assert.equal(validManifest({...aeroFile,...patch}),false,JSON.stringify(patch));
  assert.equal(validManifest({...lookup('default'),materials:{chrome:'aero'}}),false);
  assert.equal(validManifest({...lookup('default'),lighting:{gloss:50}}),false);
});

test('only registered layout IDs are accepted and the renderer falls back to player', () => {
  const player = resolveLayout('player');
  assert.ok(isLayoutPreset('player'));
  for (const invalid of [undefined,null,{},'sideways','__proto__','constructor']) {
    assert.equal(isLayoutPreset(invalid),false);
    assert.strictEqual(resolveLayout(invalid),player);
    assert.equal(validManifest({...aeroFile,layout:{preset:invalid}}),false);
  }
  const sequence = Object.values(player.regions).flat();
  assert.equal(new Set(sequence).size,sequence.length);
  const slots = Object.fromEntries(sequence.map(name=>[name,createElement('i',null,name)]));
  const markup = renderToStaticMarkup(createElement(PlayerLayout,{preset:'unknown',slots,status:'status'}));
  assert.match(markup,/<main class="shell redesigned"><header data-tauri-drag-region="true">/);
  assert.ok(markup.indexOf('</header>')<markup.indexOf('<div class="workspace">'));
  assert.ok(markup.indexOf('status')<markup.indexOf('<footer'));
  assert.deepEqual([...markup.matchAll(/<i>(.*?)<\/i>/g)].map(match=>match[1]),sequence);
});

test('v1 inherits variants from the theme and v2 allows areas to opt in individually', () => {
  const v1 = resolveAtmosphere({activeId:'terminal',custom:{}});
  assert.deepEqual(v1.variants,Object.fromEntries(componentAreas.map(area=>[area,'Terminal'])));
  const manifest = {...aeroFile,components:{...aeroFile.components,overrides:{settings:'Default',playbackQueue:'Terminal'}}};
  assert.ok(validManifest(manifest));
  const {variants} = resolveAtmosphere({activeId:'aero',custom:{}},manifest);
  assert.equal(variants.settings,'Default');
  assert.equal(variants.playbackQueue,'Terminal');
  assert.equal(variants.musicLibrary,'Aero');
  assert.equal(validManifest({...lookup('default'),components:manifest.components}),false);
  for (const overrides of [null,[],{unknown:'Default'},{settings:'<style>'}]) {
    assert.equal(validManifest({...aeroFile,components:{variant:'Aero',overrides}}),false);
  }
});

test('cybercore selects a separate grid with stable slot parents and ordering', () => {
  const player=resolveLayout('player');
  const cyber=resolveLayout('cybercore');
  assert.ok(isLayoutPreset('cybercore'));
  assert.notEqual(cyber.className,player.className);
  assert.deepEqual(cyber.regions,player.regions);
  for (const [id,manifest] of registry) {
    assert.equal(manifest.layout.preset,id==='cybercore'?'cybercore':id==='tracker-94'?'tracker94':'player');
  }
  assert.strictEqual(resolveLayout('Cybercore'),player);
});

test('Aero manifest owns the wallpaper and scenery defaults', () => {
  const {tokens,surfaceStyle}=resolveAtmosphere({activeId:'aero',custom:{}});
  assert.equal(surfaceStyle,'aero');
  assert.deepEqual(tokens.materials.wallpaper,{brightness:100,blur:0,saturation:110,zoom:100,opacity:68});
  assert.equal(tokens.palette.sceneryAccent,'#33bec1');
  assert.equal(tokens.motion.sceneryEffects,2);
  const {materials,palette,motion,geometry}=tokens;
  for (const patch of [
    {materials:{...materials,surfaceStyle:'glass()'}}, {materials:{...materials,wallpaper:{url:'https://example.com'}}},
    {materials:{...materials,wallpaper:{brightness:44}}}, {materials:{...materials,wallpaper:{zoom:191}}},
    {materials:{...materials,wallpaper:{saturation:181}}}, {materials:{...materials,wallpaper:{blur:17}}},
    {materials:{...materials,wallpaper:{opacity:101}}}, {materials:{...materials,wallpaper:null}},
    {palette:{...palette,sceneryAccent:'transparent'}}, {motion:{...motion,sceneryEffects:4}}, {geometry:{...geometry,frameRadius:-1}},
  ]) assert.equal(validManifest({...tokens,...patch}),false,JSON.stringify(patch));
});

test('neutral surfaces work without Aero tokens or acrylic, even with an Aero component variant', () => {
  const neutral = {
    ...lookup('default'), schemaVersion:2, identity:{id:'neutral-fixture',name:'Neutral'},
    materials:{surfaceStyle:'neutral'}, components:{variant:'Aero'},
  };
  assert.ok(validManifest(neutral));
  const resolved=resolveAtmosphere({activeId:neutral.identity.id,custom:{}},neutral);
  assert.equal(resolved.surfaceStyle,'neutral');
  assert.equal(resolved.variants.playbackControls,'Aero');
  assert.equal(resolved.manifest.window.effect,'none');
  assert.ok(Object.values(resolved.glass).every(value=>value===undefined));
  assert.ok(Object.values(cssTokenValues(resolved.tokens)).every(value=>value===undefined));
});

test('0.1.2 seeds independent ASCII profiles and preserves legacy files and settings', () => {
  const legacy={
    [oldKey]:JSON.stringify({name:'Terminal',custom:{accent:'#112233'},transparency:41}),
    'blindfold.aero.studio':JSON.stringify({background:'Custom',glass:0,effects:2,accent:'#123456'}),
    'blindfold.visual.mode':'Terrain','blindfold.visual.gain':'1.4','blindfold.visual.cell':'11',
    'blindfold.visual.tint':'invalid','blindfold.transport':'unchanged',
  };
  const storage=profile(legacy);
  const migrated=restoreProfile(storage);
  assert.equal(migrated.activeId,'terminal');
  assert.equal(migrated.transitions,true);
  for (const id of ['default','aero','terminal','custom']) assert.deepEqual(migrated.byId[id].ascii,{mode:'Terrain',gain:1.4,cell:11});
  assert.equal(migrated.byId.cybercore,undefined);
  assert.notStrictEqual(migrated.byId.aero.ascii,migrated.byId.terminal.ascii);
  assert.deepEqual(migrated.byId.aero.aero,{background:'Custom',glass:0,effects:2,accent:'#123456'});
  assert.deepEqual(migrated.byId.custom.palette,{accent:'#112233'});
  assert.equal(migrated.byId.aero.transparency,41);
  let updated=updateAtmosphere(migrated,'terminal',{ascii:{mode:'Matrix'},palette:{opacity:80}});
  updated=updateAtmosphere(updated,'terminal',{ascii:{cell:6}});
  updated=resetAtmosphere({...updated,transitions:false},'aero');
  saveProfile(storage,updated,true);
  saveProfile(storage,migrated,true);
  const restored=restoreProfile(storage);
  assert.equal(restored.transitions,false);
  assert.equal(restored.activeId,'terminal');
  assert.deepEqual(restored.byId.terminal.ascii,{mode:'Matrix',cell:6,gain:1.4});
  assert.deepEqual(restored.byId.terminal.palette,{opacity:80});
  assert.equal(restored.byId.aero,undefined);
  assert.deepEqual(restored.byId.custom.ascii,migrated.byId.custom.ascii);
  for (const [key,value] of Object.entries(legacy)) assert.equal(storage.getItem(key),value);
});

test('CYBERCORE is the fifth atmosphere and defaults to COBALT SPECTRUM', () => {
  assert.deepEqual([...registry.keys()], ['default','aero','terminal','custom','cybercore','tracker-94']);
  const active = resolveAtmosphere({activeId:'cybercore',custom:{}});
  const {manifest, tokens} = active;
  assert.ok(validManifest(manifest));
  assert.equal(manifest.schemaVersion,2);
  assert.equal(manifest.layout.preset,'cybercore');
  assert.equal(manifest.window.effect,'none');
  assert.equal(active.surfaceStyle,'cybercore');
  assert.equal(active.palette.surface,'#080f23');
  assert.equal(active.palette.ascii,'#91e4ff');
  assert.ok(Object.values(active.variants).every(variant => variant === 'CYBERCORE'));
  assert.equal(active.visualizerMode,'COBALT SPECTRUM');
  assert.equal(active.visualizerCell,8);
  assert.equal(active.visualizerPalette,'theme');
  assert.equal(cssTokenValues(tokens)['--token-chrome'],'var(--cyber-chrome)');
  assert.equal(cssTokenValues(tokens)['--token-depth'],'0.58');
  for (const patch of [
    {materials:{...manifest.materials,chrome:'url(https://example.com)'}},
    {materials:{...manifest.materials,surfaceStyle:'glass'}},
    {visualizer:{...manifest.visualizer,palette:'custom-css'}},
  ]) assert.equal(validManifest({...manifest,...patch}),false);
  assert.equal(validManifest({...lookup('default'),components:{variant:'CYBERCORE'}}),false);
});

test('CYBERCORE edits survive restore and reset independently of Aero', () => {
  const storage = profile();
  const original = updateAtmosphere(restoreProfile(storage),'aero',{ascii:{mode:'Ocean',cell:11}});
  const edited = updateAtmosphere(original,'cybercore',{ascii:{mode:'Waveform',cell:10},palette:{opacity:87}});
  saveProfile(storage,{...edited,activeId:'cybercore'});
  const restored = restoreProfile(storage);
  assert.equal(restored.activeId,'cybercore');
  assert.deepEqual(restored.byId.cybercore.ascii,{mode:'Waveform',cell:10});
  assert.deepEqual(restored.byId.cybercore.palette,{opacity:87});
  const reset = resetAtmosphere(restored,'cybercore');
  assert.equal(reset.byId.cybercore,undefined);
  assert.deepEqual(reset.byId.aero,restored.byId.aero);
});

test('v2 reads valid fields independently and keeps the v1 backup for invalid versions', () => {
  const saved=JSON.stringify({version:2,activeId:'constructor',transitions:'bad',byId:{
    aero:{transparency:-1,aero:{background:'url(x)',gloss:64,brightness:999},ascii:{palette:'unknown',tint:'#123456',cell:20,fps:8,mode:'Выкл'}},
    terminal:{ascii:{gain:'1.2',original:0,glyphs:'*'.repeat(50)}},
    fake:{ascii:{mode:'Matrix'}},
  }});
  const recovered=restoreProfile(profile({[profileKey]:saved}));
  assert.equal(recovered.activeId,'aero');
  assert.equal(recovered.transitions,true);
  assert.deepEqual(recovered.byId.aero.aero,{gloss:64});
  assert.equal(recovered.byId.aero.transparency,undefined);
  assert.deepEqual(recovered.byId.aero.ascii,{tint:'#123456',fps:8,mode:'Выкл'});
  assert.deepEqual(recovered.byId.terminal.ascii,{original:0,glyphs:'*'.repeat(32)});
  assert.equal(recovered.byId.fake,undefined);
  const older=JSON.stringify({version:1,activeId:'custom',custom:{ink:'#cacaca'},transparency:66});
  for (const future of ['{','{"version":3}']) {
    const storage=profile({[profileKey]:future,[preferenceKey]:older});
    const migrated=restoreProfile(storage);
    assert.equal(migrated.activeId,'custom');
    assert.deepEqual(migrated.byId.custom.palette,{ink:'#cacaca'});
    assert.equal(migrated.byId.aero.transparency,66);
    saveProfile(storage,migrated,true);
    assert.equal(storage.getItem(profileKey),future);
  }
});

test('CYBERCORE presets respond to actual bands and waveform envelopes', async () => {
  const {cyberScene,updateCobaltPeaks,cyberModes} = await vite.ssrLoadModule('/src/cyberScenes.ts');
  for(const [columns,rows] of [[37,6],[103,14],[144,57]]){
    const peaks=new Float32Array(64);
    const frame={spectrum:Array(64).fill(0),wave:Array.from({length:64},()=>[0,0])};
    const draw=(mode,phase=0)=>{
      const cells=[];
      cyberScene(mode,columns,rows,frame,peaks,phase,(x,y,intensity)=>{
        assert.ok(x>=0&&x<columns&&y>=0&&y<rows&&Number.isFinite(intensity));
        cells.push([x,y,intensity]);
      });
      return cells;
    };
    assert.deepEqual(draw(cyberModes[0]),[]);
    frame.spectrum[4]=.02;
    const quiet=draw(cyberModes[0]);
    assert.ok(quiet.length>0);
    frame.spectrum[4]=.8;
    const loud=draw(cyberModes[0]);
    assert.ok(loud.length>quiet.length);
    updateCobaltPeaks(peaks,frame.spectrum,.04);
    frame.spectrum[4]=0;
    assert.ok(draw(cyberModes[0]).length>0);
    updateCobaltPeaks(peaks,frame.spectrum,1);
    assert.deepEqual(draw(cyberModes[0]),[]);
    frame.spectrum[58]=.8;
    assert.ok(draw(cyberModes[0])[0][0]>loud[0][0]);
    const baseline=draw(cyberModes[1]);
    assert.ok(baseline.every(([,row])=>row===Math.round((rows-1)/2)));
    frame.wave[16]=[-.9,.8];
    const pulse=draw(cyberModes[1]);
    assert.ok(pulse.some(([,row])=>row<rows/3));
    assert.ok(pulse.some(([,row])=>row>2*rows/3));
    const orbit=draw(cyberModes[2]);
    assert.notDeepEqual(draw(cyberModes[2],4),orbit);
    frame.spectrum[58]=0;
    assert.notDeepEqual(draw(cyberModes[2]),orbit);
  }
  const storage=profile();
  for(const mode of [...cyberModes,'Spectrum']){
    const state=updateAtmosphere(restoreProfile(storage),'cybercore',{ascii:{mode}});
    saveProfile(storage,state);
    assert.equal(restoreProfile(storage).byId.cybercore.ascii.mode,mode);
  }
});

test('CYBERCORE Studio is independent, validates changes and round-trips the v0.1.3 profile', () => {
  const prior={version:2,activeId:'aero',transitions:true,byId:{
    aero:{transparency:36,aero:{glass:8},ascii:{mode:'Ocean',cell:11}},
    custom:{palette:{accent:'#4ca3b1'}}, terminal:{ascii:{mode:'Matrix'}},
  }};
  const storage=profile({[profileKey]:JSON.stringify(prior)});
  const original=restoreProfile(storage);
  assert.equal(original.activeId,'aero');
  assert.equal(original.byId.cybercore,undefined);

  const first=updateAtmosphere(original,'cybercore',{cybercore:{chrome:0,cobalt:70,effects:false}});
  const edited=updateAtmosphere(first,'cybercore',{cybercore:{lcd:100,glow:45,titanium:50,cobalt:-7},ascii:{mode:'DIGITAL PULSE'}});
  const rejected=updateAtmosphere(edited,'aero',{cybercore:{glow:71}});
  assert.equal(rejected.byId.aero.cybercore,undefined);

  saveProfile(storage,{...edited,activeId:'cybercore'});
  const restored=restoreProfile(storage);
  assert.equal(restored.activeId,'cybercore');
  assert.deepEqual(restored.byId.cybercore.cybercore,{chrome:0,cobalt:70,effects:false,lcd:100,glow:45,titanium:50});
  assert.equal(restored.byId.cybercore.ascii.mode,'DIGITAL PULSE');
  const reset=resetAtmosphere(restored,'cybercore');
  assert.equal(reset.byId.cybercore,undefined);
  assert.deepEqual(reset.byId.aero,original.byId.aero);
  assert.deepEqual(reset.byId.terminal,original.byId.terminal);
  assert.deepEqual(reset.byId.custom,original.byId.custom);
  assert.equal(reset.transitions,original.transitions);
});

test('CYBERCORE Studio restores valid fields from a damaged override', () => {
  const storage=profile({[profileKey]:JSON.stringify({version:2,activeId:'cybercore',byId:{
    cybercore:{cybercore:{chrome:'50',lcd:101,titanium:0,cobalt:75.5,glow:45,effects:false,style:'anything'}},
    default:{cybercore:{chrome:80},ascii:{mode:'Spectrum'}},
  }})});
  const restored=restoreProfile(storage);
  assert.deepEqual(restored.byId.cybercore.cybercore,{titanium:0,glow:45,effects:false});
  assert.equal(restored.byId.default.cybercore,undefined);
  assert.equal(restored.byId.default.ascii.mode,'Spectrum');
});
const {materials, materialProps, validMaterials} = await vite.ssrLoadModule('/src/atmospheres/materials.ts');
test('all material presets are bounded and optional on v2 only', () => {
  assert.equal(Object.keys(materials).length,10);
  assert.ok(validMaterials(materials));
  const withSurfaces = m => ({...m,materials:{...m.materials,surfaces:materials}});
  assert.ok(validManifest(withSurfaces(aeroFile)));
  assert.equal(validManifest(withSurfaces(lookup('default'))),false);
  assert.equal(registry.size,6);
  for (const id of Object.keys(materials)) assert.equal(materialProps(id)['data-bf-material'],id);
});
test('surface declarations reject unregistered names, CSS and damaged values', () => {
  for (const surfaces of [null, [], 'glass', {toString:{}},JSON.parse('{"__proto__":{}}'),
    ...[null,[],{blur:19},{texture:-1},{opacity:101},{bevel:7},{depth:1.2},{radius:33},{reflection:NaN},
      {bevelLight:Infinity},{innerLight:'4'},{glow:102},{glowColor:'url(x)'},{css:'<script>'}].map(v=>({'vista-glass':v}))]) {
    assert.equal(validManifest({...aeroFile,materials:{surfaces}}),false);
  }
});
test('material adapter preserves zeroes, uses scoped defaults and supports fallback',()=>{
  const id='vista-glass';
  const surfaces={[id]:{reflection:0,blur:0,glowColor:'#aAbb99',opacity:0}};
  const manifest={...aeroFile,materials:{...aeroFile.materials,surfaces}};
  assert.ok(validManifest(manifest));
  const active=resolveAtmosphere({activeId:'aero',custom:{}},manifest);
  const props=materialProps(id,active.tokens.materials.surfaces,false);
  assert.equal(props.style['--bf-reflection'],0);
  assert.equal(props.style['--bf-opacity'],0);
  assert.equal(props.style['--bf-color'],'#aAbb99');
  assert.equal(props['data-bf-blur'],false);
  assert.equal(props['data-bf-effects'],'off');
  assert.equal(materialProps(id)['data-bf-blur'],true);
  assert.deepEqual(materialProps(id,{[id]:{glowColor:'bad'}}),materialProps(id));
  assert.deepEqual(materialProps('__proto__'),materialProps('pearl-surface'));
  assert.deepEqual(materialProps('digital-lcd',surfaces),materialProps('digital-lcd'));
});
const studio = await vite.ssrLoadModule('/src/atmospheres/studio.ts');
const {readAeroOverrides,readCybercoreOverrides} = await vite.ssrLoadModule('/src/atmospheres/overrides.ts');

test('Studio 2.0 preserves v0.1.5 controls, image and ASCII across edits, reload and reset',()=>{
  const old={chrome:0,titanium:82,cobalt:10,lcd:97,glow:32,effects:false};
  const data=profile({[profileKey]:JSON.stringify({version:2,activeId:'aero',byId:{
    aero:{aero:{background:'Custom',zoom:125,gloss:12},ascii:{mode:'Terrain'}},
    cybercore:{cybercore:old}
  }})});
  const first=restoreProfile(data);
  assert.deepEqual(first.byId.cybercore.cybercore,old);
  const {transparency,...aero}=studio.aeroPresets.Aquatic;
  const second=updateAtmosphere(first,'aero',{transparency,aero});
  saveProfile(data,updateAtmosphere(second,'cybercore',{cybercore:{poly:15}}));
  const result=restoreProfile(data);
  assert.deepEqual(result.byId.cybercore.cybercore,{...old,poly:15});
  assert.equal(result.byId.aero.aero.background,'Custom');
  assert.equal(result.byId.aero.aero.zoom,125);
  assert.equal(result.byId.aero.ascii.mode,'Terrain');
  assert.equal(result.byId.aero.aero.water,96);
  assert.deepEqual(resetAtmosphere(result,'cybercore').byId.aero,result.byId.aero);
});

test('both studios recognize only matching material presets and validate new bounds',()=>{
  for(const [base,choices,read] of [[studio.aeroDefaults,studio.aeroPresets,readAeroOverrides],
    [studio.cyberDefaults,studio.cyberPresets,readCybercoreOverrides]]){
    assert.equal(studio.presetName(base,base,choices),'default');
    assert.equal(Object.keys(choices).length,4);
    for(const [name,patch] of Object.entries(choices)){
      assert.equal(studio.presetName(patch,base,choices),name);
      const {transparency,...fields}=patch;
      assert.deepEqual(read(fields),fields);
      const key=Object.keys(fields)[0];
      assert.equal(studio.presetName({...patch,[key]:0},base,choices),'custom');
    }
    for(const key of Object.keys(base).filter(k=>k!=='transparency')){
      const max=key==='glass'?18:100;
      for(const value of [0,max])assert.deepEqual(read({[key]:value}),{[key]:value});
      for(const bad of [null,'88',-1,max+1,0.5])assert.deepEqual(read({[key]:bad}),{});
    }
  }
});

test('minimizing Vista suspends decorative motion without removing playback slots',()=>{
  const slots={visualizer:createElement('canvas'),playbackControls:createElement('button',null,'play')};
  const render=motionPaused=>renderToStaticMarkup(createElement(PlayerLayout,{
    preset:'player',vistaLayers:createElement('div'),slots,motionPaused
  }));
  assert.match(render(true),/data-motion-paused="true"/);
  assert.match(render(true),/<canvas/);
  assert.match(render(true),/<button>play/);
  assert.equal(render(true).replace(' data-motion-paused="true"',''),render(false));
});
