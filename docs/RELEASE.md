# Подготовка выпуска Blindfold 0.1.2

Собран NSIS для Windows x64. Пользователи публичной 0.1.1 один раз устанавливают 0.1.2 вручную. Идентификатор приложения остаётся `audio.blindfold.player`. Установка рассчитана на текущего пользователя, как и в 0.1.1.

## Подписать готовый установщик

Команды выполняет владелец из корня репозитория в PowerShell. Набор артефактов лежит в соседней папке `Blindfold-v0.1.2-release`. Ключ уже существует в `%USERPROFILE%\.tauri\blindfold.key`. Публичный ключ закреплён в конфигурации Tauri, ID `630EEA5B74BEB37B`. Храните закрытый ключ и зашифрованную резервную копию вне проекта.

```powershell
$releaseDir = Join-Path (Split-Path (Get-Location).Path -Parent) 'Blindfold-v0.1.2-release'
$setup = Join-Path $releaseDir 'Blindfold_0.1.2_x64-setup.exe'
$notes = Join-Path $releaseDir 'release-notes.md'
$sum = Get-Content (Join-Path $releaseDir 'SHA256SUMS.txt') |
    Where-Object { $_ -match '^([a-fA-F0-9]{64})  Blindfold_0\.1\.2_x64-setup\.exe$' }
if (@($sum).Count -ne 1 -or (Get-FileHash $setup -Algorithm SHA256).Hash -ne ($sum -split '\s+')[0]) {
    throw 'SHA-256 установщика не совпадает с контрольной суммой кандидата'
}
$env:TAURI_SIGNING_PRIVATE_KEY_PATH = Join-Path $env:USERPROFILE '.tauri\blindfold.key'
$password = Read-Host 'Пароль ключа Tauri' -AsSecureString
try {
    $env:TAURI_SIGNING_PRIVATE_KEY_PASSWORD = [Net.NetworkCredential]::new('', $password).Password
    npm.cmd run tauri -- signer sign --app-version 0.1.2 "$setup"
    if ($LASTEXITCODE) { throw 'Tauri не смог подписать установщик' }
} finally {
    Remove-Item Env:TAURI_SIGNING_PRIVATE_KEY_PATH, Env:TAURI_SIGNING_PRIVATE_KEY_PASSWORD -ErrorAction SilentlyContinue
    $password.Dispose()
}
node scripts/update-manifest.mjs "$setup" "$notes"
if ($LASTEXITCODE) { throw 'Подпись или манифест не прошли проверку' }
Get-FileHash "$setup","$setup.sig",(Join-Path $releaseDir 'latest.json') -Algorithm SHA256
```

Команда `signer sign` записывает отдельный файл `.sig` и подписывает версию 0.1.2. Генератор сверяет подпись файла и подписанные имя и версию с production-конфигурацией, затем записывает `latest.json`. `latest.preview.json` служит предпросмотром. Для публикации используйте созданный генератором `latest.json`.

Подпись Tauri проверяется плеером. Подпись издателя для Windows SmartScreen выполняется через Authenticode. Если добавляете Authenticode, сделайте это до подписи Tauri и пересчитайте SHA-256 изменившегося EXE.

## Проверить установку поверх публичной 0.1.1

Для v0.1.2 владелец подтвердил успешную установку поверх 0.1.1. После повторного сканирования медиатека и пользовательские данные сохранились.

1. В чистой VM или отдельной учётной записи Windows скачайте [оригинальный NSIS v0.1.1](https://github.com/angelofthebloodydreams/BLINDFOLD/releases/tag/v0.1.1). SHA-256 файла `BLINDFOLD_0.1.1_x64-setup.exe` должен совпасть с `1B2581ADF97898F53C3BF6CEE0101D5490E583B459FBF46BA872239A7E4D0182`.
2. В 0.1.1 добавьте тестовые файлы, создайте очередь, избранное и плейлист. Выберите тему, измените громкость, поставьте трек на паузу в середине и закройте плеер. Отметьте каталог установки и ярлыки.
3. Запустите финальный NSIS v0.1.2 поверх этой установки. Проверьте прежний каталог, одну запись Blindfold в списке приложений, оба ярлыка и сохранённые трек, позицию, громкость, медиатеку, списки и тему. В «Настройки → Обновления» должна быть версия 0.1.2.

## После проверки

- В релиз с тегом `v0.1.2` добавьте `Blindfold_0.1.2_x64-setup.exe`, соответствующий `.sig`, `latest.json` и `Blindfold-0.1.2-notices.zip`. Текст релиза берётся из `release-notes.md`.
- Проверьте адрес установщика и отметьте выпуск как Latest. Примените подготовленный `github-after-publish.patch` после того, как ссылки на вложения заработают.
- В отдельной Windows-среде запустите `blindfold-release-check.exe`. Эта сборка имеет версию 0.1.1, отдельный профиль данных и тот же production-публичный ключ. Проверьте обнаружение 0.1.2, скачивание, успешную проверку подписи и отдельное подтверждение установки. Для полного прогона установки используйте VM. Установщик 0.1.2 использует основной идентификатор приложения.
