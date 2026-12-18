export type BlindfoldState = 'off' | 'stage' | 'audio-only';
export type BlindfoldAction = 'enter' | 'audio-only' | 'back-to-stage' | 'exit' | 'escape';

export function transitionBlindfold(state: BlindfoldState, action: BlindfoldAction): BlindfoldState {
  switch (action) {
    case 'enter':
      return state === 'off' ? 'stage' : state;
    case 'audio-only':
      return state === 'stage' ? 'audio-only' : state;
    case 'back-to-stage':
      return state === 'audio-only' ? 'stage' : state;
    case 'exit':
      return 'off';
    case 'escape':
      if (state === 'audio-only') return 'stage';
      if (state === 'stage') return 'off';
      return 'off';
  }
}

export function shouldPollVisualizer({
  mode,
  minimized,
  visualizerOff,
}: {
  mode: BlindfoldState;
  minimized: boolean;
  visualizerOff: boolean;
}): boolean {
  return !minimized && !visualizerOff && mode !== 'audio-only';
}

export function shouldHideStageControls({
  mode,
  playing,
  idle,
  controlsFocused,
}: {
  mode: BlindfoldState;
  playing: boolean;
  idle: boolean;
  controlsFocused: boolean;
}): boolean {
  return mode === 'stage' && playing && idle && !controlsFocused;
}
