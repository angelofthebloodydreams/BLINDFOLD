use cpal::traits::{DeviceTrait, HostTrait};
use rodio::{DeviceSinkBuilder, MixerDeviceSink};
#[tauri::command]
pub fn outputs() -> Result<Vec<(String, String)>, String> {
    let devices = cpal::default_host()
        .output_devices()
        .map_err(|e| e.to_string())?;
    Ok(devices
        .filter_map(|device| {
            Some((
                device.id().ok()?.to_string(),
                device.description().ok()?.name().to_owned(),
            ))
        })
        .collect())
}
pub fn open(
    id: &str,
    lost: std::sync::Arc<std::sync::atomic::AtomicBool>,
) -> Result<MixerDeviceSink, String> {
    let builder = if id.is_empty() {
        DeviceSinkBuilder::from_default_device()
    } else {
        let device = cpal::default_host()
            .output_devices()
            .map_err(|e| e.to_string())?
            .find(|d| d.id().is_ok_and(|v| v.to_string() == id))
            .ok_or("Устройство вывода отключено")?;
        DeviceSinkBuilder::from_device(device)
    }
    .map_err(|e| e.to_string())?;
    builder
        .with_error_callback(move |_| lost.store(true, std::sync::atomic::Ordering::Release))
        .open_sink_or_fallback()
        .map_err(|e| e.to_string())
}
