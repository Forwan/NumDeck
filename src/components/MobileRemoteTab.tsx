import {
  Check,
  Copy,
  ExternalLink,
  Info,
  KeyboardOff,
  KeyRound,
  RefreshCw,
  Shield,
  Smartphone,
  Usb,
  Wifi,
} from "lucide-react";
import QRCode from "qrcode";
import { useCallback, useEffect, useMemo, useState } from "react";
import { formatPairingToken } from "../lib/mobileAuth";
import { tauriApi } from "../lib/tauriApi";
import type { Lang, MobileRuntimeStatus, MobileSettings } from "../types/deck";

interface MobileRemoteTabProps {
  settings: MobileSettings;
  runtimeStatus?: MobileRuntimeStatus;
  lang: Lang;
  onUpdate: (patch: Partial<MobileSettings>) => void;
  onApplySnapshot: (snap: import("../types/deck").FrontendStateSnapshot) => void;
  onToast: (kind: "info" | "success" | "error", message: string) => void;
}

export function MobileRemoteTab({
  settings,
  runtimeStatus,
  lang,
  onUpdate,
  onApplySnapshot,
  onToast,
}: MobileRemoteTabProps) {
  const [qrDataUrl, setQrDataUrl] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [rotatingToken, setRotatingToken] = useState(false);
  const [openingFirewall, setOpeningFirewall] = useState(false);
  const [portDraft, setPortDraft] = useState<number>(settings.port || 8765);

  const ips = runtimeStatus?.ips ?? [];
  const usbAdapters = useMemo(() => ips.filter((i) => i.is_usb_tether), [ips]);
  const lanAdapters = useMemo(() => ips.filter((i) => !i.is_usb_tether), [ips]);

  const preferredIsUsb = Boolean(
    settings.preferred_ip && usbAdapters.some((u) => u.ip === settings.preferred_ip)
  );
  const [connMode, setConnMode] = useState<"wifi" | "usb">(preferredIsUsb ? "usb" : "wifi");

  useEffect(() => {
    setPortDraft(settings.port || 8765);
  }, [settings.port]);

  const refreshStatus = useCallback(async () => {
    setRefreshing(true);
    try {
      await tauriApi.getMobileStatus();
    } catch {
      // ignore
    } finally {
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    refreshStatus();
  }, [refreshStatus]);

  const selectConnectionMode = (mode: "wifi" | "usb") => {
    setConnMode(mode);
    if (mode === "usb") {
      if (usbAdapters.length > 0) {
        onUpdate({ preferred_ip: usbAdapters[0].ip });
      }
      refreshStatus();
    } else {
      if (preferredIsUsb) {
        onUpdate({ preferred_ip: null });
      }
    }
  };

  const activeIp = useMemo(() => {
    if (connMode === "usb") {
      if (settings.preferred_ip && usbAdapters.some((u) => u.ip === settings.preferred_ip)) {
        return settings.preferred_ip;
      }
      if (usbAdapters.length > 0) {
        return usbAdapters[0].ip;
      }
    }
    if (settings.preferred_ip && ips.some((item) => item.ip === settings.preferred_ip)) {
      return settings.preferred_ip;
    }
    return (connMode === "wifi" ? lanAdapters[0]?.ip : undefined) ?? ips[0]?.ip ?? "127.0.0.1";
  }, [connMode, ips, lanAdapters, settings.preferred_ip, usbAdapters]);

  const effectivePort = runtimeStatus?.running
    ? runtimeStatus.port
    : settings.port || 8765;

  const pairUrl = useMemo(() => {
    const cleanTok = settings.token.replace(/[^a-zA-Z0-9]/g, "").toUpperCase();
    return `http://${activeIp}:${effectivePort}/?window=mobile&token=${encodeURIComponent(cleanTok)}`;
  }, [activeIp, effectivePort, settings.token]);

  useEffect(() => {
    let cancelled = false;
    if (!settings.enabled || !pairUrl || (connMode === "usb" && usbAdapters.length === 0)) {
      setQrDataUrl(null);
      return;
    }
    QRCode.toDataURL(pairUrl, {
      width: 220,
      margin: 1,
      errorCorrectionLevel: "M",
      color: { dark: "#0f172a", light: "#ffffff" },
    })
      .then((url) => {
        if (!cancelled) setQrDataUrl(url);
      })
      .catch(() => {
        if (!cancelled) setQrDataUrl(null);
      });
    return () => {
      cancelled = true;
    };
  }, [pairUrl, settings.enabled, connMode, usbAdapters.length]);

  const handleCopyUrl = async () => {
    try {
      await navigator.clipboard.writeText(pairUrl);
      setCopied(true);
      onToast(
        "success",
        lang === "en" ? "Mobile URL copied!" : "Link Mobile berhasil disalin!"
      );
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      onToast("error", "Clipboard write failed");
    }
  };

  const handleRegenerateToken = async () => {
    setRotatingToken(true);
    try {
      const next = await tauriApi.regenerateMobileToken();
      onApplySnapshot(next);
      onToast(
        "success",
        lang === "en"
          ? "New pairing code generated (old mobile sessions disconnected)"
          : "Kode pairing baru dibuat (sesi HP lama otomatis diputus)"
      );
    } catch (err) {
      onToast("error", String(err));
    } finally {
      setRotatingToken(false);
    }
  };

  const handleApplyPort = () => {
    const clamped = Math.max(1024, Math.min(65535, Math.round(portDraft) || 8765));
    setPortDraft(clamped);
    if (clamped !== settings.port) {
      onUpdate({ port: clamped });
      onToast(
        "info",
        lang === "en"
          ? `Mobile server port set to ${clamped}`
          : `Port server mobile diubah ke ${clamped}`
      );
    }
  };

  const handleFirewallRule = async () => {
    setOpeningFirewall(true);
    try {
      const p = await tauriApi.openMobileFirewall();
      onToast(
        "success",
        lang === "en"
          ? `Windows Firewall rule requested for TCP port ${p}`
          : `Aturan Windows Firewall untuk port TCP ${p} berhasil diajukan`
      );
    } catch (err) {
      onToast("error", String(err));
    } finally {
      setOpeningFirewall(false);
    }
  };

  const isRunning = Boolean(runtimeStatus?.running);
  const connectedClients = runtimeStatus?.connected_clients ?? 0;

  return (
    <div className="space-y-3.5">
      {/* Master Enable Card */}
      <div className="rounded-xl border border-sky-500/30 bg-sky-500/[0.06] p-3.5">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-2.5">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-sky-500/35 bg-[#141722] text-sky-400">
              <Smartphone size={18} />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-semibold text-zinc-100">
                  {lang === "en"
                    ? "Mobile Remote (Wi-Fi / USB Touch Deck)"
                    : "Mobile Remote (Stream Deck HP via Wi-Fi / USB)"}
                </span>
                <span
                  className={`rounded-full border px-2 py-0.5 font-mono text-[10px] font-bold ${
                    isRunning
                      ? "border-emerald-500/45 bg-emerald-500/15 text-emerald-300"
                      : "border-white/10 bg-white/5 text-zinc-400"
                  }`}
                >
                  {isRunning
                    ? connectedClients > 0
                      ? lang === "en"
                        ? `ONLINE · ${connectedClients} connected`
                        : `AKTIF · ${connectedClients} HP tersambung`
                      : lang === "en"
                      ? "ONLINE · Waiting for phone"
                      : "AKTIF · Menunggu HP"
                    : lang === "en"
                    ? "OFF"
                    : "NONAKTIF"}
                </span>
              </div>
              <p className="mt-0.5 text-[11px] text-zinc-400">
                {lang === "en"
                  ? "Use any Android, iPhone, or tablet over Wi-Fi OR a direct USB cable (USB Tethering) as a fullscreen touch Stream Deck — 0% CPU when turned off."
                  : "Ubah HP Android, iPhone, atau tablet lewat Wi-Fi ATAU kabel USB langsung (USB Tethering) jadi Stream Deck layar sentuh — 0% CPU saat dimatikan."}
              </p>
            </div>
          </div>

          <label className="flex shrink-0 cursor-pointer items-center gap-2 rounded-xl border border-white/10 bg-[#0b0d14] px-3 py-1.5">
            <input
              type="checkbox"
              checked={settings.enabled}
              onChange={(e) => onUpdate({ enabled: e.target.checked })}
              className="h-4 w-4 accent-sky-500"
            />
            <span className="text-[11px] font-semibold text-zinc-100">
              {settings.enabled
                ? lang === "en"
                  ? "ON"
                  : "NYALA"
                : lang === "en"
                ? "OFF"
                : "MATI"}
            </span>
          </label>
        </div>

        {/* Wi-Fi vs USB Cable Mode Switcher */}
        <div className="mt-3 grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => selectConnectionMode("wifi")}
            className={`flex items-center justify-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold transition-colors ${
              connMode === "wifi"
                ? "border-sky-500/60 bg-sky-500/15 text-sky-200"
                : "border-white/10 bg-[#0b0d14] text-zinc-400 hover:border-white/20 hover:text-zinc-200"
            }`}
          >
            <Wifi size={14} />
            <span>{lang === "en" ? "Wi-Fi / LAN" : "Wi-Fi / LAN"}</span>
          </button>
          <button
            type="button"
            onClick={() => selectConnectionMode("usb")}
            className={`flex items-center justify-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold transition-colors ${
              connMode === "usb"
                ? "border-emerald-500/60 bg-emerald-500/15 text-emerald-200"
                : "border-white/10 bg-[#0b0d14] text-zinc-400 hover:border-white/20 hover:text-zinc-200"
            }`}
          >
            <Usb size={14} />
            <span>{lang === "en" ? "USB Cable (Tethering)" : "Kabel USB (Tethering)"}</span>
            {usbAdapters.length > 0 && (
              <span className="h-2 w-2 rounded-full bg-emerald-400 shadow-[0_0_6px_#34d399]" />
            )}
          </button>
        </div>

        {/* Mobile-Only Mode: Pause physical keyboard while phone is connected */}
        <label
          className={`mt-2.5 flex cursor-pointer items-center justify-between gap-3 rounded-xl border px-3 py-2.5 transition-colors ${
            settings.disable_keyboard_when_connected
              ? "border-amber-500/45 bg-amber-500/10"
              : "border-white/10 bg-[#0b0d14] hover:border-white/20"
          }`}
        >
          <div className="flex min-w-0 items-start gap-2">
            <KeyboardOff
              size={15}
              className={`mt-0.5 shrink-0 ${
                settings.disable_keyboard_when_connected ? "text-amber-300" : "text-zinc-400"
              }`}
            />
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-1.5 text-xs font-semibold text-zinc-100">
                <span>
                  {lang === "en"
                    ? "Disable keyboard shortcuts while phone is connected"
                    : "Matikan fungsi keyboard saat HP tersambung"}
                </span>
                {settings.disable_keyboard_when_connected && connectedClients > 0 && (
                  <span className="rounded-full border border-amber-500/45 bg-amber-500/20 px-1.5 py-0.5 font-mono text-[9px] font-bold text-amber-200">
                    {lang === "en" ? "KB PAUSED" : "KB MATI"}
                  </span>
                )}
              </div>
              <p className="mt-0.5 text-[11px] text-zinc-400">
                {lang === "en"
                  ? "Mobile-Only mode: prevents accidental Numpad presses on your PC keyboard while using your phone. Automatically resumes when the phone disconnects."
                  : "Mode Khusus HP: mencegah tombol Numpad di keyboard PC kepencet tidak sengaja saat pakai HP. Otomatis aktif kembali saat HP terputus."}
              </p>
            </div>
          </div>
          <input
            type="checkbox"
            checked={Boolean(settings.disable_keyboard_when_connected)}
            onChange={(e) => onUpdate({ disable_keyboard_when_connected: e.target.checked })}
            className="h-4 w-4 shrink-0 accent-amber-500"
          />
        </label>

        {runtimeStatus?.last_error && (
          <div className="mt-2 rounded-lg border border-rose-500/40 bg-rose-500/10 px-2.5 py-1.5 text-[11px] text-rose-300">
            {runtimeStatus.last_error}
          </div>
        )}
      </div>

      {/* USB Tethering Status & Quick Setup Guide (when USB mode is selected) */}
      {connMode === "usb" && (
        <div
          className={`space-y-2 rounded-xl border p-3.5 ${
            usbAdapters.length > 0
              ? "border-emerald-500/40 bg-emerald-500/[0.06]"
              : "border-amber-500/35 bg-amber-500/[0.06]"
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-zinc-100">
              <Usb
                size={14}
                className={usbAdapters.length > 0 ? "text-emerald-400" : "text-amber-400"}
              />
              <span>
                {usbAdapters.length > 0
                  ? lang === "en"
                    ? `USB Tethering Detected (${usbAdapters[0].ip})`
                    : `USB Tethering Terdeteksi (${usbAdapters[0].ip})`
                  : lang === "en"
                  ? "Waiting for USB Tethering (Android / iPhone)"
                  : "Menunggu USB Tethering (Android / iPhone)"}
              </span>
            </div>
            <button
              type="button"
              onClick={refreshStatus}
              disabled={refreshing}
              className="flex shrink-0 items-center gap-1 rounded-lg border border-white/15 bg-white/10 px-2.5 py-1 text-[10px] font-semibold text-zinc-100 hover:bg-white/15"
            >
              <RefreshCw size={11} className={refreshing ? "animate-spin" : ""} />
              <span>{lang === "en" ? "Detect USB" : "Deteksi USB"}</span>
            </button>
          </div>

          {usbAdapters.length > 0 ? (
            <div className="space-y-1.5">
              <div className="text-[11px] text-emerald-200">
                {usbAdapters[0].description || usbAdapters[0].adapter_name} ·{" "}
                <span className="font-mono font-bold">{usbAdapters[0].ip}</span>
              </div>
              {usbAdapters.length > 1 && (
                <div className="flex flex-wrap gap-1">
                  {usbAdapters.map((u) => (
                    <button
                      key={u.ip}
                      type="button"
                      onClick={() => onUpdate({ preferred_ip: u.ip })}
                      className={`rounded-md border px-2 py-0.5 font-mono text-[10px] ${
                        activeIp === u.ip
                          ? "border-emerald-400/60 bg-emerald-500/20 text-emerald-200"
                          : "border-white/10 bg-white/5 text-zinc-300"
                      }`}
                    >
                      {u.ip} ({u.adapter_name})
                    </button>
                  ))}
                </div>
              )}
            </div>
          ) : (
            <ol className="list-decimal space-y-1 pl-4 text-[11px] text-zinc-300">
              <li>
                {lang === "en"
                  ? "Connect your Android or iPhone to this PC with a USB data cable."
                  : "Colok HP Android atau iPhone ke PC memakai kabel data USB."}
              </li>
              <li>
                {lang === "en"
                  ? "Enable USB Tethering on Android (Settings → Hotspot & Tethering) or Personal Hotspot (USB) on iPhone. Tip: you can turn Mobile Data OFF so zero cellular data is used."
                  : "Aktifkan USB Tethering di Android (Pengaturan → Hotspot & Penambatan) atau Hotspot Pribadi (USB) di iPhone. Tips: Data seluler boleh dimatikan agar tidak memakan kuota."}
              </li>
              <li>
                {lang === "en"
                  ? 'Click "Detect USB" above — the USB QR Code will appear automatically!'
                  : 'Klik "Deteksi USB" di atas — QR Code kabel USB akan langsung muncul otomatis!'}
              </li>
            </ol>
          )}
        </div>
      )}

      {/* QR Code & Pairing Info (when Enabled & valid IP available) */}
      {settings.enabled && (connMode === "wifi" || usbAdapters.length > 0) && (
        <div className="flex flex-col gap-3.5 rounded-xl border border-white/10 bg-[#0b0d14] p-3.5 sm:flex-row sm:items-center">
          <div className="flex shrink-0 flex-col items-center justify-center rounded-2xl bg-white p-2.5 shadow-lg">
            {qrDataUrl ? (
              <img
                src={qrDataUrl}
                alt="NumDeck Mobile QR Code"
                className="h-[156px] w-[156px] rounded-lg"
                draggable={false}
              />
            ) : (
              <div className="flex h-[156px] w-[156px] items-center justify-center text-[11px] text-slate-500">
                Generating QR...
              </div>
            )}
            <span className="mt-1 font-mono text-[10px] font-bold tracking-widest text-slate-700">
              {formatPairingToken(settings.token)}
            </span>
          </div>

          <div className="min-w-0 flex-1 space-y-2.5">
            <div>
              <div className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider text-zinc-400">
                {connMode === "usb" ? (
                  <Usb size={11} className="text-emerald-400" />
                ) : (
                  <Wifi size={11} className="text-sky-400" />
                )}
                <span>
                  {connMode === "usb"
                    ? lang === "en"
                      ? "USB Cable URL (Scan QR or Open in Phone Browser)"
                      : "Link Kabel USB (Scan QR atau Buka di Browser HP)"
                    : lang === "en"
                    ? "Scan with Phone Camera or Open URL"
                    : "Scan dengan Kamera HP atau Buka Link"}
                </span>
              </div>
              <div className="mt-1 flex items-center gap-1.5">
                <input
                  type="text"
                  readOnly
                  value={pairUrl}
                  onFocus={(e) => e.currentTarget.select()}
                  className="min-w-0 flex-1 rounded-lg border border-white/10 bg-[#141824] px-2.5 py-1.5 font-mono text-[11px] text-sky-300 outline-none"
                />
                <button
                  type="button"
                  onClick={handleCopyUrl}
                  className="flex shrink-0 items-center gap-1 rounded-lg border border-sky-500/40 bg-sky-500/15 px-2.5 py-1.5 text-[11px] font-semibold text-sky-200 hover:bg-sky-500/25"
                >
                  {copied ? <Check size={12} /> : <Copy size={12} />}
                  <span>{copied ? (lang === "en" ? "Copied" : "Disalin") : "Copy"}</span>
                </button>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleRegenerateToken}
                disabled={rotatingToken}
                className="flex items-center gap-1.5 rounded-lg border border-amber-500/40 bg-amber-500/15 px-2.5 py-1.5 text-[11px] font-semibold text-amber-200 hover:bg-amber-500/25 disabled:opacity-50"
              >
                <KeyRound size={12} />
                <span>
                  {lang === "en" ? "Regenerate PIN & Disconnect" : "Ganti PIN & Putus HP"}
                </span>
              </button>

              <button
                type="button"
                onClick={() =>
                  tauriApi.testAction({ type: "open_url", url: pairUrl }).catch(() => {})
                }
                className="flex items-center gap-1 rounded-lg border border-white/10 bg-white/5 px-2.5 py-1.5 text-[11px] text-zinc-200 hover:bg-white/10"
              >
                <ExternalLink size={12} />
                <span>{lang === "en" ? "Preview in Browser" : "Coba di Browser"}</span>
              </button>
            </div>

            <div className="rounded-lg border border-white/[0.06] bg-white/[0.03] px-2.5 py-1.5 text-[10px] text-zinc-400">
              {lang === "en"
                ? 'Tip: On Android Chrome or iOS Safari, tap Share → "Add to Home Screen" to launch NumDeck Mobile fullscreen like a native app.'
                : 'Tips: Di Chrome Android atau Safari iPhone, pilih "Tambahkan ke Layar Utama (Add to Home Screen)" agar tampil fullscreen seperti aplikasi asli.'}
            </div>
          </div>
        </div>
      )}

      {/* Network Adapter, Port & Windows Firewall */}
      <div className="space-y-2.5 rounded-xl border border-white/10 bg-[#0b0d14] p-3.5">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase text-zinc-300">
            <Wifi size={13} className="text-sky-400" />
            <span>
              {lang === "en" ? "Network & Firewall Settings" : "Pengaturan Jaringan & Firewall"}
            </span>
          </div>
          <button
            type="button"
            onClick={refreshStatus}
            disabled={refreshing}
            className="flex items-center gap-1 rounded-lg border border-white/10 bg-white/5 px-2 py-1 text-[10px] text-zinc-300 hover:bg-white/10"
          >
            <RefreshCw size={11} className={refreshing ? "animate-spin" : ""} />
            {lang === "en" ? "Refresh IPs" : "Segarkan IP"}
          </button>
        </div>

        <div className="grid grid-cols-1 gap-2 sm:grid-cols-12">
          <div className="sm:col-span-8">
            <label className="mb-1 block text-[10px] font-semibold uppercase text-zinc-400">
              {lang === "en" ? "PC Network IP (Wi-Fi / Ethernet / USB)" : "Alamat IP PC (Wi-Fi / LAN / USB)"}
            </label>
            <select
              value={settings.preferred_ip ?? ""}
              onChange={(e) => {
                const val = e.target.value ? e.target.value : null;
                onUpdate({ preferred_ip: val });
                if (val && usbAdapters.some((u) => u.ip === val)) {
                  setConnMode("usb");
                }
              }}
              className="w-full rounded-lg border border-white/10 bg-[#141824] px-2.5 py-1.5 font-mono text-xs text-white outline-none"
            >
              <option value="">
                {lang === "en"
                  ? `Auto (${ips[0]?.ip ?? "127.0.0.1"} — ${ips[0]?.adapter_name ?? "LAN"})`
                  : `Otomatis (${ips[0]?.ip ?? "127.0.0.1"} — ${ips[0]?.adapter_name ?? "LAN"})`}
              </option>
              {ips.map((item) => (
                <option key={item.ip} value={item.ip}>
                  {item.is_usb_tether ? "[USB] " : ""}
                  {item.ip} — {item.adapter_name}
                  {item.is_usb_tether && item.description
                    ? ` (${item.description.slice(0, 24)})`
                    : item.is_primary
                    ? " ★"
                    : item.is_virtual
                    ? " (Virtual)"
                    : ""}
                </option>
              ))}
            </select>
          </div>

          <div className="sm:col-span-4">
            <label className="mb-1 block text-[10px] font-semibold uppercase text-zinc-400">
              Port
            </label>
            <input
              type="number"
              min={1024}
              max={65535}
              value={portDraft}
              onChange={(e) => setPortDraft(Number(e.target.value) || 8765)}
              onBlur={handleApplyPort}
              onKeyDown={(e) => {
                if (e.key === "Enter") handleApplyPort();
              }}
              className="w-full rounded-lg border border-white/10 bg-[#141824] px-2 py-1.5 font-mono text-xs text-white outline-none"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/10 pt-2.5">
          <div className="flex items-start gap-1.5 text-[11px] text-zinc-400">
            <Info size={13} className="mt-0.5 shrink-0 text-sky-400" />
            <span>
              {lang === "en"
                ? "If your phone cannot load the page over Wi-Fi or USB Tethering, allow the port in Windows Firewall:"
                : "Jika HP belum bisa membuka halaman lewat Wi-Fi atau USB Tethering, izinkan port di Windows Firewall:"}
            </span>
          </div>
          <button
            type="button"
            onClick={handleFirewallRule}
            disabled={openingFirewall}
            className="flex shrink-0 items-center gap-1.5 rounded-lg border border-emerald-500/40 bg-emerald-500/15 px-3 py-1.5 text-[11px] font-semibold text-emerald-200 hover:bg-emerald-500/25 disabled:opacity-50"
          >
            <Shield size={12} />
            <span>
              {lang === "en"
                ? `Allow Port ${effectivePort} (Firewall)`
                : `Izinkan Port ${effectivePort} (Firewall)`}
            </span>
          </button>
        </div>
      </div>
    </div>
  );
}
