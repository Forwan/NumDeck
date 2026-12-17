use rodio::{Decoder, OutputStream, Sink};
use std::fs::File;
use std::io::BufReader;
use std::sync::mpsc::{self, Sender};

enum SoundCmd {
    Play {
        file_path: String,
        volume: f32,
        stop_previous: bool,
    },
    StopAll,
}

#[derive(Clone)]
pub struct SoundboardHandle {
    tx: Sender<SoundCmd>,
}

impl SoundboardHandle {
    pub fn spawn() -> Self {
        let (tx, rx) = mpsc::channel::<SoundCmd>();
        std::thread::Builder::new()
            .name("numdeck-soundboard".into())
            .spawn(move || {
                // Keep OutputStream alive lazily on this dedicated audio thread
                let mut stream_holder: Option<(OutputStream, rodio::OutputStreamHandle)> = None;
                let mut active_sinks: Vec<Sink> = Vec::new();

                while let Ok(cmd) = rx.recv() {
                    active_sinks.retain(|s| !s.empty());

                    match cmd {
                        SoundCmd::StopAll => {
                            for sink in active_sinks.drain(..) {
                                sink.stop();
                            }
                        }
                        SoundCmd::Play {
                            file_path,
                            volume,
                            stop_previous,
                        } => {
                            if stop_previous {
                                for sink in active_sinks.drain(..) {
                                    sink.stop();
                                }
                            }
                            if stream_holder.is_none() {
                                if let Ok(pair) = OutputStream::try_default() {
                                    stream_holder = Some(pair);
                                }
                            }
                            let Some((_, ref handle)) = stream_holder else {
                                continue;
                            };
                            let Ok(file) = File::open(&file_path) else {
                                continue;
                            };
                            let Ok(source) = Decoder::new(BufReader::new(file)) else {
                                continue;
                            };
                            if let Ok(sink) = Sink::try_new(handle) {
                                sink.set_volume(volume.clamp(0.0, 2.0));
                                sink.append(source);
                                active_sinks.push(sink);
                            }
                        }
                    }
                }
            })
            .expect("Failed to spawn soundboard thread");

        Self { tx }
    }

    pub fn play(&self, file_path: String, volume: f32, stop_previous: bool) -> Result<(), String> {
        if file_path.trim().is_empty() {
            return Err("File audio belum dipilih".into());
        }
        if !std::path::Path::new(&file_path).exists() {
            return Err(format!("File audio tidak ditemukan: {file_path}"));
        }
        self.tx
            .send(SoundCmd::Play {
                file_path,
                volume,
                stop_previous,
            })
            .map_err(|e| format!("Soundboard error: {e}"))
    }

    pub fn stop_all(&self) {
        let _ = self.tx.send(SoundCmd::StopAll);
    }
}
