use rodio::{source::SeekError, ChannelCount, SampleRate, Source};
use serde::{Deserialize, Serialize};
use std::{
    sync::{
        atomic::{AtomicBool, AtomicU32, AtomicU64, Ordering},
        Arc, Mutex, OnceLock,
    },
    time::{Duration, Instant},
};

pub const BAND_COUNT: usize = 5;
pub const BAND_FREQS_HZ: [f64; BAND_COUNT] = [80.0, 250.0, 1000.0, 4000.0, 10000.0];
pub const BAND_DB_MIN: f32 = -12.0;
pub const BAND_DB_MAX: f32 = 12.0;
pub const PREAMP_DB_MIN: f32 = -18.0;
pub const PREAMP_DB_MAX: f32 = 0.0;

const PEAKING_Q: f64 = 1.0;
const SHELF_SLOPE: f64 = 1.0;
const FREQ_HZ_MIN: f64 = 20.0;
const BYPASS_RAMP_SECS: f64 = 0.015;
const PARAM_SMOOTH_TAU_SECS: f64 = 0.005;
const COEFF_UPDATE_INTERVAL: usize = 32;
const OVERLOAD_HOLD_MS: u64 = 1500;
const DENORMAL_THRESHOLD: f64 = 1e-24;

fn monotonic_ms() -> u64 {
    static EPOCH: OnceLock<Instant> = OnceLock::new();
    EPOCH.get_or_init(Instant::now).elapsed().as_millis() as u64
}

#[derive(Clone, Copy, Debug, PartialEq, Serialize, Deserialize)]
pub struct EqParams {
    pub bypass: bool,
    pub preamp_db: f32,
    pub bands: [f32; BAND_COUNT],
}

impl Default for EqParams {
    fn default() -> Self {
        Self {
            bypass: true,
            preamp_db: 0.0,
            bands: [0.0; BAND_COUNT],
        }
    }
}

impl EqParams {
    pub fn validate(&self) -> Result<(), String> {
        if !self.preamp_db.is_finite() || !(PREAMP_DB_MIN..=PREAMP_DB_MAX).contains(&self.preamp_db)
        {
            return Err(format!(
                "preamp_db вне допустимого диапазона: {PREAMP_DB_MIN}..={PREAMP_DB_MAX}"
            ));
        }
        for gain in self.bands {
            if !gain.is_finite() || !(BAND_DB_MIN..=BAND_DB_MAX).contains(&gain) {
                return Err(format!(
                    "Усиление полосы EQ вне допустимого диапазона: {BAND_DB_MIN}..={BAND_DB_MAX}"
                ));
            }
        }
        Ok(())
    }
}

/// Lock-free (wait-free on the audio thread) shared EQ parameters using a seqlock,
/// plus non-blocking post-EQ peak overload tracking.
pub struct EqShared {
    write_lock: Mutex<()>,
    version: AtomicU64,
    bypass: AtomicBool,
    preamp_db: AtomicU32,
    bands: [AtomicU32; BAND_COUNT],
    overload_count: AtomicU64,
    seen_overload_count: AtomicU64,
    overload_until_ms: AtomicU64,
}

impl Default for EqShared {
    fn default() -> Self {
        Self::new(EqParams::default())
    }
}

impl EqShared {
    pub fn new(params: EqParams) -> Self {
        Self {
            write_lock: Mutex::new(()),
            version: AtomicU64::new(0),
            bypass: AtomicBool::new(params.bypass),
            preamp_db: AtomicU32::new(params.preamp_db.to_bits()),
            bands: std::array::from_fn(|i| AtomicU32::new(params.bands[i].to_bits())),
            overload_count: AtomicU64::new(0),
            seen_overload_count: AtomicU64::new(0),
            overload_until_ms: AtomicU64::new(0),
        }
    }

    pub fn set(&self, params: EqParams) -> Result<EqParams, String> {
        params.validate()?;
        let _guard = self
            .write_lock
            .lock()
            .map_err(|_| "Ошибка состояния EQ".to_string())?;
        let v = self.version.load(Ordering::Relaxed);
        // Mark write-in-progress (odd version).
        self.version.store(v.wrapping_add(1), Ordering::Release);
        self.bypass.store(params.bypass, Ordering::Relaxed);
        self.preamp_db
            .store(params.preamp_db.to_bits(), Ordering::Relaxed);
        for (slot, gain) in self.bands.iter().zip(params.bands) {
            slot.store(gain.to_bits(), Ordering::Relaxed);
        }
        // Publish complete snapshot (even version).
        self.version.store(v.wrapping_add(2), Ordering::Release);
        if params.bypass {
            self.reset_overload();
        }
        Ok(params)
    }

    pub fn get(&self) -> EqParams {
        loop {
            if let Some((_, params)) = self.try_read_with_version() {
                return params;
            }
            std::hint::spin_loop();
        }
    }

