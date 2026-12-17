use crate::actions::input::send_hotkey;
use crate::config::schema::{ShellKind, SystemPowerCommand};
use std::process::Command;
use std::time::Duration;

#[cfg(windows)]
use std::os::windows::process::CommandExt;
#[cfg(windows)]
use windows::core::{w, PCWSTR};
#[cfg(windows)]
use windows::Win32::Foundation::HWND;
#[cfg(windows)]
use windows::Win32::System::Com::{
    CoInitializeEx, CoUninitialize, COINIT_APARTMENTTHREADED, COINIT_DISABLE_OLE1DDE,
};
#[cfg(windows)]
use windows::Win32::System::Power::SetSuspendState;
#[cfg(windows)]
use windows::Win32::System::Shutdown::LockWorkStation;
#[cfg(windows)]
use windows::Win32::UI::Shell::ShellExecuteW;
#[cfg(windows)]
use windows::Win32::UI::WindowsAndMessaging::SW_SHOWNORMAL;

#[cfg(windows)]
const CREATE_NO_WINDOW: u32 = 0x0800_0000;

#[cfg(windows)]
fn to_wide(s: &str) -> Vec<u16> {
    s.encode_utf16().chain(std::iter::once(0)).collect()
}

#[cfg(windows)]
pub fn shell_open(target: &str, args: Option<&str>, work_dir: Option<&str>) -> Result<(), String> {
    let target_w = to_wide(target);
    let args_w = args.map(to_wide);
    let dir_w = work_dir.map(to_wide);

    unsafe {
        let com_hr = CoInitializeEx(None, COINIT_APARTMENTTHREADED | COINIT_DISABLE_OLE1DDE);
        let res = ShellExecuteW(
            HWND(std::ptr::null_mut()),
            w!("open"),
            PCWSTR(target_w.as_ptr()),
            args_w
                .as_ref()
                .map(|v| PCWSTR(v.as_ptr()))
                .unwrap_or(PCWSTR::null()),
            dir_w
                .as_ref()
                .map(|v| PCWSTR(v.as_ptr()))
                .unwrap_or(PCWSTR::null()),
            SW_SHOWNORMAL,
        );
        if com_hr.is_ok() {
            CoUninitialize();
        }
        if (res.0 as isize) <= 32 {
            return Err(format!("Gagal membuka '{target}' (kode {})", res.0 as isize));
        }
    }
    Ok(())
}

pub fn open_app(path: &str, args: &[String], working_dir: Option<&str>) -> Result<(), String> {
    let trimmed = path.trim();
    if trimmed.is_empty() {
        return Err("Path aplikasi kosong".into());
    }

    // Prefer ShellExecuteW for shortcuts (.lnk) or when no complex quoting is needed
    #[cfg(windows)]
    {
        if trimmed.to_ascii_lowercase().ends_with(".lnk") {
            let joined = if args.is_empty() {
                None
            } else {
                Some(args.join(" "))
            };
            return shell_open(trimmed, joined.as_deref(), working_dir);
        }
    }

    let mut cmd = Command::new(trimmed);
    if !args.is_empty() {
        cmd.args(args);
    }
    if let Some(dir) = working_dir {
        if !dir.trim().is_empty() {
            cmd.current_dir(dir);
        }
    }

    match cmd.spawn() {
        Ok(_) => Ok(()),
        Err(_) => {
            #[cfg(windows)]
            {
                let joined = if args.is_empty() {
                    None
                } else {
                    Some(args.join(" "))
                };
                shell_open(trimmed, joined.as_deref(), working_dir)
            }
            #[cfg(not(windows))]
            {
                Err(format!("Gagal menjalankan '{trimmed}'"))
            }
        }
    }
}

pub fn open_url(url: &str) -> Result<(), String> {
    let trimmed = url.trim();
    if trimmed.is_empty() {
        return Err("URL kosong".into());
    }
    let normalized = if trimmed.starts_with("http://") || trimmed.starts_with("https://") {
        trimmed.to_string()
    } else {
        format!("https://{trimmed}")
    };
    #[cfg(windows)]
    {
        shell_open(&normalized, None, None)
    }
    #[cfg(not(windows))]
    {
        let _ = normalized;
        Ok(())
    }
}

pub fn open_path(path: &str) -> Result<(), String> {
    let trimmed = path.trim();
    if trimmed.is_empty() {
        return Err("Path file/folder kosong".into());
    }
    #[cfg(windows)]
    {
        shell_open(trimmed, None, None)
    }
    #[cfg(not(windows))]
    {
        let _ = trimmed;
        Ok(())
    }
}

pub fn run_shell_command(shell: ShellKind, command: &str, hidden: bool) -> Result<(), String> {
    let trimmed = command.trim();
    if trimmed.is_empty() {
        return Err("Perintah terminal kosong".into());
    }
    let mut cmd = match shell {
        ShellKind::PowerShell => {
            let mut c = Command::new("powershell.exe");
            if hidden {
                c.args(["-NoProfile", "-WindowStyle", "Hidden", "-Command", trimmed]);
            } else {
                c.args(["-NoProfile", "-NoExit", "-Command", trimmed]);
            }
            c
        }
        ShellKind::Cmd => {
            let mut c = Command::new("cmd.exe");
            if hidden {
                c.args(["/C", trimmed]);
            } else {
                c.args(["/K", trimmed]);
            }
            c
        }
    };

    #[cfg(windows)]
    if hidden {
        cmd.creation_flags(CREATE_NO_WINDOW);
    }

    cmd.spawn()
        .map(|_| ())
        .map_err(|e| format!("Gagal menjalankan perintah shell: {e}"))
}

pub async fn execute_http_webhook(
    method: &str,
    url: &str,
    headers: &[(String, String)],
    body: Option<&str>,
) -> Result<String, String> {
    let trimmed_url = url.trim();
    if trimmed_url.is_empty() {
        return Err("URL Webhook kosong".into());
    }

    let client = reqwest::Client::builder()
        .timeout(Duration::from_secs(10))
        .build()
        .map_err(|e| format!("HTTP client error: {e}"))?;

    let req_method = reqwest::Method::from_bytes(method.trim().to_ascii_uppercase().as_bytes())
        .unwrap_or(reqwest::Method::POST);

    let mut req = client.request(req_method, trimmed_url);
    for (k, v) in headers {
        if !k.trim().is_empty() {
            req = req.header(k.trim(), v.trim());
        }
    }
    if let Some(b) = body {
        if !b.trim().is_empty() {
            req = req.body(b.to_string());
        }
    }

    let resp = req
        .send()
        .await
        .map_err(|e| format!("Webhook gagal: {e}"))?;
    let status = resp.status();
    if status.is_success() {
        Ok(format!("Webhook OK ({})", status.as_u16()))
    } else {
        Err(format!("Webhook HTTP {}", status.as_u16()))
    }
}

pub fn execute_system_power(cmd: SystemPowerCommand) -> Result<(), String> {
    match cmd {
        SystemPowerCommand::Lock => {
            #[cfg(windows)]
            unsafe {
                LockWorkStation().map_err(|e| format!("Gagal mengunci PC: {e}"))?;
            }
            Ok(())
        }
        SystemPowerCommand::Sleep => {
            #[cfg(windows)]
            unsafe {
                let _ = SetSuspendState(false, false, false);
            }
            Ok(())
        }
        SystemPowerCommand::Screenshot => send_hotkey(&["Win".into(), "Shift".into(), "S".into()]),
        SystemPowerCommand::ShowDesktop => send_hotkey(&["Win".into(), "D".into()]),
    }
}
