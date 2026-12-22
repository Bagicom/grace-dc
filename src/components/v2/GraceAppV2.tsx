"use client";

import { useEffect, useState } from "react";
import TabBar, { TABS } from "@/components/v2/TabBar";
import ThemeSwitcher, { type AppTheme, useAppTheme } from "@/components/v2/ThemeSwitcher";
import { createClient } from "@/lib/supabase/client";
import PastorDashboardSection from "@/components/PastorDashboardSection";
import PastorAnalyticsCharts from "@/components/PastorAnalyticsCharts";
import WeeklyReportSection from "@/components/WeeklyReportSection";
import ChurchStructureSection from "@/components/ChurchStructureSection";
import PeopleSection from "@/components/PeopleSection";
import ReadinessSection from "@/components/ReadinessSection";
import FollowupsSection from "@/components/FollowupsSection";
import UsersRolesSection from "@/components/UsersRolesSection";

type ChurchOption = {
  id: string;
  name: string;
  tribe_id?: string | null;
  meeting_address?: string | null;
  is_active?: boolean;
};

type ProfileInfo = {
  full_name?: string | null;
  role?: string | null;
  church_title?: string | null;
} | null;

type V2Tab = "overview" | "groups" | "people" | "ministry";
type AppRole = "pastor" | "tribe_leader" | "dc_leader" | "admin" | string;

type Props = {
  appTheme?: AppTheme;
  onChangeTheme?: (next: AppTheme) => void;
  userId: string;
  userEmail: string;
  profile: ProfileInfo;
  churches: ChurchOption[];
  selectedChurchId: string;
  onSelectChurchId: (id: string) => void;
  onOpenChurchFromOverview: (churchId: string) => void;
  peopleRefreshKey: number;
  onPeopleChanged: () => void;
  onStructureChanged: () => void;
  isPastor: boolean;
  isTribeLeader: boolean;
  canSeeOverview: boolean;
  canManageStructure: boolean;
  allowedTribeIds?: string[];
  formatHeaderRole: (role?: string | null) => string;
  uiVersion: "1.0" | "2.0";
  onChangeUiVersion: (v: "1.0" | "2.0") => void;
  onSignOut: () => void;
  submitting: boolean;
  logoError: boolean;
  onLogoError: () => void;
};

