import { useEffect, useState } from "react";
import { ICON_REGISTRY } from "../lib/icons";
import { getMobileIconUrl, isTauriRuntime } from "../lib/mobileAuth";
import { tauriApi } from "../lib/tauriApi";
import type { KeyIcon } from "../types/deck";

interface KeyIconViewProps {
  icon: KeyIcon;
  color?: string;
  size?: number;
  className?: string;
}

export function KeyIconView({ icon, color, size = 24, className = "" }: KeyIconViewProps) {
  const [imgSrc, setImgSrc] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    if (icon.kind === "image" && icon.file_name) {
      if (!isTauriRuntime()) {
        setImgSrc(getMobileIconUrl(icon.file_name));
        return;
      }
      tauriApi
        .readIconDataUrl(icon.file_name)
        .then((url) => {
          if (!cancelled) setImgSrc(url);
        })
        .catch(() => {
          if (!cancelled) setImgSrc(null);
        });
    } else {
      setImgSrc(null);
    }
    return () => {
      cancelled = true;
    };
  }, [icon]);

  if (icon.kind === "none") return null;

  if (icon.kind === "emoji") {
    return (
      <span
        className={`leading-none ${className}`}
        style={{ fontSize: `${size}px` }}
        aria-hidden="true"
      >
        {icon.value}
      </span>
    );
  }

  if (icon.kind === "image") {
    if (!imgSrc) return null;
    return (
      <img
        src={imgSrc}
        alt=""
        draggable={false}
        className={`rounded-md object-contain ${className}`}
        style={{ width: size + 6, height: size + 6 }}
      />
    );
  }

  const LucideComp = ICON_REGISTRY[icon.name];
  if (!LucideComp) return null;
  return <LucideComp size={size} style={{ color }} className={className} strokeWidth={2} />;
}
