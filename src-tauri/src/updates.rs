use serde::Serialize;
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};
use tauri::{async_runtime, ipc::Channel, AppHandle, State};
use tauri_plugin_updater::{Error, Update, UpdaterExt};

struct Offer {
    update: Update,
    verified: Option<Vec<u8>>,
}

#[derive(Default)]
pub struct Updates(async_runtime::Mutex<Option<Offer>>);

#[derive(Serialize)]
pub struct UpdateInfo {
    current: String,
    configured: bool,
}

#[tauri::command]
pub fn update_info(app: AppHandle) -> UpdateInfo {
    let configured = app
        .config()
        .plugins
        .0
        .get("updater")
        .and_then(|config| config["pubkey"].as_str())
        .is_some_and(|key| !key.trim().is_empty());
    UpdateInfo {
        current: app.package_info().version.to_string(),
        configured,
    }
}

#[derive(Serialize)]
pub struct CheckResult {
    latest: Option<String>,
    available: bool,
    notes: Option<String>,
}

fn message(error: Error) -> &'static str {
    match error {
        Error::Minisign(_)
        | Error::Base64(_)
        | Error::SignatureUtf8(_)
        | Error::MissingSignedVersion
        | Error::SignedVersionMismatch { .. } => {
            "Подпись или подписанная версия обновления недействительна."
        }
        Error::Reqwest(_) => {
            "Соединение с сервером обновлений прервано или недоступно."
        }
        Error::ReleaseNotFound
        | Error::Serialization(_)
        | Error::Semver(_)
        | Error::TargetsNotFound(_)
        | Error::TargetNotFound(_) => "Манифест обновления недоступен или некорректен.",
        Error::Network(_) => "Не удалось скачать установщик.",
        _ => "Не удалось выполнить операцию обновления.",
    }
}

const BUSY: &str = "Уже выполняется операция обновления.";

#[tauri::command]
pub async fn check_update(
    app: AppHandle,
    state: State<'_, Updates>,
) -> Result<CheckResult, &'static str> {
    let mut slot = state.0.try_lock().map_err(|_| BUSY)?;
    *slot = None;
    // Keep the advertised version even when the plugin declines an equal or older release.
    let latest = Arc::new(Mutex::new(None));
    let observed = latest.clone();
    let updater = app
        .updater_builder()
        .configure_client(|client| {
            client
                .https_only(true)
                .connect_timeout(Duration::from_secs(8))
        })
        .timeout(Duration::from_secs(15))
        .version_comparator(move |current, remote| {
            *observed.lock().unwrap() = Some(remote.version.to_string());
            remote.version.cmp_precedence(&current).is_gt()
        })
        .build()
        .map_err(message)?;
    let offer = updater.check().await.map_err(|error| match error {
        Error::Reqwest(e) if e.is_decode() => "Манифест обновления недоступен или некорректен.",
        other => message(other),
    })?;
    let result = CheckResult {
        latest: latest.lock().unwrap().take(),
        available: offer.is_some(),
        notes: offer.as_ref().and_then(|update| update.body.clone()),
    };
    if let Some(mut update) = offer {
        if update.download_url.scheme() != "https" {
            return Err("Для скачивания обновления требуется HTTPS.");
        }
        update.timeout = Some(Duration::from_secs(300));
        *slot = Some(Offer {
            update,
            verified: None,
        });
    }
    Ok(result)
}

#[derive(Serialize)]
pub struct Transfer {
    received: u64,
    total: Option<u64>,
    verifying: bool,
}

#[tauri::command]
pub async fn download_update(
    app: AppHandle,
    state: State<'_, Updates>,
    progress: Channel<Transfer>,
) -> Result<(), &'static str> {
    let mut slot = state.0.try_lock().map_err(|_| BUSY)?;
    if !update_info(app).configured {
        return Err("Ключ подписи обновлений ещё не настроен.");
    }
    let offer = slot.as_mut().ok_or("Сначала проверьте обновления.")?;
    if offer.verified.is_some() {
        return Ok(());
    }
    let transfer = Mutex::new(Transfer {
        received: 0,
        total: None,
        verifying: false,
    });
    let mut last = None;
    let bytes = offer
        .update
        .download(
            |chunk, length| {
                let mut current = transfer.lock().unwrap();
                current.received += chunk as u64;
                current.total = length;
                let now = Instant::now();
                if last.is_none_or(|t| now.duration_since(t) >= Duration::from_millis(100)) {
                    let _ = progress.send(Transfer { ..*current });
                    last = Some(now);
                }
            },
            || {
                let current = transfer.lock().unwrap();
                let _ = progress.send(Transfer {
                    verifying: true,
                    ..*current
                });
            },
        )
        .await
        .map_err(message)?;
    offer.verified = Some(bytes);
    Ok(())
}

#[tauri::command]
pub async fn install_update(state: State<'_, Updates>) -> Result<(), &'static str> {
    let slot = state.0.try_lock().map_err(|_| BUSY)?;
    let (update, bytes) = slot
        .as_ref()
        .and_then(|offer| Some((&offer.update, offer.verified.as_ref()?)))
        .ok_or("Сначала скачайте проверенное обновление.")?;
    update.install(bytes).map_err(message)
}
