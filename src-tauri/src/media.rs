use tauri::{AppHandle, Emitter, State};
use windows::{
    core::{factory, HSTRING},
    Foundation::TypedEventHandler,
    Media::{
        MediaPlaybackStatus, MediaPlaybackType, SystemMediaTransportControls as Controls,
        SystemMediaTransportControlsButton as Button,
        SystemMediaTransportControlsButtonPressedEventArgs,
    },
    Win32::{Foundation::HWND, System::WinRT::ISystemMediaTransportControlsInterop},
};

pub struct Media(pub Result<Controls, String>);
pub fn bind(window: HWND, app: AppHandle) -> windows::core::Result<Controls> {
    let interop = factory::<Controls, ISystemMediaTransportControlsInterop>()?;
    // Tauri owns the main window throughout this media session.
    let controls: Controls = unsafe { interop.GetForWindow(window)? };
    controls.SetIsPlayEnabled(true)?;
    controls.SetIsPauseEnabled(true)?;
    controls.SetIsNextEnabled(true)?;
    controls.SetIsPreviousEnabled(true)?;
    controls.SetIsStopEnabled(true)?;
    controls.ButtonPressed(&TypedEventHandler::<
        Controls,
        SystemMediaTransportControlsButtonPressedEventArgs,
    >::new(move |_, args| {
        let button = args.ok()?.Button()?;
        let action = match button {
            Button::Play => "play",
            Button::Pause => "pause",
            Button::Stop => "stop",
            Button::Next => "next",
            Button::Previous => "previous",
            _ => return Ok(()),
        };
        let _ = app.emit("media-button", action);
        Ok(())
    }))?;
    Ok(controls)
}
#[tauri::command]
pub fn media_status(
    media: State<'_, Media>,
    title: String,
    artist: String,
    playing: bool,
) -> Result<(), String> {
    let controls = media.0.as_ref().map_err(Clone::clone)?;
    update(controls, &title, &artist, playing).map_err(|e| e.to_string())
}
fn update(
    controls: &Controls,
    title: &str,
    artist: &str,
    playing: bool,
) -> windows::core::Result<()> {
    controls.SetIsEnabled(!title.is_empty())?;
    if title.is_empty() {
        return Ok(());
    }
    let display = controls.DisplayUpdater()?;
    display.SetType(MediaPlaybackType::Music)?;
    let music = display.MusicProperties()?;
    music.SetTitle(&HSTRING::from(title))?;
    music.SetArtist(&HSTRING::from(artist))?;
    display.Update()?;
    controls.SetPlaybackStatus(if playing {
        MediaPlaybackStatus::Playing
    } else {
        MediaPlaybackStatus::Paused
    })
}
