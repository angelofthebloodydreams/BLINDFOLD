import {useState} from 'react';
import {tr} from '../language';
import {Cover} from '../library';
import type {Frame} from '../ipc';
import type {ComponentVariant} from './layouts';
import type {BlindfoldState} from './blindfoldMode';

export function BlindfoldOverlay({
  mode,
  frame,
  album,
  artVariant,
  busy,
  hideControls,
  blackoutControlsVisible,
  onStep,
  onPlayPause,
  onVolume,
  onAudioOnly,
  onBackToStage,
  onExit,
  onControlsFocusChange,
}: {
  mode: BlindfoldState;
  frame: Frame;
  album: string;
  artVariant: ComponentVariant;
  busy: boolean;
  hideControls: boolean;
  blackoutControlsVisible: boolean;
  onStep: (back: boolean) => void;
  onPlayPause: () => void;
  onVolume: (value: number) => void;
  onAudioOnly: () => void;
  onBackToStage: () => void;
  onExit: () => void;
  onControlsFocusChange: (focused: boolean) => void;
}) {
  const [volumeDraft, setVolumeDraft] = useState<number | null>(null);
  if (mode === 'off') return null;

  const title = frame.track?.name ?? tr('Ничего не играет');
  const subtitle = frame.artist || album || '';
  const playLabel = tr(frame.playing ? 'Пауза' : 'Воспроизвести');
  const volumePercent = Math.round(Math.max(0, Math.min(1, frame.volume)) * 100);

  if (mode === 'audio-only') {
    return (
      <div
        className="blindfold-blackout"
        role="region"
        aria-label={tr('Только звук')}
        tabIndex={-1}
        data-controls-visible={blackoutControlsVisible ? 'true' : undefined}
      >
        <div
          className="blindfold-blackout-bar"
          onFocusCapture={() => onControlsFocusChange(true)}
          onBlurCapture={e => {
            if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
              onControlsFocusChange(false);
            }
          }}
        >
          <button
            type="button"
            className="blindfold-back-stage-btn"
            onClick={onBackToStage}
          >
            {tr('Вернуться к сцене')}
          </button>
          <button
            type="button"
            className="blindfold-exit-btn"
            onClick={onExit}
          >
            {tr('В медиатеку')}
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="blindfold-stage-chrome" role="region" aria-label={tr('Тихая сцена')}>
      <div className="blindfold-caption">
        <Cover id={frame.cover ?? null} variant={artVariant} />
        <div className="blindfold-caption-copy">
          <strong>{title}</strong>
          {subtitle && <small>{subtitle}</small>}
        </div>
      </div>
      <div
        className="blindfold-bar"
        data-hidden={hideControls ? 'true' : undefined}
        onFocusCapture={() => onControlsFocusChange(true)}
        onBlurCapture={e => {
          if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
            onControlsFocusChange(false);
          }
        }}
      >
        <div className="blindfold-transport">
          <button
            type="button"
            aria-label={tr('Предыдущий трек')}
            title={tr('Предыдущий трек')}
            disabled={busy}
            onClick={() => onStep(true)}
          >
            <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true">
              <path fill="currentColor" d="M5 4h2v16H5z M19 4v16L8 12z" />
            </svg>
          </button>
          <button
            type="button"
            className="blindfold-play"
            aria-label={playLabel}
            title={playLabel}
            disabled={!frame.track || busy}
            onClick={onPlayPause}
          >
            <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
              <path fill="currentColor" d={frame.playing ? 'M5 4h5v16H5z M14 4h5v16h-5z' : 'M6 3l14 9-14 9z'} />
            </svg>
          </button>
          <button
            type="button"
            aria-label={tr('Следующий трек')}
            title={tr('Следующий трек')}
            disabled={busy}
            onClick={() => onStep(false)}
          >
            <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true">
              <path fill="currentColor" d="M17 4h2v16h-2z M5 4l11 8-11 8z" />
            </svg>
          </button>
        </div>
        <label className="blindfold-volume" title={tr('Громкость')}>
          <svg aria-hidden="true" width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
            <path d="M3 9h4l5-4v14l-5-4H3z" />
            {frame.volume > 0 ? (
              <>
                <path d="M15 8a6 6 0 0 1 0 8" />
                {frame.volume > 0.5 && <path d="M18 5a10 10 0 0 1 0 14" />}
              </>
            ) : (
              <path d="m16 9 5 6m0-6-5 6" />
            )}
          </svg>
          <input
            type="range"
            aria-label={tr('Громкость')}
            min={0}
            max={100}
            step={1}
            value={volumeDraft ?? volumePercent}
            onChange={e => {
              const next = e.currentTarget.valueAsNumber;
              setVolumeDraft(next);
              if (!busy) {
                setVolumeDraft(null);
                onVolume(next);
              }
            }}
            onPointerUp={e => {
              const next = e.currentTarget.valueAsNumber;
              setVolumeDraft(null);
              onVolume(next);
            }}
            onKeyUp={e => {
              if (volumeDraft !== null) {
                const next = e.currentTarget.valueAsNumber;
                setVolumeDraft(null);
                onVolume(next);
              }
            }}
            onBlur={() => setVolumeDraft(null)}
          />
        </label>
        <div className="blindfold-actions">
          <button
            type="button"
            className="blindfold-audio-only-btn"
            onClick={onAudioOnly}
          >
            {tr('Только звук')}
          </button>
          <button
            type="button"
            className="blindfold-exit-btn"
            aria-label={tr('Выйти из Blindfold Mode')}
            onClick={onExit}
          >
            {tr('Выйти')}
          </button>
        </div>
      </div>
    </div>
  );
}
