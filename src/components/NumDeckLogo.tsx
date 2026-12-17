interface NumDeckLogoProps {
  size?: number;
  className?: string;
}

export function NumDeckLogo({ size = 34, className = "" }: NumDeckLogoProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-label="NumDeck Logo"
    >
      <defs>
        <linearGradient id="nd-chassis" x1="6" y1="4" x2="58" y2="60" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#1e2538" />
          <stop offset="100%" stopColor="#0d111b" />
        </linearGradient>
        <linearGradient id="nd-rim" x1="8" y1="4" x2="56" y2="60" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#5b8ef0" stopOpacity="0.65" />
          <stop offset="100%" stopColor="#38bdf8" stopOpacity="0.25" />
        </linearGradient>
      </defs>

      {/* Outer obsidian squircle chassis */}
      <rect x="2.5" y="2.5" width="59" height="59" rx="14" fill="url(#nd-chassis)" stroke="url(#nd-rim)" strokeWidth="1.6" />

      {/* Recessed 4x5 Numpad well */}
      <rect x="9.5" y="7" width="45" height="50" rx="6.5" fill="#080b12" stroke="#334155" strokeOpacity="0.45" strokeWidth="1" />

      {/* Row 0: NumLock, /, *, - */}
      <rect x="12" y="9.5" width="8.5" height="7.4" rx="2" fill="#22d3ee" />
      <circle cx="18.3" cy="11.6" r="1.15" fill="#f0fdff" />
      <rect x="22.5" y="9.5" width="8.5" height="7.4" rx="2" fill="#94a3b8" />
      <rect x="33" y="9.5" width="8.5" height="7.4" rx="2" fill="#94a3b8" />
      <rect x="43.5" y="9.5" width="8.5" height="7.4" rx="2" fill="#94a3b8" />

      {/* Row 1: 7, 8, 9, +(2-row) */}
      <rect x="12" y="18.9" width="8.5" height="7.4" rx="2" fill="#38bdf8" />
      <rect x="22.5" y="18.9" width="8.5" height="7.4" rx="2" fill="#6366f1" />
      <rect x="33" y="18.9" width="8.5" height="7.4" rx="2" fill="#a855f7" />
      <rect x="43.5" y="18.9" width="8.5" height="16.8" rx="2" fill="#0ea5e9" />

      {/* Row 2: 4, 5, 6 */}
      <rect x="12" y="28.3" width="8.5" height="7.4" rx="2" fill="#34d399" />
      <rect x="22.5" y="28.3" width="8.5" height="7.4" rx="2" fill="#22d3ee" />
      <rect x="33" y="28.3" width="8.5" height="7.4" rx="2" fill="#f43f5e" />

      {/* Row 3: 1, 2, 3, Enter(2-row) */}
      <rect x="12" y="37.7" width="8.5" height="7.4" rx="2" fill="#818cf8" />
      <rect x="22.5" y="37.7" width="8.5" height="7.4" rx="2" fill="#3b82f6" />
      <rect x="33" y="37.7" width="8.5" height="7.4" rx="2" fill="#f59e0b" />
      <rect x="43.5" y="37.7" width="8.5" height="16.8" rx="2" fill="#6366f1" />

      {/* Row 4: 0(2-col), . */}
      <rect x="12" y="47.1" width="19" height="7.4" rx="2" fill="#10b981" />
      <rect x="33" y="47.1" width="8.5" height="7.4" rx="2" fill="#ec4899" />
    </svg>
  );
}
