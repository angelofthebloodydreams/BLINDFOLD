export type EqBands = [number, number, number, number, number];

export type EqParams = {
  bypass: boolean;
  preamp_db: number;
  bands: EqBands;
};

export type EqPresetId = 'flat' | 'bass_boost' | 'vocal' | 'treble_boost' | 'custom';

export const EQ_STORAGE_KEY = 'blindfold.eq.v1';
export const EQ_BAND_MIN = -12;
export const EQ_BAND_MAX = 12;
export const EQ_PREAMP_MIN = -18;
export const EQ_PREAMP_MAX = 0;
export const EQ_STEP = 0.5;

export const EQ_BANDS: ReadonlyArray<{ freq: number; label: string }> = [
  { freq: 80, label: 'Бас · 80 Гц' },
  { freq: 250, label: '250 Гц' },
  { freq: 1000, label: '1 кГц' },
  { freq: 4000, label: '4 кГц' },
  { freq: 10000, label: 'Верх · 10 кГц' },
];

export type EqPreset = {
  id: Exclude<EqPresetId, 'custom'>;
  label: string;
  bands: EqBands;
  preamp_db: number;
};

export const EQ_PRESETS: ReadonlyArray<EqPreset> = [
  { id: 'flat', label: 'Flat', bands: [0, 0, 0, 0, 0], preamp_db: 0 },
  { id: 'bass_boost', label: 'Bass Boost', bands: [5, 2, 0, 0, 0], preamp_db: -5 },
  { id: 'vocal', label: 'Vocal', bands: [-2, 0, 3.5, 2.5, 0], preamp_db: -3.5 },
  { id: 'treble_boost', label: 'Treble Boost', bands: [0, 0, 0, 2.5, 5], preamp_db: -5 },
];

export function defaultEqParams(): EqParams {
  return {
    bypass: true,
    preamp_db: 0,
    bands: [0, 0, 0, 0, 0],
  };
}

export function snapStep(value: number, min: number, max: number): number {
  const clamped = Math.min(max, Math.max(min, value));
  const snapped = Math.round(clamped / EQ_STEP) * EQ_STEP;
  return Object.is(snapped, -0) ? 0 : snapped;
}

function isObjectRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function sanitizeEqParams(raw: unknown): EqParams {
  const fallback = defaultEqParams();
  if (!isObjectRecord(raw)) return fallback;
  if (raw.version !== undefined && raw.version !== 1) return fallback;

  const bypass = raw.bypass === false ? false : true;
  const preamp_db =
    typeof raw.preamp_db === 'number' && Number.isFinite(raw.preamp_db)
      ? snapStep(raw.preamp_db, EQ_PREAMP_MIN, EQ_PREAMP_MAX)
      : fallback.preamp_db;

  const rawBands = Array.isArray(raw.bands) ? raw.bands : [];
  const bands: EqBands = [0, 0, 0, 0, 0];
  for (let i = 0; i < 5; i++) {
    const item = rawBands[i];
    bands[i] =
      typeof item === 'number' && Number.isFinite(item)
        ? snapStep(item, EQ_BAND_MIN, EQ_BAND_MAX)
        : 0;
  }
  return { bypass, preamp_db, bands };
}

export function readEqSettings(storage: Pick<Storage, 'getItem'>): EqParams {
  try {
    const text = storage.getItem(EQ_STORAGE_KEY);
    if (!text) return defaultEqParams();
    return sanitizeEqParams(JSON.parse(text) as unknown);
  } catch {
    return defaultEqParams();
  }
}

export function saveEqSettings(storage: Pick<Storage, 'setItem'>, params: EqParams): void {
  storage.setItem(EQ_STORAGE_KEY, JSON.stringify({ version: 1, ...params }));
}

export function detectEqPreset(params: EqParams): EqPresetId {
  for (const preset of EQ_PRESETS) {
    const preampMatches = Math.abs(params.preamp_db - preset.preamp_db) < 1e-3;
    const bandsMatch = preset.bands.every((gain, i) => Math.abs(params.bands[i] - gain) < 1e-3);
    if (preampMatches && bandsMatch) return preset.id;
  }
  return 'custom';
}

export function applyEqPreset(
  current: EqParams,
  presetId: Exclude<EqPresetId, 'custom'>,
): EqParams {
  const preset = EQ_PRESETS.find(item => item.id === presetId) ?? EQ_PRESETS[0];
  return {
    bypass: current.bypass,
    preamp_db: preset.preamp_db,
    bands: [...preset.bands] as EqBands,
  };
}

export function formatDb(value: number, locale: 'ru' | 'en'): string {
  const normalized = Object.is(value, -0) || Math.abs(value) < 0.05 ? 0 : value;
  const fixed = Math.abs(normalized).toFixed(1);
  const digits = locale === 'ru' ? fixed.replace('.', ',') : fixed;
  const sign = normalized > 0 ? '+' : normalized < 0 ? '−' : '';
  return `${sign}${digits} ${locale === 'ru' ? 'дБ' : 'dB'}`;
}
