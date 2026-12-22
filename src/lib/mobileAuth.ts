const TOKEN_STORAGE_KEY = "numdeck_mobile_token_v1";

export function isTauriRuntime(): boolean {
  return typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
}

export function isMobileCompanionMode(): boolean {
  if (typeof window === "undefined") return false;
  const params = new URLSearchParams(window.location.search);
  if (params.get("window") === "mobile") return true;
  if ((window as unknown as { __NUMDECK_MOBILE__?: boolean }).__NUMDECK_MOBILE__) {
    return true;
  }
  return !isTauriRuntime();
}

export function normalizePairingToken(raw: string): string {
  return raw.replace(/[^a-zA-Z0-9]/g, "").toUpperCase();
}

export function formatPairingToken(raw: string): string {
  const clean = normalizePairingToken(raw);
  if (clean.length === 8) {
    return `${clean.slice(0, 4)}-${clean.slice(4)}`;
  }
  return clean;
}

export function getInitialMobileToken(): string {
  if (typeof window === "undefined") return "";
  const params = new URLSearchParams(window.location.search);
  const fromUrl = params.get("token");
  if (fromUrl && normalizePairingToken(fromUrl).length >= 6) {
    const clean = normalizePairingToken(fromUrl);
    try {
      window.localStorage.setItem(TOKEN_STORAGE_KEY, clean);
    } catch {
      // ignore storage errors
    }
    return clean;
  }
  try {
    return normalizePairingToken(window.localStorage.getItem(TOKEN_STORAGE_KEY) ?? "");
  } catch {
    return "";
  }
}

export function saveMobileToken(token: string): string {
  const clean = normalizePairingToken(token);
  try {
    if (clean) window.localStorage.setItem(TOKEN_STORAGE_KEY, clean);
    else window.localStorage.removeItem(TOKEN_STORAGE_KEY);
  } catch {
    // ignore
  }
  return clean;
}

export function getMobileIconUrl(fileName: string): string {
  const token = getInitialMobileToken();
  return `/api/icon/${encodeURIComponent(fileName)}?token=${encodeURIComponent(token)}`;
}
