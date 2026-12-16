use rodio::{Decoder, MixerDeviceSink, Player, Source};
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
pub struct OutputFormat {
    hz: u32,
    channels: u16,
    samples: String,
}
#[derive(Serialize)]
pub struct Snapshot {
    output_lost: bool,
    output_format: Option<OutputFormat>,
    pub ended: bool,
    pub library_id: Option<i64>,
    pub artist: String,
    pub cover: Option<i64>,
    seekable: bool,
    track: Option<Track>,
    pub(crate) playing: bool,
    pub(crate) position: f64,
    volume: f32,
    eq: crate::eq::EqParams,
    eq_overload: bool,
}
impl Snapshot {
    pub fn duration(&self) -> Option<f64> {self.track.as_ref().and_then(|t|t.duration)}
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
    eq: std::sync::Arc<crate::eq::EqShared>,
    output_id: String,
    lost: std::sync::Arc<std::sync::atomic::AtomicBool>,
    resume_at: Option<f64>,
    player: Option<Player>,
    output: Option<MixerDeviceSink>,
    exclusive: Option<crate::exclusive::Exclusive>,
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
            eq: Default::default(),
            output_id: if std::env::var_os("BLINDFOLD_EXCLUSIVE_96").as_deref()
                == Some(std::ffi::OsStr::new("1"))
            {
                "wasapi-exclusive".into()
            } else {
                String::new()
            },
            lost: Default::default(),
            resume_at: None,
            player: None,
            output: None,
            exclusive: None,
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
    fn open_output(&mut self) -> Result<(), String> {
        self.lost = Default::default();
        if self.output_id == "wasapi-exclusive" {
            self.exclusive = Some(crate::exclusive::Exclusive::open().map_err(|error|
                format!("Не удалось открыть WASAPI Exclusive. Освободите устройство или выберите другой выход: {error}"))?);
            Ok(())
        } else {
            self.output = Some(crate::output::open(&self.output_id, self.lost.clone())?);
            Ok(())
        }
    }
    fn suspend_output(&mut self) {
        if let Some(p) = self.player.take() {
            p.pause();
            self.resume_at = Some(p.get_pos().as_secs_f64());
        }
        self.output = None;
        self.exclusive = None;
    }
    pub fn check_output(&mut self) {
        if self.lost.swap(false, std::sync::atomic::Ordering::AcqRel)
            || self.exclusive.as_ref().is_some_and(|e| e.disconnected())
        {
            self.suspend_output();
        }
    }
    pub fn switch_output(&mut self, id: &str) -> Result<(), String> {
        let snapshot = self.snapshot();
        let must_release =
            self.exclusive.is_some() || (id == "wasapi-exclusive" && self.output.is_some());
        if must_release {
            self.suspend_output();
        }
        match self.prepare_output(id, &snapshot) {
            Ok(next) => {
                *self = next;
                Ok(())
            }
            Err(error) => {
                if must_release {
                    let restored =
                        self.prepare_output(&self.output_id, &snapshot)
                            .map_err(|restore| {
                                format!("{error}. Ошибка восстановления вывода: {restore}")
                            })?;
                    *self = restored;
                }
                Err(error)
            }
        }
    }

    fn prepare_output(&self, id: &str, snapshot: &Snapshot) -> Result<Self, String> {
        let mut next = Self {
            output_id: id.to_owned(),
            volume: self.volume,
            eq: self.eq.clone(),
            ..Default::default()
        };
        next.open_output()?;
        if let Some(path) = self.path.clone() {
            next.load(path, false)?;
            if (snapshot.seekable || snapshot.output_lost) && snapshot.position > 0. {
                next.control(Action::Seek(snapshot.position))?;
            }
            next.library_id = self.library_id;
            next.title = self.title.clone();
            next.artist = self.artist.clone();
            next.cover = self.cover;
            if snapshot.playing {
                next.control(Action::Play)?;
            } else if !snapshot.seekable && !snapshot.output_lost {
                next.control(Action::Stop)?;
            }
        }
        Ok(next)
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
        self.check_output();
        if self.output.is_none() && self.exclusive.is_none() {
            self.open_output()?;
        }
        self.resume_at = None;
        let mixer = self
            .exclusive
            .as_ref()
            .map(|e| &e.mixer)
            .or_else(|| self.output.as_ref().map(|s| s.mixer()))
            .ok_or("Устройство вывода недоступно")?;
        let player = Player::connect_new(mixer);
        player.pause();
        player.set_volume(self.volume);
        self.capture = Default::default();
        self.eq.reset_overload();
        let eq_source = crate::eq::EqSource::new(source, self.eq.clone());
        player.append(crate::analysis::Tap::new(eq_source, self.capture.clone()));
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
impl RodioEngine {
    pub fn starts_new_listen(&self) -> bool {
        self.resume_at.is_none() && self.player.as_ref().is_none_or(|p|p.empty())
    }
    pub fn eq_params(&self) -> crate::eq::EqParams {
        self.eq.get()
    }
    pub fn set_eq(&self, params: crate::eq::EqParams) -> Result<crate::eq::EqParams, String> {
        self.eq.set(params)
    }
}
impl AudioEngine for RodioEngine {
    fn open(&mut self, path: PathBuf) -> Result<(), String> {
        self.load(path, true)
    }
    fn control(&mut self, action: Action) -> Result<(), String> {
        self.check_output();
        match action {
            Action::Volume(v) if v.is_finite() && (0.0..=1.0).contains(&v) => {
                self.volume = v;
                if let Some(p) = &self.player {
                    p.set_volume(v);
                }
            }
            Action::Stop => {
                self.player = None;
                self.resume_at = None;
                self.eq.reset_overload();
            }
            Action::Play => {
                if self.resume_at.is_some() {
                    self.switch_output(&self.output_id.clone())?;
                }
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
            output_lost: self.resume_at.is_some(),
            output_format: self
                .output
                .as_ref()
                .map(|sink| {
                    let config = sink.config();
                    OutputFormat {
                        hz: config.sample_rate().get(),
                        channels: config.channel_count().get(),
                        samples: config.sample_format().to_string(),
                    }
                })
                .or_else(|| {
                    self.exclusive.as_ref().map(|_| OutputFormat {
                        hz: 96000,
                        channels: 2,
                        samples: "WASAPI Exclusive · PCM24".into(),
                    })
                }),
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
            eq: self.eq.get(),
            eq_overload: self.eq.is_overloaded(),
            playing: p.is_some_and(|p| !p.empty() && !p.is_paused()),
            position: p.map_or(self.resume_at.unwrap_or(0.0), |p| {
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