    #[inline]
    fn version(&self) -> u64 {
        self.version.load(Ordering::Acquire)
    }

    /// Single non-blocking seqlock read attempt. Audio thread uses this and keeps
    /// previous parameters if a concurrent write is in progress.
    #[inline]
    fn try_read_with_version(&self) -> Option<(u64, EqParams)> {
        let v1 = self.version.load(Ordering::Acquire);
        if v1 & 1 != 0 {
            return None;
        }
        let params = EqParams {
            bypass: self.bypass.load(Ordering::Relaxed),
            preamp_db: f32::from_bits(self.preamp_db.load(Ordering::Relaxed)),
            bands: std::array::from_fn(|i| f32::from_bits(self.bands[i].load(Ordering::Relaxed))),
        };
        std::sync::atomic::fence(Ordering::Acquire);
        let v2 = self.version.load(Ordering::Relaxed);
        if v1 == v2 {
            Some((v1, params))
        } else {
            None
        }
    }

    #[inline]
    pub fn record_overload(&self) {
        self.overload_count.fetch_add(1, Ordering::Relaxed);
    }

    pub fn reset_overload(&self) {
        let current = self.overload_count.load(Ordering::Acquire);
        self.seen_overload_count.store(current, Ordering::Release);
        self.overload_until_ms.store(0, Ordering::Release);
    }

    pub fn is_overloaded(&self) -> bool {
        if self.bypass.load(Ordering::Relaxed) {
            self.reset_overload();
            return false;
        }
        let count = self.overload_count.load(Ordering::Acquire);
        let prev = self.seen_overload_count.swap(count, Ordering::AcqRel);
        let now = monotonic_ms();
        if count > prev {
            self.overload_until_ms
                .store(now.saturating_add(OVERLOAD_HOLD_MS), Ordering::Release);
            return true;
        }
        now < self.overload_until_ms.load(Ordering::Acquire)
    }
}

#[derive(Clone, Copy, Debug)]
struct BiquadCoeffs {
    b0: f64,
    b1: f64,
    b2: f64,
    a1: f64,
    a2: f64,
}

impl BiquadCoeffs {
    const IDENTITY: Self = Self {
        b0: 1.0,
        b1: 0.0,
        b2: 0.0,
        a1: 0.0,
        a2: 0.0,
    };

    #[inline]
    fn clamped_freq(sample_rate: f64, freq_hz: f64) -> f64 {
        let max_freq = (sample_rate * 0.45).max(FREQ_HZ_MIN);
        freq_hz.clamp(FREQ_HZ_MIN, max_freq)
    }

    #[inline]
    fn normalize(b0: f64, b1: f64, b2: f64, a0: f64, a1: f64, a2: f64) -> Self {
        let inv_a0 = 1.0 / a0;
        Self {
            b0: b0 * inv_a0,
            b1: b1 * inv_a0,
            b2: b2 * inv_a0,
            a1: a1 * inv_a0,
            a2: a2 * inv_a0,
        }
    }

    /// Audio EQ Cookbook peaking EQ biquad filter coefficients.
    fn peaking(sample_rate: f64, freq_hz: f64, gain_db: f64, q: f64) -> Self {
        if gain_db.abs() < 1e-6 || sample_rate <= 0.0 {
            return Self::IDENTITY;
        }
        let freq = Self::clamped_freq(sample_rate, freq_hz);
        let a = 10.0_f64.powf(gain_db / 40.0);
        let w0 = std::f64::consts::TAU * freq / sample_rate;
        let cos_w0 = w0.cos();
        let sin_w0 = w0.sin();
        let alpha = sin_w0 / (2.0 * q);

        Self::normalize(
            1.0 + alpha * a,
            -2.0 * cos_w0,
            1.0 - alpha * a,
            1.0 + alpha / a,
            -2.0 * cos_w0,
            1.0 - alpha / a,
        )
    }

    /// Audio EQ Cookbook low-shelf biquad filter coefficients.
    fn low_shelf(sample_rate: f64, freq_hz: f64, gain_db: f64, slope: f64) -> Self {
        if gain_db.abs() < 1e-6 || sample_rate <= 0.0 {
            return Self::IDENTITY;
        }
        let freq = Self::clamped_freq(sample_rate, freq_hz);
        let a = 10.0_f64.powf(gain_db / 40.0);
        let w0 = std::f64::consts::TAU * freq / sample_rate;
        let cos_w0 = w0.cos();
        let sin_w0 = w0.sin();
        let alpha = sin_w0 * 0.5 * ((a + 1.0 / a) * (1.0 / slope - 1.0) + 2.0).max(0.0).sqrt();
        let two_sqrt_a_alpha = 2.0 * a.sqrt() * alpha;

        Self::normalize(
            a * ((a + 1.0) - (a - 1.0) * cos_w0 + two_sqrt_a_alpha),
            2.0 * a * ((a - 1.0) - (a + 1.0) * cos_w0),
            a * ((a + 1.0) - (a - 1.0) * cos_w0 - two_sqrt_a_alpha),
            (a + 1.0) + (a - 1.0) * cos_w0 + two_sqrt_a_alpha,
            -2.0 * ((a - 1.0) + (a + 1.0) * cos_w0),
            (a + 1.0) + (a - 1.0) * cos_w0 - two_sqrt_a_alpha,
        )
    }

