import { useEffect, useState } from "react";
import type { ThemeMode } from "../types/deck";

export function useResolvedTheme(theme: ThemeMode | undefined): "dark" | "light" {
  const resolve = (mode: ThemeMode | undefined): "dark" | "light" => {
    const m = mode ?? "dark";
    if (m === "system") {
      return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
    }
    return m;
  };

  const [resolved, setResolved] = useState<"dark" | "light">(() => resolve(theme));

  useEffect(() => {
    setResolved(resolve(theme));
    if (theme === "system") {
      const mq = window.matchMedia("(prefers-color-scheme: dark)");
      const onChange = () => setResolved(mq.matches ? "dark" : "light");
      mq.addEventListener("change", onChange);
      return () => mq.removeEventListener("change", onChange);
    }
  }, [theme]);

  return resolved;
}

/**
 * Ensures bright pastel/neon hex colors (like `#38bdf8`, `#fbbf24`, `#e4e4e7`) remain
 * rich, jewel-toned, and high-contrast when rendered on white Liquid Glass surfaces.
 */
export function toLightSafeColor(hex: string): string {
  const cleaned = hex.trim().replace(/^#/, "");
  if (!/^[0-9a-fA-F]{6}$/.test(cleaned)) return "#0f172a";

  const r = parseInt(cleaned.slice(0, 2), 16) / 255;
  const g = parseInt(cleaned.slice(2, 4), 16) / 255;
  const b = parseInt(cleaned.slice(4, 6), 16) / 255;

  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const d = max - min;
  const l = (max + min) / 2;
  const s = d === 0 ? 0 : d / (1 - Math.abs(2 * l - 1));

  let h = 0;
  if (d !== 0) {
    if (max === r) h = ((g - b) / d + (g < b ? 6 : 0)) / 6;
    else if (max === g) h = ((b - r) / d + 2) / 6;
    else h = ((r - g) / d + 4) / 6;
  }

  // Near-white or low-saturation neutral colors -> deep readable slate
  if (s < 0.16 && l > 0.48) {
    return "#1e293b";
  }

  // Perceived brightness check — pull bright pastels down to crisp saturated jewel-tones
  const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  if (lum <= 0.34) return hex;

  const targetL = Math.min(l, 0.39);
  const targetS = Math.min(1, Math.max(s, 0.72));

  const hue2rgb = (p: number, q: number, t: number) => {
    let tt = t;
    if (tt < 0) tt += 1;
    if (tt > 1) tt -= 1;
    if (tt < 1 / 6) return p + (q - p) * 6 * tt;
    if (tt < 1 / 2) return q;
    if (tt < 2 / 3) return p + (q - p) * (2 / 3 - tt) * 6;
    return p;
  };

  const q = targetL < 0.5 ? targetL * (1 + targetS) : targetL + targetS - targetL * targetS;
  const p = 2 * targetL - q;
  const nr = Math.round(hue2rgb(p, q, h + 1 / 3) * 255);
  const ng = Math.round(hue2rgb(p, q, h) * 255);
  const nb = Math.round(hue2rgb(p, q, h - 1 / 3) * 255);

  return `#${nr.toString(16).padStart(2, "0")}${ng.toString(16).padStart(2, "0")}${nb
    .toString(16)
    .padStart(2, "0")}`;
}
