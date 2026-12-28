use crate::actions::audio::AudioAppSession;
use crate::actions::media_session::NowPlayingInfo;
use crate::actions::obs::ObsLiveStatus;
use crate::companion::MobileRuntimeStatus;
use crate::config::schema::*;
use crate::hook::numpad::{map_vk_to_numpad, pack_custom_hotkey};
use serde::Serialize;
use std::collections::HashMap;
use std::sync::atomic::{AtomicBool, AtomicU32, AtomicU64, AtomicU8, Ordering};
use std::sync::{Arc, RwLock};
use tokio::sync::Notify;

#[derive(Debug, Clone, Default)]
pub struct TargetDeviceFilter {
    pub device_id: Option<String>,
    pub vid_pid: Option<String>,
}

const CUSTOM_TRIGGER_ACTIVE_BIT: u64 = 1u64 << 63;

pub fn pack_custom_trigger(trigger: &CustomTriggerKey) -> u64 {
    if trigger.vk == 0 {
        return 0;
    }
    let ext = if trigger.extended { 1u64 << 16 } else { 0 };
    let scan = ((trigger.scan & 0xFFFF) as u64) << 17;
    CUSTOM_TRIGGER_ACTIVE_BIT | ((trigger.vk & 0xFFFF) as u64) | ext | scan
}

pub fn unpack_custom_trigger(packed: u64) -> Option<(u32, bool, u32)> {
    if (packed & CUSTOM_TRIGGER_ACTIVE_BIT) == 0 {
        return None;
    }
    let vk = (packed & 0xFFFF) as u32;
    let extended = ((packed >> 16) & 1) != 0;
    let scan = ((packed >> 17) & 0xFFFF) as u32;
    Some((vk, extended, scan))
}

#[derive(Debug, Clone)]
pub struct RuntimeNav {
    pub active_profile_id: String,
    pub manual_profile_override: bool,
    pub active_page_index: usize,
    pub folder_stack: Vec<String>,
    pub active_foreground_exe: Option<String>,
    pub mic_muted: bool,
    pub speaker_muted: bool,
    pub speaker_volume: u8,
    pub selected_audio_app: Option<String>,
    pub audio_sessions: Vec<AudioAppSession>,
    pub now_playing: Option<NowPlayingInfo>,
    pub obs_status: ObsLiveStatus,
    pub mobile_status: MobileRuntimeStatus,
}

#[derive(Debug, Clone, Serialize)]
pub struct FolderBreadcrumb {
    pub id: String,
    pub name: String,
}

#[derive(Debug, Clone, Serialize)]
pub struct FrontendStateSnapshot {
    pub config: AppConfig,
    pub deck_active: bool,
    pub numlock_on: bool,
    pub active_profile_id: String,
    pub manual_profile_override: bool,
    pub active_page_index: usize,
    pub folder_breadcrumbs: Vec<FolderBreadcrumb>,
    pub active_foreground_exe: Option<String>,
    pub mic_muted: bool,
    pub speaker_muted: bool,
    pub speaker_volume: u8,
    pub selected_audio_app: Option<String>,
    pub audio_sessions: Vec<AudioAppSession>,
    pub now_playing: Option<NowPlayingInfo>,
    pub obs_status: ObsLiveStatus,
    pub mobile_status: MobileRuntimeStatus,
    pub keyboard_paused_by_mobile: bool,
}

pub struct AppState {
    pub config: RwLock<AppConfig>,
    pub runtime: RwLock<RuntimeNav>,
    pub target_device_filter: RwLock<TargetDeviceFilter>,
    pub obs_refresh_notify: Arc<Notify>,

    // Lock-free atomic state read directly inside WH_KEYBOARD_LL and WM_INPUT callbacks
    pub deck_active: AtomicBool,
    pub mobile_keyboard_paused: AtomicBool,
    pub numlock_on: AtomicBool,
    pub manual_deck_override: AtomicBool,
    pub recording_hotkey: AtomicBool,
    pub detecting_keyboard: AtomicBool,
    pub recording_trigger: AtomicBool,
    pub suppress_unbound: AtomicBool,
    pub toggle_mode: AtomicU8,
    pub keyboard_mode: AtomicU8,
    pub dedicated_ignore_numlock: AtomicBool,
    pub custom_hotkey_packed: AtomicU64,
    pub custom_triggers_enabled: AtomicBool,
    pub custom_trigger_packed: [AtomicU64; 17],
    pub bound_mask: AtomicU32,
    pub pressed_mask: AtomicU32,
    pub last_key_time: [AtomicU32; 17],
}

