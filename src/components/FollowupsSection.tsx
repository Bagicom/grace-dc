"use client";

import { FormEvent, useEffect, useState } from "react";
import { createClient, type AppRole } from "@/lib/supabase/client";
import type { PersonRow } from "@/components/PeopleSection";
import type { HomeChurchOption } from "@/components/WeeklyReportSection";

type FollowupRow = {
  id: string;
  home_church_id: string;
  person_id: string | null;
  title: string;
  notes: string | null;
  due_date: string | null;
  assigned_to: string | null;
  created_by: string | null;
  is_completed: boolean;
  completed_at: string | null;
  created_at: string;
};

type AssigneeOption = {
  id: string;
  full_name: string;
  role?: AppRole | null;
};

const ROLE_LEVEL: Record<string, number> = {
  pastor: 3,
  tribe_leader: 2,
  dc_leader: 1,
  dc_assistant: 1,
};

function canAssignRole(actorRole: AppRole, targetRole?: string | null, isSelf?: boolean): boolean {
  if (isSelf) return true;
  const actorLevel = ROLE_LEVEL[actorRole] ?? 1;
  const targetLevel = ROLE_LEVEL[targetRole ?? "dc_leader"] ?? 1;
  return targetLevel <= actorLevel;
}

type FilterMode = "open" | "completed" | "all";

