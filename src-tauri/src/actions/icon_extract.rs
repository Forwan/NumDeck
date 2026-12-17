use crate::config;
use std::collections::HashMap;
use std::fs;
use std::io::Cursor;
use std::path::{Path, PathBuf};
use std::sync::{Mutex, OnceLock};

#[cfg(windows)]
use base64::engine::general_purpose::STANDARD as BASE64;
#[cfg(windows)]
use base64::Engine;

#[cfg(windows)]
use image::{ImageFormat, RgbaImage};
#[cfg(windows)]
use windows::core::PCWSTR;
#[cfg(windows)]
use windows::Win32::Graphics::Gdi::{
    CreateCompatibleDC, DeleteDC, DeleteObject, GetDIBits, GetObjectW, BITMAP, BITMAPINFO,
    BITMAPINFOHEADER, BI_RGB, DIB_RGB_COLORS, HGDIOBJ,
};
#[cfg(windows)]
use windows::Win32::Storage::FileSystem::FILE_FLAGS_AND_ATTRIBUTES;
#[cfg(windows)]
use windows::Win32::System::Com::{
    CoInitializeEx, CoUninitialize, COINIT_APARTMENTTHREADED, COINIT_DISABLE_OLE1DDE,
};
#[cfg(windows)]
use windows::Win32::UI::Controls::{IImageList, ILD_TRANSPARENT};
#[cfg(windows)]
use windows::Win32::UI::Shell::{
    SHGetFileInfoW, SHGetImageList, SHFILEINFOW, SHGFI_ICON, SHGFI_LARGEICON, SHGFI_SYSICONINDEX,
    SHIL_EXTRALARGE,
};
#[cfg(windows)]
use windows::Win32::UI::WindowsAndMessaging::{DestroyIcon, GetIconInfo, HICON, ICONINFO};

/// Resolves bare executable names like `calc.exe`, `notepad.exe`, or `wt.exe` via `PATH`
/// and standard Windows directories so Shell icon lookup finds their true icon.
pub fn resolve_app_path(input: &str) -> PathBuf {
    let trimmed = input.trim().trim_matches('"');
    let direct = PathBuf::from(trimmed);
    if direct.exists() {
        return direct;
    }
    if let Some(path_var) = std::env::var_os("PATH") {
        for dir in std::env::split_paths(&path_var) {
            let candidate = dir.join(trimmed);
            if candidate.exists() {
                return candidate;
            }
            if !trimmed.to_ascii_lowercase().ends_with(".exe") {
                let with_exe = dir.join(format!("{trimmed}.exe"));
                if with_exe.exists() {
                    return with_exe;
                }
            }
        }
    }
    direct
}

#[cfg(windows)]
fn to_wide(s: &str) -> Vec<u16> {
    s.encode_utf16().chain(std::iter::once(0)).collect()
}