impl AppState {
    pub fn new(config: AppConfig, initial_numlock_on: bool) -> Self {
        let active_profile_id = config.default_profile_id.clone();
        let initial_active = if config.settings.keyboard.mode == KeyboardInputMode::SpecificDevice
            && config.settings.keyboard.dedicated_ignore_numlock
        {
            true
        } else {
            match config.settings.toggle_mode {
                ToggleMode::NumLockOff => !initial_numlock_on,
                ToggleMode::NumLockOn => initial_numlock_on,
                ToggleMode::CustomHotkey | ToggleMode::AlwaysOn => true,
            }
        };
        let state = Self {
            runtime: RwLock::new(RuntimeNav {
                active_profile_id,
                manual_profile_override: false,
                active_page_index: 0,
                folder_stack: Vec::new(),
                active_foreground_exe: None,
                mic_muted: false,
                speaker_muted: false,
                speaker_volume: 50,
                selected_audio_app: None,
                audio_sessions: Vec::new(),
                now_playing: None,
                obs_status: ObsLiveStatus::default(),
                mobile_status: MobileRuntimeStatus::default(),
            }),
            target_device_filter: RwLock::new(TargetDeviceFilter {
                device_id: config.settings.keyboard.target_device_id.clone(),
                vid_pid: config.settings.keyboard.target_vid_pid.clone(),
            }),
            obs_refresh_notify: Arc::new(Notify::new()),
            deck_active: AtomicBool::new(initial_active),
            mobile_keyboard_paused: AtomicBool::new(false),
            numlock_on: AtomicBool::new(initial_numlock_on),
            manual_deck_override: AtomicBool::new(false),
            recording_hotkey: AtomicBool::new(false),
            detecting_keyboard: AtomicBool::new(false),
            recording_trigger: AtomicBool::new(false),
            suppress_unbound: AtomicBool::new(config.settings.suppress_unbound_keys),
            toggle_mode: AtomicU8::new(config.settings.toggle_mode.to_u8()),
            keyboard_mode: AtomicU8::new(config.settings.keyboard.mode.to_u8()),
            dedicated_ignore_numlock: AtomicBool::new(
                config.settings.keyboard.dedicated_ignore_numlock,
            ),
            custom_hotkey_packed: AtomicU64::new(pack_custom_hotkey(
                &config.settings.custom_toggle_hotkey,
            )),
            custom_triggers_enabled: AtomicBool::new(false),
            custom_trigger_packed: std::array::from_fn(|_| AtomicU64::new(0)),
            bound_mask: AtomicU32::new(0),
            pressed_mask: AtomicU32::new(0),
            last_key_time: std::array::from_fn(|_| AtomicU32::new(0)),
            config: RwLock::new(config),
        };
        state.sync_atomics_from_config();
        state
    }

    /// Maps an incoming physical key `(vk, is_extended)` to a NumDeck slot, honoring any
    /// user-configured custom trigger keys (for non-Numpad / 2nd keyboards) while falling
    /// back cleanly to standard 17-key Numpad mapping.
    pub fn resolve_physical_trigger(&self, vk: u32, is_extended: bool) -> Option<NumpadKey> {
        if !self.custom_triggers_enabled.load(Ordering::Relaxed) {
            return map_vk_to_numpad(vk, is_extended);
        }

        // First check explicit custom trigger slots
        for key in NumpadKey::ALL {
            let idx = key.bit_index() as usize;
            let packed = self.custom_trigger_packed[idx].load(Ordering::Relaxed);
            if let Some((slot_vk, slot_ext, _scan)) = unpack_custom_trigger(packed) {
                if slot_vk == vk && slot_ext == is_extended {
                    return Some(key);
                }
            }
        }

        // Fallback to standard Numpad mapping ONLY for slots that were NOT remapped away
        if let Some(nk) = map_vk_to_numpad(vk, is_extended) {
            let idx = nk.bit_index() as usize;
            if self.custom_trigger_packed[idx].load(Ordering::Relaxed) == 0 {
                return Some(nk);
            }
        }

        None
    }

