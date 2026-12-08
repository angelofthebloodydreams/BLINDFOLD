<p align="center"><img src="docs/blindfold-banner.png" width="100%" alt="BLINDFOLD — The Future We Lost. Close your eyes. Open your ears."></p>

# Blindfold

[English](README.md#blindfold)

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
