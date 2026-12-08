"use client";

import { Fragment, useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";

type ChurchSummaryRow = {
  id: string;
  name: string;
  meeting_address: string | null;
  is_active: boolean;
  tribe_id: string;
  tribes: { name: string; district_name: string | null } | { name: string; district_name: string | null }[] | null;
};

type PersonStatRow = {
  id: string;
  home_church_id: string;
  full_name: string;
  category: "participant" | "guest" | "child";
  is_active: boolean;
};

type MeetingSummaryRow = {
  id: string;
  home_church_id: string;
  meeting_date: string;
  topic_or_scripture: string | null;
  dc_reports:
    | {
        attendance_count: number;
        guest_count: number;
        children_count: number;
        prayer_needs: string | null;
        challenges: string | null;
      }
    | {
        attendance_count: number;
        guest_count: number;
        children_count: number;
        prayer_needs: string | null;
        challenges: string | null;
      }[]
    | null;
};

type AttentionAssessmentRow = {
  id: string;
  person_id: string;
  stage: string;
  status: string;
  leader_observation: string | null;
  next_step: string | null;
  assessed_at: string;
};

const STAGE_NAMES: Record<string, string> = {
  reconciliation: "Примирение",
  healing: "Исцеление",
  discipleship: "Ученичество",
  equipping: "Снаряжение",
  service_mission: "Служение и миссия",
};

export default function PastorDashboardSection({
  onOpenChurch,
  tribeIds,
}: {
  onOpenChurch: (churchId: string) => void;
  tribeIds?: string[];
}) {
  const [newCount, setNewCount] = useState<number>(0);
  const [supabase] = useState(() => createClient());

  const [loading, setLoading] = useState(true);
  const [churches, setChurches] = useState<ChurchSummaryRow[]>([]);
  const [people, setPeople] = useState<PersonStatRow[]>([]);
  const [meetings, setMeetings] = useState<MeetingSummaryRow[]>([]);
  const [attentionCount, setAttentionCount] = useState(0);
  const [expandedTribes, setExpandedTribes] = useState<Record<string, boolean>>({});
  const [attentionDetails, setAttentionDetails] = useState<
    {
      id: string;
      personName: string;
      churchName: string;
      stageLabel: string;
      observation: string | null;
      nextStep: string | null;
    }[]
  >([]);

  async function loadOverview() {
    setLoading(true);

    const [
      { data: churchData },
      { data: peopleData },
      { data: meetingData },
      { data: assessData },
    ] = await Promise.all([
      supabase
        .from("home_churches")
        .select("id, name, meeting_address, is_active, tribe_id, tribes ( name, district_name )").is("deleted_at", null)
        .order("name"),
      supabase
        .from("people")
        .select("id, home_church_id, full_name, category, is_active").is("deleted_at", null)
        .eq("is_active", true),
      supabase
        .from("dc_meetings")
        .select(
          `
          id,
          home_church_id,
          meeting_date,
          topic_or_scripture,
          dc_reports (
            attendance_count,
            guest_count,
            children_count,
            prayer_needs,
            challenges
          )
        `
        )
        .order("meeting_date", { ascending: false })
        .limit(50),
      supabase
        .from("readiness_assessments")
        .select("id, person_id, stage, status, leader_observation, next_step, assessed_at")
        .order("assessed_at", { ascending: false }),
    ]);

    const churchList = (churchData ?? []) as ChurchSummaryRow[];
    const peopleList = (peopleData ?? []) as PersonStatRow[];
    const meetingList = (meetingData ?? []) as MeetingSummaryRow[];
    const assessList = (assessData ?? []) as AttentionAssessmentRow[];

    setChurches(churchList);
    setPeople(peopleList);
    setMeetings(meetingList);

    // Вычисляем актуальный статус по каждой паре (человек + этап)
    const seenPairs = new Set<string>();
    const activeAttention: {
      id: string;
      personName: string;
      churchName: string;
      stageLabel: string;
      observation: string | null;
      nextStep: string | null;
    }[] = [];

    const personMap = new Map(peopleList.map((p) => [p.id, p]));
    const churchMap = new Map(churchList.map((c) => [c.id, c]));

    for (const row of assessList) {
      const pairKey = `${row.person_id}:${row.stage}`;
      if (seenPairs.has(pairKey)) continue;
      seenPairs.add(pairKey);

      if (row.status === "needs_attention") {
        const person = personMap.get(row.person_id);
        if (!person) continue;
        const church = churchMap.get(person.home_church_id);
        activeAttention.push({
          id: row.id,
          personName: person.full_name,
          churchName: church?.name ?? "ДЦ",
          stageLabel: STAGE_NAMES[row.stage] ?? row.stage,
          observation: row.leader_observation,
          nextStep: row.next_step,
        });
      }
    }

    setAttentionDetails(activeAttention);
    setAttentionCount(activeAttention.length);
    setLoading(false);
  }

  useEffect(() => {
    loadOverview();
  }, [tribeIds?.join(",")]);

  if (loading) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-6 text-sm text-slate-600">
        Загрузка сводной аналитики по коленам и домашним церквям...
      </div>
    );
  }

  const activeChurches = churches.filter((c) => c.is_active);
  const totalParticipants = people.filter((p) => p.category === "participant").length;
  const totalGuests = people.filter((p) => p.category === "guest").length;
  const totalChildren = people.filter((p) => p.category === "child").length;

  // Порог свежести отчёта — 7 дней
  const sevenDaysAgo = new Date();
  sevenDaysAgo.setDate(sevenDaysAgo.getDate() - 7);
  const cutoffDateStr = sevenDaysAgo.toISOString().slice(0, 10);

  let reportedThisWeek = 0;
  let lastWeekAttendanceSum = 0;

  const churchRows = churches.map((church) => {
    const churchPeople = people.filter((p) => p.home_church_id === church.id);
    const latestMeeting = meetings.find((m) => m.home_church_id === church.id);
    const rep = latestMeeting
      ? Array.isArray(latestMeeting.dc_reports)
        ? latestMeeting.dc_reports[0]
        : latestMeeting.dc_reports
      : null;

    const hasFreshReport =
      !!latestMeeting && latestMeeting.meeting_date >= cutoffDateStr;

    if (church.is_active && hasFreshReport) {
      reportedThisWeek += 1;
    }
    if (rep) {
      lastWeekAttendanceSum +=
        (rep.attendance_count || 0) +
        (rep.guest_count || 0) +
        (rep.children_count || 0);
    }

    const tribeObj = Array.isArray(church.tribes)
      ? church.tribes[0]
      : church.tribes;

    return {
      church,
      tribeName: tribeObj?.name ?? "Без колена",
      districtName: tribeObj?.district_name ?? null,
      rosterCount: churchPeople.length,
      latestMeeting,
      latestReport: rep,
      hasFreshReport,
    };
  });

  const tribeGroupsMap = new Map<
    string,
    {
      key: string;
      tribeName: string;
      districtName: string | null;
      totalPeople: number;
      totalChurches: number;
      submittedCount: number;
      notSubmittedCount: number;
      churches: typeof churchRows;
    }
  >();

  for (const row of churchRows) {
    const key = row.church.tribe_id ?? "no-tribe";
    let group = tribeGroupsMap.get(key);
    if (!group) {
      group = {
        key,
        tribeName: row.tribeName,
        districtName: row.districtName,
        totalPeople: 0,
        totalChurches: 0,
        submittedCount: 0,
        notSubmittedCount: 0,
        churches: [],
      };
      tribeGroupsMap.set(key, group);
    }
    group.totalPeople += row.rosterCount;
    group.totalChurches += 1;
    if (row.hasFreshReport) {
      group.submittedCount += 1;
    } else {
      group.notSubmittedCount += 1;
    }
    group.churches.push(row);
  }

  const tribeGroups = Array.from(tribeGroupsMap.values()).sort((a, b) =>
    a.tribeName.localeCompare(b.tribeName, "ru")
  );

  function toggleTribeExpand(key: string) {
    setExpandedTribes((prev) => ({ ...prev, [key]: !prev[key] }));
  }

  const recentNotes = meetings
    .map((m) => {
      const rep = Array.isArray(m.dc_reports) ? m.dc_reports[0] : m.dc_reports;
      const church = churches.find((c) => c.id === m.home_church_id);
      return {
        id: m.id,
        date: m.meeting_date,
        churchName: church?.name ?? "ДЦ",
        prayerNeeds: rep?.prayer_needs ?? null,
        challenges: rep?.challenges ?? null,
      };
    })
    .filter((item) => item.prayerNeeds || item.challenges)
    .slice(0, 5);

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-sm">
          <p className="text-xs text-slate-500">Отчёты за 7 дней</p>
          <p className="text-2xl font-bold text-slate-900 mt-1">
            {reportedThisWeek} / {activeChurches.length}
          </p>
          <p className="text-[11px] text-slate-500 mt-0.5">активных ДЦ сдали</p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-sm">
          <p className="text-xs text-slate-500">Состав всех ДЦ</p>
          <p className="text-2xl font-bold text-slate-900 mt-1">
            {people.length}
          </p>
          <p className="text-[11px] text-slate-500 mt-0.5">
            Уч: {totalParticipants} · Новых: {newCount} · Гости: {totalGuests} · Дети: {totalChildren}
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-sm">
          <p className="text-xs text-slate-500">На последних встречах</p>
          <p className="text-2xl font-bold text-emerald-700 mt-1">
            {lastWeekAttendanceSum}
          </p>
          <p className="text-[11px] text-slate-500 mt-0.5">
            человек по свежим отчётам
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-sm">
          <p className="text-xs text-slate-500">Требуют внимания</p>
          <p className="text-2xl font-bold text-amber-700 mt-1">
            {attentionCount}
          </p>
          <p className="text-[11px] text-slate-500 mt-0.5">
            сигналов по диагностике
          </p>
        </div>
      </div>

      <section className="bg-white border border-slate-200 rounded-xl p-6 shadow-sm space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-lg font-semibold">
              Состояние домашних церквей ({churches.length})
            </h2>
            <p className="text-sm text-slate-500">
              Обзор регулярности обратной связи и последних показателей по каждой ДЦ
            </p>
          </div>
          <button
            type="button"
            onClick={loadOverview}
            className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100"
          >
            Обновить
          </button>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="border-b border-slate-200 text-xs uppercase text-slate-500">
                <th className="py-2.5 pr-3 font-semibold w-12">№</th>
                <th className="py-2.5 px-3 font-semibold">Колено и расположение</th>
                <th className="py-2.5 px-3 font-semibold">Людей в колене</th>
                <th className="py-2.5 px-3 font-semibold">Всего ДЦ</th>
                <th className="py-2.5 pl-3 font-semibold">Отчёты ДЦ (сдали / не сдали)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {tribeGroups.map((tribe, tribeIdx) => {
                const isExpanded = !!expandedTribes[tribe.key];
                return (
                  <Fragment key={tribe.key}>
                    <tr className="hover:bg-slate-50/80">
                      <td className="py-3 pr-3 text-xs font-medium text-slate-500">
                        {tribeIdx + 1}
                      </td>
                      <td className="py-3 px-3">
                        <button
                          type="button"
                          onClick={() => toggleTribeExpand(tribe.key)}
                          className="inline-flex items-center gap-1.5 text-left font-semibold text-slate-900 hover:text-red-700 transition cursor-pointer"
                        >
                          <span className="text-xs text-slate-400">
                            {isExpanded ? "▾" : "▸"}
                          </span>
                          <span>{tribe.tribeName}</span>
                        </button>
                        {tribe.districtName && (
                          <p className="text-xs text-slate-500 pl-4">
                            {tribe.districtName}
                          </p>
                        )}
                      </td>
                      <td className="py-3 px-3 text-xs font-medium text-slate-800">
                        {tribe.totalPeople} чел.
                      </td>
                      <td className="py-3 px-3 text-xs font-medium text-slate-800">
                        {tribe.totalChurches} ДЦ
                      </td>
                      <td className="py-3 pl-3 text-xs">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 font-medium">
                            Сдали: {tribe.submittedCount}
                          </span>
                          <span className="px-2 py-0.5 rounded-full bg-amber-50 text-amber-800 font-medium">
                            Не сдали: {tribe.notSubmittedCount}
                          </span>
                        </div>
                      </td>
                    </tr>

                    {isExpanded && (
                      <tr className="bg-slate-50/60">
                        <td colSpan={5} className="px-4 py-3">
                          <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
                            <table className="w-full text-left border-collapse text-sm">
                              <thead>
                                <tr className="border-b border-slate-200 bg-slate-50 text-[11px] uppercase text-slate-500">
                                  <th className="py-2 pl-3 pr-2 font-semibold w-10">№</th>
                                  <th className="py-2 px-3 font-semibold">Название ДЦ и расположение</th>
                                  <th className="py-2 px-3 font-semibold">Состав ДЦ</th>
                                  <th className="py-2 px-3 font-semibold">Последний отчёт</th>
                                  <th className="py-2 pl-3 pr-3 font-semibold text-right">Действие</th>
                                </tr>
                              </thead>
                              <tbody className="divide-y divide-slate-100">
                                {tribe.churches.map(
                                  (
                                    {
                                      church,
                                      rosterCount,
                                      latestMeeting,
                                      latestReport,
                                      hasFreshReport,
                                    },
                                    dcIdx
                                  ) => (
                                    <tr key={church.id} className="hover:bg-slate-50/80">
                                      <td className="py-2.5 pl-3 pr-2 text-xs font-medium text-slate-500">
                                        {dcIdx + 1}
                                      </td>
                                      <td className="py-2.5 px-3">
                                        <p className="font-semibold text-slate-900">
                                          {church.name}
                                        </p>
                                        {church.meeting_address && (
                                          <p className="text-xs text-slate-500">
                                            {church.meeting_address}
                                          </p>
                                        )}
                                      </td>
                                      <td className="py-2.5 px-3 text-xs font-medium text-slate-800">
                                        {rosterCount} чел.
                                      </td>
                                      <td className="py-2.5 px-3">
                                        {latestMeeting ? (
                                          <div className="space-y-1">
                                            <div className="flex items-center gap-2">
                                              <span className="text-xs font-medium text-slate-900">
                                                {latestMeeting.meeting_date}
                                              </span>
                                              <span
                                                className={`text-[11px] font-medium px-2 py-0.5 rounded-full ${
                                                  hasFreshReport
                                                    ? "bg-emerald-50 text-emerald-700"
                                                    : "bg-amber-50 text-amber-800"
                                                }`}
                                              >
                                                {hasFreshReport
                                                  ? "Сдан вовремя"
                                                  : "Давно не сдавался"}
                                              </span>
                                            </div>
                                            {latestReport && (
                                              <p className="text-xs text-slate-500">
                                                Уч: {latestReport.attendance_count} · Новых: {newCount} · Гости:{" "}
                                                {latestReport.guest_count} · Дети:{" "}
                                                {latestReport.children_count}
                                              </p>
                                            )}
                                          </div>
                                        ) : (
                                          <span className="text-xs px-2 py-0.5 rounded-full bg-rose-50 text-rose-700 font-medium">
                                            Нет отчётов
                                          </span>
                                        )}
                                      </td>
                                      <td className="py-2.5 pl-3 pr-3 text-right">
                                        <button
                                          type="button"
                                          onClick={() => onOpenChurch(church.id)}
                                          className="rounded-lg border border-slate-300 px-3 py-1 text-xs font-medium text-slate-700 hover:bg-slate-900 hover:text-white hover:border-slate-900 transition cursor-pointer"
                                        >
                                          Открыть ДЦ
                                        </button>
                                      </td>
                                    </tr>
                                  )
                                )}
                              </tbody>
                            </table>
                          </div>
                        </td>
                      </tr>
                    )}
                  </Fragment>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}