export default function FollowupsSection({
  homeChurchId,
  homeChurchName,
  churches = [],
  onSelectChurchId,
  userId,
  currentRole,
  tribeIds,
  peopleRefreshKey,
}: {
  homeChurchId: string;
  homeChurchName: string;
  churches?: HomeChurchOption[];
  onSelectChurchId?: (id: string) => void;
  userId: string;
  currentRole: AppRole;
  tribeIds?: string[];
  peopleRefreshKey: number;
}) {
  const [supabase] = useState(() => createClient());
  const isSupervisor =
    (currentRole as string) === "admin" || currentRole === "pastor" || currentRole === "tribe_leader";

  const [people, setPeople] = useState<PersonRow[]>([]);
  const [assignees, setAssignees] = useState<AssigneeOption[]>([]);
  const [followups, setFollowups] = useState<FollowupRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<FilterMode>("open");

  const [title, setTitle] = useState("");
  const [personId, setPersonId] = useState("");
  const [dueDate, setDueDate] = useState("");
  const [assignedTo, setAssignedTo] = useState(userId);
  const [notes, setNotes] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const [message, setMessage] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  async function loadFollowupsData() {
    if (!homeChurchId) return;
    setLoading(true);

    let tasksQuery = supabase
      .from("leader_followups")
      .select(
        "id, home_church_id, person_id, title, notes, due_date, assigned_to, created_by, is_completed, completed_at, created_at"
      )
      .eq("home_church_id", homeChurchId);

    // Если пользователь не пастор и не лидер колена — показываем задачи, где он назначен ответственным
    if (!isSupervisor) {
      tasksQuery = tasksQuery.eq("assigned_to", userId);
    }

    const [{ data: peopleData }, { data: profilesData }, { data: taskData }] =
      await Promise.all([
        supabase
          .from("people")
          .select(
            "id, home_church_id, full_name, date_of_birth, category, first_visit_date, is_active"
          ).is("deleted_at", null)
          .eq("home_church_id", homeChurchId)
          .eq("is_active", true)
          .order("full_name", { ascending: true }),
        supabase
          .from("profiles")
          .select("id, full_name, role")
          .order("full_name", { ascending: true }),
        tasksQuery
          .order("is_completed", { ascending: true })
          .order("due_date", { ascending: true, nullsFirst: false })
          .order("created_at", { ascending: false }),
      ]);

    const loadedPeople = (peopleData ?? []) as PersonRow[];
    const loadedAssignees = ((profilesData ?? []) as AssigneeOption[]).filter((a) =>
      canAssignRole(currentRole, a.role, a.id === userId)
    );

    setPeople(loadedPeople);
    setAssignees(loadedAssignees);
    setFollowups((taskData ?? []) as FollowupRow[]);
    setAssignedTo((prev) => prev || userId);
    setLoading(false);
  }

  useEffect(() => {
    loadFollowupsData();
  }, [homeChurchId, userId, currentRole, peopleRefreshKey]);

  async function handleCreateTask(e: FormEvent) {
    e.preventDefault();
    if (!title.trim() || !homeChurchId) return;

    setSubmitting(true);
    setMessage(null);

    const targetAssignee = isSupervisor ? assignedTo || userId : userId;

    const { error } = await supabase.from("leader_followups").insert({
      home_church_id: homeChurchId,
      person_id: personId || null,
      title: title.trim(),
      notes: notes.trim() || null,
      due_date: dueDate || null,
      assigned_to: targetAssignee,
      created_by: userId,
      is_completed: false,
      completed_at: null,
    });

    if (error) {
      setMessage({
        type: "error",
        text: `Не удалось создать задачу: ${error.message}`,
      });
      setSubmitting(false);
      return;
    }

    setTitle("");
    setPersonId("");
    setDueDate("");
    setNotes("");
    setMessage({
      type: "success",
      text: "Задача добавлена и назначена ответственному.",
    });

    await loadFollowupsData();
    setSubmitting(false);
  }

  async function handleToggleComplete(task: FollowupRow) {
    setMessage(null);
    const nextCompleted = !task.is_completed;
    const { error } = await supabase
      .from("leader_followups")
      .update({
        is_completed: nextCompleted,
        completed_at: nextCompleted ? new Date().toISOString() : null,
      })
      .eq("id", task.id);

    if (error) {
      setMessage({
        type: "error",
        text: `Не удалось обновить статус задачи: ${error.message}`,
      });
      return;
    }

    await loadFollowupsData();
  }

  async function handleDeleteTask(taskId: string) {
    setMessage(null);
    const { error } = await supabase
      .from("leader_followups")
      .delete()
      .eq("id", taskId);

    if (error) {
      setMessage({
        type: "error",
        text: `Не удалось удалить задачу: ${error.message}`,
      });
      return;
    }

    await loadFollowupsData();
  }

  const personMap = new Map(people.map((p) => [p.id, p.full_name]));
  const assigneeMap = new Map(assignees.map((a) => [a.id, a.full_name]));

  const openCount = followups.filter((t) => !t.is_completed).length;
  const completedCount = followups.filter((t) => t.is_completed).length;
  const todayStr = new Date().toISOString().slice(0, 10);

  const visibleTasks = followups.filter((t) => {
    if (filter === "open") return !t.is_completed;
    if (filter === "completed") return t.is_completed;
    return true;
  });

  return (
    <section className="bg-white border border-slate-200 rounded-xl p-6 shadow-sm space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-lg font-semibold">
              {isSupervisor ? "Задачи и шаги заботы •" : "Мои задачи •"}
            </h2>
            {isSupervisor && churches.length > 0 && onSelectChurchId ? (
              <select
                aria-label="Выбор домашней церкви"
                value={homeChurchId}
                onChange={(e) => onSelectChurchId(e.target.value)}
                className="rounded-lg border border-slate-300 bg-slate-50 px-3 py-1 text-base font-semibold text-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900 cursor-pointer"
              >
                {churches.map((hc) => (
                  <option key={hc.id} value={hc.id}>
                    {hc.name}
                  </option>
                ))}
              </select>
            ) : (
              <span className="text-lg font-semibold">
                «{homeChurchName}»
              </span>
            )}
          </div>
          <p className="text-sm text-slate-500">
            {isSupervisor
              ? "Постановка поручений по людям и контроль ответственности лидеров."
              : "Здесь отображаются задачи, поставленные вам как ответственному."}
          </p>
        </div>

        <div className="flex items-center gap-2 text-xs">
          <span className="px-2.5 py-1 rounded-full bg-amber-50 text-amber-800 border border-amber-200 font-medium">
            Открыто: {openCount}
          </span>
          <span className="px-2.5 py-1 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 font-medium">
            Выполнено: {completedCount}
          </span>
        </div>
      </div>

      <form
        onSubmit={handleCreateTask}
        className="bg-slate-50 border border-slate-200 rounded-xl p-4 space-y-4"
      >
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Задача / следующий шаг *
            </label>
            <input
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Например: Позвонить и договориться о встрече 1-на-1"
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-slate-900"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Человек из группы
            </label>
            <select
              value={personId}
              onChange={(e) => setPersonId(e.target.value)}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-slate-900"
            >
              <option value="">— Общая задача по группе —</option>
              {people.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.full_name}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div
          className={`grid grid-cols-1 ${
            isSupervisor ? "sm:grid-cols-2" : "sm:grid-cols-1"
          } gap-4`}
        >
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Срок выполнения
            </label>
            <input
              type="date"
              value={dueDate}
              onChange={(e) => setDueDate(e.target.value)}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-slate-900"
            />
          </div>

          {isSupervisor && (
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Ответственный
              </label>
              <select
                value={assignedTo}
                onChange={(e) => setAssignedTo(e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-slate-900"
              >
                {assignees.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.full_name}
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>

        <div>
          <label className="block text-xs font-medium text-slate-700 mb-1">
            Детали / контекст
          </label>
          <input
            type="text"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="На что обратить внимание, о чём помолиться или что передать..."
            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-slate-900"
          />
        </div>

        {message && (
          <p
            className={`text-sm rounded-lg p-3 border ${
              message.type === "success"
                ? "bg-emerald-50 text-emerald-800 border-emerald-200"
                : "bg-red-50 text-red-700 border-red-200"
            }`}
          >
            {message.text}
          </p>
        )}

        <button
          type="submit"
          disabled={submitting}
          className="rounded-lg bg-slate-900 text-white px-4 py-2 text-sm font-medium hover:bg-slate-800 disabled:opacity-50"
        >
          {submitting ? "Сохраняем задачу..." : "+ Добавить задачу"}
        </button>
      </form>

      <div className="space-y-3">
        <div className="flex items-center gap-1.5">
          {(
            [
              ["open", `Открытые (${openCount})`],
              ["completed", `Выполненные (${completedCount})`],
              ["all", `Все (${followups.length})`],
            ] as const
          ).map(([modeKey, modeLabel]) => (
            <button
              key={modeKey}
              type="button"
              onClick={() => setFilter(modeKey)}
              className={`px-3 py-1 rounded-lg text-xs font-medium transition ${
                filter === modeKey
                  ? "bg-slate-900 text-white"
                  : "bg-slate-100 text-slate-700 hover:bg-slate-200"
              }`}
            >
              {modeLabel}
            </button>
          ))}
        </div>

        {loading ? (
          <p className="text-sm text-slate-500">Загрузка задач...</p>
        ) : visibleTasks.length === 0 ? (
          <p className="text-sm text-slate-500 py-4">
            {isSupervisor
              ? "Задач по выбранному фильтру пока нет."
              : "Назначенных вам задач по этому фильтру пока нет."}
          </p>
        ) : (
          <ul className="divide-y divide-slate-100 border border-slate-200 rounded-xl px-4">
            {visibleTasks.map((task) => {
              const isOverdue =
                !task.is_completed && !!task.due_date && task.due_date < todayStr;
              const personName = task.person_id
                ? personMap.get(task.person_id)
                : null;
              const assigneeName = task.assigned_to
                ? assigneeMap.get(task.assigned_to)
                : null;

              return (
                <li
                  key={task.id}
                  className="py-3.5 flex items-start justify-between gap-3"
                >
                  <div className="flex items-start gap-3">
                    <input
                      type="checkbox"
                      checked={task.is_completed}
                      onChange={() => handleToggleComplete(task)}
                      className="mt-1 h-4 w-4 rounded border-slate-300 text-slate-900 focus:ring-slate-900 cursor-pointer"
                    />
                    <div className="space-y-1">
                      <p
                        className={`text-sm font-medium ${
                          task.is_completed
                            ? "line-through text-slate-400"
                            : "text-slate-900"
                        }`}
                      >
                        {task.title}
                      </p>

                      <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                        {personName && (
                          <span className="font-medium text-slate-700 bg-slate-100 px-2 py-0.5 rounded">
                            {personName}
                          </span>
                        )}
                        {task.due_date && (
                          <span
                            className={`px-2 py-0.5 rounded font-medium ${
                              isOverdue
                                ? "bg-rose-50 text-rose-700"
                                : "bg-slate-100 text-slate-600"
                            }`}
                          >
                            Срок: {task.due_date}
                            {isOverdue ? " · просрочено" : ""}
                          </span>
                        )}
                        {assigneeName && (
                          <span>Ответственный: {assigneeName}</span>
                        )}
                      </div>

                      {task.notes && (
                        <p className="text-xs text-slate-600">{task.notes}</p>
                      )}
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => handleDeleteTask(task.id)}
                    className="text-xs text-slate-400 hover:text-rose-600 px-2 py-1"
                  >
                    Удалить
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </section>
  );
}
