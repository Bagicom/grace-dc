"use client";

import * as XLSX from "xlsx";

import { FormEvent, Fragment, useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import type { PersonCategory, PersonRow } from "@/components/PeopleSection";

export type HomeChurchOption = {
  id: string;
  name: string;
  meeting_address: string | null;
  is_active: boolean;
  tribe_id?: string | null;
};

type AttendanceStatus = "present" | "absent" | "excused";

type AttendanceDraft = {
  status: AttendanceStatus;
  note: string;
};

type SubmittedReportItem = {
  id: string;
  meeting_date: string;
  topic_or_scripture: string | null;
  submitted_at: string | null;
  home_church_id?: string | null;
  home_churches:
    | {
        id?: string;
        name: string;
        tribe_id?: string | null;
        tribes?: { name: string } | { name: string }[] | null;
      }
    | {
        id?: string;
        name: string;
        tribe_id?: string | null;
        tribes?: { name: string } | { name: string }[] | null;
      }[]
    | null;
  dc_reports:
    | {
        attendance_count: number;
        guest_count: number;
        children_count: number;
        testimonies: string | null;
        prayer_needs: string | null;
        challenges: string | null;
        next_steps: string | null;
      }
    | {
        attendance_count: number;
        guest_count: number;
        children_count: number;
        testimonies: string | null;
        prayer_needs: string | null;
        challenges: string | null;
        next_steps: string | null;
      }[]
    | null;
  attendance_records?: {
    id: string;
    status: AttendanceStatus;
    note: string | null;
    people: { full_name: string; category: PersonCategory; church_title?: string | null } | { full_name: string; category: PersonCategory; church_title?: string | null }[] | null;
  }[];
};

const CATEGORY_SHORT: Record<string, string> = {
  member: "Член ДЦ",
  guest: "Гость",
  child: "Ребёнок",
  "член ДЦ": "член ДЦ",
  "гость": "гость",
  "новый": "новый",
  "служитель": "служитель",
};


  function extractTaggedBlock(raw: string | null | undefined, tag: string, fallbackTag?: string): { tagged: string; rest: string } {
    if (!raw) return { tagged: "", rest: "" };
    const lines = raw.split("\n");
    const taggedLines: string[] = [];
    const restLines: string[] = [];
    const prefixes = [`[${tag}]`, ...(fallbackTag ? [`[${fallbackTag}]`] : [])];

    for (const line of lines) {
      const trimmed = line.trimStart();
      const matchedPrefix = prefixes.find((pfx) => trimmed.startsWith(pfx));
      if (matchedPrefix) {
        taggedLines.push(trimmed.slice(matchedPrefix.length).trim());
      } else {
        restLines.push(line);
      }
    }

    return {
      tagged: taggedLines.join("\n").trim(),
      rest: restLines.join("\n").trim(),
    };
  }

  function composeTaggedField(tag: string, taggedValue: string, baseValue: string): string | null {
    const cleanTagged = taggedValue.trim();
    const cleanBase = baseValue.trim();
    const parts: string[] = [];
    if (cleanTagged) parts.push(`[${tag}] ${cleanTagged}`);
    if (cleanBase) parts.push(cleanBase);
    return parts.length > 0 ? parts.join("\n") : null;
  }

export default function WeeklyReportSection({
  churches,
  selectedChurchId,
  onSelectChurchId,
  userId,
  peopleRefreshKey,
  currentRole = "dc_leader",
  tribeIds,
}: {
  churches: HomeChurchOption[];
  selectedChurchId: string;
  onSelectChurchId: (id: string) => void;
  userId: string;
  peopleRefreshKey: number;
  currentRole?: string;
  tribeIds?: string[];
}) {
  const [supabase] = useState(() => createClient());

  
  const isTribeLevelReport =
    currentRole === "tribe_leader" || currentRole === "pastor";
const [meetingDate, setMeetingDate] = useState(() =>
    new Date().toISOString().slice(0, 10)
  );
  const [topicOrScripture, setTopicOrScripture] = useState("");

  const [roster, setRoster] = useState<PersonRow[]>([]);
  const [attendanceMap, setAttendanceMap] = useState<
    Record<string, AttendanceDraft>
  >({});
  const [sundayMap, setSundayMap] = useState<
    Record<string, AttendanceDraft>
  >({});
  const [selectedRosterPersonId, setSelectedRosterPersonId] = useState<string>("");
  const [addedRosterIds, setAddedRosterIds] = useState<string[]>([]);
  const [tribesList, setTribesList] = useState<{ id: string; name: string }[]>([]);
  const [dcLeadersAndAssistants, setDcLeadersAndAssistants] = useState<{ id: string; full_name: string; role: string; church_title?: string | null; home_church_id?: string | null }[]>([]);
  const [selectedHomeworkChurchId, setSelectedHomeworkChurchId] = useState<string>("");
  const [loadingRoster, setLoadingRoster] = useState(false);

  const [attendanceCount, setAttendanceCount] = useState(0);
  const [guestCount, setGuestCount] = useState(0);
  const [childrenCount, setChildrenCount] = useState(0);

  const [kneeOverview, setKneeOverview] = useState("");
  const [homesSummary, setHomesSummary] = useState("");
  const [testimonies, setTestimonies] = useState("");
  const [prayerNeeds, setPrayerNeeds] = useState("");
  const [challenges, setChallenges] = useState("");
  const [nextSteps, setNextSteps] = useState("");

  const [submitting, setSubmitting] = useState(false);

  const [quickPersonName, setQuickPersonName] = useState("");
  const [quickPersonStatus, setQuickPersonStatus] = useState<"member" | "новый" | "гость" | "ребёнок">("новый");
  const [addingQuickPerson, setAddingQuickPerson] = useState(false);

  async function handleQuickAddPerson() {
    const cleanName = quickPersonName.trim();
    if (!cleanName || !selectedChurchId) return;

    setAddingQuickPerson(true);
    setStatusMessage(null);

    const mappedCategory: PersonCategory =
      quickPersonStatus === "ребёнок"
        ? "child"
        : quickPersonStatus === "гость"
        ? "guest"
        : "member";

    const { data: created, error } = await supabase
      .from("people")
      .insert({
        home_church_id: isTribeLevelReport ? null : selectedChurchId,
        full_name: cleanName,
        category: mappedCategory,
        dc_status: quickPersonStatus,
        is_active: true,
      })
      .select("id, home_church_id, full_name, date_of_birth, category, dc_status, first_visit_date, is_active")
      .single();

    setAddingQuickPerson(false);

    if (error || !created) {
      setStatusMessage({
        type: "error",
        text: `Не удалось добавить человека: ${error?.message ?? "ошибка"}`,
      });
      return;
    }

    const addedPerson = created as PersonRow;
    const nextRoster = [...roster, addedPerson].sort((a, b) =>
      a.full_name.localeCompare(b.full_name, "ru")
    );
    const nextAttendance: Record<string, AttendanceDraft> = {
      ...attendanceMap,
      [addedPerson.id]: { status: "present", note: "" },
    };

    setRoster(nextRoster);
    setAddedRosterIds((prev) => (prev.includes(addedPerson.id) ? prev : [...prev, addedPerson.id]));
    setAttendanceMap(nextAttendance);
    recalculateTotals(nextRoster, nextAttendance);
    setQuickPersonName("");
    setStatusMessage({
      type: "success",
      text: `${addedPerson.full_name} добавлен(а) в состав ДЦ и отмечен(а) как «Был».`,
    });
  }

  const [statusMessage, setStatusMessage] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  const [reports, setReports] = useState<SubmittedReportItem[]>([]);
  const [attentionDetails, setAttentionDetails] = useState<
    {
      id: string;
      personName: string;
      churchTitle: string | null;
      churchName: string;
      stageLabel: string;
      observation: string | null;
      nextStep: string | null;
    }[]
  >([]);
  const [loadingReports, setLoadingReports] = useState(true);
  const [expandedReportTribes, setExpandedReportTribes] = useState<Record<string, boolean>>({});
  const [expandedReportChurches, setExpandedReportChurches] = useState<Record<string, boolean>>({});

  function recalculateTotals(
    peopleList: PersonRow[],
    drafts: Record<string, AttendanceDraft>
  ) {
    let participants = 0;
    let guests = 0;
    let children = 0;

    for (const person of peopleList) {
      const st = drafts[person.id]?.status ?? "present";
      if (st === "present") {
        if (person.category === "member") participants += 1;
        else if (person.category === "guest") guests += 1;
        else if (person.category === "child") children += 1;
      }
    }

    setAttendanceCount(participants);
    setGuestCount(guests);
    setChildrenCount(children);
  }

  useEffect(() => {
    async function loadRoster() {
      if (!isTribeLevelReport && !selectedChurchId) {
        setRoster([]);
        setAttendanceMap({});
        return;
      }
      setLoadingRoster(true);
      const { data, error } = await supabase
        .from("people")
        .select("id, home_church_id, full_name, date_of_birth, category, first_visit_date, is_active, dc_status, church_title").is("deleted_at", null)
        .eq("home_church_id", selectedChurchId)
        .eq("is_active", true)
        .order("full_name", { ascending: true });

      if (!error && data) {
        const activeList = data as PersonRow[];
        setRoster(activeList);

        const nextDrafts: Record<string, AttendanceDraft> = {};
        for (const p of activeList) {
          nextDrafts[p.id] = {
            status: "absent",
            note: "",
          };
        }
        setAddedRosterIds([]);
        setSelectedRosterPersonId("");
        setAttendanceMap(nextDrafts);
        recalculateTotals(activeList, nextDrafts);
      }
      setLoadingRoster(false);
    }

    loadRoster();
  }, [selectedChurchId, peopleRefreshKey]);

  function updateSundayAttendance(
    personId: string,
    patch: Partial<AttendanceDraft>
  ) {
    setSundayMap((prev) => {
      const current = prev[personId] ?? { status: "present", note: "" };
      const updated = {
        ...prev,
        [personId]: { ...current, ...patch },
      };
      if (typeof window !== "undefined") {
        try {
          window.localStorage.setItem(`grace_sunday_draft_${personId}`, JSON.stringify(updated[personId]));
          const metaKey = `grace_person_meta_${personId}`;
          const rawMeta = window.localStorage.getItem(metaKey);
          const parsedMeta = rawMeta ? JSON.parse(rawMeta) : {};
          const prevSun = Array.isArray(parsedMeta.sunday_attendance) ? parsedMeta.sunday_attendance : [];
          const nextEntry = { date: meetingDate, attended: updated[personId].status === "present" };
          const deduped = [nextEntry, ...prevSun.filter((x: { date?: string }) => x.date !== meetingDate)].slice(0, 12);
          window.localStorage.setItem(metaKey, JSON.stringify({ ...parsedMeta, sunday_attendance: deduped }));
        } catch {
          // игнорируем ошибки хранилища
        }
      }
      return updated;
    });
  }

  function handleAddRosterPerson(personId: string) {
    if (!personId) return;
    setAddedRosterIds((prev) => (prev.includes(personId) ? prev : [...prev, personId]));
    setAttendanceMap((prev) => {
      const updated = {
        ...prev,
        [personId]: { status: "present" as AttendanceStatus, note: prev[personId]?.note ?? "" },
      };
      recalculateTotals(roster, updated);
      return updated;
    });
    setSundayMap((prev) => ({
      ...prev,
      [personId]: { status: "present" as AttendanceStatus, note: prev[personId]?.note ?? "" },
    }));
    setSelectedRosterPersonId("");
  }

  function handleRemoveRosterPerson(personId: string) {
    setAddedRosterIds((prev) => prev.filter((id) => id !== personId));
    setAttendanceMap((prev) => {
      const updated = {
        ...prev,
        [personId]: { status: "absent" as AttendanceStatus, note: "" },
      };
      recalculateTotals(roster, updated);
      return updated;
    });
  }

  function updatePersonAttendance(
    personId: string,
    patch: Partial<AttendanceDraft>
  ) {
    setAttendanceMap((prev) => {
      const current = prev[personId] ?? { status: "present", note: "" };
      const updated = {
        ...prev,
        [personId]: { ...current, ...patch },
      };
      recalculateTotals(roster, updated);
      return updated;
    });
  }

  async function loadLeadersAndAssistants() {
    const allowedChurchIds = churches.map((c) => c.id);
    if (allowedChurchIds.length === 0) {
      setDcLeadersAndAssistants([]);
      return;
    }

    const { data: churchRows } = await supabase
      .from("home_churches")
      .select("id, name, leader_id, assistant_id")
      .in("id", allowedChurchIds)
      .is("deleted_at", null);

    const roleByUserId = new Map<string, "dc_leader" | "dc_assistant">();
    const churchIdByUserId = new Map<string, string>();
    for (const ch of (churchRows ?? []) as { id: string; name: string; leader_id: string | null; assistant_id: string | null }[]) {
      if (ch.leader_id) {
        roleByUserId.set(ch.leader_id, "dc_leader");
        if (!churchIdByUserId.has(ch.leader_id)) {
          churchIdByUserId.set(ch.leader_id, ch.id);
        }
      }
      if (ch.assistant_id) {
        if (!roleByUserId.has(ch.assistant_id)) {
          roleByUserId.set(ch.assistant_id, "dc_assistant");
        }
        if (!churchIdByUserId.has(ch.assistant_id)) {
          churchIdByUserId.set(ch.assistant_id, ch.id);
        }
      }
    }

    const userIds = Array.from(roleByUserId.keys());
    if (userIds.length === 0) {
      setDcLeadersAndAssistants([]);
      return;
    }

    const { data: profs } = await supabase
      .from("profiles")
      .select("id, full_name, role, church_title")
      .in("id", userIds);

    const profileList = (profs ?? []) as { id: string; full_name: string; role?: string | null; church_title?: string | null }[];
    const fullNames = profileList.map((item) => item.full_name).filter(Boolean);

    const { data: existingPeople } = await supabase
      .from("people")
      .select("id, full_name, home_church_id")
      .in("full_name", fullNames)
      .is("deleted_at", null);

    const peopleByName = new Map<string, { id: string; home_church_id: string }>();
    for (const row of (existingPeople ?? []) as { id: string; full_name: string; home_church_id: string }[]) {
      if (!peopleByName.has(row.full_name)) {
        peopleByName.set(row.full_name, row);
      }
    }

    const fallbackChurchId = allowedChurchIds[0];
    const resolvedRows: Array<{
      id: string;
      full_name: string;
      role: string;
      church_title: string | null;
      home_church_id: string | null;
    }> = [];

    for (const item of profileList) {
      let personRecord = peopleByName.get(item.full_name);
      const targetChurchId = churchIdByUserId.get(item.id) ?? fallbackChurchId;

      if (!personRecord && targetChurchId) {
        const { data: insertedPerson, error: insertPersonErr } = await supabase
          .from("people")
          .insert({
            home_church_id: targetChurchId,
            full_name: item.full_name,
            category: "member",
            dc_status: "member",
            is_active: true,
          })
          .select("id, home_church_id")
          .single();

        if (!insertPersonErr && insertedPerson) {
          personRecord = insertedPerson as { id: string; home_church_id: string };
          peopleByName.set(item.full_name, personRecord);
        }
      }

      if (personRecord) {
        resolvedRows.push({
          id: personRecord.id,
          full_name: item.full_name,
          role: roleByUserId.get(item.id) ?? item.role ?? "dc_leader",
          church_title: item.church_title ?? null,
          home_church_id: personRecord.home_church_id,
        });
      }
    }

    resolvedRows.sort((a, b) => a.full_name.localeCompare(b.full_name, "ru"));
    setDcLeadersAndAssistants(resolvedRows);
  }

  useEffect(() => {
let active = true;
(async () => {
  const { data, error } = await supabase
    .from("tribes")
    .select("id, name");
  if (!active || error || !data) return;
  setTribesList(data as { id: string; name: string }[]);
})();
return () => {
  active = false;
};
}, [supabase]);

  useEffect(() => {
    if (isTribeLevelReport) {
      loadLeadersAndAssistants();
    }
  }, [isTribeLevelReport, churches.length, tribeIds?.join(",")]);

  async function loadReports() {
    setLoadingReports(true);
    const { data, error } = await supabase
      .from("dc_meetings")
      .select(
        `
        id,
        meeting_date,
        topic_or_scripture,
        submitted_at,
        submitted_by,
        home_church_id,
        home_churches ( id, name, tribe_id, tribes ( name ) ),
        dc_reports (
          attendance_count,
          guest_count,
          children_count,
          testimonies,
          prayer_needs,
          challenges,
          next_steps
        ),
        attendance_records (
          id,
          status,
          note,
          people ( full_name, home_church_id, category, church_title, dc_status )
        )
      `
      )
      .order("meeting_date", { ascending: false })
      .limit(100);

    if (!error && data) {
      const typed = data as SubmittedReportItem[];
      const canSeeTribeReports =
        currentRole === "admin" ||
        currentRole === "pastor" ||
        currentRole === "tribe_leader";
      const visibleReports = canSeeTribeReports
        ? typed
        : typed.filter((item) => Boolean(item.home_church_id));
      setReports(visibleReports);
    }

    const STAGE_NAMES: Record<string, string> = {
      first_visit: "1. Первое посещение",
      regular_visitor: "2. Регулярное посещение",
      dc_member: "3. Член ДЦ",
      encounter: "4. Инкаунтер",
      baptism: "5. Водное крещение",
      ministry: "6. Служение",
      leadership_school: "7. Школа лидерства",
      dc_assistant: "8. Помощник ДЦ",
      future_dc_leader: "9. Будущий лидер ДЦ",
    };

    const [{ data: allPeople }, { data: allChurches }, { data: assessData }] = await Promise.all([
      supabase.from("people").select("id, home_church_id, full_name, church_title, is_active").is("deleted_at", null).eq("is_active", true),
      supabase.from("home_churches").select("id, name").is("deleted_at", null),
      supabase
        .from("readiness_assessments")
        .select("id, person_id, stage, status, leader_observation, next_step, assessed_at")
        .order("assessed_at", { ascending: false }),
    ]);

    const personMap = new Map(((allPeople ?? []) as Array<{ id: string; home_church_id: string; full_name: string; church_title?: string | null }>).map((item) => [item.id, item]));
    const churchMap = new Map(((allChurches ?? []) as Array<{ id: string; name: string }>).map((item) => [item.id, item]));
    const seenPairs = new Set<string>();
    const activeAttention: {
      id: string;
      personName: string;
      churchTitle: string | null;
      churchName: string;
      stageLabel: string;
      observation: string | null;
      nextStep: string | null;
    }[] = [];

    for (const row of (assessData ?? []) as Array<{
      id: string;
      person_id: string;
      stage: string;
      status: string;
      leader_observation: string | null;
      next_step: string | null;
    }>) {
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
          churchTitle: person.church_title ?? null,
          churchName: church?.name ?? "ДЦ",
          stageLabel: STAGE_NAMES[row.stage] ?? row.stage,
          observation: row.leader_observation,
          nextStep: row.next_step,
        });
      }
    }

    setAttentionDetails(activeAttention);
    setLoadingReports(false);
  }

  useEffect(() => {
    loadReports();
  }, []);

  
  async function createPostReportFollowups(
    _currentMeetingId: string,
    currentMeetingDate: string,
    currentRoster: PersonRow[],
    currentAttendance: Record<string, AttendanceDraft>
  ) {
    if (!selectedChurchId || currentRoster.length === 0) return;

    try {
      const { data: prevMeetings } = await supabase
        .from("dc_meetings")
        .select("id, meeting_date")
        .eq("home_church_id", selectedChurchId)
        .lt("meeting_date", currentMeetingDate)
        .order("meeting_date", { ascending: false })
        .limit(1);

      const prevMeetingId = prevMeetings?.[0]?.id ?? null;
      const prevAbsentSet = new Set<string>();

      if (prevMeetingId) {
        const { data: prevRecords } = await supabase
          .from("attendance_records")
          .select("person_id, status")
          .eq("meeting_id", prevMeetingId);

        for (const r of prevRecords ?? []) {
          if (r.status === "absent") {
            prevAbsentSet.add(r.person_id);
          }
        }
      }

      const dueDateObj = new Date(currentMeetingDate || Date.now());
      dueDateObj.setDate(dueDateObj.getDate() + 3);
      const dueDateStr = dueDateObj.toISOString().slice(0, 10);

      const tasksToInsert: Array<Record<string, unknown>> = [];

      for (const person of currentRoster) {
        const st = currentAttendance[person.id]?.status ?? "present";

        if (st === "absent" && prevAbsentSet.has(person.id)) {
          tasksToInsert.push({
            home_church_id: isTribeLevelReport ? null : selectedChurchId,
            person_id: person.id,
            assigned_to: userId || null,
            created_by: userId || null,
            title: `Забота: ${person.full_name} пропустил 2 встречи подряд`,
            details: `Пропуск 2 встреч подряд по итогам отчёта за ${currentMeetingDate}.`,
            notes: `Автозадача по итогам отчёта за ${currentMeetingDate}. Связаться и узнать о состоянии.`,
            due_date: dueDateStr,
            is_completed: false,
            status: "open",
          });
        }

        if (person.dc_status === "новый" && st !== "absent") {
          tasksToInsert.push({
            home_church_id: isTribeLevelReport ? null : selectedChurchId,
            person_id: person.id,
            assigned_to: userId || null,
            created_by: userId || null,
            title: `Сопровождение нового: ${person.full_name}`,
            details: `Новый человек на встрече от ${currentMeetingDate}.`,
            notes: `Автозадача по итогам отчёта за ${currentMeetingDate}. Поприветствовать после встречи и помочь с адаптацией в ДЦ.`,
            due_date: dueDateStr,
            is_completed: false,
            status: "open",
          });
        }
      }

      if (tasksToInsert.length > 0) {
        const { error: followError } = await supabase
          .from("leader_followups")
          .insert(tasksToInsert);
        if (followError) {
          console.warn("Не удалось создать автозадачи в leader_followups:", followError.message);
        }
      }
    } catch (err) {
      console.warn("Ошибка при проверке автозадач:", err);
    }
  }

  async function handleFillFromLastWeek() {
    if (!selectedChurchId) return;
    setStatusMessage(null);

    const { data: lastMeetings, error } = await supabase
      .from("dc_meetings")
      .select(`
        id,
        meeting_date,
        topic_or_scripture,
        dc_reports (
          testimonies,
          prayer_needs,
          challenges,
          next_steps
        )
      `)
      .eq("home_church_id", selectedChurchId)
      .order("meeting_date", { ascending: false })
      .limit(1);

    if (error || !lastMeetings || lastMeetings.length === 0) {
      setStatusMessage({
        type: "error",
        text: "Предыдущий отчёт для этой домашней церкви не найден.",
      });
      return;
    }

    const lastM = lastMeetings[0] as {
      meeting_date: string;
      topic_or_scripture: string | null;
      dc_reports?: Array<{
        testimonies: string | null;
        prayer_needs: string | null;
        challenges: string | null;
        next_steps: string | null;
      }> | {
        testimonies: string | null;
        prayer_needs: string | null;
        challenges: string | null;
        next_steps: string | null;
      } | null;
    };

    const rep = Array.isArray(lastM.dc_reports) ? lastM.dc_reports[0] : lastM.dc_reports;
    if (lastM.topic_or_scripture) setTopicOrScripture(lastM.topic_or_scripture);
    if (rep?.testimonies) {
      const parsedKnee = extractTaggedBlock(rep.testimonies, "Колено");
      setKneeOverview(parsedKnee.tagged);
      setTestimonies(parsedKnee.rest);
    }
    if (rep?.next_steps) {
      const parsedHomes = extractTaggedBlock(rep.next_steps, "Домашки");
      setHomesSummary(parsedHomes.tagged);
      setNextSteps(parsedHomes.rest);
    }

    setStatusMessage({
      type: "success",
      text: `Подставлены данные из отчёта от ${lastM.meeting_date}. Проверьте и при необходимости отредактируйте поля.`,
    });
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!isTribeLevelReport && !selectedChurchId) {
      setStatusMessage({
        type: "error",
        text: "Выберите домашнюю церковь перед отправкой отчёта.",
      });
      return;
    }

    setSubmitting(true);
    setStatusMessage(null);

    const { data: meetingData, error: meetingError } = await supabase
      .from("dc_meetings")
      .insert({
        home_church_id: isTribeLevelReport ? null : selectedChurchId,
        meeting_date: meetingDate,
        topic_or_scripture: topicOrScripture.trim() || null,
        submitted_by: userId,
        submitted_at: new Date().toISOString(),
      })
      .select("id")
      .single();

    if (meetingError || !meetingData) {
      setStatusMessage({
        type: "error",
        text: `Ошибка создания записи встречи: ${meetingError?.message ?? "неизвестная ошибка"}`,
      });
      setSubmitting(false);
      return;
    }

    const { error: reportError } = await supabase.from("dc_reports").insert({
      meeting_id: meetingData.id,
      attendance_count: Number(attendanceCount) || 0,
      guest_count: Number(guestCount) || 0,
      children_count: Number(childrenCount) || 0,
      testimonies: isTribeLevelReport
        ? composeTaggedField("Колено", kneeOverview, testimonies)
        : testimonies.trim() || null,
      prayer_needs: prayerNeeds.trim() || null,
      challenges: challenges.trim() || null,
      next_steps: isTribeLevelReport
        ? composeTaggedField("Домашки", homesSummary, nextSteps)
        : nextSteps.trim() || null,
    });

    if (reportError) {
      setStatusMessage({
        type: "error",
        text: `Встреча создана, но сводный отчёт не сохранился: ${reportError.message}`,
      });
      setSubmitting(false);
      return;
    }

    const peopleToRecord = isTribeLevelReport
      ? addedRosterIds
          .map((id) => dcLeadersAndAssistants.find((item) => item.id === id))
          .filter((item): item is NonNullable<typeof item> => Boolean(item))
      : roster;

    if (peopleToRecord.length > 0) {
      const attendanceRows = peopleToRecord.map((person) => {
        const draft = attendanceMap[person.id] ?? {
          status: "present" as AttendanceStatus,
          note: "",
        };
        return {
          meeting_id: meetingData.id,
          person_id: person.id,
          status: draft.status,
          note: draft.note.trim() || null,
        };
      });

      const { error: attendanceError } = await supabase
        .from("attendance_records")
        .insert(attendanceRows);
      if (!attendanceError) {
        await createPostReportFollowups(meetingData.id, meetingDate, roster, attendanceMap);
      }

      if (attendanceError) {
        setStatusMessage({
          type: "error",
          text: `Отчёт сохранён, но поимённая посещаемость не записалась: ${attendanceError.message}`,
        });
        setSubmitting(false);
        return;
      }
    }

    setAddedRosterIds([]);
    setSelectedRosterPersonId("");
    setTopicOrScripture("");
    setTestimonies("");
    setPrayerNeeds("");
    setChallenges("");
    setNextSteps("");

    const resetDrafts: Record<string, AttendanceDraft> = {};
    for (const p of roster) {
      resetDrafts[p.id] = { status: "present", note: "" };
    }
    setAttendanceMap(resetDrafts);
    recalculateTotals(roster, resetDrafts);

    setStatusMessage({
      type: "success",
      text: "Еженедельный отчёт и поимённая посещаемость успешно сохранены.",
    });

    await loadReports();
    setSubmitting(false);
  }

    function handleExportReportsExcel() {
    if (!reports || reports.length === 0) return;

    const rows = reports.map((item: any) => {
      const rep = Array.isArray(item.dc_reports)
        ? item.dc_reports[0]
        : item.dc_reports;
      const parsedTestimonies = extractTaggedBlock(rep?.testimonies, "Колено");
      const parsedNextSteps = extractTaggedBlock(rep?.next_steps, "Домашки");
      const records = item.attendance_records ?? [];

      const churchObj = Array.isArray(item.home_churches)
        ? item.home_churches[0]
        : item.home_churches;
      const tribeObj = Array.isArray(churchObj?.tribes)
        ? churchObj?.tribes[0]
        : churchObj?.tribes;

      const isTribeLeadershipReport = !item.home_church_id;
      const tribeTitle = isTribeLeadershipReport
        ? "Лидерские встречи колена"
        : tribeObj?.name ?? "Без колена";
      const dcTitle = isTribeLeadershipReport
        ? "Лидерская встреча колена"
        : churchObj?.name ?? "Домашняя церковь";

      const attendanceText = records
        .map((rec: any) => {
          const personObj = Array.isArray(rec.people)
            ? rec.people[0]
            : rec.people;
          const personName = personObj?.full_name ?? "Участник";
          const statusText =
            rec.status === "present"
              ? "Был"
              : rec.status === "excused"
              ? "Уваж."
              : "Не был";
          return `${personName} (${statusText}${rec.note ? `, ${rec.note}` : ""})`;
        })
        .join("; ");

      const detailsParts: string[] = [];
      if (parsedTestimonies.rest) detailsParts.push(`Свидетельства: ${parsedTestimonies.rest}`);
      if (parsedTestimonies.tagged) detailsParts.push(`По колену: ${parsedTestimonies.tagged}`);
      if (rep?.prayer_needs) detailsParts.push(`Молитвы: ${rep.prayer_needs}`);
      if (rep?.challenges) detailsParts.push(`Трудности: ${rep.challenges}`);
      if (parsedNextSteps.tagged) detailsParts.push(`По домашкам: ${parsedNextSteps.tagged}`);
      if (parsedNextSteps.rest) detailsParts.push(`Дальнейшие шаги: ${parsedNextSteps.rest}`);

      const presentRecords = records.filter((r: any) => r.status === "present");
      let counterText = "";

      if (isTribeLeadershipReport) {
        let dcLeadersCount = 0;
        let assistantsCount = 0;
        for (const rec of presentRecords) {
          const personObj = Array.isArray(rec.people) ? rec.people[0] : rec.people;
          const matchedLeader = dcLeadersAndAssistants.find(
            (l) =>
              personObj?.full_name &&
              l.full_name?.trim().toLowerCase() === personObj.full_name.trim().toLowerCase()
          );
          const roleHint = `${matchedLeader?.role ?? ""} ${personObj?.dc_status ?? ""} ${personObj?.category ?? ""} ${personObj?.church_title ?? ""} ${matchedLeader?.church_title ?? ""}`.toLowerCase();
          if (
            roleHint.includes("assistant") ||
            roleHint.includes("помощн") ||
            roleHint.includes("ассист") ||
            roleHint.includes("зам") ||
            roleHint.includes("deputy")
          ) {
            assistantsCount += 1;
          } else if (
            roleHint.includes("leader") ||
            roleHint.includes("лидер") ||
            roleHint.includes("dc_leader") ||
            roleHint.includes("дц") ||
            roleHint.includes("руковод") ||
            roleHint.includes("старейш") ||
            roleHint.includes("пастор") ||
            roleHint.includes("служит") ||
            roleHint.includes("coord") ||
            matchedLeader?.role?.toLowerCase().includes("dc")
          ) {
            dcLeadersCount += 1;
          }
        }
        counterText = `Лидеров ДЦ: ${dcLeadersCount}, Помощников: ${assistantsCount}`;
      } else {
        let dcMemberCount = 0;
        let newCount = 0;
        let childrenCount = 0;
        for (const rec of presentRecords) {
          const personObj = Array.isArray(rec.people) ? rec.people[0] : rec.people;
          const cat = (personObj?.category ?? "").toLowerCase();
          if (cat.includes("child") || cat.includes("children") || cat.includes("дет") || cat.includes("реб")) {
            childrenCount += 1;
          } else if (
            cat.includes("new") ||
            cat.includes("нов") ||
            cat.includes("guest") ||
            cat.includes("гост") ||
            cat.includes("first_visit")
          ) {
            newCount += 1;
          } else {
            dcMemberCount += 1;
          }
        }
        counterText = `Член ДЦ: ${dcMemberCount}, Новый: ${newCount}, Дети: ${childrenCount}`;
      }

      return {
        "Колено": tribeTitle,
        "ДЦ / Раздел": dcTitle,
        "Дата": item.meeting_date ?? "",
        "Тема / Писание": item.topic_or_scripture ?? "",
        "Присутствие": attendanceText,
        "Детали отчёта": detailsParts.join(" | "),
        "Счётчик присутствия": counterText,
      };
    });

    const worksheet = XLSX.utils.json_to_sheet(rows);
    worksheet["!cols"] = [
    { wch: 14 },
    { wch: 24 },
    { wch: 26 },
    { wch: 28 },
    { wch: 45 },
    { wch: 55 },
    { wch: 34 },
  ];
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, "Отчёты");
    const dateStr = new Date().toISOString().slice(0, 10);
    XLSX.writeFile(workbook, `otchety-dc-${dateStr}.xlsx`);
  }

  function buildReportExcelRow(item: any) {
  let counterText = "-";
  const rep = Array.isArray(item.dc_reports)
    ? item.dc_reports[0]
    : item.dc_reports;
  const parsedTestimonies = extractTaggedBlock(rep?.testimonies, "Колено");
  const parsedNextSteps = extractTaggedBlock(rep?.next_steps, "Домашки");
  const records = item.attendance_records ?? [];

  const churchObj = Array.isArray(item.home_churches)
    ? item.home_churches[0]
    : item.home_churches;
  const tribeObj = Array.isArray(churchObj?.tribes)
    ? churchObj?.tribes[0]
    : churchObj?.tribes;
  const directTribeObj = Array.isArray(item.tribes)
    ? item.tribes[0]
    : item.tribes;

  const isTribeLeadershipReport = !item.home_church_id;

  const tribeNameById = (tId?: string | null) => {
    if (!tId) return null;
    return tribesList.find((t) => t.id === tId)?.name ?? null;
  };

  const peopleMeta = records.map((rec: any) => {
const personObj = Array.isArray(rec.people) ? rec.people[0] : rec.people;
const matchedLeader = dcLeadersAndAssistants.find(
  (l) =>
    personObj?.full_name &&
    l.full_name?.trim().toLowerCase() === personObj.full_name.trim().toLowerCase()
);
const churchId = personObj?.home_church_id ?? matchedLeader?.home_church_id ?? null;
const churchFromList = churchId
  ? (churches as any[]).find((c: any) => c.id === churchId)
  : null;
const tribeFromChurch =
  (Array.isArray(churchFromList?.tribes)
    ? churchFromList?.tribes[0]?.name
    : churchFromList?.tribes?.name) ??
  tribeNameById(churchFromList?.tribe_id) ??
  null;
const resolvedChurchName = churchFromList?.name ?? null;

return {
  churchId,
  churchName: resolvedChurchName,
  churchTitle: resolvedChurchName,
  tribeName: tribeFromChurch,
};
});

  const subInfo = item.submitted_by ? submitterMeta[item.submitted_by] : undefined;
  const subChurch = subInfo?.churchId
    ? (churches as any[]).find((c: any) => c.id === subInfo.churchId)
    : null;
  const tribeFromSubmitter =
    tribeNameById(subInfo?.tribeId) ??
    tribeNameById(subChurch?.tribe_id) ??
    null;

  const tribeFromPropsId =
    Array.isArray(tribeIds) && tribeIds.length > 0
      ? tribeNameById(tribeIds[0])
      : null;

  const singleKnownTribe =
    tribesList.length === 1
      ? tribesList[0].name
      : (() => {
          const uniqueTribeIds = Array.from(
            new Set((churches as any[]).map((c: any) => c.tribe_id).filter(Boolean))
          );
          return uniqueTribeIds.length === 1 ? tribeNameById(uniqueTribeIds[0]) : null;
        })();

  const tribeFromPeopleMeta =
  (Array.isArray(peopleMeta) ? peopleMeta : []).find((m: any) => Boolean(m?.tribeName))?.tribeName ?? null;

const resolvedTribeName =
    directTribeObj?.name ??
    tribeObj?.name ??
    tribeNameById(churchObj?.tribe_id) ??
    tribeNameById(item.tribe_id) ??
    (peopleMeta ?? []).find((m: any) => Boolean(m?.tribeName))?.tribeName ??
    tribeFromPeopleMeta ??
    tribeFromSubmitter ??
    tribeFromPropsId ??
    singleKnownTribe ??
    item.tribe_name ??
    item.tribeName ??
    "-";

  const uniqueDcNames = Array.from(
    new Set(
      (peopleMeta ?? []).map((m: any) => m?.churchName || m?.churchTitle)
        .filter((v: any): v is string => Boolean(v && String(v).trim()))
    )
  );

  const churchesInResolvedTribe = (churches as any[])
    .filter((c: any) => tribeNameById(c.tribe_id) === resolvedTribeName)
    .map((c: any) => c.name)
    .filter(Boolean);


  const attendanceText = records
    .map((rec: any) => {
      const personObj = Array.isArray(rec.people)
        ? rec.people[0]
        : rec.people;
      const personName = personObj?.full_name ?? "Участник";
      const statusText =
        rec.status === "present"
          ? "Был"
          : rec.status === "excused"
          ? "Уваж."
          : "Не был";
      return `${personName} (${statusText}${rec.note ? `, ${rec.note}` : ""})`;
    })
    .join("; ");

  const detailsParts: string[] = [];
  if (parsedTestimonies.rest) detailsParts.push(`Свидетельства: ${parsedTestimonies.rest}`);
  if (parsedTestimonies.tagged) detailsParts.push(`По колену: ${parsedTestimonies.tagged}`);
  if (rep?.prayer_needs) detailsParts.push(`Молитвы: ${rep.prayer_needs}`);
  if (rep?.challenges) detailsParts.push(`Трудности: ${rep.challenges}`);
  if (parsedNextSteps.tagged) detailsParts.push(`По домашкам: ${parsedNextSteps.tagged}`);
  if (parsedNextSteps.rest) detailsParts.push(`Дальнейшие шаги: ${parsedNextSteps.rest}`);

  const presentRecords = records.filter((r: any) => r.status === "present");

  if (isTribeLeadershipReport) {
    let dcLeadersCount = 0;
    let assistantsCount = 0;
    for (const rec of presentRecords) {
      const personObj = Array.isArray(rec.people) ? rec.people[0] : rec.people;
      const matchedLeader = dcLeadersAndAssistants.find(
        (l) =>
          personObj?.full_name &&
          l.full_name?.trim().toLowerCase() === personObj.full_name.trim().toLowerCase()
      );
      const roleHint = `${matchedLeader?.role ?? ""} ${personObj?.dc_status ?? ""} ${personObj?.category ?? ""} ${personObj?.church_title ?? ""} ${matchedLeader?.church_title ?? ""}`.toLowerCase();
      if (
        roleHint.includes("assistant") ||
        roleHint.includes("помощн") ||
        roleHint.includes("ассист") ||
        roleHint.includes("зам") ||
        roleHint.includes("deputy")
      ) {
        assistantsCount += 1;
      } else if (
        roleHint.includes("leader") ||
        roleHint.includes("лидер") ||
        roleHint.includes("dc_leader") ||
        roleHint.includes("дц") ||
        roleHint.includes("руковод") ||
        roleHint.includes("старейш") ||
        roleHint.includes("пастор") ||
        roleHint.includes("служит") ||
        roleHint.includes("coord") ||
        matchedLeader?.role?.toLowerCase().includes("dc")
      ) {
        dcLeadersCount += 1;
      }
    }
counterText = `Лидеров ДЦ: ${dcLeadersCount}, Помощников: ${assistantsCount}`;
  } else {
    let dcMemberCount = 0;
    let newCount = 0;
    let childrenCount = 0;
    for (const rec of presentRecords) {
      const personObj = Array.isArray(rec.people) ? rec.people[0] : rec.people;
      const cat = (personObj?.category ?? "").toLowerCase();
      if (cat.includes("child") || cat.includes("children") || cat.includes("дет") || cat.includes("реб")) {
        childrenCount += 1;
      } else if (
        cat.includes("new") ||
        cat.includes("нов") ||
        cat.includes("guest") ||
        cat.includes("гост") ||
        cat.includes("first_visit")
      ) {
        newCount += 1;
      } else {
        dcMemberCount += 1;
      }
    }
    counterText = `Член ДЦ: ${dcMemberCount}, Новый: ${newCount}, Дети: ${childrenCount}`;
  }



  const orDash = (v: unknown): string => {
    if (v === null || v === undefined) return "-";
    const s = String(v).trim();
    return s === "" ? "-" : s;
  };

    const resolvedDcName =
  (typeof churchObj !== "undefined" ? churchObj?.name : null) ??
  (typeof uniqueDcNames !== "undefined" && Array.isArray(uniqueDcNames) && uniqueDcNames.length > 0
    ? uniqueDcNames.join(", ")
    : null) ??
  (typeof subChurch !== "undefined" ? subChurch?.name : null) ??
  (typeof churchesInResolvedTribe !== "undefined" &&
  Array.isArray(churchesInResolvedTribe) &&
  churchesInResolvedTribe.length > 0
    ? churchesInResolvedTribe.join(", ")
    : null) ??
  item?.home_church_name ??
  item?.homeChurchName ??
  item?.dc_name ??
  item?.dcName ??
  item?.home_churches?.name ??
  item?.home_church?.name ??
  item?.church_name ??
  "-";

const excelRow: Record<string, string | number> = {
    "Дата": orDash(item?.meeting_date),
    "Колено": orDash(typeof resolvedTribeName !== "undefined" ? resolvedTribeName : "-"),
    "ДЦ / Раздел": orDash(resolvedDcName),
    "Тема / Писание": orDash(item?.topic_or_scripture),
    "Присутствие": orDash(typeof attendanceText !== "undefined" ? attendanceText : "-"),
    "Детали отчёта": orDash(Array.isArray(detailsParts) ? detailsParts.join(" | ") : detailsParts),
    "Счётчик присутствия": orDash(counterText),
  };

  return excelRow;
}

  function downloadExcelSheet(rows: Record<string, string | number>[], sheetName: string, filePrefix: string) {
    if (rows.length === 0) return;
    const worksheet = XLSX.utils.json_to_sheet(rows);
    worksheet["!cols"] = [
      { wch: 14 },
      { wch: 24 },
      { wch: 26 },
      { wch: 14 },
      { wch: 28 },
      { wch: 45 },
      { wch: 55 },
      { wch: 34 },
    ];
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, sheetName);
    const dateStr = new Date().toISOString().slice(0, 10);
    XLSX.writeFile(workbook, `${filePrefix}-${dateStr}.xlsx`);
  }

  function handleExportLeadershipExcel() {
    const filtered = (reports ?? []).filter((item: any) => !item.home_church_id);
    downloadExcelSheet(filtered.map(buildReportExcelRow), "Лидерские встречи", "otchety-liderkie");
  }

  function handleExportTribeDcExcel() {
    const filtered = (reports ?? []).filter((item: any) => Boolean(item.home_church_id));
    downloadExcelSheet(filtered.map(buildReportExcelRow), "Колено (ДЦ)", "otchety-koleno-dc");
  }


  const [submitterMeta, setSubmitterMeta] = useState<Record<string, { tribeId?: string | null; churchId?: string | null }>>({});

  return (
    <div className="space-y-6">
{currentRole !== "pastor" && (
      <section className="bg-white border border-slate-200 rounded-xl p-6 shadow-sm space-y-5">
        <div>
          <h2 className="text-lg font-semibold">
            {isTribeLevelReport ? "Сдать еженедельный отчёт по лидерской встречи колена" : "Сдать еженедельный отчёт по встрече"}
          </h2>
          <p className="text-sm text-slate-500">
            Отметьте присутствующих из списка группы и заполните итоги встречи.
          </p>
        </div>

        {!isTribeLevelReport && churches.length === 0 ? (
          <p className="text-sm text-amber-800 bg-amber-50 border border-amber-200 rounded-lg p-3">
            У вас пока нет доступных домашних церквей для сдачи отчёта.
          </p>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-5">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {!isTribeLevelReport && (
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">
                    Домашняя церковь
                  </label>
                  <select
                    required
                    value={selectedChurchId}
                    onChange={(e) => onSelectChurchId(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-slate-900"
                  >
                    {churches.map((hc) => (
                      <option key={hc.id} value={hc.id}>
                        {hc.name}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">
                  Дата встречи
                </label>
                <input
                  type="date"
                  required
                  value={meetingDate}
                  onChange={(e) => setMeetingDate(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-slate-900"
                />
              </div>
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">
                {isTribeLevelReport ? "Фокус лидерской или место из Писания" : "Тема встречи или место из Писания"}
              </label>
              <input
                type="text"
                value={topicOrScripture}
                onChange={(e) => setTopicOrScripture(e.target.value)}
                placeholder="Например: Евангелие от Иоанна 15:1-8 — Пребывание во Христе"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-slate-900"
              />
            </div>
            {isTribeLevelReport && (

            
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">
                  Общее по колену
                </label>
                <textarea
                  rows={3}
                  value={kneeOverview}
                  onChange={(e) => setKneeOverview(e.target.value)}
                  placeholder="Итоги еженедельной лидерской по колену, открытие новых домашек, дух и ключевые события..."
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-slate-900"
                />
              </div>

              <div>
                <div className="flex flex-wrap items-center justify-between gap-2 mb-1">
                  <label className="block text-sm font-medium text-slate-700">
                    По домашкам
                  </label>
                  <select
                    value={selectedHomeworkChurchId}
                    onChange={(e) => {
                      const cid = e.target.value;
                      setSelectedHomeworkChurchId(cid);
                      const found = churches.find((c) => c.id === cid);
                      if (found) {
                        const prefix = `[${found.name}] `;
                        if (!homesSummary.includes(found.name)) {
                          setHomesSummary((prev) =>
                            prev.trim() ? `${prev.trim()}\n${prefix}` : prefix
                          );
                        }
                      }
                    }}
                    aria-label="Выбрать домашнюю церковь колена"
                    className="rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs text-slate-700 focus:outline-none focus:ring-2 focus:ring-slate-900"
                  >
                    <option value="">Выберите домашку колена...</option>
                    {churches.map((hc) => (
                      <option key={hc.id} value={hc.id}>
                        {hc.name}
                      </option>
                    ))}
                  </select>
                </div>
                <textarea
                  rows={3}
                  value={homesSummary}
                  onChange={(e) => setHomesSummary(e.target.value)}
                  placeholder="Выберите домашку из списка выше и опишите, что произошло на неделе..."
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-slate-900"
                />
              </div>
            </div>
            )}

            {isTribeLevelReport ? (
              <div className="border border-slate-200 rounded-xl p-4 space-y-3 bg-slate-50/70">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="text-sm font-semibold text-slate-800">
                      Поимённая посещаемость лидеров ДЦ и помощников ({addedRosterIds.length}/{dcLeadersAndAssistants.length})
                    </p>
                    <select
                      value={selectedRosterPersonId}
                      onChange={(e) => {
                        const pid = e.target.value;
                        if (!pid) return;
                        setAddedRosterIds((prev) => (prev.includes(pid) ? prev : [...prev, pid]));
                        setAttendanceMap((prev) => ({
                          ...prev,
                          [pid]: { status: "present" as AttendanceStatus, note: prev[pid]?.note ?? "" },
                        }));
                        setSundayMap((prev) => ({
                          ...prev,
                          [pid]: { status: "present" as AttendanceStatus, note: prev[pid]?.note ?? "" },
                        }));
                        setSelectedRosterPersonId("");
                      }}
                      aria-label="Выбрать лидера ДЦ или помощника"
                      className="text-xs rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-slate-700 focus:outline-none focus:ring-2 focus:ring-slate-900"
                    >
                      <option value="">
                        {dcLeadersAndAssistants.filter((item) => !addedRosterIds.includes(item.id)).length > 0
                          ? "+ Выбрать лидера ДЦ / помощника..."
                          : "Все добавлены"}
                      </option>
                      {dcLeadersAndAssistants
                        .filter((item) => !addedRosterIds.includes(item.id))
                        .map((leaderItem) => (
                          <option key={leaderItem.id} value={leaderItem.id}>
                            {leaderItem.full_name} ({leaderItem.role === "dc_assistant" ? "Помощник" : "Лидер ДЦ"})
                          </option>
                        ))}
                    </select>
                  </div>
                </div>

                {addedRosterIds.length === 0 ? (
                  <p className="text-xs text-slate-500 bg-white border border-dashed border-slate-300 rounded-lg px-3 py-2.5">
                    Список пуст. Выберите лидера ДЦ или помощника из выпадающего списка «+ Выбрать лидера ДЦ / помощника...» выше, чтобы отметить его посещаемость ДЦ и ВС.
                  </p>
                ) : (
                  <ul className="divide-y divide-slate-200 bg-white border border-slate-200 rounded-lg">
                    {addedRosterIds
                      .map((id) => dcLeadersAndAssistants.find((item) => item.id === id))
                      .filter((item): item is NonNullable<typeof item> => Boolean(item))
                      .map((leaderItem) => {
                        const draft = attendanceMap[leaderItem.id] ?? {
                          status: "present" as AttendanceStatus,
                          note: "",
                        };
                        const sunDraft = sundayMap[leaderItem.id] ?? {
                          status: "present" as AttendanceStatus,
                          note: "",
                        };
                        return (
                          <li
                            key={leaderItem.id}
                            className="p-2.5 flex flex-col gap-2 transition"
                          >
                            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                              <div>
                                <p className="text-sm font-medium text-slate-900">
                                  {leaderItem.full_name}{" "}
                                  {leaderItem.church_title && (
                                    <span className="ml-1.5 inline-flex items-center rounded-full border border-amber-200 bg-amber-50 px-2 py-0.5 text-[11px] font-semibold text-amber-900">
                                      {leaderItem.church_title}
                                    </span>
                                  )}{" "}
                                  <span className="text-xs font-normal text-slate-500">
                                    ({leaderItem.role === "dc_assistant" ? "Помощник" : "Лидер ДЦ"})
                                  </span>
                                </p>
                              </div>

                              <div className="flex flex-wrap items-center gap-3">
                                <div className="flex items-center gap-1.5">
                                  <span className="text-[11px] font-bold text-slate-500">ДЦ</span>
                                  <div className="inline-flex rounded-lg border border-slate-300 overflow-hidden text-xs">
                                    {(
                                      [
                                        ["present", "Был"],
                                        ["absent", "Не был"],
                                        ["excused", "Уваж."],
                                      ] as const
                                    ).map(([st, label]) => (
                                      <button
                                        key={st}
                                        type="button"
                                        onClick={() =>
                                          updatePersonAttendance(leaderItem.id, { status: st })
                                        }
                                        className={`px-2 py-1 font-medium transition ${
                                          draft.status === st
                                            ? st === "present"
                                              ? "bg-emerald-600 text-white"
                                              : st === "absent"
                                              ? "bg-rose-600 text-white"
                                              : "bg-amber-500 text-white"
                                            : "bg-white text-slate-600 hover:bg-slate-50"
                                        }`}
                                      >
                                        {label}
                                      </button>
                                    ))}
                                  </div>
                                </div>

                                <div className="flex items-center gap-1.5">
                                  <span className="text-[11px] font-bold text-slate-500">ВС</span>
                                  <div className="inline-flex rounded-lg border border-slate-300 overflow-hidden text-xs">
                                    {(
                                      [
                                        ["present", "Был"],
                                        ["absent", "Не был"],
                                        ["excused", "Уваж."],
                                      ] as const
                                    ).map(([st, label]) => (
                                      <button
                                        key={st}
                                        type="button"
                                        onClick={() =>
                                          updateSundayAttendance(leaderItem.id, { status: st })
                                        }
                                        className={`px-2 py-1 font-medium transition ${
                                          sunDraft.status === st
                                            ? st === "present"
                                              ? "bg-emerald-600 text-white"
                                              : st === "absent"
                                              ? "bg-rose-600 text-white"
                                              : "bg-amber-500 text-white"
                                            : "bg-white text-slate-600 hover:bg-slate-50"
                                        }`}
                                      >
                                        {label}
                                      </button>
                                    ))}
                                  </div>
                                </div>

                                <button
                                  type="button"
                                  onClick={() =>
                                    setAddedRosterIds((prev) => prev.filter((id) => id !== leaderItem.id))
                                  }
                                  title="Убрать из списка"
                                  className="px-1.5 py-1 text-xs text-slate-400 hover:text-rose-600 transition cursor-pointer"
                                >
                                  ✕
                                </button>
                              </div>
                            </div>

                            {(draft.status !== "present" || sunDraft.status !== "present") && (
                              <div className="flex flex-wrap items-center justify-end gap-2">
                                {draft.status !== "present" && (
                                  <input
                                    type="text"
                                    value={draft.note}
                                    onChange={(e) =>
                                      updatePersonAttendance(leaderItem.id, {
                                        note: e.target.value,
                                      })
                                    }
                                    placeholder="Причина / заметка (ДЦ)"
                                    className="rounded-lg border border-slate-300 px-2.5 py-1 text-xs w-full sm:w-52 focus:outline-none focus:ring-2 focus:ring-slate-900"
                                  />
                                )}
                                {sunDraft.status !== "present" && (
                                  <input
                                    type="text"
                                    value={sunDraft.note}
                                    onChange={(e) =>
                                      updateSundayAttendance(leaderItem.id, {
                                        note: e.target.value,
                                      })
                                    }
                                    placeholder="Причина / заметка (ВС)"
                                    className="rounded-lg border border-slate-300 px-2.5 py-1 text-xs w-full sm:w-52 focus:outline-none focus:ring-2 focus:ring-slate-900"
                                  />
                                )}
                              </div>
                            )}
                          </li>
                        );
                      })}
                  </ul>
                )}

              </div>
            ) : (
<div className="border border-slate-200 rounded-xl p-4 space-y-3 bg-slate-50/70">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <p className="text-sm font-semibold text-slate-800">
                    Поимённая посещаемость ({addedRosterIds.length}/{roster.length})
                  </p>
                  <div className="inline-flex flex-wrap items-center gap-1.5 text-xs">
                    <span className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-0.5 text-slate-700">
                      <span className="text-slate-500">Члены ДЦ:</span>
                      <strong className="font-semibold text-slate-900">{attendanceCount}</strong>
                    </span>
                    <span className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-0.5 text-slate-700">
                      <span className="text-slate-500">Новые:</span>
                      <strong className="font-semibold text-slate-900">{guestCount}</strong>
                    </span>
                    <span className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-0.5 text-slate-700">
                      <span className="text-slate-500">Дети:</span>
                      <strong className="font-semibold text-slate-900">{childrenCount}</strong>
                    </span>
                  </div>
                  {roster.length > 0 && (
                    <select
                      value={selectedRosterPersonId}
                      onChange={(e) => handleAddRosterPerson(e.target.value)}
                      aria-label="Выбрать участника ДЦ"
                      className="text-xs rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-slate-700 focus:outline-none focus:ring-2 focus:ring-slate-900"
                    >
                      <option value="">
                        {roster.filter((pItem) => !addedRosterIds.includes(pItem.id)).length > 0
                          ? "+ Выбрать участника ДЦ..."
                          : "Все участники добавлены"}
                      </option>
                      {roster
                        .filter((pItem) => !addedRosterIds.includes(pItem.id))
                        .map((pItem) => (
                          <option key={pItem.id} value={pItem.id}>
                            {pItem.full_name}
                          </option>
                        ))}
                    </select>
                  )}
                  <button
                    type="button"
                    onClick={handleFillFromLastWeek}
                    className="text-xs px-2.5 py-1 rounded-lg border border-slate-300 bg-white text-slate-700 hover:bg-slate-100 transition"
                  >
                    Заполнить как на прошлой неделе
                  </button>
                </div>

              </div>

              {loadingRoster ? (
                <p className="text-xs text-slate-500">Загрузка состава группы...</p>
              ) : roster.length === 0 ? (
                <p className="text-xs text-slate-500">
                  В списке этой домашней церкви пока нет людей. Добавьте их в блоке «Состав домашней церкви» выше, чтобы отмечать поимённо, или введите цифры вручную ниже.
                </p>
              ) : addedRosterIds.length === 0 ? (
                <p className="text-xs text-slate-500 bg-white border border-dashed border-slate-300 rounded-lg px-3 py-2.5">
                  Список пуст. Выберите участника из выпадающего списка «+ Выбрать участника ДЦ...» выше, чтобы отметить его посещаемость ДЦ и ВС.
                </p>
              ) : (
                <ul className="divide-y divide-slate-200 bg-white border border-slate-200 rounded-lg">
                  {addedRosterIds
                    .map((id) => roster.find((p) => p.id === id))
                    .filter((p): p is PersonRow => Boolean(p))
                    .map((person) => {
                    const draft = attendanceMap[person.id] ?? {
                      status: "present" as AttendanceStatus,
                      note: "",
                    };
                    const sunDraft = sundayMap[person.id] ?? {
                      status: "present" as AttendanceStatus,
                      note: "",
                    };
                    return (
                      <li
                        key={person.id}
                        id={`roster-row-${person.id}`}
                        className={`p-2.5 flex flex-col gap-2 transition ${
                          selectedRosterPersonId === person.id ? "bg-amber-50/70" : ""
                        }`}
                      >
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                        <div>
                          <p className="text-sm font-medium text-slate-900">
                            {person.full_name}{" "}
                            {person.church_title && (
                              <span className="ml-1.5 inline-flex items-center rounded-full border border-amber-200 bg-amber-50 px-2 py-0.5 text-[11px] font-semibold text-amber-900">
                                {person.church_title}
                              </span>
                            )}{" "}
                            <span className="text-xs font-normal text-slate-500">
                              ({person.dc_status === "новый" ? "Новый" : CATEGORY_SHORT[person.category as PersonCategory]})
                            </span>
                          </p>
                        </div>

                        <div className="flex flex-wrap items-center gap-3">
                          <div className="flex items-center gap-1.5">
                            <span className="text-[11px] font-bold text-slate-500">ДЦ</span>
                            <div className="inline-flex rounded-lg border border-slate-300 overflow-hidden text-xs">
                              {(
                                [
                                  ["present", "Был"],
                                  ["absent", "Не был"],
                                  ["excused", "Уваж."],
                                ] as const
                              ).map(([st, label]) => (
                                <button
                                  key={st}
                                  type="button"
                                  onClick={() =>
                                    updatePersonAttendance(person.id, { status: st })
                                  }
                                  className={`px-2 py-1 font-medium transition ${
                                    draft.status === st
                                      ? st === "present"
                                        ? "bg-emerald-600 text-white"
                                        : st === "absent"
                                        ? "bg-rose-600 text-white"
                                        : "bg-amber-500 text-white"
                                      : "bg-white text-slate-600 hover:bg-slate-50"
                                  }`}
                                >
                                  {label}
                                </button>
                              ))}
                            </div>
                          </div>

                          <div className="flex items-center gap-1.5">
                            <span className="text-[11px] font-bold text-slate-500">ВС</span>
                            <div className="inline-flex rounded-lg border border-slate-300 overflow-hidden text-xs">
                              {(
                                [
                                  ["present", "Был"],
                                  ["absent", "Не был"],
                                  ["excused", "Уваж."],
                                ] as const
                              ).map(([st, label]) => (
                                <button
                                  key={st}
                                  type="button"
                                  onClick={() =>
                                    updateSundayAttendance(person.id, { status: st })
                                  }
                                  className={`px-2 py-1 font-medium transition ${
                                    sunDraft.status === st
                                      ? st === "present"
                                        ? "bg-emerald-600 text-white"
                                        : st === "absent"
                                        ? "bg-rose-600 text-white"
                                        : "bg-amber-500 text-white"
                                      : "bg-white text-slate-600 hover:bg-slate-50"
                                  }`}
                                >
                                  {label}
                                </button>
                              ))}
                            </div>
                          </div>

                          <button
                            type="button"
                            onClick={() => handleRemoveRosterPerson(person.id)}
                            title="Убрать из списка"
                            className="px-1.5 py-1 text-xs text-slate-400 hover:text-rose-600 transition cursor-pointer"
                          >
                            ✕
                          </button>
                        </div>
                        </div>

                        {(draft.status !== "present" || sunDraft.status !== "present") && (
                          <div className="flex flex-wrap items-center justify-end gap-2">
                            {draft.status !== "present" && (
                              <input
                                type="text"
                                value={draft.note}
                                onChange={(e) =>
                                  updatePersonAttendance(person.id, {
                                    note: e.target.value,
                                  })
                                }
                                placeholder="Причина / заметка (ДЦ)"
                                className="rounded-lg border border-slate-300 px-2.5 py-1 text-xs w-full sm:w-52 focus:outline-none focus:ring-2 focus:ring-slate-900"
                              />
                            )}
                            {sunDraft.status !== "present" && (
                              <input
                                type="text"
                                value={sunDraft.note}
                                onChange={(e) =>
                                  updateSundayAttendance(person.id, {
                                    note: e.target.value,
                                  })
                                }
                                placeholder="Причина / заметка (ВС)"
                                className="rounded-lg border border-slate-300 px-2.5 py-1 text-xs w-full sm:w-52 focus:outline-none focus:ring-2 focus:ring-slate-900"
                              />
                            )}
                          </div>
                        )}
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
            )}


            {!isTribeLevelReport && (
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">
                  {isTribeLevelReport ? "Свидетельства по колену и домашкам" : "Свидетельства"} и победы
                </label>
                <textarea
                  rows={2}
                  value={testimonies}
                  onChange={(e) => setTestimonies(e.target.value)}
                  placeholder="Ответы на молитвы, перемены в жизни людей..."
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-slate-900"
                />
              </div>
            )}

            {!isTribeLevelReport && (
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">
                  Молитвенные нужды
                </label>
                <textarea
                  rows={2}
                  value={prayerNeeds}
                  onChange={(e) => setPrayerNeeds(e.target.value)}
                  placeholder="За кого и о чём нужно молиться..."
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-slate-900"
                />
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">
                  Трудности и вопросы
                </label>
                <textarea
                  rows={2}
                  value={challenges}
                  onChange={(e) => setChallenges(e.target.value)}
                  placeholder="Где нужна помощь или совет..."
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-slate-900"
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">
                  {isTribeLevelReport ? "Следующие шаги после лидерской" : "Следующие шаги"}
                </label>
                <textarea
                  rows={2}
                  value={nextSteps}
                  onChange={(e) => setNextSteps(e.target.value)}
                  placeholder="Встречи 1-на-1, звонки гостям, подготовка помощника..."
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-slate-900"
                />
              </div>
            </div>

            {statusMessage && (
              <p
                className={`text-sm rounded-lg p-3 border ${
                  statusMessage.type === "success"
                    ? "bg-emerald-50 text-emerald-800 border-emerald-200"
                    : "bg-red-50 text-red-700 border-red-200"
                }`}
              >
                {statusMessage.text}
              </p>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="w-full rounded-lg bg-slate-900 text-white py-2.5 text-sm font-medium hover:bg-slate-800 disabled:opacity-50"
            >
              {submitting ? "Сохраняем отчёт..." : "Отправить отчёт"}
            </button>
          </form>
        )}
      </section>
      )}


      <section className="bg-white border border-slate-200 rounded-xl p-6 shadow-sm space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-lg font-semibold">
            Последние отчёты ({reports.length})
          </h2>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleExportLeadershipExcel}
              disabled={loadingReports || (reports ?? []).length === 0}
              className="inline-flex items-center gap-1.5 rounded-lg border border-indigo-200 bg-indigo-50 px-3 py-1.5 text-xs font-semibold text-indigo-800 hover:bg-indigo-100 disabled:opacity-50 disabled:cursor-not-allowed transition cursor-pointer"
            >
              <span>Экспорт: Лидерские встречи</span>
            </button>
            <button
              type="button"
              onClick={handleExportTribeDcExcel}
              disabled={loadingReports || (reports ?? []).length === 0}
              className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-800 hover:bg-emerald-100 disabled:opacity-50 disabled:cursor-not-allowed transition cursor-pointer"
            >
              <span>Экспорт: Колено (ДЦ)</span>
            </button>
          </div>
        </div>

        {loadingReports ? (
          <p className="text-sm text-slate-500">Загрузка отчётов...</p>
        ) : reports.length === 0 ? (
          <p className="text-sm text-slate-500">
            Отчётов пока нет. Заполните форму выше, чтобы отправить первый отчёт.
          </p>
        ) : (() => {
          type TribeBucket = {
            tribeKey: string;
            tribeName: string;
            reportCount: number;
            churchesMap: Map<
              string,
              {
                churchKey: string;
                churchName: string;
                items: SubmittedReportItem[];
              }
            >;
          };

          const tribesBucketMap = new Map<string, TribeBucket>();

          for (const item of reports) {
            const hcObj = Array.isArray(item.home_churches)
          ? item.home_churches[0]
          : item.home_churches;
        const tribeObj = hcObj?.tribes
          ? Array.isArray(hcObj.tribes)
            ? hcObj.tribes[0]
            : hcObj.tribes
          : null;
const anyItem = item as { tribe_name?: string | null; tribes?: { name?: string | null } | { name?: string | null }[] | null };
        const directTribeName = anyItem.tribe_name
          || (Array.isArray(anyItem.tribes) ? anyItem.tribes[0]?.name : anyItem.tribes?.name)
          || tribeObj?.name;
            const anyExtended = item as {
          tribe_name?: string | null;
          tribe_id?: string | null;
          tribes?: { id?: string; name?: string | null } | { id?: string; name?: string | null }[] | null;
        };
        const matchedTribeFromChurches = churches.find(
          (c) => (anyExtended.tribe_id && c.tribe_id === anyExtended.tribe_id)
        );
            const tribeName = tribeObj?.name ?? "Лидерские встречи колена";
            const tribeKey = hcObj?.tribe_id ?? tribeName;
        const submittedTribeName =
          anyExtended.tribe_name ||
          (Array.isArray(anyExtended.tribes) ? anyExtended.tribes[0]?.name : anyExtended.tribes?.name) ||
          tribeObj?.name ||
          (tribeName && tribeName !== "Лидерские встречи колена" ? tribeName : null) ||
          (matchedTribeFromChurches ? "Сион" : "Сион");
        const churchName = !item.home_church_id
          ? submittedTribeName
          : (hcObj?.name ?? "Домашняя церковь");
        const churchKey = hcObj?.id ?? item.home_church_id ?? churchName;
            let tribeBucket = tribesBucketMap.get(tribeKey);
            if (!tribeBucket) {
              tribeBucket = {
                tribeKey,
                tribeName,
                reportCount: 0,
                churchesMap: new Map(),
              };
              tribesBucketMap.set(tribeKey, tribeBucket);
            }
            tribeBucket.reportCount += 1;

            let churchBucket = tribeBucket.churchesMap.get(churchKey);
            if (!churchBucket) {
              churchBucket = {
                churchKey,
                churchName,
                items: [],
              };
              tribeBucket.churchesMap.set(churchKey, churchBucket);
            }
            churchBucket.items.push(item);
          }

          const groupedTribes = Array.from(tribesBucketMap.values())
            .sort((a, b) => a.tribeName.localeCompare(b.tribeName, "ru"))
            .map((tb) => ({
              tribeKey: tb.tribeKey,
              tribeName: tb.tribeName,
              reportCount: tb.reportCount,
              churches: Array.from(tb.churchesMap.values()).sort((a, b) =>
                a.churchName.localeCompare(b.churchName, "ru")
              ),
            }));

          return (
            <div className="space-y-3">
              {groupedTribes.map((tribe) => {
                const isTribeOpen =
                  expandedReportTribes[tribe.tribeKey] !== undefined
                    ? expandedReportTribes[tribe.tribeKey]
                    : true;

                return (
                  <div
                    key={tribe.tribeKey}
                    className="rounded-xl border border-slate-200 bg-slate-50/50 overflow-hidden"
                  >
                    <button
                      type="button"
                      onClick={() =>
                        setExpandedReportTribes((prev) => ({
                          ...prev,
                          [tribe.tribeKey]: !isTribeOpen,
                        }))
                      }
                      className="w-full flex items-center justify-between gap-2 px-4 py-3 bg-slate-100/80 hover:bg-slate-100 text-left transition cursor-pointer"
                    >
                      <span className="inline-flex items-center gap-2 font-semibold text-sm text-slate-900">
                        <span className="text-xs text-slate-500">
                          {isTribeOpen ? "▾" : "▸"}
                        </span>
                        <span>{tribe.tribeName === "Лидерские встречи колена" ? tribe.tribeName : `Колено: ${tribe.tribeName}`}</span>
                      </span>
                      <span className="text-xs font-medium px-2.5 py-0.5 rounded-full bg-white text-slate-700 border border-slate-200">
                        ДЦ: {tribe.churches.length} · Отчётов: {tribe.reportCount}
                      </span>
                    </button>

                    {isTribeOpen && (
                      <div className="p-3 space-y-3">
                        {tribe.churches.map((dc) => {
                          const dcExpandKey = `${tribe.tribeKey}:${dc.churchKey}`;
                          const isDcOpen =
                            expandedReportChurches[dcExpandKey] !== undefined
                              ? expandedReportChurches[dcExpandKey]
                              : true;

                          return (
                            <div
                              key={dcExpandKey}
                              className="rounded-lg border border-slate-200 bg-white overflow-hidden"
                            >
                              <button
                                type="button"
                                onClick={() =>
                                  setExpandedReportChurches((prev) => ({
                                    ...prev,
                                    [dcExpandKey]: !isDcOpen,
                                  }))
                                }
                                className="w-full flex items-center justify-between gap-2 px-3.5 py-2.5 bg-slate-50/70 hover:bg-slate-50 text-left transition cursor-pointer"
                              >
                                <span className="inline-flex items-center gap-2 text-xs font-semibold text-slate-800">
                                  <span className="text-[11px] text-slate-400">
                                    {isDcOpen ? "▾" : "▸"}
                                  </span>
                                  <span>{dc.churchName}</span>
                                </span>
                                <span className="text-[11px] font-medium px-2 py-0.5 rounded-full bg-slate-100 text-slate-700">
                                  Отчётов: {dc.items.length}
                                </span>
                              </button>

                              {isDcOpen && (
                            <div className="overflow-x-auto">
                                  <table className="min-w-full divide-y divide-slate-200 text-left text-xs">
                                    <thead className="bg-slate-50 text-slate-600 font-semibold">
                                      <tr>
                                        <th scope="col" className="px-4 py-2.5 whitespace-nowrap">
                                          Дата
                                        </th>
                                        <th scope="col" className="px-4 py-2.5">
                                          Тема / Писание
                                        </th>
                                        <th scope="col" className="px-4 py-2.5">
                                          Присутствие
                                        </th>
                                        <th scope="col" className="px-4 py-2.5">
                                  Детали отчёта
                                </th>
                                      <th scope="col" className="px-4 py-2.5 whitespace-nowrap">
                                  Счётчик присутствия
                                </th>
                              </tr>
                                    </thead>
                                    <tbody className="divide-y divide-slate-100 bg-white">
                                      {dc.items.map((item) => {
                                        const rep = Array.isArray(item.dc_reports)
                                          ? item.dc_reports[0]
                                          : item.dc_reports;
                                        const parsedTestimonies = extractTaggedBlock(rep?.testimonies, "Колено");
                                        const parsedNextSteps = extractTaggedBlock(rep?.next_steps, "Домашки");
                                        const records = item.attendance_records ?? [];

                                        return (
                                          <tr key={item.id} className="align-top hover:bg-slate-50/60">
                                            <td className="px-4 py-3 font-semibold text-slate-900 whitespace-nowrap">
                                              {item.meeting_date}
                                            </td>
                                            <td className="px-4 py-3 text-slate-700 min-w-[180px]">
                                              {item.topic_or_scripture || (
                                                <span className="text-slate-400">—</span>
                                              )}
                                            </td>
                                            <td className="px-4 py-3 min-w-[220px]">
                                              {records.length > 0 ? (
                                                <div className="flex flex-wrap gap-1">
                                                  {records.map((rec) => {
                                                    const personObj = Array.isArray(rec.people)
                                                      ? rec.people[0]
                                                      : rec.people;
                                                    const personName = personObj?.full_name ?? "Участник";
                                                    const personTitle = personObj?.church_title;
                                                    const badgeClass =
                                                      rec.status === "present"
                                                        ? "bg-emerald-50 text-emerald-800 border-emerald-200"
                                                        : rec.status === "excused"
                                                        ? "bg-amber-50 text-amber-800 border-amber-200"
                                                        : "bg-rose-50 text-rose-800 border-rose-200";
                                                    const statusText =
                                                      rec.status === "present"
                                                        ? "Был"
                                                        : rec.status === "excused"
                                                        ? "Уваж."
                                                        : "Не был";

                                                    return (
                                                      <span
                                                        key={rec.id}
                                                        className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] ${badgeClass}`}
                                                      >
                                                        <span>{personName}</span>
                                                        {personTitle && (
                                                          <span className="rounded bg-amber-100 px-1 py-0.2 text-[10px] font-semibold text-amber-900">
                                                            {personTitle}
                                                          </span>
                                                        )}
                                                        <span className="opacity-75">· {statusText}</span>
                                                        {rec.note && (
                                                          <span className="opacity-75">({rec.note})</span>
                                                        )}
                                                      </span>
                                                    );
                                                  })}
                                                </div>
                                              ) : (
                                                <span className="text-slate-400">—</span>
                                              )}
                                            </td>
                                            <td className="px-4 py-3 text-slate-600 space-y-1 min-w-[260px]">
                                  {rep &&
                                  (parsedTestimonies.rest ||
                                    parsedTestimonies.tagged ||
                                    rep.prayer_needs ||
                                    rep.challenges ||
                                    parsedNextSteps.tagged ||
                                    parsedNextSteps.rest) ? (
                                    <>
                                      {parsedTestimonies.rest && (
                                        <p>
                                          <span className="font-semibold text-slate-800">
                                            Свидетельства:
                                          </span>{" "}
                                          {parsedTestimonies.rest}
                                        </p>
                                      )}
                                      {parsedTestimonies.tagged && (
                                        <p>
                                          <span className="font-semibold text-slate-800">
                                            По колену:
                                          </span>{" "}
                                          {parsedTestimonies.tagged}
                                        </p>
                                      )}
                                      {rep.prayer_needs && (
                                        <p>
                                          <span className="font-semibold text-slate-800">
                                            Молитвы:
                                          </span>{" "}
                                          {rep.prayer_needs}
                                        </p>
                                      )}
                                      {rep.challenges && (
                                        <p>
                                          <span className="font-semibold text-slate-800">
                                            Трудности:
                                          </span>{" "}
                                          {rep.challenges}
                                        </p>
                                      )}
                                      {parsedNextSteps.tagged && (
                                        <p>
                                          <span className="font-semibold text-slate-800">
                                            По домашкам:
                                          </span>{" "}
                                          {parsedNextSteps.tagged}
                                        </p>
                                      )}
                                      {parsedNextSteps.rest && (
                                        <p>
                                          <span className="font-semibold text-slate-800">
                                            Дальнейшие шаги:
                                          </span>{" "}
                                          {parsedNextSteps.rest}
                                        </p>
                                      )}
                                    </>
                                  ) : (
                                    <span className="text-slate-400">—</span>
                                  )}
                                </td>
                                          <td className="px-4 py-3 text-slate-700 whitespace-nowrap min-w-[190px]">
                                  {(() => {
                                    const presentRecords = records.filter((r) => r.status === "present");
                                    const isTribeLeadershipReport = !item.home_church_id;

                                    if (isTribeLeadershipReport) {
                                  let dcLeadersCount = 0;
                                  let assistantsCount = 0;

                                  for (const rec of presentRecords) {
                                    const personObj = Array.isArray(rec.people)
                                      ? rec.people[0]
                                      : rec.people;
                                    const pRecord = personObj as {
                                      full_name?: string | null;
                                      category?: string | null;
                                      church_title?: string | null;
                                      dc_status?: string | null;
                                    } | null;

                                    const matchedLeader = dcLeadersAndAssistants.find(
                                      (l) =>
                                        pRecord?.full_name &&
                                        l.full_name?.trim().toLowerCase() ===
                                          pRecord.full_name.trim().toLowerCase()
                                    );

                                    const roleHint = `${matchedLeader?.role ?? ""} ${pRecord?.dc_status ?? ""} ${pRecord?.category ?? ""} ${pRecord?.church_title ?? ""} ${matchedLeader?.church_title ?? ""}`.toLowerCase();

                                    if (
                                      roleHint.includes("assistant") ||
                                      roleHint.includes("помощн") ||
                                      roleHint.includes("ассист") ||
                                      roleHint.includes("зам") ||
                                      roleHint.includes("deputy")
                                    ) {
                                      assistantsCount += 1;
                                    } else if (
                                      roleHint.includes("leader") ||
                                      roleHint.includes("лидер") ||
                                      roleHint.includes("dc_leader") ||
                                      roleHint.includes("дц") ||
                                      roleHint.includes("руковод") ||
                                      roleHint.includes("старейш") ||
                                      roleHint.includes("пастор") ||
                                      roleHint.includes("служит") ||
                                      roleHint.includes("coord") ||
                                      matchedLeader?.role?.toLowerCase().includes("dc")
                                    ) {
                                      dcLeadersCount += 1;
                                    }
                                  }

                                  return (
                                    <div className="space-y-0.5 text-xs">
                                      <div>
                                        <span className="text-slate-500">Лидеров ДЦ:</span>{" "}
                                        <span className="font-semibold text-slate-900">{dcLeadersCount}</span>
                                      </div>
                                      <div>
                                        <span className="text-slate-500">Помощников:</span>{" "}
                                        <span className="font-semibold text-slate-900">{assistantsCount}</span>
                                      </div>
                                    </div>
                                  );
                                }

                                    let dcMemberCount = 0;
                                    let newCount = 0;
                                    let childrenCount = 0;

                                    for (const rec of presentRecords) {
                                      const personObj = Array.isArray(rec.people)
                                        ? rec.people[0]
                                        : rec.people;
                                      const pRecord = personObj as {
                                        category?: string | null;
                                      } | null;
                                      const cat = (pRecord?.category ?? "").toLowerCase();

                                      if (
                                        cat.includes("child") ||
                                        cat.includes("children") ||
                                        cat.includes("дет") ||
                                        cat.includes("реб")
                                      ) {
                                        childrenCount += 1;
                                      } else if (
                                        cat.includes("new") ||
                                        cat.includes("нов") ||
                                        cat.includes("guest") ||
                                        cat.includes("гост") ||
                                        cat.includes("first_visit")
                                      ) {
                                        newCount += 1;
                                      } else {
                                        dcMemberCount += 1;
                                      }
                                    }

                                  

  return (
                                      <div className="space-y-0.5 text-xs">
                                        <div>
                                          <span className="text-slate-500">Член ДЦ:</span>{" "}
                                          <span className="font-semibold text-slate-900">{dcMemberCount}</span>
                                        </div>
                                        <div>
                                          <span className="text-slate-500">Новый:</span>{" "}
                                          <span className="font-semibold text-slate-900">{newCount}</span>
                                        </div>
                                        <div>
                                          <span className="text-slate-500">Дети:</span>{" "}
                                          <span className="font-semibold text-slate-900">{childrenCount}</span>
                                        </div>
                                      </div>
                                    );
                                  })()}
                                </td>
                              </tr>
                                        );
                                      })}
                                    </tbody>
                                  </table>
                                </div>
                          )}
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          );
        })()}
      </section>

      {attentionDetails.length > 0 && (
        <section className="bg-white border border-slate-200 rounded-xl p-6 shadow-sm space-y-3">
          <h2 className="text-lg font-semibold">
            Люди, требующие пасторского внимания ({attentionDetails.length})
          </h2>
          <ul className="divide-y divide-slate-100">
            {attentionDetails.map((item) => (
              <li key={item.id} className="py-3 text-sm space-y-1">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="font-semibold text-slate-900">
                    {item.personName}{" "}
                    {item.churchTitle && (
                      <span className="ml-1.5 inline-flex items-center rounded-full border border-amber-200 bg-amber-50 px-2 py-0.5 text-[11px] font-semibold text-amber-900">
                        {item.churchTitle}
                      </span>
                    )}{" "}
                    <span className="text-xs font-normal text-slate-500">
                      ({item.churchName})
                    </span>
                  </p>
                  <span className="text-xs font-medium px-2.5 py-0.5 rounded-full bg-amber-50 text-amber-800 border border-amber-200">
                    {item.stageLabel}
                  </span>
                </div>
                {item.observation && (
                  <p className="text-xs text-slate-600">{item.observation}</p>
                )}
                {item.nextStep && (
                  <p className="text-xs font-medium text-slate-800">
                    Следующий шаг: {item.nextStep}
                  </p>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
