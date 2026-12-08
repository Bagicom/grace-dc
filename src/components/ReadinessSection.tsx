"use client";

import { FormEvent, useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import type { PersonRow } from "@/components/PeopleSection";

export type ReadinessStage =
  | "reconciliation"
  | "healing"
  | "discipleship"
  | "equipping"
  | "service_mission";

export type StageStatus =
  | "not_started"
  | "in_progress"
  | "needs_attention"
  | "completed";

type AssessmentRow = {
  id: string;
  person_id: string;
  stage: ReadinessStage;
  status: StageStatus;
  leader_observation: string | null;
  next_step: string | null;
  assessed_by: string | null;
  assessed_at: string;
};

const STAGES: { key: ReadinessStage; label: string; hint: string }[] = [
  {
    key: "reconciliation",
    label: "1. Примирение",
    hint: "Покаяние, вера во Христа, водное крещение",
  },
  {
    key: "healing",
    label: "2. Исцеление",
    hint: "Внутренняя свобода, восстановление отношений и целостности",
  },
  {
    key: "discipleship",
    label: "3. Ученичество",
    hint: "Личная молитва, Слово, регулярная жизнь в ДЦ и церкви",
  },
  {
    key: "equipping",
    label: "4. Снаряжение",
    hint: "Духовные дары, обучение, подготовка помощника лидера",
  },
  {
    key: "service_mission",
    label: "5. Служение и миссия",
    hint: "Служение людям, евангелизм, умножение домашней церкви",
  },
];

const STATUS_LABELS: Record<StageStatus, string> = {
  not_started: "Не начат",
  in_progress: "В процессе",
  needs_attention: "Требует внимания",
  completed: "Завершён",
};

const STATUS_STYLES: Record<StageStatus, string> = {
  not_started: "bg-slate-100 text-slate-700 border-slate-200",
  in_progress: "bg-blue-50 text-blue-700 border-blue-200",
  needs_attention: "bg-amber-50 text-amber-800 border-amber-300",
  completed: "bg-emerald-50 text-emerald-700 border-emerald-200",
};

export default function ReadinessSection({
  homeChurchId,
  homeChurchName,
  userId,
  peopleRefreshKey,
}: {
  homeChurchId: string;
  homeChurchName: string;
  userId: string;
  peopleRefreshKey: number;
}) {
  const [supabase] = useState(() => createClient());

  const [people, setPeople] = useState<PersonRow[]>([]);
  const [assessments, setAssessments] = useState<AssessmentRow[]>([]);
  const [loading, setLoading] = useState(true);

  const [selectedPersonId, setSelectedPersonId] = useState("");
  const [stage, setStage] = useState<ReadinessStage>("reconciliation");
  const [status, setStatus] = useState<StageStatus>("in_progress");
  const [leaderObservation, setLeaderObservation] = useState("");
  const [nextStep, setNextStep] = useState("");

  const [submitting, setSubmitting] = useState(false);
  const [message, setMessage] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  async function loadData() {
    if (!homeChurchId) return;
    setLoading(true);

    const { data: peopleData } = await supabase
      .from("people")
      .select(
        "id, home_church_id, full_name, date_of_birth, category, first_visit_date, is_active"
      ).is("deleted_at", null)
      .eq("home_church_id", homeChurchId)
      .eq("is_active", true)
      .order("full_name", { ascending: true });

    const activePeople = (peopleData ?? []) as PersonRow[];
    setPeople(activePeople);

    const currentPersonId =
      activePeople.some((p) => p.id === selectedPersonId)
        ? selectedPersonId
        : activePeople[0]?.id ?? "";
    setSelectedPersonId(currentPersonId);

    if (activePeople.length > 0) {
      const ids = activePeople.map((p) => p.id);
      const { data: assessData } = await supabase
        .from("readiness_assessments")
        .select(
          "id, person_id, stage, status, leader_observation, next_step, assessed_by, assessed_at"
        )
        .in("person_id", ids)
        .order("assessed_at", { ascending: false });

      setAssessments((assessData ?? []) as AssessmentRow[]);
    } else {
      setAssessments([]);
    }

    setLoading(false);
  }

  useEffect(() => {
    loadData();
  }, [homeChurchId, peopleRefreshKey]);

  // Находим последнюю актуальную оценку для каждого человека и каждого этапа
  function getLatestAssessment(
    personId: string,
    targetStage: ReadinessStage
  ): AssessmentRow | undefined {
    return assessments.find(
      (a) => a.person_id === personId && a.stage === targetStage
    );
  }

  // При смене выбранного человека или этапа подставляем текущие значения для удобного обновления
  useEffect(() => {
    if (!selectedPersonId) return;
    const latest = getLatestAssessment(selectedPersonId, stage);
    if (latest) {
      setStatus(latest.status);
      setLeaderObservation(latest.leader_observation ?? "");
      setNextStep(latest.next_step ?? "");
    } else {
      setStatus("in_progress");
      setLeaderObservation("");
      setNextStep("");
    }
  }, [selectedPersonId, stage, assessments]);

  async function handleSaveAssessment(e: FormEvent) {
    e.preventDefault();
    if (!selectedPersonId) return;

    setSubmitting(true);
    setMessage(null);

    const { error } = await supabase.from("readiness_assessments").upsert(
      {
      person_id: selectedPersonId,
      stage,
      status,
      leader_observation: leaderObservation.trim() || null,
      next_step: nextStep.trim() || null,
      assessed_by: userId,
      assessed_at: new Date().toISOString(),
    },
      { onConflict: "person_id,stage" }
    );

    if (error) {
      setMessage({
        type: "error",
        text: `Не удалось сохранить оценку: ${error.message}`,
      });
      setSubmitting(false);
      return;
    }

    setMessage({
      type: "success",
      text: "Диагностика этапа сохранена.",
    });

    const latestByStage = new Map<string, string>();
    for (const row of [
      { stage, status, assessed_at: new Date().toISOString() },
      ...assessments.filter((a) => a.person_id === selectedPersonId),
    ]) {
      if (!latestByStage.has(row.stage)) {
        latestByStage.set(row.stage, row.status);
      }
    }

    let computedCurrentStage: ReadinessStage = STAGES[STAGES.length - 1].key;
    for (const st of STAGES) {
      if (latestByStage.get(st.key) !== "completed") {
        computedCurrentStage = st.key;
        break;
      }
    }

    await supabase.from("spiritual_readiness").upsert(
      {
        person_id: selectedPersonId,
        home_church_id: homeChurchId,
        current_stage: computedCurrentStage,
        status: latestByStage.get(computedCurrentStage) ?? "not_started",
        updated_at: new Date().toISOString(),
      },
      { onConflict: "person_id" }
    );

    await loadData();
    setSubmitting(false);
  }

  // Собираем список актуальных сигналов "Требует внимания" по группе
  const attentionItems: {
    person: PersonRow;
    stageLabel: string;
    assessment: AssessmentRow;
  }[] = [];

  for (const person of people) {
    for (const st of STAGES) {
      const latest = getLatestAssessment(person.id, st.key);
      if (latest && latest.status === "needs_attention") {
        attentionItems.push({
          person,
          stageLabel: st.label,
          assessment: latest,
        });
      }
    }
  }

  const selectedPerson = people.find((p) => p.id === selectedPersonId);

  return (
    <section className="bg-white border border-slate-200 rounded-xl p-6 shadow-sm space-y-6">
      <div>
        <h2 className="text-lg font-semibold">
          Диагностика духовного роста • «{homeChurchName}»
        </h2>
        <p className="text-sm text-slate-500">
          Оценка этапов пути ученика, пасторские наблюдения и следующий шаг для каждого человека.
        </p>
      </div>

      {attentionItems.length > 0 && (
        <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 space-y-2">
          <p className="text-xs font-semibold uppercase tracking-wider text-amber-800">
            Требуют особого внимания ({attentionItems.length})
          </p>
          <ul className="space-y-1.5 text-xs text-amber-950">
            {attentionItems.map((item) => (
              <li
                key={item.assessment.id}
                className="flex flex-wrap items-baseline justify-between gap-2 bg-white/80 rounded-lg px-3 py-2 border border-amber-200/70"
              >
                <div>
                  <span className="font-semibold">{item.person.full_name}</span>{" "}
                  · <span className="text-amber-800">{item.stageLabel}</span>
                  {item.assessment.leader_observation && (
                    <span className="text-slate-600">
                      {" "}
                      — {item.assessment.leader_observation}
                    </span>
                  )}
                </div>
                {item.assessment.next_step && (
                  <span className="font-medium text-slate-800">
                    Шаг: {item.assessment.next_step}
                  </span>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}

      {loading ? (
        <p className="text-sm text-slate-500">Загрузка данных диагностики...</p>
      ) : people.length === 0 ? (
        <p className="text-sm text-slate-500">
          В составе этой домашней церкви пока нет активных людей. Добавьте их в блоке «Состав домашней церкви» выше, чтобы вести диагностику.
        </p>
      ) : (
        <div className="space-y-5">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">
                Человек из группы
              </label>
              <select
                value={selectedPersonId}
                onChange={(e) => setSelectedPersonId(e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-slate-900"
              >
                {people.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.full_name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">
                Этап духовного пути
              </label>
              <select
                value={stage}
                onChange={(e) => setStage(e.target.value as ReadinessStage)}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-slate-900"
              >
                {STAGES.map((st) => (
                  <option key={st.key} value={st.key}>
                    {st.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {selectedPerson && (
            <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 space-y-2.5">
              <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                Карта этапов: {selectedPerson.full_name}
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-5 gap-2">
                {STAGES.map((st) => {
                  const latest = getLatestAssessment(selectedPerson.id, st.key);
                  const currentStatus: StageStatus =
                    latest?.status ?? "not_started";
                  const isSelected = stage === st.key;
                  return (
                    <button
                      key={st.key}
                      type="button"
                      onClick={() => setStage(st.key)}
                      className={`text-left rounded-lg border p-2.5 transition ${
                        isSelected
                          ? "ring-2 ring-slate-900 bg-white border-slate-900"
                          : "bg-white border-slate-200 hover:border-slate-300"
                      }`}
                    >
                      <p className="text-xs font-semibold text-slate-900">
                        {st.label}
                      </p>
                      <span
                        className={`inline-block mt-1.5 text-[11px] font-medium px-2 py-0.5 rounded border ${STATUS_STYLES[currentStatus]}`}
                      >
                        {STATUS_LABELS[currentStatus]}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          <form onSubmit={handleSaveAssessment} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">
                  Статус по выбранному этапу
                </label>
                <select
                  value={status}
                  onChange={(e) => setStatus(e.target.value as StageStatus)}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-slate-900"
                >
                  <option value="not_started">Не начат</option>
                  <option value="in_progress">В процессе</option>
                  <option value="needs_attention">Требует внимания</option>
                  <option value="completed">Завершён</option>
                </select>
              </div>

              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">
                  Следующий шаг
                </label>
                <input
                  type="text"
                  value={nextStep}
                  onChange={(e) => setNextStep(e.target.value)}
                  placeholder="Например: Встреча 1-на-1, курс основ веры, вовлечь в приветствие..."
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-slate-900"
                />
              </div>
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">
                Наблюдение лидера
              </label>
              <textarea
                rows={2}
                value={leaderObservation}
                onChange={(e) => setLeaderObservation(e.target.value)}
                placeholder="Что происходит в жизни человека на этом этапе, какие плоды или барьеры видны..."
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-slate-900"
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
              className="w-full rounded-lg bg-slate-900 text-white py-2.5 text-sm font-medium hover:bg-slate-800 disabled:opacity-50"
            >
              {submitting ? "Сохраняем оценку..." : "Сохранить оценку этапа"}
            </button>
          </form>
        </div>
      )}
    </section>
  );
}
