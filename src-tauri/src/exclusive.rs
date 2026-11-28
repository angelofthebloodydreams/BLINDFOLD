use rodio::mixer::{mixer, Mixer, MixerSource};
use std::{sync::mpsc, thread, time::Duration};
use windows::{
    core::{Result, GUID},
    Win32::{Media::Audio::*, System::Com::*},
};

pub struct Exclusive {
    pub mixer: Mixer,
    stop: mpsc::Sender<()>,
    worker: Option<thread::JoinHandle<()>>,
}
impl Drop for Exclusive {
    fn drop(&mut self) {
        let _ = self.stop.send(());
        if let Some(w) = self.worker.take() {
            let _ = w.join();
        }
    }
}
impl Exclusive {
    pub fn disconnected(&self) -> bool {
        self.worker.as_ref().is_some_and(|w| w.is_finished())
    }
    pub fn open() -> std::result::Result<Self, String> {
        let (mixer, source) = mixer(2.try_into().unwrap(), 96000.try_into().unwrap());
        let (stop, rx) = mpsc::channel();
        let (ready, status) = mpsc::sync_channel(1);
        let worker = thread::spawn(move || unsafe {
            let init = CoInitializeEx(None, COINIT_MULTITHREADED);
            if init.is_err() {
                let _ = ready.send(Err(init.message().to_string()));
                return;
            }
            if let Err(err) = render(source, rx, &ready) {
                let _ = ready.try_send(Err(err.to_string()));
            }
            CoUninitialize();
        });
        status.recv().map_err(|e| e.to_string())??;
        Ok(Self {
            mixer,
            stop,
            worker: Some(worker),
        })
    }
}
unsafe fn render(
    mut source: MixerSource,
    stop: mpsc::Receiver<()>,
    ready: &mpsc::SyncSender<std::result::Result<(), String>>,
) -> Result<()> {
    let devices: IMMDeviceEnumerator = CoCreateInstance(&MMDeviceEnumerator, None, CLSCTX_ALL)?;
    let endpoint = devices.GetDefaultAudioEndpoint(eRender, eConsole)?;
    let client: IAudioClient = endpoint.Activate(CLSCTX_ALL, None)?;
    let fmt = WAVEFORMATEXTENSIBLE {
        Format: WAVEFORMATEX {
            wFormatTag: 0xfffe,
            nChannels: 2,
            nSamplesPerSec: 96000,
            nAvgBytesPerSec: 768000,
            nBlockAlign: 8,
            wBitsPerSample: 32,
            cbSize: 22,
        },
        Samples: WAVEFORMATEXTENSIBLE_0 {
            wValidBitsPerSample: 24,
        },
        dwChannelMask: 3,
        SubFormat: GUID::from_u128(0x00000001_0000_0010_8000_00aa00389b71),
    };
    client.Initialize(
        AUDCLNT_SHAREMODE_EXCLUSIVE,
        0,
        1_000_000,
        0,
        std::ptr::addr_of!(fmt.Format),
        None,
    )?;
    let render: IAudioRenderClient = client.GetService()?;
    let size = client.GetBufferSize()?;
    let mut started = false;
    loop {
        let free = size - client.GetCurrentPadding()?;
        if free > 0 {
            let ptr = render.GetBuffer(free)? as *mut i32;
            for n in 0..free as usize * 2 {
                let v = source.next().unwrap_or(0.0);
                ptr.add(n)
                    .write(((v.clamp(-1., 1.) * 8388607.).round() as i32) << 8);
            }
            render.ReleaseBuffer(free, 0)?;
        }
        if !started {
            client.Start()?;
            started = true;
            let _ = ready.send(Ok(()));
        }
        if !matches!(
            stop.recv_timeout(Duration::from_millis(3)),
            Err(mpsc::RecvTimeoutError::Timeout)
        ) {
            break;
        }
    }
    client.Stop()
}
