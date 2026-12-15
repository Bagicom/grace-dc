"use client";

import { FormEvent, useEffect, useState } from "react";
import { createClient, CHURCH_TITLES, type AppRole } from "@/lib/supabase/client";

type UserProfileRow = {
  id: string;
  full_name: string;
  role: AppRole;
  church_title?: string | null;
  created_at: string;
  deleted_at?: string | null;
};

type TribeLink = {
  id: string;
  name: string;
  tribe_leader_id: string | null;
};

type ChurchLink = {
  id: string;
  name: string;
  leader_id: string | null;
  assistant_id: string | null;
};

const ROLE_LABELS: Record<AppRole, string> = {
  pastor: "Админ",
  tribe_leader: "Лидер колена",
  dc_leader: "Лидер ДЦ",
  dc_assistant: "Помощник лидера ДЦ",
};



const ROLE_RANK: Record<AppRole, number> = {
  pastor: 4,
  tribe_leader: 3,
  dc_leader: 2,
  dc_assistant: 1,
};
const ROLE_BADGES: Record<AppRole, string> = {
  pastor: "bg-purple-50 text-purple-800 border-purple-200",
  tribe_leader: "bg-indigo-50 text-indigo-800 border-indigo-200",
  dc_leader: "bg-emerald-50 text-emerald-800 border-emerald-200",
  dc_assistant: "bg-slate-100 text-slate-700 border-slate-200",
};