#[cfg(windows)]
unsafe fn hicon_to_rgba(hicon: HICON) -> Result<(u32, u32, Vec<u8>), String> {
    let mut info = ICONINFO::default();
    GetIconInfo(hicon, &mut info).map_err(|e| format!("GetIconInfo gagal: {e}"))?;

    let result = (|| {
        if info.hbmColor.is_invalid() {
            return Err("Ikon tidak memiliki bitmap warna".into());
        }
        let mut bmp = BITMAP::default();
        let got = GetObjectW(
            HGDIOBJ(info.hbmColor.0),
            std::mem::size_of::<BITMAP>() as i32,
            Some(&mut bmp as *mut _ as *mut _),
        );
        if got == 0 || bmp.bmWidth <= 0 || bmp.bmHeight <= 0 {
            return Err("Ukuran bitmap ikon tidak valid".into());
        }

        let w = bmp.bmWidth as u32;
        let h = bmp.bmHeight as u32;
        let dc = CreateCompatibleDC(None);
        if dc.is_invalid() {
            return Err("CreateCompatibleDC gagal".into());
        }

        let mut bmi = BITMAPINFO {
            bmiHeader: BITMAPINFOHEADER {
                biSize: std::mem::size_of::<BITMAPINFOHEADER>() as u32,
                biWidth: w as i32,
                biHeight: -(h as i32), // top-down DIB
                biPlanes: 1,
                biBitCount: 32,
                biCompression: BI_RGB.0,
                ..Default::default()
            },
            ..Default::default()
        };

        let mut pixels = vec![0u8; (w * h * 4) as usize];
        let lines = GetDIBits(
            dc,
            info.hbmColor,
            0,
            h,
            Some(pixels.as_mut_ptr() as *mut _),
            &mut bmi,
            DIB_RGB_COLORS,
        );
        if lines == 0 {
            let _ = DeleteDC(dc);
            return Err("GetDIBits warna gagal".into());
        }

        let has_alpha = pixels.chunks_exact(4).any(|px| px[3] != 0);

        if !has_alpha && !info.hbmMask.is_invalid() {
            let mut mask_pixels = vec![0u8; (w * h * 4) as usize];
            let mask_lines = GetDIBits(
                dc,
                info.hbmMask,
                0,
                h,
                Some(mask_pixels.as_mut_ptr() as *mut _),
                &mut bmi,
                DIB_RGB_COLORS,
            );
            if mask_lines > 0 {
                for (px, mpx) in pixels.chunks_exact_mut(4).zip(mask_pixels.chunks_exact(4)) {
                    px[3] = if mpx[0] == 0 { 255 } else { 0 };
                }
            } else {
                for px in pixels.chunks_exact_mut(4) {
                    px[3] = 255;
                }
            }
        }

        let _ = DeleteDC(dc);

        // Convert BGRA -> RGBA
        for px in pixels.chunks_exact_mut(4) {
            px.swap(0, 2);
        }

        Ok((w, h, pixels))
    })();

    if !info.hbmColor.is_invalid() {
        let _ = DeleteObject(HGDIOBJ(info.hbmColor.0));
    }
    if !info.hbmMask.is_invalid() {
        let _ = DeleteObject(HGDIOBJ(info.hbmMask.0));
    }

    result
}

#[cfg(windows)]
unsafe fn extract_hicon_for_path(path: &Path) -> Result<HICON, String> {
    let path_str = path.to_string_lossy();
    let wide = to_wide(&path_str);

    // 1. Prefer crisp 48x48 Extra-Large Shell ImageList icon (works great on .lnk & .exe!)
    let mut shfi = SHFILEINFOW::default();
    let idx_res = SHGetFileInfoW(
        PCWSTR(wide.as_ptr()),
        FILE_FLAGS_AND_ATTRIBUTES(0),
        Some(&mut shfi),
        std::mem::size_of::<SHFILEINFOW>() as u32,
        SHGFI_SYSICONINDEX,
    );
    if idx_res != 0 {
        if let Ok(img_list) = SHGetImageList::<IImageList>(SHIL_EXTRALARGE as i32) {
            if let Ok(hicon) = img_list.GetIcon(shfi.iIcon, ILD_TRANSPARENT.0) {
                if !hicon.is_invalid() {
                    return Ok(hicon);
                }
            }
        }
    }

    // 2. Fallback to standard SHGFI_ICON | SHGFI_LARGEICON
    let mut shfi2 = SHFILEINFOW::default();
    let res = SHGetFileInfoW(
        PCWSTR(wide.as_ptr()),
        FILE_FLAGS_AND_ATTRIBUTES(0),
        Some(&mut shfi2),
        std::mem::size_of::<SHFILEINFOW>() as u32,
        SHGFI_ICON | SHGFI_LARGEICON,
    );
    if res != 0 && !shfi2.hIcon.is_invalid() {
        return Ok(shfi2.hIcon);
    }

    Err(format!("Tidak dapat mengambil ikon dari '{path_str}'"))
}

/// Extracts the Windows icon for an application (`.exe`, `.lnk`, etc.) and saves it as a PNG
/// inside `%APPDATA%\NumDeck\icons\`, returning the stored file name.
#[cfg(windows)]
pub fn extract_app_icon_to_dir(app_path: &str, out_dir: &Path) -> Result<String, String> {
    let trimmed = app_path.trim();
    if trimmed.is_empty() {
        return Err("Path aplikasi kosong".into());
    }
    let resolved = resolve_app_path(trimmed);

    let (w, h, rgba) = unsafe {
        let hr = CoInitializeEx(None, COINIT_APARTMENTTHREADED | COINIT_DISABLE_OLE1DDE);
        let hicon = extract_hicon_for_path(&resolved);
        let decoded = match hicon {
            Ok(icon) => {
                let d = hicon_to_rgba(icon);
                let _ = DestroyIcon(icon);
                d
            }
            Err(e) => Err(e),
        };
        if hr.is_ok() {
            CoUninitialize();
        }
        decoded?
    };

    let img = RgbaImage::from_raw(w, h, rgba).ok_or("Gagal membangun gambar RGBA ikon")?;
    fs::create_dir_all(out_dir).map_err(|e| format!("Gagal membuat folder ikon: {e}"))?;
    let file_name = format!("app-{}.png", uuid::Uuid::new_v4());
    let dest = out_dir.join(&file_name);
    img.save_with_format(&dest, ImageFormat::Png)
        .map_err(|e| format!("Gagal menyimpan PNG ikon: {e}"))?;
    Ok(file_name)
}

