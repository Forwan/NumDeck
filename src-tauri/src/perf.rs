use tauri::WebviewWindow;

#[cfg(windows)]
use webview2_com::Microsoft::Web::WebView2::Win32::{
    ICoreWebView2_19, COREWEBVIEW2_MEMORY_USAGE_TARGET_LEVEL_LOW,
};
#[cfg(windows)]
use windows::Win32::Foundation::HWND;
#[cfg(windows)]
use windows::Win32::System::Threading::{GetCurrentProcess, SetProcessWorkingSetSize};
#[cfg(windows)]
use windows::Win32::UI::WindowsAndMessaging::IsWindowVisible;
#[cfg(windows)]
use windows_core::Interface;

/// Shared lean Chromium/WebView2 launch flags so all windows share one browser
/// environment without unnecessary Edge background features.
pub const WEBVIEW_BROWSER_ARGS: &str = concat!(
    "--disable-gpu-shader-disk-cache ",
    "--gpu-program-cache-size-kb=1024 ",
    "--disable-background-networking ",
    "--disable-component-update ",
    "--disable-sync ",
    "--disable-extensions ",
    "--disable-default-apps ",
    "--no-default-browser-check ",
    "--disable-features=msWebOOUI,msPdfOOUI,msSmartScreenProtection,Translate,OptimizationHints,MediaRouter,Prerender2"
);

/// Hints Edge WebView2 to keep V8/Blink/compositor memory footprint low (official WebView2 API).
pub fn apply_low_memory_mode(win: &WebviewWindow) {
    #[cfg(windows)]
    {
        let _ = win.with_webview(|platform_wv| unsafe {
            let controller = platform_wv.controller();
            if let Ok(core) = controller.CoreWebView2() {
                if let Ok(wv19) = core.cast::<ICoreWebView2_19>() {
                    let _ = wv19.SetMemoryUsageTargetLevel(
                        COREWEBVIEW2_MEMORY_USAGE_TARGET_LEVEL_LOW,
                    );
                }
            }
        });
    }
    #[cfg(not(windows))]
    let _ = win;
}

/// Fast (~1 µs) Win32 visibility check without touching the WebView thread.
pub fn is_window_visible_raw(win: &WebviewWindow) -> bool {
    #[cfg(windows)]
    if let Ok(raw_hwnd) = win.hwnd() {
        unsafe {
            return IsWindowVisible(HWND(raw_hwnd.0 as *mut std::ffi::c_void)).as_bool();
        }
    }
    win.is_visible().unwrap_or(false)
}

/// Politely asks Windows to trim cold startup pages from our own Rust process working set.
pub fn trim_process_working_set() {
    #[cfg(windows)]
    unsafe {
        let _ = SetProcessWorkingSetSize(GetCurrentProcess(), usize::MAX, usize::MAX);
    }
}
