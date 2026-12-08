"use client";

import { ReactNode, useEffect, useMemo, useState } from "react";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { createClient } from "@/lib/supabase/client";

type PeriodKey = "month" | "trimester" | "halfyear" | "year";

type PageWidgetId =
  | "demographics"
  | "attendance"
  | "newPeople"
  | "tribeScale"
  | "spiritualFunnel"
  | "discipline"
  | "multiplication"
  | "healthIndex"
  | "burgundyAlerts"
  | "disciplineTable";

const DEFAULT_PAGE_WIDGET_ORDER: PageWidgetId[] = [
  "demographics",
  "attendance",
  "newPeople",
  "tribeScale",
  "spiritualFunnel",
  "discipline",
  "multiplication",
  "healthIndex",
  "burgundyAlerts",
  "disciplineTable",
];

const PAGE_WIDGET_ORDER_STORAGE_KEY = "grace_pastor_all_widgets_order_v1";

type TribeItem = {
  id: string;
  name: string;
};

type ChurchItem = {
  id: string;
  name: string;
  tribe_id: string;
  is_active: boolean;
  created_at?: string | null;
};

type PersonItem = {
  id: string;
  home_church_id: string;
  full_name: string;
  gender: string | null;
  dc_status: string | null;
  category: string | null;
  first_visit_date: string | null;
  created_at?: string | null;
  is_active: boolean;
};

type ReportItem = {
  id: string;
  home_church_id: string;
  meeting_date: string;
  total_present?: number | null;
  members_present?: number | null;
  guests_present?: number | null;
  children_present?: number | null;
  created_at?: string | null;
};

type ReadinessItem = {
  person_id: string;
  home_church_id: string;
  current_stage: string | null;
  updated_at: string;
};

type AttendanceLogItem = {
  person_id: string;
  attended: boolean;
  weekly_reports: {
    meeting_date: string;
    home_church_id: string;
  } | null;
};

const PERIOD_CONFIG: Record<
  PeriodKey,
  {
    label: string;
    shortLabel: string;
    monthsCount: number;
    weeksCount: number;
  }
> = {
  month: {
    label: "Месяц",
    shortLabel: "1 мес. / 4 нед.",
    monthsCount: 1,
    weeksCount: 4,
  },
  trimester: {
    label: "Триместр",
    shortLabel: "3 мес. / 12 нед.",
    monthsCount: 3,
    weeksCount: 12,
  },
  halfyear: {
    label: "Полугодие",
    shortLabel: "6 мес. / 24 нед.",
    monthsCount: 6,
    weeksCount: 24,
  },
  year: {
    label: "Год",
    shortLabel: "12 мес. / 52 нед.",
    monthsCount: 12,
    weeksCount: 52,
  },
};

const STAGE_LABELS: Record<string, string> = {
  reconciliation: "Примирение",
  healing: "Исцеление",
  discipleship: "Ученичество",
  equipping: "Снаряжение",
  mission: "Сужение и Миссия",
};

const STAGE_ORDER = [
  "Примирение",
  "Исцеление",
  "Ученичество",
  "Снаряжение",
  "Сужение и Миссия",
];

function getWeekStartIso(dateStr: string): string {
  const d = new Date(`${dateStr}T00:00:00`);
  if (Number.isNaN(d.getTime())) return dateStr.slice(0, 10);
  const day = d.getDay();
  const diff = day === 0 ? -6 : 1 - day;
  d.setDate(d.getDate() + diff);
  return d.toISOString().slice(0, 10);
}

function formatShortDate(iso: string): string {
  const [, m, d] = iso.split("-");
  return m && d ? `${d}.${m}` : iso;
}

function formatMonthRu(ym: string): string {
  const months = [
    "Янв",
    "Фев",
    "Мар",
    "Апр",
    "Май",
    "Июн",
    "Июл",
    "Авг",
    "Сен",
    "Окт",
    "Ноя",
    "Дек",
  ];
  const [y, m] = ym.split("-");
  const idx = Number(m) - 1;
  return idx >= 0 && idx < 12 ? `${months[idx]} ${y.slice(2)}` : ym;
}

