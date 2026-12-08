use lofty::{
    config::{ParseOptions, ParsingMode},
    file::{AudioFile, FileType, TaggedFileExt},
    picture::PictureType,
    prelude::{Accessor, ItemKey},
    probe::Probe,
};
use std::path::Path;

pub struct Metadata {
    pub format: Option<&'static str>,
    pub title: String,
    pub artist: String,
    pub album: String,
    pub album_artist: String,
    pub genre: String,
    pub year: Option<u32>,
    pub disc: Option<u32>,
    pub number: Option<u32>,
    pub duration: f64,
    pub cover: Option<Vec<u8>>,
}

pub fn read(path: &Path) -> Result<Metadata, Box<dyn std::error::Error>> {
    let file = Probe::open(path)?
        .guess_file_type()?
        .options(ParseOptions::new().parsing_mode(ParsingMode::Relaxed))
        .read()?;
    let tag = file.primary_tag().or_else(|| file.first_tag());
    let title = tag
        .and_then(Accessor::title)
        .filter(|title| !title.trim().is_empty())
        .map(|title| title.into_owned())
        .unwrap_or_else(|| {
            path.file_stem()
                .unwrap_or_default()
                .to_string_lossy()
                .into_owned()
        });
    let artist = tag
        .and_then(Accessor::artist)
        .unwrap_or_default()
        .into_owned();
    let album = tag
        .and_then(Accessor::album)
        .unwrap_or_default()
        .into_owned();
    let cover = tag
        .and_then(|t| {
            t.pictures()
                .iter()
                .find(|p| p.pic_type() == PictureType::CoverFront)
                .or_else(|| t.pictures().first())
        })
        .map(|p| p.data().to_vec());
    let format = match file.file_type() {
        FileType::Wav => Some("wav"),
        FileType::Flac => Some("flac"),
        FileType::Mpeg => Some("mp3"),
        _ => None,
    };
    Ok(Metadata {
        format,
        title,
        album,
        cover,
        duration: file.properties().duration().as_secs_f64(),
        album_artist: tag
            .and_then(|t| t.get_string(ItemKey::AlbumArtist))
            .filter(|s| !s.trim().is_empty())
            .unwrap_or(&artist)
            .to_owned(),
        artist,
        genre: tag
            .and_then(Accessor::genre)
            .unwrap_or_default()
            .into_owned(),
        year: tag
            .and_then(Accessor::date)
            .map(|date| u32::from(date.year)),
        disc: tag.and_then(Accessor::disk),
        number: tag.and_then(Accessor::track),
    })
}
