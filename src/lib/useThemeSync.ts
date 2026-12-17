import { useEffect } from "react";
import type { ThemeMode } from "../types/deck";

export function useThemeSync(theme: ThemeMode | undefined) {
  useEffect(() => {
    const mode: ThemeMode = theme ?? "dark";
    const mq = window.matchMedia("(prefers-color-scheme: dark)");

    const apply = () => {
      const resolved = mode === "system" ? (mq.matches ? "dark" : "light") : mode;
      const root = document.documentElement;
      root.dataset.theme = resolved;
      root.classList.toggle("dark", resolved === "dark");
      root.classList.toggle("light", resolved === "light");
      root.style.colorScheme = resolved;
    };

    apply();
    if (mode === "system") {
      mq.addEventListener("change", apply);
      return () => mq.removeEventListener("change", apply);
    }
  }, [theme]);
}
