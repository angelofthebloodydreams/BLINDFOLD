import type { CSSProperties } from 'react';
import {
  EQ_BANDS,
  EQ_BAND_MAX,
  EQ_BAND_MIN,
  EQ_PREAMP_MAX,
  EQ_PREAMP_MIN,
  EQ_PRESETS,
  EQ_STEP,
  applyEqPreset,
  defaultEqParams,
  detectEqPreset,
  formatDb,
  snapStep,
  type EqBands,
  type EqParams,
  type EqPresetId,
} from '../eq';
import { language, tr } from '../language';

function fillPercent(value: number, min: number, max: number): string {
  return `${(100 * (value - min)) / (max - min)}%`;
}

export function EqSettings({
  value,
  overload,
  onChange,
}: {
  value: EqParams;
  overload: boolean;
  onChange: (next: EqParams) => void;
}) {
  const locale = language();
  const activePreset = detectEqPreset(value);

  function setBand(index: number, raw: number) {
    if (!Number.isFinite(raw)) return;
    const nextBands = [...value.bands] as EqBands;
    nextBands[index] = snapStep(raw, EQ_BAND_MIN, EQ_BAND_MAX);
    onChange({ ...value, bands: nextBands });
  }

  function setPreamp(raw: number) {
    if (!Number.isFinite(raw)) return;
    onChange({ ...value, preamp_db: snapStep(raw, EQ_PREAMP_MIN, EQ_PREAMP_MAX) });
  }

  return (
    <fieldset className="eq-panel" data-bypass={value.bypass}>
      <legend>{tr('Эквалайзер')}</legend>

      <div className="eq-header">
        <span className="eq-status" role="status">
          {tr(value.bypass ? 'Bypass' : 'EQ активен')}
        </span>
        <button
          type="button"
          className="eq-bypass-toggle"
          aria-pressed={!value.bypass}
          onClick={() => onChange({ ...value, bypass: !value.bypass })}
        >
          {tr(value.bypass ? 'Включить EQ' : 'Включить Bypass')}
        </button>
      </div>

      <label className="eq-preset-row">
        <span>{tr('Пресет')}</span>
        <select
          aria-label={tr('Пресет')}
          value={activePreset}
          onChange={event => {
            const id = event.target.value as EqPresetId;
            if (id !== 'custom') onChange(applyEqPreset(value, id));
          }}
        >
          {EQ_PRESETS.map(preset => (
            <option key={preset.id} value={preset.id}>
              {preset.label}
            </option>
          ))}
          <option value="custom" disabled>
            {tr('Пользовательский')}
          </option>
        </select>
      </label>

      <div className="eq-sliders">
        {EQ_BANDS.map((band, index) => {
          const gain = value.bands[index] ?? 0;
          const label = tr(band.label);
          const formatted = formatDb(gain, locale);
          return (
            <div className="eq-row" key={band.freq}>
              <span className="eq-label">{label}</span>
              <input
                type="range"
                min={EQ_BAND_MIN}
                max={EQ_BAND_MAX}
                step={EQ_STEP}
                value={gain}
                aria-label={label}
                aria-valuetext={formatted}
                style={{ '--fill': fillPercent(gain, EQ_BAND_MIN, EQ_BAND_MAX) } as CSSProperties}
                onChange={event => setBand(index, event.target.valueAsNumber)}
              />
              <output aria-hidden="true">{formatted}</output>
            </div>
          );
        })}

        <div className="eq-row eq-preamp">
          <span className="eq-label">{tr('Preamp')}</span>
          <input
            type="range"
            min={EQ_PREAMP_MIN}
            max={EQ_PREAMP_MAX}
            step={EQ_STEP}
            value={value.preamp_db}
            aria-label={tr('Preamp')}
            aria-valuetext={formatDb(value.preamp_db, locale)}
            style={
              {
                '--fill': fillPercent(value.preamp_db, EQ_PREAMP_MIN, EQ_PREAMP_MAX),
              } as CSSProperties
            }
            onChange={event => setPreamp(event.target.valueAsNumber)}
          />
          <output aria-hidden="true">{formatDb(value.preamp_db, locale)}</output>
        </div>
      </div>

      {overload && (
        <p className="eq-overload" role="status" aria-live="polite">
          <strong>{tr('Перегруз EQ')}</strong> —{' '}
          {tr('пик после эквалайзера превысил 0 дБ. Уменьшите Preamp или усиление полос.')}
        </p>
      )}

      <div className="eq-actions">
        <button type="button" onClick={() => onChange(defaultEqParams())}>
          {tr('Сбросить EQ')}
        </button>
      </div>
    </fieldset>
  );
}
