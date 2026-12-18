import assert from 'node:assert/strict';
import {after, test} from 'node:test';
import {createServer} from 'vite';
import {createElement} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';

const vite = await createServer({configFile:false, optimizeDeps:{noDiscovery:true}, server:{middlewareMode:true, ws:false, watch:null}});
after(() => vite.close());

const storageMap = new Map();
globalThis.localStorage = {
  getItem: key => storageMap.get(key) ?? null,
  setItem: (key, value) => { storageMap.set(key, String(value)); },
  removeItem: key => { storageMap.delete(key); },
};
globalThis.document = { documentElement: { lang: 'ru' } };

const {transitionBlindfold, shouldPollVisualizer, shouldHideStageControls} = await vite.ssrLoadModule('/src/ui/blindfoldMode.ts');
const {BlindfoldOverlay} = await vite.ssrLoadModule('/src/ui/BlindfoldOverlay.tsx');

const sampleFrame = {
  track: {name: 'Liquid Signal', format: 'WAV', hz: 48000, duration: 92},
  artist: 'North Array',
  seekable: true,
  playing: true,
  position: 12.4,
  volume: 0.4,
  cover: null,
};

test('blindfold state machine transitions and double Escape flow', () => {
  assert.equal(transitionBlindfold('off', 'enter'), 'stage');
  assert.equal(transitionBlindfold('stage', 'enter'), 'stage');
  assert.equal(transitionBlindfold('off', 'audio-only'), 'off');
  assert.equal(transitionBlindfold('stage', 'audio-only'), 'audio-only');
  assert.equal(transitionBlindfold('audio-only', 'audio-only'), 'audio-only');
  assert.equal(transitionBlindfold('audio-only', 'escape'), 'stage');
  assert.equal(transitionBlindfold('stage', 'escape'), 'off');
  assert.equal(transitionBlindfold('off', 'escape'), 'off');
  assert.equal(transitionBlindfold('audio-only', 'back-to-stage'), 'stage');
  assert.equal(transitionBlindfold('stage', 'back-to-stage'), 'stage');
  assert.equal(transitionBlindfold('audio-only', 'exit'), 'off');
  assert.equal(transitionBlindfold('stage', 'exit'), 'off');
});

test('visualizer polling stops in audio-only, minimized, or off states', () => {
  assert.equal(shouldPollVisualizer({mode: 'off', minimized: false, visualizerOff: false}), true);
  assert.equal(shouldPollVisualizer({mode: 'stage', minimized: false, visualizerOff: false}), true);
  assert.equal(shouldPollVisualizer({mode: 'audio-only', minimized: false, visualizerOff: false}), false);
  assert.equal(shouldPollVisualizer({mode: 'stage', minimized: true, visualizerOff: false}), false);
  assert.equal(shouldPollVisualizer({mode: 'stage', minimized: false, visualizerOff: true}), false);
});

test('stage controls only hide when playing, idle, and unfocused', () => {
  assert.equal(shouldHideStageControls({mode: 'stage', playing: true, idle: true, controlsFocused: false}), true);
  assert.equal(shouldHideStageControls({mode: 'stage', playing: true, idle: true, controlsFocused: true}), false);
  assert.equal(shouldHideStageControls({mode: 'stage', playing: true, idle: false, controlsFocused: false}), false);
  assert.equal(shouldHideStageControls({mode: 'stage', playing: false, idle: true, controlsFocused: false}), false);
  assert.equal(shouldHideStageControls({mode: 'off', playing: true, idle: true, controlsFocused: false}), false);
  assert.equal(shouldHideStageControls({mode: 'audio-only', playing: true, idle: true, controlsFocused: false}), false);
});

test('BlindfoldOverlay renders nothing when off, stage chrome in stage, blackout in audio-only', () => {
  const noop = () => {};
  const common = {
    frame: sampleFrame,
    album: 'Sea Glass',
    artVariant: 'Aero',
    busy: false,
    hideControls: false,
    blackoutControlsVisible: false,
    onStep: noop,
    onPlayPause: noop,
    onVolume: noop,
    onAudioOnly: noop,
    onBackToStage: noop,
    onExit: noop,
    onControlsFocusChange: noop,
  };

  assert.equal(renderToStaticMarkup(createElement(BlindfoldOverlay, {...common, mode: 'off'})), '');

  const stageHtml = renderToStaticMarkup(createElement(BlindfoldOverlay, {...common, mode: 'stage', hideControls: true}));
  assert.match(stageHtml, /blindfold-caption/);
  assert.match(stageHtml, /Liquid Signal/);
  assert.match(stageHtml, /North Array/);
  assert.match(stageHtml, /data-hidden="true"/);
  assert.match(stageHtml, /blindfold-audio-only-btn/);
  assert.match(stageHtml, /blindfold-exit-btn/);

  const blackoutHtml = renderToStaticMarkup(createElement(BlindfoldOverlay, {...common, mode: 'audio-only', blackoutControlsVisible: true}));
  assert.match(blackoutHtml, /blindfold-blackout/);
  assert.match(blackoutHtml, /data-controls-visible="true"/);
  assert.match(blackoutHtml, /blindfold-back-stage-btn/);
  assert.match(blackoutHtml, /blindfold-exit-btn/);
});