    /// Audio EQ Cookbook high-shelf biquad filter coefficients.
    fn high_shelf(sample_rate: f64, freq_hz: f64, gain_db: f64, slope: f64) -> Self {
        if gain_db.abs() < 1e-6 || sample_rate <= 0.0 {
            return Self::IDENTITY;
        }
        let freq = Self::clamped_freq(sample_rate, freq_hz);
        let a = 10.0_f64.powf(gain_db / 40.0);
        let w0 = std::f64::consts::TAU * freq / sample_rate;
        let cos_w0 = w0.cos();
        let sin_w0 = w0.sin();
        let alpha = sin_w0 * 0.5 * ((a + 1.0 / a) * (1.0 / slope - 1.0) + 2.0).max(0.0).sqrt();
        let two_sqrt_a_alpha = 2.0 * a.sqrt() * alpha;

        Self::normalize(
            a * ((a + 1.0) + (a - 1.0) * cos_w0 + two_sqrt_a_alpha),
            -2.0 * a * ((a - 1.0) + (a + 1.0) * cos_w0),
            a * ((a + 1.0) + (a - 1.0) * cos_w0 - two_sqrt_a_alpha),
            (a + 1.0) - (a - 1.0) * cos_w0 + two_sqrt_a_alpha,
            2.0 * ((a - 1.0) - (a + 1.0) * cos_w0),
            (a + 1.0) - (a - 1.0) * cos_w0 - two_sqrt_a_alpha,
        )
    }
}

#[inline]
fn band_coeffs(band_idx: usize, sample_rate: f64, gain_db: f64) -> BiquadCoeffs {
    let freq = BAND_FREQS_HZ[band_idx];
    match band_idx {
        0 => BiquadCoeffs::low_shelf(sample_rate, freq, gain_db, SHELF_SLOPE),
        4 => BiquadCoeffs::high_shelf(sample_rate, freq, gain_db, SHELF_SLOPE),
        _ => BiquadCoeffs::peaking(sample_rate, freq, gain_db, PEAKING_Q),
    }
}

#[derive(Clone, Copy, Default)]
struct BiquadState {
    z1: f64,
    z2: f64,
}

impl BiquadState {
    #[inline]
    fn reset(&mut self) {
        self.z1 = 0.0;
        self.z2 = 0.0;
    }

    /// Transposed Direct Form II processing with denormal flush.
    #[inline]
    fn process(&mut self, x: f64, c: &BiquadCoeffs) -> f64 {
        let y = c.b0 * x + self.z1;
        let mut z1 = c.b1 * x - c.a1 * y + self.z2;
        let mut z2 = c.b2 * x - c.a2 * y;
        if z1.abs() < DENORMAL_THRESHOLD {
            z1 = 0.0;
        }
        if z2.abs() < DENORMAL_THRESHOLD {
            z2 = 0.0;
        }
        if !y.is_finite() || !z1.is_finite() || !z2.is_finite() {
            self.reset();
            return 0.0;
        }
        self.z1 = z1;
        self.z2 = z2;
        y
    }
}

#[inline]
fn db_to_linear(db: f64) -> f64 {
    10.0_f64.powf(db / 20.0)
}

#[inline]
fn smooth_toward(current: &mut f64, target: f64, alpha: f64, eps: f64) -> bool {
    let diff = target - *current;
    if diff.abs() <= eps {
        if *current != target {
            *current = target;
            return true;
        }
        return false;
    }
    *current += diff * alpha;
    true
}

pub struct EqSource<S> {
    inner: S,
    shared: Arc<EqShared>,
    seen_version: u64,
    sample_rate: u32,
    channels: usize,
    channel: usize,
    states: Vec<[BiquadState; BAND_COUNT]>,
    coeffs: [BiquadCoeffs; BAND_COUNT],

    // Target parameters
    target_wet: f64,
    target_preamp: f64,
    target_bands: [f64; BAND_COUNT],

    // Current smoothed parameters
    wet: f64,
    current_preamp: f64,
    current_bands: [f64; BAND_COUNT],

    // Smoothing rates (sample-rate dependent) and throttled coefficient counter
    wet_step: f64,
    preamp_alpha: f64,
    band_block_alpha: f64,
    coeff_countdown: usize,
    #[cfg(test)]
    coeff_recomputes: usize,
}

