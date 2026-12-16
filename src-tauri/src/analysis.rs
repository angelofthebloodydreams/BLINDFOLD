use rodio::{source::SeekError, ChannelCount, SampleRate, Source};
use rustfft::{num_complex::Complex32, Fft, FftPlanner};
use serde::Serialize;
use std::{
    sync::{
        atomic::{AtomicU32, AtomicU64, Ordering},
        Arc, Mutex,
    },
    time::Duration,
};

const N: usize = 2048;
const RING_CAP: usize = 32768;
pub const DEFAULT_HOP: usize = 1024;
const BANDS: usize = 64;

#[derive(Debug, PartialEq)]
pub struct CaptureBatch {
    pub samples: Vec<f32>,
    pub window_count: usize,
    pub hop: usize,
    pub hz: u32,
}

#[derive(Debug, PartialEq)]
pub enum CaptureBatchState {
    NoData,
    Stale,
    Fresh(CaptureBatch),
}

#[derive(Default)]
struct OverlapCursor {
    generation: u64,
    next_window_end: u64,
    last_write_pos: u64,
}

pub struct Capture {
    ring: Box<[AtomicU32]>,
    write_pos: AtomicU64,
    generation: AtomicU64,
    hz: AtomicU32,
    overlap_cursor: Mutex<OverlapCursor>,
}

impl Default for Capture {
    fn default() -> Self {
        Self::with_ring_cap(RING_CAP)
    }
}

impl Capture {
    pub fn with_ring_cap(ring_cap: usize) -> Self {
        assert!(ring_cap.is_power_of_two() && ring_cap >= N * 2);
        let ring = (0..ring_cap)
            .map(|_| AtomicU32::new(0))
            .collect::<Vec<_>>()
            .into_boxed_slice();
        Self {
            ring,
            write_pos: AtomicU64::new(0),
            generation: AtomicU64::new(0),
            hz: AtomicU32::new(0),
            overlap_cursor: Mutex::new(OverlapCursor::default()),
        }
    }

    #[inline]
    fn push(&self, sample: f32, hz: u32) {
        let mask = self.ring.len() - 1;
        let pos = self.write_pos.load(Ordering::Relaxed);
        self.ring[(pos as usize) & mask].store(sample.to_bits(), Ordering::Relaxed);
        self.hz.store(hz, Ordering::Relaxed);
        self.write_pos.store(pos + 1, Ordering::Release);
    }

    fn reset(&self) {
        self.generation.fetch_add(1, Ordering::Release);
        self.write_pos.store(0, Ordering::Release);
        self.generation.fetch_add(1, Ordering::Release);
    }

    /// Collect all unread overlapping `N`-sample windows advancing by `hop` without repeating windows.
    pub fn poll_overlapping_with_hop(&self, hop: usize) -> CaptureBatchState {
        let hop = hop.clamp(1, N);
        let Ok(mut cursor) = self.overlap_cursor.lock() else {
            return CaptureBatchState::NoData;
        };
        let cap = self.ring.len();
        let mask = cap - 1;
        let max_span = (cap / 2 - N) as u64;
        for _ in 0..3 {
            let g1 = self.generation.load(Ordering::Acquire);
            if g1 & 1 != 0 {
                return CaptureBatchState::NoData;
            }
            let end1 = self.write_pos.load(Ordering::Acquire);
            if end1 < N as u64 {
                return CaptureBatchState::NoData;
            }
            let hz = self.hz.load(Ordering::Relaxed);
            if cursor.generation == g1 && cursor.last_write_pos == end1 {
                return CaptureBatchState::Stale;
            }
            let first_w_end = if cursor.generation != g1 || cursor.next_window_end == 0 {
                if end1 <= N as u64 + max_span {
                    N as u64
                } else {
                    end1
                }
            } else if end1 < cursor.next_window_end {
                return CaptureBatchState::Stale;
            } else if end1 - cursor.next_window_end > max_span {
                // Hidden/idle gap exceeded ring headroom: snap to latest window without backlog burst.
                end1
            } else {
                cursor.next_window_end
            };

            let window_count = ((end1 - first_w_end) / hop as u64) as usize + 1;
            let last_w_end = first_w_end + ((window_count - 1) * hop) as u64;
            let slice_start = first_w_end - N as u64;
            let slice_len = (last_w_end - slice_start) as usize;
            let mut samples = Vec::with_capacity(slice_len);
            for i in 0..slice_len {
                let bits =
                    self.ring[((slice_start + i as u64) as usize) & mask].load(Ordering::Relaxed);
                samples.push(f32::from_bits(bits));
            }
            let end2 = self.write_pos.load(Ordering::Acquire);
            let g2 = self.generation.load(Ordering::Acquire);
            if g2 == g1 && end2 >= end1 && end2 - end1 <= (cap - slice_len) as u64 {
                cursor.generation = g1;
                cursor.last_write_pos = end1;
                cursor.next_window_end = last_w_end + hop as u64;
                return CaptureBatchState::Fresh(CaptureBatch {
                    samples,
                    window_count,
                    hop,
                    hz,
                });
            }
        }
        CaptureBatchState::NoData
    }