    /// Returns true if NumLock is currently free (not reserved as Deck toggle key), meaning
    /// slot `NumpadKey::NumLock` can be used as a regular 17th shortcut button.
    pub fn is_numlock_slot_free(&self) -> bool {
        let mode = ToggleMode::from_u8(self.toggle_mode.load(Ordering::Relaxed));
        let kb_mode = KeyboardInputMode::from_u8(self.keyboard_mode.load(Ordering::Relaxed));
        if matches!(mode, ToggleMode::CustomHotkey | ToggleMode::AlwaysOn) {
            return true;
        }
        if kb_mode == KeyboardInputMode::SpecificDevice
            && self.dedicated_ignore_numlock.load(Ordering::Relaxed)
        {
            return true;
        }
        self.custom_trigger_packed[NumpadKey::NumLock.bit_index() as usize]
            .load(Ordering::Relaxed)
            != 0
    }

    /// Returns whether an interactive (Overlay HUD or Mobile Touch) press on `key` is allowed
    /// to execute. Action keys are strictly blocked when master Deck Mode (`deck_active`) is OFF,
    /// while the reserved `NumLock` toggle slot remains clickable to turn Deck back ON.
    pub fn should_execute_interactive_key(&self, key: NumpadKey) -> bool {
        if key == NumpadKey::NumLock && !self.is_numlock_slot_free() {
            return true;
        }
        self.deck_active.load(Ordering::Relaxed)
    }

    pub fn sync_atomics_from_config(&self) {
        if let Ok(cfg) = self.config.read() {
            self.suppress_unbound
                .store(cfg.settings.suppress_unbound_keys, Ordering::Relaxed);
            self.toggle_mode
                .store(cfg.settings.toggle_mode.to_u8(), Ordering::Relaxed);
            self.keyboard_mode
                .store(cfg.settings.keyboard.mode.to_u8(), Ordering::Relaxed);
            self.dedicated_ignore_numlock.store(
                cfg.settings.keyboard.dedicated_ignore_numlock,
                Ordering::Relaxed,
            );
            self.custom_hotkey_packed.store(
                pack_custom_hotkey(&cfg.settings.custom_toggle_hotkey),
                Ordering::Relaxed,
            );

            // Sync target keyboard device filter for Raw Input thread
            if let Ok(mut filter) = self.target_device_filter.write() {
                filter.device_id = cfg.settings.keyboard.target_device_id.clone();
                filter.vid_pid = cfg.settings.keyboard.target_vid_pid.clone();
            }

            // Sync lock-free custom trigger table
            let mut any_custom = false;
            for key in NumpadKey::ALL {
                let idx = key.bit_index() as usize;
                let packed = cfg
                    .settings
                    .keyboard
                    .custom_triggers
                    .get(&key)
                    .map(pack_custom_trigger)
                    .unwrap_or(0);
                if packed != 0 {
                    any_custom = true;
                }
                self.custom_trigger_packed[idx].store(packed, Ordering::Relaxed);
            }
            self.custom_triggers_enabled
                .store(any_custom, Ordering::Relaxed);

            let nl = self.numlock_on.load(Ordering::Relaxed);
            if cfg.settings.keyboard.mode == KeyboardInputMode::SpecificDevice
                && cfg.settings.keyboard.dedicated_ignore_numlock
            {
                if !self.manual_deck_override.load(Ordering::Relaxed) {
                    self.deck_active.store(true, Ordering::Relaxed);
                }
            } else if !self.manual_deck_override.load(Ordering::Relaxed) {
                match cfg.settings.toggle_mode {
                    ToggleMode::NumLockOff => {
                        self.deck_active.store(!nl, Ordering::Relaxed);
                    }
                    ToggleMode::NumLockOn => {
                        self.deck_active.store(nl, Ordering::Relaxed);
                    }
                    ToggleMode::AlwaysOn => {
                        self.deck_active.store(true, Ordering::Relaxed);
                    }
                    ToggleMode::CustomHotkey => {}
                }
            }
        }
        self.pressed_mask.store(0, Ordering::Relaxed);
        self.refresh_mobile_keyboard_pause();
        self.refresh_bound_mask();
    }

