"use client";

import { useEffect, useState } from "react";

export type AppTheme = "light" | "dark" | "auto";

const STORAGE_KEY = "grace_theme";

function applyTheme(mode: AppTheme) {
  if (typeof document === "undefined") return;
  const root = document.documentElement;
  const prefersDark =
    typeof window !== "undefined" &&
    window.matchMedia &&
    window.matchMedia("(prefers-color-scheme: dark)").matches;

  const isDark = mode === "dark" || (mode === "auto" && prefersDark);
  root.setAttribute("data-theme", isDark ? "dark" : "light");
  root.classList.toggle("dark", isDark);
  root.style.colorScheme = isDark ? "dark" : "light";
}

export function useAppTheme() {
  const [theme, setTheme] = useState<AppTheme>("auto");

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(STORAGE_KEY) as AppTheme | null;
      if (saved === "light" || saved === "dark" || saved === "auto") {
        setTheme(saved);
        applyTheme(saved);
        return;
      }
    } catch {}
    applyTheme("auto");
  }, []);

  useEffect(() => {
    applyTheme(theme);
    if (theme !== "auto" || typeof window === "undefined" || !window.matchMedia) return;

    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    const handleChange = () => applyTheme("auto");
    mq.addEventListener("change", handleChange);
    return () => mq.removeEventListener("change", handleChange);
  }, [theme]);

  function selectTheme(next: AppTheme) {
    setTheme(next);
    try {
      window.localStorage.setItem(STORAGE_KEY, next);
    } catch {}
    applyTheme(next);
  }

  return { theme, selectTheme };
}

type ThemeSwitcherProps = {
  theme: AppTheme;
  onChange: (next: AppTheme) => void;
};

const OPTIONS: { id: AppTheme; label: string }[] = [
  { id: "light", label: "Светлая" },
  { id: "dark", label: "Тёмная" },
  { id: "auto", label: "Авто" },
];

export default function ThemeSwitcher({ theme, onChange }: ThemeSwitcherProps) {
  return (
    <div
      role="group"
      aria-label="Тема приложения"
      className="inline-flex items-center rounded-xl border border-red-200 dark:border-neutral-700 bg-red-50/70 dark:bg-neutral-800 p-0.5 text-xs font-semibold"
    >
      {OPTIONS.map((opt) => {
        const active = theme === opt.id;
        return (
          <button
            key={opt.id}
            type="button"
            onClick={() => onChange(opt.id)}
            className={`px-2.5 py-1 rounded-lg transition cursor-pointer ${
              active
                ? "bg-red-600 text-white shadow-xs"
                : "text-neutral-700 dark:text-neutral-300 hover:text-red-700 dark:hover:text-white"
            }`}
          >
            {opt.label}
          </button>
        );
      })}
    </div>
  );
}
