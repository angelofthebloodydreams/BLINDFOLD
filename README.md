English · [Русский](README.ru.md)

# BLINDFOLD

**The Future We Lost.** A free, open-source Windows music player for local collections — built with Vista glass, chrome, and audio-reactive ASCII scenes.

<p>
  <a href="https://github.com/angelofthebloodydreams/BLINDFOLD/releases/latest">
    <img src="docs/identity/download-en.svg" alt="Download for Windows x64">
  </a>
</p>

![BLINDFOLD with Atmosphere Universe over AERO](docs/universe/hero-universe-en.webp)

*Real `0.1.9` Windows build with a synthetic demo library (`AERO` + `Atmosphere Universe`).*

## Why BLINDFOLD

- **Local music library.** FLAC, MP3, and WAV with embedded tags and album art, Albums / Artists / Genres / Folders views, listening history, recently added, search across tags and filenames, playlists, favorites, M3U/M3U8 import, and a persistent queue with shuffle history.
- **AERO & CYBERCORE atmospheres.** Switch between translucent Vista-inspired `AERO` glass and Liquid Chrome / Titanium `CYBERCORE` (or `Terminal`, `Default`, and `Custom`), preserving the active track, position, queue, and per-atmosphere settings.
- **Atmosphere Universe.** Open an orbit of glass bubbles directly over the live player and click to reveal a new atmosphere with a radial wave (supports `Esc`, keyboard selection, dropdown switcher, and `Reduced Motion`).
- **Audio-reactive ASCII scenes.** Classic (`Ocean`, `Terrain`, `Matrix`) and CYBERCORE (`COBALT SPECTRUM`, `DIGITAL PULSE`, `ORBITAL SIGNAL`) visualizers driven by overlapping-window audio capture, time-based smoothing, custom palettes, glyph sets, and configurable FPS.
- **WASAPI output & optional 5-band EQ.** System Shared output or WASAPI Exclusive on compatible devices — displaying source file format and active output stream separately — plus an optional 5-band equalizer (`Bypass` by default), 4 presets, preamp, and overload warning.

## Transition & Atmosphere Previews

### Atmosphere Universe (`AERO → CYBERCORE`)

![Atmosphere Universe radial wave transition from AERO to CYBERCORE](docs/universe/aero-to-cybercore.webp)

<details>
<summary>Atmosphere & ASCII scene gallery</summary>

| AERO | CYBERCORE | CYBERCORE Studio |
|:---:|:---:|:---:|
| ![Blindfold AERO](docs/cybercore/aero.webp) | ![Blindfold CYBERCORE](docs/cybercore/cybercore-en.webp) | ![CYBERCORE Studio](docs/cybercore/studio-en.webp) |

| COBALT SPECTRUM | DIGITAL PULSE | ORBITAL SIGNAL |
|:---:|:---:|:---:|
| ![COBALT SPECTRUM](docs/cybercore/cobalt-spectrum.webp) | ![DIGITAL PULSE](docs/cybercore/digital-pulse.webp) | ![ORBITAL SIGNAL](docs/cybercore/orbital-signal.webp) |

| Ocean | Terrain | Matrix |
|:---:|:---:|:---:|
| ![Ocean scene](docs/ocean.gif) | ![Terrain scene](docs/terrain.gif) | ![Matrix scene](docs/matrix.gif) |

</details>

## What's Next

Upcoming directions on the [public roadmap](docs/ROADMAP.md):

- **More atmospheres & creative studios** — additional visual worlds (`TRACKER '94` and others), `Atmosphere Studio`, and `ASCII Studio` for user-authored themes and scenes.
- **Blindfold Mode** — a dedicated distraction-free listening mode.
- **Audio & library refinements** — gapless playback, ReplayGain, CUE sheet support, and extended hardware/compatibility checks.

For past releases and detailed change logs, see [Changelog](docs/CHANGELOG.md).

## Requirements, Verification & Links

- **Platform:** Windows x64 with WebView2 Runtime and an audio output device (tested on Windows 11 x64). Minimum hardware requirements are not yet benchmarked.
- **Signing & updates:** Windows installers currently have no Windows Authenticode publisher signature; verify installer integrity against `SHA256SUMS.txt` on the [latest release page](https://github.com/angelofthebloodydreams/BLINDFOLD/releases/latest). Tauri updater signatures (`.sig`) are independent of Authenticode, and end-to-end public auto-update from earlier installed versions has not yet been confirmed.
- **Audio notes:** Sample-accurate gapless playback, CUE import, and ReplayGain are not yet implemented.

[Changelog](docs/CHANGELOG.md) · [Roadmap](docs/ROADMAP.md) · [Library guide (RU)](docs/LIBRARY.md) · [Atmospheres spec (RU)](docs/ATMOSPHERES.md) · [Build guide (RU)](docs/guide.md) · [Contributing](docs/CONTRIBUTING.md) · [Report an issue](https://github.com/angelofthebloodydreams/BLINDFOLD/issues/new/choose)

Licensed under [MIT](LICENSE). Third-party dependencies retain their own licenses.