    pub fn poll_overlapping(&self) -> CaptureBatchState {
        self.poll_overlapping_with_hop(DEFAULT_HOP)
    }

    pub fn request_overlapping(&self) -> Option<CaptureBatch> {
        match self.poll_overlapping() {
            CaptureBatchState::Fresh(batch) => Some(batch),
            CaptureBatchState::NoData | CaptureBatchState::Stale => None,
        }
    }
}

pub struct Tap<S> {
    inner: S,
    capture: Arc<Capture>,
    channel: u16,
    channels: u16,
    sum: f32,
}

impl<S: Source> Tap<S> {
    pub fn new(inner: S, capture: Arc<Capture>) -> Self {
        let channels = inner.channels().get().max(1);
        Self {
            inner,
            capture,
            channel: 0,
            channels,
            sum: 0.,
        }
    }
}

impl<S: Source> Iterator for Tap<S> {
    type Item = f32;
    fn next(&mut self) -> Option<f32> {
        let sample = self.inner.next()?;
        self.sum += sample;
        self.channel += 1;
        if self.channel == self.channels {
            let mono = self.sum / self.channels as f32;
            self.channel = 0;
            self.sum = 0.;
            self.capture.push(mono, self.inner.sample_rate().get());
        }
        Some(sample)
    }
}

impl<S: Source> Source for Tap<S> {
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
        self.sum = 0.;
        self.channel = 0;
        self.capture.reset();
        Ok(())
    }
}
#[derive(Serialize)]
pub struct VisualFrame {
    spectrum: Vec<f32>,
    wave: Vec<[f32; 2]>,
}
pub struct Analyzer(Arc<dyn Fft<f32>>);
impl Default for Analyzer {
    fn default() -> Self {
        Self(FftPlanner::new().plan_fft_forward(N))
    }
}
impl Analyzer {
    fn accumulate_spectrum(&self, samples: &[f32], hz: u32, spectrum: &mut [f32]) {
        let mut bins: Vec<_> = samples
            .iter()
            .enumerate()
            .map(|(i, s)| {
                let window = 0.5 - 0.5 * (std::f32::consts::TAU * i as f32 / N as f32).cos();
                Complex32::new(s * window, 0.)
            })
            .collect();
        self.0.process(&mut bins);
        let high = (hz as f32 / 2.).min(20000.).max(21.);
        for (k, bin) in bins.iter().enumerate().take(N / 2 + 1).skip(1) {
            let frequency = k as f32 * hz as f32 / N as f32;
            if !(20.0..=high).contains(&frequency) {
                continue;
            }
            let band = ((frequency / 20.).ln() / (high / 20.).ln() * BANDS as f32) as usize;
            let level = (1. + (bin.norm() * 4. / N as f32).max(1e-9).log10() / 3.).clamp(0., 1.);
            let index = band.min(BANDS - 1);
            spectrum[index] = spectrum[index].max(level);
        }
    }

    fn compute_wave(samples: &[f32]) -> Vec<[f32; 2]> {
        samples
            .chunks_exact(16)
            .map(|s| {
                [
                    s.iter().copied().fold(f32::INFINITY, f32::min),
                    s.iter().copied().fold(f32::NEG_INFINITY, f32::max),
                ]
            })
            .collect()
    }

    #[cfg(test)]
    pub fn frame(&self, samples: [f32; N], hz: u32) -> VisualFrame {
        let mut spectrum = vec![0f32; BANDS];
        self.accumulate_spectrum(&samples, hz, &mut spectrum);
        let wave = Self::compute_wave(&samples);
        VisualFrame { spectrum, wave }
    }

