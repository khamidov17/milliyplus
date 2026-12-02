import { Suspense, lazy, useCallback, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router";
import {
  AlertCircle,
  AlertTriangle,
  ArrowUpDown,
  ChevronDown,
  FileText,
  FolderPlus,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  X,
} from "lucide-react";
import { useApp } from "../../context/useApp";
import { ApiError, api } from "../../lib/api";
import {
  SYNTHETIC_UNIT_ID,
  curriculumApi,
  curriculumErrorMessage,
} from "../../lib/curriculumAdmin";
import type { CurriculumResponse, CurriculumTopic, CurriculumUnit, SubjectId } from "../../types";
import { ConfirmDialog, TopicFormModal, UnitFormModal, type TopicDraft, type UnitDraft } from "./CurriculumForms";
import ReorderPanel from "./ReorderPanel";

const ExplanationEditor = lazy(() => import("./ExplanationEditor"));

/** How many topic rows a unit paints before "ko‘proq" — one unit legitimately holds 351. */
const FIRST_PAGE = 25;
const PAGE_STEP = 50;

type Dialog =
  | { kind: "unit"; draft: UnitDraft }
  | { kind: "topic"; draft: TopicDraft }
  | { kind: "delete-unit"; unit: CurriculumUnit }
  | { kind: "leave"; run: () => void }
  | null;

type ReorderTarget = { kind: "units" } | { kind: "topics"; unit: CurriculumUnit } | null;

const normalize = (value: string) => value.trim().toLowerCase();

export default function CurriculumAdminPage() {
  const { subjects } = useApp();
  const [params, setParams] = useSearchParams();

  const [tree, setTree] = useState<CurriculumResponse | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  const [query, setQuery] = useState("");
  const [openUnits, setOpenUnits] = useState<Record<string, boolean>>({});
  const [visibleByUnit, setVisibleByUnit] = useState<Record<string, number>>({});

  const [dialog, setDialog] = useState<Dialog>(null);
  const [reorder, setReorder] = useState<ReorderTarget>(null);
  const [isBusy, setIsBusy] = useState(false);
  const [dialogError, setDialogError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  /** Mirrors the explanation editor, so in-app navigation can be guarded too. */
  const [isEditorDirty, setIsEditorDirty] = useState(false);

  const subjectId = (subjects.find((s) => s.id === params.get("subject"))?.id ??
    subjects[0]?.id ??
    null) as SubjectId | null;
  const selectedTopicId = params.get("topic");

  const reload = useCallback(() => setReloadKey((v) => v + 1), []);

  useEffect(() => {
    if (!subjectId) {
      setTree(null);
      setIsLoading(false);
      return;
    }
    let cancelled = false;
    setIsLoading(true);
    setLoadError(null);
    api
      .get<CurriculumResponse>(`/api/curriculum?subjectId=${encodeURIComponent(subjectId)}`)
      .then((res) => {
        if (cancelled) return;
        setTree(res);
        setOpenUnits((current) =>
          Object.keys(current).length > 0
            ? current
            : Object.fromEntries(res.items.map((unit, index) => [unit.id, index === 0])),
        );
      })
      .catch((err) => {
        if (cancelled) return;
        setTree(null);
        setLoadError(
          err instanceof ApiError && err.status === 429
            ? "Juda ko‘p so‘rov yuborildi. Bir daqiqadan so‘ng qayta urinib ko‘ring."
            : "O‘quv dasturini yuklab bo‘lmadi. Qayta urinib ko‘ring.",
        );
      })
      .finally(() => {
        if (!cancelled) setIsLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [subjectId, reloadKey]);

  const setParam = useCallback(
    (key: string, value: string | null) => {
      const next = new URLSearchParams(params);
      if (value === null) next.delete(key);
      else next.set(key, value);
      setParams(next, { replace: true });
    },
    [params, setParams],
  );

  /** Every navigation away from unsaved lesson text goes through here. */
  const guarded = useCallback(
    (run: () => void) => {
      if (isEditorDirty) {
        setDialogError(null);
        setDialog({ kind: "leave", run });
        return;
      }
      run();
    },
    [isEditorDirty],
  );

  const units = useMemo(() => tree?.items ?? [], [tree]);
  const realUnits = useMemo(() => units.filter((unit) => unit.id !== SYNTHETIC_UNIT_ID), [units]);

  const needle = normalize(query);
  const filtered = useMemo(() => {
    if (!needle) return units.map((unit) => ({ unit, topics: unit.topics }));
    return units
      .map((unit) => ({
        unit,
        topics: normalize(unit.name).includes(needle)
          ? unit.topics
          : unit.topics.filter(
              (topic) => normalize(topic.name).includes(needle) || normalize(topic.id).includes(needle),
            ),
      }))
      .filter((entry) => entry.topics.length > 0);
  }, [units, needle]);

  const allTopics = useMemo(() => units.flatMap((unit) => unit.topics), [units]);
  const selectedTopic = selectedTopicId ? allTopics.find((t) => t.id === selectedTopicId) ?? null : null;
  const missingLessons = allTopics.filter((topic) => !topic.hasExplanation).length;

  // -------------------------------------------------------------------------
  // Mutations. Each rethrows so the form modals can render the server message
  // themselves; the page only handles the ones it owns.
  // -------------------------------------------------------------------------

  const submitUnit = async (draft: UnitDraft, values: { name: string; description: string; sortOrder: number }) => {
    if (!subjectId) return;
    if (draft.id) {
      await curriculumApi.updateUnit(draft.id, values);
      setNotice("Bo‘lim yangilandi.");
    } else {
      await curriculumApi.createUnit({ subjectId, ...values });
      setNotice("Bo‘lim qo‘shildi.");
    }
    setDialog(null);
    reload();
  };

  const submitTopic = async (
    draft: TopicDraft,
    values: { id: string; name: string; description: string; iconName: string; unitId: string | null; sortOrder: number },
  ) => {
    if (!subjectId) return;
    if (draft.id) {
      await curriculumApi.updateTopic(draft.id, {
        name: values.name,
        description: values.description,
        iconName: values.iconName,
        unitId: values.unitId,
        sortOrder: values.sortOrder,
      });
      setNotice("Mavzu yangilandi.");
    } else {
      await curriculumApi.createTopic({
        subjectId,
        id: values.id,
        name: values.name,
        description: values.description,
        iconName: values.iconName,
        unitId: values.unitId,
        sortOrder: values.sortOrder,
      });
      setNotice("Mavzu qo‘shildi.");
    }
    setDialog(null);
    reload();
  };

  const confirmDeleteUnit = async (unit: CurriculumUnit) => {
    setIsBusy(true);
    setDialogError(null);
    try {
      const res = await curriculumApi.deleteUnit(unit.id);
      setDialog(null);
      setNotice(
        res.unfiledTopicIds.length > 0
          ? `«${unit.name}» o‘chirildi. ${res.unfiledTopicIds.length} ta mavzu saqlanib qoldi va «Umumiy mavzular»ga o‘tdi.`
          : `«${unit.name}» o‘chirildi.`,
      );
      reload();
    } catch (err) {
      setDialogError(curriculumErrorMessage(err));
    } finally {
      setIsBusy(false);
    }
  };

  const submitReorder = async (orderedIds: string[]) => {
    if (!reorder || !subjectId) return;
    setIsBusy(true);
    setDialogError(null);
    try {
      if (reorder.kind === "units") {
        await curriculumApi.reorderUnits(subjectId, orderedIds);
        setNotice("Bo‘limlar tartibi saqlandi.");
      } else {
        const unitId = reorder.unit.id === SYNTHETIC_UNIT_ID ? null : reorder.unit.id;
        await curriculumApi.reorderTopics(unitId, orderedIds);
        setNotice("Mavzular tartibi saqlandi.");
      }
      setReorder(null);
      reload();
    } catch (err) {
      setDialogError(curriculumErrorMessage(err));
    } finally {
      setIsBusy(false);
    }
  };

  // -------------------------------------------------------------------------

  if (!subjectId) {
    return (
      <div className="mx-auto w-full max-w-[1480px] animate-fade-in pb-10">
        <PageHeader missingLessons={0} />
        <p className="mt-6 rounded-2xl border border-gray-200 bg-white p-8 text-center text-sm text-gray-500 dark:border-gray-800 dark:bg-gray-900 dark:text-gray-400">
          Fanlar ro‘yxati yuklanmadi.
        </p>
      </div>
    );
  }

  return (
    <div className="mx-auto w-full max-w-[1480px] animate-fade-in space-y-5 pb-10">
      <PageHeader missingLessons={missingLessons} />

      {tree && !tree.unitsAvailable ? (
        <p className="flex items-start gap-2 rounded-xl border border-warning-200 bg-warning-50 p-3 text-xs font-semibold leading-5 text-warning-700 dark:border-warning-500/30 dark:bg-warning-500/10 dark:text-warning-300">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>
            Bazada <code>units</code> jadvali yo‘q — curriculum migratsiyalari hali qo‘llanilmagan. Mavzular vaqtincha
            bitta «Umumiy mavzular» bo‘limida ko‘rinadi va bo‘lim/dars yozish so‘rovlari xatolik qaytaradi.
          </span>
        </p>
      ) : null}

      {notice ? (
        <div className="flex items-start justify-between gap-3 rounded-xl border border-success-200 bg-success-50 p-3 dark:border-success-500/30 dark:bg-success-500/10">
          <p role="status" className="text-xs font-semibold text-success-700 dark:text-success-300">
            {notice}
          </p>
          <button
            type="button"
            onClick={() => setNotice(null)}
            aria-label="Xabarni yopish"
            className="rounded-lg p-1 text-success-700 hover:bg-success-100 dark:text-success-300 dark:hover:bg-success-500/20"
          >
            <X className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>
      ) : null}

      <div role="tablist" aria-label="Fanlar" className="flex flex-wrap gap-2">
        {subjects.map((subject) => {
          const isActive = subject.id === subjectId;
          return (
            <button
              key={subject.id}
              type="button"
              role="tab"
              aria-selected={isActive}
              onClick={() =>
                guarded(() => {
                  const next = new URLSearchParams(params);
                  next.set("subject", subject.id);
                  next.delete("topic");
                  setParams(next, { replace: true });
                  setQuery("");
                  setOpenUnits({});
                  setReorder(null);
                })
              }
              className={`min-h-11 rounded-xl border px-4 text-sm font-semibold transition-colors ${
                isActive
                  ? "border-brand-500 bg-brand-500 text-white shadow-theme-xs"
                  : "border-gray-200 bg-white text-gray-600 hover:border-brand-300 hover:text-gray-900 dark:border-gray-800 dark:bg-gray-900 dark:text-gray-400 dark:hover:text-white"
              }`}
            >
              {subject.uzName}
            </button>
          );
        })}
      </div>

      {reorder ? (
        <ReorderPanel
          // Remount per target: the panel seeds its working order from `items`
          // once, so reusing the instance for a different unit would edit the
          // previous unit's list.
          key={reorder.kind === "units" ? "units" : reorder.unit.id}
          title={reorder.kind === "units" ? "Bo‘limlar" : reorder.unit.name}
          items={
            reorder.kind === "units"
              ? realUnits.map((unit) => ({ id: unit.id, name: unit.name }))
              : reorder.unit.topics.map((topic) => ({ id: topic.id, name: topic.name }))
          }
          isSaving={isBusy}
          error={dialogError}
          onCancel={() => {
            setReorder(null);
            setDialogError(null);
          }}
          onSave={(ids) => void submitReorder(ids)}
        />
      ) : null}

      <div className="grid gap-5 lg:grid-cols-[minmax(0,420px)_minmax(0,1fr)]">
        <section className="space-y-3">
          <div className="flex items-center gap-2">
            <label className="relative min-w-0 flex-1">
              <span className="sr-only">Mavzu yoki bo‘lim qidirish</span>
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" aria-hidden="true" />
              <input
                type="text"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Nom yoki ID bo‘yicha qidirish…"
                className="h-11 w-full rounded-xl border border-gray-200 bg-white pl-9 pr-3 text-sm text-gray-900 placeholder:text-gray-400 focus:border-brand-400 focus:outline-none dark:border-gray-800 dark:bg-gray-900 dark:text-white"
              />
            </label>
            <button
              type="button"
              onClick={() => setReloadKey((v) => v + 1)}
              aria-label="Ro‘yxatni yangilash"
              className="shrink-0 rounded-xl border border-gray-200 p-2.5 text-gray-500 hover:bg-gray-50 dark:border-gray-700 dark:text-gray-400 dark:hover:bg-white/[0.04]"
            >
              <RefreshCw className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() =>
                setDialog({ kind: "unit", draft: { id: null, name: "", description: "", sortOrder: realUnits.length } })
              }
              className="inline-flex min-h-10 items-center gap-1.5 rounded-xl bg-brand-500 px-3 text-xs font-bold text-white hover:bg-brand-600"
            >
              <FolderPlus className="h-3.5 w-3.5" aria-hidden="true" /> Bo‘lim qo‘shish
            </button>
            <button
              type="button"
              onClick={() =>
                setDialog({
                  kind: "topic",
                  draft: { id: null, name: "", description: "", iconName: "", unitId: realUnits[0]?.id ?? null, sortOrder: 0 },
                })
              }
              className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-gray-200 px-3 text-xs font-bold text-gray-700 hover:bg-gray-50 dark:border-gray-700 dark:text-gray-200 dark:hover:bg-white/[0.04]"
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" /> Mavzu qo‘shish
            </button>
            <button
              type="button"
              disabled={realUnits.length < 2}
              onClick={() => {
                setDialogError(null);
                setReorder({ kind: "units" });
              }}
              className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-gray-200 px-3 text-xs font-bold text-gray-700 hover:bg-gray-50 disabled:opacity-40 dark:border-gray-700 dark:text-gray-200 dark:hover:bg-white/[0.04]"
            >
              <ArrowUpDown className="h-3.5 w-3.5" aria-hidden="true" /> Bo‘limlarni tartiblash
            </button>
          </div>

          {isLoading ? (
            <div className="space-y-3 animate-pulse" aria-hidden="true">
              {[0, 1, 2].map((i) => (
                <div key={i} className="h-24 rounded-2xl border border-gray-200 bg-white dark:border-gray-800 dark:bg-white/[0.03]" />
              ))}
            </div>
          ) : loadError ? (
            <div className="rounded-2xl border border-gray-200 bg-white p-8 text-center dark:border-gray-800 dark:bg-gray-900">
              <AlertCircle className="mx-auto h-6 w-6 text-error-500" aria-hidden="true" />
              <p role="alert" className="mt-2 text-sm font-bold text-gray-800 dark:text-white">
                {loadError}
              </p>
              <button
                type="button"
                onClick={reload}
                className="mx-auto mt-4 inline-flex min-h-11 items-center gap-1.5 rounded-xl bg-brand-500 px-4 text-sm font-bold text-white hover:bg-brand-600"
              >
                <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" /> Qayta urinish
              </button>
            </div>
          ) : filtered.length === 0 ? (
            <p className="rounded-2xl border border-gray-200 bg-white p-8 text-center text-sm text-gray-500 dark:border-gray-800 dark:bg-gray-900 dark:text-gray-400">
              {needle ? `«${query}» bo‘yicha hech narsa topilmadi.` : "Bu fanda hali mavzu yo‘q."}
            </p>
          ) : (
            filtered.map(({ unit, topics }) => {
              const isSynthetic = unit.id === SYNTHETIC_UNIT_ID;
              const isOpen = needle ? true : openUnits[unit.id] ?? false;
              const visible = visibleByUnit[unit.id] ?? FIRST_PAGE;
              const shown = topics.slice(0, visible);
              return (
                <section
                  key={unit.id}
                  className="overflow-hidden rounded-2xl border border-gray-200 bg-white dark:border-gray-800 dark:bg-white/[0.03]"
                >
                  <div className="flex items-start gap-2 p-3">
                    <button
                      type="button"
                      onClick={() => setOpenUnits((c) => ({ ...c, [unit.id]: !(c[unit.id] ?? false) }))}
                      aria-expanded={isOpen}
                      className="flex min-w-0 flex-1 items-center gap-2 text-left"
                    >
                      <ChevronDown
                        className={`h-4 w-4 shrink-0 text-gray-400 transition-transform ${isOpen ? "" : "-rotate-90"}`}
                        aria-hidden="true"
                      />
                      <span className="min-w-0">
                        <span className="block truncate text-sm font-bold text-gray-900 dark:text-white">
                          {unit.name}
                          {isSynthetic ? (
                            <span className="ml-2 rounded-full bg-gray-100 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-gray-500 dark:bg-gray-800 dark:text-gray-400">
                              tizimli
                            </span>
                          ) : null}
                        </span>
                        <span className="mt-0.5 block text-[11px] text-gray-500 dark:text-gray-400">
                          {unit.topicCount} ta mavzu · {unit.lessonCount} ta darsli · {unit.questionCount} ta savol
                        </span>
                      </span>
                    </button>
                    <div className="flex shrink-0 items-center gap-1">
                      <button
                        type="button"
                        disabled={unit.topicCount < 2}
                        onClick={() => {
                          setDialogError(null);
                          setReorder({ kind: "topics", unit });
                        }}
                        aria-label={`${unit.name} — mavzularni tartiblash`}
                        className="rounded-lg border border-gray-200 p-1.5 text-gray-500 hover:bg-gray-50 disabled:opacity-30 dark:border-gray-700 dark:text-gray-400 dark:hover:bg-white/[0.04]"
                      >
                        <ArrowUpDown className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                      {!isSynthetic ? (
                        <>
                          <button
                            type="button"
                            onClick={() =>
                              setDialog({
                                kind: "unit",
                                draft: {
                                  id: unit.id,
                                  name: unit.name,
                                  description: unit.description,
                                  sortOrder: unit.sortOrder,
                                },
                              })
                            }
                            aria-label={`${unit.name} — tahrirlash`}
                            className="rounded-lg border border-gray-200 p-1.5 text-gray-500 hover:bg-gray-50 dark:border-gray-700 dark:text-gray-400 dark:hover:bg-white/[0.04]"
                          >
                            <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setDialogError(null);
                              setDialog({ kind: "delete-unit", unit });
                            }}
                            aria-label={`${unit.name} — o‘chirish`}
                            className="rounded-lg border border-gray-200 p-1.5 text-error-500 hover:bg-error-50 dark:border-gray-700 dark:hover:bg-error-500/10"
                          >
                            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                        </>
                      ) : null}
                    </div>
                  </div>

                  {isOpen ? (
                    <ul className="divide-y divide-gray-100 border-t border-gray-100 dark:divide-gray-800 dark:border-gray-800">
                      {shown.map((topic) => (
                        <TopicRow
                          key={topic.id}
                          topic={topic}
                          isSelected={topic.id === selectedTopicId}
                          onSelect={() => guarded(() => setParam("topic", topic.id))}
                          onEdit={() =>
                            setDialog({
                              kind: "topic",
                              draft: {
                                id: topic.id,
                                name: topic.name,
                                description: topic.description,
                                iconName: topic.iconName ?? "",
                                unitId: isSynthetic ? null : unit.id,
                                sortOrder: topic.sortOrder,
                              },
                            })
                          }
                        />
                      ))}
                      {topics.length > shown.length ? (
                        <li className="p-2">
                          <button
                            type="button"
                            onClick={() =>
                              setVisibleByUnit((c) => ({ ...c, [unit.id]: (c[unit.id] ?? FIRST_PAGE) + PAGE_STEP }))
                            }
                            className="min-h-10 w-full rounded-xl border border-gray-200 text-xs font-bold text-gray-600 hover:bg-gray-50 dark:border-gray-700 dark:text-gray-300 dark:hover:bg-white/[0.04]"
                          >
                            Yana {Math.min(PAGE_STEP, topics.length - shown.length)} ta ko‘rsatish ({topics.length - shown.length} qoldi)
                          </button>
                        </li>
                      ) : null}
                    </ul>
                  ) : null}
                </section>
              );
            })
          )}
        </section>

        <section>
          {selectedTopicId ? (
            <Suspense
              fallback={
                <div className="min-h-[60vh] rounded-2xl border border-gray-200 bg-white dark:border-gray-800 dark:bg-white/[0.03]" />
              }
            >
              <ExplanationEditor
                key={selectedTopicId}
                topicId={selectedTopicId}
                fallbackName={selectedTopic?.name ?? "Mavzu"}
                onDirtyChange={setIsEditorDirty}
                onSaved={reload}
              />
            </Suspense>
          ) : (
            <div className="flex min-h-[60vh] flex-col items-center justify-center rounded-2xl border border-dashed border-gray-300 bg-white p-8 text-center dark:border-gray-700 dark:bg-white/[0.02]">
              <span className="rounded-2xl bg-gray-100 p-3 text-gray-400 dark:bg-gray-800">
                <FileText className="h-6 w-6" aria-hidden="true" />
              </span>
              <p className="mt-3 text-sm font-bold text-gray-800 dark:text-white">Dars yozish uchun mavzuni tanlang</p>
              <p className="mt-1 max-w-sm text-xs leading-5 text-gray-500 dark:text-gray-400">
                Chapdagi ro‘yxatdan mavzuni bosing. Matn talabaga Darslar bo‘limida shu holicha ko‘rinadi.
              </p>
            </div>
          )}
        </section>
      </div>

      {dialog?.kind === "unit" ? (
        <UnitFormModal
          draft={dialog.draft}
          onClose={() => setDialog(null)}
          onSubmit={(values) => submitUnit(dialog.draft, values)}
        />
      ) : null}

      {dialog?.kind === "topic" ? (
        <TopicFormModal
          draft={dialog.draft}
          subjectId={subjectId}
          units={realUnits}
          onClose={() => setDialog(null)}
          onSubmit={(values) => submitTopic(dialog.draft, values)}
        />
      ) : null}

      {dialog?.kind === "delete-unit" ? (
        <ConfirmDialog
          title="Bo‘limni o‘chirish"
          confirmLabel="O‘chirish"
          isBusy={isBusy}
          error={dialogError}
          onCancel={() => setDialog(null)}
          onConfirm={() => void confirmDeleteUnit(dialog.unit)}
          body={
            <>
              <p>
                <b>«{dialog.unit.name}»</b> bo‘limi o‘chiriladi.
              </p>
              <p className="mt-2">
                {dialog.unit.topicCount > 0 ? (
                  <>
                    Ichidagi <b>{dialog.unit.topicCount} ta mavzu o‘chmaydi</b> — ular savollari va talabalar tarixi
                    bilan birga saqlanib qoladi va «Umumiy mavzular» ro‘yxatiga o‘tadi. Keyin ularni boshqa bo‘limga
                    joylashingiz mumkin.
                  </>
                ) : (
                  "Bu bo‘limda mavzu yo‘q."
                )}
              </p>
            </>
          }
        />
      ) : null}

      {dialog?.kind === "leave" ? (
        <ConfirmDialog
          title="Saqlanmagan o‘zgarish bor"
          confirmLabel="Saqlamasdan chiqish"
          isBusy={false}
          error={null}
          onCancel={() => setDialog(null)}
          onConfirm={() => {
            const run = dialog.run;
            setDialog(null);
            run();
          }}
          body={
            <p>
              Dars matnida saqlanmagan o‘zgarish bor. Chiqsangiz u serverga yozilmaydi — lekin qoralama brauzeringizda
              saqlanadi va shu mavzuni qayta ochganingizda tiklanadi.
            </p>
          }
        />
      ) : null}
    </div>
  );
}

function TopicRow({
  topic,
  isSelected,
  onSelect,
  onEdit,
}: {
  topic: CurriculumTopic;
  isSelected: boolean;
  onSelect: () => void;
  onEdit: () => void;
}) {
  return (
    <li className={`flex items-center gap-2 px-3 py-2 ${isSelected ? "bg-brand-50 dark:bg-brand-500/10" : ""}`}>
      <button type="button" onClick={onSelect} className="min-w-0 flex-1 text-left">
        <span className="flex items-center gap-2">
          <span
            className={`h-1.5 w-1.5 shrink-0 rounded-full ${
              topic.hasExplanation ? "bg-success-500" : "bg-gray-300 dark:bg-gray-600"
            }`}
            aria-hidden="true"
          />
          <span className="truncate text-sm font-semibold text-gray-800 dark:text-gray-100">{topic.name}</span>
        </span>
        <span className="mt-0.5 block truncate pl-3.5 font-mono text-[11px] text-gray-400 dark:text-gray-500">
          {topic.id} · {topic.questionCount} ta savol · {topic.hasExplanation ? "darsli" : "darssiz"}
        </span>
      </button>
      <button
        type="button"
        onClick={onEdit}
        aria-label={`${topic.name} — ma’lumotlarini tahrirlash`}
        className="shrink-0 rounded-lg border border-gray-200 p-1.5 text-gray-500 hover:bg-gray-50 dark:border-gray-700 dark:text-gray-400 dark:hover:bg-white/[0.04]"
      >
        <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
      </button>
    </li>
  );
}

function PageHeader({ missingLessons }: { missingLessons: number }) {
  return (
    <header>
      <h1 className="text-2xl font-bold tracking-tight text-gray-900 dark:text-white">O‘quv dasturi</h1>
      <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">
        Bo‘limlar, mavzular va dars matnlari. Bu yerda yozilgani talabalarga Darslar bo‘limida ko‘rinadi.
        {missingLessons > 0 ? ` Shu fanda ${missingLessons} ta mavzuda dars matni yo‘q.` : ""}
      </p>
    </header>
  );
}