export default function GraceAppV2(props: Props) {
  const [supabase] = useState(() => createClient());
  const [v2Tab, setV2Tab] = useState<V2Tab>(props.canSeeOverview ? "overview" : "groups");
  const [peopleCount, setPeopleCount] = useState<number | null>(null);
  const [tribesCount, setTribesCount] = useState<number | null>(null);
  const [growthCounts, setGrowthCounts] = useState<{ label: string; count: number }[]>([
    { label: "Гость", count: 0 },
    { label: "Новообращённый", count: 0 },
    { label: "Ученик", count: 0 },
    { label: "Служитель", count: 0 },
    { label: "Лидер", count: 0 },
  ]);
  const [ministrySubTab, setMinistrySubTab] = useState<"followups" | "readiness" | "users">("followups");
  const [groupsSubTab, setGroupsSubTab] = useState<"report" | "structure">("report");

  const selectedChurch = props.churches.find((c) => c.id === props.selectedChurchId);
  const activeChurchesCount = props.churches.filter((c) => c.is_active !== false).length || props.churches.length;

  useEffect(() => {
    let cancelled = false;
    async function loadV2Stats() {
      try {
        const [{ data: peopleRows }, { data: tribesRows }] = await Promise.all([
          supabase.from("people").select("id, category, dc_status, is_active").is("deleted_at", null),
          supabase.from("tribes").select("id").is("deleted_at", null),
        ]);
        if (cancelled) return;
        const activePeople = (peopleRows ?? []).filter((p: { is_active?: boolean }) => p.is_active !== false);
        setPeopleCount(activePeople.length);
        setTribesCount((tribesRows ?? []).length);

        const buckets = [
          { label: "Гость", count: 0 },
          { label: "Новообращённый", count: 0 },
          { label: "Ученик", count: 0 },
          { label: "Служитель", count: 0 },
          { label: "Лидер", count: 0 },
        ];
        for (const p of activePeople as { category?: string; dc_status?: string }[]) {
          const st = (p.dc_status || "").toLowerCase();
          if (p.category === "guest" || st.includes("гост")) buckets[0].count += 1;
          else if (st.includes("нов")) buckets[1].count += 1;
          else if (st.includes("лидер")) buckets[4].count += 1;
          else if (st.includes("служ")) buckets[3].count += 1;
          else buckets[2].count += 1;
        }
        setGrowthCounts(buckets);
      } catch {
        // сохраняем текущие значения при сетевой ошибке
      }
    }
    loadV2Stats();
        const currentTheme: AppTheme = props.appTheme ?? "auto";
  const handleThemeChange = props.onChangeTheme ?? (() => {});

    return () => {
      cancelled = true;
    };
  }, [supabase, props.peopleRefreshKey, props.churches.length]);

  const maxGrowth = Math.max(1, ...growthCounts.map((g) => g.count));

  const navItems: { key: V2Tab; label: string; icon: string }[] = [
    { key: "overview", label: "Обзор", icon: "" },
    { key: "groups", label: "ДЦ и Отчёты", icon: "" },
    { key: "people", label: "Люди", icon: "" },
    { key: "ministry", label: "Служение", icon: "" },
  ];

  const { theme: v2Theme, selectTheme: setV2Theme } = useAppTheme();

  return (
    <main className="min-h-screen w-full bg-[#f5f4f6] bg-transparent text-[#18181b] dark:text-[#f2f2f5] transition-colors">
      <div className="w-full max-w-none px-3 py-4 sm:px-6 sm:py-6 space-y-5">
        {/* Верхняя шапка 2.0 в красно-белой теме */}
        <header className="bg-white dark:bg-white/10 dark:bg-white/10 backdrop-blur-md/90 dark:bg-[#2c2c32]/75 border border-red-200/60 dark:border-white/20 rounded-3xl p-4 sm:p-6 shadow-sm flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3.5 min-w-0">
            <div className="w-12 h-12 rounded-2xl bg-red-600 flex items-center justify-center overflow-hidden shrink-0 shadow-xs">
              {!props.logoError ? (
                <img
                  src="/logo.png"
                  alt="Грейс"
                  onError={props.onLogoError}
                  className="w-full h-full object-cover"
                />
              ) : (
                <span className="text-white font-bold text-xs">ГРЕЙС</span>
              )}
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-[11px] font-bold uppercase tracking-wider text-red-600">
                  Грейс • Домашние Церкви 2.0
                </span>
                <span className="rounded-full bg-red-50 border border-red-200 px-2 py-0.5 text-[11px] font-semibold text-red-700">
                  {[props.profile?.full_name ?? props.userEmail, props.profile?.church_title || props.formatHeaderRole(props.profile?.role)].filter(Boolean).join(" · ")}
                </span>
              </div>
              <h1 className="text-lg sm:text-2xl font-bold text-neutral-900 truncate mt-0.5">
                Служение, забота и развитие ДЦ
              </h1>
              <p className="text-xs text-neutral-500 truncate">
                Колена • домашние церкви • люди • служение · Роль:{" "}
                <span className="font-semibold text-red-700">{props.formatHeaderRole(props.profile?.role)}</span>
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2.5 flex-wrap">
            {/* Переключатель 1.0 / 2.0 */}
            <div className="inline-flex rounded-xl border border-red-200 bg-red-50/70 p-0.5 text-xs font-semibold">
              <button
                type="button"
                onClick={() => props.onChangeUiVersion("1.0")}
                className={`px-2.5 py-1 rounded-lg transition cursor-pointer ${
                  props.uiVersion === "1.0"
                    ? "bg-red-600 text-white shadow-xs"
                    : "text-neutral-700 hover:text-red-700"
                }`}
              >
                1.0
              </button>
              <button
                type="button"
                onClick={() => props.onChangeUiVersion("2.0")}
                className={`px-2.5 py-1 rounded-lg transition cursor-pointer ${
                  props.uiVersion === "2.0"
                    ? "bg-red-600 text-white shadow-xs"
                    : "text-neutral-700 hover:text-red-700"
                }`}
              >
                2.0
              </button>
            </div>

            <button
              type="button"
              onClick={props.onSignOut}
              disabled={props.submitting}
              className="rounded-xl border border-red-200 bg-white dark:bg-white/10 dark:bg-white/10 backdrop-blur-md/90 dark:bg-[#2c2c32]/75 px-3.5 py-1.5 text-xs font-semibold text-red-700 hover:bg-red-50 transition cursor-pointer"
            >
              Выйти
            </button>
          </div>
          <div className="px-4 sm:px-6 pt-2 flex justify-end">
            <ThemeSwitcher theme={v2Theme} onChange={setV2Theme} />
          </div>
        </header>

        {/* Навигация для десктопа/планшета */}
        <nav className="hidden md:flex items-center gap-2 bg-white dark:bg-white/10 dark:bg-white/10 backdrop-blur-md/90 dark:bg-[#2c2c32]/75 border border-red-200/60 dark:border-white/20 rounded-2xl p-2 shadow-sm">
          {navItems.map((item) => {
            const active = v2Tab === item.key;
            return (
              <button
                key={item.key}
                type="button"
                onClick={() => setV2Tab(item.key)}
                className={`flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-semibold transition cursor-pointer ${
                  active
                    ? "bg-red-600 text-white shadow-xs"
                    : "text-neutral-700 hover:bg-red-50 hover:text-red-700"
                }`}
              >
                <span>{item.icon}</span>
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        {/* ВКЛАДКА 1: ОБЗОР */}
        {v2Tab === "overview" && (
          <div className="space-y-5">
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
              <div className="bg-white dark:bg-white/10 dark:bg-white/10 backdrop-blur-md/90 dark:bg-[#2c2c32]/75 border border-red-200/60 dark:border-white/20 rounded-2xl p-4 sm:p-5 shadow-sm">
                <p className="text-2xl sm:text-3xl font-bold text-neutral-900">
                  {peopleCount ?? "—"}
                </p>
                <p className="text-xs sm:text-sm text-neutral-500 mt-1">человек в базе</p>
              </div>
              <div className="bg-white dark:bg-white/10 dark:bg-white/10 backdrop-blur-md/90 dark:bg-[#2c2c32]/75 border border-red-200/60 dark:border-white/20 rounded-2xl p-4 sm:p-5 shadow-sm">
                <p className="text-2xl sm:text-3xl font-bold text-neutral-900">
                  {activeChurchesCount}
                </p>
                <p className="text-xs sm:text-sm text-neutral-500 mt-1">домашних церквей</p>
              </div>
              <div className="bg-white dark:bg-white/10 dark:bg-white/10 backdrop-blur-md/90 dark:bg-[#2c2c32]/75 border border-red-200/60 dark:border-white/20 rounded-2xl p-4 sm:p-5 shadow-sm">
                <p className="text-2xl sm:text-3xl font-bold text-neutral-900">
                  {tribesCount ?? "—"}
                </p>
                <p className="text-xs sm:text-sm text-neutral-500 mt-1">колена</p>
              </div>
              <div className="bg-white dark:bg-white/10 dark:bg-white/10 backdrop-blur-md/90 dark:bg-[#2c2c32]/75 border border-red-200/60 dark:border-white/20 rounded-2xl p-4 sm:p-5 shadow-sm">
                <p className="text-2xl sm:text-3xl font-bold text-red-600">
                  {props.churches.length}
                </p>
                <p className="text-xs sm:text-sm text-neutral-500 mt-1">активных ДЦ в списке</p>
              </div>
            </div>

            {/* Духовный рост (шкалы в стиле референса, красно-белая палитра) */}
            <section className="bg-white dark:bg-white/10 dark:bg-white/10 backdrop-blur-md/90 dark:bg-[#2c2c32]/75 border border-red-200/60 dark:border-white/20 rounded-3xl p-4 sm:p-6 shadow-sm space-y-4">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-base sm:text-lg font-bold text-neutral-900">Духовный рост</h2>
                <span className="text-xs font-medium text-red-600">По участникам в базе</span>
              </div>
              <div className="space-y-3">
                {growthCounts.map((row) => {
                  const pct = Math.round((row.count / maxGrowth) * 100);
                  return (
                    <div key={row.label} className="space-y-1">
                      <div className="flex items-center justify-between text-xs sm:text-sm">
                        <span className="font-medium text-neutral-800">{row.label}</span>
                        <span className="font-bold text-neutral-900">{row.count}</span>
                      </div>
                      <div className="h-2 w-full rounded-full bg-red-50 overflow-hidden border border-red-200/60 dark:border-white/20/70">
                        <div
                          className="h-full rounded-full bg-red-600 transition-all duration-300"
                          style={{ width: `${row.count > 0 ? Math.max(pct, 6) : 0}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>

            {props.canSeeOverview && (
              <div className="space-y-5">
                <PastorDashboardSection
                  onOpenChurch={(churchId) => {
                    props.onOpenChurchFromOverview(churchId);
                    setV2Tab("groups");
                  }}
                  tribeIds={props.isTribeLeader ? props.allowedTribeIds ?? [] : undefined}
                />
                {(props.isPastor || props.isTribeLeader) && (
                  <PastorAnalyticsCharts
                    tribeIds={props.isTribeLeader ? props.allowedTribeIds ?? [] : undefined}
                  />
                )}
              </div>
            )}
          </div>
        )}

        {/* ВКЛАДКА 2: ДЦ И ОТЧЁТЫ */}
        {v2Tab === "groups" && (
          <div className="space-y-4">
            <div className="flex items-center gap-2 flex-wrap">
              <button
                type="button"
                onClick={() => setGroupsSubTab("report")}
                className={`px-4 py-2 rounded-xl text-xs sm:text-sm font-semibold border transition cursor-pointer ${
                  groupsSubTab === "report"
                    ? "bg-red-600 text-white border-red-600"
                    : "bg-white dark:bg-white/10 dark:bg-white/10 backdrop-blur-md/90 dark:bg-[#2c2c32]/75 text-neutral-800 border-red-200 hover:bg-red-50"
                }`}
              >
                Отчёт за встречу
              </button>
              {props.canManageStructure && props.profile && (
                <button
                  type="button"
                  onClick={() => setGroupsSubTab("structure")}
                  className={`px-4 py-2 rounded-xl text-xs sm:text-sm font-semibold border transition cursor-pointer ${
                    groupsSubTab === "structure"
                      ? "bg-red-600 text-white border-red-600"
                      : "bg-white dark:bg-white/10 dark:bg-white/10 backdrop-blur-md/90 dark:bg-[#2c2c32]/75 text-neutral-800 border-red-200 hover:bg-red-50"
                  }`}
                >
                  Колена и ДЦ
                </button>
              )}
            </div>

            {groupsSubTab === "report" ? (
              <WeeklyReportSection
                churches={props.churches.map((c: ChurchOption) => ({ id: c.id, name: c.name, tribe_id: c.tribe_id ?? "", meeting_address: c.meeting_address ?? null, is_active: c.is_active ?? true }))}
                selectedChurchId={props.selectedChurchId}
                onSelectChurchId={props.onSelectChurchId}
                userId={props.userId}
                peopleRefreshKey={props.peopleRefreshKey}
                currentRole={(props.profile?.role ?? "dc_leader") as "pastor" | "tribe_leader" | "dc_leader"}
                tribeIds={props.isTribeLeader ? props.allowedTribeIds ?? [] : undefined}
              />
            ) : (
              props.canManageStructure &&
              props.profile && (
                <ChurchStructureSection
                  currentUserId={props.userId}
                  currentRole={props.profile.role as "pastor" | "tribe_leader" | "dc_leader"}
                  onStructureChanged={props.onStructureChanged}
                />
              )
            )}
          </div>
        )}

        {/* ВКЛАДКА 3: ЛЮДИ */}
        {v2Tab === "people" && selectedChurch && (
          <PeopleSection
            homeChurchId={selectedChurch.id}
            homeChurchName={selectedChurch.name}
            churches={props.churches.map((c: ChurchOption) => ({ id: c.id, name: c.name, tribe_id: c.tribe_id ?? "", meeting_address: c.meeting_address ?? null, is_active: c.is_active ?? true }))}
            onSelectChurchId={props.onSelectChurchId}
            currentRole={(props.profile?.role ?? "dc_leader") as "pastor" | "tribe_leader" | "dc_leader"}
            tribeIds={props.isTribeLeader ? props.allowedTribeIds ?? [] : undefined}
            onPeopleChanged={props.onPeopleChanged}
          />
        )}

        {/* ВКЛАДКА 4: СЛУЖЕНИЕ (Задачи, Диагностика роста, Пользователи) */}
        {v2Tab === "ministry" && (
          <div className="space-y-4">
            <div className="flex items-center gap-2 flex-wrap">
              <button
                type="button"
                onClick={() => setMinistrySubTab("followups")}
                className={`px-4 py-2 rounded-xl text-xs sm:text-sm font-semibold border transition cursor-pointer ${
                  ministrySubTab === "followups"
                    ? "bg-red-600 text-white border-red-600"
                    : "bg-white dark:bg-white/10 dark:bg-white/10 backdrop-blur-md/90 dark:bg-[#2c2c32]/75 text-neutral-800 border-red-200 hover:bg-red-50"
                }`}
              >
                Задачи и служение
              </button>
              <button
                type="button"
                onClick={() => setMinistrySubTab("readiness")}
                className={`px-4 py-2 rounded-xl text-xs sm:text-sm font-semibold border transition cursor-pointer ${
                  ministrySubTab === "readiness"
                    ? "bg-red-600 text-white border-red-600"
                    : "bg-white dark:bg-white/10 dark:bg-white/10 backdrop-blur-md/90 dark:bg-[#2c2c32]/75 text-neutral-800 border-red-200 hover:bg-red-50"
                }`}
              >
                Диагностика роста
              </button>
              {props.isPastor && (
                <button
                  type="button"
                  onClick={() => setMinistrySubTab("users")}
                  className={`px-4 py-2 rounded-xl text-xs sm:text-sm font-semibold border transition cursor-pointer ${
                    ministrySubTab === "users"
                      ? "bg-red-600 text-white border-red-600"
                      : "bg-white dark:bg-white/10 dark:bg-white/10 backdrop-blur-md/90 dark:bg-[#2c2c32]/75 text-neutral-800 border-red-200 hover:bg-red-50"
                  }`}
                >
                  Пользователи и роли
                </button>
              )}
            </div>

            {ministrySubTab === "followups" && selectedChurch && (
              <FollowupsSection
                homeChurchId={selectedChurch.id}
                homeChurchName={selectedChurch.name}
                churches={props.churches.map((c: ChurchOption) => ({ id: c.id, name: c.name, tribe_id: c.tribe_id ?? "", meeting_address: c.meeting_address ?? null, is_active: c.is_active ?? true }))}
                onSelectChurchId={props.onSelectChurchId}
                userId={props.userId}
                currentRole={(props.profile?.role ?? "dc_leader") as "pastor" | "tribe_leader" | "dc_leader"}
                peopleRefreshKey={props.peopleRefreshKey}
              />
            )}
            {ministrySubTab === "readiness" && selectedChurch && (
              <ReadinessSection
                homeChurchId={selectedChurch.id}
                homeChurchName={selectedChurch.name}
                userId={props.userId}
                peopleRefreshKey={props.peopleRefreshKey}
              />
            )}
            {ministrySubTab === "users" && props.isPastor && (
              <UsersRolesSection
                currentUserId={props.userId}
                currentRole={(props.profile?.role ?? "dc_leader") as "pastor" | "tribe_leader" | "dc_leader"}
              />
            )}
          </div>
        )}
      </div>

      {/* Нижняя панель навигации в стиле референса для мобильных экранов */}
      <TabBar
        value={v2Tab}
        onChange={(id) => setV2Tab(id as V2Tab)}
        tabs={TABS}
        className="md:hidden"
      />
    </main>
  );
}
