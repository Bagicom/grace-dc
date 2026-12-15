"use client";

import { FormEvent, useEffect, useState } from "react";
import { createClient, type AppRole } from "@/lib/supabase/client";
import ChurchStructureSection from "@/components/ChurchStructureSection";
import FollowupsSection from "@/components/FollowupsSection";
import PastorAnalyticsCharts from "@/components/PastorAnalyticsCharts";
import PastorDashboardSection from "@/components/PastorDashboardSection";
import GraceAppV2 from "@/components/v2/GraceAppV2";
import ThemeSwitcher, { useAppTheme } from "@/components/v2/ThemeSwitcher";
import PeopleSection from "@/components/PeopleSection";
import ReadinessSection from "@/components/ReadinessSection";
import UsersRolesSection from "@/components/UsersRolesSection";
import WeeklyReportSection, {
  type HomeChurchOption,
} from "@/components/WeeklyReportSection";

type ProfileRow = {
  id: string;
  full_name: string;
  role: AppRole;
  church_title?: string | null;
};

type ActiveTab =
  | "overview"
  | "structure"
  | "users"
  | "report"
  | "people"
  | "readiness"
  | "followups";

const HEADER_ROLE_LABELS: Record<string, string> = {
  pastor: "Админ",
  tribe_leader: "Лидер Колена",
  dc_leader: "Лидер Домашней Церкви",
  dc_assistant: "Помощник Лидера ДЦ",
};

function formatHeaderRole(role?: string | null): string {
  if (!role) return "не определена";
  return HEADER_ROLE_LABELS[role] ?? role;
}