    /// Recomputes lock-free `mobile_keyboard_paused` based on `mobile.enabled`,
    /// `mobile.disable_keyboard_when_connected`, and active connected mobile client count.
    pub fn refresh_mobile_keyboard_pause(&self) -> bool {
        let opt_enabled = self
            .config
            .read()
            .map(|c| c.settings.mobile.enabled && c.settings.mobile.disable_keyboard_when_connected)
            .unwrap_or(false);
        let connected = self
            .runtime
            .read()
            .map(|rt| rt.mobile_status.running && rt.mobile_status.connected_clients > 0)
            .unwrap_or(false);
        let paused = opt_enabled && connected;
        let prev = self.mobile_keyboard_paused.swap(paused, Ordering::AcqRel);
        if paused && !prev {
            self.pressed_mask.store(0, Ordering::Relaxed);
        }
        paused
    }

    pub fn refresh_bound_mask(&self) {
        let mut mask = 0u32;
        if let (Ok(cfg), Ok(rt)) = (self.config.read(), self.runtime.read()) {
            if let Some(bindings) = Self::current_bindings_ref(&cfg, &rt) {
                for (key, binding) in bindings {
                    if !matches!(binding.action, Action::None) {
                        mask |= key.bit_mask();
                    }
                }
            }
            // When inside a folder, NumpadKey::Divide is always bound as FolderBack
            if !rt.folder_stack.is_empty() {
                mask |= NumpadKey::Divide.bit_mask();
            }
        }
        self.bound_mask.store(mask, Ordering::Relaxed);
    }