export default function PastorAnalyticsCharts({ tribeIds }: { tribeIds?: string[] }) {
  const [supabase] = useState(() => createClient());
  const [loading, setLoading] = useState(true);
  const [selectedTribeId, setSelectedTribeId] = useState<string>("all");

  useEffect(() => {
    if (Array.isArray(tribeIds) && tribeIds.length === 1) {
      setSelectedTribeId(tribeIds[0]);
    }
  }, [tribeIds?.join(",")]);
  const [selectedPeriod, setSelectedPeriod] = useState<PeriodKey>("halfyear");

  const [widgetOrder, setWidgetOrder] = useState<PageWidgetId[]>(
    DEFAULT_PAGE_WIDGET_ORDER
  );
  const [draggedWidgetId, setDraggedWidgetId] = useState<PageWidgetId | null>(
    null
  );
  const [dragOverWidgetId, setDragOverWidgetId] = useState<PageWidgetId | null>(
    null
  );

  const [tribes, setTribes] = useState<TribeItem[]>([]);
  const [churches, setChurches] = useState<ChurchItem[]>([]);
  const [people, setPeople] = useState<PersonItem[]>([]);
  const [reports, setReports] = useState<ReportItem[]>([]);
  const [readiness, setReadiness] = useState<ReadinessItem[]>([]);
  const [attendanceLogs, setAttendanceLogs] = useState<AttendanceLogItem[]>([]);
  const [createdTaskIds, setCreatedTaskIds] = useState<Record<string, boolean>>(
    {}
  );

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(PAGE_WIDGET_ORDER_STORAGE_KEY);
      if (!saved) return;
      const parsed = JSON.parse(saved) as unknown;
      if (Array.isArray(parsed)) {
        const validSet = new Set<PageWidgetId>(DEFAULT_PAGE_WIDGET_ORDER);
        const filtered = parsed.filter((item): item is PageWidgetId =>
          validSet.has(item as PageWidgetId)
        );
        const missing = DEFAULT_PAGE_WIDGET_ORDER.filter(
          (id) => !filtered.includes(id)
        );
        if (filtered.length > 0) {
          setWidgetOrder([...filtered, ...missing]);
        }
      }
    } catch {
      // игнорируем ошибки доступа к localStorage
    }
  }, []);

  function updateWidgetOrder(next: PageWidgetId[]) {
    setWidgetOrder(next);
    try {
      window.localStorage.setItem(
        PAGE_WIDGET_ORDER_STORAGE_KEY,
        JSON.stringify(next)
      );
    } catch {
      // игнорируем ошибки доступа к localStorage
    }
  }

  function swapWidgets(fromId: PageWidgetId, toId: PageWidgetId) {
    if (fromId === toId) return;
    const next = [...widgetOrder];
    const fromIdx = next.indexOf(fromId);
    const toIdx = next.indexOf(toId);
    if (fromIdx === -1 || toIdx === -1) return;
    [next[fromIdx], next[toIdx]] = [next[toIdx], next[fromIdx]];
    updateWidgetOrder(next);
  }

  function moveWidgetByOffset(id: PageWidgetId, offset: -1 | 1) {
    const idx = widgetOrder.indexOf(id);
    if (idx === -1) return;
    const targetIdx = idx + offset;
    if (targetIdx < 0 || targetIdx >= widgetOrder.length) return;
    const next = [...widgetOrder];
    [next[idx], next[targetIdx]] = [next[targetIdx], next[idx]];
    updateWidgetOrder(next);
  }

  function handleResetWidgetOrder() {
    updateWidgetOrder(DEFAULT_PAGE_WIDGET_ORDER);
  }

  useEffect(() => {
    async function loadChartsData() {
      setLoading(true);
      const [
        { data: tData },
        { data: cData },
        { data: pData },
        { data: rData },
        { data: sData },
        { data: aData },
      ] = await Promise.all([
        supabase.from("tribes").select("id, name").is("deleted_at", null).order("name"),
        supabase
          .from("home_churches")
          .select("id, name, tribe_id, is_active, created_at").is("deleted_at", null),
        supabase
          .from("people")
          .select(
            "id, home_church_id, full_name, gender, dc_status, category, first_visit_date, created_at, is_active"
          ).is("deleted_at", null),
        supabase
          .from("weekly_reports")
          .select(
            "id, home_church_id, meeting_date, total_present, members_present, guests_present, children_present, created_at"
          )
          .order("meeting_date", { ascending: true }),
        supabase
          .from("spiritual_readiness")
          .select("person_id, home_church_id, current_stage, updated_at")
          .order("updated_at", { ascending: false }),
        supabase
          .from("attendance_logs")
          .select("person_id, attended, weekly_reports(meeting_date, home_church_id)")
          .order("created_at", { ascending: false }),
      ]);

      setTribes((tData ?? []) as TribeItem[]);
      setChurches((cData ?? []) as ChurchItem[]);
      setPeople((pData ?? []) as PersonItem[]);
      setReports((rData ?? []) as ReportItem[]);
      setReadiness((sData ?? []) as ReadinessItem[]);
      setAttendanceLogs((aData ?? []) as unknown as AttendanceLogItem[]);
      setLoading(false);
    }

    loadChartsData();
  }, [supabase]);

  const periodMeta = PERIOD_CONFIG[selectedPeriod];

  const filteredChurchIds = useMemo(() => {
    const list =
      selectedTribeId === "all"
        ? churches
        : churches.filter((c) => c.tribe_id === selectedTribeId);
    return new Set(list.map((c) => c.id));
  }, [churches, selectedTribeId]);

  const monthKeysInPeriod = useMemo(() => {
    const now = new Date();
    const keys: string[] = [];
    for (let i = periodMeta.monthsCount - 1; i >= 0; i--) {
      const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
      const ym = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(
        2,
        "0"
      )}`;
      keys.push(ym);
    }
    return keys;
  }, [periodMeta.monthsCount]);

  const periodStartIso = useMemo(() => {
    const d = new Date();
    d.setDate(d.getDate() - periodMeta.weeksCount * 7);
    return d.toISOString().slice(0, 10);
  }, [periodMeta.weeksCount]);

  const attendanceTrendData = useMemo(() => {
    const byWeek = new Map<
      string,
      { week: string; total: number; reportsCount: number }
    >();

    for (const r of reports) {
      if (!filteredChurchIds.has(r.home_church_id) || !r.meeting_date) continue;
      if (r.meeting_date.slice(0, 10) < periodStartIso) continue;

      const weekKey = getWeekStartIso(r.meeting_date);
      const total =
        r.total_present ??
        (r.members_present ?? 0) +
          (r.guests_present ?? 0) +
          (r.children_present ?? 0);

      const cur = byWeek.get(weekKey) ?? {
        week: weekKey,
        total: 0,
        reportsCount: 0,
      };
      cur.total += total;
      cur.reportsCount += 1;
      byWeek.set(weekKey, cur);
    }

    return Array.from(byWeek.values())
      .sort((a, b) => a.week.localeCompare(b.week))
      .map((item) => ({
        ...item,
        label: formatShortDate(item.week),
      }));
  }, [reports, filteredChurchIds, periodStartIso]);

  const newPeoplePeriodData = useMemo(() => {
    const map = new Map<
      string,
      { ym: string; label: string; newPeople: number; totalJoined: number }
    >();
    for (const ym of monthKeysInPeriod) {
      map.set(ym, {
        ym,
        label: formatMonthRu(ym),
        newPeople: 0,
        totalJoined: 0,
      });
    }

    for (const p of people) {
      if (!filteredChurchIds.has(p.home_church_id)) continue;
      const dateSource = p.first_visit_date || p.created_at;
      if (!dateSource) continue;
      const ym = dateSource.slice(0, 7);
      const bucket = map.get(ym);
      if (!bucket) continue;

      bucket.totalJoined += 1;
      if (p.dc_status === "новый" || p.category === "new") {
        bucket.newPeople += 1;
      }
    }

    return Array.from(map.values());
  }, [people, filteredChurchIds, monthKeysInPeriod]);

  const tribeGrowthData = useMemo(() => {
    return tribes.map((tribe) => {
      const tribeChurches = churches.filter(
        (c) => c.tribe_id === tribe.id && c.is_active
      );
      const churchIds = new Set(tribeChurches.map((c) => c.id));
      const activePeopleCount = people.filter(
        (p) => p.is_active && churchIds.has(p.home_church_id)
      ).length;

      return {
        name: tribe.name,
        dcCount: tribeChurches.length,
        peopleCount: activePeopleCount,
      };
    });
  }, [tribes, churches, people]);

  const spiritualFunnelData = useMemo(() => {
    const latestByPerson = new Map<string, string>();
    for (const row of readiness) {
      if (!filteredChurchIds.has(row.home_church_id)) continue;
      if (!latestByPerson.has(row.person_id) && row.current_stage) {
        latestByPerson.set(
          row.person_id,
          STAGE_LABELS[row.current_stage] ?? row.current_stage
        );
      }
    }

    const counts = new Map<string, number>();
    for (const st of STAGE_ORDER) counts.set(st, 0);

    for (const stage of latestByPerson.values()) {
      if (counts.has(stage)) {
        counts.set(stage, (counts.get(stage) ?? 0) + 1);
      }
    }

    return STAGE_ORDER.map((stage) => ({
      stage,
      count: counts.get(stage) ?? 0,
    }));
  }, [readiness, filteredChurchIds]);

  const tribeDisciplineData = useMemo(() => {
    const now = new Date();
    const periodWeekKeys: string[] = [];
    for (let i = 0; i < periodMeta.weeksCount; i++) {
      const d = new Date(now);
      d.setDate(d.getDate() - i * 7);
      periodWeekKeys.push(getWeekStartIso(d.toISOString().slice(0, 10)));
    }
    const currentWeekKey = periodWeekKeys[0];
    const periodWeekSet = new Set(periodWeekKeys);

    const submittedPairs = new Set<string>();
    const onTimePairs = new Set<string>();

    for (const r of reports) {
      if (!r.meeting_date) continue;
      const wk = getWeekStartIso(r.meeting_date);
      if (!periodWeekSet.has(wk)) continue;

      const pairKey = `${r.home_church_id}_${wk}`;
      submittedPairs.add(pairKey);

      if (r.created_at) {
        const meetTime = new Date(`${r.meeting_date}T00:00:00`).getTime();
        const createdTime = new Date(r.created_at).getTime();
        const diffDays = (createdTime - meetTime) / (1000 * 60 * 60 * 24);
        if (diffDays <= 4.5) {
          onTimePairs.add(pairKey);
        }
      } else {
        onTimePairs.add(pairKey);
      }
    }

    return tribes.map((tribe) => {
      const activeChurches = churches.filter(
        (c) => c.tribe_id === tribe.id && c.is_active
      );
      const totalExpected = activeChurches.length * periodWeekKeys.length;

      let submittedCount = 0;
      let onTimeCount = 0;
      let currentWeekSubmitted = 0;

      for (const ch of activeChurches) {
        if (submittedPairs.has(`${ch.id}_${currentWeekKey}`)) {
          currentWeekSubmitted += 1;
        }
        for (const wk of periodWeekKeys) {
          const key = `${ch.id}_${wk}`;
          if (submittedPairs.has(key)) submittedCount += 1;
          if (onTimePairs.has(key)) onTimeCount += 1;
        }
      }

      const completionRate =
        totalExpected > 0
          ? Math.round((submittedCount / totalExpected) * 100)
          : 0;
      const onTimeRate =
        totalExpected > 0 ? Math.round((onTimeCount / totalExpected) * 100) : 0;

      return {
        id: tribe.id,
        name: tribe.name,
        activeDcCount: activeChurches.length,
        currentWeekSubmitted,
        completionRate,
        onTimeRate,
      };
    });
  }, [tribes, churches, reports, periodMeta.weeksCount]);

  const dcMultiplicationData = useMemo(() => {
    const relevantChurches = churches.filter(
      (c) => c.is_active && filteredChurchIds.has(c.id)
    );

    return monthKeysInPeriod.map((ym) => {
      const monthEnd = `${ym}-31`;
      let totalActiveByMonth = 0;
      let openedInMonth = 0;

      for (const ch of relevantChurches) {
        const createdIso = ch.created_at
          ? ch.created_at.slice(0, 10)
          : "2000-01-01";
        if (createdIso <= monthEnd) {
          totalActiveByMonth += 1;
        }
        if (ch.created_at && ch.created_at.slice(0, 7) === ym) {
          openedInMonth += 1;
        }
      }

      return {
        ym,
        label: formatMonthRu(ym),
        totalDc: totalActiveByMonth,
        openedDc: openedInMonth,
      };
    });
  }, [churches, filteredChurchIds, monthKeysInPeriod]);

  const demographicAndLeadershipStats = useMemo(() => {
    const activePeople = people.filter(
      (p) => p.is_active && filteredChurchIds.has(p.home_church_id)
    );

    let men = 0;
    let women = 0;
    let children = 0;
    for (const p of activePeople) {
      if (p.gender === "Ж") women += 1;
      else if (p.gender === "Р" || p.category === "child") children += 1;
      else men += 1;
    }

    const latestStageByPerson = new Map<string, string>();
    for (const r of readiness) {
      if (!filteredChurchIds.has(r.home_church_id)) continue;
      if (!latestStageByPerson.has(r.person_id) && r.current_stage) {
        latestStageByPerson.set(
          r.person_id,
          STAGE_LABELS[r.current_stage] ?? r.current_stage
        );
      }
    }

    let equippingCount = 0;
    let missionCount = 0;
    for (const st of latestStageByPerson.values()) {
      if (st === "Снаряжение") equippingCount += 1;
      if (st === "Сужение и Миссия") missionCount += 1;
    }

    return {
      men,
      women,
      children,
      equippingCount,
      missionCount,
      readyForMultiplication: equippingCount + missionCount,
    };
  }, [people, readiness, filteredChurchIds]);

  const { churchHealthList, burgundyAlerts } = useMemo(() => {
    const historyByPerson = new Map<string, boolean[]>();
    for (const log of attendanceLogs) {
      if (!historyByPerson.has(log.person_id)) {
        historyByPerson.set(log.person_id, []);
      }
      historyByPerson.get(log.person_id)!.push(Boolean(log.attended));
    }

    const tribeMap = new Map(tribes.map((t) => [t.id, t.name]));
    const churchMap = new Map(churches.map((c) => [c.id, c]));

    const alerts: Array<{
      personId: string;
      fullName: string;
      churchId: string;
      churchName: string;
      tribeName: string;
    }> = [];

    for (const p of people) {
      if (!p.is_active || !filteredChurchIds.has(p.home_church_id)) continue;
      const hist = historyByPerson.get(p.id) ?? [];
      const recent = hist.slice(0, 4);
      if (recent.length > 0 && recent.filter(Boolean).length === 0) {
        const ch = churchMap.get(p.home_church_id);
        alerts.push({
          personId: p.id,
          fullName: p.full_name,
          churchId: p.home_church_id,
          churchName: ch?.name ?? "ДЦ",
          tribeName: ch ? tribeMap.get(ch.tribe_id) ?? "Колено" : "Колено",
        });
      }
    }

    const now = new Date();
    const fourWeeks: string[] = [];
    for (let i = 0; i < 4; i++) {
      const d = new Date(now);
      d.setDate(d.getDate() - i * 7);
      fourWeeks.push(getWeekStartIso(d.toISOString().slice(0, 10)));
    }
    const fourWeekSet = new Set(fourWeeks);

    const activeChurches = churches.filter(
      (c) => c.is_active && filteredChurchIds.has(c.id)
    );

    const health = activeChurches
      .map((ch) => {
        const chReports = reports.filter(
          (r) =>
            r.home_church_id === ch.id &&
            r.meeting_date &&
            fourWeekSet.has(getWeekStartIso(r.meeting_date))
        );
        const uniqueWeeks = new Set(
          chReports.map((r) => getWeekStartIso(r.meeting_date))
        );
        const reportScore = Math.min(100, Math.round((uniqueWeeks.size / 4) * 100));

        const chPeople = people.filter(
          (p) => p.is_active && p.home_church_id === ch.id
        );
        let greenCount = 0;
        for (const p of chPeople) {
          const hist = (historyByPerson.get(p.id) ?? []).slice(0, 4);
          if (hist.length >= 2 && hist.every(Boolean)) {
            greenCount += 1;
          }
        }
        const attendanceScore =
          chPeople.length > 0
            ? Math.round((greenCount / chPeople.length) * 100)
            : 50;

        const healthIndex = Math.round(reportScore * 0.6 + attendanceScore * 0.4);

        return {
          id: ch.id,
          name: ch.name,
          tribeName: tribeMap.get(ch.tribe_id) ?? "Колено",
          peopleCount: chPeople.length,
          reportScore,
          attendanceScore,
          healthIndex,
        };
      })
      .sort((a, b) => b.healthIndex - a.healthIndex);

    return { churchHealthList: health, burgundyAlerts: alerts };
  }, [attendanceLogs, people, churches, tribes, reports, filteredChurchIds]);

  async function handleCreateAlertTask(alert: {
    personId: string;
    fullName: string;
    churchId: string;
  }) {
    const {
      data: { user },
    } = await supabase.auth.getUser();

    const { error } = await supabase.from("leader_followups").insert({
      home_church_id: alert.churchId,
      person_id: alert.personId,
      title: `Связаться с ${alert.fullName} (длительный пропуск встреч ДЦ)`,
      status: "open",
      created_by: user?.id ?? null,
    });

    if (!error) {
      setCreatedTaskIds((prev) => ({ ...prev, [alert.personId]: true }));
    }
  }

  // Единый реестр всех виджетов страницы для перетаскивания и перестановки
  const allWidgetsMap: Record<
    PageWidgetId,
    { title: string; subtitle: string; fullRow?: boolean; body: ReactNode }
  > = {
    demographics: {
      title: "Состав по полу (М / Ж / Р) и готовность к умножению",
      subtitle: "Распределение членов ДЦ и людей на этапах «Снаряжение» и «Миссия»",
      fullRow: true,
      body: (
        <div className="rounded-xl border border-red-100 bg-red-50/20 px-4 py-2.5 flex items-center justify-between gap-4 overflow-x-auto whitespace-nowrap text-sm font-bold text-neutral-900">
          <div className="flex items-center gap-3 shrink-0">
            <span>Состав по полу:</span>
            <span className="inline-flex items-baseline gap-1"><span>М</span><span>{demographicAndLeadershipStats.men}</span></span>
            <span>·</span>
            <span className="inline-flex items-baseline gap-1"><span>Ж</span><span>{demographicAndLeadershipStats.women}</span></span>
            <span>·</span>
            <span className="inline-flex items-baseline gap-1"><span>Р</span><span>{demographicAndLeadershipStats.children}</span></span>
          </div>
          <span>|</span>
          <div className="flex items-center gap-2 shrink-0">
            <span>Готовность к умножению:</span>
            <span className="text-red-600">{demographicAndLeadershipStats.readyForMultiplication}</span>
            <span>(Снаряжение: {demographicAndLeadershipStats.equippingCount} · Миссия: {demographicAndLeadershipStats.missionCount})</span>
          </div>
        </div>
      ),
    },
attendance: {
      title: `Динамика посещаемости ДЦ (${periodMeta.label.toLowerCase()})`,
      subtitle: `Присутствующие из состава ДЦ за ${periodMeta.weeksCount} нед.`,
      body: (
        <div className="h-60 w-full">
          {attendanceTrendData.length === 0 ? (
            <div className="h-full flex items-center justify-center text-xs text-neutral-400">
              Нет отчётов за выбранный период
            </div>
          ) : (
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={attendanceTrendData}>
                <defs>
                  <linearGradient id="graceRedGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#DC2626" stopOpacity={0.28} />
                    <stop offset="95%" stopColor="#DC2626" stopOpacity={0.02} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="#FEE2E2" />
                <XAxis dataKey="label" tick={{ fontSize: 11 }} />
                <YAxis tick={{ fontSize: 11 }} allowDecimals={false} />
                <Tooltip />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                <Area
                  type="monotone"
                  dataKey="total"
                  name="Всего на встречах"
                  stroke="#DC2626"
                  strokeWidth={2.5}
                  fill="url(#graceRedGrad)"
                />
              </AreaChart>
            </ResponsiveContainer>
          )}
        </div>
      ),
    },
    newPeople: {
      title: `Приток новых людей (${periodMeta.label.toLowerCase()})`,
      subtitle: `Новые люди (без гостей) за ${periodMeta.monthsCount} мес.`,
      body: (
        <div className="h-60 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={newPeoplePeriodData}>
              <CartesianGrid strokeDasharray="3 3" stroke="#FEE2E2" />
              <XAxis dataKey="label" tick={{ fontSize: 11 }} />
              <YAxis tick={{ fontSize: 11 }} allowDecimals={false} />
              <Tooltip />
              <Legend wrapperStyle={{ fontSize: 12 }} />
              <Bar
                dataKey="totalJoined"
                name="Всего добавлено"
                fill="#FCA5A5"
                radius={[6, 6, 0, 0]}
              />
              <Bar
                dataKey="newPeople"
                name="Новые люди"
                fill="#DC2626"
                radius={[6, 6, 0, 0]}
              />
            </BarChart>
          </ResponsiveContainer>
        </div>
      ),
    },
    tribeScale: {
      title: "Масштаб колен: ДЦ и состав",
      subtitle: "Активные ДЦ и численность по каждому колену",
      body: (
        <div className="h-60 w-full">
          {tribeGrowthData.length === 0 ? (
            <div className="h-full flex items-center justify-center text-xs text-neutral-400">
              Колена пока не созданы
            </div>
          ) : (
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={tribeGrowthData}>
                <CartesianGrid strokeDasharray="3 3" stroke="#FEE2E2" />
                <XAxis dataKey="name" tick={{ fontSize: 11 }} />
                <YAxis tick={{ fontSize: 11 }} allowDecimals={false} />
                <Tooltip />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                <Bar
                  dataKey="dcCount"
                  name="Активных ДЦ"
                  fill="#991B1B"
                  radius={[6, 6, 0, 0]}
                />
                <Bar
                  dataKey="peopleCount"
                  name="Людей в составе"
                  fill="#EF4444"
                  radius={[6, 6, 0, 0]}
                />
              </BarChart>
            </ResponsiveContainer>
          )}
        </div>
      ),
    },
    spiritualFunnel: {
      title: "Карта духовного роста (5 этапов)",
      subtitle: "От «Примирения» до «Сужения и Миссии»",
      body: (
        <div className="h-60 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart
              data={spiritualFunnelData}
              layout="vertical"
              margin={{ left: 10, right: 16 }}
            >
              <CartesianGrid strokeDasharray="3 3" stroke="#FEE2E2" />
              <XAxis type="number" tick={{ fontSize: 11 }} allowDecimals={false} />
              <YAxis
                type="category"
                dataKey="stage"
                width={105}
                tick={{ fontSize: 11 }}
              />
              <Tooltip />
              <Bar dataKey="count" name="Человек на этапе" radius={[0, 6, 6, 0]}>
                {spiritualFunnelData.map((_, idx) => {
                  const colors = [
                    "#FCA5A5",
                    "#F87171",
                    "#EF4444",
                    "#DC2626",
                    "#991B1B",
                  ];
                  return <Cell key={idx} fill={colors[idx % colors.length]} />;
                })}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>
      ),
    },
    discipline: {
      title: `Дисциплина отчётов (${periodMeta.label.toLowerCase()})`,
      subtitle: `Сдано и подано вовремя за ${periodMeta.weeksCount} нед. (%)`,
      body: (
        <div className="h-60 w-full">
          {tribeDisciplineData.length === 0 ? (
            <div className="h-full flex items-center justify-center text-xs text-neutral-400">
              Нет данных по коленам
            </div>
          ) : (
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={tribeDisciplineData}>
                <CartesianGrid strokeDasharray="3 3" stroke="#FEE2E2" />
                <XAxis dataKey="name" tick={{ fontSize: 11 }} />
                <YAxis domain={[0, 100]} unit="%" tick={{ fontSize: 11 }} />
                <Tooltip formatter={(val) => `${val}%`} />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                <Bar
                  dataKey="completionRate"
                  name="Сдано отчётов (%)"
                  fill="#FCA5A5"
                  radius={[6, 6, 0, 0]}
                />
                <Bar
                  dataKey="onTimeRate"
                  name="Вовремя (%)"
                  radius={[6, 6, 0, 0]}
                >
                  {tribeDisciplineData.map((entry, idx) => {
                    const barColor =
                      entry.onTimeRate >= 85
                        ? "#16A34A"
                        : entry.onTimeRate >= 50
                        ? "#F59E0B"
                        : "#DC2626";
                    return <Cell key={idx} fill={barColor} />;
                  })}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          )}
        </div>
      ),
    },
    multiplication: {
      title: `Умножение ДЦ (${periodMeta.label.toLowerCase()})`,
      subtitle: `Активные и открытые ДЦ за ${periodMeta.monthsCount} мес.`,
      body: (
        <div className="h-60 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={dcMultiplicationData}>
              <defs>
                <linearGradient id="dcMultGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#991B1B" stopOpacity={0.28} />
                  <stop offset="95%" stopColor="#991B1B" stopOpacity={0.02} />
                </linearGradient>
              </defs>
              <CartesianGrid strokeDasharray="3 3" stroke="#FEE2E2" />
              <XAxis dataKey="label" tick={{ fontSize: 11 }} />
              <YAxis tick={{ fontSize: 11 }} allowDecimals={false} />
              <Tooltip />
              <Legend wrapperStyle={{ fontSize: 12 }} />
              <Area
                type="monotone"
                dataKey="totalDc"
                name="Всего активных ДЦ"
                stroke="#991B1B"
                strokeWidth={2.5}
                fill="url(#dcMultGrad)"
              />
              <Area
                type="monotone"
                dataKey="openedDc"
                name="Открыто новых ДЦ"
                stroke="#DC2626"
                strokeWidth={2}
                fillOpacity={0}
              />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      ),
    },
    healthIndex: {
      title: "Индекс здоровья домашних церквей (светофор)",
      subtitle: "Рейтинг на основе регулярности отчётов и стабильности посещения",
      body: (
        <div className="overflow-x-auto border border-red-100 rounded-xl">
          <table className="min-w-full divide-y divide-red-100 text-left text-xs">
            <thead className="bg-red-50/70 text-neutral-800 font-semibold">
              <tr>
                <th className="px-3 py-2">ДЦ / Колено</th>
                <th className="px-3 py-2">Состав</th>
                <th className="px-3 py-2">Отчёты (4 нед.)</th>
                <th className="px-3 py-2">Индекс</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-red-50 bg-white">
              {churchHealthList.map((ch) => {
                const badge =
                  ch.healthIndex >= 80
                    ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                    : ch.healthIndex >= 50
                    ? "bg-amber-50 text-amber-800 border-amber-200"
                    : "bg-red-50 text-red-700 border-red-200";
                return (
                  <tr key={ch.id} className="hover:bg-red-50/30">
                    <td className="px-3 py-2">
                      <p className="font-semibold text-neutral-900">{ch.name}</p>
                      <p className="text-[11px] text-neutral-500">{ch.tribeName}</p>
                    </td>
                    <td className="px-3 py-2 text-neutral-700">
                      {ch.peopleCount} чел.
                    </td>
                    <td className="px-3 py-2 text-neutral-700">
                      {ch.reportScore}%
                    </td>
                    <td className="px-3 py-2">
                      <span
                        className={`inline-flex items-center rounded-full border px-2 py-0.5 font-bold ${badge}`}
                      >
                        {ch.healthIndex}%
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ),
    },
    burgundyAlerts: {
      title: "Сигналы внимания: долгие пропуски («бордовые»)",
      subtitle: "Члены ДЦ, отсутствовавшие на последних встречах ДЦ",
      body:
        burgundyAlerts.length === 0 ? (
          <p className="text-xs text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-xl p-3">
            Членов ДЦ с длительными пропусками сейчас нет.
          </p>
        ) : (
          <div className="space-y-2 max-h-60 overflow-y-auto pr-1">
            {burgundyAlerts.map((alert) => {
              const done = Boolean(createdTaskIds[alert.personId]);
              return (
                <div
                  key={alert.personId}
                  className="flex items-center justify-between gap-2 rounded-xl border border-red-100 bg-red-50/30 px-3 py-2"
                >
                  <div>
                    <p className="text-xs font-bold text-neutral-900">
                      {alert.fullName}
                    </p>
                    <p className="text-[11px] text-neutral-500">
                      {alert.churchName} · {alert.tribeName}
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={done}
                    onClick={() => handleCreateAlertTask(alert)}
                    className="rounded-lg bg-red-600 text-white px-2.5 py-1 text-[11px] font-semibold hover:bg-red-700 disabled:bg-emerald-600 cursor-pointer"
                  >
                    {done ? "Задача создана" : "+ Поставить задачу"}
                  </button>
                </div>
              );
            })}
          </div>
        ),
    },
    disciplineTable: {
      title: `Сводка дисциплины отчётов по коленам (${periodMeta.shortLabel})`,
      subtitle: `Сдача отчётов за текущую неделю и за выбранный период (${periodMeta.label.toLowerCase()})`,
      fullRow: true,
      body:
        tribeDisciplineData.length === 0 ? (
          <p className="text-xs text-neutral-400">Нет данных по коленам</p>
        ) : (
          <div className="overflow-x-auto border border-red-100 rounded-xl">
            <table className="min-w-full divide-y divide-red-100 text-left text-xs sm:text-sm">
              <thead className="bg-red-50/70 text-neutral-800 font-semibold">
                <tr>
                  <th className="px-3.5 py-2.5">Колено</th>
                  <th className="px-3.5 py-2.5">Активных ДЦ</th>
                  <th className="px-3.5 py-2.5">За эту неделю</th>
                  <th className="px-3.5 py-2.5">Сдано ({periodMeta.label})</th>
                  <th className="px-3.5 py-2.5">Вовремя ({periodMeta.label})</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-red-50 bg-white">
                {tribeDisciplineData.map((row) => {
                  const badgeClass =
                    row.onTimeRate >= 85
                      ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                      : row.onTimeRate >= 50
                      ? "bg-amber-50 text-amber-800 border-amber-200"
                      : "bg-red-50 text-red-700 border-red-200";

                  return (
                    <tr key={row.id} className="hover:bg-red-50/30">
                      <td className="px-3.5 py-2.5 font-medium text-neutral-900">
                        {row.name}
                      </td>
                      <td className="px-3.5 py-2.5 text-neutral-700">
                        {row.activeDcCount}
                      </td>
                      <td className="px-3.5 py-2.5 text-neutral-700">
                        {row.currentWeekSubmitted} / {row.activeDcCount}
                      </td>
                      <td className="px-3.5 py-2.5 font-semibold text-neutral-900">
                        {row.completionRate}%
                      </td>
                      <td className="px-3.5 py-2.5">
                        <span
                          className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold ${badgeClass}`}
                        >
                          {row.onTimeRate}%
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ),
    },
  };

  if (loading) {
    return (
      <div className="bg-white border border-red-100 rounded-2xl p-6 text-sm text-neutral-500">
        Загрузка аналитики и виджетов...
      </div>
    );
  }

  const isCustomOrder =
    JSON.stringify(widgetOrder) !== JSON.stringify(DEFAULT_PAGE_WIDGET_ORDER);

  return (
    <section className="space-y-4">
      <div className="bg-white border border-red-100 rounded-2xl p-5 shadow-sm flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-xs uppercase tracking-wider font-semibold text-red-600">
            Аналитика и виджеты страницы
          </p>
          <h3 className="text-base font-bold text-neutral-900 mt-0.5">
            Показатели за период: {periodMeta.label.toLowerCase()} ({periodMeta.shortLabel})
          </h3>
          <p className="text-[11px] text-neutral-500 mt-0.5">
            Любой виджет на странице можно перетащить за ⋮⋮ или сдвинуть кнопками ← →
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div
            role="group"
            aria-label="Выбор периода графиков"
            className="inline-flex rounded-xl bg-red-50/70 p-1 border border-red-100"
          >
            {(
              [
                ["month", "Месяц"],
                ["trimester", "Триместр"],
                ["halfyear", "Полугодие"],
                ["year", "Год"],
              ] as [PeriodKey, string][]
            ).map(([key, label]) => {
              const active = selectedPeriod === key;
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => setSelectedPeriod(key)}
                  className={`px-3 py-1 rounded-lg text-xs font-semibold transition cursor-pointer ${
                    active
                      ? "bg-red-600 text-white shadow-xs"
                      : "text-neutral-700 hover:text-red-700"
                  }`}
                >
                  {label}
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-2">
            <span className="text-xs font-medium text-neutral-600">Колено:</span>
            <select
              value={selectedTribeId}
              onChange={(e) => setSelectedTribeId(e.target.value)}
              className="rounded-xl border border-neutral-300 bg-white px-3 py-1.5 text-xs font-medium text-neutral-900 focus:outline-none focus:border-red-600 focus:ring-2 focus:ring-red-600/15"
            >
              <option value="all">Все колена церкви</option>
              {tribes.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </select>
          </div>

          {isCustomOrder && (
            <button
              type="button"
              onClick={handleResetWidgetOrder}
              className="rounded-xl border border-red-200 bg-red-50/60 px-3 py-1.5 text-xs font-semibold text-red-700 hover:bg-red-100 cursor-pointer"
            >
              Сбросить порядок
            </button>
          )}
        </div>
      </div>

      {/* Единая сетка всех виджетов страницы с поддержкой перестановки */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
        {widgetOrder.map((widgetId, idx) => {
          const widget = allWidgetsMap[widgetId];
          const isDragging = draggedWidgetId === widgetId;
          const isDragOver =
            dragOverWidgetId === widgetId && draggedWidgetId !== widgetId;

          return (
            <div
              key={widgetId}
              draggable
              onDragStart={() => setDraggedWidgetId(widgetId)}
              onDragOver={(e) => {
                e.preventDefault();
                if (dragOverWidgetId !== widgetId) {
                  setDragOverWidgetId(widgetId);
                }
              }}
              onDragLeave={() => {
                if (dragOverWidgetId === widgetId) {
                  setDragOverWidgetId(null);
                }
              }}
              onDrop={(e) => {
                e.preventDefault();
                if (draggedWidgetId) {
                  swapWidgets(draggedWidgetId, widgetId);
                }
                setDraggedWidgetId(null);
                setDragOverWidgetId(null);
              }}
              onDragEnd={() => {
                setDraggedWidgetId(null);
                setDragOverWidgetId(null);
              }}
              className={`bg-white border rounded-2xl p-4 shadow-sm transition-all ${
                widget.fullRow ? "md:col-span-2 xl:col-span-3" : ""
              } ${
                isDragging
                  ? "opacity-50 border-red-400 scale-[0.99]"
                  : isDragOver
                  ? "border-red-600 ring-2 ring-red-600/20 bg-red-50/20"
                  : "border-red-100"
              }`}
            >
              <div className="mb-3 flex items-start justify-between gap-2">
                <div className="flex items-start gap-2 min-w-0">
                  <span
                    title="Перетащите виджет"
                    className="mt-0.5 select-none cursor-grab active:cursor-grabbing text-neutral-400 hover:text-red-600 font-bold text-sm leading-none px-1"
                  >
                    ⋮⋮
                  </span>
                  <div className="min-w-0">
                    <h4 className="text-sm font-bold text-neutral-900 truncate">
                      {idx + 1}. {widget.title}
                    </h4>
                    <p className="text-xs text-neutral-500">{widget.subtitle}</p>
                  </div>
                </div>

                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    disabled={idx === 0}
                    onClick={() => moveWidgetByOffset(widgetId, -1)}
                    title="Сдвинуть выше / левее"
                    className="rounded-md border border-neutral-200 bg-neutral-50 px-1.5 py-0.5 text-[11px] font-semibold text-neutral-600 hover:bg-red-50 hover:text-red-700 disabled:opacity-30 cursor-pointer"
                  >
                    ←
                  </button>
                  <button
                    type="button"
                    disabled={idx === widgetOrder.length - 1}
                    onClick={() => moveWidgetByOffset(widgetId, 1)}
                    title="Сдвинуть ниже / правее"
                    className="rounded-md border border-neutral-200 bg-neutral-50 px-1.5 py-0.5 text-[11px] font-semibold text-neutral-600 hover:bg-red-50 hover:text-red-700 disabled:opacity-30 cursor-pointer"
                  >
                    →
                  </button>
                </div>
              </div>

              {widget.body}
            </div>
          );
        })}
      </div>
    </section>
  );
}