export default function HomePage() {
  const [supabase] = useState(() => createClient());
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [sendingLink, setSendingLink] = useState(false);
  const [logoError, setLogoError] = useState(false);
  const { theme: appTheme, selectTheme: setAppTheme } = useAppTheme();
  const [uiVersion, setUiVersion] = useState<"1.0" | "2.0">("2.0");

useEffect(() => {
try {
  const saved = window.localStorage.getItem("grace_ui_version");
  if (saved === "1.0" || saved === "2.0") {
    setUiVersion(saved);
  }
} catch {}
}, []);

function handleChangeUiVersion(next: "1.0" | "2.0") {
setUiVersion(next);
try {
  window.localStorage.setItem("grace_ui_version", next);
} catch {}
}
  const [message, setMessage] = useState<{
    type: "error" | "info";
    text: string;
  } | null>(null);
  const [userId, setUserId] = useState<string | null>(null);
  const [userEmail, setUserEmail] = useState<string | null>(null);
  const [profile, setProfile] = useState<ProfileRow | null>(null);
  const [churches, setChurches] = useState<HomeChurchOption[]>([]);
  const [allowedTribeIds, setAllowedTribeIds] = useState<string[] | null>(null);
  const [selectedChurchId, setSelectedChurchId] = useState<string>("");
  const [peopleRefreshKey, setPeopleRefreshKey] = useState(0);
  const [newPeopleCount, setNewPeopleCount] = useState<number>(0);
  const [activeTab, setActiveTab] = useState<ActiveTab>("report");

  async function refreshNewPeopleCount() {
    const { data: allPeople } = await supabase
      .from("people")
      .select("id, dc_status, category").is("deleted_at", null)
      .eq("is_active", true);

    const count = (allPeople ?? []).filter((row) => {
      const r = row as { dc_status?: string | null; category?: string | null };
      return r.dc_status === "новый" || r.category === "new";
    }).length;

    setNewPeopleCount(count);
  }

  async function refreshChurches(overrideRole?: string | null, overrideUserId?: string | null) {
    const activeRole = overrideRole ?? profile?.role ?? null;
    const activeUid = overrideUserId ?? userId ?? null;
    let tribeIdsForLeader: string[] | null = null;

    if (activeRole === "tribe_leader" && activeUid) {
      const { data: leaderTribes } = await supabase
        .from("tribes")
        .select("id")
        .eq("tribe_leader_id", activeUid)
        .is("deleted_at", null);
      tribeIdsForLeader = (leaderTribes ?? []).map((tr: { id: string }) => tr.id);
      setAllowedTribeIds(tribeIdsForLeader);
    } else {
      setAllowedTribeIds(null);
    }

    let churchQuery = supabase
      .from("home_churches")
      .select("id, name, meeting_address, is_active, tribe_id")
      .is("deleted_at", null)
      .order("name");

    if (tribeIdsForLeader !== null) {
      if (tribeIdsForLeader.length === 0) {
        setChurches([]);
        setSelectedChurchId("");
        return;
      }
      churchQuery = churchQuery.in("tribe_id", tribeIdsForLeader);
    }

    const { data: churchData, error: churchError } = await churchQuery;

    if (churchError) {
      setMessage(
        (prev) =>
          prev ?? {
            type: "error",
            text: `Ошибка загрузки домашних церквей: ${churchError.message}`,
          }
      );
    } else {
      const list = (churchData ?? []) as HomeChurchOption[];
      setChurches(list);
      if (list.length > 0) {
        setSelectedChurchId((prev) =>
          list.some((c) => c.id === prev) ? prev : list[0].id
        );
      }
    }
  }

  async function loadSessionData() {
    setLoading(true);
    setMessage(null);

    const {
      data: { user },
      error: userError,
    } = await supabase.auth.getUser();

    if (userError || !user) {
      setUserId(null);
      setUserEmail(null);
      setProfile(null);
      setChurches([]);
      setSelectedChurchId("");
      setLoading(false);
      return;
    }

    setUserId(user.id);
    setUserEmail(user.email ?? null);

    const { data: profileData, error: profileError } = await supabase
      .from("profiles")
      .select("id, full_name, role, church_title")
      .eq("id", user.id)
      .single();

    if (profileError) {
      setMessage({
        type: "error",
        text: `Ошибка загрузки профиля: ${profileError.message}`,
      });
    } else {
      const loadedProfile = profileData as ProfileRow;
      setProfile(loadedProfile);
      if (
        loadedProfile.role === "pastor" ||
        loadedProfile.role === "tribe_leader"
      ) {
        setActiveTab("overview");
      } else {
        setActiveTab("report");
      }
    }

    await Promise.all([
      refreshChurches(profileError ? null : (profileData as ProfileRow).role, user.id),
      refreshNewPeopleCount(),
    ]);
    setLoading(false);
  }

  useEffect(() => {
    loadSessionData();
  }, []);

  async function handleSignIn(e: FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setMessage(null);

    const { error } = await supabase.auth.signInWithPassword({
      email: email.trim(),
      password,
    });

    if (error) {
      setMessage({
        type: "error",
        text: `Не удалось войти: ${error.message}`,
      });
      setSubmitting(false);
      return;
    }

    setPassword("");
    await loadSessionData();
    setSubmitting(false);
  }

  async function handleMagicLink() {
    const trimmed = email.trim();
    if (!trimmed) {
      setMessage({
        type: "error",
        text: "Введите Email выше, чтобы получить ссылку для входа.",
      });
      return;
    }

    setSendingLink(true);
    setMessage(null);

    const { error } = await supabase.auth.signInWithOtp({
      email: trimmed,
      options: {
        emailRedirectTo:
          typeof window !== "undefined" ? window.location.origin : undefined,
      },
    });

    if (error) {
      setMessage({
        type: "error",
        text: `Не удалось отправить ссылку: ${error.message}`,
      });
    } else {
      setMessage({
        type: "info",
        text: `Ссылка для входа отправлена на ${trimmed}. Проверьте почту.`,
      });
    }

    setSendingLink(false);
  }

  function handleForgotPassword() {
    setMessage({
      type: "info",
      text: "Для сброса или смены пароля обратитесь к пастору (в разделе «Пользователи и роли») или воспользуйтесь входом по ссылке.",
    });
  }

  async function handleSignOut() {
    setSubmitting(true);
    await supabase.auth.signOut();
    await loadSessionData();
    setSubmitting(false);
  }

  function handleOpenChurchFromOverview(churchId: string) {
    setSelectedChurchId(churchId);
    setActiveTab("report");
  }

  const selectedChurch = churches.find((c) => c.id === selectedChurchId);
  const isPastor = profile?.role === "pastor";
  const isTribeLeader = profile?.role === "tribe_leader";
  const canSeeOverview =
    profile?.role === "pastor" || profile?.role === "tribe_leader";
  const canManageStructure =
    profile?.role === "pastor" || profile?.role === "tribe_leader";

  if (loading) {
    return (
      <main className="min-h-screen bg-white text-neutral-900 flex items-center justify-center p-6">
        <div className="text-sm text-neutral-500 flex items-center gap-2.5">
          <span className="h-2.5 w-2.5 rounded-full bg-red-600 animate-pulse" />
          <span>Загрузка состояния сессии...</span>
        </div>
      </main>
    );
  }

  // Начальный экран входа по макету
  if (!userEmail || !userId) {
    return (
      <main className="min-h-screen bg-white text-neutral-900 flex flex-col items-center justify-center px-5 py-10">
        <div className="w-full max-w-[380px] flex flex-col items-center">
          {/* Круглый логотип */}
          <div className="w-36 h-36 rounded-full bg-red-600 flex items-center justify-center overflow-hidden shadow-sm">
            {!logoError ? (
              <img
                src="/logo.png"
                alt="Грейс — Домашние Церкви"
                onError={() => setLogoError(true)}
                className="w-full h-full object-cover"
              />
            ) : (
              <span className="text-white font-bold text-xl tracking-tight">
                ГРЕЙС
              </span>
            )}
          </div>

          {/* Название и красный разделитель */}
          <h1 className="mt-6 text-2xl font-bold text-neutral-900 text-center tracking-tight">
            Грейс — Домашние Церкви
          </h1>
          <div className="w-10 h-[1.5px] bg-red-600 mt-4 mb-5" />

          {/* Приветствие и подзаголовок */}
          <h2 className="text-2xl font-bold text-neutral-900 text-center">
            Добро пожаловать!
          </h2>
          <p className="mt-2 text-sm text-neutral-500 text-center leading-relaxed max-w-[310px]">
            Единая система служения, заботы и развития Домашних Церквей
          </p>

          {/* Форма входа */}
          <form onSubmit={handleSignIn} className="w-full mt-7 space-y-4">
            <div>
              <label
                htmlFor="login-email"
                className="block text-sm font-medium text-neutral-900 mb-1.5"
              >
                Email
              </label>
              <div className="relative">
                <span className="pointer-events-none absolute inset-y-0 left-3.5 flex items-center text-neutral-400">
                  <svg
                    className="w-4 h-4"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.8"
                  >
                    <rect x="3" y="5" width="18" height="14" rx="2" />
                    <path d="m3 7 9 6 9-6" />
                  </svg>
                </span>
                <input
                  id="login-email"
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="name@example.com"
                  className="w-full h-12 rounded-xl border border-neutral-300 bg-white pl-10 pr-3.5 text-sm text-neutral-900 placeholder:text-neutral-400 focus:outline-none focus:border-red-600 focus:ring-2 focus:ring-red-600/15"
                />
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label
                  htmlFor="login-password"
                  className="block text-sm font-medium text-neutral-900"
                >
                  Пароль
                </label>
                <button
                  type="button"
                  onClick={handleForgotPassword}
                  className="text-xs font-medium text-red-600 hover:text-red-700 hover:underline"
                >
                  Забыли пароль?
                </button>
              </div>
              <div className="relative">
                <span className="pointer-events-none absolute inset-y-0 left-3.5 flex items-center text-neutral-400">
                  <svg
                    className="w-4 h-4"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.8"
                  >
                    <rect x="5" y="11" width="14" height="10" rx="2" />
                    <path d="M8 11V7a4 4 0 0 1 8 0v4" />
                  </svg>
                </span>
                <input
                  id="login-password"
                  type="password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Введите пароль"
                  className="w-full h-12 rounded-xl border border-neutral-300 bg-white pl-10 pr-3.5 text-sm text-neutral-900 placeholder:text-neutral-400 focus:outline-none focus:border-red-600 focus:ring-2 focus:ring-red-600/15"
                />
              </div>
            </div>

            {message && (
              <p
                className={`text-xs rounded-xl p-3 border ${
                  message.type === "error"
                    ? "text-red-700 bg-red-50 border-red-200"
                    : "text-neutral-800 bg-red-50/50 border-red-200"
                }`}
              >
                {message.text}
              </p>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="w-full h-12 rounded-xl bg-red-600 hover:bg-red-700 active:bg-red-800 text-white font-semibold text-sm flex items-center justify-center gap-2 shadow-sm transition disabled:opacity-50 cursor-pointer"
            >
              <span>{submitting ? "Входим..." : "Войти"}</span>
              <span aria-hidden="true" className="text-base leading-none">
                →
              </span>
            </button>
          </form>

          <button
            type="button"
            onClick={handleMagicLink}
            disabled={sendingLink}
            className="mt-6 inline-flex items-center justify-center gap-2 text-sm text-neutral-600 hover:text-red-600 transition disabled:opacity-50 cursor-pointer"
          >
            <svg
              className="w-4 h-4"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.8"
            >
              <rect x="3" y="5" width="18" height="14" rx="2" />
              <path d="m3 7 9 6 9-6" />
            </svg>
            <span>
              {sendingLink ? "Отправляем ссылку..." : "Получить ссылку для входа"}
            </span>
          </button>
        </div>
      </main>
    );
  }

  // Основной кабинет в едином красно-белом стиле
  if (uiVersion === "2.0") {
    return (
      <GraceAppV2
        userId={userId}
        userEmail={userEmail}
        profile={profile}
        churches={churches}
        selectedChurchId={selectedChurchId}
        onSelectChurchId={setSelectedChurchId}
        onOpenChurchFromOverview={handleOpenChurchFromOverview}
        peopleRefreshKey={peopleRefreshKey}
        onPeopleChanged={() => {
          setPeopleRefreshKey((k) => k + 1);
          refreshNewPeopleCount();
        }}
        onStructureChanged={() => {
          refreshChurches();
          refreshNewPeopleCount();
        }}
        isPastor={isPastor}
        isTribeLeader={isTribeLeader}
        canSeeOverview={canSeeOverview}
        canManageStructure={canManageStructure}
        allowedTribeIds={isTribeLeader ? allowedTribeIds ?? [] : undefined}
        formatHeaderRole={formatHeaderRole}
        uiVersion={uiVersion}
        onChangeUiVersion={handleChangeUiVersion}
        onSignOut={handleSignOut}
        submitting={submitting}
        logoError={logoError}
        onLogoError={() => setLogoError(true)}
        appTheme={appTheme}
        onChangeTheme={setAppTheme}
      />
    );
  }

  return (
    <main className="min-h-screen w-full bg-neutral-50 text-neutral-900 px-3 py-4 sm:px-6 sm:py-6">
      <div className="w-full max-w-none space-y-6">
        <header className="bg-white border border-red-100 rounded-2xl p-6 shadow-sm flex items-center gap-4">
          <div className="w-12 h-12 rounded-full bg-red-600 flex items-center justify-center overflow-hidden shrink-0">
            {!logoError ? (
              <img
                src="/logo.png"
                alt="Грейс"
                onError={() => setLogoError(true)}
                className="w-full h-full object-cover"
              />
            ) : (
              <span className="text-white font-bold text-xs">ГРЕЙС</span>
            )}
          </div>
          <div>
            <p className="text-xs uppercase tracking-wider text-red-600 font-semibold">
              Грейс • Домашние Церкви
            </p>
            <h1 className="text-xl sm:text-2xl font-bold text-neutral-900 mt-0.5">
              Единая система служения, заботы и развития Домашних Церквей
            </h1>
          </div>
        </header>

        <section className="space-y-6">
          <div className="bg-white border border-red-100 rounded-2xl p-6 shadow-sm flex flex-wrap items-center justify-between gap-4">
            <div>
              <p className="text-xs text-neutral-500">Вы вошли как</p>
              <div className="flex flex-wrap items-center gap-2">
                <p className="text-lg font-semibold text-neutral-900">
                  {profile?.full_name ?? userEmail}
                </p>
                {profile?.church_title && (
                  <span className="inline-flex items-center rounded-full border border-amber-200 bg-amber-50 px-2.5 py-0.5 text-xs font-semibold text-amber-900">
                    {profile.church_title}
                  </span>
                )}
              </div>
              <p className="text-sm text-neutral-600 mt-0.5">
                Email: {userEmail} · Роль:{" "}
                <span className="font-medium text-red-700">{formatHeaderRole(profile?.role)}</span>
              </p>
            </div>

            <div className="flex items-center gap-2">
              <div className="inline-flex rounded-xl border border-red-200 bg-red-50/70 p-0.5 text-xs font-semibold">
                <button type="button" onClick={() => handleChangeUiVersion("1.0")} className="px-2.5 py-1 rounded-lg bg-red-600 text-white cursor-pointer">1.0</button>
                <button type="button" onClick={() => handleChangeUiVersion("2.0")} className="px-2.5 py-1 rounded-lg text-neutral-700 hover:text-red-700 cursor-pointer">2.0</button>
              </div>
            </div>
            <ThemeSwitcher theme={appTheme} onChange={setAppTheme} />
            <button
              onClick={handleSignOut}
              disabled={submitting}
              className="rounded-xl border border-red-200 px-4 py-2 text-sm font-medium text-red-700 bg-white hover:bg-red-50 transition cursor-pointer"
            >
              Выйти
            </button>
          </div>

          <div className="bg-white border border-red-100 rounded-2xl p-4 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            

            <nav className="flex flex-wrap gap-1.5">
              {canSeeOverview && (
                <button
                  type="button"
                  onClick={() => setActiveTab("overview")}
                  className={`px-3 py-1.5 rounded-xl text-xs font-medium transition cursor-pointer ${
                    activeTab === "overview"
                      ? "bg-red-600 text-white shadow-xs"
                      : "bg-red-50/70 text-neutral-800 hover:bg-red-100"
                  }`}
                >
                  {isTribeLeader ? "Обзор колена" : "Обзор церкви"}
                </button>
              )}

              {isPastor && (
                <button
                  type="button"
                  onClick={() => setActiveTab("users")}
                  className={`px-3 py-1.5 rounded-xl text-xs font-medium transition cursor-pointer ${
                    activeTab === "users"
                      ? "bg-red-600 text-white shadow-xs"
                      : "bg-red-50/70 text-neutral-800 hover:bg-red-100"
                  }`}
                >
                  Пользователи и роли
                </button>
              )}

              {canManageStructure && profile && (
                <button
                  type="button"
                  onClick={() => setActiveTab("structure")}
                  className={`px-3 py-1.5 rounded-xl text-xs font-medium transition cursor-pointer ${
                    activeTab === "structure"
                      ? "bg-red-600 text-white shadow-xs"
                      : "bg-red-50/70 text-neutral-800 hover:bg-red-100"
                  }`}
                >
                  Колена и ДЦ
                </button>
              )}

              {(
                [
                  ["report", "Отчёты"],
                  ["people", "Состав ДЦ"],
                  ["readiness", "Диагностика роста"],
                  ["followups", "Задачи"],
                ] as const
              ).map(([tabKey, tabLabel]) => (
                <button
                  key={tabKey}
                  type="button"
                  onClick={() => setActiveTab(tabKey)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-medium transition cursor-pointer ${
                    activeTab === tabKey
                      ? "bg-red-600 text-white shadow-xs"
                      : "bg-red-50/70 text-neutral-800 hover:bg-red-100"
                  }`}
                >
                  {tabLabel}
                </button>
              ))}
            </nav>
          </div>

          {message && (
            <p className="text-sm text-red-800 bg-red-50 border border-red-200 rounded-xl p-3">
              {message.text}
            </p>
          )}

          {activeTab === "overview" && canSeeOverview && (
            <div className="space-y-6">
              <PastorDashboardSection
                onOpenChurch={handleOpenChurchFromOverview}
                tribeIds={isTribeLeader ? allowedTribeIds ?? [] : undefined}
              />
              {(isPastor || isTribeLeader) && (
                <PastorAnalyticsCharts
                  tribeIds={isTribeLeader ? allowedTribeIds ?? [] : undefined}
                />
              )}
            </div>
          )}

          {activeTab === "users" && isPastor && (
            <UsersRolesSection currentUserId={userId} currentRole={profile?.role ?? "dc_leader"} />
          )}

          {activeTab === "structure" && canManageStructure && profile && (
            <ChurchStructureSection
              currentUserId={userId}
              currentRole={profile.role}
              onStructureChanged={() => {
                refreshChurches();
                refreshNewPeopleCount();
              }}
            />
          )}

          {activeTab === "report" && (
            <WeeklyReportSection
              churches={churches}
              selectedChurchId={selectedChurchId}
              onSelectChurchId={setSelectedChurchId}
              userId={userId}
              peopleRefreshKey={peopleRefreshKey}
              currentRole={profile?.role ?? "dc_leader"}
              tribeIds={isTribeLeader ? allowedTribeIds ?? [] : undefined}
            />
          )}

          {activeTab === "people" && selectedChurch && (
            <PeopleSection
              homeChurchId={selectedChurch.id}
              homeChurchName={selectedChurch.name}
              churches={churches}
              onSelectChurchId={setSelectedChurchId}
              currentRole={profile?.role ?? "dc_leader"}
              tribeIds={isTribeLeader ? allowedTribeIds ?? [] : undefined}
              onPeopleChanged={() => {
                setPeopleRefreshKey((k) => k + 1);
                refreshNewPeopleCount();
              }}
            />
          )}

          {activeTab === "readiness" && selectedChurch && (
            <ReadinessSection
              homeChurchId={selectedChurch.id}
              homeChurchName={selectedChurch.name}
              userId={userId}
              peopleRefreshKey={peopleRefreshKey}
            />
          )}

          {activeTab === "followups" && selectedChurch && (
            <FollowupsSection
              homeChurchId={selectedChurch.id}
              homeChurchName={selectedChurch.name}
              churches={churches}
              onSelectChurchId={setSelectedChurchId}
              userId={userId}
              currentRole={profile?.role ?? "dc_leader"}
              peopleRefreshKey={peopleRefreshKey}
              tribeIds={isTribeLeader ? allowedTribeIds ?? [] : undefined}
            />
          )}
        </section>
      </div>
    </main>
  );
}
