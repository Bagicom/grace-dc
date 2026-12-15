"use client";

import type { CSSProperties, ReactNode } from "react";
import "./tabbar.css";

export type TabBarItem = {
  id: string;
  label: string;
};

const ICONS: Record<string, ReactNode> = {
  overview: (
    <>
      <rect x="3" y="3" width="8" height="10" rx="2.5" />
      <rect x="13" y="3" width="8" height="5.5" rx="2.5" />
      <rect x="13" y="11" width="8" height="10" rx="2.5" />
      <rect x="3" y="15.5" width="8" height="5.5" rx="2.5" />
    </>
  ),
  groups: (
    <>
      <rect x="4" y="3" width="16" height="18" rx="3.5" />
      <path d="M8.5 16v-3M12 16v-6M15.5 16v-4" />
    </>
  ),
  people: (
    <>
      <circle cx="9" cy="8" r="3.5" />
      <path d="M2.5 20c0-3.5 2.9-6 6.5-6s6.5 2.5 6.5 6" />
      <circle cx="17" cy="9" r="2.5" />
      <path d="M17 14c2.8 0 4.5 2 4.5 5" />
    </>
  ),
  ministry: (
    <path d="M12 20s-7.5-4.6-7.5-10A4.3 4.3 0 0 1 12 7.4 4.3 4.3 0 0 1 19.5 10c0 5.4-7.5 10-7.5 10z" />
  ),
};

export const TABS: TabBarItem[] = [
  { id: "overview", label: "Обзор" },
  { id: "groups", label: "ДЦ и отчёты" },
  { id: "people", label: "Люди" },
  { id: "ministry", label: "Служение" },
];

type TabBarProps = {
  value: string;
  onChange: (id: string) => void;
  tabs?: TabBarItem[];
  className?: string;
};

export default function TabBar({ value, onChange, tabs = TABS, className = "" }: TabBarProps) {
  const index = Math.max(
    0,
    tabs.findIndex((t) => t.id === value)
  );
  const style = {
    "--i": index,
    "--n": tabs.length,
  } as CSSProperties;

  return (
    <nav className={`tabbar ${className}`.trim()} role="tablist" style={style}>
      {tabs.map((t) => {
        const active = t.id === value;
        return (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={active}
            className={`tabbar__tab${active ? " is-active" : ""}`}
            onClick={() => onChange(t.id)}
          >
            <svg viewBox="0 0 24 24" aria-hidden="true">
              {ICONS[t.id] ?? ICONS.overview}
            </svg>
            <span>{t.label}</span>
          </button>
        );
      })}
    </nav>
  );
}
