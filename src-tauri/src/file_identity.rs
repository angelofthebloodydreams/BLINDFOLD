use rodio::{Decoder, Source};
use sha2::{Digest, Sha256};
use std::os::windows::io::AsRawHandle;
use std::{fs::File, path::Path};
use windows::Win32::{
    Foundation::HANDLE,
    Storage::FileSystem::{GetFileInformationByHandle, BY_HANDLE_FILE_INFORMATION},
};

pub fn file_key(file: &File) -> Option<String> {
    let mut info = BY_HANDLE_FILE_INFORMATION::default();
    // The File owns this handle throughout the call.
    unsafe { GetFileInformationByHandle(HANDLE(file.as_raw_handle()), &mut info) }.ok()?;
    if info.dwVolumeSerialNumber == 0 || (info.nFileIndexHigh == 0 && info.nFileIndexLow == 0) {
        return None;
    }
    Some(format!(
        "{:08x}:{:08x}{:08x}:{:08x}{:08x}",
        info.dwVolumeSerialNumber,
        info.nFileIndexHigh,
        info.nFileIndexLow,
        info.ftCreationTime.dwHighDateTime,
        info.ftCreationTime.dwLowDateTime
    ))
}

// Hash decoded PCM so rewriting tags or the cover does not change content identity.
pub fn audio_hash(
    path: &Path,
    check: impl Fn() -> Result<(), String>,
) -> Result<Option<Vec<u8>>, String> {
    let Some(mut decoder) = File::open(path)
        .ok()
        .and_then(|f| Decoder::try_from(f).ok())
    else {
        return Ok(None);
    };
    let mut hash = Sha256::new();
    hash.update(decoder.sample_rate().get().to_le_bytes());
    hash.update(decoder.channels().get().to_le_bytes());
    let mut block = Vec::with_capacity(65536);
    let mut samples = 0u64;
    for sample in &mut decoder {
        block.extend_from_slice(&sample.to_le_bytes());
        samples += 1;
        if block.len() == 65536 {
            check()?;
            hash.update(&block);
            block.clear();
        }
    }
    hash.update(&block);
    Ok((samples > 0).then(|| hash.finalize().to_vec()))
}
