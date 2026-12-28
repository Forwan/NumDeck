use crate::config::schema::MediaCommand;
use base64::engine::general_purpose::STANDARD as BASE64;
use base64::Engine;
use serde::{Deserialize, Serialize};
use std::io::Cursor;
use std::sync::{Mutex, OnceLock};
use std::time::{Duration, Instant};

#[cfg(windows)]
use windows::Media::Control::{
    GlobalSystemMediaTransportControlsSessionManager,
    GlobalSystemMediaTransportControlsSessionPlaybackStatus,
};
#[cfg(windows)]
use windows::Storage::Streams::DataReader;
#[cfg(windows)]
use windows::Win32::System::Com::{CoInitializeEx, CoUninitialize, COINIT_MULTITHREADED};

#[cfg(windows)]
fn with_winrt_mta<T, F>(f: F) -> T
where
    F: FnOnce() -> T,
{
    unsafe {
        let hr = CoInitializeEx(None, COINIT_MULTITHREADED);
        let should_uninit = hr.is_ok();
        let res = f();
        if should_uninit {
            CoUninitialize();
        }
        res
    }
}

const MAX_INLINE_ARTWORK_BYTES: usize = 60 * 1024;
/// How long to preserve the last valid track after a Skip/Previous/PlayPause tap so
/// YouTube/Chrome/Spotify track reloads never make the Now Playing bar vanish or flicker.
const TRANSPORT_GRACE_DURATION: Duration = Duration::from_secs(6);
/// Consecutive empty SMTC polls tolerated during normal playback before hiding the bar.
const NORMAL_EMPTY_TOLERANCE: u32 = 2;

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct NowPlayingInfo {
    pub title: String,
    pub artist: String,
    pub album: Option<String>,
    pub source_app: String,
    pub playing: bool,
    pub artwork_data_url: Option<String>,
}

/// Caches the most recently encoded artwork data URL by `"source_app|title|artist"` so
/// polling every 1 second costs near-zero CPU and never re-reads unchanged album covers.
struct ArtworkCache {
    key: String,
    data_url: Option<String>,
}

#[derive(Debug, Clone)]
struct LastMediaCache {
    info: NowPlayingInfo,
    consecutive_empty: u32,
}

static ARTWORK_CACHE: OnceLock<Mutex<Option<ArtworkCache>>> = OnceLock::new();
static LAST_MEDIA_CACHE: OnceLock<Mutex<Option<LastMediaCache>>> = OnceLock::new();
static LAST_TRANSPORT_AT: OnceLock<Mutex<Option<Instant>>> = OnceLock::new();
#[cfg(windows)]
static SMTC_CMD_LOCK: OnceLock<Mutex<Option<Instant>>> = OnceLock::new();

fn artwork_cache() -> &'static Mutex<Option<ArtworkCache>> {
    ARTWORK_CACHE.get_or_init(|| Mutex::new(None))
}

fn last_media_cache() -> &'static Mutex<Option<LastMediaCache>> {
    LAST_MEDIA_CACHE.get_or_init(|| Mutex::new(None))
}

fn last_transport_at() -> &'static Mutex<Option<Instant>> {
    LAST_TRANSPORT_AT.get_or_init(|| Mutex::new(None))
}

/// Records that the user just triggered a media transport command (Previous / Next / PlayPause / Stop)
/// so transient browser/player track-switch states never drop the Now Playing bar.
pub fn mark_media_transport_activity() {
    if let Ok(mut g) = last_transport_at().lock() {
        *g = Some(Instant::now());
    }
}

fn reconcile_now_playing(
    cache: &mut Option<LastMediaCache>,
    sample: Option<NowPlayingInfo>,
    now: Instant,
    transport_at: Option<Instant>,
) -> Option<NowPlayingInfo> {
    if let Some(fresh) = sample {
        *cache = Some(LastMediaCache {
            info: fresh.clone(),
            consecutive_empty: 0,
        });
        return Some(fresh);
    }

    if let Some(prev) = cache.as_mut() {
        prev.consecutive_empty = prev.consecutive_empty.saturating_add(1);
        let in_transport_grace = transport_at
            .map(|t| now.saturating_duration_since(t) < TRANSPORT_GRACE_DURATION)
            .unwrap_or(false);
        if in_transport_grace || prev.consecutive_empty <= NORMAL_EMPTY_TOLERANCE {
            return Some(prev.info.clone());
        }
        *cache = None;
    }

    None
}

