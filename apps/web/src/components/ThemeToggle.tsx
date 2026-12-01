import { useEffect, useState } from "react";
import { applyTheme, readTheme, type Theme } from "../lib/theme.ts";

const ORDER: Theme[] = ["light", "system", "dark"];

const LABEL: Record<Theme, string> = {
  light: "Light theme",
  system: "Follow system theme",
  dark: "Dark theme",
};

/** Three states rather than a binary switch, so "follow the OS" stays reachable. */
export function ThemeToggle() {
  const [theme, setTheme] = useState<Theme>("system");

  // Read on mount, not during render: this component is prerendered, and the
  // stored choice only exists in the browser.
  useEffect(() => setTheme(readTheme()), []);

  const choose = (next: Theme) => {
    setTheme(next);
    applyTheme(next);
  };

  return (
    <div
      className="theme-toggle"
      role="group"
      aria-label="Theme"
      style={{ ["--toggle-index" as string]: ORDER.indexOf(theme) }}
    >
      {ORDER.map((t) => (
        <button
          key={t}
          type="button"
          onClick={() => choose(t)}
          aria-pressed={theme === t}
          aria-label={LABEL[t]}
          title={LABEL[t]}
        >
          <Glyph theme={t} />
        </button>
      ))}
    </div>
  );
}

function Glyph({ theme }: { theme: Theme }) {
  const common = { width: 13, height: 13, viewBox: "0 0 16 16", fill: "none", "aria-hidden": true } as const;
  if (theme === "light") {
    return (
      <svg {...common}>
        <circle cx="8" cy="8" r="3.1" fill="currentColor" />
        {[0, 45, 90, 135, 180, 225, 270, 315].map((d) => (
          <line
            key={d}
            x1="8"
            y1="1.4"
            x2="8"
            y2="3.1"
            stroke="currentColor"
            strokeWidth="1.3"
            strokeLinecap="round"
            transform={`rotate(${d} 8 8)`}
          />
        ))}
      </svg>
    );
  }
  if (theme === "dark") {
    return (
      <svg {...common}>
        <path
          d="M13 9.6A5.6 5.6 0 0 1 6.4 3a5.8 5.8 0 1 0 6.6 6.6Z"
          fill="currentColor"
        />
      </svg>
    );
  }
  return (
    <svg {...common}>
      <rect x="1.6" y="2.8" width="12.8" height="8.6" rx="1" stroke="currentColor" strokeWidth="1.3" />
      <line x1="5.4" y1="13.6" x2="10.6" y2="13.6" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" />
    </svg>
  );
}
