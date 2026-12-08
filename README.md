<p align="center"><img src="docs/blindfold-banner.png" width="100%" alt="BLINDFOLD — The Future We Lost. Close your eyes. Open your ears."></p>

English · [Русский](#русский)

# Blindfold

A free, open-source Windows player for music you keep locally. Browse albums through Aero glass and listen alongside an ASCII scene that responds to the sound.

Blindfold explores **The Future We Lost** through the glass, chrome and individuality of early digital design. It is built around listening, customization and a local collection. There are no ads or required accounts.

[![Download for Windows x64](docs/identity/download-en.svg)](https://github.com/angelofthebloodydreams/BLINDFOLD/releases/latest)

[Direct download for 0.1.5](https://github.com/angelofthebloodydreams/BLINDFOLD/releases/download/v0.1.5/Blindfold_0.1.5_x64-setup.exe)

## Inside the player

- **Music library.** FLAC, MP3 and WAV, embedded tags and artwork, search, playlists, favorites and a playback queue with shuffle history.
- **Sound.** System output and WASAPI Exclusive on compatible hardware. The file format and the active output format are shown separately.
- **Appearance.** Aero glass, individual settings for every atmosphere, and ASCII scenes with adjustable palettes, glyphs and sensitivity.

<details>
<summary>Classic ASCII scenes</summary>

| Ocean | Terrain | Matrix |
|:---:|:---:|:---:|
| ![Ocean scene](docs/ocean.gif) | ![Terrain scene](docs/terrain.gif) | ![Matrix scene](docs/matrix.gif) |

The GIFs show the scenes reacting to a test signal.

</details>

## AERO and CYBERCORE

AERO and CYBERCORE share the same playback engine, library, queue and ASCII Engine. Switching atmospheres keeps the current track and playback position.

**AERO.** Windows Vista glass, a bright library, and a dedicated side panel for the visualizer.

![Blindfold AERO](docs/cybercore/aero.webp)

**CYBERCORE.** Liquid Chrome and Titanium, a cobalt LCD above a dedicated transport with rotary volume, and a queue alongside the library.

![Blindfold CYBERCORE](docs/cybercore/cybercore-en.webp)

<details>
<summary>CYBERCORE Studio</summary>

Five controls adjust chrome reflections, Titanium texture, cobalt lighting, LCD brightness, and active-element glow.

![CYBERCORE Studio](docs/cybercore/studio-en.webp)

</details>

<details>
<summary>Three new CYBERCORE scenes</summary>

| COBALT SPECTRUM | DIGITAL PULSE | ORBITAL SIGNAL |
|:---:|:---:|:---:|
| ![COBALT SPECTRUM](docs/cybercore/cobalt-spectrum.webp) | ![DIGITAL PULSE](docs/cybercore/digital-pulse.webp) | ![ORBITAL SIGNAL](docs/cybercore/orbital-signal.webp) |

</details>

Screenshots come from an isolated test build with a demo library.

[Full v0.1.4 release notes](docs/v0.1.4.md#english) · [Changelog](docs/CHANGELOG.md)

## Library Evolution · v0.1.5

Library Evolution adds Artists, Genres, Folders, Listening History and Recently Added. Search across tags and filenames, combine filters, reorder playlists and import indexed local tracks from M3U/M3U8.

| Artists in AERO | Advanced Search in CYBERCORE |
|:---:|:---:|
| ![Artists in AERO](docs/library-evolution/aero-artists.webp) | ![Advanced Search in CYBERCORE](docs/library-evolution/cybercore-search.webp) |

[What's new in v0.1.5](docs/v0.1.5.md#english) · [Library documentation (RU)](docs/LIBRARY.md)

## The future of Blindfold

Planned development directions.

| | Direction |
|:--:|:--|
| <img src="docs/identity/audio.svg" width="30" height="30" alt=""> | **Advanced Audio Engine**<br>Bit-perfect output, Gapless, ReplayGain, EQ and DSP. |
| <img src="docs/identity/atmospheres.svg" width="30" height="30" alt=""> | **More atmospheres**<br>Distinct visual worlds and alternative layouts. |
| <img src="docs/identity/ascii.svg" width="30" height="30" alt=""> | **ASCII Engine**<br>Living procedural worlds that react to music. |
| <img src="docs/identity/universe.svg" width="30" height="30" alt=""> | **Atmosphere Universe**<br>An interactive universe of living spheres. |
| <img src="docs/identity/atmosphere-studio.svg" width="30" height="30" alt=""> | **Atmosphere Studio**<br>Create personal atmospheres. |
| <img src="docs/identity/ascii-studio.svg" width="30" height="30" alt=""> | **ASCII Studio**<br>Build custom visualizations. |
| <img src="docs/identity/immersion.svg" width="30" height="30" alt=""> | **Blindfold Mode**<br>A dedicated mode for immersive listening. |

[Public roadmap](docs/ROADMAP.md)

## Requirements and participation

- Windows x64 with WebView2 Runtime and an audio output device. Tested on Windows 11 x64. Minimum CPU, RAM and GPU requirements are still unmeasured.
- The 0.1.5 installer has no Windows publisher signature. Its [release page](https://github.com/angelofthebloodydreams/BLINDFOLD/releases/tag/v0.1.5) includes SHA256SUMS.txt. Tauri update signing and Windows Authenticode are separate.
- Sample-accurate gapless playback has not been verified. CUE import and ReplayGain are not implemented. See the [roadmap](docs/ROADMAP.md) for compatibility checks still pending.

[Report a bug or suggest an idea](https://github.com/angelofthebloodydreams/BLINDFOLD/issues/new/choose) · [Contributing](docs/CONTRIBUTING.md) · [Setup and build guide (RU)](docs/guide.md)

Original code and documentation are licensed under [MIT](LICENSE). Dependencies retain their own licenses. [Third-party notices for 0.1.5](https://github.com/angelofthebloodydreams/BLINDFOLD/releases/download/v0.1.5/Blindfold-0.1.5-notices.zip).

---

## Русский

[English](#blindfold)

Blindfold — бесплатный музыкальный плеер для Windows с открытым исходным кодом. Он собирает музыку с диска в медиатеку и показывает ASCII-сцены, которые реагируют на звук.

**The Future We Lost** — идея продолжить традицию цифрового дизайна нулевых, где у программы был характер. Синее стекло и хром сочетаются с современным аудиовыводом, настройкой под себя и локальным хранением коллекции. Рекламы и обязательных аккаунтов нет.

[![Скачать для Windows x64](docs/identity/download-ru.svg)](https://github.com/angelofthebloodydreams/BLINDFOLD/releases/latest)

[Прямая загрузка 0.1.5](https://github.com/angelofthebloodydreams/BLINDFOLD/releases/download/v0.1.5/Blindfold_0.1.5_x64-setup.exe)

## В плеере

- **Медиатека.** FLAC, MP3 и WAV, встроенные теги и обложки, поиск, плейлисты, избранное и очередь с историей перемешивания.
- **Звук.** Системный вывод и WASAPI Exclusive при поддержке устройства. Плеер отдельно показывает формат файла и параметры потока.
- **Оформление.** Стекло Aero, пользовательские темы и ASCII-сцены с настройкой палитры, символов и чувствительности.

<details>
<summary>Классические ASCII-сцены</summary>

| Морская волна | Рельеф | Matrix |
|:---:|:---:|:---:|
| ![Морская волна](docs/ocean.gif) | ![Рельеф](docs/terrain.gif) | ![Matrix](docs/matrix.gif) |

GIF показывают реакцию сцен на тестовый сигнал.

</details>

## AERO и CYBERCORE

У AERO и CYBERCORE общие аудиодвижок, медиатека, очередь и ASCII Engine. Переключение атмосферы сохраняет текущий трек и позицию.

**AERO.** Стекло Windows Vista, светлая медиатека и отдельная боковая панель визуализатора.

![Blindfold AERO](docs/cybercore/aero.webp)

**CYBERCORE.** Liquid Chrome и Titanium, верхний кобальтовый LCD, отдельная панель воспроизведения с вращающимся регулятором громкости и очередь рядом с медиатекой.

![Blindfold CYBERCORE](docs/cybercore/cybercore-ru.webp)

<details>
<summary>CYBERCORE Studio</summary>

Пять регуляторов меняют отражения хрома, текстуру Titanium, подсветку, яркость LCD и свечение активных элементов.

![CYBERCORE Studio](docs/cybercore/studio-ru.webp)

</details>

<details>
<summary>Три новые сцены CYBERCORE</summary>

| COBALT SPECTRUM | DIGITAL PULSE | ORBITAL SIGNAL |
|:---:|:---:|:---:|
| ![COBALT SPECTRUM](docs/cybercore/cobalt-spectrum.webp) | ![DIGITAL PULSE](docs/cybercore/digital-pulse.webp) | ![ORBITAL SIGNAL](docs/cybercore/orbital-signal.webp) |

</details>

Снимки сделаны в изолированной тестовой сборке с демонстрационной медиатекой.

[Полное описание v0.1.4](docs/v0.1.4.md#русский) · [История изменений](docs/CHANGELOG.md)

## Library Evolution · v0.1.5

В обновлении появились исполнители, жанры, папки, история прослушивания и недавно добавленные треки. Поиск работает по тегам и именам файлов. Можно комбинировать фильтры, менять порядок плейлистов и импортировать проиндексированные локальные треки из M3U/M3U8.

| Исполнители в AERO | Расширенный поиск в CYBERCORE |
|:---:|:---:|
| ![Исполнители в AERO](docs/library-evolution/aero-artists.webp) | ![Расширенный поиск в CYBERCORE](docs/library-evolution/cybercore-search.webp) |

[Что нового в v0.1.5](docs/v0.1.5.md#русский) · [Как устроена медиатека](docs/LIBRARY.md)

## Будущее Blindfold

Запланированные направления развития.

| | Направление |
|:--:|:--|
| <img src="docs/identity/audio.svg" width="30" height="30" alt=""> | **Advanced Audio Engine**<br>Bit-perfect, Gapless, ReplayGain, эквалайзер и DSP. |
| <img src="docs/identity/atmospheres.svg" width="30" height="30" alt=""> | **Новые атмосферы**<br>Визуальные миры со своим оформлением и альтернативными компоновками. |
| <img src="docs/identity/ascii.svg" width="30" height="30" alt=""> | **ASCII Engine**<br>Живые процедурные миры, которые реагируют на музыку. |
| <img src="docs/identity/universe.svg" width="30" height="30" alt=""> | **Atmosphere Universe**<br>Интерактивная вселенная живых сфер. |
| <img src="docs/identity/atmosphere-studio.svg" width="30" height="30" alt=""> | **Atmosphere Studio**<br>Создание собственных атмосфер. |
| <img src="docs/identity/ascii-studio.svg" width="30" height="30" alt=""> | **ASCII Studio**<br>Создание пользовательских визуализаций. |
| <img src="docs/identity/immersion.svg" width="30" height="30" alt=""> | **Blindfold Mode**<br>Отдельный режим для погружения в музыку. |

[Публичная дорожная карта](docs/ROADMAP.md#русский)

## Требования и участие

- Windows x64, WebView2 Runtime и устройство аудиовывода. Проверено на Windows 11 x64. Минимальные требования к CPU, памяти и GPU пока не измерены.
- У установщика 0.1.5 нет подписи издателя Windows. Файл SHA256SUMS.txt приложен [к релизу](https://github.com/angelofthebloodydreams/BLINDFOLD/releases/tag/v0.1.5). Подпись обновления Tauri и Windows Authenticode решают разные задачи.
- Точный gapless пока не подтверждён. Импорт CUE и ReplayGain пока не реализованы. Оставшиеся проверки совместимости перечислены [в дорожной карте](docs/ROADMAP.md#русский).

[Сообщить об ошибке или предложить идею](https://github.com/angelofthebloodydreams/BLINDFOLD/issues/new/choose) · [Участие в разработке](docs/CONTRIBUTING.md) · [Руководство](docs/guide.md)

Оригинальный код и документация распространяются по [MIT](LICENSE). Зависимости сохраняют свои лицензии. [Уведомления о сторонних компонентах 0.1.5](https://github.com/angelofthebloodydreams/BLINDFOLD/releases/download/v0.1.5/Blindfold-0.1.5-notices.zip).
