"use client";

import { useCallback, useEffect, useState } from "react";

export type AppTheme = "light" | "dark" | "auto";

const STORAGE_KEY = "grace_theme";

function applyDocumentTheme(mode: AppTheme) {
  if (typeof window === "undefined" || typeof document === "undefined") return;
  try {
    const root = document.documentElement;
    const prefersDark =
      typeof window.matchMedia === "function" &&
      window.matchMedia("(prefers-color-scheme: dark)").matches;
    const isDark = mode === "dark" || (mode === "auto" && prefersDark);

    root.setAttribute("data-theme", isDark ? "dark" : "light");
    root.classList.toggle("dark", isDark);
    root.style.colorScheme = isDark ? "dark" : "light";
  } catch {}
}

export function useAppTheme() {
  const [theme, setTheme] = useState<AppTheme>("auto");

  useEffect(() => {
    let initial: AppTheme = "auto";
    try {
      const saved = window.localStorage.getItem(STORAGE_KEY);
      if (saved === "light" || saved === "dark" || saved === "auto") {
        initial = saved;
      }
    } catch {}
    setTheme(initial);
    applyDocumentTheme(initial);
  }, []);

  useEffect(() => {
    applyDocumentTheme(theme);
    if (theme !== "auto" || typeof window.matchMedia !== "function") {
      return undefined;
    }
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    const handleChange = () => applyDocumentTheme("auto");
    if (typeof mq.addEventListener === "function") {
      mq.addEventListener("change", handleChange);
      return () => mq.removeEventListener("change", handleChange);
    }
    return undefined;
  }, [theme]);

  const selectTheme = useCallback((next: AppTheme) => {
    setTheme(next);
    try {
      window.localStorage.setItem(STORAGE_KEY, next);
    } catch {}
    applyDocumentTheme(next);
  }, []);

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
      className="inline-flex items-center rounded-xl border border-black/10 dark:border-white/15 bg-white/60 backdrop-blur-md dark:bg-white/10 backdrop-blur-md p-0.5 text-xs font-semibold shrink-0"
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
                ? "bg-[#8f1d21] text-stone-100 shadow-xs"
                : "text-neutral-700 dark:text-neutral-300 hover:text-red-700 dark:hover:text-[#f5f3f4]"
            }`}
          >
            {opt.label}
          </button>
        );
      })}
    </div>
  );
}
