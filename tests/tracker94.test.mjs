import assert from 'node:assert/strict';
import {after, test} from 'node:test';
import {createServer} from 'vite';
import {createElement} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';

const vite = await createServer({configFile:false, optimizeDeps:{noDiscovery:true}, server:{middlewareMode:true, ws:false, watch:null}});
after(() => vite.close());

const {registry, resolveAtmosphere, validManifest} = await vite.ssrLoadModule('/src/atmospheres/engine.ts');
const {restoreProfile, saveProfile, updateAtmosphere, resetAtmosphere} = await vite.ssrLoadModule('/src/atmospheres/storage.ts');
const {resolveLayout, isLayoutPreset, componentAreas} = await vite.ssrLoadModule('/src/ui/layouts.ts');
const {PlayerLayout} = await vite.ssrLoadModule('/src/ui/PlayerLayout.tsx');
const {asciiPalettes} = await vite.ssrLoadModule('/src/atmospheres/overrides.ts');
const {computeTrackerBars, trackerBarCount, trackerBandRange} = await vite.ssrLoadModule('/src/trackerSpectrum.ts');
const {computeTrackerNavSplit} = await vite.ssrLoadModule('/src/ui/trackerNav.ts');

function memoryStorage() {
  const map = new Map();
  return {getItem: k => map.get(k) ?? null, setItem: (k, v) => map.set(k, v)};
}

test('TRACKER ’94 is registered separately from Terminal with rainbow Spectrum defaults', () => {
  const terminal = registry.get('terminal');
  const tracker = registry.get('tracker-94');
  assert.ok(terminal, 'Terminal must remain available');
  assert.ok(tracker, 'TRACKER ’94 must be registered');
  assert.ok(validManifest(JSON.parse(JSON.stringify(tracker))));
  assert.equal(tracker.identity.name, 'TRACKER ’94');
  assert.equal(tracker.layout.preset, 'tracker94');
  assert.equal(tracker.window.effect, 'none');

  const resolved = resolveAtmosphere({activeId:'tracker-94', custom:{}});
  assert.equal(resolved.surfaceStyle, 'tracker94');
  assert.equal(resolved.visualizerMode, 'Spectrum');
  assert.equal(resolved.visualizerPalette, 'rainbow');
  assert.equal(resolved.palette.font, 'Consolas');
  assert.equal(resolved.palette.surface, '#1c2028');
  assert.ok(asciiPalettes.includes('Радуга'));
  assert.ok(Object.values(resolved.variants).every(v => v === 'TRACKER94'));
  assert.equal(resolved.variants.musicLibrary, 'TRACKER94');
  assert.equal(resolved.variants.playbackQueue, 'TRACKER94');
  assert.equal(componentAreas.length, Object.keys(resolved.variants).length);
});

test('tracker94 layout keeps stable PlayerLayout slot order across atmosphere switches', () => {
  assert.ok(isLayoutPreset('tracker94'));
  const player = resolveLayout('player');
  const tracker = resolveLayout('tracker94');
  assert.notEqual(tracker.className, player.className);
  assert.deepEqual(tracker.regions, player.regions);

  const sequence = Object.values(tracker.regions).flat();
  const slots = Object.fromEntries(sequence.map(name => [name, createElement('i', null, name)]));
  const markup = renderToStaticMarkup(createElement(PlayerLayout, {preset:'tracker94', slots, status:'status'}));
  assert.match(markup, /<main class="shell redesigned tracker-layout">/);
  assert.deepEqual([...markup.matchAll(/<i>(.*?)<\/i>/g)].map(m => m[1]), sequence);
});

test('TRACKER ’94 profile overrides persist and reset independently of Aero and Terminal', () => {
  const storage = memoryStorage();
  let state = restoreProfile(storage);
  state = updateAtmosphere(state, 'aero', {ascii:{mode:'Ocean', cell:11}});
  state = updateAtmosphere(state, 'terminal', {ascii:{mode:'Matrix', cell:9}});
  state = updateAtmosphere(state, 'tracker-94', {ascii:{mode:'Spectrum', palette:'Радуга', cell:8}, palette:{opacity:92}});
  saveProfile(storage, {...state, activeId:'tracker-94'});

  const restored = restoreProfile(storage);
  assert.equal(restored.activeId, 'tracker-94');
  assert.deepEqual(restored.byId['tracker-94'].ascii, {mode:'Spectrum', palette:'Радуга', cell:8});
  assert.deepEqual(restored.byId['tracker-94'].palette, {opacity:92});
  assert.deepEqual(restored.byId.aero.ascii, {mode:'Ocean', cell:11});
  assert.deepEqual(restored.byId.terminal.ascii, {mode:'Matrix', cell:9});

  const reset = resetAtmosphere(restored, 'tracker-94');
  assert.equal(reset.byId['tracker-94'], undefined);
  assert.deepEqual(reset.byId.aero, restored.byId.aero);
  assert.deepEqual(reset.byId.terminal, restored.byId.terminal);
});

test('TRACKER ’94 spectrum covers every active FFT band at 920x610 and 600x520 without drops', () => {
  // Silence must produce strictly zeros (no fake peaks)
  for (const width of [328, 219]) {
    const bars = trackerBarCount(width, 8, 64);
    assert.ok(computeTrackerBars(Array(64).fill(0), bars).every(v => v === 0));

    // Every single source band 0..63 (including previously dropped band 47 / 3520 Hz) must activate a bar
    const covered = new Set();
    let prevPeakBar = -1;
    for (let band = 0; band < 64; band++) {
      const frame = Array(64).fill(0);
      frame[band] = 0.72;
      const out = computeTrackerBars(frame, bars);
      const activeIdx = out.findIndex(v => v > 0);
      assert.ok(activeIdx >= 0, `Band ${band} was dropped at width ${width} (${bars} bars)`);
      assert.equal(out[activeIdx], 0.72);
      assert.ok(activeIdx >= prevPeakBar, `Band ${band} moved backward: ${activeIdx} < ${prevPeakBar}`);
      prevPeakBar = activeIdx;
      const [s, e] = trackerBandRange(activeIdx, bars, 64);
      for (let b = s; b < e; b++) covered.add(b);
    }
    assert.equal(covered.size, 64, `Expected all 64 bands covered at width ${width}`);
  }
});

test('TRACKER ’94 nav overflow split reserves More button cleanly without clipping', () => {
  const widths = [82, 68, 108, 70, 68, 152, 134, 128];
  const gap = 3;
  const moreW = 78;
  assert.equal(computeTrackerNavSplit(widths, 900, moreW, gap), widths.length);

  for (const avail of [220, 420, 610, 740]) {
    const visible = computeTrackerNavSplit(widths, avail, moreW, gap);
    assert.ok(visible >= 1 && visible < widths.length);
    const used = widths.slice(0, visible).reduce((a, b) => a + b, 0) + Math.max(0, visible - 1) * gap;
    assert.ok(used + gap + moreW <= avail, `Overflowed avail=${avail}: used=${used}, more=${moreW}`);
  }
});
