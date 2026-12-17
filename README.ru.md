[English](README.md) · Русский

# BLINDFOLD

**The Future We Lost.** Бесплатный музыкальный плеер для Windows с открытым исходным кодом — для локальной коллекции, со стеклом Vista, хромом и живыми ASCII-сценами под музыку.

<p>
  <a href="https://github.com/angelofthebloodydreams/BLINDFOLD/releases/latest">
    <img src="docs/identity/download-ru.svg" alt="Скачать для Windows x64">
  </a>
</p>

![BLINDFOLD — Вселенная атмосфер поверх AERO](docs/universe/hero-universe-ru.webp)

*Реальная сборка `0.1.9` для Windows на демонстрационной медиатеке (`AERO` + `Вселенная атмосфер`).*

## Зачем ставить BLINDFOLD

- **Локальная медиатека.** FLAC, MP3 и WAV со встроенными тегами и обложками, разделы Альбомы / Исполнители / Жанры / Папки, история прослушивания, недавно добавленные, поиск по тегам и именам файлов, плейлисты, избранное, импорт M3U/M3U8 и очередь с историей перемешивания.
- **Атмосферы AERO и CYBERCORE.** Переключение между прозрачным стеклом `AERO` и хромированным титаном `CYBERCORE` (а также `Terminal`, `Default` и `Custom`) с сохранением трека, позиции, очереди и индивидуальных настроек каждой атмосферы.
- **Вселенная атмосфер.** Выбор тем в виде стеклянных пузырей прямо поверх живого плеера: клик раскрывает новую атмосферу радиальной волной (поддерживаются `Esc`, выбор с клавиатуры, штатный список тем и `Reduced Motion`).
- **ASCII-сцены под музыку.** Классические (`Морская волна`, `Рельеф`, `Matrix`) и CYBERCORE-сцены (`COBALT SPECTRUM`, `DIGITAL PULSE`, `ORBITAL SIGNAL`) с непрерывным захватом перекрывающихся окон, сглаживанием по времени, настройкой палитры, символов и FPS.
- **WASAPI и опциональный 5-полосный EQ.** Системный вывод и WASAPI Exclusive на совместимых устройствах с раздельным отображением формата файла и выходного потока, плюс отключаемый 5-полосный эквалайзер (`Bypass` по умолчанию), 4 пресета, preamp и индикация перегруза.

## Переход и галерея атмосфер

### Вселенная атмосфер (`AERO → CYBERCORE`)

![Переход Atmosphere Universe волной из AERO в CYBERCORE](docs/universe/aero-to-cybercore.webp)

<details>
<summary>Галерея атмосфер и ASCII-сцен</summary>

| AERO | CYBERCORE | CYBERCORE Studio |
|:---:|:---:|:---:|
| ![Blindfold AERO](docs/cybercore/aero.webp) | ![Blindfold CYBERCORE](docs/cybercore/cybercore-ru.webp) | ![CYBERCORE Studio](docs/cybercore/studio-ru.webp) |

| COBALT SPECTRUM | DIGITAL PULSE | ORBITAL SIGNAL |
|:---:|:---:|:---:|
| ![COBALT SPECTRUM](docs/cybercore/cobalt-spectrum.webp) | ![DIGITAL PULSE](docs/cybercore/digital-pulse.webp) | ![ORBITAL SIGNAL](docs/cybercore/orbital-signal.webp) |

| Морская волна | Рельеф | Matrix |
|:---:|:---:|:---:|
| ![Морская волна](docs/ocean.gif) | ![Рельеф](docs/terrain.gif) | ![Matrix](docs/matrix.gif) |

</details>

## Что дальше

Запланированные направления развития в [дорожной карте](docs/ROADMAP.md#русский):

- **Новые атмосферы и студии оформления** — дополнительные визуальные миры (включая `TRACKER ’94`), `Atmosphere Studio` и `ASCII Studio` для создания собственных тем и сцен.
- **Blindfold Mode** — отдельный режим для погружения в музыку.
- **Доработка звука и медиатеки** — точный gapless, ReplayGain, импорт CUE и расширенные проверки совместимости.

Подробная история предыдущих версий собрана в [Changelog](docs/CHANGELOG.md).

## Требования, проверка и ссылки

- **Платформа:** Windows x64, WebView2 Runtime и устройство аудиовывода (проверено на Windows 11 x64). Минимальные требования к CPU, памяти и GPU ещё не замерялись.
- **Подпись и обновления:** у установщиков Windows пока нет подписи издателя Authenticode; сверяйте хеш установщика по `SHA256SUMS.txt` на [странице последнего релиза](https://github.com/angelofthebloodydreams/BLINDFOLD/releases/latest). Подпись Tauri Updater (`.sig`) независима от Authenticode, а полный публичный автоапдейт с установленных ранних версий ещё не подтверждён.
- **Ограничения аудио:** точный gapless, импорт CUE и ReplayGain пока не реализованы.

[Changelog](docs/CHANGELOG.md) · [Дорожная карта](docs/ROADMAP.md#русский) · [Устройство медиатеки](docs/LIBRARY.md) · [Спецификация атмосфер](docs/ATMOSPHERES.md) · [Сборка и руководство](docs/guide.md) · [Участие в разработке](docs/CONTRIBUTING.md) · [Сообщить об ошибке](https://github.com/angelofthebloodydreams/BLINDFOLD/issues/new/choose)

Оригинальный код и документация распространяются по лицензии [MIT](LICENSE). Сторонние зависимости сохраняют свои лицензии.