export default function UsersRolesSection({
  currentUserId,
  currentRole = "dc_leader",
}: {
  currentUserId: string;
  currentRole?: AppRole;
}) {
  const [supabase] = useState(() => createClient());
  const callerRank = ROLE_RANK[currentRole] ?? 1;
  const assignableRoles = (Object.keys(ROLE_LABELS) as AppRole[]).filter((r) => ROLE_RANK[r] <= callerRank);

  const [users, setUsers] = useState<UserProfileRow[]>([]);
  const [deletedUsers, setDeletedUsers] = useState<UserProfileRow[]>([]);
  const [showUsersTrash, setShowUsersTrash] = useState(false);
  const [sortBy, setSortBy] = useState<"name" | "title" | "role" | "assignments">("name");
  const [sortDir, setSortDir] = useState<"asc" | "desc">("asc");
  const [tribes, setTribes] = useState<TribeLink[]>([]);
  const [churches, setChurches] = useState<ChurchLink[]>([]);
  const [loading, setLoading] = useState(true);

  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [role, setRole] = useState<AppRole>("tribe_leader");
  const [churchTitle, setChurchTitle] = useState<string>("");
  const [submitting, setSubmitting] = useState(false);

  const [message, setMessage] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  // Редактирование пользователя (имя, сан, роль)
  const [editingUserId, setEditingUserId] = useState<string | null>(null);
  const [editUserName, setEditUserName] = useState("");
  const [editUserTitle, setEditUserTitle] = useState("");
  const [editUserRole, setEditUserRole] = useState<AppRole>("dc_leader");
  const [savingUserEdit, setSavingUserEdit] = useState(false);

  function startEditUser(u: UserProfileRow) {
    setEditingUserId(u.id);
    setEditUserName(u.full_name);
    setEditUserTitle(u.church_title ?? "");
    setEditUserRole(u.role);
  }

  async function handleSaveUserEdit(u: UserProfileRow) {
    if (!editUserName.trim()) return;
    setSavingUserEdit(true);
    setMessage(null);

    const payload: { full_name: string; church_title?: string | null; role?: AppRole } = {
      full_name: editUserName.trim(),
    };

    if (currentRole === "pastor") {
      payload.church_title = editUserTitle || null;
    }

    const canChangeRole =
      u.id !== currentUserId &&
      (ROLE_RANK[u.role] ?? 1) <= callerRank &&
      (ROLE_RANK[editUserRole] ?? 1) <= callerRank;

    if (canChangeRole) {
      payload.role = editUserRole;
    }

    const { error } = await supabase
      .from("profiles")
      .update(payload)
      .eq("id", u.id);

    if (error) {
      setMessage({
        type: "error",
        text: `Ошибка обновления пользователя: ${error.message}`,
      });
      setSavingUserEdit(false);
      return;
    }

    setEditingUserId(null);
    setMessage({
      type: "success",
      text: "Данные пользователя обновлены.",
    });
    await loadUsersAndLinks();
    setSavingUserEdit(false);
  }

  async function handleDeleteUser(u: UserProfileRow) {
    if (currentRole !== "pastor" || u.id === currentUserId) return;
    if (
      !window.confirm(
        `Переместить пользователя «${u.full_name}» в корзину? Роль и привязки сохранятся, его можно будет восстановить.`
      )
    ) {
      return;
    }

    setMessage(null);
    const { data: updatedRows, error } = await supabase
      .from("profiles")
      .update({ deleted_at: new Date().toISOString() })
      .eq("id", u.id)
      .select("id");

    if (error) {
      setMessage({
        type: "error",
        text: `Ошибка перемещения пользователя в корзину: ${error.message}`,
      });
      return;
    }

    if (!updatedRows || updatedRows.length === 0) {
      setMessage({
        type: "error",
        text: "База данных не разрешила переместить пользователя в корзину (проверьте политику UPDATE для profiles).",
      });
      return;
    }

    setEditingUserId(null);
    setMessage({
      type: "success",
      text: `Пользователь «${u.full_name}» перемещён в корзину.`,
    });
    await loadUsersAndLinks();
  }

  async function handleRestoreUser(u: UserProfileRow) {
    if (currentRole !== "pastor") return;
    setMessage(null);
    const { error } = await supabase
      .from("profiles")
      .update({ deleted_at: null })
      .eq("id", u.id);

    if (error) {
      setMessage({
        type: "error",
        text: `Ошибка восстановления пользователя: ${error.message}`,
      });
      return;
    }

    setMessage({
      type: "success",
      text: `Пользователь «${u.full_name}» восстановлен.`,
    });
    await loadUsersAndLinks();
  }

  async function loadUsersAndLinks() {
    setLoading(true);
    const [{ data: profData }, { data: tribeData }, { data: churchData }] =
      await Promise.all([
        supabase
          .from("profiles")
          .select("id, full_name, role, church_title, created_at, deleted_at")
          .order("full_name", { ascending: true }),
        supabase.from("tribes").select("id, name, tribe_leader_id").is("deleted_at", null),
        supabase
          .from("home_churches")
          .select("id, name, leader_id, assistant_id").is("deleted_at", null),
      ]);

    const allProfiles = (profData ?? []) as UserProfileRow[];
    setUsers(allProfiles.filter((item) => !item.deleted_at));
    setDeletedUsers(allProfiles.filter((item) => Boolean(item.deleted_at)));
    setTribes((tribeData ?? []) as TribeLink[]);
    setChurches((churchData ?? []) as ChurchLink[]);
    setLoading(false);
  }

  useEffect(() => {
    loadUsersAndLinks();
  }, []);

  async function handleCreateUser(e: FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setMessage(null);

    const {
      data: { session },
    } = await supabase.auth.getSession();

    if (!session?.access_token) {
      setMessage({
        type: "error",
        text: "Не найдена активная сессия. Перезайдите в систему.",
      });
      setSubmitting(false);
      return;
    }

    const res = await fetch("/api/admin/users", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${session.access_token}`,
      },
      body: JSON.stringify({
        full_name: fullName.trim(),
        email: email.trim(),
        password,
        role,
        church_title: churchTitle || null,
      }),
    });

    const data = await res.json();

    if (!res.ok) {
      setMessage({
        type: "error",
        text: data.error ?? "Не удалось создать пользователя.",
      });
      setSubmitting(false);
      return;
    }

    setFullName("");
    setEmail("");
    setPassword("");
    setChurchTitle("");
    setMessage({
      type: "success",
      text: `Аккаунт для «${data.user.full_name}» (${data.user.email}) создан с ролью «${ROLE_LABELS[role]}».`,
    });

    await loadUsersAndLinks();
    setSubmitting(false);
  }

  async function handleRoleChange(userId: string, nextRole: AppRole) {
    setMessage(null);
    const { error } = await supabase
      .from("profiles")
      .update({ role: nextRole })
      .eq("id", userId);

    if (error) {
      setMessage({
        type: "error",
        text: `Ошибка смены роли: ${error.message}`,
      });
      return;
    }

    await loadUsersAndLinks();
    setMessage({
      type: "success",
      text: "Роль пользователя обновлена.",
    });
  }

  async function handleChurchTitleChange(userId: string, nextTitle: string) {
    if (currentRole !== "pastor") return;
    setMessage(null);
    const { error } = await supabase
      .from("profiles")
      .update({ church_title: nextTitle || null })
      .eq("id", userId);

    if (error) {
      setMessage({
        type: "error",
        text: `Ошибка смены сана: ${error.message}`,
      });
      return;
    }

    await loadUsersAndLinks();
    setMessage({
      type: "success",
      text: "Церковный сан обновлён.",
    });
  }

  function getUserAssignments(userId: string): string[] {
    const labels: string[] = [];
    for (const t of tribes) {
      if (t.tribe_leader_id === userId) {
        labels.push(`Лидер колена: ${t.name}`);
      }
    }
    for (const c of churches) {
      if (c.leader_id === userId) {
        labels.push(`Лидер ДЦ: ${c.name}`);
      }
      if (c.assistant_id === userId) {
        labels.push(`Помощник ДЦ: ${c.name}`);
      }
    }
    return labels;
  }

  function toggleSort(field: "name" | "title" | "role" | "assignments") {
    if (sortBy === field) {
      setSortDir((prev) => (prev === "asc" ? "desc" : "asc"));
    } else {
      setSortBy(field);
      setSortDir("asc");
    }
  }

  const titleCounts: Record<string, number> = {};
  for (const ct of CHURCH_TITLES) {
    titleCounts[ct] = 0;
  }
  let noTitleCount = 0;
  for (const u of users) {
    const ct = (u.church_title ?? "").trim();
    if (ct) {
      titleCounts[ct] = (titleCounts[ct] ?? 0) + 1;
    } else {
      noTitleCount += 1;
    }
  }

  const roleCounts: Record<AppRole, number> = {
    pastor: 0,
    tribe_leader: 0,
    dc_leader: 0,
    dc_assistant: 0,
  };
  for (const u of users) {
    if (u.role in roleCounts) {
      roleCounts[u.role] += 1;
    }
  }

  const sortedUsers = [...users].sort((a, b) => {
    const dir = sortDir === "asc" ? 1 : -1;
    if (sortBy === "name") {
      return a.full_name.localeCompare(b.full_name, "ru", { sensitivity: "base" }) * dir;
    }
    if (sortBy === "title") {
      const ta = (a.church_title ?? "").trim();
      const tb = (b.church_title ?? "").trim();
      if (!ta && !tb) {
        return a.full_name.localeCompare(b.full_name, "ru", { sensitivity: "base" });
      }
      if (!ta) return 1;
      if (!tb) return -1;
      const cmp = ta.localeCompare(tb, "ru", { sensitivity: "base" });
      return (cmp !== 0 ? cmp : a.full_name.localeCompare(b.full_name, "ru", { sensitivity: "base" })) * dir;
    }
    if (sortBy === "role") {
      const rankDiff = ((ROLE_RANK[b.role] ?? 0) - (ROLE_RANK[a.role] ?? 0)) * dir;
      if (rankDiff !== 0) return rankDiff;
      return a.full_name.localeCompare(b.full_name, "ru", { sensitivity: "base" });
    }
    const countA = getUserAssignments(a.id).length;
    const countB = getUserAssignments(b.id).length;
    if (countA !== countB) return (countB - countA) * dir;
    return a.full_name.localeCompare(b.full_name, "ru", { sensitivity: "base" });
  });

  return (
    <div className="space-y-6">
      <section className="bg-white border border-slate-200 rounded-xl p-6 shadow-sm space-y-4">
        <div>
          <h2 className="text-lg font-semibold">
            Создать аккаунт лидера или помощника
          </h2>
          <p className="text-sm text-slate-500">
            Учётная запись создаётся сразу с подтверждённым email — человек может сразу войти в систему и быть назначен на колено или ДЦ.
          </p>
        </div>

        <form onSubmit={handleCreateUser} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Имя и фамилия *
              </label>
              <input
                type="text"
                required
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="Например: Ерлан Ахметов"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-slate-900"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Роль в системе *
              </label>
              <select
                value={role}
                onChange={(e) => setRole(e.target.value as AppRole)}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-slate-900"
              >
                {assignableRoles.map((r) => (
                  <option key={r} value={r}>
                    {ROLE_LABELS[r]}
                  </option>
                ))}
              </select>
            </div>

            {currentRole === "pastor" && (
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Церковный сан
                </label>
                <select
                  value={churchTitle}
                  onChange={(e) => setChurchTitle(e.target.value)}
                  className="w-full rounded-lg border border-amber-200 bg-white px-3 py-2 text-sm text-amber-950 focus:outline-none focus:ring-2 focus:ring-slate-900"
                >
                  <option value="">Не указан</option>
                  {CHURCH_TITLES.map((ct) => (
                    <option key={ct} value={ct}>
                      {ct}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Email *
              </label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="leader@example.com"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-slate-900"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Временный пароль *
              </label>
              <input
                type="password"
                required
                minLength={6}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Минимум 6 символов"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-slate-900"
              />
            </div>
          </div>

          {message && (
            <div
              className={`rounded-lg px-4 py-2.5 text-sm ${
                message.type === "success"
                  ? "bg-emerald-50 text-emerald-800 border border-emerald-200"
                  : "bg-red-50 text-red-800 border border-red-200"
              }`}
            >
              {message.text}
            </div>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-50 cursor-pointer"
          >
            {submitting ? "Создание..." : "Создать аккаунт"}
          </button>
        </form>
      </section>

      <section className="bg-white border border-slate-200 rounded-xl p-6 shadow-sm space-y-4">
        <div className="space-y-3">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="text-lg font-semibold">
                Все пользователи и назначенные роли ({users.length})
              </h2>
              <p className="text-sm text-slate-500">
                Привязка к коленам и домашним церквям настраивается во вкладке «Колена и ДЦ».
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-xs text-slate-400 mr-1">Сортировка:</span>
              {(
                [
                  ["name", "По алфавиту"],
                  ["title", "По сану"],
                  ["role", "По роли"],
                  ["assignments", "По привязкам"],
                ] as const
              ).map(([field, label]) => {
                const active = sortBy === field;
                return (
                  <button
                    key={field}
                    type="button"
                    onClick={() => toggleSort(field)}
                    className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-xs font-medium transition cursor-pointer ${
                      active
                        ? "border-slate-900 bg-slate-900 text-white"
                        : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
                    }`}
                  >
                    <span>{label}</span>
                    {active && (
                      <span className="text-[10px] opacity-90">
                        {sortDir === "asc" ? "↑" : "↓"}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-slate-50/80 p-3 space-y-2">
            <div className="flex flex-wrap items-center gap-1.5 text-xs">
              <span className="font-medium text-slate-500 mr-1">Роли:</span>
              <span className="inline-flex items-center gap-1 rounded-md border border-indigo-200 bg-indigo-50 px-2 py-0.5 text-indigo-900">
                Лидер колена: <strong>{roleCounts.tribe_leader}</strong>
              </span>
              <span className="inline-flex items-center gap-1 rounded-md border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-emerald-900">
                Лидер ДЦ: <strong>{roleCounts.dc_leader}</strong>
              </span>
              <span className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-0.5 text-slate-800">
                Помощник: <strong>{roleCounts.dc_assistant}</strong>
              </span>
              <span className="inline-flex items-center gap-1 rounded-md border border-purple-200 bg-purple-50 px-2 py-0.5 text-purple-900">
                Админ: <strong>{roleCounts.pastor}</strong>
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-1.5 text-xs">
              <span className="font-medium text-slate-500 mr-1">Саны:</span>
              {CHURCH_TITLES.map((ct) => (
                <span
                  key={ct}
                  className="inline-flex items-center gap-1 rounded-md border border-amber-200 bg-amber-50/90 px-2 py-0.5 text-amber-950"
                >
                  {ct}: <strong>{titleCounts[ct] ?? 0}</strong>
                </span>
              ))}
              <span className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-0.5 text-slate-600">
                Без сана: <strong>{noTitleCount}</strong>
              </span>
            </div>
          </div>
        </div>

        {loading ? (
          <p className="text-sm text-slate-500">Загрузка...</p>
        ) : sortedUsers.length === 0 ? (
          <p className="text-sm text-slate-500">Пользователи не найдены.</p>
        ) : (
          <ul className="divide-y divide-slate-100">
            {sortedUsers.map((u) => {
              const assignments = getUserAssignments(u.id);
              const isSelf = u.id === currentUserId;
              const canEditRow =
                currentRole === "pastor" ||
                (currentRole === "tribe_leader" && (ROLE_RANK[u.role] ?? 1) <= 2) ||
                (currentRole === "dc_leader" && (ROLE_RANK[u.role] ?? 1) <= 1);

              return (
                <li key={u.id} className="py-3 space-y-2.5">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-medium text-slate-900">
                          {u.full_name}
                        </span>
                        {u.church_title && (
                          <span className="inline-flex items-center rounded-full border border-amber-200 bg-amber-50 px-2.5 py-0.5 text-xs font-medium text-amber-900">
                            {u.church_title}
                          </span>
                        )}
                        {isSelf && (
                          <span className="text-xs text-slate-400">(вы)</span>
                        )}
                        <span
                          className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium ${ROLE_BADGES[u.role]}`}
                        >
                          {ROLE_LABELS[u.role]}
                        </span>
                      </div>
                      {assignments.length > 0 ? (
                        <div className="flex flex-wrap gap-1.5">
                          {assignments.map((label) => (
                            <span
                              key={label}
                              className="inline-flex items-center rounded-md bg-slate-100 px-2 py-0.5 text-xs text-slate-700"
                            >
                              {label}
                            </span>
                          ))}
                        </div>
                      ) : (
                        <p className="text-xs text-slate-400">
                          Пока не закреплён за коленом или ДЦ
                        </p>
                      )}
                    </div>

                    {canEditRow && (
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() =>
                            editingUserId === u.id
                              ? setEditingUserId(null)
                              : startEditUser(u)
                          }
                          className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                        >
                          {editingUserId === u.id ? "Отмена" : "Изменить"}
                        </button>
                      </div>
                    )}
                  </div>

                  {editingUserId === u.id && (
                    <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 flex flex-wrap items-end gap-3">
                      <div className="flex-1 min-w-[180px]">
                        <label className="block text-xs font-medium text-slate-700 mb-1">
                          Имя *
                        </label>
                        <input
                          type="text"
                          value={editUserName}
                          onChange={(e) => setEditUserName(e.target.value)}
                          className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs text-slate-900"
                        />
                      </div>

                      {currentRole === "pastor" && (
                        <div className="min-w-[160px]">
                          <label className="block text-xs font-medium text-slate-700 mb-1">
                            Церковный сан
                          </label>
                          <select
                            value={editUserTitle}
                            onChange={(e) => setEditUserTitle(e.target.value)}
                            className="w-full rounded-lg border border-amber-200 bg-white px-2.5 py-1.5 text-xs font-medium text-amber-950"
                          >
                            <option value="">Сан: не указан</option>
                            {CHURCH_TITLES.map((ct) => (
                              <option key={ct} value={ct}>
                                {ct}
                              </option>
                            ))}
                          </select>
                        </div>
                      )}

                      <div className="min-w-[160px]">
                        <label className="block text-xs font-medium text-slate-700 mb-1">
                          Роль
                        </label>
                        <select
                          value={editUserRole}
                          disabled={isSelf || (ROLE_RANK[u.role] ?? 1) > callerRank}
                          onChange={(e) => setEditUserRole(e.target.value as AppRole)}
                          className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-800 disabled:opacity-50"
                        >
                          {assignableRoles.map((r) => (
                            <option key={r} value={r}>
                              {ROLE_LABELS[r]}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          disabled={savingUserEdit || !editUserName.trim()}
                          onClick={() => handleSaveUserEdit(u)}
                          className="rounded-lg bg-slate-900 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-50 cursor-pointer"
                        >
                          {savingUserEdit ? "Сохранение..." : "Сохранить"}
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditingUserId(null)}
                          className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 cursor-pointer"
                        >
                          Отмена
                        </button>
                        {currentRole === "pastor" && !isSelf && (
                          <button
                            type="button"
                            onClick={() => handleDeleteUser(u)}
                            className="rounded-lg border border-red-200 bg-white px-3 py-1.5 text-xs font-medium text-red-700 hover:bg-red-50 cursor-pointer"
                          >
                            Удалить
                          </button>
                        )}
                      </div>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        )}

        {currentRole === "pastor" && (
          <div className="pt-2 flex flex-col items-end">
            <button
              type="button"
              onClick={() => setShowUsersTrash((v) => !v)}
              title="Корзина удалённых пользователей"
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-600 shadow-sm hover:bg-slate-50 hover:text-slate-900 cursor-pointer"
            >
              <svg
                xmlns="http://www.w3.org/2000/svg"
                viewBox="0 0 20 20"
                fill="currentColor"
                className="h-4 w-4 text-slate-500"
              >
                <path
                  fillRule="evenodd"
                  d="M8.75 1A2.75 2.75 0 006 3.75v.443c-.795.077-1.584.176-2.365.298a.75.75 0 10.23 1.482l.149-.022.841 10.518A2.75 2.75 0 007.596 19h4.807a2.75 2.75 0 002.742-2.53l.841-10.52.149.023a.75.75 0 00.23-1.482A41.03 41.03 0 0014 4.193V3.75A2.75 2.75 0 0011.25 1h-2.5zM10 4c.84 0 1.673.025 2.5.075V3.75c0-.69-.56-1.25-1.25-1.25h-2.5c-.69 0-1.25.56-1.25 1.25v.325C8.327 4.025 9.16 4 10 4zM8.58 7.72a.75.75 0 00-1.5.06l.3 7.5a.75.75 0 101.5-.06l-.3-7.5zm4.34.06a.75.75 0 10-1.5-.06l-.3 7.5a.75.75 0 101.5.06l.3-7.5z"
                  clipRule="evenodd"
                />
              </svg>
              {deletedUsers.length > 0 && (
                <span className="rounded-full bg-slate-100 px-1.5 py-0.5 text-[11px] font-semibold text-slate-700">
                  {deletedUsers.length}
                </span>
              )}
            </button>

            {showUsersTrash && (
              <div className="mt-2 w-full max-w-none rounded-xl border border-slate-200 bg-white p-3 shadow-lg space-y-2 text-xs">
                <div className="flex items-center justify-between border-b border-slate-100 pb-1.5">
                  <span className="font-semibold text-slate-800">
                    Корзина ({deletedUsers.length})
                  </span>
                  <button
                    type="button"
                    onClick={() => setShowUsersTrash(false)}
                    className="text-slate-400 hover:text-slate-600 cursor-pointer"
                  >
                    ✕
                  </button>
                </div>

                {deletedUsers.length === 0 ? (
                  <p className="text-slate-400 py-1">Корзина пуста</p>
                ) : (
                  <ul className="max-h-56 overflow-y-auto divide-y divide-slate-100">
                    {deletedUsers.map((du) => (
                      <li key={du.id} className="py-1.5 flex items-center justify-between gap-2">
                        <div className="min-w-0">
                          <p className="truncate font-medium text-slate-900">{du.full_name}</p>
                          <p className="text-[11px] text-slate-400">
                            {ROLE_LABELS[du.role] ?? du.role}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleRestoreUser(du)}
                          className="shrink-0 rounded-md bg-emerald-600 px-2 py-1 text-[11px] font-semibold text-white hover:bg-emerald-700 cursor-pointer"
                        >
                          Восстановить
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            )}
          </div>
        )}
      </section>
    </div>
  );
}