impl<S: Source> EqSource<S> {
    pub fn new(inner: S, shared: Arc<EqShared>) -> Self {
        let sample_rate = inner.sample_rate().get().max(1);
        let channels = inner.channels().get().max(1) as usize;
        let (seen_version, initial) = shared
            .try_read_with_version()
            .unwrap_or_else(|| (shared.version(), shared.get()));

        let wet = if initial.bypass { 0.0 } else { 1.0 };
        let preamp = db_to_linear(initial.preamp_db as f64);
        let bands: [f64; BAND_COUNT] = std::array::from_fn(|i| initial.bands[i] as f64);
        let (wet_step, preamp_alpha, band_block_alpha) = Self::smoothing_rates(sample_rate);
        let coeffs = std::array::from_fn(|i| band_coeffs(i, sample_rate as f64, bands[i]));

        Self {
            inner,
            shared,
            seen_version,
            sample_rate,
            channels,
            channel: 0,
            states: vec![[BiquadState::default(); BAND_COUNT]; channels],
            coeffs,
            target_wet: wet,
            target_preamp: preamp,
            target_bands: bands,
            wet,
            current_preamp: preamp,
            current_bands: bands,
            wet_step,
            preamp_alpha,
            band_block_alpha,
            coeff_countdown: 0,
            #[cfg(test)]
            coeff_recomputes: 0,
        }
    }

    fn smoothing_rates(sample_rate: u32) -> (f64, f64, f64) {
        let sr = sample_rate.max(1) as f64;
        let wet_step = 1.0 / (sr * BYPASS_RAMP_SECS).max(1.0);
        let preamp_alpha = 1.0 - (-1.0 / (sr * PARAM_SMOOTH_TAU_SECS).max(1.0)).exp();
        let band_block_alpha =
            1.0 - (-(COEFF_UPDATE_INTERVAL as f64) / (sr * PARAM_SMOOTH_TAU_SECS).max(1.0)).exp();
        (wet_step, preamp_alpha, band_block_alpha)
    }

    fn reset_states(&mut self) {
        for ch_states in &mut self.states {
            for state in ch_states {
                state.reset();
            }
        }
    }

    fn recompute_band(&mut self, idx: usize) {
        self.coeffs[idx] = band_coeffs(idx, self.sample_rate as f64, self.current_bands[idx]);
        #[cfg(test)]
        {
            self.coeff_recomputes += 1;
        }
    }

    fn sync_format(&mut self) {
        let sr = self.inner.sample_rate().get().max(1);
        let ch = self.inner.channels().get().max(1) as usize;
        if sr != self.sample_rate {
            self.sample_rate = sr;
            let (wet_step, preamp_alpha, band_block_alpha) = Self::smoothing_rates(sr);
            self.wet_step = wet_step;
            self.preamp_alpha = preamp_alpha;
            self.band_block_alpha = band_block_alpha;
            for i in 0..BAND_COUNT {
                self.recompute_band(i);
            }
            self.reset_states();
        }
        if ch != self.channels {
            self.channels = ch;
            self.states.resize(ch, [BiquadState::default(); BAND_COUNT]);
            self.reset_states();
        }
    }

    fn poll_shared(&mut self) {
        let version = self.shared.version();
        if version == self.seen_version {
            return;
        }
        if let Some((v, params)) = self.shared.try_read_with_version() {
            self.seen_version = v;
            self.target_wet = if params.bypass { 0.0 } else { 1.0 };
            self.target_preamp = db_to_linear(params.preamp_db as f64);
            for i in 0..BAND_COUNT {
                self.target_bands[i] = params.bands[i] as f64;
            }
        }
    }

    fn step_frame(&mut self) {
        self.sync_format();
        self.poll_shared();

        // Advance single bypass wet/dry coefficient per frame.
        if self.wet < self.target_wet {
            self.wet = (self.wet + self.wet_step).min(self.target_wet);
        } else if self.wet > self.target_wet {
            self.wet = (self.wet - self.wet_step).max(self.target_wet);
            if self.wet == 0.0 {
                self.reset_states();
            }
        }

        if self.wet == 0.0 && self.target_wet == 0.0 {
            // While fully bypassed, snap internal targets immediately so un-bypassing
            // fades cleanly into the configured EQ curve without lagging behind.
            self.current_preamp = self.target_preamp;
            for i in 0..BAND_COUNT {
                if self.current_bands[i] != self.target_bands[i] {
                    self.current_bands[i] = self.target_bands[i];
                    self.recompute_band(i);
                }
            }
            self.coeff_countdown = 0;
            return;
        }

        smooth_toward(
            &mut self.current_preamp,
            self.target_preamp,
            self.preamp_alpha,
            1e-6,
        );

        // Throttled coefficient update: at most once every COEFF_UPDATE_INTERVAL frames,
        // and only for bands whose smoothed gain actually changed.
        if self.coeff_countdown == 0 {
            self.coeff_countdown = COEFF_UPDATE_INTERVAL;
            for i in 0..BAND_COUNT {
                let mut val = self.current_bands[i];
                let changed =
                    smooth_toward(&mut val, self.target_bands[i], self.band_block_alpha, 1e-3);
                self.current_bands[i] = val;
                if changed {
                    self.recompute_band(i);
                }
            }
        } else {
            self.coeff_countdown -= 1;
        }
    }
}