/// Normalizes a Windows AUMID or process name from SMTC (`SourceAppUserModelId`) into a clean
/// human-friendly app label (e.g. `Spotify.exe` -> `"Spotify"`, `Chrome` -> `"Chrome"`).
pub fn friendly_media_source_name(aumid: &str) -> String {
    let trimmed = aumid.trim();
    if trimmed.is_empty() {
        return "Media".to_string();
    }
    let lower = trimmed.to_ascii_lowercase();
    if lower.contains("spotify") {
        return "Spotify".into();
    }
    if lower.contains("chrome") {
        return "Chrome".into();
    }
    if lower.contains("msedge") || lower.contains("microsoftedge") {
        return "Edge".into();
    }
    if lower.contains("firefox") {
        return "Firefox".into();
    }
    if lower.contains("brave") {
        return "Brave".into();
    }
    if lower.contains("opera") {
        return "Opera".into();
    }
    if lower.contains("applemusic") || lower.contains("itunes") {
        return "Apple Music".into();
    }
    if lower.contains("tidal") {
        return "TIDAL".into();
    }
    if lower.contains("vlc") {
        return "VLC".into();
    }
    if lower.contains("zunemusic") || lower.contains("mediaplayer") {
        return "Media Player".into();
    }
    if lower.contains("foobar") {
        return "foobar2000".into();
    }
    if lower.contains("discord") {
        return "Discord".into();
    }

    // Extract readable stem from executable or UWP AUMID (`Vendor.AppName_hash!App`)
    let before_bang = trimmed.split('!').next().unwrap_or(trimmed);
    let last_seg = before_bang
        .rsplit(['\\', '/'])
        .next()
        .unwrap_or(before_bang);
    let no_ext = last_seg
        .strip_suffix(".exe")
        .or_else(|| last_seg.strip_suffix(".EXE"))
        .unwrap_or(last_seg);
    let clean = no_ext.split('_').next().unwrap_or(no_ext);
    let final_part = clean.rsplit('.').next().unwrap_or(clean).trim();
    if final_part.is_empty() {
        "Media".into()
    } else {
        final_part.to_string()
    }
}

/// Converts raw thumbnail bytes from Windows SMTC into a compact `data:image/...;base64,...` URI.
/// Small PNG/JPEG/WebP thumbnails pass straight through in <0.1ms; larger images are resized
/// cleanly to 96×96 PNG so WebSocket snapshots to Mobile stay ultra-fast.
pub fn encode_compact_artwork_data_url(raw: &[u8], content_type_hint: &str) -> Option<String> {
    if raw.len() < 16 {
        return None;
    }

    let detected_mime = if raw.starts_with(&[0x89, b'P', b'N', b'G']) {
        Some("image/png")
    } else if raw.starts_with(&[0xFF, 0xD8, 0xFF]) {
        Some("image/jpeg")
    } else if raw.len() >= 12 && &raw[0..4] == b"RIFF" && &raw[8..12] == b"WEBP" {
        Some("image/webp")
    } else {
        let h = content_type_hint.trim().to_ascii_lowercase();
        if h.starts_with("image/png") {
            Some("image/png")
        } else if h.starts_with("image/jpeg") || h.starts_with("image/jpg") {
            Some("image/jpeg")
        } else if h.starts_with("image/webp") {
            Some("image/webp")
        } else {
            None
        }
    };

    if raw.len() <= MAX_INLINE_ARTWORK_BYTES {
        if let Some(mime) = detected_mime {
            return Some(format!("data:{mime};base64,{}", BASE64.encode(raw)));
        }
    }

    // Downscale large thumbnails to 96×96 PNG for crisp, tiny payloads
    let img = image::load_from_memory(raw).ok()?;
    let thumb = img.thumbnail(96, 96);
    let mut out = Vec::with_capacity(8192);
    thumb
        .write_to(&mut Cursor::new(&mut out), image::ImageFormat::Png)
        .ok()?;
    Some(format!("data:image/png;base64,{}", BASE64.encode(&out)))
}

