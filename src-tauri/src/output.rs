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
pub fn open(id: &str) -> Result<MixerDeviceSink, String> {
    if id.is_empty() {
        return DeviceSinkBuilder::open_default_sink().map_err(|e| e.to_string());
    }
    let device = cpal::default_host()
        .output_devices()
        .map_err(|e| e.to_string())?
        .find(|d| d.id().is_ok_and(|v| v.to_string() == id))
        .ok_or("Устройство вывода отключено")?;
    DeviceSinkBuilder::from_device(device)
        .and_then(|builder| builder.open_sink_or_fallback())
        .map_err(|e| e.to_string())
}
