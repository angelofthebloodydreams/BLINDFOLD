use rodio::{Decoder, DeviceSinkBuilder, MixerDeviceSink, Player, Source};
use serde::{Deserialize, Serialize};
use std::{
    fs::File,
    io::Read,
    path::{Path, PathBuf},
    time::Duration,
};

#[derive(Clone, Serialize)]
pub struct Track {
    name: String,
    format: String,
    hz: u32,
    bits: Option<u8>,
    duration: Option<f64>,
}
#[derive(Serialize)]
pub struct Snapshot {
    pub ended: bool,
    pub library_id: Option<i64>,
    pub artist: String,
    pub cover: Option<i64>,
    seekable: bool,
    track: Option<Track>,
    playing: bool,
    position: f64,
    volume: f32,
}
#[derive(Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Action {
    Play,
    Pause,
    Stop,
    Seek(f64),
    Volume(f32),
}

pub trait AudioEngine {
    fn open(&mut self, path: PathBuf) -> Result<(), String>;
    fn control(&mut self, action: Action) -> Result<(), String>;
    fn snapshot(&self) -> Snapshot;
}

pub struct RodioEngine {
    pub library_id: Option<i64>,
    pub artist: String,
    pub cover: Option<i64>,
    pub title: Option<String>,
    pub capture: std::sync::Arc<crate::analysis::Capture>,
    player: Option<Player>,
    output: Option<MixerDeviceSink>,
    path: Option<PathBuf>,
    track: Option<Track>,
    volume: f32,
}
impl Default for RodioEngine {
    fn default() -> Self {
        Self {
            library_id: None,
            artist: String::new(),
            cover: None,
            title: None,
            capture: Default::default(),
            player: None,
            output: None,
            path: None,
            track: None,
            volume: 0.65,
        }
    }
}

// STREAMINFO packs bits-per-sample minus one across bytes 12 and 13.
fn flac_depth(path: &Path) -> Option<u8> {
    let mut header = [0u8; 26];
    File::open(path).ok()?.read_exact(&mut header).ok()?;
    if &header[..4] != b"fLaC" || header[4] & 127 != 0 {
        return None;
    }
    Some((((header[20] & 1) << 4) | (header[21] >> 4)) + 1)
}

impl RodioEngine {
    pub fn switch_output(&mut self, id: &str) -> Result<(), String> {
        let mut next = Self {
            output: Some(crate::output::open(id)?),
            volume: self.volume,
            ..Default::default()
        };
        if let Some(path) = self.path.clone() {
            let snapshot = self.snapshot();
            next.load(path, false)?;
            if snapshot.seekable && snapshot.position > 0. {
                next.control(Action::Seek(snapshot.position))?;
            }
            next.library_id = self.library_id;
            next.title = self.title.clone();
            next.artist = self.artist.clone();
            next.cover = self.cover;
            if snapshot.playing {
                next.control(Action::Play)?;
            } else if !snapshot.seekable {
                next.control(Action::Stop)?;
            }
        }
        *self = next;
        Ok(())
    }
    pub fn load(&mut self, path: PathBuf, autoplay: bool) -> Result<(), String> {
        let file = File::open(&path).map_err(|e| format!("Ошибка открытия файла: {e}"))?;
        let source = Decoder::try_from(file).map_err(|e| format!("Ошибка декодирования: {e}"))?;
        let track = Track {
            name: path
                .file_stem()
                .unwrap_or_default()
                .to_string_lossy()
                .into_owned(),
            format: path
                .extension()
                .unwrap_or_default()
                .to_string_lossy()
                .to_uppercase(),
            hz: source.sample_rate().get(),
            duration: source.total_duration().map(|d| d.as_secs_f64()),
            bits: flac_depth(&path),
        };
        if self.output.is_none() {
            self.output = Some(
                DeviceSinkBuilder::open_default_sink()
                    .map_err(|e| format!("Устройство вывода недоступно: {e}"))?,
            );
        }
        let output = self.output.as_ref().ok_or("Устройство вывода недоступно")?;
        let player = Player::connect_new(output.mixer());
        player.pause();
        player.set_volume(self.volume);
        self.capture = Default::default();
        player.append(crate::analysis::Tap::new(source, self.capture.clone()));
        self.player = Some(player);
        self.path = Some(path);
        self.track = Some(track);
        self.library_id = None;
        self.artist.clear();
        self.cover = None;
        self.title = None;
        if autoplay {
            if let Some(p) = &self.player {
                p.play();
            }
        }
        Ok(())
    }
}
impl AudioEngine for RodioEngine {
    fn open(&mut self, path: PathBuf) -> Result<(), String> {
        self.load(path, true)
    }
    fn control(&mut self, action: Action) -> Result<(), String> {
        match action {
            Action::Volume(v) if v.is_finite() && (0.0..=1.0).contains(&v) => {
                self.volume = v;
                if let Some(p) = &self.player {
                    p.set_volume(v);
                }
            }
            Action::Stop => self.player = None,
            Action::Play => {
                if let Some(p) = self.player.as_ref().filter(|p| !p.empty()) {
                    p.play();
                } else {
                    let tags = (
                        self.library_id,
                        self.artist.clone(),
                        self.cover,
                        self.title.clone(),
                    );
                    self.open(self.path.clone().ok_or("Откройте файл")?)?;
                    (self.library_id, self.artist, self.cover, self.title) = tags;
                }
            }
            Action::Pause => {
                if let Some(p) = &self.player {
                    p.pause();
                }
            }
            Action::Seek(s) if s.is_finite() && s >= 0.0 => {
                let limit = self
                    .track
                    .as_ref()
                    .and_then(|t| t.duration)
                    .ok_or("Длительность неизвестна")?;
                self.player
                    .as_ref()
                    .filter(|p| !p.empty())
                    .ok_or("Сначала включите трек")?
                    .try_seek(Duration::from_secs_f64(s.min(limit)))
                    .map_err(|e| e.to_string())?;
            }
            _ => return Err("Недопустимое значение".into()),
        }
        Ok(())
    }

    fn snapshot(&self) -> Snapshot {
        let p = self.player.as_ref();
        Snapshot {
            ended: p.is_some_and(|p| p.empty()),
            library_id: self.library_id,
            artist: self.artist.clone(),
            cover: self.cover,
            track: self.track.clone().map(|mut t| {
                if let Some(name) = &self.title {
                    t.name = name.clone();
                }
                t
            }),
            seekable: p.is_some_and(|p| !p.empty())
                && self.track.as_ref().and_then(|t| t.duration).is_some(),
            volume: self.volume,
            playing: p.is_some_and(|p| !p.empty() && !p.is_paused()),
            position: p.map_or(0.0, |p| {
                if p.empty() {
                    self.track.as_ref().and_then(|t| t.duration).unwrap_or(0.0)
                } else {
                    p.get_pos().as_secs_f64()
                }
            }),
        }
    }
}

#[cfg(test)]
#[path = "audio_tests.rs"]
mod tests;