#[cfg(windows)]
fn read_smtc_thumbnail_bytes(
    thumb_ref: &windows::Storage::Streams::IRandomAccessStreamReference,
) -> Option<(Vec<u8>, String)> {
    let stream = thumb_ref.OpenReadAsync().ok()?.get().ok()?;
    let size = stream.Size().ok()? as usize;
    if size == 0 || size > 4 * 1024 * 1024 {
        return None;
    }
    let content_type = stream
        .ContentType()
        .ok()
        .map(|s| s.to_string())
        .unwrap_or_default();
    let reader = DataReader::CreateDataReader(&stream).ok()?;
    let loaded = reader.LoadAsync(size as u32).ok()?.get().ok()? as usize;
    if loaded == 0 {
        return None;
    }
    let mut buf = vec![0u8; loaded];
    reader.ReadBytes(&mut buf).ok()?;
    Some((buf, content_type))
}

/// Queries the active Windows media session (Spotify, Chrome/YouTube, Edge, Apple Music, VLC, etc.)
/// via WinRT `GlobalSystemMediaTransportControlsSessionManager`. Must be called on a blocking thread.
/// Applies transition hysteresis so rapid Previous/Next skips never make the bar blink out.
#[cfg(windows)]
pub fn query_now_playing() -> Option<NowPlayingInfo> {
    let raw_sample = with_winrt_mta(query_now_playing_inner);
    let transport_at = last_transport_at().lock().ok().and_then(|g| *g);
    let now = Instant::now();
    if let Ok(mut guard) = last_media_cache().lock() {
        reconcile_now_playing(&mut guard, raw_sample, now, transport_at)
    } else {
        raw_sample
    }
}

#[cfg(windows)]
fn session_status_rank(
    status: Option<GlobalSystemMediaTransportControlsSessionPlaybackStatus>,
) -> u8 {
    match status {
        Some(GlobalSystemMediaTransportControlsSessionPlaybackStatus::Playing) => 3,
        Some(GlobalSystemMediaTransportControlsSessionPlaybackStatus::Paused)
        | Some(GlobalSystemMediaTransportControlsSessionPlaybackStatus::Changing)
        | Some(GlobalSystemMediaTransportControlsSessionPlaybackStatus::Opened) => 2,
        // Keep Stopped sessions as a low-priority fallback ONLY if they still expose a valid Title
        // (Chrome/YouTube briefly sets Stopped when spamming Previous/reloading a video).
        Some(GlobalSystemMediaTransportControlsSessionPlaybackStatus::Stopped) => 1,
        Some(GlobalSystemMediaTransportControlsSessionPlaybackStatus::Closed) | None => 0,
        _ => 1,
    }
}

#[cfg(windows)]
fn pick_best_smtc_session(
    manager: &GlobalSystemMediaTransportControlsSessionManager,
) -> Option<windows::Media::Control::GlobalSystemMediaTransportControlsSession> {
    let mut best: Option<(
        u8,
        windows::Media::Control::GlobalSystemMediaTransportControlsSession,
    )> = None;

    if let Ok(cur) = manager.GetCurrentSession() {
        let status = cur.GetPlaybackInfo().ok().and_then(|p| p.PlaybackStatus().ok());
        let rank = session_status_rank(status);
        if rank == 3 {
            return Some(cur);
        }
        if rank > 0 {
            best = Some((rank, cur));
        }
    }

    if let Ok(list) = manager.GetSessions() {
        if let Ok(count) = list.Size() {
            for i in 0..count {
                if let Ok(s) = list.GetAt(i) {
                    let status = s.GetPlaybackInfo().ok().and_then(|p| p.PlaybackStatus().ok());
                    let rank = session_status_rank(status);
                    if rank == 3 {
                        return Some(s);
                    }
                    if rank > best.as_ref().map(|(r, _)| *r).unwrap_or(0) {
                        best = Some((rank, s));
                    }
                }
            }
        }
    }

    best.map(|(_, s)| s)
}

