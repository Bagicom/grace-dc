"use client";

import { FormEvent, useEffect, useMemo, useRef, useState } from "react";
import { createClient, CHURCH_TITLES } from "@/lib/supabase/client";

export type GenderCode = "М" | "Ж" | "Р";
export type PersonCategory = "член ДЦ" | "member" | "guest" | "child";
export type DcStatusLabel = "новый" | "гость" | "член ДЦ" | "служитель";
export type GrowthStageLabel =
  | "Примирение"
  | "Исцеление"
  | "Ученичество"
  | "Снаряжение"
  | "Служение и миссия";

export type AttendanceColor = "burgundy" | "yellow" | "green" | "white";

export type PersonRow = {
  id: string;
  home_church_id: string;
  full_name: string;
  gender: GenderCode;
  date_of_birth: string | null;
  dc_status: DcStatusLabel;
  church_title?: string | null;
  category: string;
  first_visit_date: string | null;
  is_active: boolean;
  deleted_at?: string | null;
  avatar_url?: string | null;
  ministry?: string | null;
  family_members?: FamilyMemberLink[] | null;
};

export type FamilyRelationType =
  | "Супруг(а)"
  | "Ребёнок"
  | "Родитель"
  | "Брат/Сестра"
  | "Родственник";

export type FamilyMemberLink = {
  relation: FamilyRelationType;
  full_name: string;
  person_id?: string | null;
};

const MINISTRY_OPTIONS = [
  "прославление",
  "детское",
  "администрация",
  "группа порядка",
  "молодежное",
  "подростковое",
  "жемчужины",
  "хор",
  "Альфа-курс",
  "Исцеление",
  "Научить",
  "Служить",
] as const;

const FAMILY_RELATIONS: FamilyRelationType[] = [
  "Супруг(а)",
  "Ребёнок",
  "Родитель",
  "Брат/Сестра",
  "Родственник",
];

type ReadinessRow = {
  person_id: string;
  current_stage: string | null;
  updated_at: string;
};

type ReadinessAssessmentLight = {
  person_id: string;
  stage: string;
  status: string;
  assessed_at: string;
};

const ORDERED_GROWTH_STAGES: { key: string; label: GrowthStageLabel }[] = [
  { key: "reconciliation", label: "Примирение" },
  { key: "healing", label: "Исцеление" },
  { key: "discipleship", label: "Ученичество" },
  { key: "equipping", label: "Снаряжение" },
  { key: "service_mission", label: "Служение и миссия" },
];

function resolveCurrentStageFromAssessments(
  personAssessments: ReadinessAssessmentLight[],
  fallbackStage?: string | null
): GrowthStageLabel {
  const latestByStage = new Map<string, string>();
  for (const row of personAssessments) {
    if (!latestByStage.has(row.stage)) {
      latestByStage.set(row.stage, row.status);
    }
  }

  if (latestByStage.size === 0) {
    return fallbackStage ? normalizeGrowthStage(fallbackStage) : "Примирение";
  }

  for (const st of ORDERED_GROWTH_STAGES) {
    const status = latestByStage.get(st.key);
    if (status !== "completed") {
      return st.label;
    }
  }

  return ORDERED_GROWTH_STAGES[ORDERED_GROWTH_STAGES.length - 1].label;
}
type AttendanceHistoryPoint = {
  date: string;
  attended: boolean;
};

type AttendanceLogRow = {
  person_id: string;
  attended: boolean;
  weekly_reports: {
    meeting_date: string;
    home_church_id: string;
  } | null;
};

type ChurchOption = {
  id: string;
  name: string;
  tribe_id?: string | null;
  leader_id?: string | null;
  assistant_id?: string | null;
};

type PersonNoteRow = {
  id: string;
  person_id: string;
  note_text: string;
  created_at: string;
};

type PersonTaskRow = {
  id: string;
  title: string;
  due_date: string | null;
  status: string;
};

const GROWTH_STAGES: GrowthStageLabel[] = [
  "Примирение",
  "Исцеление",
  "Ученичество",
  "Снаряжение",
  "Служение и миссия",
];

const MONTHS_RU = [
  "января",
  "февраля",
  "марта",
  "апреля",
  "мая",
  "июня",
  "июля",
  "августа",
  "сентября",
  "октября",
  "ноября",
  "декабря",
];

function normalizeGrowthStage(raw: string | null | undefined): GrowthStageLabel {
  if (!raw) return "Примирение";
  const lower = raw.toLowerCase();
  if (lower.includes("примир") || lower.includes("reconcil")) return "Примирение";
  if (lower.includes("исцел") || lower.includes("heal")) return "Исцеление";
  if (lower.includes("ученич") || lower.includes("discip")) return "Ученичество";
  if (lower.includes("снаряж") || lower.includes("equip")) return "Снаряжение";
  if (
    lower.includes("сужен") ||
    lower.includes("мисси") ||
    lower.includes("miss") ||
    lower.includes("send")
  ) {
    return "Служение и миссия";
  }
  return "Примирение";
}

function stageToDbValue(stage: GrowthStageLabel): string {
  switch (stage) {
    case "Примирение":
      return "reconciliation";
    case "Исцеление":
      return "healing";
    case "Ученичество":
      return "discipleship";
    case "Снаряжение":
      return "equipping";
    case "Служение и миссия":
      return "mission";
  }
}

function statusToCategory(status: DcStatusLabel, gender?: GenderCode): string {
  if (gender === "Р") return "child";
  if (status === "гость" || status === "новый") return "guest";
  return "член ДЦ";
}

function formatBirthDateRu(dateStr: string | null): string {
  if (!dateStr) return "—";
  const parts = dateStr.split("-");
  if (parts.length !== 3) return dateStr;
  const year = Number(parts[0]);
  const monthIdx = Number(parts[1]) - 1;
  const day = Number(parts[2]);
  if (!year || monthIdx < 0 || monthIdx > 11 || !day) return dateStr;
  return `${day} ${MONTHS_RU[monthIdx]} ${year}`;
}

function formatShortDateRu(dateStr: string): string {
  const parts = dateStr.slice(0, 10).split("-");
  if (parts.length !== 3) return dateStr;
  return `${parts[2]}.${parts[1]}`;
}

function formatExactAgeYearMonth(dateStr: string | null): string {
  if (!dateStr) return "—";
  const parts = dateStr.split("-");
  if (parts.length !== 3) return "—";
  const birthYear = Number(parts[0]);
  const birthMonth = Number(parts[1]) - 1;
  const birthDay = Number(parts[2]);
  if (!birthYear || birthMonth < 0 || birthMonth > 11 || !birthDay) return "—";

  const now = new Date();
  let years = now.getFullYear() - birthYear;
  let months = now.getMonth() - birthMonth;

  if (now.getDate() < birthDay) {
    months -= 1;
  }
  if (months < 0) {
    years -= 1;
    months += 12;
  }
  if (years < 0) return "—";

  return `${Math.max(0, years)}, ${Math.max(0, months)}`;
}

function getUpcomingBirthdayInfo(dateStr: string | null): {
  daysUntil: number;
  dateLabel: string;
  turningAge: number;
} | null {
  if (!dateStr) return null;
  const parts = dateStr.split("-");
  if (parts.length !== 3) return null;
  const birthYear = Number(parts[0]);
  const month = Number(parts[1]);
  const day = Number(parts[2]);
  if (!birthYear || !month || !day) return null;

  const today = new Date();
  today.setHours(0, 0, 0, 0);

  let nextYear = today.getFullYear();
  let nextBday = new Date(nextYear, month - 1, day);
  if (nextBday.getTime() < today.getTime()) {
    nextYear += 1;
    nextBday = new Date(nextYear, month - 1, day);
  }

  const diffDays = Math.round(
    (nextBday.getTime() - today.getTime()) / (1000 * 60 * 60 * 24)
  );
  if (diffDays < 0 || diffDays > 30) return null;

  return {
    daysUntil: diffDays,
    dateLabel: `${day} ${MONTHS_RU[month - 1]}`,
    turningAge: nextYear - birthYear,
  };
}

function computeAttendanceColor(records: boolean[]): AttendanceColor {
  if (!records || records.length === 0) return "white";
  const recent = records.slice(0, 4);
  const attendedCount = recent.filter(Boolean).length;
  if (attendedCount === 0) return "burgundy";
  if (recent.length >= 2 && attendedCount === recent.length) return "green";
  return "yellow";
}

const ATTENDANCE_STYLES: Record<
  AttendanceColor,
  { label: string; badgeClass: string; dotClass: string }
> = {
  burgundy: {
    label: "Бордовый",
    badgeClass: "bg-[#5C111E] text-white border-[#420A14]",
    dotClass: "bg-[#8B1A2B]",
  },
  yellow: {
    label: "Жёлтый",
    badgeClass: "bg-amber-100 text-amber-900 border-amber-300",
    dotClass: "bg-amber-400",
  },
  green: {
    label: "Зелёный",
    badgeClass: "bg-emerald-100 text-emerald-900 border-emerald-300",
    dotClass: "bg-emerald-500",
  },
  white: {
    label: "Белый",
    badgeClass: "bg-white text-neutral-700 border-neutral-300",
    dotClass: "bg-neutral-200 border border-neutral-400",
  },
};

function getInverseFamilyRelation(relation: FamilyRelationType): FamilyRelationType {
  switch (relation) {
    case "Родитель":
      return "Ребёнок";
    case "Ребёнок":
      return "Родитель";
    case "Супруг(а)":
      return "Супруг(а)";
    case "Брат/Сестра":
      return "Брат/Сестра";
    default:
      return "Родственник";
  }
}



const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
function isPersistedUuid(val: unknown): val is string {
  if (typeof val !== "string") return false;
  const trimmed = val.trim();
  if (!trimmed || trimmed.startsWith("spouse-from-card")) return false;
  return UUID_RE.test(trimmed);
}

function readPersonExtraMeta(personId: string): {
  avatar_url?: string | null;
  ministry?: string | null;
  family_members?: FamilyMemberLink[];
} {
  if (typeof window === "undefined") return {};
  try {
    const raw = window.localStorage.getItem(`grace_person_meta_${personId}`);
    if (!raw) return {};
    return JSON.parse(raw);
  } catch {
    return {};
  }
}

function isHeicDataUrl(url: string): boolean {
  if (!url) return false;
  if (url.startsWith("data:image/heic") || url.startsWith("data:image/heif")) return true;
  try {
    const commaIdx = url.indexOf(",");
    if (commaIdx !== -1 && url.slice(0, commaIdx).includes(";base64")) {
      const sample = atob(url.slice(commaIdx + 1, commaIdx + 64));
      if (
        sample.includes("ftypheic") ||
        sample.includes("ftypmif1") ||
        sample.includes("ftypheix") ||
        sample.includes("ftyphevc")
      ) {
        return true;
      }
    }
  } catch {
    // ignore
  }
  return false;
}

function writePersonExtraMeta(
  personId: string,
  meta: {
    avatar_url?: string | null;
    ministry?: string | null;
    family_members?: FamilyMemberLink[];
  }
) {
  if (typeof window === "undefined") return;
  const serialized = JSON.stringify(meta);
  const key = `grace_person_meta_${personId}`;
  try {
    window.localStorage.setItem(key, serialized);
  } catch {
    try {
      const keysToRemove: string[] = [];
      for (let i = 0; i < window.localStorage.length; i++) {
        const k = window.localStorage.key(i);
        if (k && k.startsWith("grace_person_meta_") && k !== key) {
          keysToRemove.push(k);
        }
      }
      for (const k of keysToRemove) {
        window.localStorage.removeItem(k);
      }
      window.localStorage.setItem(key, serialized);
    } catch {
      // игнорируем переполнение хранилища
    }
  }
}

