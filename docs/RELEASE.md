# Подготовка выпуска Blindfold 0.1.3

Кандидат NSIS для Windows x64 сохраняет идентификатор `audio.blindfold.player`. Установка рассчитана на текущего пользователя. Артефакты лежат в соседней с репозиторием папке `Blindfold-v0.1.3-release`.

## Подписать готовый установщик

Выполните из корня репозитория в PowerShell. Закрытый ключ хранится в `%USERPROFILE%\.tauri\blindfold.key`. Публичный ключ с ID `630EEA5B74BEB37B` закреплён в конфигурации Tauri.

```powershell
$releaseDir = Join-Path (Split-Path (Get-Location).Path -Parent) 'Blindfold-v0.1.3-release'
$setup = Join-Path $releaseDir 'Blindfold_0.1.3_x64-setup.exe'
$notes = Join-Path $releaseDir 'release-notes.md'
$sums = Join-Path $releaseDir 'SHA256SUMS.txt'
$expected = @(Get-Content -LiteralPath $sums |
    Where-Object { $_ -match '^[a-fA-F0-9]{64}  Blindfold_0\.1\.3_x64-setup\.exe$' })
if ($expected.Count -ne 1 -or (Get-FileHash -LiteralPath $setup -Algorithm SHA256).Hash -ne ($expected[0] -split '\s+')[0]) {
    throw 'SHA-256 установщика не совпадает с контрольной суммой кандидата'
}

$password = Read-Host 'Пароль ключа Tauri' -AsSecureString
try {
    $env:TAURI_SIGNING_PRIVATE_KEY_PATH = Join-Path $env:USERPROFILE '.tauri\blindfold.key'
    $env:TAURI_SIGNING_PRIVATE_KEY_PASSWORD = [Net.NetworkCredential]::new('', $password).Password
    npm.cmd run tauri -- signer sign --app-version 0.1.3 "$setup"
    if ($LASTEXITCODE) { throw 'Tauri не смог подписать установщик' }
} finally {
    Remove-Item Env:TAURI_SIGNING_PRIVATE_KEY_PATH, Env:TAURI_SIGNING_PRIVATE_KEY_PASSWORD -ErrorAction SilentlyContinue
    $password.Dispose()
}

node scripts/update-manifest.mjs "$setup" "$notes"
if ($LASTEXITCODE) { throw 'Подпись или манифест не прошли проверку' }
Get-FileHash -LiteralPath $setup,"$setup.sig",(Join-Path $releaseDir 'latest.json') -Algorithm SHA256
```

Генератор проверяет привязку подписи к точным байтам установщика, имени файла и версии. Для публикации используется созданный `latest.json`. У файла `latest.preview.json` пустая подпись и отсутствует дата публикации. Подпись Tauri проверяется встроенным обновлением. При отдельной подписи издателя через Authenticode сначала подпишите EXE для Windows и пересчитайте SHA-256, затем подпишите Tauri итоговый файл.

## Проверить установку поверх публичной 0.1.2

1. В отдельной учётной записи Windows или VM установите [публичную 0.1.2](https://github.com/angelofthebloodydreams/BLINDFOLD/releases/tag/v0.1.2). SHA-256 установщика должен совпасть с `397111F2DCD53C2EE045A6A7A8D11CDCD53A4E880299FADEBD20AFD6D193751C`.
2. Добавьте тестовые треки, очередь, избранное и плейлист. Выберите пользовательский фон и настройте ASCII. Поставьте трек на паузу в середине, закройте плеер и запомните путь установки.
3. Установите кандидат поверх 0.1.2. Проверьте прежний каталог, одну запись Blindfold, ярлыки рабочего стола и «Пуска», фоновое изображение, вид Aero, параметры ASCII, медиатеку, списки и позицию. В разделе «Настройки → Обновления» должна быть версия 0.1.3.

## После публикации

- Подготовленные изменения README, CHANGELOG и публичной дорожной карты находятся в `github-after-publish.patch`. Сначала проверьте наличие целевых вложений, затем примените патч.
- В отдельной Windows-среде запустите публичную 0.1.2 с тестовым профилем. Проверьте обнаружение 0.1.3 и окно «Что нового?», скачайте обновление, подтвердите установку после успешной проверки подписи, дождитесь перезапуска. Сверьте версию, позицию, фоновое изображение, параметры ASCII, медиатеку и списки.