    fn current_bindings_ref<'a>(
        cfg: &'a AppConfig,
        rt: &RuntimeNav,
    ) -> Option<&'a HashMap<NumpadKey, KeyBinding>> {
        let profile = cfg
            .profiles
            .iter()
            .find(|p| p.id == rt.active_profile_id)
            .or_else(|| cfg.profiles.first())?;
        if let Some(folder_id) = rt.folder_stack.last() {
            if let Some(folder) = profile.folders.get(folder_id) {
                return Some(&folder.bindings);
            }
        }
        let page_idx = rt
            .active_page_index
            .min(profile.pages.len().saturating_sub(1));
        profile.pages.get(page_idx).map(|p| &p.bindings)
    }

    pub fn resolve_key_binding(&self, key: NumpadKey) -> Option<KeyBinding> {
        let cfg = self.config.read().ok()?;
        let rt = self.runtime.read().ok()?;

        // Auto-Back key on Numpad '/' whenever inside a folder
        if !rt.folder_stack.is_empty() && key == NumpadKey::Divide {
            let back_label = if cfg.settings.language.eq_ignore_ascii_case("id") {
                "Kembali"
            } else {
                "Back"
            };
            return Some(KeyBinding {
                label: back_label.into(),
                show_label: true,
                icon: KeyIcon::Lucide {
                    name: "CornerUpLeft".into(),
                },
                bg_color: "#222634".into(),
                accent_color: "#fbbf24".into(),
                text_color: "#fef3c7".into(),
                action: Action::FolderBack,
                repeat_on_hold: false,
            });
        }

        Self::current_bindings_ref(&cfg, &rt)?.get(&key).cloned()
    }

    pub fn build_snapshot(&self) -> FrontendStateSnapshot {
        let cfg = self.config.read().unwrap().clone();
        let rt = self.runtime.read().unwrap().clone();

        let mut breadcrumbs = Vec::new();
        if let Some(profile) = cfg
            .profiles
            .iter()
            .find(|p| p.id == rt.active_profile_id)
            .or_else(|| cfg.profiles.first())
        {
            for fid in &rt.folder_stack {
                let name = profile
                    .folders
                    .get(fid)
                    .map(|f| f.name.clone())
                    .unwrap_or_else(|| "Folder".into());
                breadcrumbs.push(FolderBreadcrumb {
                    id: fid.clone(),
                    name,
                });
            }
        }

        FrontendStateSnapshot {
            config: cfg,
            deck_active: self.deck_active.load(Ordering::Relaxed),
            numlock_on: self.numlock_on.load(Ordering::Relaxed),
            active_profile_id: rt.active_profile_id,
            manual_profile_override: rt.manual_profile_override,
            active_page_index: rt.active_page_index,
            folder_breadcrumbs: breadcrumbs,
            active_foreground_exe: rt.active_foreground_exe,
            mic_muted: rt.mic_muted,
            speaker_muted: rt.speaker_muted,
            speaker_volume: rt.speaker_volume,
            selected_audio_app: rt.selected_audio_app,
            audio_sessions: rt.audio_sessions,
            now_playing: rt.now_playing,
            obs_status: rt.obs_status,
            mobile_status: rt.mobile_status,
            keyboard_paused_by_mobile: self.mobile_keyboard_paused.load(Ordering::Relaxed),
        }
    }

    /// Returns true if the active profile changed due to foreground app auto-switch.
    pub fn handle_foreground_exe(&self, exe_lower: String) -> bool {
        let (target_profile_id, changed) = {
            let cfg = match self.config.read() {
                Ok(c) => c,
                Err(_) => return false,
            };
            let mut rt = match self.runtime.write() {
                Ok(r) => r,
                Err(_) => return false,
            };

            rt.active_foreground_exe = Some(exe_lower.clone());

            // Don't auto-switch when user focused NumDeck Studio itself
            if exe_lower == "numdeck.exe" {
                return false;
            }
            if rt.manual_profile_override {
                return false;
            }

            let matched = cfg.profiles.iter().find(|p| {
                p.linked_apps
                    .iter()
                    .any(|app| app.trim().eq_ignore_ascii_case(&exe_lower))
            });

            let next_id = matched
                .map(|p| p.id.clone())
                .unwrap_or_else(|| cfg.default_profile_id.clone());

            if next_id != rt.active_profile_id {
                rt.active_profile_id = next_id.clone();
                rt.active_page_index = 0;
                rt.folder_stack.clear();
                (next_id, true)
            } else {
                (next_id, false)
            }
        };
        let _ = target_profile_id;
        if changed {
            self.refresh_bound_mask();
        }
        changed
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::config::default_starter_config;
    use crate::hook::numpad::{VK_F1, VK_NUMPAD7, VK_NUMPAD8};

    #[test]
    fn custom_trigger_remaps_slot_and_preserves_unmapped_numpad_slots() {
        let mut cfg = default_starter_config();
        cfg.settings.keyboard.custom_triggers.insert(
            NumpadKey::Num7,
            CustomTriggerKey {
                vk: 'Q' as u32,
                scan: 0x10,
                extended: false,
                label: "Q".into(),
            },
        );
        cfg.settings.keyboard.custom_triggers.insert(
            NumpadKey::NumLock,
            CustomTriggerKey {
                vk: VK_F1,
                scan: 0x3B,
                extended: false,
                label: "F1".into(),
            },
        );

        let state = AppState::new(cfg, true);
        // Remapped slots trigger on their custom physical keys
        assert_eq!(state.resolve_physical_trigger('Q' as u32, false), Some(NumpadKey::Num7));
        assert_eq!(state.resolve_physical_trigger(VK_F1, false), Some(NumpadKey::NumLock));
        // Overridden Num7 no longer fires on physical Numpad 7
        assert_eq!(state.resolve_physical_trigger(VK_NUMPAD7, false), None);
        // Unmapped Num8 still fires on physical Numpad 8
        assert_eq!(state.resolve_physical_trigger(VK_NUMPAD8, false), Some(NumpadKey::Num8));
        // NumLock slot is free when remapped
        assert!(state.is_numlock_slot_free());
    }

    #[test]
    fn always_on_and_dedicated_keyboard_unlock_numlock_and_start_active() {
        let mut cfg = default_starter_config();
        cfg.settings.toggle_mode = ToggleMode::AlwaysOn;
        let state = AppState::new(cfg, true); // NumLock ON
        assert!(state.deck_active.load(Ordering::Relaxed));
        assert!(state.is_numlock_slot_free());

        let mut cfg2 = default_starter_config();
        cfg2.settings.toggle_mode = ToggleMode::NumLockOff;
        cfg2.settings.keyboard.mode = KeyboardInputMode::SpecificDevice;
        cfg2.settings.keyboard.dedicated_ignore_numlock = true;
        let state2 = AppState::new(cfg2, true); // NumLock ON on main KB
        assert!(state2.deck_active.load(Ordering::Relaxed));
        assert!(state2.is_numlock_slot_free());
    }

    #[test]
    fn mobile_only_mode_pauses_keyboard_only_while_phone_connected() {
        let mut cfg = default_starter_config();
        cfg.settings.mobile.enabled = true;
        cfg.settings.mobile.disable_keyboard_when_connected = true;
        let state = AppState::new(cfg, false);

        // No phone connected yet -> keyboard NOT paused
        assert!(!state.refresh_mobile_keyboard_pause());
        assert!(!state.build_snapshot().keyboard_paused_by_mobile);

        // Phone connects -> keyboard paused, deck_active stays preserved
        {
            let mut rt = state.runtime.write().unwrap();
            rt.mobile_status.running = true;
            rt.mobile_status.connected_clients = 1;
        }
        assert!(state.refresh_mobile_keyboard_pause());
        assert!(state.mobile_keyboard_paused.load(Ordering::Relaxed));
        assert!(state.build_snapshot().keyboard_paused_by_mobile);
        assert!(state.deck_active.load(Ordering::Relaxed));

        // Disabling the option while phone is still connected -> keyboard immediately resumes
        {
            let mut c = state.config.write().unwrap();
            c.settings.mobile.disable_keyboard_when_connected = false;
        }
        assert!(!state.refresh_mobile_keyboard_pause());
        assert!(!state.build_snapshot().keyboard_paused_by_mobile);

        // Re-enable option, then disconnect phone -> keyboard resumes automatically
        {
            let mut c = state.config.write().unwrap();
            c.settings.mobile.disable_keyboard_when_connected = true;
        }
        assert!(state.refresh_mobile_keyboard_pause());
        {
            let mut rt = state.runtime.write().unwrap();
            rt.mobile_status.connected_clients = 0;
        }
        assert!(!state.refresh_mobile_keyboard_pause());
        assert!(!state.mobile_keyboard_paused.load(Ordering::Relaxed));
    }

    #[test]
    fn deck_off_blocks_interactive_overlay_and_mobile_keys_except_numlock_toggle() {
        let mut cfg = default_starter_config();
        cfg.settings.toggle_mode = ToggleMode::NumLockOff;
        // NumLock ON -> deck_active starts false (OFF)
        let state = AppState::new(cfg, true);
        assert!(!state.deck_active.load(Ordering::Relaxed));
        // Regular action keys blocked on Mobile & Overlay when Deck is OFF
        assert!(!state.should_execute_interactive_key(NumpadKey::Num5));
        assert!(!state.should_execute_interactive_key(NumpadKey::Add));
        // Reserved NumLock toggle key remains enabled to turn Deck back ON
        assert!(state.should_execute_interactive_key(NumpadKey::NumLock));

        // Turn Deck ON -> all keys allowed
        state.deck_active.store(true, Ordering::Relaxed);
        assert!(state.should_execute_interactive_key(NumpadKey::Num5));
        assert!(state.should_execute_interactive_key(NumpadKey::Add));

        // Even with Mobile-Only keyboard pause active, Deck ON still allows interactive Mobile/Overlay
        {
            let mut c = state.config.write().unwrap();
            c.settings.mobile.enabled = true;
            c.settings.mobile.disable_keyboard_when_connected = true;
            let mut rt = state.runtime.write().unwrap();
            rt.mobile_status.running = true;
            rt.mobile_status.connected_clients = 1;
        }
        assert!(state.refresh_mobile_keyboard_pause());
        assert!(state.should_execute_interactive_key(NumpadKey::Num5));

        // Turning Master Deck OFF blocks Mobile/Overlay even in AlwaysOn mode!
        {
            let mut c = state.config.write().unwrap();
            c.settings.toggle_mode = ToggleMode::AlwaysOn;
        }
        state.sync_atomics_from_config();
        state.deck_active.store(false, Ordering::Relaxed);
        assert!(!state.should_execute_interactive_key(NumpadKey::NumLock));
        assert!(!state.should_execute_interactive_key(NumpadKey::Num5));
    }
}
