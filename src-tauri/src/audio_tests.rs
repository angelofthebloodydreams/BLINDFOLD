use super::*;

#[test]
fn empty_engine_rejects_play_and_invalid_volume() {
    let mut engine = RodioEngine::default();
    assert!(engine.control(Action::Play).is_err());
    assert!(engine.control(Action::Volume(f32::NAN)).is_err());
    assert!(engine.snapshot().track.is_none());
}

#[test]
fn decode_local_formats() {
    let dir = PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("tests/fixtures");
    for ext in ["flac", "mp3", "wav"] {
        let path = dir.join(format!("sample.{ext}"));
        let mut decoder = Decoder::try_from(File::open(&path).unwrap()).unwrap();
        assert_eq!(decoder.sample_rate().get(), 44100);
        assert!(decoder.next().is_some());
        decoder.try_seek(Duration::from_millis(100)).unwrap();
        assert!(decoder.next().is_some());
        if ext == "flac" {
            assert_eq!(flac_depth(&path), Some(16));
        }
    }
}

#[test]
#[ignore = "requires Windows audio output"]
fn playback_on_device() {
    let dir = PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("tests/fixtures");
    let mut engine = RodioEngine::default();
    for ext in ["flac", "mp3", "wav"] {
        engine.open(dir.join(format!("sample.{ext}"))).unwrap();
        assert!(engine.snapshot().playing);
        engine.control(Action::Pause).unwrap();
        assert!(!engine.snapshot().playing);
        engine.control(Action::Volume(0.2)).unwrap();
        engine.control(Action::Seek(0.1)).unwrap();
        engine.control(Action::Play).unwrap();
        std::thread::sleep(Duration::from_millis(60));
        assert!(engine.snapshot().position > 0.1);
        engine.control(Action::Stop).unwrap();
        assert_eq!(engine.snapshot().position, 0.0);
    }
}

#[test]
#[ignore = "requires Windows audio output"]
fn keeps_track_after_bad_file_and_replays_after_end() {
    let dir = PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("tests/fixtures");
    let mut engine = RodioEngine::default();
    engine.open(dir.join("sample.flac")).unwrap();
    assert!(engine
        .open(PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("Cargo.toml"))
        .is_err());
    assert!(engine.snapshot().playing);
    let end = engine.snapshot().track.unwrap().duration.unwrap();
    engine.control(Action::Seek((end - 0.1).max(0.0))).unwrap();
    std::thread::sleep(Duration::from_millis(350));
    assert!(!engine.snapshot().playing);
    engine.control(Action::Play).unwrap();
    assert!(engine.snapshot().playing);
}

#[test]
#[ignore = "requires Windows audio output"]
fn paused_restore_and_output_switch_preserve_position() {
    let path = PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("tests/fixtures/sample.wav");
    let mut engine = RodioEngine::default();
    engine.load(path, false).unwrap();
    engine.control(Action::Volume(0.15)).unwrap();
    engine.control(Action::Seek(0.25)).unwrap();
    let device = crate::output::outputs()
        .unwrap()
        .into_iter()
        .next()
        .unwrap()
        .0;
    engine.switch_output(&device).unwrap();
    let state = engine.snapshot();
    assert!(!state.playing);
    assert!(state.seekable);
    assert!(
        (state.position - 0.25).abs() < 0.08,
        "position {}",
        state.position
    );
    assert_eq!(state.volume, 0.15);
    assert!(engine.switch_output("missing-test-output").is_err());
    engine.control(Action::Play).unwrap();
    assert!(engine.snapshot().playing);
}
