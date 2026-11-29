<p align="center"><img src="public/art/brand-aero.svg" width="250" alt="BLINDFOLD"></p>
<p align="center"><em>Close your eyes. Open your ears.</em></p>

[Русский](#русский) · English

# BLINDFOLD

A Windows music player for local FLAC, MP3 and WAV files. Browse album covers behind Aero glass and watch the ASCII display move with your music.

For listeners who remember Winamp’s visualizations, BLINDFOLD pairs a local album collection with a live display drawn entirely in text characters.

**[Download for Windows x64](https://github.com/angelofthebloodydreams/BLINDFOLD/releases/download/v0.1.0/BLINDFOLD_0.1.0_x64-setup.exe)** · [Release notes](https://github.com/angelofthebloodydreams/BLINDFOLD/releases/tag/v0.1.0)

[Watch the scenes with sound · 13 s, MP4](https://cdn.jsdelivr.net/gh/angelofthebloodydreams/BLINDFOLD@006d75cf98de15c87478ac638889cdff37b2d8e2/docs/scenes.mp4) — Ocean, Terrain and Matrix rendered from the spectrum of an original instrumental loop.

![Album library and the Ocean visualizer](docs/aero-preview.png)

## Inside the visualizer

| Ocean | Terrain | Matrix |
|:---:|:---:|:---:|
| ![Breaking wave](docs/ocean.gif) | ![Layered ridgelines](docs/terrain.gif) | ![Falling glyphs](docs/matrix.gif) |

These loops use the player’s scene engine with a synthetic input. During playback the music drives the animation. You can change the palette, glyph size and sensitivity.

## First listen

1. Run the installer and choose English or Russian.
2. Choose **Add folder** to scan your local music.
3. Open an album, play a track and select a scene in the visualizer.

Search by tags, save favorites and playlists, or step back through your shuffle history. The player supports system output and WASAPI Exclusive and displays the source and output formats separately.

## Features in v0.1.0

| Feature | Version 0.1.0 |
| --- | --- |
| Files | FLAC, MP3 and WAV |
| Metadata | Title, artist, album, album artist, genre, year, disc and track numbers. Missing titles fall back to the filename. |
| Artwork | Embedded front cover, falling back to the first embedded picture |
| Album playback | Automatic track advance. Sample-accurate gapless transitions are unverified. |
| CUE / ReplayGain | No CUE sheet import or ReplayGain adjustment |

**Large collections.** Folder scans run in the background and index tracks in SQLite. A rescan checks file size and modification time before reading tags again. The library requests albums and tracks in pages and loads cover artwork separately. Scan times for large collections have yet to be benchmarked.

## Windows requirements

The release targets **Windows x64** and uses WebView2 Runtime and a Windows audio output device. WASAPI Exclusive requires a compatible device. Other platforms have no announced release date. Minimum CPU, RAM and GPU specifications and typical CPU/GPU usage have yet to be measured. Visualizer settings include frame rate (8–40 FPS) and glyph size.

**Installer signature.** The v0.1.0 installer is unsigned. Windows may display a SmartScreen warning. The release notes include the SHA-256 checksum.

## Known limitations and feedback

Mixed-DPI monitor transitions, physical audio-device disconnection and a full install/uninstall cycle on a clean Windows system still need validation. [Report a bug or suggest an improvement](https://github.com/angelofthebloodydreams/BLINDFOLD/issues/new/choose). English and Russian reports are welcome.

[Follow the post-release testing checklist](https://github.com/angelofthebloodydreams/BLINDFOLD/issues/1).

[Build guide (Russian)](docs/guide.md) · [Changelog (Russian)](docs/CHANGELOG.md)

## License

BLINDFOLD’s original code and documentation use the [MIT License](LICENSE). Third-party libraries retain their own licenses. Album artwork shown in screenshots belongs to its respective owners. [Third-party notices for v0.1.0](https://github.com/angelofthebloodydreams/BLINDFOLD/releases/download/v0.1.0/BLINDFOLD-0.1.0-notices.zip).

---

## Русский

[English](#blindfold)

Музыкальный плеер для Windows с интерфейсом Frutiger Aero. Соберите локальные FLAC, MP3 и WAV в медиатеку и слушайте их под ASCII-анимацию, которая реагирует на музыку.

Если вам нравились визуализации Winamp, здесь можно так же наблюдать за музыкой: рядом с коллекцией альбомов работает дисплей, на котором вся сцена нарисована символами.

**[Скачать для Windows x64](https://github.com/angelofthebloodydreams/BLINDFOLD/releases/download/v0.1.0/BLINDFOLD_0.1.0_x64-setup.exe)** · [Релиз 0.1.0](https://github.com/angelofthebloodydreams/BLINDFOLD/releases/tag/v0.1.0) · [Руководство](docs/guide.md)

[Посмотреть со звуком · 13 секунд, MP4](https://cdn.jsdelivr.net/gh/angelofthebloodydreams/BLINDFOLD@006d75cf98de15c87478ac638889cdff37b2d8e2/docs/scenes.mp4) — движок рисует волну, рельеф и Matrix по спектру оригинальной инструментальной миниатюры.

![Медиатека BLINDFOLD и ASCII-визуализация «Морская волна»](docs/aero-preview.png)

## Визуализатор в движении

| Морская волна | Terrain | Matrix |
|:---:|:---:|:---:|
| ![Закрученный гребень и брызги](docs/ocean.gif) | ![Слои рельефа из наклонных штрихов](docs/terrain.gif) | ![Падающие столбцы знаков](docs/matrix.gif) |

Эти короткие циклы построены движком BLINDFOLD на тестовом сигнале. При воспроизведении движение зависит от вашего трека.

## В плеере

- **Медиатека.** Альбомы с обложками, поиск по тегам, избранное, плейлисты и очередь с историей перемешивания.
- **ASCII-визуализатор.** Морская волна, рельеф, Matrix и обложки из символов. Можно выбрать палитру, размер знаков и чувствительность.
- **Звук.** Системный вывод и WASAPI Exclusive. Плеер отдельно показывает параметры файла и фактического вывода.

## Первый запуск

1. Запустите установщик и выберите русский или английский язык.
2. В плеере нажмите **Добавить папку** и укажите каталог с музыкой.
3. Откройте альбом, запустите трек и выберите режим визуализатора справа.

<details>
<summary>Как выглядит установщик</summary>

![Приветствие мастера установки BLINDFOLD](docs/installer-aero.png)

</details>

## Возможности версии 0.1.0

| Возможность | Версия 0.1.0 |
| --- | --- |
| Файлы | FLAC, MP3 и WAV |
| Теги | Название, исполнитель, альбом, исполнитель альбома, жанр, год, номера диска и трека. Если названия нет, используется имя файла. |
| Обложки | Встроенная лицевая обложка или первое встроенное изображение |
| Переходы | Следующий трек запускается автоматически. Бесшовность с точностью до сэмпла пока не проверена. |
| CUE / ReplayGain | Импорт CUE и коррекция громкости по ReplayGain отсутствуют |

**Большие коллекции.** Папки сканируются в фоне, а индекс треков хранится в SQLite. При повторном сканировании плеер сверяет размер файла и время изменения перед чтением тегов. Альбомы и треки загружаются страницами, обложки — отдельно. Время сканирования больших коллекций ещё предстоит измерить.

## Системные требования

Сборка рассчитана на **Windows x64** с WebView2 Runtime и устройством вывода звука. Для WASAPI Exclusive нужно совместимое устройство. Сроки выпуска для других платформ не объявлены. Минимальные требования к процессору, памяти и видеокарте, как и типичная нагрузка CPU/GPU, пока не измерены. В визуализаторе можно менять частоту кадров (8–40 FPS) и размер символов.

**Подпись установщика.** У версии 0.1.0 нет цифровой подписи. Windows может показать предупреждение SmartScreen. Контрольная сумма SHA-256 указана на странице релиза.

## Известные ограничения и обратная связь

Требуют проверки перенос окна между мониторами с разным масштабом, физическое отключение аудиоустройства и полный цикл установки и удаления на чистой Windows. [Сообщить об ошибке или предложить улучшение](https://github.com/angelofthebloodydreams/BLINDFOLD/issues/new/choose) можно на русском или английском.

[Что проверяем после релиза](https://github.com/angelofthebloodydreams/BLINDFOLD/issues/1).

## Для разработки

[Сборка и проверка](docs/guide.md) · [История изменений](docs/CHANGELOG.md)

## Лицензия

Собственный код и документация BLINDFOLD опубликованы под [MIT](LICENSE). Сторонние библиотеки распространяются по своим лицензиям. Обложки альбомов на скриншотах принадлежат их правообладателям. [Уведомления о зависимостях релиза 0.1.0](https://github.com/angelofthebloodydreams/BLINDFOLD/releases/download/v0.1.0/BLINDFOLD-0.1.0-notices.zip).
