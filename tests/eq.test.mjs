import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { createServer } from 'vite';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

const vite = await createServer({
  configFile: false,
  optimizeDeps: { noDiscovery: true },
  server: { middlewareMode: true, ws: false, watch: null },
});
after(() => vite.close());

function memoryStorage(entries = {}) {
  const map = new Map(Object.entries(entries));
  return {
    getItem: key => map.get(key) ?? null,
    setItem: (key, value) => {
      map.set(key, value);
    },
    dump: () => Object.fromEntries(map),
  };
}

let lang = 'ru';
const prevStorage = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
const prevDoc = Object.getOwnPropertyDescriptor(globalThis, 'document');
Object.defineProperty(globalThis, 'localStorage', {
  configurable: true,
  value: { getItem: key => (key === 'blindfold.language' ? lang : null) },
});
Object.defineProperty(globalThis, 'document', {
  configurable: true,
  value: { documentElement: {} },
});
after(() => {
  for (const [key, desc] of [
    ['localStorage', prevStorage],
    ['document', prevDoc],
  ]) {
    if (desc) Object.defineProperty(globalThis, key, desc);
    else delete globalThis[key];
  }
});

const {
  EQ_STORAGE_KEY,
  EQ_PRESETS,
  defaultEqParams,
  readEqSettings,
  saveEqSettings,
  sanitizeEqParams,
  detectEqPreset,
  applyEqPreset,
} = await vite.ssrLoadModule('/src/eq.ts');
const { EqSettings } = await vite.ssrLoadModule('/src/ui/EqSettings.tsx');

test('old profile without EQ defaults to Flat, preamp 0, Bypass on', () => {
  const storage = memoryStorage({
    'blindfold.transport': JSON.stringify({ volume: 0.72, position: 12, repeat: 'off', shuffle: false }),
    'blindfold.output': 'wasapi-exclusive',
  });
  assert.deepEqual(readEqSettings(storage), defaultEqParams());
  assert.equal(readEqSettings(storage).bypass, true);
  assert.equal(readEqSettings(storage).preamp_db, 0);
  assert.deepEqual(readEqSettings(storage).bands, [0, 0, 0, 0, 0]);
});

test('corrupted or outdated EQ storage recovers independently without resetting other settings', () => {
  const otherTransport = JSON.stringify({ volume: 0.5, position: 42, repeat: 'all', shuffle: true });
  const otherOutput = 'custom-dac-id';
  const otherAtmosphere = JSON.stringify({ version: 2, activeId: 'aero', transitions: true, byId: {} });

  for (const broken of ['{bad json', 'null', '[]', JSON.stringify({ version: 99, bypass: false })]) {
    const storage = memoryStorage({
      [EQ_STORAGE_KEY]: broken,
      'blindfold.transport': otherTransport,
      'blindfold.output': otherOutput,
      'blindfold.atmosphere.v2': otherAtmosphere,
    });
    assert.deepEqual(readEqSettings(storage), defaultEqParams());
    assert.equal(storage.getItem('blindfold.transport'), otherTransport);
    assert.equal(storage.getItem('blindfold.output'), otherOutput);
    assert.equal(storage.getItem('blindfold.atmosphere.v2'), otherAtmosphere);
  }

  // Partial corruption: valid fields preserved, invalid fields repaired cleanly
  const repaired = sanitizeEqParams({
    version: 1,
    bypass: false,
    preamp_db: 99,
    bands: [4.3, 'bad', -20, 12, Number.NaN],
  });
  assert.deepEqual(repaired, {
    bypass: false,
    preamp_db: 0,
    bands: [4.5, 0, -12, 12, 0],
  });
});

test('editing in Bypass keeps Bypass on; preset -> manual edit -> reset & persistence round-trip', () => {
  const storage = memoryStorage();
  let state = readEqSettings(storage);
  assert.equal(state.bypass, true);
  assert.equal(detectEqPreset(state), 'flat');

  // Selecting a preset while in Bypass must NOT disable Bypass
  state = applyEqPreset(state, 'bass_boost');
  assert.equal(state.bypass, true);
  assert.equal(detectEqPreset(state), 'bass_boost');
  assert.deepEqual(state.bands, [5, 2, 0, 0, 0]);
  assert.equal(state.preamp_db, -5);

  // Manual edit -> Custom while still preserving Bypass
  state = { ...state, bands: [5, 2, 1.5, 0, 0] };
  assert.equal(detectEqPreset(state), 'custom');
  assert.equal(state.bypass, true);

  // Turn EQ active and save -> simulate restart
  state = { ...state, bypass: false };
  saveEqSettings(storage, state);
  const afterRestart = readEqSettings(storage);
  assert.deepEqual(afterRestart, state);

  // Verify all named presets match detectEqPreset
  for (const preset of EQ_PRESETS) {
    const applied = applyEqPreset({ bypass: false, preamp_db: 0, bands: [0, 0, 0, 0, 0] }, preset.id);
    assert.equal(detectEqPreset(applied), preset.id);
    assert.equal(applied.bypass, false);
  }

  // Reset returns Flat, preamp 0, Bypass on
  const reset = defaultEqParams();
  assert.deepEqual(reset, { bypass: true, preamp_db: 0, bands: [0, 0, 0, 0, 0] });
});

test('EqSettings renders accessible sliders, labels, overload warning, and clean RU/EN localization', () => {
  const active = {
    bypass: false,
    preamp_db: -3.5,
    bands: [-2, 0, 3.5, 2.5, 0],
  };

  lang = 'ru';
  const ruHtml = renderToStaticMarkup(
    createElement(EqSettings, { value: active, overload: true, onChange: () => {} }),
  );
  assert.ok(ruHtml.includes('EQ активен'));
  assert.ok(ruHtml.includes('Бас · 80 Гц'));
  assert.ok(ruHtml.includes('Верх · 10 кГц'));
  assert.ok(ruHtml.includes('Preamp'));
  assert.ok(ruHtml.includes('Перегруз EQ'));
  assert.ok(ruHtml.includes('Сбросить EQ'));
  assert.ok(ruHtml.includes('step="0.5"'));
  assert.ok(ruHtml.includes('aria-label="Бас · 80 Гц"'));

  lang = 'en';
  const enHtml = renderToStaticMarkup(
    createElement(EqSettings, { value: { ...active, bypass: true }, overload: true, onChange: () => {} }),
  );
  assert.doesNotMatch(enHtml, /[а-яё]/iu, `unexpected Cyrillic in EN render: ${enHtml}`);
  assert.ok(enHtml.includes('Bypass'));
  assert.ok(enHtml.includes('Bass · 80 Hz'));
  assert.ok(enHtml.includes('Treble · 10 kHz'));
  assert.ok(enHtml.includes('EQ overload'));
  assert.ok(enHtml.includes('Reset EQ'));
});
