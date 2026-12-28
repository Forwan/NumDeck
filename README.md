<div align="center">

<img src="docs/images/logo.png" alt="NumDeck Wann Logo" width="108" />

# NumDeck Wann

### Turn Your Numpad, a Cheap External Keypad, or Any Android/iPhone into a Full Windows Stream Deck

[![License: MIT](https://img.shields.io/badge/License-MIT-38bdf8.svg?style=flat-square)](./LICENSE)
[![Platform: Windows 10/11](https://img.shields.io/badge/Platform-Windows%2010%2F11-0ea5e9.svg?style=flat-square)](#installation)
[![Built with Tauri v2](https://img.shields.io/badge/Tauri%20v2-Rust%20%2B%20React-24c8db.svg?style=flat-square)](https://v2.tauri.app/)
[![Mobile Remote: Wi-Fi & USB](https://img.shields.io/badge/Mobile%20Remote-Android%20%26%20iPhone%20(Wi--Fi%20%2F%20USB)-8b5cf6.svg?style=flat-square)](#1-mobile-remote-android--iphone--wi-fi--lan--usb-tethering)
[![Eco Tray RAM](https://img.shields.io/badge/Background%20Tray-~4%20MB%20WS%20%7C%20~0.05%25%20CPU-34d399.svg?style=flat-square)](#performance-benchmarks-task-manager)

<br />

[![Download Installer (.exe)](https://img.shields.io/badge/Download%20Installer%20(.exe)-3.54%20MB%20(Recommended)-10b981?style=for-the-badge&logo=windows&logoColor=white)](./installer/NumDeck_0.1.0_x64-setup.exe)
[![Download MSI](https://img.shields.io/badge/MSI%20Installer-5.32%20MB-0284c7?style=for-the-badge)](./installer/NumDeck_0.1.0_x64_en-US.msi)
[![Download Portable](https://img.shields.io/badge/Portable%20(.exe)-13.01%20MB-6366f1?style=for-the-badge)](./installer/NumDeck_0.1.0_x64-portable.exe)

[Open `installer/` Folder](./installer/) · [Mobile Remote (Wi-Fi / USB)](#1-mobile-remote-android--iphone--wi-fi--lan--usb-tethering) · [OBS & Soundboard](#2-full-obs-studio-suite-29-commands--real-time-live-status) · [UI Preview](#ui-preview--feature-tour) · [Button Guide](#complete-ui--button-guide) · [Performance](#performance-benchmarks-task-manager) · [Support](#support-the-project)

[![ko-fi](https://ko-fi.com/img/githubbutton_sm.svg)](https://ko-fi.com/Y1B72CKMS5)

<br />

<img src="docs/images/studio-dark.png" alt="NumDeck Wann Studio — Dark Mode" width="100%" />

</div>

---

## Why NumDeck Wann? — Budget Stream Deck Alternative

A dedicated hardware Stream Deck costs **~$150 USD (Rp 2.300.000+)**. With **NumDeck Wann** (100% free & MIT open-source), you can use your **existing keyboard's Numpad ($0)**, your **Android / iPhone / Tablet over Wi-Fi or USB Cable ($0)**, or an inexpensive **external USB / 2.4G wireless numeric keypad (~$3–$15 USD / Rp 40.000–Rp 110.000)** and get a complete Stream Deck ecosystem on your desk!

| Option | Approx. Cost | Dedicated Keys | Floating HUD / Touch | Per-App Audio Mixer | OBS (29 cmds) & Soundboard |
|---|---:|---:|:---:|:---:|:---:|
| **Hardware Stream Deck (15-key)** | ~$150 (`Rp 2.300.000+`) | 15 | Built-in LCD | Plugin | Yes |
| **NumDeck Wann + External USB/2.4G Numpad** | **~$3–$15 (`Rp 40k–110k`)** | **17** *(incl. NumLock)* | **Yes (Overlay HUD)** | **Built-in (WASAPI)** | **Built-in + Virtual Mic** |
| **NumDeck Wann + Android / iPhone (Wi-Fi or USB)** | **$0 (Free)** | **17 Touch Keys** *(Portrait & XL)* | **Fullscreen Touch PWA + Swipe** | **GoXLR Fader Console + Now Playing** | **Built-in + Live Status** |
| **NumDeck Wann + Built-in Numpad / 2nd KB** | **$0 (Free)** | **16–17** | **Yes (Overlay HUD)** | **Built-in (WASAPI)** | **Built-in + Virtual Mic** |

### Live Look — Desktop UI, Floating HUD & Mobile Browser

Live preview of **NumDeck Wann** running on PC alongside a phone as a touch Stream Deck. **Only a single monitor is needed** (the dual-monitor setup shown below is completely optional), and the Mobile Deck runs directly in the browser on **Android, iPhone, or any tablet — no app or APK install required**, as long as both devices are on the **same Wi-Fi network** or connected via a **USB cable**:

<div align="center">
  <img src="docs/images/real-setup-desktop-android.jpg" alt="Live preview of NumDeck Wann Desktop UI, Floating Overlay HUD, and Mobile Browser Touch Deck" width="92%" />
</div>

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

### 1. Mobile Remote (Android & iPhone — Wi-Fi / LAN & USB Tethering)

Turn any **Android phone, iPhone, or tablet** into a responsive **Touch Stream Deck** — **no app store or APK installation required** (runs directly in your mobile browser and supports fullscreen *Add to Home Screen*):

- **Two Connection Modes:** Connect over local **Wi-Fi / LAN** OR directly via a **USB Data Cable (USB Tethering)** — auto-detects Android RNDIS/NCM and iPhone *Apple Mobile Device Ethernet* adapters (works even with **Mobile Data turned OFF**, using **0 cellular data**!).
- **Adaptive Touch Layouts + Swipe Page Navigation:** **4×5 Numpad Portrait** on phones and **6×3 Stream Deck XL Landscape** on sideways phones & tablets — **swipe left/right** anywhere on the deck to flip pages smoothly (with safe tap-vs-swipe protection and page indicator dots), plus haptic feedback, hold-to-repeat volume buttons, Wake Lock, Fullscreen mode, and Dark / Liquid Glass themes.
- **Fullscreen GoXLR-Style Vertical Audio Fader Console + Integrated Now Playing:** Tap the **Mixer (`Sliders %`)** button on your phone/tablet to open a full-height vertical fader console — drag smooth vertical touch faders for **Master Speaker**, **Mic LIVE/MUTED Pad**, and **every active Windows audio app** (Spotify, Discord, Chrome, OBS, Games) with real `.exe` icons, paired with an integrated **Now Playing Console Card** (dedicated card in Portrait, sleek inline console pill in Landscape)!
- **Live Now Playing Media Bar (Spotify / YouTube / Chrome / Apple Music / VLC):** Native Windows SMTC media readout (zero login or API keys required) featuring **Album Art with subtle ambient cover glow, animated live equalizer bars, Track Title, Artist, Source App badge, and glitch-free Prev / Play-Pause / Next controls** (with 6s track-transition hysteresis so rapid skipping never flickers) across **Mobile Remote**, **Overlay HUD**, and **Desktop Studio**!
- **Real-Time Sync & Live Indicators:** Desktop TopBar (`● Mobile · 1`), Deck Chassis, Overlay HUD (`📱 1`), System Tray, and Toast notifications show live connected phone counts. Protected by a local 8-character **Pairing PIN** with **0% cloud dependency** and **0% CPU when disabled**.
- **Mobile-Only Mode (`KB ON` / `KB OFF` — Pause Keyboard While Connected):** Dedicated 1-click button right in the **Desktop TopBar** (appears next to `● Mobile · 1` when a phone connects), **Phone Header (`KB ON / KB OFF`)**, **Settings → Mobile Remote**, or **System Tray** — disables physical PC keyboard shortcuts while a phone is connected so accidental Numpad presses never trigger actions, and automatically resumes your keyboard when the phone disconnects.
- **Unified Master ON/OFF Control:** Turning NumDeck **OFF** (`⏻ OFF` from Desktop, Overlay HUD, System Tray, or Phone header / `NUM` key) cleanly pauses actions across **Keyboard, Overlay HUD, and Mobile** (dimming inactive tiles so nothing fires accidentally), distinct from `KB OFF` which only pauses the physical PC keyboard.

<div align="center">
<table>
  <tr>
    <td align="center" valign="bottom">
      <b>Mobile Portrait (4×5 Numpad)</b><br /><br />
      <img src="docs/images/mobile-ui-portrait.png" alt="NumDeck Mobile Touch Deck — Portrait 4x5 Layout" width="215" />
    </td>
    <td align="center" valign="bottom">
      <b>Mobile Landscape (6×3 Stream Deck XL)</b><br /><br />
      <img src="docs/images/mobile-ui-landscape.png" alt="NumDeck Mobile Touch Deck — Landscape 6x3 XL Layout" width="540" />
    </td>
  </tr>
</table>
</div>

<div align="center">
<table>
  <tr>
    <td align="center" valign="bottom">
      <b>Audio Fader Console + Now Playing (Portrait)</b><br /><br />
      <img src="docs/images/mobile-fader-portrait.png" alt="NumDeck Mobile GoXLR-style Vertical Audio Fader Console with Integrated Now Playing (Portrait)" width="215" />
    </td>
    <td align="center" valign="bottom">
      <b>Audio Fader Console + Inline Now Playing (Landscape)</b><br /><br />
      <img src="docs/images/mobile-fader-landscape.png" alt="NumDeck Mobile GoXLR-style Vertical Audio Fader Console with Inline Now Playing Pill (Landscape)" width="540" />
    </td>
  </tr>
</table>
</div>

<details>
<summary><b>View Settings → Mobile Remote Screenshots (Wi-Fi QR Pairing &amp; USB Cable Tethering)</b></summary>
<br />
<div align="center">
<table>
  <tr>
    <td align="center">
      <b>Wi-Fi / LAN Mode (QR Pairing &amp; Mobile-Only Toggle)</b><br /><br />
      <img src="docs/images/settings-mobile-wifi.png" alt="Settings — Mobile Remote Wi-Fi QR Code and Mobile-Only Keyboard Pause" width="100%" />
    </td>
    <td align="center">
      <b>USB Cable (Tethering) Mode (Android &amp; iPhone)</b><br /><br />
      <img src="docs/images/settings-mobile-usb.png" alt="Settings — Mobile Remote USB Tethering Guide" width="100%" />
    </td>
  </tr>
</table>
</div>
</details>

---

### 2. Full OBS Studio Suite (29 Commands) & Real-Time Live Status

Native **OBS WebSocket v5** integration with official OBS icons, **1-click `Sync OBS`** auto-discovery (Scenes, Audio Inputs, Scene Items, Filters, Profiles, Scene Collections, and Hotkeys), and **real-time status feedback** across Studio, Overlay HUD, and Mobile Remote:

- **Live Pulsing Badges & Timers:** Real-time `REC 01:25` / `LIVE 05:10` / `PAUSE` elapsed timers directly on keys, Desktop TopBar, and Overlay HUD.
- **Instant Visual States:** Active Program (`LIVE` cyan) and Preview (`PRV` amber) scene highlights, red latched `MUTED` audio source states, and live `ON` / `OFF` / `CAM` indicators for Sources, Filters, Replay Buffer, and Virtual Camera.
- **Adaptive Zero-Overhead Poller:** Pauses completely (`0% CPU`) when minimized in System Tray or when no OBS keys are active.

<div align="center">
  <img src="docs/images/obs-studio-suite.png" alt="Full OBS Studio Action Library and Key Inspector" width="100%" />
</div>

<details>
<summary><b>View Live OBS Status Bar (LIVE &amp; REC Elapsed Timers in Dark Mode)</b></summary>
<br />
<img src="docs/images/obs-live-status.png" alt="OBS Live Status Badge with Real-Time Stream and Record Timers" width="100%" />
</details>

---

### 3. Auto Voice Bridge (Real Mic + Soundboard → Discord & Games) & Local Monitor

Automatically mix your **Real Microphone + Soundboard SFX** (`.mp3`, `.wav`, `.ogg`, `.flac`) into **Discord, Zoom, and in-game voice chat** with **zero VoiceMeeter setup**:

- **1-Click VB-Cable Auto-Installer:** If Windows doesn't have a Virtual Audio Cable yet, click **Auto-Install Virtual Mic (VB-Cable)** right inside NumDeck (automatically downloads the official signed driver from `vb-audio.com`, installs it, and preserves your existing speakers!).
- **Built-in Low-Latency Rust Mic + SFX Bridge:** Mixes your real voice + soundboard clips simultaneously with live **Mic Gain (`40%–200%`)** and a live **Mic Signal Meter**, while **Local Monitor** plays *only* SFX to your headphones (zero voice echo!).
- **Auto-Switch & Crash-Safe Auto-Restore:** Optionally sets the Virtual Mic as Windows Default Mic automatically while ON (so Discord `"Default"` and all Games work immediately) — and **automatically restores your real microphone** when turned OFF or exiting NumDeck!

| App | Microphone / Input Setting | Speaker / Output Setting | Extra Tip |
|---|---|---|---|
| **Discord** | `Windows Default` *(auto)* or `CABLE Output (VB-Audio Virtual Cable)` | Your normal Headset / Speaker *(never pick VB-Cable)* | Set **Noise Suppression (Krisp)** to `Standard` or `None` if music/SFX clips get cut off |
| **Games (Valorant, CS2, FiveM, Roblox, etc.)** | `Default System Device` *(auto)* or `CABLE Output (VB-Audio Virtual Cable)` | Your normal Headset / Speaker | Keep Voice Bridge **ON** before joining voice chat |
| **OBS Studio / Zoom / Meet** | `Default` or `CABLE Output (VB-Audio Virtual Cable)` | Your normal Headset / Speaker | Both your voice + soundboard enter on one clean Mic channel |

<div align="center">
  <img src="docs/images/settings-soundboard.png" alt="Settings — Auto Voice Bridge, 1-Click VB-Cable Setup, and Local Monitor" width="100%" />
</div>

---

### 4. 1-Click Starter Template Gallery

Skip blank-slate configuration with **5 ready-to-use pro profiles** — **OBS Streamer Pro**, **Video Editor (CapCut / Premiere)**, **Discord & Gaming**, **Developer Pro**, and **Designer Studio** — with optional automatic `.exe` profile linking and non-destructive 1-click import (never overwrites your existing keys).

<div align="center">
  <img src="docs/images/settings-templates.png" alt="Settings — 1-Click Starter Template Gallery" width="100%" />
</div>

---

### 5. Responsive Visual Studio Editor — Dark Mode & Liquid Glass Light Mode

Drag actions from the **Action Library**, drop onto any key, drag keys onto each other to swap, or right-click to copy/paste/test. Switch anytime between **Dark**, **Light (Liquid Glass)**, and **System** themes, and between **English (Default)** and **Bahasa Indonesia**.

- **Fully Responsive from Compact (`620×520`) to 4K Monitors:** The Numpad/Function/QWERTY grid, Audio Bar, and Now Playing Bar fluidly scale using CSS Container Queries; the **TopBar** wraps cleanly on narrow windows; the **Action Library** automatically turns into a toggleable slide-over drawer below `1024px`; the **Key Inspector** stacks/expands adaptively and includes a 1-click collapse toggle; and **Settings** displays all 7 tabs cleanly in 2 wrapped rows on compact windows (no horizontal scrolling required).

<details open>
<summary><b>View Light Mode (Liquid Glass) Studio Screenshot</b></summary>
<br />
<img src="docs/images/studio-light-glass.png" alt="NumDeck Wann Studio — Liquid Glass Light Mode" width="100%" />
</details>

---

### 6. Floating Interactive Overlay HUD (Dark Glass & Liquid Glass)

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

### 7. Built-in Per-App Windows Audio Volume Mixer

Click the **Mixer (`Sliders ▾`)** button on the top Audio Bar (in Studio, Overlay HUD, or Mobile Remote) to control Windows Master Output and every active audio app (**Spotify, Discord, Chrome, Steam, Games, etc.**) with their **real `.exe` icons**.

- Clicking any app in the Mixer pins **that app's real icon** directly to the Audio Bar so you always know which audio target is selected.
- Your existing `Vol +`, `Vol -`, and `Mute Spk` Overlay & Numpad buttons automatically follow the pinned app (and display a mini app icon badge) — or press a **Switch Audio Mixer App** deck button to cycle apps without touching your mouse.

<div align="center">
  <img src="docs/images/audio-mixer.png" alt="Built-in Per-App Windows Audio Volume Mixer" width="100%" />
</div>

---

### 8. Multi-Keyboard Picker & Adaptive Trigger Layouts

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
| **`DECK ACTIVE` / `TYPING MODE`** | Master ON/OFF switch for NumDeck across **Keyboard, Overlay HUD, and Mobile** (also toggled by `NumLock` or your custom hotkey). When OFF, action tiles on Overlay & Mobile dim and are locked so nothing triggers accidentally. |
| **Live OBS Status Pill (`LIVE` / `REC`)** | Appears automatically while OBS is streaming or recording, displaying pulsing live elapsed timers. |
| **Profile Dropdown** | Switch between saved layouts (e.g. `Default`, `Coding`, `Streaming`). |
| **Auto-Switch (`Sparkles` / `Pin`)** | Toggle automatic profile switching when linked `.exe` apps gain focus vs manual profile lock. |
| **Manage Profiles (`Sliders`)** | Create, duplicate, delete profiles, link `.exe` triggers, browse the **1-Click Starter Template Gallery**, and import/export `.numdeck-template.json` templates. |
| **Page Tabs (`1`, `2`, `+`, `Trash`)** | Switch between pages inside the active profile, add unlimited pages, or delete the current page. |
| **`HUD: Auto-Peek / Pinned / Off`** | Cycle Overlay HUD display mode: flash briefly on switch (`Auto-Peek`), stay open (`Pinned`), or disable (`Off`). |
| **HUD Minimize (`Minimize2` / `Maximize2`)** | Shrink the Pinned Overlay HUD into a compact floating pill bar or restore full size. |
| **HUD Always on Top (`Pin` / `PinOff`)** | Toggle whether the Overlay floats above all windows (`ON`) or sits behind other active apps (`OFF`). |
| **HUD Click-Through Lock (`Lock` / `LockOpen`)** | Enable/disable mouse click-through so clicks pass straight through the Overlay into apps/games underneath. |
| **Show / Hide Overlay (`Eye` / `EyeOff`)** | 1-click instant Show (`Pinned`) or Hide (`Off`, freeing Overlay RAM). |
| **`● Mobile · N` Pill** | Shows live Mobile Remote status & connected phone count; click to jump directly to **Settings → Mobile Remote**. |
| **`KB ON` / `KB OFF` Button** *(while connected)* | Dedicated 1-click Mobile-Only button that appears in the TopBar whenever a phone is connected to pause/resume physical PC keyboard shortcuts instantly. |
| **`EN` / `ID` (`Globe`)** | 1-click switch between **English (Default)** and **Bahasa Indonesia** (syncs Studio, Overlay, and System Tray). |
| **Theme (`Sun` / `Moon`)** | 1-click toggle between **Dark Mode** and **Liquid Glass Light Mode**. |
| **Settings (`Gear`)** | Open Keyboard Picker, Overlay HUD, OBS WebSocket, **Soundboard & Voice**, **Mobile Remote (Wi-Fi / USB Tethering)**, **Template Gallery**, and General & Backup settings (responsive 2-row tabs on compact windows, sidebar on wide windows). |
| **Action Library Toggle (`PanelRight`)** | Show/hide the Action Library sidebar on desktop, or open the slide-over Action Library drawer on narrow windows (`< 1024px`). |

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
| **Status Dot (Green / Amber / Gray) + `OFF` Pill** | Click to toggle master Deck Mode ON/OFF right from the Overlay. Green = Active, Amber = Active in Mobile-Only (`KB OFF`), Gray + `OFF` pill = Deck OFF (action tiles dimmed & blocked). |
| **Profile / Page Drag Bar + `📱 N`** | Drag to reposition anywhere (multi-monitor supported); displays live connected mobile badge (`📱 N` / `📱 N · KB OFF`) & OBS timers; **hold `Ctrl + Mouse Wheel`** to adjust opacity live. |
| **`Pin` / `PinOff`** | Toggle **Always on Top** ON or OFF (allows Overlay to sit behind active applications). |
| **`Droplet` (Opacity)** | Open inline **Custom Opacity slider (`10%–100%`)** + `25 / 50 / 75 / 100%` quick presets. |
| **`Lock` → `LOCK / UNLOCK`** | Lock Click-Through mode; hover over the top-right `LOCK` badge anytime to reveal `UNLOCK` and click once to unlock directly on the Overlay! |
| **`—` (Minimize)** | Collapse Overlay into a tiny floating pill bar (still shows active Deck status & pinned App Mixer `%`). |
| **`×` (Close Overlay)** | Closes Overlay (`Off`, reclaiming RAM) while NumDeck keeps running in the System Tray. |
| **All 8 Borders & Corners** | Drag any edge or corner freely to resize the Overlay HUD. |

### Mobile Remote Controls (Phone / Tablet PWA)

| Control | Function |
|---|---|
| **Connection Dot (Green / Amber)** | Live WebSocket connection status to your Windows PC (auto-reconnects if signal drops). |
| **Master Power (`⏻ ON` / `⏻ OFF`) & OFF Banner** | Toggle NumDeck ON/OFF across all devices directly from your phone (works in every mode, including `Always On` / `Custom Hotkey`). When OFF, tiles dim & lock with a 1-tap banner to turn back ON. |
| **Profile & Page Selector (`1`, `2`, …) + Swipe** | Switch PC profiles or pages directly from your phone — or **swipe left / right** anywhere on the touch grid to flip pages smoothly. |
| **Live Now Playing Bar** | Shows active song cover, title, artist, source app (Spotify/YouTube/Chrome/etc.), and interactive **Prev / Play-Pause / Next** controls automatically whenever media is playing. |
| **Vertical Audio Fader Console (`Sliders % ▾`)** | Opens the fullscreen GoXLR-style vertical fader console with touch faders & Mute pads for Windows Master Speaker, Microphone, and every active audio app (Spotify, Discord, Chrome, Games). |
| **Keyboard Lock (`KB ON` / `KB OFF`)** | Toggle **Mobile-Only Mode** directly from your phone — pauses physical PC keyboard shortcuts while connected to prevent accidental Numpad presses. |
| **Wake Lock (`Zap`)** | Keeps your phone screen awake while standing on your desk as a dedicated touch deck. |
| **Theme (`Sun` / `Moon`)** | Switch Mobile Deck between **Dark OLED** and **Liquid Glass Light Mode** independently. |
| **Fullscreen (`Maximize`)** | Enters edge-to-edge fullscreen touch mode (or use *Add to Home Screen* for a native app experience). |
| **Disconnect (`LogOut`)** | Unpairs and returns to the Pairing PIN screen. |

### All 26 Built-in Stream Deck Actions (Action Library)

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
| | **Soundboard (SFX)** | Plays local `.mp3` / `.wav` / `.ogg` / `.flac` clips with custom volume, **Virtual Mic / VB-Cable output routing** (so friends in Discord / Game Voice Chat hear SFX), and **synchronized Local Monitor** to your headphones! |
| | **Stop All Sounds** | Immediately silences all active Soundboard clips. |
| **Navigation** | **Folder** | Creates a nested sub-deck folder (the `/` key automatically becomes `← Back`). |
| | **Switch Page** | Jumps to Next, Previous, or a specific Page index. |
| | **Switch Profile** | Jumps directly to another profile. |
| | **Toggle Overlay HUD** | Pins or hides the floating Overlay HUD from any Numpad key. |
| **OBS & Integrations** | **OBS: Switch Scene** | Switch Program Scene, Preview Scene (Studio Mode), Trigger Studio Cut, Toggle Studio Mode, or change Scene Transition & duration — with **live `LIVE` / `PRV` active-scene indicators** on keys! |
| | **OBS: Record / Live Stream** | Toggle/Start/Stop Streaming & Recording, Pause/Resume Recording, Split Recording File (OBS 30+), and drop Chapter Markers — with **real-time pulsing `REC` / `LIVE` / `PAUSE` badges & live elapsed timer** on keys, TopBar, and Overlay HUD! |
| | **OBS: Replay & Virtual Cam** | 1-tap **Save Replay Buffer** highlight clip, Toggle Replay Buffer, or Toggle OBS Virtual Camera — with live `ON` / `CAM` state badges. |
| | **OBS: Audio Mixer & Volume** | Toggle/Force Mute (with **live `MUTED` red latched state** synced from OBS), adjust OBS source volume by `±dB` (**hold-to-repeat**), set exact dB ducking presets (`0 / -6 / -12 / -18 / -30 dB`), or switch Audio Monitoring mode. |
| | **OBS: Source, Filter & Browser** | Toggle/Show/Hide Scene Items (with **live `ON`/`OFF` visibility status**), Toggle/Enable/Disable Filters (**live `ON`/`OFF`**), **Refresh Browser Source** (no-cache for stuck Alerts/Chat), and update Live Text Sources. |
| | **OBS: Studio, Media & Hotkey** | Media Source Play/Pause/Restart/Stop, Source/Scene PNG Screenshot, Switch OBS Profile & Scene Collection, Trigger any OBS/Plugin Hotkey, plus a **Custom OBS WebSocket v5 JSON Request** mode (`CallVendorRequest` for plugins) with 1-click **Sync OBS** live discovery! |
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

Re-measured directly on **Windows 11 (12 logical CPUs)** with all latest features enabled (**Mobile Remote, Live Now Playing SMTC, App Volume Mixer, OBS Suite, Auto Voice Bridge, and Responsive Liquid Glass UI**) across the **entire NumDeck process tree** (`numdeck.exe`, `--hook-bridge`, and all child `msedgewebview2.exe` subprocesses — exact Task Manager totals):

| Mode / Usage Scenario | Processes | Idle CPU | Working Set RAM | Private RAM | Notes |
|---|---:|---:|---:|---:|---|
| **Eco Background Mode (Minimized in System Tray, HUD Off)** | **2** | **`0.05%`** | **`3.94 MB`** | **`9.04 MB`** | All WebView2 UI processes released; keyboard shortcuts remain 100% active |
| **Eco Tray + Mobile Remote Active (1 Phone Connected)** | **2** | **`0.05%`** | **`19.98 MB`** | **`10.82 MB`** | Pure-Rust HTTP/WebSocket Touch Deck + Fader Console + Live Now Playing with zero PC WebView2 UI |
| **Overlay HUD Only (Studio closed to Tray)** | 8 | **`0.00%`** | `336.30 MB` | `194.03 MB` | Compact floating Overlay HUD + Live Audio Bar + Now Playing; Studio renderer freed |
| **Studio Editor Open (HUD Off)** | 8 | **`0.13%`** | `428.53 MB` | `318.94 MB` | Responsive Liquid Glass Studio + Live Audio Mixer & Now Playing; lazy HUD uses `0 MB` |
| **Full Power (Studio + Overlay HUD Pinned + Phone Connected)** | 9 | **`0.47%`** | `467.18 MB` | `294.12 MB` | Studio + Overlay HUD + Mobile WebSocket + Live SMTC Now Playing + WASAPI Mixer all active simultaneously |

**Why it stays lightweight:**
- **Eco System Tray Mode (+ Pure-Rust Mobile Remote):** Closing the Studio window to System Tray tears down WebView2 completely (releasing >95% of RAM) while the Rust daemon + keyboard hook continues running at **~4–9 MB RAM and `0.05%` CPU** — even while serving a live **Mobile Touch Deck + GoXLR Audio Fader Console + Now Playing** to your phone (**~10.8 MB Private RAM, `0.05%` CPU**)!
- **Zero-Repaint Desktop Compositing:** Continuous equalizer animations run strictly on the mobile browser (0% PC CPU), while Desktop Studio & Overlay HUD use crisp static indicators and lightweight blur layers so WebView2 stays near **`0.00%–0.13%` idle CPU**.
- **Lazy Overlay HUD & Adaptive Polling:** The Overlay WebView2 renderer is destroyed when `Off`; OBS live polling and Windows WASAPI/SMTC polling automatically pause while hidden in Tray (unless a Mobile client is actively connected), and Click-Through hover detection blocks with `0 wakeups/sec` whenever unlocked.
- **Compact Installers:** LTO-optimized, stripped Rust release build (`3.54 MB` NSIS installer / `5.32 MB` MSI).

---

## Installation

1. Open the **[`installer/`](./installer/)** folder and download one of the ready-to-use Windows builds:
   - **[`NumDeck_0.1.0_x64-setup.exe`](./installer/NumDeck_0.1.0_x64-setup.exe)** *(3.54 MB — Recommended: fast per-user Windows Setup Wizard, no Admin UAC required)*
   - **[`NumDeck_0.1.0_x64_en-US.msi`](./installer/NumDeck_0.1.0_x64_en-US.msi)** *(5.32 MB — Standard Windows MSI package)*
   - **[`NumDeck_0.1.0_x64-portable.exe`](./installer/NumDeck_0.1.0_x64-portable.exe)** *(13.01 MB — Standalone portable executable, no installation required)*
   - *(Optional)* Verify file integrity with **[`SHA256SUMS.txt`](./installer/SHA256SUMS.txt)**.
2. Click **Download raw file** on GitHub, run the installer (or portable `.exe`), and launch **NumDeck Wann**.
3. User settings & icons are stored locally in:
   - `%APPDATA%\NumDeck\config.json`
   - `%APPDATA%\NumDeck\icons\`

> **Competitive Anti-Cheat Safety Note:** NumDeck does **not** inject DLLs, read/write game memory, or install kernel drivers. Using Audio Mixer, Mic Mute, Media, OBS, Mobile Remote, and Soundboard does not send game inputs. However, avoid binding gameplay macros (`Hotkey` / `Multi-Action` / `Repeat on hold`) in competitive online games, and for strict kernel anti-cheats (such as Riot Vanguard or FACEIT), quit NumDeck from **System Tray → Quit NumDeck** before launching the game.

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

# Typecheck & run automated Rust tests (43 tests)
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
