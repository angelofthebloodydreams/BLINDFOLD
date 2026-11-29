<p align="center"><img src="public/art/brand-aero.svg" width="250" alt="BLINDFOLD"></p>
<p align="center"><em>Close your eyes. Open your ears.</em></p>

Русский · [English](docs/README.en.md)

# BLINDFOLD

Музыкальный плеер для Windows с интерфейсом Frutiger Aero. Соберите локальные FLAC, MP3 и WAV в медиатеку и слушайте их под ASCII-анимацию, которая реагирует на музыку.

**[Скачать для Windows x64](https://github.com/angelofthebloodydreams/BLINDFOLD/releases/download/v0.1.0/BLINDFOLD_0.1.0_x64-setup.exe)** · [Релиз 0.1.0](https://github.com/angelofthebloodydreams/BLINDFOLD/releases/tag/v0.1.0) · [Руководство](docs/guide.md)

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

## Для разработки

[Сборка и проверка](docs/guide.md) · [История изменений](docs/CHANGELOG.md)

## Лицензия

Собственный код и документация BLINDFOLD опубликованы под [MIT](LICENSE). Сторонние библиотеки распространяются по своим лицензиям. Обложки альбомов на скриншотах принадлежат их правообладателям. [Уведомления о зависимостях релиза 0.1.0](https://github.com/angelofthebloodydreams/BLINDFOLD/releases/download/v0.1.0/BLINDFOLD-0.1.0-notices.zip).