#[cfg(windows)]
fn extract_now_playing_from_session(
    session: &windows::Media::Control::GlobalSystemMediaTransportControlsSession,
) -> Option<(u8, NowPlayingInfo)> {
    let playback_status = session
        .GetPlaybackInfo()
        .ok()
        .and_then(|pi| pi.PlaybackStatus().ok());
    let rank = session_status_rank(playback_status);
    if rank == 0 {
        return None;
    }

    let playing = matches!(
        playback_status,
        Some(GlobalSystemMediaTransportControlsSessionPlaybackStatus::Playing)
    );

    let props = session.TryGetMediaPropertiesAsync().ok()?.get().ok()?;
    let title = props
        .Title()
        .ok()
        .map(|s| s.to_string().trim().to_string())
        .unwrap_or_default();
    if title.is_empty() {
        return None;
    }

    let artist = props
        .Artist()
        .ok()
        .map(|s| s.to_string().trim().to_string())
        .filter(|s| !s.is_empty())
        .or_else(|| {
            props
                .AlbumArtist()
                .ok()
                .map(|s| s.to_string().trim().to_string())
                .filter(|s| !s.is_empty())
        })
        .unwrap_or_default();

    let album = props
        .AlbumTitle()
        .ok()
        .map(|s| s.to_string().trim().to_string())
        .filter(|s| !s.is_empty());

    let raw_aumid = session
        .SourceAppUserModelId()
        .ok()
        .map(|s| s.to_string())
        .unwrap_or_default();
    let source_app = friendly_media_source_name(&raw_aumid);

    let cache_key = format!("{source_app}|{title}|{artist}");
    let cached_hit = artwork_cache()
        .lock()
        .ok()
        .and_then(|g| g.as_ref().filter(|c| c.key == cache_key).map(|c| c.data_url.clone()));

    let artwork_data_url = match cached_hit {
        Some(url) => url,
        None => {
            let encoded = props
                .Thumbnail()
                .ok()
                .and_then(|tref| read_smtc_thumbnail_bytes(&tref))
                .and_then(|(bytes, mime)| encode_compact_artwork_data_url(&bytes, &mime));
            if let Ok(mut guard) = artwork_cache().lock() {
                *guard = Some(ArtworkCache {
                    key: cache_key,
                    data_url: encoded.clone(),
                });
            }
            encoded
        }
    };

    Some((
        rank,
        NowPlayingInfo {
            title,
            artist,
            album,
            source_app,
            playing,
            artwork_data_url,
        },
    ))
}

#[cfg(windows)]
fn query_now_playing_inner() -> Option<NowPlayingInfo> {
    let manager = GlobalSystemMediaTransportControlsSessionManager::RequestAsync()
        .ok()?
        .get()
        .ok()?;

    let mut best: Option<(u8, NowPlayingInfo)> = None;

    if let Ok(cur) = manager.GetCurrentSession() {
        if let Some((rank, info)) = extract_now_playing_from_session(&cur) {
            if rank == 3 {
                return Some(info);
            }
            best = Some((rank, info));
        }
    }

    if let Ok(list) = manager.GetSessions() {
        if let Ok(count) = list.Size() {
            for i in 0..count {
                if let Ok(s) = list.GetAt(i) {
                    if let Some((rank, info)) = extract_now_playing_from_session(&s) {
                        if rank == 3 {
                            return Some(info);
                        }
                        if rank > best.as_ref().map(|(r, _)| *r).unwrap_or(0) {
                            best = Some((rank, info));
                        }
                    }
                }
            }
        }
    }

    best.map(|(_, info)| info)
}

#[cfg(not(windows))]
pub fn query_now_playing() -> Option<NowPlayingInfo> {
    None
}

/// Sends a media transport command directly to the active Windows SMTC session if available,
/// returning `true` if handled directly by SMTC (otherwise caller falls back to `VK_MEDIA_*`).
/// Serialized so rapid Previous/Next clicks never race WinRT COM or trigger spurious fallbacks.
#[cfg(windows)]
pub fn try_send_smtc_command(cmd: MediaCommand) -> bool {
    mark_media_transport_activity();
    let lock = SMTC_CMD_LOCK.get_or_init(|| Mutex::new(None));
    let mut guard = match lock.lock() {
        Ok(g) => g,
        Err(poisoned) => poisoned.into_inner(),
    };
    let recently_sent = guard
        .map(|prev| Instant::now().saturating_duration_since(prev) < Duration::from_millis(850))
        .unwrap_or(false);
    let ok = with_winrt_mta(|| try_send_smtc_command_inner(cmd, recently_sent));
    *guard = Some(Instant::now());
    ok
}