#[cfg(windows)]
pub fn extract_app_icon(app_path: &str) -> Result<String, String> {
    extract_app_icon_to_dir(app_path, &config::icons_dir())
}

/// Extracts an application's Windows icon directly to an in-memory PNG `data:image/png;base64,...`
/// URL and caches the result per resolved path so live Audio Mixer polling has zero disk churn.
/// Call outside of an MTA COM block because Shell icon lookup prefers STA.
#[cfg(windows)]
pub fn extract_app_icon_data_url_cached(app_path: &str) -> Option<String> {
    static CACHE: OnceLock<Mutex<HashMap<String, Option<String>>>> = OnceLock::new();
    let trimmed = app_path.trim();
    if trimmed.is_empty() {
        return None;
    }
    let key = trimmed.to_ascii_lowercase();
    let cache = CACHE.get_or_init(|| Mutex::new(HashMap::new()));
    if let Ok(guard) = cache.lock() {
        if let Some(hit) = guard.get(&key) {
            return hit.clone();
        }
    }

    let resolved = resolve_app_path(trimmed);
    let computed = unsafe {
        let hr = CoInitializeEx(None, COINIT_APARTMENTTHREADED | COINIT_DISABLE_OLE1DDE);
        let hicon = extract_hicon_for_path(&resolved);
        let decoded = match hicon {
            Ok(icon) => {
                let d = hicon_to_rgba(icon);
                let _ = DestroyIcon(icon);
                d
            }
            Err(_) => Err(String::new()),
        };
        if hr.is_ok() {
            CoUninitialize();
        }
        decoded.ok()
    }
    .and_then(|(w, h, rgba)| RgbaImage::from_raw(w, h, rgba))
    .and_then(|img| {
        // Keep cached Audio Mixer icons compact (32x32) for fast IPC & low memory
        let compact = if img.width() > 32 || img.height() > 32 {
            image::imageops::resize(&img, 32, 32, image::imageops::FilterType::Triangle)
        } else {
            img
        };
        let mut buf = Cursor::new(Vec::new());
        compact.write_to(&mut buf, ImageFormat::Png).ok()?;
        Some(format!(
            "data:image/png;base64,{}",
            BASE64.encode(buf.into_inner())
        ))
    });

    if let Ok(mut guard) = cache.lock() {
        // Guard against unbounded cache growth across very long uptime
        if guard.len() > 256 {
            guard.clear();
        }
        guard.insert(key, computed.clone());
    }
    computed
}

#[cfg(not(windows))]
pub fn extract_app_icon(_app_path: &str) -> Result<String, String> {
    Err("Ekstraksi ikon hanya didukung di Windows".into())
}

#[cfg(not(windows))]
pub fn extract_app_icon_data_url_cached(_app_path: &str) -> Option<String> {
    None
}

#[cfg(all(test, windows))]
mod tests {
    use super::*;

    #[test]
    fn extracts_real_icon_from_notepad_exe() {
        let tmp_dir = std::env::temp_dir().join(format!("numdeck-icon-{}", uuid::Uuid::new_v4()));
        let file_name =
            extract_app_icon_to_dir("notepad.exe", &tmp_dir).expect("extract notepad icon");
        let full_path = tmp_dir.join(&file_name);
        assert!(full_path.exists());
        let decoded = image::open(&full_path).expect("valid png").to_rgba8();
        assert!(decoded.width() >= 32 && decoded.height() >= 32);
        assert!(decoded.pixels().any(|p| p[3] > 0), "Icon should have visible pixels");
        let _ = fs::remove_dir_all(&tmp_dir);
    }
}
