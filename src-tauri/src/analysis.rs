use rodio::{source::SeekError, ChannelCount, SampleRate, Source};
use rustfft::{num_complex::Complex32, Fft, FftPlanner};
use serde::Serialize;
use std::{
    sync::{
        atomic::{AtomicBool, Ordering},
        Arc, Mutex,
    },
    time::Duration,
};

const N: usize = 2048;
const BANDS: usize = 64;
#[derive(Default)]
pub struct Capture {
    requested: AtomicBool,
    latest: Mutex<Option<([f32; N], u32)>>,
}
impl Capture {
    pub fn request(&self) -> Option<([f32; N], u32)> {
        self.requested.store(true, Ordering::Relaxed);
        self.latest.lock().ok()?.take()
    }
}
pub struct Tap<S> {
    inner: S,
    capture: Arc<Capture>,
    buffer: Box<[f32; N]>,
    used: usize,
    channel: u16,
    channels: u16,
    active: bool,
    sum: f32,
}
impl<S: Source> Tap<S> {
    pub fn new(inner: S, capture: Arc<Capture>) -> Self {
        let channels = inner.channels().get();
        Self {
            inner,
            capture,
            buffer: Box::new([0.; N]),
            used: 0,
            channel: 0,
            channels,
            active: false,
            sum: 0.,
        }
    }
}
impl<S: Source> Iterator for Tap<S> {
    type Item = f32;
    fn next(&mut self) -> Option<f32> {
        let sample = self.inner.next()?;
        if self.channel == 0 && !self.active && self.capture.requested.load(Ordering::Relaxed) {
            self.active = self.capture.requested.swap(false, Ordering::Relaxed);
        }
        if self.active {
            self.sum += sample;
        }
        self.channel += 1;
        if self.channel == self.channels {
            self.channel = 0;
            if self.active {
                self.buffer[self.used] = self.sum / self.channels as f32;
                self.sum = 0.;
                self.used += 1;
                if self.used == N {
                    if let Ok(mut slot) = self.capture.latest.try_lock() {
                        *slot = Some((*self.buffer, self.inner.sample_rate().get()));
                    }
                    self.used = 0;
                    self.active = false;
                }
            }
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
        self.used = 0;
        self.sum = 0.;
        self.channel = 0;
        self.active = false;
        if let Ok(mut slot) = self.capture.latest.try_lock() {
            *slot = None;
        }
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
    pub fn frame(&self, samples: [f32; N], hz: u32) -> VisualFrame {
        let mut bins: Vec<_> = samples
            .iter()
            .enumerate()
            .map(|(i, s)| {
                let window = 0.5 - 0.5 * (std::f32::consts::TAU * i as f32 / N as f32).cos();
                Complex32::new(s * window, 0.)
            })
            .collect();
        self.0.process(&mut bins);
        let mut spectrum = vec![0f32; BANDS];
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
        let wave = samples
            .chunks_exact(16)
            .map(|s| {
                [
                    s.iter().copied().fold(f32::INFINITY, f32::min),
                    s.iter().copied().fold(f32::NEG_INFINITY, f32::max),
                ]
            })
            .collect();
        VisualFrame { spectrum, wave }
    }
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn busy_consumer_does_not_change_playback() {
        use rodio::buffer::SamplesBuffer;
        let data: Vec<_> = (0..N * 3).map(|i| (i as f32 * 0.15).sin()).collect();
        let source = SamplesBuffer::new(rodio::nz!(1), rodio::nz!(48000), data.clone());
        let capture = Arc::new(Capture::default());
        let mut tap = Tap::new(source, capture.clone());
        capture.request();
        let locked = capture.latest.lock().unwrap();
        assert_eq!(tap.by_ref().take(N).collect::<Vec<_>>(), data[..N]);
        drop(locked);
        assert!(capture.request().is_none());
        assert_eq!(tap.by_ref().take(N).collect::<Vec<_>>(), data[N..2 * N]);
        let (block, hz) = capture.request().unwrap();
        assert_eq!(hz, 48000);
        assert_eq!(block.as_slice(), &data[N..2 * N]);
        assert_eq!(tap.collect::<Vec<_>>(), data[2 * N..]);
    }
    #[test]
    fn tone_and_silence() {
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
    }
}