impl<S: Source> Iterator for EqSource<S> {
    type Item = f32;

    fn next(&mut self) -> Option<f32> {
        let sample = self.inner.next()?;
        if self.channel == 0 {
            self.step_frame();
        }
        let ch = self.channel;
        self.channel += 1;
        if self.channel >= self.channels {
            self.channel = 0;
        }

        if self.wet == 0.0 {
            return Some(sample);
        }

        let dry = sample as f64;
        let mut y = dry * self.current_preamp;
        for b in 0..BAND_COUNT {
            y = self.states[ch][b].process(y, &self.coeffs[b]);
        }
        let out = dry + self.wet * (y - dry);
        if out.is_finite() {
            if out.abs() > 1.0 {
                self.shared.record_overload();
            }
            Some(out as f32)
        } else {
            for state in &mut self.states[ch] {
                state.reset();
            }
            Some(0.0)
        }
    }
}

impl<S: Source> Source for EqSource<S> {
    fn sample_rate(&self) -> SampleRate {
        self.inner.sample_rate()
    }

    fn channels(&self) -> ChannelCount {
        self.inner.channels()
    }

    fn current_span_len(&self) -> Option<usize> {
        self.inner.current_span_len()
    }

    fn total_duration(&self) -> Option<Duration> {
        self.inner.total_duration()
    }

