"use client";

import { FormEvent, useEffect, useState } from "react";
import { createClient, type AppRole } from "@/lib/supabase/client";

type ProfileOption = {
  id: string;
  full_name: string;
  role: AppRole;
};

type TribeRow = {
  id: string;
  name: string;
  district_name: string | null;
  tribe_leader_id: string | null;
  deleted_at?: string | null;
};

type HomeChurchFullRow = {
  id: string;
  name: string;
  tribe_id: string;
  leader_id: string | null;
  assistant_id: string | null;
  meeting_address: string | null;
  is_active: boolean;
  deleted_at?: string | null;
};

const ROLE_LABELS: Record<AppRole, string> = {
  pastor: "Админ",
  tribe_leader: "Лидер колена",
  dc_leader: "Лидер ДЦ",
  dc_assistant: "Помощник ДЦ",
};



const ROLE_RANK: Record<AppRole, number> = {
  pastor: 4,
  tribe_leader: 3,
  dc_leader: 2,
  dc_assistant: 1,
};
export default function ChurchStructureSection({
  currentUserId,
  currentRole,
  onStructureChanged,
}: {
  currentUserId: string;
  currentRole: AppRole;
  onStructureChanged?: () => void;
}) {
  const [supabase] = useState(() => createClient());
  const isPastor = currentRole === "pastor";

  const [profiles, setProfiles] = useState<ProfileOption[]>([]);
  
  const callerRank = ROLE_RANK[currentRole] ?? 1;
  const selectableProfiles = profiles.filter((p) => (ROLE_RANK[p.role] ?? 1) <= callerRank);
const [tribes, setTribes] = useState<TribeRow[]>([]);
  const [deletedTribes, setDeletedTribes] = useState<TribeRow[]>([]);
  const [deletedChurches, setDeletedChurches] = useState<HomeChurchFullRow[]>([]);
  const [showStructureTrash, setShowStructureTrash] = useState(false);
  const [churches, setChurches] = useState<HomeChurchFullRow[]>([]);
  const [loading, setLoading] = useState(true);

  // Форма создания нового колена (только для пастора)
  const [tribeName, setTribeName] = useState("");
  const [districtName, setDistrictName] = useState("");
  const [tribeLeaderId, setTribeLeaderId] = useState("");
  const [submittingTribe, setSubmittingTribe] = useState(false);

  // Форма создания новой домашней церкви
  const [dcName, setDcName] = useState("");
  const [dcTribeId, setDcTribeId] = useState("");
  const [dcLeaderId, setDcLeaderId] = useState("");
  const [dcAssistantId, setDcAssistantId] = useState("");
  const [dcAddress, setDcAddress] = useState("");
  const [submittingDc, setSubmittingDc] = useState(false);

  const [message, setMessage] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  // Редактирование колена (название и расположение)
  const [editingTribeId, setEditingTribeId] = useState<string | null>(null);
  const [editTribeName, setEditTribeName] = useState("");
  const [editDistrictName, setEditDistrictName] = useState("");
  const [savingTribeEdit, setSavingTribeEdit] = useState(false);

  function startEditTribe(tribe: TribeRow) {
    setEditingTribeId(tribe.id);
    setEditTribeName(tribe.name);
    setEditDistrictName(tribe.district_name ?? "");
  }

  async function handleSaveTribeEdit(tribeId: string) {
    if (!isPastor || !editTribeName.trim()) return;
    setSavingTribeEdit(true);
    setMessage(null);

    const { error } = await supabase
      .from("tribes")
      .update({
        name: editTribeName.trim(),
        district_name: editDistrictName.trim() || null,
      })
      .eq("id", tribeId);

    if (error) {
      setMessage({
        type: "error",
        text: `Ошибка обновления колена: ${error.message}`,
      });
      setSavingTribeEdit(false);
      return;
    }

    setEditingTribeId(null);
    setMessage({
      type: "success",
      text: "Название и расположение колена обновлены.",
    });
    await loadAll();
    onStructureChanged?.();
    setSavingTribeEdit(false);
  }

  // Редактирование домашней церкви (название и адрес встречи)
  const [editingDcId, setEditingDcId] = useState<string | null>(null);
  const [editDcName, setEditDcName] = useState("");
  const [editDcAddress, setEditDcAddress] = useState("");
  const [savingDcEdit, setSavingDcEdit] = useState(false);

  function startEditDc(hc: HomeChurchFullRow) {
    setEditingDcId(hc.id);
    setEditDcName(hc.name);
    setEditDcAddress(hc.meeting_address ?? "");
  }

  async function handleSaveDcEdit(hcId: string) {
    if (!editDcName.trim()) return;
    setSavingDcEdit(true);
    setMessage(null);

    const { error } = await supabase
      .from("home_churches")
      .update({
        name: editDcName.trim(),
        meeting_address: editDcAddress.trim() || null,
      })
      .eq("id", hcId);

    if (error) {
      setMessage({
        type: "error",
        text: `Ошибка обновления ДЦ: ${error.message}`,
      });
      setSavingDcEdit(false);
      return;
    }

    setEditingDcId(null);
    setMessage({
      type: "success",
      text: "Название и адрес домашней церкви обновлены.",
    });
    await loadAll();
    onStructureChanged?.();
    setSavingDcEdit(false);
  }

  async function handleDeleteTribe(tribe: TribeRow, churchesCount: number) {
    if (!isPastor) return;
    if (churchesCount > 0) {
      setMessage({
        type: "error",
        text: `Нельзя переместить в корзину колено «${tribe.name}», пока в нём есть активные домашние церкви (${churchesCount}). Сначала переместите или удалите ДЦ.`,
      });
      return;
    }
    if (!window.confirm(`Переместить колено «${tribe.name}» в корзину? Вы сможете восстановить его.`)) return;

    setMessage(null);
    const { data: updatedRows, error } = await supabase
      .from("tribes")
      .update({ deleted_at: new Date().toISOString() })
      .eq("id", tribe.id)
      .select("id");

    if (error) {
      setMessage({
        type: "error",
        text: `Ошибка перемещения колена в корзину: ${error.message}`,
      });
      return;
    }

    if (!updatedRows || updatedRows.length === 0) {
      setMessage({
        type: "error",
        text: "База данных не разрешила обновить колено (RLS). Проверьте политику UPDATE для таблицы tribes.",
      });
      return;
    }

    setEditingTribeId(null);
    setMessage({
      type: "success",
      text: `Колено «${tribe.name}» перемещено в корзину.`,
    });
    await loadAll();
    onStructureChanged?.();
  }

  async function handleRestoreTribe(tribe: TribeRow) {
    if (!isPastor) return;
    setMessage(null);
    const { error } = await supabase
      .from("tribes")
      .update({ deleted_at: null })
      .eq("id", tribe.id);

    if (error) {
      setMessage({
        type: "error",
        text: `Ошибка восстановления колена: ${error.message}`,
      });
      return;
    }

    setMessage({
      type: "success",
      text: `Колено «${tribe.name}» восстановлено.`,
    });
    await loadAll();
    onStructureChanged?.();
  }

  async function handleDeleteDc(hc: HomeChurchFullRow) {
    if (!window.confirm(`Переместить домашнюю церковь «${hc.name}» в корзину? Все данные сохранятся и их можно восстановить.`)) {
      return;
    }

    setMessage(null);
    const { data: updatedRows, error } = await supabase
      .from("home_churches")
      .update({ deleted_at: new Date().toISOString() })
      .eq("id", hc.id)
      .select("id");

    if (error) {
      setMessage({
        type: "error",
        text: `Ошибка перемещения ДЦ в корзину: ${error.message}`,
      });
      return;
    }

    if (!updatedRows || updatedRows.length === 0) {
      setMessage({
        type: "error",
        text: "База данных не разрешила обновить ДЦ (RLS).",
      });
      return;
    }

    setEditingDcId(null);
    setMessage({
      type: "success",
      text: `Домашняя церковь «${hc.name}» перемещена в корзину.`,
    });
    await loadAll();
    onStructureChanged?.();
  }

  async function handleRestoreDc(hc: HomeChurchFullRow) {
    setMessage(null);
    const { error } = await supabase
      .from("home_churches")
      .update({ deleted_at: null })
      .eq("id", hc.id);

    if (error) {
      setMessage({
        type: "error",
        text: `Ошибка восстановления ДЦ: ${error.message}`,
      });
      return;
    }

    setMessage({
      type: "success",
      text: `Домашняя церковь «${hc.name}» восстановлена.`,
    });
    await loadAll();
    onStructureChanged?.();
  }

  // Колено, в котором текущий пользователь является лидером
  const ownTribe = !isPastor
    ? tribes.find((t) => t.tribe_leader_id === currentUserId) ?? tribes[0]
    : undefined;

  async function loadAll() {
    setLoading(true);
    const [{ data: profData }, { data: tribeData }, { data: churchData }] =
      await Promise.all([
        supabase
          .from("profiles")
          .select("id, full_name, role")
          .order("full_name", { ascending: true }),
        supabase
          .from("tribes")
          .select("id, name, district_name, tribe_leader_id, deleted_at")
          .order("name", { ascending: true }),
        supabase
          .from("home_churches")
          .select(
            "id, name, tribe_id, leader_id, assistant_id, meeting_address, is_active, deleted_at"
          )
          .order("name", { ascending: true }),
      ]);

    const allTribes = (tribeData ?? []) as TribeRow[];
    const allChurches = (churchData ?? []) as HomeChurchFullRow[];
    const loadedTribes = allTribes.filter((tr) => !tr.deleted_at);
    const activeChurches = allChurches.filter((ch) => !ch.deleted_at);
    setProfiles((profData ?? []) as ProfileOption[]);
    setTribes(loadedTribes);
    setChurches(activeChurches);
    setDeletedTribes(allTribes.filter((tr) => Boolean(tr.deleted_at)));
    setDeletedChurches(allChurches.filter((ch) => Boolean(ch.deleted_at)));

    if (!isPastor) {
      const leaderTribe =
        loadedTribes.find((t) => t.tribe_leader_id === currentUserId) ??
        loadedTribes[0];
      if (leaderTribe) {
        setDcTribeId(leaderTribe.id);
      }
    } else if (loadedTribes.length > 0) {
      setDcTribeId((prev) =>
        loadedTribes.some((t) => t.id === prev) ? prev : loadedTribes[0].id
      );
    }

    setLoading(false);
  }

  useEffect(() => {
    loadAll();
  }, [currentUserId, isPastor]);

  async function syncUserRole(userId: string | null, targetRole: AppRole) {
    if (!userId) return;
    const person = profiles.find((p) => p.id === userId);
    if (!person || person.role === "pastor" || person.role === targetRole) {
      return;
    }
    if (!isPastor && person.role === "tribe_leader") {
      return;
    }
    await supabase
      .from("profiles")
      .update({ role: targetRole })
      .eq("id", userId);
  }

  async function handleCreateTribe(e: FormEvent) {
    e.preventDefault();
    if (!isPastor || !tribeName.trim()) return;

    setSubmittingTribe(true);
    setMessage(null);

    const leaderVal = tribeLeaderId || null;
    const { error } = await supabase.from("tribes").insert({
      name: tribeName.trim(),
      district_name: districtName.trim() || null,
      tribe_leader_id: leaderVal,
    });

    if (error) {
      setMessage({
        type: "error",
        text: `Ошибка создания колена: ${error.message}`,
      });
      setSubmittingTribe(false);
      return;
    }

    await syncUserRole(leaderVal, "tribe_leader");

    setTribeName("");
    setDistrictName("");
    setTribeLeaderId("");
    setMessage({
      type: "success",
      text: "Колено создано и лидер колена назначен.",
    });

    await loadAll();
    onStructureChanged?.();
    setSubmittingTribe(false);
  }

  async function handleUpdateTribeLeader(tribeId: string, nextLeaderId: string) {
    if (!isPastor) return;
    setMessage(null);
    const val = nextLeaderId || null;
    const { error } = await supabase
      .from("tribes")
      .update({ tribe_leader_id: val })
      .eq("id", tribeId);

    if (error) {
      setMessage({
        type: "error",
        text: `Не удалось обновить лидера колена: ${error.message}`,
      });
      return;
    }

    await syncUserRole(val, "tribe_leader");
    await loadAll();
    onStructureChanged?.();
    setMessage({
      type: "success",
      text: "Лидер колена обновлён.",
    });
  }

  async function handleCreateHomeChurch(e: FormEvent) {
    e.preventDefault();
    const targetTribeId = isPastor ? dcTribeId : ownTribe?.id ?? "";
    if (!dcName.trim() || !targetTribeId) return;

    setSubmittingDc(true);
    setMessage(null);

    const leaderVal = dcLeaderId || null;
    const assistantVal = dcAssistantId || null;

    const { error } = await supabase.from("home_churches").insert({
      name: dcName.trim(),
      tribe_id: targetTribeId,
      leader_id: leaderVal,
      assistant_id: assistantVal,
      meeting_address: dcAddress.trim() || null,
      is_active: true,
    });

    if (error) {
      setMessage({
        type: "error",
        text: `Ошибка создания домашней церкви: ${error.message}`,
      });
      setSubmittingDc(false);
      return;
    }

    await syncUserRole(leaderVal, "dc_leader");
    await syncUserRole(assistantVal, "dc_assistant");

    setDcName("");
    setDcLeaderId("");
    setDcAssistantId("");
    setDcAddress("");
    setMessage({
      type: "success",
      text: isPastor
        ? "Домашняя церковь добавлена в колено."
        : `Домашняя церковь добавлена в ваше колено «${ownTribe?.name ?? ""}».`,
    });

    await loadAll();
    onStructureChanged?.();
    setSubmittingDc(false);
  }

  async function handleUpdateChurch(
    churchId: string,
    patch: Partial<{
      tribe_id: string;
      leader_id: string | null;
      assistant_id: string | null;
      is_active: boolean;
    }>
  ) {
    setMessage(null);
    const { error } = await supabase
      .from("home_churches")
      .update(patch)
      .eq("id", churchId);

    if (error) {
      setMessage({
        type: "error",
        text: `Ошибка обновления ДЦ: ${error.message}`,
      });
      return;
    }

    if (patch.leader_id) {
      await syncUserRole(patch.leader_id, "dc_leader");
    }
    if (patch.assistant_id) {
      await syncUserRole(patch.assistant_id, "dc_assistant");
    }

    await loadAll();
    onStructureChanged?.();
    setMessage({
      type: "success",
      text: "Данные домашней церкви обновлены.",
    });
  }

  const effectiveTribeForCreate = isPastor
    ? tribes.find((t) => t.id === dcTribeId)
    : ownTribe;

  return (
    <div className="space-y-6">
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

      {/* Блок 1: Создание Колена и выбор Лидера колена — только для Пастора */}
      {isPastor && (
        <section className="bg-white border border-slate-200 rounded-xl p-6 shadow-sm space-y-4">
          <div>
            <h2 className="text-lg font-semibold">
              1. Создать новое Колено и назначить Лидера колена
            </h2>
            <p className="text-sm text-slate-500">
              Доступно пастору: создание колена и назначение ответственного лидера колена.
            </p>
          </div>

          <form onSubmit={handleCreateTribe} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Название колена *
                </label>
                <input
                  type="text"
                  required
                  value={tribeName}
                  onChange={(e) => setTribeName(e.target.value)}
                  placeholder="Например: Колено Иуды"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-slate-900"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Район / сектор города
                </label>
                <input
                  type="text"
                  value={districtName}
                  onChange={(e) => setDistrictName(e.target.value)}
                  placeholder="Например: Левый берег"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-slate-900"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Лидер колена
                </label>
                <select
                  value={tribeLeaderId}
                  onChange={(e) => setTribeLeaderId(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-slate-900"
                >
                  <option value="">— Не назначен —</option>
                  {selectableProfiles.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.full_name} ({ROLE_LABELS[p.role]})
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <button
              type="submit"
              disabled={submittingTribe}
              className="rounded-lg bg-slate-900 text-white px-4 py-2 text-sm font-medium hover:bg-slate-800 disabled:opacity-50"
            >
              {submittingTribe ? "Создаём колено..." : "+ Создать колено"}
            </button>
          </form>
        </section>
      )}

      {/* Блок 2: Добавление Домашней Церкви */}
      <section className="bg-white border border-slate-200 rounded-xl p-6 shadow-sm space-y-4">
        <div>
          <h2 className="text-lg font-semibold">
            {isPastor
              ? "2. Добавить Домашнюю Церковь в Колено"
              : "Добавить Домашнюю Церковь в ваше Колено"}
          </h2>
          <p className="text-sm text-slate-500">
            {isPastor
              ? "Выберите колено, укажите название ДЦ, лидера ДЦ и помощника лидера ДЦ."
              : effectiveTribeForCreate
              ? `Новая ДЦ будет автоматически привязана к вашему колену «${effectiveTribeForCreate.name}».`
              : "Заполните данные домашней церкви и назначьте лидера и помощника."}
          </p>
        </div>

        {!effectiveTribeForCreate ? (
          <p className="text-sm text-amber-800 bg-amber-50 border border-amber-200 rounded-lg p-3">
            {isPastor
              ? "Сначала создайте хотя бы одно колено в форме выше."
              : "За вами пока не закреплено ни одного колена. Обратитесь к пастору для назначения."}
          </p>
        ) : (
          <form onSubmit={handleCreateHomeChurch} className="space-y-4">
            <div
              className={`grid grid-cols-1 ${
                isPastor ? "sm:grid-cols-2" : "sm:grid-cols-1"
              } gap-4`}
            >
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Название домашней церкви *
                </label>
                <input
                  type="text"
                  required
                  value={dcName}
                  onChange={(e) => setDcName(e.target.value)}
                  placeholder="Например: ДЦ Благодать (Есиль)"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-slate-900"
                />
              </div>

              {isPastor && (
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Входит в колено *
                  </label>
                  <select
                    required
                    value={dcTribeId}
                    onChange={(e) => setDcTribeId(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-slate-900"
                  >
                    {tribes.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.name} {t.district_name ? `(${t.district_name})` : ""}
                      </option>
                    ))}
                  </select>
                </div>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Лидер ДЦ
                </label>
                <select
                  value={dcLeaderId}
                  onChange={(e) => setDcLeaderId(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-slate-900"
                >
                  <option value="">— Не назначен —</option>
                  {selectableProfiles.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.full_name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Помощник лидера ДЦ
                </label>
                <select
                  value={dcAssistantId}
                  onChange={(e) => setDcAssistantId(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-slate-900"
                >
                  <option value="">— Не назначен —</option>
                  {selectableProfiles.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.full_name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Адрес встреч
                </label>
                <input
                  type="text"
                  value={dcAddress}
                  onChange={(e) => setDcAddress(e.target.value)}
                  placeholder="Улица, дом, кв."
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-slate-900"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={submittingDc}
              className="rounded-lg bg-slate-900 text-white px-4 py-2 text-sm font-medium hover:bg-slate-800 disabled:opacity-50"
            >
              {submittingDc ? "Создаём ДЦ..." : "+ Добавить домашнюю церковь"}
            </button>
          </form>
        )}
      </section>

      {/* Блок 3: Иерархия Колен и входящих ДЦ */}
      <section className="bg-white border border-slate-200 rounded-xl p-6 shadow-sm space-y-5">
        <div>
          <h2 className="text-lg font-semibold">
            {isPastor
              ? `Все колена и домашние церкви (${tribes.length} колен · ${churches.length} ДЦ)`
              : `Ваше колено и входящие ДЦ (${churches.length} ДЦ)`}
          </h2>
          <p className="text-sm text-slate-500">
            Назначайте и меняйте лидеров ДЦ и помощников для каждой домашней церкви.
          </p>
        </div>

        {loading ? (
          <p className="text-sm text-slate-500">Загрузка структуры...</p>
        ) : tribes.length === 0 ? (
          <p className="text-sm text-slate-500">Доступных колен нет.</p>
        ) : (
          <div className="space-y-5">
            {tribes.map((tribe) => {
              const tribeChurches = churches.filter(
                (c) => c.tribe_id === tribe.id
              );
              const assignedTribeLeader = profiles.find(
                (p) => p.id === tribe.tribe_leader_id
              );

              return (
                <div
                  key={tribe.id}
                  className="border border-slate-200 rounded-xl overflow-hidden"
                >
                  <div className="bg-slate-100/80 px-4 py-3 flex flex-wrap items-center justify-between gap-3 border-b border-slate-200">
                    <div className="flex-1 min-w-[220px]">
                      {editingTribeId === tribe.id ? (
                        <div className="flex flex-wrap items-center gap-2">
                          <input
                            type="text"
                            value={editTribeName}
                            onChange={(e) => setEditTribeName(e.target.value)}
                            placeholder="Название колена"
                            className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-900"
                          />
                          <input
                            type="text"
                            value={editDistrictName}
                            onChange={(e) => setEditDistrictName(e.target.value)}
                            placeholder="Расположение / район"
                            className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900"
                          />
                          <button
                            type="button"
                            disabled={savingTribeEdit || !editTribeName.trim()}
                            onClick={() => handleSaveTribeEdit(tribe.id)}
                            className="rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-50 cursor-pointer"
                          >
                            {savingTribeEdit ? "Сохранение..." : "Сохранить"}
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditingTribeId(null)}
                            className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                          >
                            Отмена
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteTribe(tribe, tribeChurches.length)}
                            className="rounded-lg border border-red-200 bg-white px-2.5 py-1.5 text-xs font-medium text-red-700 hover:bg-red-50 cursor-pointer"
                          >
                            Удалить
                          </button>
                        </div>
                      ) : (
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="font-bold text-slate-900">
                            {tribe.name}{" "}
                            {tribe.district_name && (
                              <span className="text-xs font-normal text-slate-500">
                                · {tribe.district_name}
                              </span>
                            )}
                          </p>
                          {isPastor && (
                            <>
                              <button
                                type="button"
                                onClick={() => startEditTribe(tribe)}
                                className="rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                              >
                                Изменить
                              </button>
                            </>
                          )}
                        </div>
                      )}
                      <p className="text-xs text-slate-500 mt-0.5">
                        Домашних церквей в колене: {tribeChurches.length}
                      </p>
                    </div>

                    <div className="flex items-center gap-2">
                      <span className="text-xs font-medium text-slate-600">
                        Лидер колена:
                      </span>
                      {isPastor ? (
                        <select
                          value={tribe.tribe_leader_id ?? ""}
                          onChange={(e) =>
                            handleUpdateTribeLeader(tribe.id, e.target.value)
                          }
                          className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900"
                        >
                          <option value="">— Не назначен —</option>
                          {selectableProfiles.map((p) => (
                            <option key={p.id} value={p.id}>
                              {p.full_name}
                            </option>
                          ))}
                        </select>
                      ) : (
                        <span className="text-xs font-semibold text-slate-900 bg-white border border-slate-300 rounded-lg px-2.5 py-1.5">
                          {assignedTribeLeader?.full_name ?? "Не назначен"}
                        </span>
                      )}
                    </div>
                  </div>

                  {tribeChurches.length === 0 ? (
                    <p className="p-4 text-xs text-slate-500">
                      В это колено пока не добавлено ни одной домашней церкви.
                    </p>
                  ) : (
                    <ul className="divide-y divide-slate-100">
                      {tribeChurches.map((hc) => (
                        <li
                          key={hc.id}
                          className={`p-4 space-y-3 ${
                            !hc.is_active ? "bg-slate-50/70 opacity-70" : ""
                          }`}
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex-1 min-w-[220px]">
                              {editingDcId === hc.id ? (
                                <div className="flex flex-wrap items-center gap-2">
                                  <input
                                    type="text"
                                    value={editDcName}
                                    onChange={(e) => setEditDcName(e.target.value)}
                                    placeholder="Название ДЦ"
                                    className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-900"
                                  />
                                  <input
                                    type="text"
                                    value={editDcAddress}
                                    onChange={(e) => setEditDcAddress(e.target.value)}
                                    placeholder="Адрес встречи"
                                    className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900"
                                  />
                                  <button
                                    type="button"
                                    disabled={savingDcEdit || !editDcName.trim()}
                                    onClick={() => handleSaveDcEdit(hc.id)}
                                    className="rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-50 cursor-pointer"
                                  >
                                    {savingDcEdit ? "Сохранение..." : "Сохранить"}
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setEditingDcId(null)}
                                    className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                                  >
                                    Отмена
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handleDeleteDc(hc)}
                                    className="rounded-lg border border-red-200 bg-white px-2.5 py-1.5 text-xs font-medium text-red-700 hover:bg-red-50 cursor-pointer"
                                  >
                                    Удалить
                                  </button>
                                </div>
                              ) : (
                                <>
                                  <div className="flex flex-wrap items-center gap-2">
                                    <p className="font-semibold text-slate-900">
                                      {hc.name}
                                    </p>
                                    <span
                                      className={`text-[11px] font-medium px-2 py-0.5 rounded-full ${
                                        hc.is_active
                                          ? "bg-emerald-50 text-emerald-700"
                                          : "bg-slate-200 text-slate-600"
                                      }`}
                                    >
                                      {hc.is_active ? "Активна" : "Приостановлена"}
                                    </span>
                                    {(isPastor || tribe.tribe_leader_id === currentUserId) && (
                                      <>
                                        <button
                                          type="button"
                                          onClick={() => startEditDc(hc)}
                                          className="rounded-lg border border-slate-300 bg-white px-2.5 py-0.5 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                                        >
                                          Изменить
                                        </button>
                                      </>
                                    )}
                                  </div>
                                  {hc.meeting_address && (
                                    <p className="text-xs text-slate-500 mt-0.5">
                                      Адрес: {hc.meeting_address}
                                    </p>
                                  )}
                                </>
                              )}
                            </div>

                            <button
                              type="button"
                              onClick={() =>
                                handleUpdateChurch(hc.id, {
                                  is_active: !hc.is_active,
                                })
                              }
                              className="rounded-lg border border-slate-300 px-2.5 py-1 text-xs text-slate-600 hover:bg-slate-100"
                            >
                              {hc.is_active ? "Приостановить" : "Активировать"}
                            </button>
                          </div>

                          <div
                            className={`grid grid-cols-1 ${
                              isPastor ? "sm:grid-cols-3" : "sm:grid-cols-2"
                            } gap-3 text-xs`}
                          >
                            {isPastor && (
                              <div>
                                <label className="block text-slate-500 mb-1">
                                  Колено
                                </label>
                                <select
                                  value={hc.tribe_id}
                                  onChange={(e) =>
                                    handleUpdateChurch(hc.id, {
                                      tribe_id: e.target.value,
                                    })
                                  }
                                  className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs focus:outline-none focus:ring-2 focus:ring-slate-900"
                                >
                                  {tribes.map((t) => (
                                    <option key={t.id} value={t.id}>
                                      {t.name}
                                    </option>
                                  ))}
                                </select>
                              </div>
                            )}

                            <div>
                              <label className="block text-slate-500 mb-1">
                                Лидер ДЦ
                              </label>
                              <select
                                value={hc.leader_id ?? ""}
                                onChange={(e) =>
                                  handleUpdateChurch(hc.id, {
                                    leader_id: e.target.value || null,
                                  })
                                }
                                className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs focus:outline-none focus:ring-2 focus:ring-slate-900"
                              >
                                <option value="">— Не назначен —</option>
                                {selectableProfiles.map((p) => (
                                  <option key={p.id} value={p.id}>
                                    {p.full_name}
                                  </option>
                                ))}
                              </select>
                            </div>

                            <div>
                              <label className="block text-slate-500 mb-1">
                                Помощник лидера ДЦ
                              </label>
                              <select
                                value={hc.assistant_id ?? ""}
                                onChange={(e) =>
                                  handleUpdateChurch(hc.id, {
                                    assistant_id: e.target.value || null,
                                  })
                                }
                                className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs focus:outline-none focus:ring-2 focus:ring-slate-900"
                              >
                                <option value="">— Не назначен —</option>
                                {selectableProfiles.map((p) => (
                                  <option key={p.id} value={p.id}>
                                    {p.full_name}
                                  </option>
                                ))}
                              </select>
                            </div>
                          </div>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>

      <div className="relative flex justify-end">
        <button
          type="button"
          onClick={() => setShowStructureTrash((v) => !v)}
          title="Корзина удалённых колен и ДЦ"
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
          {deletedTribes.length + deletedChurches.length > 0 && (
            <span className="rounded-full bg-slate-100 px-1.5 py-0.5 text-[11px] font-semibold text-slate-700">
              {deletedTribes.length + deletedChurches.length}
            </span>
          )}
        </button>

        {showStructureTrash && (
          <div className="mt-2 w-full max-w-none rounded-xl border border-slate-200 bg-white p-3 shadow-lg space-y-2.5 text-xs">
            <div className="flex items-center justify-between border-b border-slate-100 pb-1.5">
              <span className="font-semibold text-slate-800">
                Корзина ({deletedTribes.length + deletedChurches.length})
              </span>
              <button
                type="button"
                onClick={() => setShowStructureTrash(false)}
                className="text-slate-400 hover:text-slate-600 cursor-pointer"
              >
                ✕
              </button>
            </div>

            {deletedTribes.length === 0 && deletedChurches.length === 0 ? (
              <p className="text-slate-400 py-1">Корзина пуста</p>
            ) : (
              <ul className="max-h-56 overflow-y-auto divide-y divide-slate-100">
                {deletedTribes.map((tr) => (
                  <li key={tr.id} className="py-1.5 flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <p className="truncate font-medium text-slate-800">{tr.name}</p>
                      <p className="text-[11px] text-slate-400">Колено</p>
                    </div>
                    {isPastor && (
                      <button
                        type="button"
                        onClick={() => handleRestoreTribe(tr)}
                        className="shrink-0 rounded-md bg-emerald-600 px-2 py-1 text-[11px] font-semibold text-white hover:bg-emerald-700 cursor-pointer"
                      >
                        Восстановить
                      </button>
                    )}
                  </li>
                ))}
                {deletedChurches.map((hc) => {
                  const parentTribe = tribes.find((tr) => tr.id === hc.tribe_id);
                  const canRestore = isPastor || parentTribe?.tribe_leader_id === currentUserId;
                  return (
                    <li key={hc.id} className="py-1.5 flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <p className="truncate font-medium text-slate-800">{hc.name}</p>
                        <p className="truncate text-[11px] text-slate-400">
                          ДЦ{parentTribe ? ` · ${parentTribe.name}` : ""}
                        </p>
                      </div>
                      {canRestore && (
                        <button
                          type="button"
                          onClick={() => handleRestoreDc(hc)}
                          className="shrink-0 rounded-md bg-emerald-600 px-2 py-1 text-[11px] font-semibold text-white hover:bg-emerald-700 cursor-pointer"
                        >
                          Восстановить
                        </button>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        )}
      </div>
    </div>
  );
}