<p align="center"><img src="public/art/brand-aero.svg" width="250" alt="BLINDFOLD"></p>
<p align="center"><em>Close your eyes. Open your ears.</em></p>

[Русский](README.ru.md) · English

# BLINDFOLD

A Windows music player for local FLAC, MP3 and WAV files. Browse album covers behind Aero glass and watch the ASCII display move with your music.

For listeners who remember Winamp’s visualizations, BLINDFOLD pairs a local album collection with a live display drawn entirely in text characters.

**[Download for Windows x64](https://github.com/angelofthebloodydreams/BLINDFOLD/releases/download/v0.1.0/BLINDFOLD_0.1.0_x64-setup.exe)** · [Release notes](https://github.com/angelofthebloodydreams/BLINDFOLD/releases/tag/v0.1.0)

[Watch the scenes with sound · 13 s, MP4](https://github.com/angelofthebloodydreams/BLINDFOLD/releases/download/v0.1.0/BLINDFOLD-scenes.mp4) — Ocean, Terrain and Matrix rendered from the spectrum of an original instrumental loop.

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
