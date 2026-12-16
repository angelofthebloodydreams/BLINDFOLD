use super::*;

#[test]
fn empty_engine_rejects_play_and_invalid_volume() {
    let mut engine = RodioEngine::default();
    assert!(engine.control(Action::Play).is_err());
    assert!(engine.control(Action::Volume(f32::NAN)).is_err());
    assert!(engine.snapshot().track.is_none());
}

#[test]
fn engine_eq_defaults_updates_and_rejects_invalid_params() {
    let mut engine = RodioEngine::default();
    assert_eq!(engine.eq_params(), crate::eq::EqParams::default());
    assert!(engine.eq_params().bypass);
    assert!(!engine.snapshot().eq_overload);

    let updated = crate::eq::EqParams {
        bypass: false,
        preamp_db: -3.5,
        bands: [-2.0, 0.0, 3.5, 2.5, 0.0],
    };
    assert_eq!(engine.set_eq(updated).unwrap(), updated);
    assert_eq!(engine.eq_params(), updated);
    assert_eq!(engine.snapshot().eq, updated);

    let invalid = crate::eq::EqParams {
        bands: [15.0, 0.0, 0.0, 0.0, 0.0],
        ..updated
    };
    assert!(engine.set_eq(invalid).is_err());
    assert_eq!(engine.eq_params(), updated);

    engine.eq.record_overload();
    assert!(engine.snapshot().eq_overload);
    engine.control(Action::Stop).unwrap();
    assert!(!engine.snapshot().eq_overload);
}

#[test]
fn eq_and_tap_pipeline_processes_decoded_fixture_and_seeks() {
    let path = PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("tests/fixtures/sample.wav");
    let decoder = Decoder::try_from(File::open(&path).unwrap()).unwrap();
    let eq_shared = std::sync::Arc::new(crate::eq::EqShared::new(crate::eq::EqParams {
        bypass: false,
        preamp_db: -3.0,
        bands: [4.0, 1.5, 6.0, -2.0, 3.0],
    }));
    let capture = std::sync::Arc::new(crate::analysis::Capture::default());
    let mut pipeline = crate::analysis::Tap::new(
        crate::eq::EqSource::new(decoder, eq_shared),
        capture,
    );

    let first_chunk: Vec<f32> = pipeline.by_ref().take(512).collect();
    assert_eq!(first_chunk.len(), 512);
    assert!(first_chunk.iter().all(|s| s.is_finite()));

    pipeline.try_seek(Duration::from_millis(100)).unwrap();
    let after_seek: Vec<f32> = pipeline.take(512).collect();
    assert_eq!(after_seek.len(), 512);
    assert!(after_seek.iter().all(|s| s.is_finite()));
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
        let format = engine.snapshot().output_format.unwrap();
        assert!(format.hz > 0 && format.channels > 0);
        println!(
            "{ext}: {} Hz, {} channels, {}",
            format.hz, format.channels, format.samples
        );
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

#[test]
#[ignore = "requires a supplied FLAC and an exclusive-capable endpoint"]
fn exclusive_flac_on_device() {
    let Some(path) = std::env::var_os("BLINDFOLD_TEST_FLAC") else {
        return;
    };
    let mut engine = RodioEngine::default();
    engine.control(Action::Volume(0.08)).unwrap();
    engine.open(path.into()).unwrap();
    assert!(engine.exclusive.is_some());
    let track = engine.snapshot().track.unwrap();
    assert_eq!((track.hz, track.bits), (96000, Some(24)));
    engine.control(Action::Seek(15.)).unwrap();
    std::thread::sleep(Duration::from_secs(2));
    assert!(engine.snapshot().position > 16.5);
    engine.control(Action::Pause).unwrap();
}

#[test]
#[ignore = "run alone with BLINDFOLD_EXCLUSIVE_96=1 on an exclusive-capable device"]
fn occupied_endpoint_on_device() {
    assert_eq!(std::env::var("BLINDFOLD_EXCLUSIVE_96").as_deref(), Ok("1"));
    let path = PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("tests/fixtures/sample.flac");
    let blocker = crate::exclusive::Exclusive::open().unwrap();
    let mut engine = RodioEngine::default();
    assert!(engine
        .open(path.clone())
        .unwrap_err()
        .contains("Освободите"));
    assert!(engine.output.is_none() && engine.exclusive.is_none());
    assert!(!engine.snapshot().playing);
    drop(blocker);
    engine.open(path).unwrap();
    assert!(engine.exclusive.is_some());
}

#[test]
#[ignore = "requires Windows audio output"]
fn mode_switch_and_interrupted_stream_keep_position() {
    let path = PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("tests/fixtures/sample.flac");
    let mut engine = RodioEngine::default();
    engine.control(Action::Volume(0.05)).unwrap();
    engine.open(path).unwrap();
    engine.switch_output("wasapi-exclusive").unwrap();
    assert!(engine.exclusive.is_some() && engine.snapshot().playing);
    assert!(engine.switch_output("missing-test-output").is_err());
    assert!(engine.exclusive.is_some() && engine.snapshot().playing);
    engine.switch_output("").unwrap();
    assert!(engine.output.is_some() && engine.snapshot().playing);
    engine.control(Action::Seek(0.26)).unwrap();
    engine
        .lost
        .store(true, std::sync::atomic::Ordering::Release);
    engine.check_output();
    let paused = engine.snapshot();
    assert!(paused.output_lost && !paused.playing && !paused.ended);
    assert!(paused.position >= 0.24);
    engine.control(Action::Play).unwrap();
    let resumed = engine.snapshot();
    assert!(!resumed.output_lost && resumed.playing);
    assert!((paused.position - resumed.position).abs() < 0.08);
}