    pub fn frame_batch(&self, batch: &CaptureBatch) -> VisualFrame {
        let mut spectrum = vec![0f32; BANDS];
        for w in 0..batch.window_count {
            let start = w * batch.hop;
            self.accumulate_spectrum(&batch.samples[start..start + N], batch.hz, &mut spectrum);
        }
        let last_start = (batch.window_count - 1) * batch.hop;
        let wave = Self::compute_wave(&batch.samples[last_start..last_start + N]);
        VisualFrame { spectrum, wave }
    }
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn continuous_capture_does_not_block_or_change_playback() {
        use rodio::buffer::SamplesBuffer;
        let data: Vec<_> = (0..N * 3).map(|i| (i as f32 * 0.15).sin()).collect();
        let source = SamplesBuffer::new(rodio::nz!(1), rodio::nz!(48000), data.clone());
        let capture = Arc::new(Capture::default());
        let mut tap = Tap::new(source, capture.clone());
        let locked = capture.overlap_cursor.lock().unwrap();
        assert_eq!(tap.by_ref().take(N).collect::<Vec<_>>(), data[..N]);
        assert_eq!(tap.by_ref().take(N).collect::<Vec<_>>(), data[N..2 * N]);
        drop(locked);
        let CaptureBatchState::Fresh(batch) = capture.poll_overlapping() else {
            panic!("expected fresh batch after 2*N samples");
        };
        assert_eq!(batch.hz, 48000);
        assert_eq!(batch.window_count, 3);
        let last_start = (batch.window_count - 1) * batch.hop;
        assert_eq!(&batch.samples[last_start..last_start + N], &data[N..2 * N]);
        assert_eq!(tap.collect::<Vec<_>>(), data[2 * N..]);
    }
    #[test]
    fn hidden_visualizer_runs_zero_fft_and_preserves_audio() {
        use rodio::buffer::SamplesBuffer;
        let data: Vec<_> = (0..N * 4).map(|i| (i as f32 * 0.09).sin()).collect();
        let source = SamplesBuffer::new(rodio::nz!(1), rodio::nz!(48000), data.clone());
        let capture = Arc::new(Capture::default());
        let tap = Tap::new(source, capture.clone());
        let out: Vec<f32> = tap.collect();
        assert_eq!(out, data);
        let cursor = capture.overlap_cursor.lock().unwrap();
        assert_eq!(cursor.last_write_pos, 0);
    }
    #[test]
    fn tone_and_silence() {
        use rodio::buffer::SamplesBuffer;
        let analyzer = Analyzer::default();
        let tone =
            std::array::from_fn(|i| (std::f32::consts::TAU * 1000. * i as f32 / 48000.).sin());
        let frame = analyzer.frame(tone, 48000);
        let peak = frame
            .spectrum
            .iter()
            .enumerate()
            .max_by(|a, b| a.1.total_cmp(b.1))
            .unwrap()
            .0;
        assert!((35..=37).contains(&peak));
        assert!(frame.wave.iter().any(|v| v[0] < -0.9));
        assert!(analyzer
            .frame([0.; N], 48000)
            .spectrum
            .iter()
            .all(|x| *x == 0.));

        let capture = Arc::new(Capture::default());
        let silence_src = SamplesBuffer::new(rodio::nz!(1), rodio::nz!(48000), vec![0.0f32; N * 2]);
        let mut tap = Tap::new(silence_src, capture.clone());
        assert_eq!(tap.by_ref().take(N).count(), N);
        let CaptureBatchState::Fresh(batch) = capture.poll_overlapping() else {
            panic!("expected fresh silence batch");
        };
        let sf = analyzer.frame_batch(&batch);
        assert!(sf.spectrum.iter().all(|x| *x == 0.0));
        assert!(sf.wave.iter().all(|w| w[0] == 0.0 && w[1] == 0.0));
    }
    #[test]
    fn overlapping_windows_never_repeat_and_do_not_stick() {
        use rodio::buffer::SamplesBuffer;
        let analyzer = Analyzer::default();
        // 20 ms 1000 Hz burst at [3000..3960), surrounded by silence
        let total = N * 6;
        let data: Vec<f32> = (0..total)
            .map(|i| {
                if (3000..3960).contains(&i) {
                    (std::f32::consts::TAU * 1000. * i as f32 / 48000.).sin()
                } else {
                    0.0
                }
            })
            .collect();
        let source = SamplesBuffer::new(rodio::nz!(1), rodio::nz!(48000), data);
        let capture = Arc::new(Capture::default());
        let mut tap = Tap::new(source, capture.clone());

        assert_eq!(tap.by_ref().take(N + 2048).count(), N + 2048);
        let CaptureBatchState::Fresh(b1) = capture.poll_overlapping() else {
            panic!("expected first batch");
        };
        assert_eq!(b1.window_count, 3); // ends at 2048, 3072, 4096
        let f1 = analyzer.frame_batch(&b1);
        assert!(f1.spectrum[36] > 0.0);

        // Immediately re-polling without new samples must return Stale (no repeat)
        assert_eq!(capture.poll_overlapping(), CaptureBatchState::Stale);

        // Advance to 6144: evaluates [3072..5120) and [4096..6144) (still sees burst tail)
        assert_eq!(tap.by_ref().take(2048).count(), 2048);
        let CaptureBatchState::Fresh(b2) = capture.poll_overlapping() else {
            panic!("expected second batch");
        };
        let f2 = analyzer.frame_batch(&b2);
        assert!(f2.spectrum[36] > 0.0);

        // Advance to 8192: evaluates [5120..7168) and [6144..8192) -> strictly past burst end (no sticky peak!)
        assert_eq!(tap.by_ref().take(2048).count(), 2048);
        let CaptureBatchState::Fresh(b3) = capture.poll_overlapping() else {
            panic!("expected third silent batch");
        };
        let f3 = analyzer.frame_batch(&b3);
        assert!(f3.spectrum.iter().all(|v| *v == 0.0));
    }
    #[test]
    fn overlapping_pause_seek_hidden_and_silence() {
        use rodio::buffer::SamplesBuffer;
        let analyzer = Analyzer::default();
        let data: Vec<f32> = (0..100_000).map(|i| (i as f32 * 0.05).sin()).collect();
        let source = SamplesBuffer::new(rodio::nz!(1), rodio::nz!(48000), data);
        let capture = Arc::new(Capture::default());
        let mut tap = Tap::new(source, capture.clone());

        assert_eq!(capture.poll_overlapping(), CaptureBatchState::NoData);
        assert_eq!(tap.by_ref().take(N - 1).count(), N - 1);
        assert_eq!(capture.poll_overlapping(), CaptureBatchState::NoData);

        assert!(tap.next().is_some());
        let CaptureBatchState::Fresh(b1) = capture.poll_overlapping() else {
            panic!("expected fresh batch at N");
        };
        assert_eq!(b1.window_count, 1);
        // Paused: consecutive polls yield Stale and 0 FFTs
        assert_eq!(capture.poll_overlapping(), CaptureBatchState::Stale);
        assert!(capture.request_overlapping().is_none());

        // Hidden visualizer: advance 50_000 samples without polling, then wake up -> 1 latest window (no backlog burst)
        assert_eq!(tap.by_ref().take(50_000).count(), 50_000);
        let CaptureBatchState::Fresh(wake) = capture.poll_overlapping() else {
            panic!("expected wake batch");
        };
        assert_eq!(wake.window_count, 1);
        let wake_batch_frame = analyzer.frame_batch(&wake);
        let latest_arr: [f32; N] = wake.samples[..N].try_into().unwrap();
        let single_frame = analyzer.frame(latest_arr, wake.hz);
        assert_eq!(wake_batch_frame.wave, single_frame.wave);

        // Seek resets back to NoData
        tap.try_seek(Duration::ZERO).unwrap();
        assert_eq!(capture.poll_overlapping(), CaptureBatchState::NoData);
    }
    #[test]
    fn overlapping_zero_misses_on_48k_15fps_and_96k_8fps() {
        use rodio::buffer::SamplesBuffer;
        let analyzer = Analyzer::default();
        for (hz, fps, max_offset, total_ms) in [(48000u32, 15u32, 66u32, 420usize), (96000u32, 8u32, 124u32, 550usize)] {
            for offset_ms in (0..=max_offset).step_by(5) {
                let burst_start_ms = 150.0 + offset_ms as f64;
                let burst_end_ms = burst_start_ms + 20.0;
                let total_samples = total_ms * (hz as usize / 1000);
                let s0 = ((burst_start_ms / 1000.0) * hz as f64).round() as usize;
                let s1 = ((burst_end_ms / 1000.0) * hz as f64).round() as usize;
                let pcm: Vec<f32> = (0..total_samples)
                    .map(|i| {
                        if (s0..s1).contains(&i) {
                            (std::f32::consts::TAU * 1000.0 * i as f32 / hz as f32).sin()
                        } else {
                            0.0
                        }
                    })
                    .collect();
                let sr = std::num::NonZero::new(hz).unwrap();
                let source = SamplesBuffer::new(rodio::nz!(1), sr, pcm);
                let capture = Arc::new(Capture::default());
                let mut tap = Tap::new(source, capture.clone());
                let poll_ms = 1000.0 / fps as f64;
                let mut next_poll_sample = 0usize;
                let mut tick = 0usize;
                let mut sample_idx = 0usize;
                let mut peak_band36 = 0.0f32;
                loop {
                    while sample_idx >= next_poll_sample {
                        if let CaptureBatchState::Fresh(batch) = capture.poll_overlapping() {
                            let frame = analyzer.frame_batch(&batch);
                            peak_band36 = peak_band36.max(frame.spectrum[36]);
                        }
                        tick += 1;
                        next_poll_sample =
                            ((tick as f64 * poll_ms / 1000.0) * hz as f64).round() as usize;
                    }
                    if tap.next().is_none() {
                        break;
                    }
                    sample_idx += 1;
                }
                assert!(
                    peak_band36 > 0.85,
                    "missed or severely attenuated 20-ms impulse at {hz}Hz / {fps}FPS offset={offset_ms}ms: peak={peak_band36}"
                );
            }
        }
    }
}