export default function PeopleSection({
  homeChurchId,
  homeChurchName,
  churches = [],
  onSelectChurchId,
  currentRole = "dc_leader",
  tribeIds,
  onPeopleChanged,
}: {
  homeChurchId: string;
  homeChurchName: string;
  churches?: ChurchOption[];
  onSelectChurchId?: (id: string) => void;
  currentRole?: string;
  tribeIds?: string[];
  onPeopleChanged?: () => void;
}) {
  const [supabase] = useState(() => createClient());

  const [people, setPeople] = useState<PersonRow[]>([]);
  const [deletedPeople, setDeletedPeople] = useState<PersonRow[]>([]);
  const [showPeopleTrash, setShowPeopleTrash] = useState(false);
  const [confirmDeletePersonId, setConfirmDeletePersonId] = useState<string | null>(null);
  const [deletingPerson, setDeletingPerson] = useState(false);
  const [confirmClearTrash, setConfirmClearTrash] = useState(false);
  const [clearingTrash, setClearingTrash] = useState(false);
  const [allChurches, setAllChurches] = useState<ChurchOption[]>([]);
  const [tribesList, setTribesList] = useState<{ id: string; name: string }[]>([]);
  const [stageByPerson, setStageByPerson] = useState<
    Record<string, GrowthStageLabel>
  >({});
  const [attendanceByPerson, setAttendanceByPerson] = useState<
    Record<string, AttendanceColor>
  >({});
  const [attendanceTimelineByPerson, setAttendanceTimelineByPerson] = useState<
    Record<string, AttendanceHistoryPoint[]>
  >({});
  const [loading, setLoading] = useState(true);
  const [showArchived, setShowArchived] = useState(false);

  // Фильтры и поиск в таблице участников
  const [searchQuery, setSearchQuery] = useState("");
  const [filterGender, setFilterGender] = useState<"all" | GenderCode>("all");
  const [filterStatus, setFilterStatus] = useState<"all" | DcStatusLabel>("all");
  const [filterAttendance, setFilterAttendance] = useState<"all" | AttendanceColor>("all");
  const [filterStage, setFilterStage] = useState<"all" | GrowthStageLabel>("all");

  // Форма добавления члена ДЦ
  const [fullName, setFullName] = useState("");
  const [gender, setGender] = useState<GenderCode>("М");
  const [dateOfBirth, setDateOfBirth] = useState("");
  const [dcStatus, setDcStatus] = useState<DcStatusLabel>("член ДЦ");
  const [submitting, setSubmitting] = useState(false);

  // Карточка члена ДЦ (модальное окно при клике на имя)
  const [selectedPerson, setSelectedPerson] = useState<PersonRow | null>(null);
  const [personNotes, setPersonNotes] = useState<PersonNoteRow[]>([]);
  const [personTasks, setPersonTasks] = useState<PersonTaskRow[]>([]);
  const [newNoteText, setNewNoteText] = useState("");
  const [cardLoading, setCardLoading] = useState(false);
  const [noteSaving, setNoteSaving] = useState(false);

  // Модальный/быстрый блок создания задачи из строки
  const [taskTarget, setTaskTarget] = useState<PersonRow | null>(null);
  const [taskTitle, setTaskTitle] = useState("");
  const [taskDueDate, setTaskDueDate] = useState("");
  const [taskSaving, setTaskSaving] = useState(false);

  // Быстрый перевод в другую ДЦ
  const [transferTarget, setTransferTarget] = useState<PersonRow | null>(null);
  const [transferChurchId, setTransferChurchId] = useState("");
  const [transferSaving, setTransferSaving] = useState(false);

  const [message, setMessage] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  async function loadRosterData() {
    if (!homeChurchId) return;
    setLoading(true);

    const [
      { data: peopleData, error: peopleError },
      { data: readinessData },
      { data: assessmentsData },
      { data: attendanceData },
      { data: churchesData },
    ] = await Promise.all([
      supabase
        .from("people")
        .select(
          "id, home_church_id, full_name, gender, date_of_birth, dc_status, church_title, category, first_visit_date, is_active, deleted_at, avatar_url, ministry, family_members"
        )
        .eq("home_church_id", homeChurchId)
        .order("full_name", { ascending: true }),
      supabase
        .from("spiritual_readiness")
        .select("person_id, current_stage, updated_at")
        .eq("home_church_id", homeChurchId)
        .order("updated_at", { ascending: false }),
      supabase
        .from("readiness_assessments")
        .select("person_id, stage, status, assessed_at")
        .order("assessed_at", { ascending: false }),
      supabase
        .from("attendance_logs")
        .select("person_id, attended, weekly_reports(meeting_date, home_church_id)")
        .order("created_at", { ascending: false }),
      supabase
        .from("home_churches")
        .select("*")
        .eq("is_active", true)
        .is("deleted_at", null)
        .is("deleted_at", null)
        .order("name", { ascending: true }),
    ]);

    if (peopleError) {
      setMessage({
        type: "error",
        text: `Ошибка загрузки состава ДЦ: ${peopleError.message}`,
      });
      setLoading(false);
      return;
    }

    const loadedPeople = ((peopleData ?? []) as Array<Record<string, unknown>>).map(
      (row) => {
        const rawGender = row.gender ?? "М";
        const parsedGender: GenderCode =
          rawGender === "Ж" || rawGender === "Р" ? rawGender : "М";

        const rawStatusStr = String(row.dc_status ?? "").trim();
        const rawCatStr = String(row.category ?? "").trim().toLowerCase();
        const parsedStatus: DcStatusLabel =
          rawStatusStr === "новый"
            ? "новый"
            : rawStatusStr === "служитель"
            ? "служитель"
            : rawStatusStr === "гость" || rawCatStr === "guest"
            ? "гость"
            : rawStatusStr === "член ДЦ"
            ? "член ДЦ"
            : "член ДЦ";
        const rawCategory = String(row.category ?? parsedStatus);

        return {
          id: String(row.id ?? ""),
          home_church_id: String(row.home_church_id ?? ""),
          full_name: String(row.full_name ?? ""),
          gender: parsedGender,
          date_of_birth: (row.date_of_birth as string | null) ?? null,
          dc_status: parsedStatus,
          church_title: (row.church_title as string | null) ?? null,
          category: rawCategory,
          first_visit_date: (row.first_visit_date as string | null) ?? null,
          is_active: Boolean(row.is_active ?? true),
          deleted_at: (row.deleted_at as string | null) ?? null,
          avatar_url:
            ((row as Record<string, unknown>).avatar_url as string | null) ??
            readPersonExtraMeta(String(row.id ?? "")).avatar_url ??
            null,
          ministry:
            ((row as Record<string, unknown>).ministry as string | null) ??
            readPersonExtraMeta(String(row.id ?? "")).ministry ??
            null,
          family_members:
            Array.isArray((row as Record<string, unknown>).family_members)
              ? ((row as Record<string, unknown>).family_members as FamilyMemberLink[])
              : readPersonExtraMeta(String(row.id ?? "")).family_members ?? null,
        } satisfies PersonRow;
      }
    );

    const fallbackStageByPerson: Record<string, string | null> = {};
    for (const r of (readinessData ?? []) as ReadinessRow[]) {
      if (!(r.person_id in fallbackStageByPerson)) {
        fallbackStageByPerson[r.person_id] = r.current_stage;
      }
    }

    const assessmentsByPerson: Record<string, ReadinessAssessmentLight[]> = {};
    for (const a of (assessmentsData ?? []) as ReadinessAssessmentLight[]) {
      if (!assessmentsByPerson[a.person_id]) {
        assessmentsByPerson[a.person_id] = [];
      }
      assessmentsByPerson[a.person_id].push(a);
    }

    const stageMap: Record<string, GrowthStageLabel> = {};
    for (const p of loadedPeople) {
      stageMap[p.id] = resolveCurrentStageFromAssessments(
        assessmentsByPerson[p.id] ?? [],
        fallbackStageByPerson[p.id]
      );
    }

    const historyMap: Record<string, AttendanceHistoryPoint[]> = {};
    for (const log of (attendanceData ?? []) as unknown as AttendanceLogRow[]) {
      if (log.weekly_reports?.home_church_id === homeChurchId) {
        if (!historyMap[log.person_id]) historyMap[log.person_id] = [];
        historyMap[log.person_id].push({
          date: log.weekly_reports.meeting_date,
          attended: Boolean(log.attended),
        });
      }
    }

    const colorMap: Record<string, AttendanceColor> = {};
    for (const p of loadedPeople) {
      const points = (historyMap[p.id] ?? []).sort((a, b) =>
        b.date.localeCompare(a.date)
      );
      historyMap[p.id] = points;
      colorMap[p.id] = computeAttendanceColor(points.map((pt) => pt.attended));
    }

    setPeople(loadedPeople.filter((item) => !item.deleted_at));
    setDeletedPeople(loadedPeople.filter((item) => Boolean(item.deleted_at)));
    setStageByPerson(stageMap);
    setAttendanceByPerson(colorMap);
    setAttendanceTimelineByPerson(historyMap);
    setAllChurches((churchesData ?? []) as ChurchOption[]);
    const { data: tribesData } = await supabase
      .from("tribes")
      .select("id, name")
      .is("deleted_at", null);
    if (Array.isArray(tribesData)) {
      setTribesList(tribesData as { id: string; name: string }[]);
    }
    setLoading(false);
  }

  useEffect(() => {
    loadRosterData();
  }, [homeChurchId]);

  const [editingPersonCard, setEditingPersonCard] = useState(false);
  const [savingPersonCard, setSavingPersonCard] = useState(false);
  const [cardSaveStatus, setCardSaveStatus] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);
  const [editFullName, setEditFullName] = useState("");
  const [editGender, setEditGender] = useState<GenderCode>("М");
  const [editDateOfBirth, setEditDateOfBirth] = useState("");
  const [editDcStatus, setEditDcStatus] = useState<DcStatusLabel>("член ДЦ");
  const [editCategory, setEditCategory] = useState<string>("member");
  const [editFirstVisitDate, setEditFirstVisitDate] = useState("");
  const [editChurchTitle, setEditChurchTitle] = useState("");
  const [editMinistry, setEditMinistry] = useState("");
  const [editAvatarUrl, setEditAvatarUrl] = useState("");
  const [avatarLoadFailed, setAvatarLoadFailed] = useState(false);
  const avatarFileInputRef = useRef<HTMLInputElement | null>(null);
  const sessionMetaCacheRef = useRef<
    Record<string, { avatar_url?: string | null; ministry?: string | null; family_members?: FamilyMemberLink[] }>
  >({});
  const [editFamilyMembers, setEditFamilyMembers] = useState<FamilyMemberLink[]>([]);
  const [familyRelationInput, setFamilyRelationInput] = useState<FamilyRelationType>("Супруг(а)");
  const [familyQueryInput, setFamilyQueryInput] = useState("");
  const [selectedFamilyPersonId, setSelectedFamilyPersonId] = useState<string | null>(null);

  function fillPersonEditForm(person: PersonRow) {
    const extra = readPersonExtraMeta(person.id);
    setEditFullName(person.full_name);
    setEditGender(person.gender);
    setEditDateOfBirth(person.date_of_birth ?? "");
    setEditDcStatus(person.dc_status);
    setEditCategory(person.category || "member");
    setEditFirstVisitDate(person.first_visit_date ?? "");
    setEditChurchTitle(person.church_title ?? "");
    setEditMinistry(person.ministry ?? extra.ministry ?? "");
    setEditAvatarUrl(person.avatar_url ?? extra.avatar_url ?? "");
    setEditFamilyMembers(
      Array.isArray(person.family_members)
        ? person.family_members
        : extra.family_members ?? []
    );
    setFamilyQueryInput("");
    setSelectedFamilyPersonId(null);
  }

  async function handleSavePersonCard() {
    if (!selectedPerson || !editFullName.trim()) return;
    setSavingPersonCard(true);
    setCardSaveStatus(null);
    setMessage(null);

    const basePayload = {
      full_name: editFullName.trim(),
      gender: editGender,
      date_of_birth: editDateOfBirth || null,
      dc_status: editDcStatus,
      category: editCategory,
      first_visit_date: editFirstVisitDate || null,
      ...(currentRole === "pastor" ? { church_title: editChurchTitle || null } : {}),
    };

    const extraMeta = {
      avatar_url: editAvatarUrl.trim() || null,
      ministry: editMinistry || null,
      family_members: editFamilyMembers,
    };

    sessionMetaCacheRef.current[selectedPerson.id] = extraMeta;
    writePersonExtraMeta(selectedPerson.id, extraMeta);

    let dbWarning = "";

    const canPersistToDb = isPersistedUuid(selectedPerson.id);
    const sanitizedFamilyMembers = Array.isArray(extraMeta.family_members)
      ? extraMeta.family_members.map((item) => ({
          ...item,
          person_id: isPersistedUuid(item?.person_id) ? item.person_id : null,
        }))
      : extraMeta.family_members;

    const extRes = canPersistToDb
      ? await supabase
          .from("people")
          .update({
            ...basePayload,
            avatar_url: extraMeta.avatar_url,
            ministry: extraMeta.ministry,
            family_members: sanitizedFamilyMembers,
          })
          .eq("id", selectedPerson.id)
          .select("id")
      : { data: null, error: null };

    if (extRes.error && canPersistToDb) {
      const baseRes = await supabase
        .from("people")
        .update(basePayload)
        .eq("id", selectedPerson.id)
        .select("id");

      if (baseRes.error) {
        dbWarning = `БД вернула ошибку: ${baseRes.error.message}`;
      } else if (!baseRes.data || baseRes.data.length === 0) {
        dbWarning = "Запись в БД не обновлена (проверьте права/RLS на таблице people)";
      }
    } else if (!extRes.data || extRes.data.length === 0) {
      dbWarning = "Запись в БД не обновлена (проверьте права/RLS на таблице people)";
    }

    const updatedPerson: PersonRow = {
      ...selectedPerson,
      ...basePayload,
      avatar_url: extraMeta.avatar_url,
      ministry: extraMeta.ministry,
      family_members: extraMeta.family_members,
    };

    const reciprocalUpdates: Record<string, FamilyMemberLink[]> = {};
    for (const fm of editFamilyMembers) {
      if (!fm.person_id || fm.person_id === selectedPerson.id) continue;
      const targetPerson = people.find((item) => item.id === fm.person_id);
      if (!targetPerson) continue;

      const targetExtra = readPersonExtraMeta(targetPerson.id);
      const targetMem = sessionMetaCacheRef.current[targetPerson.id] ?? {};
      const currentTargetLinks: FamilyMemberLink[] =
        targetMem.family_members ??
        (Array.isArray(targetPerson.family_members)
          ? targetPerson.family_members
          : targetExtra.family_members ?? []);

      const inverseRel = getInverseFamilyRelation(fm.relation);
      const alreadyLinked = currentTargetLinks.some(
        (item) =>
          item.person_id === selectedPerson.id &&
          item.relation === inverseRel
      );

      if (!alreadyLinked) {
        const filteredOther = currentTargetLinks.filter(
          (item) => item.person_id !== selectedPerson.id
        );
        const nextTargetLinks: FamilyMemberLink[] = [
          ...filteredOther,
          {
            relation: inverseRel,
            full_name: updatedPerson.full_name,
            person_id: selectedPerson.id,
          },
        ];

        reciprocalUpdates[targetPerson.id] = nextTargetLinks;
        const nextTargetMeta = {
          avatar_url: targetMem.avatar_url ?? targetPerson.avatar_url ?? targetExtra.avatar_url ?? null,
          ministry: targetMem.ministry ?? targetPerson.ministry ?? targetExtra.ministry ?? null,
          family_members: nextTargetLinks,
        };
        sessionMetaCacheRef.current[targetPerson.id] = nextTargetMeta;
        writePersonExtraMeta(targetPerson.id, nextTargetMeta);

        const relRes = await supabase
          .from("people")
          .update({ family_members: nextTargetLinks })
          .eq("id", targetPerson.id);
        if (relRes.error) {
          // Если колонка family_members отсутствует в схеме БД, данные сохранены в мета-кэше
        }
      }
    }

    setSelectedPerson(updatedPerson);
    setPeople((prev) =>
      prev.map((item) => {
        if (item.id === updatedPerson.id) return updatedPerson;
        if (reciprocalUpdates[item.id]) {
          return { ...item, family_members: reciprocalUpdates[item.id] };
        }
        return item;
      })
    );

    if (dbWarning) {
      setCardSaveStatus({
        type: "error",
        text: `Данные сохранены локально, но ${dbWarning.toLowerCase()}.`,
      });
      setMessage({
        type: "error",
        text: `Карточка «${updatedPerson.full_name}»: ${dbWarning}.`,
      });
      setSavingPersonCard(false);
      return;
    }

    setCardSaveStatus({
      type: "success",
      text: "Изменения сохранены.",
    });
    setEditingPersonCard(false);
    setMessage({
      type: "success",
      text: `Карточка ${updatedPerson.full_name} сохранена.`,
    });
    onPeopleChanged?.();
    setSavingPersonCard(false);
  }

  async function handleDeletePerson(person: PersonRow) {
    if (confirmDeletePersonId !== person.id) {
      setConfirmDeletePersonId(person.id);
      return;
    }

    setDeletingPerson(true);
    setMessage(null);
    const { data: updatedRows, error } = await supabase
      .from("people")
      .update({ deleted_at: new Date().toISOString() })
      .eq("id", person.id)
      .select("id");

    setDeletingPerson(false);
    setConfirmDeletePersonId(null);

    if (error) {
      setMessage({
        type: "error",
        text: `Ошибка перемещения участника в корзину: ${error.message}`,
      });
      return;
    }

    if (!updatedRows || updatedRows.length === 0) {
      setMessage({
        type: "error",
        text: "База данных не разрешила переместить участника в корзину (RLS). Проверьте политику UPDATE для таблицы people.",
      });
      return;
    }

    if (selectedPerson?.id === person.id) {
      setEditingPersonCard(false);
      setSelectedPerson(null);
    }
    setPeople((prev) => prev.filter((item) => item.id !== person.id));
    setMessage({
      type: "success",
      text: `Участник «${person.full_name}» перемещён в корзину.`,
    });
  }

  const otherChurches = useMemo(
() => allChurches.filter((c) => c.id !== homeChurchId),
[allChurches, homeChurchId]
);

  const roleByPersonId = useMemo(() => {
const map: Record<string, "leader" | "assistant"> = {};
const currentChurch =
  allChurches.find((c) => c.id === homeChurchId) ??
  churches.find((c) => c.id === homeChurchId);

for (const item of people) {
  const title = (item.church_title || "").toLowerCase();
  const status = (item.dc_status || "").toLowerCase();
  if (
    currentChurch?.leader_id === item.id ||
    title.includes("лидер") ||
    status.includes("лидер")
  ) {
    map[item.id] = "leader";
  } else if (
    currentChurch?.assistant_id === item.id ||
    title.includes("помощник") ||
    status.includes("помощник")
  ) {
    map[item.id] = "assistant";
  }
}
return map;
}, [people, allChurches, churches, homeChurchId]);

  const dcLeadershipSummary = useMemo(() => {
    const activeBase = people.filter((person) => showArchived || person.is_active !== false);
    const churchesPool = [...allChurches, ...churches];
    const currentChurch = churchesPool.find(
      (c) =>
        c.id === homeChurchId ||
        (homeChurchName &&
          (((c as { name?: string; title?: string }).name ?? (c as { title?: string }).title) ?? "")
            .trim()
            .toLowerCase() === homeChurchName.trim().toLowerCase())
    ) as
      | {
          leader_id?: string | null;
          dc_leader_id?: string | null;
          assistant_id?: string | null;
          dc_assistant_id?: string | null;
        }
      | undefined;

    const leaderId = currentChurch?.leader_id ?? currentChurch?.dc_leader_id ?? null;
    const assistantId = currentChurch?.assistant_id ?? currentChurch?.dc_assistant_id ?? null;

    const leader =
      activeBase.find(
        (person) =>
          (leaderId && person.id === leaderId) ||
          roleByPersonId[person.id] === "leader" ||
          person.full_name.trim().toLowerCase() === "асхат толыбаев"
      ) ?? null;

    const assistant =
      activeBase.find(
        (person) =>
          person.id !== leader?.id &&
          ((assistantId && person.id === assistantId) || roleByPersonId[person.id] === "assistant")
      ) ?? null;

    let spouse: PersonRow | null = null;
    if (leader) {
      const extraMeta = readPersonExtraMeta(leader.id);
      const links: FamilyMemberLink[] = [
        ...(Array.isArray(leader.family_members) ? leader.family_members : []),
        ...(Array.isArray(extraMeta.family_members) ? extraMeta.family_members : []),
      ];
      const spouseLink = links.find((m) => {
        const rel = m?.relation ?? "".toLowerCase();
        return rel.includes("супруг") || rel.includes("жена") || rel.includes("муж") || rel.includes("spouse");
      });
      const leaderRaw = JSON.stringify(leader);
      const nameMatch = leaderRaw.match(/"(?:spouse_name|spouseName|супруга)"\s*:\s*"([^"]+)"/i);
      const explicitSpouseName = (spouseLink?.full_name || nameMatch?.[1] || "").trim().toLowerCase();

      const linkedSpouseId = spouseLink && isPersistedUuid(spouseLink.person_id) ? spouseLink.person_id : null;
      if (linkedSpouseId) {
        spouse = activeBase.find((person) => person.id === linkedSpouseId) ?? null;
      }
      if (!spouse && explicitSpouseName) {
        spouse =
          activeBase.find(
            (person) =>
              person.id !== leader.id &&
              person.full_name.trim().toLowerCase() === explicitSpouseName
          ) ??
          ({
            ...leader,
            id: `spouse-from-card-${leader.id}`,
            full_name: (spouseLink?.full_name || nameMatch?.[1] || "").trim(),
            gender: leader.gender === "М" ? "Ж" : leader.gender === "Ж" ? "М" : "Ж",
            church_title: null,
            is_active: true,
          } as PersonRow);
      }
      if (!spouse) {
        spouse =
          activeBase.find(
            (person) =>
              person.id !== leader.id &&
              person.id !== assistant?.id &&
              person.full_name.trim().toLowerCase().includes("евгения толыбаев")
          ) ?? null;
      }
      if (!spouse) {
        const leaderLastName = leader.full_name.trim().split(/\s+/).slice(-1)[0]?.toLowerCase() ?? "";
        spouse =
          activeBase.find((person) => {
            if (person.id === leader.id || person.id === assistant?.id) return false;
            if (leader.gender && person.gender && leader.gender === person.gender) return false;
            if (person.gender === "Р") return false;
            const pLastName = person.full_name.trim().split(/\s+/).slice(-1)[0]?.toLowerCase() ?? "";
            return Boolean(leaderLastName.length > 2 && pLastName === leaderLastName);
          }) ?? null;
      }
    }

    return { leader, spouse, assistant };
  }, [people, showArchived, allChurches, churches, homeChurchId, homeChurchName, roleByPersonId]);

  const filteredPeople = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const leaderId = dcLeadershipSummary.leader?.id ?? null;
    const spouseId = dcLeadershipSummary.spouse?.id ?? null;
    const assistantId = dcLeadershipSummary.assistant?.id ?? null;

    const priorityRank = (id: string) => {
      if (leaderId && id === leaderId) return 0;
      if (spouseId && id === spouseId) return 1;
      if (assistantId && id === assistantId) return 2;
      const r = roleByPersonId[id];
      if (r === "leader") return 0;
      if (r === "assistant") return 2;
      return 3;
    };

    const seenIds = new Set<string>();
    const seenKeys = new Set<string>();

    const candidates: PersonRow[] = [
      ...(dcLeadershipSummary.leader
        ? [
            {
              ...dcLeadershipSummary.leader,
              gender: dcLeadershipSummary.leader.gender || "М",
              is_active: dcLeadershipSummary.leader.is_active ?? true,
            },
          ]
        : []),
      ...(dcLeadershipSummary.spouse
        ? [
            {
              ...dcLeadershipSummary.spouse,
              gender: dcLeadershipSummary.spouse.gender || "Ж",
              is_active: dcLeadershipSummary.spouse.is_active ?? true,
            },
          ]
        : []),
      ...people,
    ];

    const deduped = candidates.filter((person) => {
      if (seenIds.has(person.id)) return false;
      seenIds.add(person.id);

      const normName = person.full_name.trim().toLowerCase().replace(/\s+/g, " ");
      const dedupeKey = `${normName}|${person.gender}|${person.date_of_birth ?? ""}`;
      if (seenKeys.has(dedupeKey)) return false;
      seenKeys.add(dedupeKey);

      const isPinnedLeader = Boolean(leaderId && person.id === leaderId);
      if (q && !person.full_name.toLowerCase().includes(q)) return false;
      if (!isPinnedLeader) {
        if (!showArchived && !person.is_active) return false;
        if (filterGender !== "all" && person.gender !== filterGender) return false;
        if (filterStatus !== "all" && person.dc_status !== filterStatus) return false;
        if (filterAttendance !== "all") {
          const att = attendanceByPerson[person.id] ?? "white";
          if (att !== filterAttendance) return false;
        }
        if (filterStage !== "all") {
          const st = stageByPerson[person.id] ?? "Примирение";
          if (st !== filterStage) return false;
        }
      }
      return true;
    });

    return deduped.sort((a, b) => {
      const diff = priorityRank(a.id) - priorityRank(b.id);
      if (diff !== 0) return diff;
      return a.full_name.localeCompare(b.full_name, "ru");
    });
  }, [
    people,
    dcLeadershipSummary,
    roleByPersonId,
    showArchived,
    searchQuery,
    filterGender,
    filterStatus,
    filterAttendance,
    filterStage,
    attendanceByPerson,
    stageByPerson,
  ]);

  async function openPersonCard(person: PersonRow) {
setSelectedPerson(person);
setCardLoading(true);
setPersonNotes([]);
setPersonTasks([]);
const [{ data: notesData }, { data: tasksData }] = await Promise.all([
  supabase
    .from("person_notes")
    .select("*")
    .eq("person_id", person.id)
    .order("created_at", { ascending: false }),
  supabase
    .from("person_tasks")
    .select("*")
    .eq("person_id", person.id)
    .order("created_at", { ascending: false }),
]);
if (Array.isArray(notesData)) setPersonNotes(notesData as PersonNoteRow[]);
if (Array.isArray(tasksData)) setPersonTasks(tasksData as PersonTaskRow[]);
setCardLoading(false);
}

  async function handleToggleArchive(person: PersonRow) {
const nextActive = !person.is_active;
const { error } = await supabase
  .from("people")
  .update({ is_active: nextActive })
  .eq("id", person.id);
if (error) {
  setMessage({ type: "error", text: `Ошибка обновления архива: ${error.message}` });
  return;
}
setPeople((prev) =>
  prev.map((item) => (item.id === person.id ? { ...item, is_active: nextActive } : item))
);
setMessage({
  type: "success",
  text: nextActive
    ? `Участник «${person.full_name}» возвращён из архива.`
    : `Участник «${person.full_name}» перемещён в архив.`,
});
}

  async function handleAddPersonNote(e: React.FormEvent) {
e.preventDefault();
if (!selectedPerson || !newNoteText.trim()) return;
setNoteSaving(true);
const { data, error } = await supabase
  .from("person_notes")
  .insert({ person_id: selectedPerson.id, content: newNoteText.trim() })
  .select("*")
  .single();
setNoteSaving(false);
if (error) {
  setMessage({ type: "error", text: `Ошибка добавления заметки: ${error.message}` });
  return;
}
if (data) {
  setPersonNotes((prev) => [data as PersonNoteRow, ...prev]);
}
setNewNoteText("");
}

  async function handleDeletePersonNote(noteId: string) {
const { error } = await supabase.from("person_notes").delete().eq("id", noteId);
if (error) {
  setMessage({ type: "error", text: `Ошибка удаления заметки: ${error.message}` });
  return;
}
setPersonNotes((prev) => prev.filter((n) => n.id !== noteId));
}

  async function handleRestorePerson(dp: PersonRow) {
const { error } = await supabase
  .from("people")
  .update({ deleted_at: null })
  .eq("id", dp.id);
if (error) {
  setMessage({ type: "error", text: `Ошибка восстановления: ${error.message}` });
  return;
}
setDeletedPeople((prev) => prev.filter((item) => item.id !== dp.id));
setPeople((prev) => [...prev, { ...dp, deleted_at: null }]);
setMessage({ type: "success", text: `Участник «${dp.full_name}» восстановлен.` });
}

  async function handleClearTrash() {
if (deletedPeople.length === 0) return;
setClearingTrash(true);
const ids = deletedPeople.map((dp) => dp.id);

const { error } = await supabase
  .from("people")
  .update({ is_active: false, deleted_at: null })
  .in("id", ids);

setClearingTrash(false);
setConfirmClearTrash(false);

if (error) {
  setMessage({
    type: "error",
    text: `Ошибка переноса записей в архив: ${error.message}`,
  });
  return;
}

setPeople((prev) => {
  const existingIds = new Set(prev.map((item) => item.id));
  const archivedItems = deletedPeople
    .filter((dp) => !existingIds.has(dp.id))
    .map((dp) => ({ ...dp, is_active: false, deleted_at: null }));
  const updatedExisting = prev.map((item) =>
    ids.includes(item.id) ? { ...item, is_active: false, deleted_at: null } : item
  );
  return [...updatedExisting, ...archivedItems];
});
setDeletedPeople([]);
setMessage({
  type: "success",
  text: "Записи из корзины перемещены в архив данных и скрыты из панели.",
});
}

  return (
    <section className="space-y-4">
  {message && (
    <div
      className={`rounded-xl border px-3.5 py-2.5 text-xs font-medium ${
        message.type === "error"
          ? "border-red-200 bg-red-50 text-red-800"
          : "border-emerald-200 bg-emerald-50 text-emerald-800"
      }`}
    >
      {message.text}
    </div>
  )}

    <div className="rounded-xl border border-neutral-200 bg-white p-3.5 space-y-3">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <div className="flex flex-wrap items-center gap-2.5">
        <h2 className="text-lg font-semibold text-neutral-900">
          Состав ДЦ
        </h2>
        {(() => {
          const pool = [...allChurches, ...churches];
          const dedupedChurches = Array.from(new Map(pool.map((c) => [c.id, c])).values());
          const activeChurchObj = dedupedChurches.find((c) => c.id === homeChurchId);
          const activeTribeId = (currentRole === "admin" || currentRole === "pastor") ? null : (activeChurchObj?.tribe_id ?? (tribeIds && tribeIds.length === 1 ? tribeIds[0] : null));
          const tribeOptions = activeTribeId
            ? dedupedChurches.filter((c) => c.tribe_id === activeTribeId)
            : dedupedChurches;
          const optionsList = tribeOptions.length > 0 ? tribeOptions : dedupedChurches;
          return optionsList.length > 0 ? (
            <select
              aria-label="Выбор ДЦ в колене"
              value={homeChurchId}
              onChange={(e) => onSelectChurchId?.(e.target.value)}
              className="rounded-lg border border-neutral-200 bg-white px-2.5 py-1 text-sm font-semibold text-neutral-900 hover:border-neutral-300 focus:border-red-500 focus:outline-none cursor-pointer"
            >
              {optionsList.map((ch) => (
                <option key={ch.id} value={ch.id}>
                  {ch.name}
                </option>
              ))}
            </select>
          ) : homeChurchName ? (
            <span className="text-sm font-semibold text-neutral-900">— {homeChurchName}</span>
          ) : null;
        })()}
        <span className="text-xs text-neutral-500">
          Участников: {filteredPeople.length}
        </span>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <button
          type="button"
          onClick={() => {
            const attBg=(c:string)=>c==="green"?"#dcfce7":c==="yellow"?"#fef9c3":(c==="burgundy"||c==="red")?"#ffe4e6":"#f3f4f6";
            const attFg=(c:string)=>c==="green"?"#166534":c==="yellow"?"#854d0e":(c==="burgundy"||c==="red")?"#9f1239":"#374151";
            const esc=(v:unknown)=>v??"".replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;");
            const headers=["№","ФИО","Роль / сан","Пол","Посещаемость ДЦ","Посещаемость ВС","Дата рождения","Возраст","Статус ДЦ","Этап роста","Служение","Состояние"];
            const headHtml="<tr>"+headers.map((h)=>`<th style="background:#166534;color:#ffffff;border:1px solid #d1d5db;padding:6px 10px;text-align:left;font-weight:700;">${esc(h)}</th>`).join("")+"</tr>";
            const bodyHtml=filteredPeople.map((person,idx)=>{
              const rk=roleByPersonId[person.id];
              const roleLabel=rk==="leader"?"Лидер ДЦ":rk==="assistant"?"Помощник ДЦ":(person.church_title||"—");
              const dcCol=attendanceByPerson[person.id]??"white";
              const sunArr=Array.isArray((person as unknown as {sunday_attendance?:Array<{attended?:boolean}>}).sunday_attendance)?((person as unknown as {sunday_attendance:Array<{attended?:boolean}>}).sunday_attendance).map((x)=>Boolean(x.attended)):[];
              const sunCol=computeAttendanceColor(sunArr);
              const dcPts=(attendanceTimelineByPerson[person.id]??[]).slice(0,4).map((pt)=>pt.attended?"✓":"✕").join(" ");
              const sunPts=sunArr.slice(0,4).map((ok)=>ok?"✓":"✕").join(" ");
              const stage=stageByPerson[person.id]??"Примирение";
              const ministry=person.ministry||readPersonExtraMeta(person.id).ministry||"—";
              const activeLbl=person.is_active===false?"Архив":"Активен";
              const rowBg=idx%2===0?"#ffffff":"#f9fafb";
              const cells=[
                `<td style="background:${rowBg};border:1px solid #e5e7eb;padding:5px 8px;">${idx+1}</td>`,
                `<td style="background:${rowBg};border:1px solid #e5e7eb;padding:5px 8px;font-weight:600;color:#111827;">${esc(person.full_name)}</td>`,
                `<td style="background:${rk==="leader"?"#fee2e2":rk==="assistant"?"#fef3c7":rowBg};color:${rk==="leader"?"#991b1b":rk==="assistant"?"#92400e":"#374151"};border:1px solid #e5e7eb;padding:5px 8px;">${esc(roleLabel)}</td>`,
                `<td style="background:${rowBg};border:1px solid #e5e7eb;padding:5px 8px;text-align:center;font-weight:600;">${esc(person.gender)}</td>`,
                `<td style="background:${attBg(dcCol)};color:${attFg(dcCol)};border:1px solid #e5e7eb;padding:5px 8px;font-weight:600;">${esc(dcCol)} ${esc(dcPts)}</td>`,
                `<td style="background:${attBg(sunCol)};color:${attFg(sunCol)};border:1px solid #e5e7eb;padding:5px 8px;font-weight:600;">${esc(sunCol)} ${esc(sunPts)}</td>`,
                `<td style="background:${rowBg};border:1px solid #e5e7eb;padding:5px 8px;">${esc(formatBirthDateRu(person.date_of_birth))}</td>`,
                `<td style="background:${rowBg};border:1px solid #e5e7eb;padding:5px 8px;">${esc(formatExactAgeYearMonth(person.date_of_birth))}</td>`,
                `<td style="background:#eff6ff;color:#1e40af;border:1px solid #e5e7eb;padding:5px 8px;">${esc(person.dc_status)}</td>`,
                `<td style="background:#fef2f2;color:#991b1b;border:1px solid #e5e7eb;padding:5px 8px;font-weight:600;">${esc(stage)}</td>`,
                `<td style="background:${rowBg};border:1px solid #e5e7eb;padding:5px 8px;">${esc(ministry)}</td>`,
                `<td style="background:${person.is_active===false?"#f3f4f6":"#dcfce7"};color:${person.is_active===false?"#4b5563":"#166534"};border:1px solid #e5e7eb;padding:5px 8px;font-weight:600;">${esc(activeLbl)}</td>`,
              ];
              return "<tr>"+cells.join("")+"</tr>";
            }).join("");
            const html=`<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:x="urn:schemas-microsoft-com:office:excel"><head><meta charset="utf-8"/></head><body><table><thead>${headHtml}</thead><tbody>${bodyHtml}</tbody></table></body></html>`;
            const blob=new Blob(["\uFEFF"+html],{type:"application/vnd.ms-excel;charset=utf-8;"});
            const url=URL.createObjectURL(blob);
            const link=document.createElement("a");
            link.href=url;
            link.download=`sostav-dc-${new Date().toISOString().slice(0,10)}.xls`;
            document.body.appendChild(link);
            link.click();
            document.body.removeChild(link);
            URL.revokeObjectURL(url);
          }}
          className="rounded-lg bg-emerald-600 px-3 py-1 text-xs font-semibold text-white hover:bg-emerald-700 shadow-xs cursor-pointer"
        >
          Экспорт Excel
        </button>
        <label className="inline-flex items-center gap-2 text-xs text-neutral-600 cursor-pointer">
          <input
            type="checkbox"
            checked={showArchived}
            onChange={(e) => setShowArchived(e.target.checked)}
            className="rounded border-neutral-300"
          />
          Показывать архив
        </label>
      </div>
    </div>

    <form
      onSubmit={async (e) => {
        e.preventDefault();
        if (!fullName.trim() || !homeChurchId) return;
        setSubmitting(true);
        setMessage(null);
        const { data, error } = await supabase
          .from("people")
          .insert({
            home_church_id: homeChurchId,
            full_name: fullName.trim(),
            gender,
            date_of_birth: dateOfBirth || null,
            dc_status: dcStatus,
            is_active: true,
          })
          .select("*")
          .single();
        setSubmitting(false);
        if (error) {
          setMessage({ type: "error", text: `Ошибка добавления: ${error.message}` });
          return;
        }
        if (data) {
          setPeople((prev) => [...prev, data as PersonRow]);
        }
        setFullName("");
        setDateOfBirth("");
        setMessage({ type: "success", text: "Участник добавлен в состав ДЦ." });
        onPeopleChanged?.();
      }}
      className="grid grid-cols-1 gap-2 border-t border-neutral-100 pt-3 sm:grid-cols-2 lg:grid-cols-5"
    >
      <input
        type="text"
        value={fullName}
        onChange={(e) => setFullName(e.target.value)}
        placeholder="ФИО нового участника"
        required
        className="rounded-lg border border-neutral-200 px-3 py-1.5 text-xs text-neutral-900"
      />
      <select
        value={gender}
        onChange={(e) => setGender(e.target.value as GenderCode)}
        className="rounded-lg border border-neutral-200 bg-white px-2.5 py-1.5 text-xs text-neutral-800"
      >
        <option value="М">М</option>
        <option value="Ж">Ж</option>
        <option value="Р">Р</option>
      </select>
      <input
        type="date"
        value={dateOfBirth}
        onChange={(e) => setDateOfBirth(e.target.value)}
        className="rounded-lg border border-neutral-200 px-2.5 py-1.5 text-xs text-neutral-800"
      />
      <select
        value={dcStatus}
        onChange={(e) => setDcStatus(e.target.value as DcStatusLabel)}
        className="rounded-lg border border-neutral-200 bg-white px-2.5 py-1.5 text-xs text-neutral-800"
      >
        <option value="новый">новый</option>
        <option value="член ДЦ">член ДЦ</option>
        <option value="служитель">служитель</option>
      </select>
      <button
        type="submit"
        disabled={submitting}
        className="rounded-lg bg-red-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-red-700 disabled:opacity-50 cursor-pointer"
      >
        {submitting ? "Добавление..." : "+ Добавить участника"}
      </button>
    </form>
  </div>

  {loading ? (
    <div className="rounded-xl border border-neutral-200 bg-white p-6 text-xs text-neutral-500">
      Загрузка состава ДЦ...
    </div>
  ) : (
    <div className="overflow-x-auto rounded-xl border border-neutral-200 bg-white">
      <div className="flex flex-wrap items-center gap-2 border-b border-neutral-200 bg-neutral-50/70 px-3 py-2 text-xs">
        <input
          type="text"
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          placeholder="Поиск по ФИО в таблице..."
          className="min-w-[180px] flex-1 rounded-md border border-neutral-200 bg-white px-2.5 py-1 text-xs text-neutral-900 focus:border-neutral-400 focus:outline-none"
        />
        <select
          value={filterGender}
          onChange={(e) => setFilterGender(e.target.value as "all" | GenderCode)}
          className="rounded-md border border-neutral-200 bg-white px-2 py-1 text-xs text-neutral-800"
        >
          <option value="all">Пол: все</option>
          <option value="М">М</option>
          <option value="Ж">Ж</option>
          <option value="Р">Р</option>
        </select>
        <select
          value={filterStatus}
          onChange={(e) => setFilterStatus(e.target.value as "all" | DcStatusLabel)}
          className="rounded-md border border-neutral-200 bg-white px-2 py-1 text-xs text-neutral-800"
        >
          <option value="all">Статус: все</option>
          <option value="новый">новый</option>
          <option value="член ДЦ">член ДЦ</option>
          <option value="служитель">служитель</option>
        </select>
        <select
          value={filterAttendance}
          onChange={(e) => setFilterAttendance(e.target.value as "all" | AttendanceColor)}
          className="rounded-md border border-neutral-200 bg-white px-2 py-1 text-xs text-neutral-800"
        >
          <option value="all">Посещаемость: любая</option>
          <option value="green">Зелёная</option>
          <option value="yellow">Жёлтая</option>
          <option value="red">Красная</option>
          <option value="white">Нет данных</option>
        </select>
        <select
          value={filterStage}
          onChange={(e) => setFilterStage(e.target.value as "all" | GrowthStageLabel)}
          className="rounded-md border border-neutral-200 bg-white px-2 py-1 text-xs text-neutral-800"
        >
          <option value="all">Этап: любой</option>
          <option value="Примирение">Примирение</option>
          <option value="Исцеление">Исцеление</option>
          <option value="Ученичество">Ученичество</option>
          <option value="Служение и миссия">Служение и миссия</option>
        </select>
        {(searchQuery || filterGender !== "all" || filterStatus !== "all" || filterAttendance !== "all" || filterStage !== "all") && (
          <button
            type="button"
            onClick={() => {
              setSearchQuery("");
              setFilterGender("all");
              setFilterStatus("all");
              setFilterAttendance("all");
              setFilterStage("all");
            }}
            className="rounded-md border border-neutral-200 bg-white px-2 py-1 text-xs text-neutral-600 hover:bg-neutral-100 cursor-pointer"
          >
            Сбросить
          </button>
        )}
      </div>
      <table className="min-w-full divide-y divide-neutral-200 text-left text-xs">
        <thead className="bg-neutral-50 border-b border-neutral-200 text-neutral-700 font-semibold">
          <tr>
            <th className="px-3 py-2.5 whitespace-nowrap">№</th>
            <th className="px-3.5 py-2.5 whitespace-nowrap">ФИО</th>
            <th className="px-3 py-2.5 whitespace-nowrap">Пол</th>
            <th className="px-3.5 py-2.5 whitespace-nowrap">Посещаемость</th>
            <th className="px-3.5 py-2.5 whitespace-nowrap">Дата рождения</th>
            <th className="px-3.5 py-2.5 whitespace-nowrap">Возраст</th>
            <th className="px-3.5 py-2.5 whitespace-nowrap">Статус ДЦ</th>
            <th className="px-3.5 py-2.5 whitespace-nowrap">Этап духовного роста</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-neutral-100">
              {filteredPeople.map((person, index) => {
                const attColor = attendanceByPerson[person.id] ?? "white";
                const attMeta = ATTENDANCE_STYLES[attColor];
                const currentStage = stageByPerson[person.id] ?? "Примирение";

                return (
                  <tr
                    key={person.id}
                    className={`hover:bg-red-50/30 transition ${
                      !person.is_active ? "opacity-60" : ""
                    }`}
                  >
                    <td className="px-3 py-3 font-mono text-xs text-neutral-500 whitespace-nowrap">
                      {index + 1}
                    </td>

                    <td className="px-3.5 py-3 font-medium text-neutral-900 whitespace-nowrap">
                      <div className="inline-flex items-center gap-2.5 align-middle">
                        {person.avatar_url ? (
                          <img
                            src={person.avatar_url}
                            alt={person.full_name}
                            className="h-8 w-8 rounded-full object-cover border border-neutral-200 shrink-0"
                          />
                        ) : (
                          <span className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-neutral-200 bg-neutral-100 text-xs font-bold text-neutral-600 shrink-0">
                            {(person.full_name || "?").trim().charAt(0).toUpperCase()}
                          </span>
                        )}
                        <button
                          type="button"
                          onClick={() => openPersonCard(person)}
                          className="text-left font-semibold text-neutral-900 hover:text-red-600 underline decoration-red-200 underline-offset-4 cursor-pointer"
                        >
                          {person.full_name}
                        </button>
                      </div>
                      {(() => {
                    const isLeader = dcLeadershipSummary.leader?.id === person.id || roleByPersonId[person.id] === "leader";
                    const isSpouse = !isLeader && dcLeadershipSummary.spouse?.id === person.id;
                    const isAssistant = !isLeader && !isSpouse && (dcLeadershipSummary.assistant?.id === person.id || roleByPersonId[person.id] === "assistant");
                    const spouseLabel = person.gender === "Ж" ? "Супруга лидера ДЦ" : person.gender === "М" ? "Супруг лидера ДЦ" : "Супруг(а) лидера ДЦ";
                    const roleBadgeText = isLeader
                      ? "Лидер ДЦ"
                      : isSpouse
                      ? spouseLabel
                      : isAssistant
                      ? "Помощник ДЦ"
                      : null;
                    const roleBadgeClass = isLeader
                      ? "border-red-200 bg-red-50 text-red-700"
                      : isSpouse
                      ? "border-rose-200 bg-rose-50 text-rose-700"
                      : "border-amber-200 bg-amber-50 text-amber-900";
                    const sanText = person.church_title?.trim() || "";
                    const showSan = Boolean(sanText) && sanText.toLowerCase() !== (roleBadgeText ?? "").toLowerCase();
                    return (
                      <>
                        {roleBadgeText && (
                          <span className={`ml-2 inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-semibold ${roleBadgeClass}`}>
                            {roleBadgeText}
                          </span>
                        )}
                        {showSan && (
                          <span className="ml-1.5 inline-flex items-center rounded-full border border-indigo-200 bg-indigo-50 px-2 py-0.5 text-[11px] font-medium text-indigo-800">
                            {sanText}
                          </span>
                        )}
                      </>
                    );
                  })()}
                    </td>

                    <td className="px-3 py-3 whitespace-nowrap font-semibold text-neutral-900">
                      {person.gender}
                    </td>

                    <td className="px-3.5 py-3 whitespace-nowrap">
                      <div className="flex flex-col gap-1 text-xs">
                        <div className="inline-flex items-center gap-1.5">
                          <span className="font-bold text-neutral-500 w-5">ДЦ</span>
                          <span
                            className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 font-medium ${attMeta.badgeClass}`}
                          >
                            <span className={`w-2 h-2 rounded-full ${attMeta.dotClass}`} />
                            {(attendanceTimelineByPerson[person.id] ?? []).slice(0, 4).map((pt, i) => (
                              <span
                                key={i}
                                className={`w-1.5 h-1.5 rounded-full ${pt.attended ? "bg-emerald-600" : "bg-rose-500"}`}
                              />
                            ))}
                          </span>
                        </div>
                        <div className="inline-flex items-center gap-1.5">
                          <span className="font-bold text-neutral-500 w-5">ВС</span>
                          {(() => {
                            const sunPts: boolean[] = Array.isArray(
                              (person as unknown as { sunday_attendance?: Array<{ attended?: boolean }> }).sunday_attendance
                            )
                              ? ((person as unknown as { sunday_attendance: Array<{ attended?: boolean }> }).sunday_attendance).map((x) => Boolean(x.attended))
                              : [];
                            const sunColor = computeAttendanceColor(sunPts);
                            const sunMeta = ATTENDANCE_STYLES[sunColor];
                            return (
                              <span
                                className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 font-medium ${sunMeta.badgeClass}`}
                              >
                                <span className={`w-2 h-2 rounded-full ${sunMeta.dotClass}`} />
                                {sunPts.slice(0, 4).map((ok, i) => (
                                  <span
                                    key={i}
                                    className={`w-1.5 h-1.5 rounded-full ${ok ? "bg-emerald-600" : "bg-rose-500"}`}
                                  />
                                ))}
                              </span>
                            );
                          })()}
                        </div>
                      </div>
                    </td>

                    <td className="px-3.5 py-3 text-neutral-700 whitespace-nowrap">
                      {formatBirthDateRu(person.date_of_birth)}
                    </td>

                    <td className="px-3.5 py-3 text-neutral-700 whitespace-nowrap">
                      {(() => {
                        const formatted = formatExactAgeYearMonth(person.date_of_birth);
                        const commaIdx = formatted.indexOf(",");
                        if (commaIdx === -1) return formatted;
                        return (
                          <>
                            {formatted.slice(0, commaIdx + 1)}
                            <span className="ml-[1px]">{formatted.slice(commaIdx + 1).trimStart()}</span>
                          </>
                        );
                      })()}
                    </td>

                    <td className="px-3.5 py-3 whitespace-nowrap">
                      <span className="inline-flex items-center rounded-lg border border-neutral-200 bg-neutral-50 px-2.5 py-1 text-xs font-medium text-neutral-800">
                        {person.dc_status}
                      </span>
                    </td>

                    <td className="px-3.5 py-3 whitespace-nowrap">
                      <span className="inline-flex items-center rounded-lg border border-red-200 bg-red-50/40 px-2.5 py-1 text-xs font-medium text-neutral-900">
                        {currentStage}
                      </span>
                    </td>

                    <td className="px-3.5 py-3 whitespace-nowrap">
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            setTaskTarget(person);
                            setTaskTitle("");
                            setTaskDueDate("");
                          }}
                          className="rounded-lg border border-red-200 bg-red-50/60 px-2 py-1 text-[11px] font-semibold text-red-700 hover:bg-red-100 cursor-pointer"
                        >
                          + Задача
                        </button>

                        {otherChurches.length > 0 && (
                          <button
                            type="button"
                            onClick={() => {
                              setTransferTarget(person);
                              setTransferChurchId("");
                            }}
                            className="rounded-lg border border-neutral-200 bg-white px-2 py-1 text-[11px] font-medium text-neutral-700 hover:bg-neutral-100 cursor-pointer"
                          >
                            Перевод
                          </button>
                        )}

                        <button
                          type="button"
                          onClick={() => handleToggleArchive(person)}
                          className="rounded-lg border border-neutral-200 bg-white px-2 py-1 text-[11px] font-medium text-neutral-500 hover:text-neutral-900 cursor-pointer"
                        >
                          {person.is_active ? "В архив" : "Вернуть"}
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* Карточка члена ДЦ (модальное окно) */}
      {selectedPerson && (() => {
        const extraMeta = readPersonExtraMeta(selectedPerson.id);
        const activeAvatar =
          (editingPersonCard ? editAvatarUrl : selectedPerson.avatar_url) ||
          extraMeta.avatar_url ||
          "";
        const activeMinistry =
          (editingPersonCard ? editMinistry : selectedPerson.ministry) ||
          extraMeta.ministry ||
          "";
        const activeFamily: FamilyMemberLink[] = editingPersonCard
          ? editFamilyMembers
          : Array.isArray(selectedPerson.family_members) &&
            selectedPerson.family_members.length > 0
          ? selectedPerson.family_members
          : extraMeta.family_members ?? [];

        const initials = selectedPerson.full_name
          .trim()
          .split(/\s+/)
          .slice(0, 2)
          .map((part) => part[0]?.toUpperCase() ?? "")
          .join("");

        const churchName =
          allChurches.find((c) => c.id === selectedPerson.home_church_id)?.name ??
          "Не указана";
        const timeline = attendanceTimelineByPerson[selectedPerson.id] ?? [];
        const attendedCount = timeline.filter((pt) => pt.attended).length;
        const missedCount = timeline.filter((pt) => !pt.attended).length;

        const trimmedFamilyQuery = familyQueryInput.trim().toLowerCase();
        const familySuggestions =
          trimmedFamilyQuery.length > 0
            ? people
                .filter(
                  (pItem) =>
                    pItem.id !== selectedPerson.id &&
                    pItem.full_name.toLowerCase().includes(trimmedFamilyQuery)
                )
                .slice(0, 6)
            : [];

        function handleAvatarFileChange(e: React.ChangeEvent<HTMLInputElement>) {
          const file = e.target.files?.[0];
          e.target.value = "";
          if (!file) return;

          setAvatarLoadFailed(false);

          const applyRawOrBlob = (rawUrl?: string) => {
            if (rawUrl && rawUrl.length > 20) {
              setEditAvatarUrl(rawUrl);
              return;
            }
            try {
              setEditAvatarUrl(URL.createObjectURL(file));
            } catch {
              // ignore
            }
          };

          const renderToCanvasFromSource = async (
            source: CanvasImageSource,
            srcW: number,
            srcH: number,
            fallbackUrl?: string
          ) => {
            try {
              if (srcW > 0 && srcH > 0) {
                const maxSide = 640;
                let width = srcW;
                let height = srcH;
                if (width > maxSide || height > maxSide) {
                  if (width >= height) {
                    height = Math.round((height * maxSide) / width);
                    width = maxSide;
                  } else {
                    width = Math.round((width * maxSide) / height);
                    height = maxSide;
                  }
                }
                const canvas = document.createElement("canvas");
                canvas.width = width;
                canvas.height = height;
                const ctx = canvas.getContext("2d");
                if (ctx) {
                  ctx.drawImage(source, 0, 0, width, height);
                  const mime =
                    file.type === "image/png" || file.name.toLowerCase().endsWith(".png")
                      ? "image/png"
                      : "image/jpeg";
                  const out =
                    mime === "image/png"
                      ? canvas.toDataURL("image/png")
                      : canvas.toDataURL("image/jpeg", 0.85);
                  if (out && out.length > 32) {
                    setEditAvatarUrl(out);
                    return;
                  }
                }
              }
            } catch {
              // fallback
            }
            applyRawOrBlob(fallbackUrl);
          };

          const reader = new FileReader();
          reader.onerror = () => applyRawOrBlob();
          reader.onload = async () => {
            const rawDataUrl = typeof reader.result === "string" ? reader.result : "";

            if (typeof createImageBitmap === "function") {
              try {
                const bitmap = await createImageBitmap(file);
                await renderToCanvasFromSource(bitmap, bitmap.width, bitmap.height, rawDataUrl);
                if (typeof bitmap.close === "function") bitmap.close();
                return;
              } catch {
                // пробуем через HTMLImageElement
              }
            }

            if (rawDataUrl) {
              const img = new Image();
              img.onload = () => {
                void renderToCanvasFromSource(img, img.naturalWidth || img.width, img.naturalHeight || img.height, rawDataUrl);
              };
              img.onerror = () => {
                applyRawOrBlob(rawDataUrl);
              };
              img.src = rawDataUrl;
            } else {
              applyRawOrBlob();
            }
          };
          reader.readAsDataURL(file);
        }
        const familyPool: PersonRow[] = (() => {
          const pool: PersonRow[] = [
            ...people,
            ...filteredPeople,
            ...(dcLeadershipSummary.spouse ? [dcLeadershipSummary.spouse] : []),
          ];
          const seen = new Set<string>();
          return pool.filter((item) => {
            if (!item || !item.id || item.id === selectedPerson?.id) return false;
            if (seen.has(item.id)) return false;
            seen.add(item.id);
            return true;
          });
        })();

        function handleAddFamilyMember() {
          const cleanName = familyQueryInput.trim();
          if (!cleanName) return;
          const matchedPerson =
            familyPool.find((pItem) => pItem.id === selectedFamilyPersonId) ??
            familyPool.find(
              (pItem) =>
                pItem.id !== selectedPerson?.id &&
                pItem.full_name.toLowerCase() === cleanName.toLowerCase()
            );

          const entry: FamilyMemberLink = {
            relation: familyRelationInput,
            full_name: matchedPerson ? matchedPerson.full_name : cleanName,
            person_id: matchedPerson && isPersistedUuid(matchedPerson.id) ? matchedPerson.id : null,
          };

          setEditFamilyMembers((prev) => [...prev, entry]);
          setFamilyQueryInput("");
          setSelectedFamilyPersonId(null);
        }

        function handleRemoveFamilyMember(idx: number) {
          setEditFamilyMembers((prev) => prev.filter((_, i) => i !== idx));
        }

        async function togglePersonTaskStatus(task: PersonTaskRow) {
          const nextStatus = task.status === "done" ? "open" : "done";
          setPersonTasks((prev) =>
            prev.map((item) =>
              item.id === task.id ? { ...item, status: nextStatus } : item
            )
          );
          const { error } = await supabase
            .from("leader_followups")
            .update({ status: nextStatus })
            .eq("id", task.id);
          if (error) {
            setPersonTasks((prev) =>
              prev.map((item) =>
                item.id === task.id ? { ...item, status: task.status } : item
              )
            );
            setMessage({
              type: "error",
              text: `Ошибка обновления задачи: ${error.message}`,
            });
          }
        }

        return (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4">
            <div className="relative w-full max-w-none rounded-3xl border border-amber-500/20 bg-gradient-to-b from-[#2a1d11] via-[#151517] to-[#111113] text-neutral-100 shadow-2xl shadow-black/70 p-6 space-y-5 max-h-[90vh] overflow-y-auto">
              {/* Верхняя панель действий */}
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] uppercase tracking-widest font-semibold text-amber-300/80">
                  Карточка члена ДЦ
                </span>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      fillPersonEditForm(selectedPerson);
                      setEditingPersonCard((v) => !v);
                    }}
                    className="rounded-full border border-amber-400/30 bg-amber-500/15 px-3.5 py-1 text-xs font-semibold text-amber-200 hover:bg-amber-500/25 transition cursor-pointer"
                  >
                    {editingPersonCard ? "Скрыть форму" : "Изменить карточку"}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setEditingPersonCard(false);
                      setSelectedPerson(null);
                    }}
                    className="rounded-full border border-white/15 bg-white/5 px-3.5 py-1 text-xs font-semibold text-neutral-200 hover:bg-white/10 transition cursor-pointer"
                  >
                    Закрыть ✕
                  </button>
                </div>
              </div>

              {/* Шапка профиля с аватаром по центру */}
              <div className="flex flex-col items-center text-center pt-1 pb-2 border-b border-white/10 space-y-2.5">
                <div className="relative flex h-24 w-24 items-center justify-center rounded-full border-2 border-amber-400/60 bg-gradient-to-br from-amber-500/30 via-amber-700/25 to-neutral-900 text-2xl font-bold text-amber-200 shadow-lg shadow-amber-950/50 overflow-hidden">
                  {activeAvatar && !avatarLoadFailed ? (
                    <img
                      key={activeAvatar.slice(0, 64)}
                      src={activeAvatar}
                      alt={selectedPerson.full_name}
                      onLoad={() => setAvatarLoadFailed(false)}
                      onError={() => setAvatarLoadFailed(true)}
                      style={{ width: "100%", height: "100%", objectFit: "cover", display: "block" }}
                    />
                  ) : (
                    <span>{initials || "•"}</span>
                  )}
                  {editingPersonCard && (
                    <button
                      type="button"
                      title="Загрузить фото"
                      onClick={() => avatarFileInputRef.current?.click()}
                      className="absolute bottom-0 inset-x-0 bg-black/75 py-1 text-[10px] font-semibold text-amber-200 hover:bg-black/90 cursor-pointer"
                    >
                      Фото
                    </button>
                  )}
                </div>

                <div className="flex flex-wrap items-center justify-center gap-2">
                  <h3 className="text-xl font-bold tracking-tight text-white">
                    {selectedPerson.full_name}
                  </h3>
                  {selectedPerson.church_title && (
                    <span className="inline-flex items-center rounded-full border border-amber-400/35 bg-amber-500/15 px-2.5 py-0.5 text-xs font-semibold text-amber-200">
                      {selectedPerson.church_title}
                    </span>
                  )}
                </div>

                <div className="w-full rounded-2xl border border-white/10 bg-white/[0.04] px-4 py-2.5 text-xs text-neutral-300">
                  Пол: <strong className="text-white">{selectedPerson.gender}</strong> · Статус:{" "}
                  <strong className="text-white">{selectedPerson.dc_status}</strong> · Возраст:{" "}
                  <strong className="text-white">
                    {formatExactAgeYearMonth(selectedPerson.date_of_birth)}
                  </strong>{" "}
                  · Этап:{" "}
                  <strong className="text-amber-300">
                    {stageByPerson[selectedPerson.id] ?? "Примирение"}
                  </strong>{" "}
                  · Служение:{" "}
                  <strong className="text-amber-200">
                    {activeMinistry || "Не указано"}
                  </strong>
                </div>

                {/* Детальные данные профиля и даты */}
                <div className="w-full grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                  <div className="rounded-xl border border-white/10 bg-white/[0.03] px-3.5 py-2 flex items-center justify-between gap-2">
                    <span className="text-neutral-400">Дата рождения</span>
                    <span className="font-medium text-neutral-100">
                      {selectedPerson.date_of_birth
                        ? new Date(selectedPerson.date_of_birth).toLocaleDateString("ru-RU")
                        : "Не указана"}
                    </span>
                  </div>
                  <div className="rounded-xl border border-white/10 bg-white/[0.03] px-3.5 py-2 flex items-center justify-between gap-2">
                    <span className="text-neutral-400">Первый визит</span>
                    <span className="font-medium text-neutral-100">
                      {selectedPerson.first_visit_date
                        ? new Date(selectedPerson.first_visit_date).toLocaleDateString("ru-RU")
                        : "Не указан"}
                    </span>
                  </div>
                </div>

                {/* Семья */}
                <div className="w-full rounded-2xl border border-white/10 bg-white/[0.03] px-3.5 py-2.5 text-left text-xs space-y-1.5">
                  <div className="text-[11px] font-bold uppercase tracking-wider text-neutral-400">
                    Семья
                  </div>
                  {activeFamily.length === 0 ? (
                    <p className="text-neutral-400">Данные о семье не заполнены.</p>
                  ) : (
                    <div className="flex flex-wrap gap-1.5">
                      {activeFamily.map((fm, idx) => {
                        const linkedPerson = fm.person_id
                          ? people.find((pItem) => pItem.id === fm.person_id)
                          : undefined;
                        return (
                          <span
                            key={`${fm.relation}_${fm.full_name}_${idx}`}
                            onClick={
                              linkedPerson
                                ? () => {
                                    setEditingPersonCard(false);
                                    openPersonCard(linkedPerson);
                                  }
                                : undefined
                            }
                            className={`inline-flex items-center gap-1.5 rounded-xl border px-2.5 py-1 ${
                              linkedPerson
                                ? "border-amber-400/35 bg-amber-500/15 text-amber-100 hover:bg-amber-500/25 cursor-pointer"
                                : "border-white/10 bg-white/[0.04] text-neutral-200"
                            }`}
                          >
                            <span className="text-amber-300/90 font-medium">{fm.relation}:</span>
                            <span>{fm.full_name}</span>
                            {linkedPerson && (
                              <span className="rounded-md bg-amber-400/20 px-1.5 py-0.2 text-[10px] text-amber-200">
                                в ДЦ
                              </span>
                            )}
                          </span>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>

              {editingPersonCard && (
                <div className="rounded-2xl border border-amber-400/25 bg-white/[0.05] p-4 space-y-4">
                  <p className="text-xs font-bold uppercase tracking-wider text-amber-300/90">
                    Редактирование карточки участника
                  </p>

                  {/* Фото / изображение профиля */}
                  <div className="rounded-xl border border-white/10 bg-[#121214]/80 p-3 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <label className="text-xs font-medium text-neutral-300">
                        Фото или изображение профиля (файл или ссылка)
                      </label>
                      {editAvatarUrl && (
                        <button
                          type="button"
                          onClick={() => setEditAvatarUrl("")}
                          className="text-[11px] text-rose-300 hover:text-rose-200 cursor-pointer"
                        >
                          Убрать фото
                        </button>
                      )}
                    </div>
                    
                    <div className="flex flex-col sm:flex-row gap-2">
                      <input
                        type="text"
                        value={editAvatarUrl}
                        onChange={(e) => setEditAvatarUrl(e.target.value)}
                        placeholder="https://... или выберите изображение"
                        className="flex-1 rounded-xl border border-white/15 bg-[#18181b] px-3 py-1.5 text-xs text-white placeholder:text-neutral-500 focus:outline-none focus:border-amber-400/60"
                      />
                      <button
                        type="button"
                        onClick={() => avatarFileInputRef.current?.click()}
                        className="inline-flex items-center justify-center rounded-xl border border-amber-400/30 bg-amber-500/15 px-3 py-1.5 text-xs font-medium text-amber-200 hover:bg-amber-500/25 whitespace-nowrap cursor-pointer"
                      >
                        Выбрать файл
                      </button>
                      <input
                        ref={avatarFileInputRef}
                        type="file"
                        accept="*/*"
                        onChange={handleAvatarFileChange}
                        className="hidden"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                    <div>
                      <label className="block text-xs font-medium text-neutral-300 mb-1">ФИО *</label>
                      <input
                        type="text"
                        value={editFullName}
                        onChange={(e) => setEditFullName(e.target.value)}
                        className="w-full rounded-xl border border-white/15 bg-[#121214] px-3 py-1.5 text-sm text-white focus:outline-none focus:border-amber-400/60"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-neutral-300 mb-1">Пол</label>
                      <select
                        value={editGender}
                        onChange={(e) => setEditGender(e.target.value as GenderCode)}
                        className="w-full rounded-xl border border-white/15 bg-[#121214] px-3 py-1.5 text-sm text-white focus:outline-none focus:border-amber-400/60"
                      >
                        <option value="М">М</option>
                        <option value="Ж">Ж</option>
                        <option value="Р">Р</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-neutral-300 mb-1">Дата рождения</label>
                      <input
                        type="date"
                        value={editDateOfBirth}
                        onChange={(e) => setEditDateOfBirth(e.target.value)}
                        className="w-full rounded-xl border border-white/15 bg-[#121214] px-3 py-1.5 text-sm text-white focus:outline-none focus:border-amber-400/60"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-neutral-300 mb-1">Статус в ДЦ</label>
                      <select
                        value={editDcStatus}
                        onChange={(e) => setEditDcStatus(e.target.value as DcStatusLabel)}
                        className="w-full rounded-xl border border-white/15 bg-[#121214] px-3 py-1.5 text-sm text-white focus:outline-none focus:border-amber-400/60"
                      >
                        <option value="член ДЦ">член ДЦ</option>
                        <option value="гость">гость</option>
                        <option value="новый">новый</option>
                        <option value="служитель">служитель</option>
                      </select>
                    </div>

                    <div>
                      <label className="block text-xs font-medium text-neutral-300 mb-1">Дата первого визита</label>
                      <input
                        type="date"
                        value={editFirstVisitDate}
                        onChange={(e) => setEditFirstVisitDate(e.target.value)}
                        className="w-full rounded-xl border border-white/15 bg-[#121214] px-3 py-1.5 text-sm text-white focus:outline-none focus:border-amber-400/60"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-neutral-300 mb-1">Служение</label>
                      <select
                        value={editMinistry}
                        onChange={(e) => setEditMinistry(e.target.value)}
                        className="w-full rounded-xl border border-white/15 bg-[#121214] px-3 py-1.5 text-sm text-white focus:outline-none focus:border-amber-400/60"
                      >
                        <option value="">Не указано</option>
                        {MINISTRY_OPTIONS.map((mOpt) => (
                          <option key={mOpt} value={mOpt}>
                            {mOpt}
                          </option>
                        ))}
                      </select>
                    </div>
                    {currentRole === "pastor" && (
                      <div>
                        <label className="block text-xs font-medium text-neutral-300 mb-1">Сан</label>
                        <select
                          aria-label="Церковный сан участника"
                          value={editChurchTitle}
                          onChange={(e) => setEditChurchTitle(e.target.value)}
                          className="w-full rounded-xl border border-amber-400/30 bg-[#121214] px-3 py-1.5 text-sm font-medium text-amber-200 focus:outline-none focus:border-amber-400"
                        >
                          <option value="">Без сана</option>
                          {CHURCH_TITLES.map((ct) => (
                            <option key={ct} value={ct}>
                              {ct}
                            </option>
                          ))}
                        </select>
                      </div>
                    )}
                  </div>

                  {/* Редактор раздела Семья */}
                  <div className="rounded-xl border border-white/10 bg-[#121214]/80 p-3 space-y-2.5">
                    <label className="block text-xs font-medium text-neutral-300">
                      Семья (выберите из ДЦ по первым буквам имени/фамилии или впишите вручную)
                    </label>
                    <div className="flex flex-col sm:flex-row gap-2">
                      <select
                        value={familyRelationInput}
                        onChange={(e) =>
                          setFamilyRelationInput(e.target.value as FamilyRelationType)
                        }
                        className="sm:w-36 rounded-xl border border-white/15 bg-[#18181b] px-2.5 py-1.5 text-xs text-white focus:outline-none focus:border-amber-400/60"
                      >
                        {FAMILY_RELATIONS.map((rel) => (
                          <option key={rel} value={rel}>
                            {rel}
                          </option>
                        ))}
                      </select>

                      <div className="relative flex-1">
                        <input
                          type="text"
                          value={familyQueryInput}
                          onChange={(e) => {
                            setFamilyQueryInput(e.target.value);
                            setSelectedFamilyPersonId(null);
                          }}
                          placeholder="Начните вводить имя или фамилию..."
                          className="w-full rounded-xl border border-white/15 bg-[#18181b] px-3 py-1.5 text-xs text-white placeholder:text-neutral-500 focus:outline-none focus:border-amber-400/60"
                        />
                        {familySuggestions.length > 0 && !selectedFamilyPersonId && (
                          <div className="mt-1 rounded-xl border border-amber-400/25 bg-[#1d1c1a] shadow-xl overflow-hidden">
                            {familySuggestions.map((cand) => (
                              <button
                                key={cand.id}
                                type="button"
                                onClick={() => {
                                  setFamilyQueryInput(cand.full_name);
                                  setSelectedFamilyPersonId(cand.id);
                                }}
                                className="w-full px-3 py-1.5 text-left text-xs text-neutral-100 hover:bg-amber-500/20 flex items-center justify-between gap-2 cursor-pointer"
                              >
                                <span>{cand.full_name}</span>
                                <span className="text-[11px] text-amber-300">{cand.dc_status}</span>
                              </button>
                            ))}
                          </div>
                        )}
                      </div>

                      <button
                        type="button"
                        onClick={handleAddFamilyMember}
                        className="rounded-xl border border-amber-400/30 bg-amber-500/15 px-3 py-1.5 text-xs font-semibold text-amber-200 hover:bg-amber-500/25 whitespace-nowrap cursor-pointer"
                      >
                        + Добавить
                      </button>
                    </div>

                    {editFamilyMembers.length > 0 && (
                      <div className="flex flex-wrap gap-1.5 pt-1">
                        {editFamilyMembers.map((fm, idx) => (
                          <span
                            key={`edit_fm_${idx}`}
                            className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/[0.05] px-2.5 py-1 text-xs text-neutral-100"
                          >
                            <span className="text-amber-300">{fm.relation}:</span>
                            <span>{fm.full_name}</span>
                            {fm.person_id && (
                              <span className="text-[10px] text-emerald-300">(из ДЦ)</span>
                            )}
                            <button
                              type="button"
                              onClick={() => handleRemoveFamilyMember(idx)}
                              className="text-neutral-400 hover:text-rose-300 ml-0.5 cursor-pointer"
                            >
                              ✕
                            </button>
                          </span>
                        ))}
                      </div>
                    )}
                  </div>

                  {cardSaveStatus && (
                    <div
                      className={`rounded-xl px-3 py-2 text-xs ${
                        cardSaveStatus.type === "success"
                          ? "border border-emerald-400/30 bg-emerald-500/15 text-emerald-200"
                          : "border border-rose-400/30 bg-rose-500/15 text-rose-200"
                      }`}
                    >
                      {cardSaveStatus.text}
                    </div>
                  )}
                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    <button
                      type="button"
                      disabled={savingPersonCard || !editFullName.trim()}
                      onClick={handleSavePersonCard}
                      className="rounded-xl bg-amber-500 px-4 py-1.5 text-xs font-semibold text-neutral-950 hover:bg-amber-400 disabled:opacity-50 cursor-pointer"
                    >
                      {savingPersonCard ? "Сохранение..." : "Сохранить изменения"}
                    </button>
                    <button
                      type="button"
                      onClick={() => setEditingPersonCard(false)}
                      className="rounded-xl border border-white/15 bg-white/5 px-3 py-1.5 text-xs font-medium text-neutral-200 hover:bg-white/10 cursor-pointer"
                    >
                      Отмена
                    </button>
                    <button
                      type="button"
                      disabled={deletingPerson}
                      onClick={() => handleDeletePerson(selectedPerson)}
                      className={`ml-auto rounded-xl px-3 py-1.5 text-xs font-semibold cursor-pointer ${
                        confirmDeletePersonId === selectedPerson.id
                          ? "bg-rose-600 text-white hover:bg-rose-500"
                          : "border border-rose-400/30 bg-rose-500/10 text-rose-300 hover:bg-rose-500/20"
                      }`}
                    >
                      {deletingPerson
                        ? "Удаление..."
                        : confirmDeletePersonId === selectedPerson.id
                        ? "Подтвердить удаление в корзину"
                        : "Удалить участника"}
                    </button>
                  </div>
                </div>
              )}

              {/* Компактная история посещений */}
              <div className="rounded-2xl border border-white/10 bg-white/[0.04] px-3.5 py-2.5 space-y-1.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h4 className="text-[11px] font-bold uppercase tracking-wider text-neutral-400">
                    История посещений (последние встречи)
                  </h4>
                  {timeline.length > 0 && (
                    <span className="text-[11px] text-neutral-400">
                      ✓ <strong className="text-emerald-300">{attendedCount}</strong> · ✕{" "}
                      <strong className="text-rose-300">{missedCount}</strong>
                    </span>
                  )}
                </div>
                {timeline.length === 0 ? (
                  <p className="text-xs text-neutral-400">
                    Пока нет отметок в еженедельных отчётах.
                  </p>
                ) : (
                  <div className="flex flex-wrap gap-1.5">
                    {timeline.slice(0, 12).map((pt, i) => (
                      <span
                        key={`${pt.date}_${i}`}
                        className={`inline-flex items-center gap-1 rounded-lg border px-2 py-0.5 text-[11px] font-medium ${
                          pt.attended
                            ? "bg-emerald-500/15 border-emerald-400/30 text-emerald-200"
                            : "bg-rose-500/15 border-rose-400/30 text-rose-200"
                        }`}
                      >
                        <span>{formatShortDateRu(pt.date)}</span>
                        <span>{pt.attended ? "✓" : "✕"}</span>
                      </span>
                    ))}
                  </div>
                )}
              </div>

              {/* Заметки и молитвенные нужды */}
              <div className="rounded-2xl border border-white/10 bg-white/[0.04] p-4 space-y-3">
                <h4 className="text-xs font-bold uppercase tracking-wider text-neutral-400">
                  Пасторские / лидерские заметки и молитвенные нужды ({personNotes.length})
                </h4>

                <form onSubmit={handleAddPersonNote} className="flex gap-2">
                  <input
                    type="text"
                    required
                    value={newNoteText}
                    onChange={(e) => setNewNoteText(e.target.value)}
                    placeholder="Например: Молимся за новую работу, пригласить на выезд..."
                    className="w-full rounded-xl border border-white/15 bg-[#121214] px-3 py-2 text-xs text-white placeholder:text-neutral-500 focus:outline-none focus:border-amber-400/60"
                  />
                  <button
                    type="submit"
                    disabled={noteSaving}
                    className="rounded-xl bg-amber-500 text-neutral-950 px-4 py-2 text-xs font-semibold hover:bg-amber-400 whitespace-nowrap cursor-pointer"
                  >
                    {noteSaving ? "..." : "+ Заметка"}
                  </button>
                </form>

                {personNotes.length === 0 ? (
                  <p className="text-xs text-neutral-400">
                    Заметок пока нет. Добавьте первую запись выше.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {personNotes.map((n) => (
                      <div
                        key={n.id}
                        className="flex items-start justify-between gap-2 rounded-xl border border-white/10 bg-white/[0.03] p-3 text-xs"
                      >
                        <div>
                          <p className="text-neutral-100">{n.note_text}</p>
                          <p className="text-[11px] text-neutral-400 mt-1">
                            {new Date(n.created_at).toLocaleDateString("ru-RU")}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleDeletePersonNote(n.id)}
                          className="text-[11px] text-neutral-400 hover:text-rose-300 cursor-pointer"
                        >
                          Удалить
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Задачи заботы по члену ДЦ (в самом низу) */}
              <div className="rounded-2xl border border-white/10 bg-white/[0.04] p-4 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <h4 className="text-xs font-bold uppercase tracking-wider text-neutral-400">
                    Задачи заботы по члену ДЦ ({personTasks.length})
                  </h4>
                  {personTasks.length > 0 && (
                    <span className="text-[11px] text-neutral-400">
                      Нажмите статус для переключения
                    </span>
                  )}
                </div>
                {cardLoading ? (
                  <p className="text-xs text-neutral-400">Загрузка...</p>
                ) : personTasks.length === 0 ? (
                  <p className="text-xs text-neutral-400">
                    Активных задач по этому человеку нет.
                  </p>
                ) : (
                  <ul className="divide-y divide-white/10 rounded-xl border border-white/10 bg-white/[0.03] overflow-hidden">
                    {personTasks.map((t) => (
                      <li
                        key={t.id}
                        className="flex items-center justify-between gap-2 px-3.5 py-2 text-xs"
                      >
                        <div className="min-w-0">
                          <span className="text-neutral-100">{t.title}</span>
                          {t.due_date && (
                            <span className="ml-2 text-[11px] text-neutral-400">
                              до {new Date(t.due_date).toLocaleDateString("ru-RU")}
                            </span>
                          )}
                        </div>
                        <button
                          type="button"
                          onClick={() => togglePersonTaskStatus(t)}
                          title="Переключить статус задачи"
                          className={`shrink-0 rounded-full px-2.5 py-0.5 text-[11px] font-semibold transition cursor-pointer ${
                            t.status === "done"
                              ? "bg-emerald-500/20 text-emerald-200 border border-emerald-400/30 hover:bg-emerald-500/30"
                              : "bg-amber-500/20 text-amber-200 border border-amber-400/30 hover:bg-amber-500/30"
                          }`}
                        >
                          {t.status === "done" ? "Выполнено" : "В работе"}
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          </div>
        );
      })()}

      <div className="pt-1 flex flex-col items-end">
        <button
          type="button"
          onClick={() => setShowPeopleTrash((v) => !v)}
          title="Корзина удалённых участников"
          className="inline-flex items-center gap-1.5 rounded-lg border border-neutral-200 bg-white px-2.5 py-1.5 text-xs font-medium text-neutral-600 hover:bg-neutral-50 hover:text-neutral-900 cursor-pointer"
        >
          <svg
            xmlns="http://www.w3.org/2000/svg"
            viewBox="0 0 20 20"
            fill="currentColor"
            className="h-4 w-4 text-neutral-500"
          >
            <path
              fillRule="evenodd"
              d="M8.75 1A2.75 2.75 0 006 3.75v.443c-.795.077-1.584.176-2.365.298a.75.75 0 10.23 1.482l.149-.022.841 10.518A2.75 2.75 0 007.596 19h4.807a2.75 2.75 0 002.742-2.53l.841-10.52.149.023a.75.75 0 00.23-1.482A41.03 41.03 0 0014 4.193V3.75A2.75 2.75 0 0011.25 1h-2.5zM10 4c.84 0 1.673.025 2.5.075V3.75c0-.69-.56-1.25-1.25-1.25h-2.5c-.69 0-1.25.56-1.25 1.25v.325C8.327 4.025 9.16 4 10 4zM8.58 7.72a.75.75 0 00-1.5.06l.3 7.5a.75.75 0 101.5-.06l-.3-7.5zm4.34.06a.75.75 0 10-1.5-.06l-.3 7.5a.75.75 0 101.5.06l.3-7.5z"
              clipRule="evenodd"
            />
          </svg>
          {deletedPeople.length > 0 && (
            <span className="rounded-full bg-neutral-100 px-1.5 py-0.5 text-[11px] font-semibold text-neutral-700">
              {deletedPeople.length}
            </span>
          )}
        </button>

        {showPeopleTrash && (
          <div className="mt-2 w-full max-w-none rounded-xl border border-neutral-200 bg-white p-3 shadow-lg space-y-2 text-xs">
            <div className="flex items-center justify-between border-b border-neutral-100 pb-1.5 gap-2">
              <span className="font-semibold text-neutral-800">
                Корзина ({deletedPeople.length})
              </span>
              <div className="flex items-center gap-1.5">
                {deletedPeople.length > 0 && !confirmClearTrash && (
                  <button
                    type="button"
                    onClick={() => setConfirmClearTrash(true)}
                    disabled={clearingTrash}
                    className="rounded-md border border-red-200 bg-red-50 px-2 py-0.5 text-[11px] font-semibold text-red-700 hover:bg-red-100 cursor-pointer disabled:opacity-50"
                  >
                    Очистить корзину
                  </button>
                )}
                {confirmClearTrash && (
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={handleClearTrash}
                      disabled={clearingTrash}
                      className="rounded-md bg-red-600 px-2 py-0.5 text-[11px] font-semibold text-white hover:bg-red-700 cursor-pointer disabled:opacity-50"
                    >
                      {clearingTrash ? "Удаление..." : "Подтвердить"}
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmClearTrash(false)}
                      className="rounded-md border border-neutral-200 px-1.5 py-0.5 text-[11px] text-neutral-600 hover:bg-neutral-50 cursor-pointer"
                    >
                      Отмена
                    </button>
                  </div>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setConfirmClearTrash(false);
                    setShowPeopleTrash(false);
                  }}
                  className="text-neutral-400 hover:text-neutral-600 cursor-pointer"
                >
                  ✕
                </button>
              </div>
            </div>

            {deletedPeople.length === 0 ? (
              <p className="text-neutral-400 py-1">Корзина пуста</p>
            ) : (
              <ul className="max-h-56 overflow-y-auto divide-y divide-neutral-100">
                {deletedPeople.map((dp) => (
                  <li key={dp.id} className="py-1.5 flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <p className="truncate font-medium text-neutral-900">{dp.full_name}</p>
                      <p className="text-[11px] text-neutral-400">{dp.dc_status}</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleRestorePerson(dp)}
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
    </section>
  );
}