<div align="center">

<img src="docs/images/logo.png" alt="NumDeck Wann Logo" width="108" />

# NumDeck Wann

### Turn Your Numpad or a Cheap External Keypad into a Full Windows Stream Deck

[![License: MIT](https://img.shields.io/badge/License-MIT-38bdf8.svg?style=flat-square)](./LICENSE)
[![Platform: Windows 10/11](https://img.shields.io/badge/Platform-Windows%2010%2F11-0ea5e9.svg?style=flat-square)](#installation)
[![Built with Tauri v2](https://img.shields.io/badge/Tauri%20v2-Rust%20%2B%20React-24c8db.svg?style=flat-square)](https://v2.tauri.app/)
[![Eco Tray RAM](https://img.shields.io/badge/Background%20Tray-~5%20MB%20RAM%20%7C%200%25%20CPU-34d399.svg?style=flat-square)](#performance-benchmarks-task-manager)

<br />

[![Download Installer (.exe)](https://img.shields.io/badge/Download%20Installer%20(.exe)-3.18%20MB%20(Recommended)-10b981?style=for-the-badge&logo=windows&logoColor=white)](./installer/NumDeck_0.1.0_x64-setup.exe)
[![Download MSI](https://img.shields.io/badge/MSI%20Installer-4.77%20MB-0284c7?style=for-the-badge)](./installer/NumDeck_0.1.0_x64_en-US.msi)
[![Download Portable](https://img.shields.io/badge/Portable%20(.exe)-11.4%20MB-6366f1?style=for-the-badge)](./installer/NumDeck_0.1.0_x64-portable.exe)

[Open `installer/` Folder](./installer/) · [UI Preview](#ui-preview--feature-tour) · [Button Guide](#complete-ui--button-guide) · [Performance](#performance-benchmarks-task-manager) · [Support](#support-the-project)

[![ko-fi](https://ko-fi.com/img/githubbutton_sm.svg)](https://ko-fi.com/Y1B72CKMS5)

<br />

<img src="docs/images/studio-dark.png" alt="NumDeck Wann Studio — Dark Mode" width="100%" />

</div>

---

## Why NumDeck Wann? — Budget Stream Deck Alternative

A dedicated hardware Stream Deck costs **~$150 USD (Rp 2.300.000+)**. With **NumDeck Wann** (100% free & MIT open-source), you can either use your **existing keyboard's Numpad ($0)** or pair it with an inexpensive **external USB / 2.4G wireless numeric keypad (~$3–$15 USD / Rp 40.000–Rp 110.000)** and get a dedicated physical Stream Deck on your desk!

| Option | Approx. Cost | Dedicated Keys | Floating Visual HUD | Per-App Audio Mixer | OBS & Macros |
|---|---:|---:|:---:|:---:|:---:|
| **Hardware Stream Deck (15-key)** | ~$150 (`Rp 2.300.000+`) | 15 | Built-in LCD | Plugin | Yes |
| **NumDeck Wann + External USB/2.4G Numpad** | **~$3–$15 (`Rp 40k–110k`)** | **17** *(incl. NumLock)* | **Yes (Overlay HUD)** | **Built-in (WASAPI)** | **Yes** |
| **NumDeck Wann + Built-in Numpad / 2nd KB** | **$0 (Free)** | **16–17** | **Yes (Overlay HUD)** | **Built-in (WASAPI)** | **Yes** |

### Recommended Low-Cost External Numpads

Any standard **18-key USB or 2.4GHz Wireless Numeric Keypad** works out of the box with NumDeck's **Multi-Keyboard Raw Input** and **Always On** mode:

<div align="center">
  <img src="docs/images/external-numpad-options.jpg" alt="Affordable External USB and 2.4G Wireless Numpad Keypads" width="88%" />
</div>

> **3-Step Setup for an External Numpad / 2nd Keyboard:**
> 1. Plug in your external USB or 2.4G wireless Numpad.
> 2. Open **Settings → Keyboard Picker**, click **Auto-Detect**, and press any key on the external Numpad (your main keyboard stays 100% untouched!).
> 3. Leave **Always active on this 2nd keyboard (Ignore NumLock)** checked — this unlocks the `NumLock` key as a full **17th shortcut slot**.

---

## UI Preview & Feature Tour

### 1. Visual Studio Editor — Dark Mode & Liquid Glass Light Mode
Drag actions from the **Action Library**, drop onto any key, drag keys onto each other to swap, or right-click to copy/paste/test. Switch anytime between **Dark**, **Light (Liquid Glass)**, and **System** themes, and between **English (Default)** and **Bahasa Indonesia**.

<details open>
<summary><b>View Light Mode (Liquid Glass) Studio Screenshot</b></summary>
<br />
<img src="docs/images/studio-light-glass.png" alt="NumDeck Wann Studio — Liquid Glass Light Mode" width="100%" />
</details>

---

### 2. Floating Interactive Overlay HUD (Dark Glass & Liquid Glass)
Keep a compact visual reference (or clickable touch/mouse deck!) floating anywhere on your screen — **without stealing keyboard focus** (`WS_EX_NOACTIVATE`) from your games or apps.

<div align="center">
<table>
  <tr>
    <td align="center">
      <b>Dark Glass Overlay HUD</b><br /><br />
      <img src="docs/images/overlay-hud-dark.png" alt="Overlay HUD Dark Glass" width="290" />
    </td>
    <td align="center">
      <b>Liquid Glass Overlay HUD</b><br /><br />
      <img src="docs/images/overlay-hud-light.png" alt="Overlay HUD Liquid Glass" width="290" />
    </td>
  </tr>
</table>
</div>

---

### 3. Built-in Per-App Windows Audio Volume Mixer
Click the **Mixer (`Sliders ▾`)** button on the top Audio Bar (in either Studio or Overlay HUD) to control Windows Master Output and every active audio app (**Spotify, Discord, Chrome, Steam, Games, etc.**) with their **real `.exe` icons**.

- Clicking any app in the Mixer pins **that app's real icon** directly to the Audio Bar so you always know which audio target is selected.
- Your existing `Vol +`, `Vol -`, and `Mute Spk` Overlay & Numpad buttons automatically follow the pinned app (and display a mini app icon badge) — or press a **Switch Audio Mixer App** deck button to cycle apps without touching your mouse.

<div align="center">
  <img src="docs/images/audio-mixer.png" alt="Built-in Per-App Windows Audio Volume Mixer" width="100%" />
</div>

---

### 4. Multi-Keyboard Picker & Adaptive Trigger Layouts
Use your built-in Numpad, isolate a **2nd keyboard / external keypad** via Windows Raw Input, or remap all 17 deck slots to **Function Row (`F1–F12` / `F13–F24` + Navigation)** or **Left-Hand QWERTY (`1–4 / Q–V + Space`)** — the visual deck grid automatically reshapes to match your chosen keyboard layout.

<div align="center">
  <img src="docs/images/settings-keyboard.png" alt="Settings — Multi-Keyboard Picker and Trigger Key Layouts" width="100%" />
</div>

---

## Complete UI & Button Guide

Understand every control and button at a glance before installing:

### TopBar Controls (Studio Window)

| Control | Function |
|---|---|
| **`DECK ACTIVE` / `TYPING MODE`** | Master ON/OFF toggle for Numpad interception (also toggled by `NumLock` or your custom hotkey). |
| **Profile Dropdown** | Switch between saved layouts (e.g. `Default`, `Coding`, `Streaming`). |
| **Auto-Switch (`Sparkles` / `Pin`)** | Toggle automatic profile switching when linked `.exe` apps gain focus vs manual profile lock. |
| **Manage Profiles (`Sliders`)** | Create, duplicate, delete profiles, link `.exe` triggers, and import/export `.numdeck-template.json` templates. |
| **Page Tabs (`1`, `2`, `+`, `Trash`)** | Switch between pages inside the active profile, add unlimited pages, or delete the current page. |
| **`HUD: Auto-Peek / Pinned / Off`** | Cycle Overlay HUD display mode: flash briefly on switch (`Auto-Peek`), stay open (`Pinned`), or disable (`Off`). |
| **HUD Minimize (`Minimize2` / `Maximize2`)** | Shrink the Pinned Overlay HUD into a compact floating pill bar or restore full size. |
| **HUD Always on Top (`Pin` / `PinOff`)** | Toggle whether the Overlay floats above all windows (`ON`) or sits behind other active apps (`OFF`). |
| **HUD Click-Through Lock (`Lock` / `LockOpen`)** | Enable/disable mouse click-through so clicks pass straight through the Overlay into apps/games underneath. |
| **Show / Hide Overlay (`Eye` / `EyeOff`)** | 1-click instant Show (`Pinned`) or Hide (`Off`, freeing Overlay RAM). |
| **`EN` / `ID` (`Globe`)** | 1-click switch between **English (Default)** and **Bahasa Indonesia** (syncs Studio, Overlay, and System Tray). |
| **Theme (`Sun` / `Moon`)** | 1-click toggle between **Dark Mode** and **Liquid Glass Light Mode**. |
| **Settings (`Gear`)** | Open full Keyboard Picker, Overlay HUD, OBS WebSocket, Backup/Templates, Reset, and Support settings. |

### Top Audio Bar & App Mixer Controls

| Control | Function |
|---|---|
| **Left Icon (Speaker or App Icon)** | Click to **Mute / Unmute** Master Speaker or the currently selected app. Displays the **real app `.exe` icon** when an app is selected. |
| **App Name Pill + `×`** | Shows which app is currently pinned to the Audio Bar; click `×` to return immediately to Master Speaker. |
| **Volume Progress Track** | Click, drag, or **mouse-scroll** to adjust live Windows volume (`0–100%`). |
| **Mixer Button (`Sliders` + count `▾`)** | Opens the **App Volume Mixer** dropdown with live per-app sliders, mute toggles, playing status dots, and click-to-pin targets. |
| **`MIC ON` / `MIC OFF`** | Live Windows microphone status & 1-click mute toggle (in Studio). |

### Overlay HUD Header & Window Controls

| Control | Function |
|---|---|
| **Status Dot (Green / Gray)** | Click to toggle Deck Mode ON/OFF right from the Overlay. |
| **Profile / Page Drag Bar** | Drag to reposition anywhere (multi-monitor supported); **hold `Ctrl + Mouse Wheel`** to adjust opacity live. |
| **`Pin` / `PinOff`** | Toggle **Always on Top** ON or OFF (allows Overlay to sit behind active applications). |
| **`Droplet` (Opacity)** | Open inline **Custom Opacity slider (`10%–100%`)** + `25 / 50 / 75 / 100%` quick presets. |
| **`Lock` → `LOCK / UNLOCK`** | Lock Click-Through mode; hover over the top-right `LOCK` badge anytime to reveal `UNLOCK` and click once to unlock directly on the Overlay! |
| **`—` (Minimize)** | Collapse Overlay into a tiny floating pill bar (still shows active Deck status & pinned App Mixer `%`). |
| **`×` (Close Overlay)** | Closes Overlay (`Off`, reclaiming RAM) while NumDeck keeps running in the System Tray. |
| **All 8 Borders & Corners** | Drag any edge or corner freely to resize the Overlay HUD. |

### All 21 Built-in Stream Deck Actions (Action Library)

| Category | Action | What It Does |
|---|---|---|
| **System & Launch** | **Open App** | Launches `.exe`/`.lnk`/`.bat` apps, auto-extracts their official Windows icon, and offers preset launch modes (Normal, New Window, Incognito, Fullscreen, Maximized, Minimized). |
| | **Open Website** | Opens any URL in your default browser. |
| | **Open Folder / File** | Opens a local directory or document in File Explorer. |
| | **Shell Command** | Executes PowerShell or CMD commands (optionally hidden with zero CMD popup). |
| | **System Utility** | Built-in Screenshot (`Win+Shift+S`), Show Desktop (`Win+D`), Lock PC, or Sleep. |
| **Keyboard & Macros** | **Hotkey** | Sends custom keyboard shortcuts — includes live recorder + manual `Ctrl`/`Alt`/`Shift`/`Win` toggle chips & OS-reserved key presets (`Win+D`, `Win+V`, `Alt+Tab`, `F1–F24`, etc.). |
| | **Text Snippet** | Instant clipboard paste or direct Unicode keystroke typing for reusable templates & emojis. |
| | **Multi-Action** | Chains multiple actions in sequence with customizable per-step millisecond delays. |
| **Media & Audio** | **Media Control** | Global `Play/Pause`, `Next Track`, `Previous Track`, and `Stop`. |
| | **Toggle Mic Mute** | Mutes/unmutes Windows default microphone with live latched red visual feedback. |
| | **Volume & Speaker** | Adjusts `Volume +`, `Volume -`, `Set %`, or `Mute` — follows the Audio Mixer Bar by default, or locks onto Master, Focused App, or a Specific App. |
| | **Switch Audio Mixer App** | 1-tap cycles the Audio Bar & Overlay volume buttons through `Master → App 1 → App 2 → ...` and displays the active app's real icon directly on the key. |
| | **Per-App Volume Control** | Dedicated per-app volume/mute button with live active-app picker (automatically applies the target app's real `.exe` icon!). |
| | **Soundboard (SFX)** | Plays local `.mp3` / `.wav` / `.ogg` / `.flac` clips with custom volume & optional overlap stop. |
| | **Stop All Sounds** | Immediately silences all active Soundboard clips. |
| **Navigation** | **Folder** | Creates a nested sub-deck folder (the `/` key automatically becomes `← Back`). |
| | **Switch Page** | Jumps to Next, Previous, or a specific Page index. |
| | **Switch Profile** | Jumps directly to another profile. |
| | **Toggle Overlay HUD** | Pins or hides the floating Overlay HUD from any Numpad key. |
| **OBS & Integrations** | **OBS Studio** | Connects over OBS WebSocket v5: Switch Scene (with live scene loader), Toggle Record, Toggle Stream, Toggle Audio Input Mute, Toggle Scene Item Visibility. |
| | **HTTP Webhook** | Sends `GET`/`POST`/`PUT`/`DELETE` JSON requests to Discord webhooks, Home Assistant, or custom APIs. |

### Default 17-Key Starter Layout (Page 1)

| Key | Default Action | Key | Default Action | Key | Default Action | Key | Default Action |
|---|---|---|---|---|---|---|---|
| `NUM` | Deck ON/OFF Switch *(or 17th key in Always On / Hotkey mode)* | `/` | **Apps** *(Folder: YouTube, GitHub, Explorer, Notepad)* | `*` | **Mute Mic** *(Live)* | `-` | **Vol -** *(Holdable)* |
| `7` | **Prev Track** | `8` | **Play / Pause** | `9` | **Next Track** | `+` | **Vol +** *(Holdable)* |
| `4` | **Screenshot** | `5` | **Windows Terminal** | `6` | **Mute Spk** *(Live)* | | |
| `1` | **Toggle Overlay** | `2` | **Show Desktop** | `3` | **Lock PC** | `ENT` | **Calculator** |
| `0` | **Page 2 →** *(OBS Studio)* | | | `.` | **Stop SFX** | | |

---

## Performance Benchmarks (Task Manager)

Measured directly on **Windows 11 (12 logical CPUs)** across the **entire NumDeck process tree** (including `numdeck.exe`, `--hook-bridge`, and all `msedgewebview2.exe` subprocesses — exact Task Manager totals):

| Mode / Usage Scenario | Processes | Idle CPU | Working Set RAM | Private RAM | Notes |
|---|---:|---:|---:|---:|---|
| **Eco Background Mode (Minimized in System Tray, HUD Off)** | **2** | **`0.00%`** | **`4.84 MB`** | **`10.61 MB`** | All WebView2 UI processes fully released; shortcuts remain 100% active |
| **Overlay HUD Only (Studio closed to Tray)** | 8 | **`0.08%`** | `333.4 MB` | `182.2 MB` | Only compact Overlay WebView2 active; Studio renderer freed |
| **Studio Editor Open (HUD Off)** | 8 | **`0.02%–0.10%`** | `369.6 MB` | `243.0 MB` | Lazy HUD uses `0 MB` until opened |
| **Studio + Overlay HUD Pinned** | 9 | **`0.06%`** | `419.2 MB` | `278.8 MB` | Hardware-accelerated Liquid Glass + live Audio Mixer |

**Why it stays lightweight:**
- **Eco System Tray Mode:** Closing the Studio window to System Tray tears down the WebView2 UI completely (releasing >95% of RAM) while the pure-Rust daemon + keyboard hook continues running at **~5–10 MB RAM and 0.00% CPU**. Clicking the Tray icon recreates Studio cleanly on demand.
- **Lazy Overlay HUD:** The Overlay WebView2 renderer is only created when `Pinned` or `Auto-Peek` is used and is cleanly destroyed whenever set to `Off`.
- **Adaptive Polling & Event-Driven Watchers:** Windows WASAPI audio polling automatically pauses (`0% CPU`) while hidden in Tray, and the Click-Through hover watcher blocks with `0 wakeups/sec` whenever unlocked.
- **Compact Installers:** LTO-optimized, stripped Rust release build (`3.18 MB` NSIS installer / `4.77 MB` MSI).

---

## Installation

1. Open the **[`installer/`](./installer/)** folder and download one of the ready-to-use Windows builds:
   - **[`NumDeck_0.1.0_x64-setup.exe`](./installer/NumDeck_0.1.0_x64-setup.exe)** *(3.18 MB — Recommended: fast per-user Windows Setup Wizard, no Admin UAC required)*
   - **[`NumDeck_0.1.0_x64_en-US.msi`](./installer/NumDeck_0.1.0_x64_en-US.msi)** *(4.77 MB — Standard Windows MSI package)*
   - **[`NumDeck_0.1.0_x64-portable.exe`](./installer/NumDeck_0.1.0_x64-portable.exe)** *(11.4 MB — Standalone portable executable, no installation required)*
   - *(Optional)* Verify file integrity with **[`SHA256SUMS.txt`](./installer/SHA256SUMS.txt)**.
2. Click **Download raw file** on GitHub, run the installer (or portable `.exe`), and launch **NumDeck Wann**.
3. User settings & icons are stored locally in:
   - `%APPDATA%\NumDeck\config.json`
   - `%APPDATA%\NumDeck\icons\`

> **Competitive Anti-Cheat Safety Note:** NumDeck does **not** inject DLLs, read/write game memory, or install kernel drivers. Using Audio Mixer, Mic Mute, Media, OBS, and Soundboard does not send game inputs. However, avoid binding gameplay macros (`Hotkey` / `Multi-Action` / `Repeat on hold`) in competitive online games, and for strict kernel anti-cheats (such as Riot Vanguard or FACEIT), quit NumDeck from **System Tray → Quit NumDeck** before launching the game.

---

## Development & Building from Source

### Prerequisites
- Windows 10 / 11 (Microsoft Edge WebView2 Runtime — pre-installed on Windows 11)
- [Node.js](https://nodejs.org/) + [pnpm](https://pnpm.io/)
- [Rust toolchain (MSVC)](https://rustup.rs/)

```powershell
# Install frontend dependencies
pnpm install

# Run in development mode
pnpm tauri dev

# Typecheck & run automated Rust tests (21 tests)
pnpm typecheck
cargo test --manifest-path src-tauri/Cargo.toml -- --test-threads=1

# Build & collect Windows installers (.exe, .msi, portable, SHA256SUMS.txt) into installer/
pnpm build:installer
```

Packaged release files are placed directly in the root **[`installer/`](./installer/)** folder:
- [`installer/NumDeck_0.1.0_x64-setup.exe`](./installer/NumDeck_0.1.0_x64-setup.exe) *(NSIS Setup Wizard)*
- [`installer/NumDeck_0.1.0_x64_en-US.msi`](./installer/NumDeck_0.1.0_x64_en-US.msi) *(Windows MSI Installer)*
- [`installer/NumDeck_0.1.0_x64-portable.exe`](./installer/NumDeck_0.1.0_x64-portable.exe) *(Portable executable)*
- [`installer/SHA256SUMS.txt`](./installer/SHA256SUMS.txt) *(SHA-256 checksums)*

---

## Support the Project

If **NumDeck Wann** saves you from buying an expensive hardware deck or helps your streaming/productivity setup, consider supporting future development:

<div align="center">
<table>
  <tr>
    <td align="center" width="260">
      <b>Ko-fi (International)</b><br /><br />
      <a href="https://ko-fi.com/Y1B72CKMS5">
        <img src="https://ko-fi.com/img/githubbutton_sm.svg" alt="Support on Ko-fi" />
      </a><br /><br />
      <a href="https://ko-fi.com/Y1B72CKMS5">ko-fi.com/Y1B72CKMS5</a>
    </td>
    <td align="center" width="260">
      <b>Saweria (QRIS / Indonesia)</b><br /><br />
      <a href="https://saweria.co/itswann">
        <img src="docs/images/saweria-qr.png" alt="Scan QR to support via Saweria" width="190" />
      </a><br />
      <a href="https://saweria.co/itswann">saweria.co/itswann</a>
    </td>
  </tr>
</table>
</div>

---

## License

This project is open-source under the **[MIT License](./LICENSE)** — Copyright © 2026 Wann (`itswann`).