    fn try_seek(&mut self, pos: Duration) -> Result<(), SeekError> {
        self.inner.try_seek(pos)?;
        self.channel = 0;
        self.reset_states();
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use rodio::buffer::SamplesBuffer;
    use std::num::NonZero;

    fn sine_wave(freq_hz: f32, sample_rate: u32, frames: usize, amp: f32) -> Vec<f32> {
        (0..frames)
            .map(|i| {
                (std::f64::consts::TAU * freq_hz as f64 * i as f64 / sample_rate as f64).sin()
                    as f32
                    * amp
            })
            .collect()
    }

    fn rms(samples: &[f32]) -> f64 {
        let sum: f64 = samples.iter().map(|&s| (s as f64) * (s as f64)).sum();
        (sum / samples.len().max(1) as f64).sqrt()
    }

    fn gain_db(out: &[f32], input: &[f32]) -> f64 {
        20.0 * (rms(out) / rms(input)).log10()
    }

    fn measure_band_db(sample_rate: u32, params: EqParams, test_freq_hz: f32) -> f64 {
        let frames = 24_576;
        let input = sine_wave(test_freq_hz, sample_rate, frames, 0.25);
        let shared = Arc::new(EqShared::new(params));
        let source = SamplesBuffer::new(
            rodio::nz!(1),
            NonZero::new(sample_rate).unwrap(),
            input.clone(),
        );
        let out: Vec<f32> = EqSource::new(source, shared).collect();
        gain_db(&out[frames / 2..], &input[frames / 2..])
    }

    #[test]
    fn validates_parameter_bounds_and_finiteness() {
        assert!(EqParams::default().validate().is_ok());

        let invalid_cases = [
            EqParams {
                preamp_db: f32::NAN,
                ..Default::default()
            },
            EqParams {
                preamp_db: 0.5,
                ..Default::default()
            },
            EqParams {
                preamp_db: -18.5,
                ..Default::default()
            },
            EqParams {
                bands: [12.5, 0.0, 0.0, 0.0, 0.0],
                ..Default::default()
            },
            EqParams {
                bands: [0.0, -12.5, 0.0, 0.0, 0.0],
                ..Default::default()
            },
            EqParams {
                bands: [0.0, 0.0, f32::INFINITY, 0.0, 0.0],
                ..Default::default()
            },
            EqParams {
                bands: [0.0, 0.0, 0.0, f32::NEG_INFINITY, 0.0],
                ..Default::default()
            },
            EqParams {
                bands: [0.0, 0.0, 0.0, 0.0, f32::NAN],
                ..Default::default()
            },
        ];
        let shared = EqShared::default();
        for bad in invalid_cases {
            assert!(bad.validate().is_err(), "expected invalid: {bad:?}");
            assert!(shared.set(bad).is_err());
        }
        assert_eq!(shared.get(), EqParams::default());
    }

    #[test]
    fn bypass_is_bit_exact_passthrough() {
        let sr = 48_000;
        let input = sine_wave(1000.0, sr, 4096, 0.9);
        let shared = Arc::new(EqShared::new(EqParams {
            bypass: true,
            preamp_db: -6.0,
            bands: [12.0, -6.0, 12.0, 6.0, -12.0],
        }));
        let source = SamplesBuffer::new(rodio::nz!(1), rodio::nz!(48000), input.clone());
        let out: Vec<f32> = EqSource::new(source, shared.clone()).collect();
        assert_eq!(out, input);
        assert!(!shared.is_overloaded());
    }

    #[test]
    fn all_five_bands_shape_expected_ranges_at_44k1_and_48k() {
        for sr in [44_100_u32, 48_000_u32] {
            // 1) Low shelf (80 Hz): affects bass strongly, leaves 10 kHz flat
            let mut bands = [0.0; BAND_COUNT];
            bands[0] = 6.0;
            let params = EqParams {
                bypass: false,
                preamp_db: 0.0,
                bands,
            };
            let bass = measure_band_db(sr, params, 30.0);
            let at_80 = measure_band_db(sr, params, 80.0);
            let far_high = measure_band_db(sr, params, 10_000.0);
            assert!(
                (bass - 6.0).abs() < 0.35,
                "sr={sr} low shelf 30 Hz={bass:.2} dB"
            );
            assert!(
                (2.2..=4.0).contains(&at_80),
                "sr={sr} low shelf @80 Hz={at_80:.2} dB"
            );
            assert!(far_high.abs() < 0.15, "sr={sr} far high={far_high:.2} dB");

            // 2..4) Peaking bands (250 Hz, 1 kHz, 4 kHz) boost & cut
            for (idx, center_hz, far_hz) in
                [(1, 250.0, 8000.0), (2, 1000.0, 80.0), (3, 4000.0, 80.0)]
            {
                for target in [6.0_f32, -6.0_f32] {
                    let mut b = [0.0; BAND_COUNT];
                    b[idx] = target;
                    let p = EqParams {
                        bypass: false,
                        preamp_db: 0.0,
                        bands: b,
                    };
                    let center = measure_band_db(sr, p, center_hz);
                    let far = measure_band_db(sr, p, far_hz);
                    assert!(
                        (center - target as f64).abs() < 0.15,
                        "sr={sr} band {center_hz} Hz target={target} got={center:.2}"
                    );
                    assert!(
                        far.abs() < 0.2,
                        "sr={sr} band {center_hz} Hz far={far:.2}"
                    );
                }
            }

            // 5) High shelf (10 kHz): affects highs, leaves 100 Hz flat
            let mut h_bands = [0.0; BAND_COUNT];
            h_bands[4] = -6.0;
            let h_params = EqParams {
                bypass: false,
                preamp_db: 0.0,
                bands: h_bands,
            };
            let high_top = measure_band_db(sr, h_params, 16_000.0);
            let at_10k = measure_band_db(sr, h_params, 10_000.0);
            let far_low = measure_band_db(sr, h_params, 100.0);
            assert!(
                (high_top - (-5.2)).abs() < 1.0 && high_top < -4.0,
                "sr={sr} high shelf 16 kHz={high_top:.2} dB"
            );
            assert!(
                (-4.0..=-2.0).contains(&at_10k),
                "sr={sr} high shelf @10 kHz={at_10k:.2} dB"
            );
            assert!(far_low.abs() < 0.15, "sr={sr} far low={far_low:.2} dB");
        }

        // Nyquist safety at low sample rate (22050 Hz) with +12 dB high shelf
        let mut max_bands = [0.0; BAND_COUNT];
        max_bands[4] = 12.0;
        let low_sr_out: Vec<f32> = EqSource::new(
            SamplesBuffer::new(
                rodio::nz!(1),
                rodio::nz!(22050),
                sine_wave(5000.0, 22_050, 2048, 0.25),
            ),
            Arc::new(EqShared::new(EqParams {
                bypass: false,
                preamp_db: 0.0,
                bands: max_bands,
            })),
        )
        .collect();
        assert!(low_sr_out.iter().all(|s| s.is_finite()));
    }

    #[test]
    fn preamp_and_overload_detection_without_clamping() {
        let sr = 48_000;
        let frames = 16_384;
        let input_peak_linear = 10.0_f64.powf(-1.0 / 20.0) as f32; // -1 dBFS
        let input = sine_wave(1000.0, sr, frames, input_peak_linear);

        // Preamp 0 dB with +6 dB @ 1 kHz: must exceed 1.0 (+5 dBFS) without clamping and set overload!
        let shared_hot = Arc::new(EqShared::new(EqParams {
            bypass: false,
            preamp_db: 0.0,
            bands: [0.0, 0.0, 6.0, 0.0, 0.0],
        }));
        let out_hot: Vec<f32> = EqSource::new(
            SamplesBuffer::new(rodio::nz!(1), rodio::nz!(48000), input.clone()),
            shared_hot.clone(),
        )
        .collect();
        let peak_hot = out_hot[frames / 2..]
            .iter()
            .map(|s| s.abs() as f64)
            .fold(0.0_f64, f64::max);
        let dbfs_hot = 20.0 * peak_hot.log10();
        assert!((dbfs_hot - 5.0).abs() < 0.05, "got {dbfs_hot:+.3} dBFS");
        assert!(shared_hot.is_overloaded());

        // Switching to bypass clears overload flag.
        shared_hot
            .set(EqParams {
                bypass: true,
                preamp_db: 0.0,
                bands: [0.0, 0.0, 6.0, 0.0, 0.0],
            })
            .unwrap();
        assert!(!shared_hot.is_overloaded());

        // Preamp -6 dB restores headroom (-1 dBFS) and never triggers overload.
        let shared_safe = Arc::new(EqShared::new(EqParams {
            bypass: false,
            preamp_db: -6.0,
            bands: [0.0, 0.0, 6.0, 0.0, 0.0],
        }));
        let out_safe: Vec<f32> = EqSource::new(
            SamplesBuffer::new(rodio::nz!(1), rodio::nz!(48000), input),
            shared_safe.clone(),
        )
        .collect();
        let peak_safe = out_safe[frames / 2..]
            .iter()
            .map(|s| s.abs() as f64)
            .fold(0.0_f64, f64::max);
        let dbfs_safe = 20.0 * peak_safe.log10();
        assert!((dbfs_safe - (-1.0)).abs() < 0.05, "got {dbfs_safe:+.3} dBFS");
        assert!(!shared_safe.is_overloaded());
    }

    #[test]
    fn smooth_bypass_toggle_has_no_click_step() {
        let frames = 6000;
        let input = vec![0.5_f32; frames];
        let shared = Arc::new(EqShared::new(EqParams {
            bypass: true,
            preamp_db: -12.0,
            bands: [0.0; BAND_COUNT],
        }));
        let mut eq = EqSource::new(
            SamplesBuffer::new(rodio::nz!(1), rodio::nz!(48000), input),
            shared.clone(),
        );

        let mut out = Vec::with_capacity(frames);
        out.extend(eq.by_ref().take(1000));
        shared
            .set(EqParams {
                bypass: false,
                preamp_db: -12.0,
                bands: [0.0; BAND_COUNT],
            })
            .unwrap();
        out.extend(eq.by_ref().take(2500));
        shared
            .set(EqParams {
                bypass: true,
                preamp_db: -12.0,
                bands: [0.0; BAND_COUNT],
            })
            .unwrap();
        out.extend(eq);

        assert!((out[500] - 0.5).abs() < 1e-6);
        let expected_wet = 0.5 * 10.0_f32.powf(-12.0 / 20.0);
        assert!((out[2800] - expected_wet).abs() < 1e-3);
        assert!((out[frames - 1] - 0.5).abs() < 1e-6);

        let max_delta = out
            .windows(2)
            .map(|w| (w[1] - w[0]).abs())
            .fold(0.0_f32, f32::max);
        assert!(
            max_delta < 0.005,
            "bypass transition should be smooth, max delta {max_delta}"
        );
    }

    #[test]
    fn rapid_slider_and_preset_changes_throttle_coeffs_and_stay_smooth() {
        let frames = 4800;
        let input = vec![0.4_f32; frames];
        let shared = Arc::new(EqShared::new(EqParams {
            bypass: false,
            preamp_db: 0.0,
            bands: [0.0; BAND_COUNT],
        }));
        let mut eq = EqSource::new(
            SamplesBuffer::new(rodio::nz!(1), rodio::nz!(48000), input),
            shared.clone(),
        );

        let mut out = Vec::with_capacity(frames);
        for step in 0..48 {
            let gain = if step % 2 == 0 { 6.0 } else { -6.0 };
            shared
                .set(EqParams {
                    bypass: false,
                    preamp_db: -3.5,
                    bands: [gain, gain * 0.5, -gain, gain * 0.25, -gain * 0.5],
                })
                .unwrap();
            out.extend(eq.by_ref().take(100));
        }

        assert!(out.iter().all(|s| s.is_finite()));
        // Max theoretical per-sample recompute count across 5 bands * 4800 frames would be 24000.
        // Throttled by COEFF_UPDATE_INTERVAL (32), max is 5 * (4800/32 + 1) = 755.
        assert!(
            eq.coeff_recomputes <= 760,
            "expected throttled coeff recomputations, got {}",
            eq.coeff_recomputes
        );
        assert!(eq.coeff_recomputes > 0);

        let max_delta = out
            .windows(2)
            .map(|w| (w[1] - w[0]).abs())
            .fold(0.0_f32, f32::max);
        assert!(
            max_delta < 0.02,
            "rapid preset/slider change should remain smooth, max delta {max_delta}"
        );
    }

    #[test]
    fn non_blocking_read_keeps_previous_params_during_concurrent_write() {
        let initial = EqParams {
            bypass: false,
            preamp_db: -6.0,
            bands: [3.0, 0.0, 2.0, 0.0, -3.0],
        };
        let shared = Arc::new(EqShared::new(initial));
        let mut eq = EqSource::new(
            SamplesBuffer::new(
                rodio::nz!(1),
                rodio::nz!(48000),
                sine_wave(1000.0, 48_000, 1024, 0.5),
            ),
            shared.clone(),
        );

        // Process initial block.
        let _ = eq.by_ref().take(128).collect::<Vec<_>>();

        // Simulate writer mid-update (odd seqlock version).
        let prev_version = shared.version.fetch_add(1, Ordering::Release);
        assert_eq!(prev_version & 1, 0);
        assert!(shared.try_read_with_version().is_none());

        // Audio thread must NOT wait or spin; it keeps processing with previous params.
        let during_write: Vec<f32> = eq.by_ref().take(128).collect();
        assert_eq!(during_write.len(), 128);
        assert!(during_write.iter().all(|s| s.is_finite()));
        assert_eq!(eq.seen_version, prev_version);

        // Complete write -> next frame picks up updated version cleanly.
        shared.preamp_db.store((-3.0_f32).to_bits(), Ordering::Relaxed);
        shared.version.store(prev_version + 2, Ordering::Release);
        let after_write: Vec<f32> = eq.by_ref().take(64).collect();
        assert_eq!(after_write.len(), 64);
        assert_eq!(eq.seen_version, prev_version + 2);
    }

    #[test]
    fn stereo_channels_keep_independent_filter_states() {
        let sr = 48_000;
        let frames = 4096;
        let tone = sine_wave(1000.0, sr, frames, 0.5);
        let mut interleaved = Vec::with_capacity(frames * 2);
        for sample in tone {
            interleaved.push(0.0); // Left: silence
            interleaved.push(sample); // Right: 1 kHz tone
        }

        let shared = Arc::new(EqShared::new(EqParams {
            bypass: false,
            preamp_db: -3.0,
            bands: [4.0, -2.0, 6.0, 2.0, 4.0],
        }));
        let out: Vec<f32> = EqSource::new(
            SamplesBuffer::new(rodio::nz!(2), rodio::nz!(48000), interleaved),
            shared,
        )
        .collect();

        let max_left = out
            .iter()
            .step_by(2)
            .map(|s| s.abs())
            .fold(0.0_f32, f32::max);
        let max_right = out
            .iter()
            .skip(1)
            .step_by(2)
            .map(|s| s.abs())
            .fold(0.0_f32, f32::max);
        assert_eq!(max_left, 0.0);
        assert!(max_right > 0.5);
    }

    #[test]
    fn seek_resets_filter_delay_lines() {
        let mut data = vec![0.0_f32; 4096];
        data[0] = 0.8;
        let shared = Arc::new(EqShared::new(EqParams {
            bypass: false,
            preamp_db: 0.0,
            bands: [6.0, 6.0, 12.0, 6.0, 6.0],
        }));
        let mut eq = EqSource::new(
            SamplesBuffer::new(rodio::nz!(1), rodio::nz!(48000), data),
            shared,
        );

        let _ = eq.by_ref().take(4).collect::<Vec<_>>();
        assert!(eq.states[0].iter().any(|s| s.z1 != 0.0 || s.z2 != 0.0));

        eq.try_seek(Duration::from_millis(40)).unwrap();
        assert!(eq.states[0].iter().all(|s| s.z1 == 0.0 && s.z2 == 0.0));
        let after_seek: Vec<f32> = eq.take(64).collect();
        assert!(after_seek.iter().all(|&s| s == 0.0));
    }

    #[test]
    fn active_eq_starts_at_full_wet_from_first_sample() {
        let shared = Arc::new(EqShared::new(EqParams {
            bypass: false,
            preamp_db: -6.0,
            bands: [0.0; BAND_COUNT],
        }));
        let mut eq = EqSource::new(
            SamplesBuffer::new(rodio::nz!(1), rodio::nz!(48000), vec![0.8_f32; 8]),
            shared,
        );
        let first = eq.next().unwrap();
        let expected = (0.8_f64 * 10.0_f64.powf(-6.0 / 20.0)) as f32;
        assert!(
            (first - expected).abs() < 1e-6,
            "expected first sample {expected}, got {first}"
        );
    }
}