#[cfg(windows)]
fn try_send_smtc_command_inner(cmd: MediaCommand, recently_sent: bool) -> bool {
    let Ok(op) = GlobalSystemMediaTransportControlsSessionManager::RequestAsync() else {
        return false;
    };
    let Ok(manager) = op.get() else {
        return false;
    };
    let Some(session) = pick_best_smtc_session(&manager) else {
        // If user is spamming Previous while Chrome is mid-reload, avoid firing spurious VK_MEDIA keys
        return recently_sent && matches!(cmd, MediaCommand::Previous | MediaCommand::Next);
    };
    let res = match cmd {
        MediaCommand::PlayPause => session
            .TryTogglePlayPauseAsync()
            .ok()
            .and_then(|o| o.get().ok()),
        MediaCommand::Next => session.TrySkipNextAsync().ok().and_then(|o| o.get().ok()),
        MediaCommand::Previous => session
            .TrySkipPreviousAsync()
            .ok()
            .and_then(|o| o.get().ok()),
        MediaCommand::Stop => session.TryStopAsync().ok().and_then(|o| o.get().ok()),
    };
    // If an SMTC session exists and we're rapidly skipping, don't double-fire a fallback VK key
    res.unwrap_or(false)
        || (recently_sent && matches!(cmd, MediaCommand::Previous | MediaCommand::Next))
}

#[cfg(not(windows))]
pub fn try_send_smtc_command(_cmd: MediaCommand) -> bool {
    false
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn normalizes_windows_media_source_app_names() {
        assert_eq!(friendly_media_source_name("Spotify.exe"), "Spotify");
        assert_eq!(
            friendly_media_source_name("SpotifyAB.SpotifyMusic_zpdnekdrzrea0!Spotify"),
            "Spotify"
        );
        assert_eq!(friendly_media_source_name("chrome.exe"), "Chrome");
        assert_eq!(friendly_media_source_name("MSEdge"), "Edge");
        assert_eq!(
            friendly_media_source_name("AppleInc.AppleMusicWin_nzyj5cx40ttqa!App"),
            "Apple Music"
        );
        assert_eq!(
            friendly_media_source_name("Microsoft.ZuneMusic_8wekyb3d8bbwe!Microsoft.ZuneMusic"),
            "Media Player"
        );
        assert_eq!(friendly_media_source_name(""), "Media");
    }

    #[test]
    fn encodes_compact_png_artwork_data_url_and_rejects_empty() {
        assert_eq!(encode_compact_artwork_data_url(&[], "image/png"), None);

        // Generate a real 4x4 PNG in memory and verify base64 data URI output
        let img = image::RgbaImage::from_pixel(4, 4, image::Rgba([56, 189, 248, 255]));
        let mut png_bytes = Vec::new();
        image::DynamicImage::ImageRgba8(img)
            .write_to(&mut Cursor::new(&mut png_bytes), image::ImageFormat::Png)
            .unwrap();

        let uri = encode_compact_artwork_data_url(&png_bytes, "image/png")
            .expect("valid png data uri");
        assert!(uri.starts_with("data:image/png;base64,"));
    }

    #[test]
    fn queries_windows_smtc_without_panicking() {
        // Whether media is playing or not on the test host, this must never panic.
        let info = query_now_playing();
        if let Some(np) = info {
            assert!(!np.title.is_empty());
            assert!(!np.source_app.is_empty());
        }
    }

    #[test]
    fn preserves_now_playing_during_rapid_skip_transition_then_clears_after_grace() {
        let track = NowPlayingInfo {
            title: "Lilac".into(),
            artist: "Minami".into(),
            album: None,
            source_app: "Chrome".into(),
            playing: true,
            artwork_data_url: None,
        };
        let t0 = Instant::now();
        let mut cache = None;

        // Initial valid track is stored
        assert_eq!(
            reconcile_now_playing(&mut cache, Some(track.clone()), t0, None),
            Some(track.clone())
        );

        // Rapid Previous tap starts 6s grace window: even 5 empty SMTC reads keep track alive
        for step in 1..=5 {
            let kept = reconcile_now_playing(
                &mut cache,
                None,
                t0 + Duration::from_millis(step * 400),
                Some(t0),
            );
            assert_eq!(kept, Some(track.clone()));
        }

        // Once grace expires (7s later) and player is genuinely closed, bar clears cleanly
        assert_eq!(
            reconcile_now_playing(&mut cache, None, t0 + Duration::from_secs(7), Some(t0)),
            None
        );
    }
}
