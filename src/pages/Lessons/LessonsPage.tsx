import { Suspense, lazy, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router";
import { AlertCircle, BookOpen, ChevronDown, ChevronLeft, ChevronRight, RefreshCw, Search, Sun, X } from "lucide-react";
import { useApp } from "../../context/useApp";
import { ApiError, api } from "../../lib/api";
import type { CurriculumResponse, CurriculumTopic, CurriculumUnit, SubjectId } from "../../types";
import { LEVEL_ORDER, MASTERY_STYLES, MAX_MASTERY_SQUARES, unitMastery } from "./mastery";
import { MasteryMosaic, MasteryTile } from "./MasteryMosaic";
import UnitSection from "./UnitSection";
import type { LessonsPageProps, TopicGroup } from "./bankTypes";
import {
  REST_GROUP_ID,
  REST_GROUP_NAME,
  UNIT_TEST_QUESTIONS,
  deriveTopicGroups,
  groupTestTopicKey,
  nameWithinGroup,
  unitTestTopicKey,
} from "./topicGroups";

export type { LessonsPageProps } from "./bankTypes";

const TopicLessonModal = lazy(() => import("./TopicLessonModal"));
const StudentSubjectManagerModal = lazy(() =>
  import("../../components/StudentSubjectManagerModal").then((m) => ({ default: m.StudentSubjectManagerModal })),
);

const LEGEND_ORDER = ["untouched", "started", "weak", "learning", "strong", "mastered"] as const;

/** Mirrors CourseChallenge.tsx's fixed paper length. */
const COURSE_CHALLENGE_QUESTIONS = 30;

const normalize = (value: string) => value.trim().toLowerCase();

interface ResolvedGroup {
  id: string;
  name: string;
  topics: CurriculumTopic[];
}

/** Derived from the topic names ("Tenglamalar. Kvadrat tenglamalar"); see topicGroups.ts. */
const isPrefixGroup = (groupId: string) => groupId.startsWith("prefix:");

function resolveGroups(unit: CurriculumUnit, groups: TopicGroup[] | undefined): ResolvedGroup[] | null {
  if (!groups || groups.length === 0) return null;
  const byId = new Map(unit.topics.map((topic) => [topic.id, topic]));
  const used = new Set<string>();
  const resolved = groups
    .map((group) => ({
      id: group.id,
      name: group.name,
      topics: group.topicIds.flatMap((topicId) => {
        const topic = byId.get(topicId);
        if (!topic || used.has(topicId)) return [];
        used.add(topicId);
        return [topic];
      }),
    }))
    .filter((group) => group.topics.length > 0);
  if (resolved.length === 0) return null;
  const rest = unit.topics.filter((topic) => !used.has(topic.id));
  if (rest.length > 0) resolved.push({ id: REST_GROUP_ID, name: REST_GROUP_NAME, topics: rest });
  // Inside "Tenglamalar" the card reads "Kvadrat tenglamalar", not "Tenglamalar. Kvadrat tenglamalar".
  return resolved.map((group) =>
    isPrefixGroup(group.id)
      ? { ...group, topics: group.topics.map((topic) => ({ ...topic, name: nameWithinGroup(topic.name, group.name) })) }
      : group,
  );
}

const mosaicItems = (topics: readonly CurriculumTopic[]) =>
  topics.map((topic) => ({ id: topic.id, name: topic.name, level: topic.mastery?.level ?? "untouched" as const }));

export default function LessonsPage({
  recommendation,
  unitProgress,
  topicGroups,
  onBuildCustomSet,
  onStartUnitTest,
  onStartGroupTest,
  topicNotes,
  skillSessionLength,
}: LessonsPageProps = {}) {
  const { subjects, userProfile, setPracticePreset, setActiveTab, startPracticeSession } = useApp();
  const [params, setParams] = useSearchParams();
  const [data, setData] = useState<CurriculumResponse | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [retryKey, setRetryKey] = useState(0);
  const [query, setQuery] = useState("");
  const [closedGroups, setClosedGroups] = useState<Record<string, boolean>>({});
  const [isUnitMenuOpen, setIsUnitMenuOpen] = useState(false);
  const [isSubjectModalOpen, setIsSubjectModalOpen] = useState(false);

  const enrolled = useMemo(
    () => subjects.filter((subject) => userProfile.enrolledSubjects.includes(subject.id as SubjectId)),
    [subjects, userProfile.enrolledSubjects],
  );
  const otherSubjectCount = subjects.length - enrolled.length;

  const requestedSubject = params.get("subject");
  const activeSubject: SubjectId | null =
    enrolled.find((subject) => subject.id === requestedSubject)?.id as SubjectId | undefined ??
    (enrolled[0]?.id as SubjectId | undefined) ??
    null;
  const activeSubjectName = enrolled.find((subject) => subject.id === activeSubject)?.uzName ?? "";

  const openTopicId = params.get("topic");
  const unitParam = params.get("unit");

  useEffect(() => {
    if (!activeSubject) {
      setData(null);
      setIsLoading(false);
      return;
    }
    let cancelled = false;
    setIsLoading(true);
    setError(null);
    api
      .get<CurriculumResponse>(`/api/curriculum?subjectId=${encodeURIComponent(activeSubject)}`)
      .then((res) => {
        if (cancelled) return;
        setData(res);
        setClosedGroups({});
      })
      .catch((err) => {
        if (cancelled) return;
        setData(null);
        if (err instanceof ApiError && err.status === 429) {
          setError("Juda ko‘p so‘rov yuborildi. Bir daqiqadan so‘ng qayta urinib ko‘ring.");
        } else {
          setError("Mavzular ro‘yxatini yuklab bo‘lmadi. Ulanishni tekshirib, qayta urinib ko‘ring.");
        }
      })
      .finally(() => {
        if (!cancelled) setIsLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [activeSubject, retryKey]);

  useEffect(() => {
    if (!isUnitMenuOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setIsUnitMenuOpen(false);
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [isUnitMenuOpen]);

  const needle = normalize(query);
  const filteredUnits = useMemo(() => {
    const units = data?.items ?? [];
    if (!needle) return units.map((unit) => ({ unit, topics: unit.topics }));
    return units
      .map((unit) => ({
        unit,
        topics: normalize(unit.name).includes(needle)
          ? unit.topics
          : unit.topics.filter((topic) => normalize(topic.name).includes(needle)),
      }))
      .filter((entry) => entry.topics.length > 0);
  }, [data, needle]);

  const matchCount = filteredUnits.reduce((sum, entry) => sum + entry.topics.length, 0);

  const allTopics = useMemo(() => (data?.items ?? []).flatMap((unit) => unit.topics), [data]);
  const openTopic = openTopicId ? allTopics.find((topic) => topic.id === openTopicId) ?? null : null;
  const unitOfTopic = (topicId: string) => data?.items.find((unit) => unit.topics.some((topic) => topic.id === topicId)) ?? null;

  const activeUnit = unitParam ? data?.items.find((unit) => unit.id === unitParam) ?? null : null;

  const recommended = recommendation ? allTopics.find((topic) => topic.id === recommendation.topicId) ?? null : null;
  const recommendedUnit = recommended ? unitOfTopic(recommended.id) : null;

  const setParam = (key: string, value: string | null) => {
    const next = new URLSearchParams(params);
    if (value === null) next.delete(key);
    else next.set(key, value);
    setParams(next, { replace: true });
  };

  const handleSelectSubject = (subjectId: SubjectId) => {
    const next = new URLSearchParams(params);
    next.set("subject", subjectId);
    next.delete("topic");
    next.delete("unit");
    setParams(next, { replace: true });
    setQuery("");
  };

  const openUnit = (unitId: string | null) => {
    setIsUnitMenuOpen(false);
    setParam("unit", unitId);
  };

  const launchPractice = (topicId: string) => {
    if (!activeSubject) return;
    setPracticePreset({ subjectId: activeSubject, topicId });
    setActiveTab("practice");
  };

  // Server-supplied groups win; otherwise the curriculum's own name prefixes.
  const effectiveTopicGroups = useMemo(() => {
    const out: Record<string, TopicGroup[]> = {};
    for (const unit of data?.items ?? []) {
      const groups = topicGroups?.[unit.id] ?? deriveTopicGroups(unit.topics);
      if (groups && groups.length > 0) out[unit.id] = groups;
    }
    return out;
  }, [data, topicGroups]);

  // "Bo‘lim testi" / "Mavzu testi": an untimed practice session drawn across
  // the unit's (or group's) topics, in the normal practice session UI.
  const startUnitTest =
    onStartUnitTest ??
    (({ subjectId, unitId }: { subjectId: SubjectId; unitId: string }) => {
      const unit = data?.items.find((item) => item.id === unitId);
      if (!unit) return;
      startPracticeSession(subjectId, unitTestTopicKey(unit.name), "mixed", Math.min(UNIT_TEST_QUESTIONS, unit.questionCount), "practice");
    });
  const startGroupTest =
    onStartGroupTest ??
    (({ subjectId, unitId, groupId }: { subjectId: SubjectId; unitId: string; groupId: string }) => {
      const group = effectiveTopicGroups[unitId]?.find((item) => item.id === groupId);
      if (!group || !isPrefixGroup(group.id)) return;
      const unit = data?.items.find((item) => item.id === unitId);
      const available = (unit?.topics ?? [])
        .filter((topic) => group.topicIds.includes(topic.id))
        .reduce((sum, topic) => sum + topic.questionCount, 0);
      if (available === 0) return;
      startPracticeSession(subjectId, groupTestTopicKey(group.name), "mixed", Math.min(UNIT_TEST_QUESTIONS, available), "practice");
    });

  const unitStats = (unit: CurriculumUnit) => {
    const summary = unitMastery(unit.topics);
    const override = unitProgress?.[unit.id];
    return {
      ...summary,
      percent: override ? Math.round(override.percent) : summary.percent,
      isNew: !override && summary.touched === 0,
    };
  };

  const openTopicUnit = openTopicId ? unitOfTopic(openTopicId) : null;
  const openTopicGroup =
    openTopicUnit && openTopicId
      ? effectiveTopicGroups[openTopicUnit.id]?.find((group) => group.topicIds.includes(openTopicId) && group.id !== REST_GROUP_ID) ?? null
      : null;
  const skillContext = openTopicUnit
    ? [openTopicUnit.name, openTopicGroup?.name].filter(Boolean).join(", ")
    : activeSubjectName;

  if (enrolled.length === 0) {
    return (
      <div className="mx-auto w-full max-w-[1480px] animate-fade-in space-y-6 pb-10">
        <Header />
        <section className="neu-raised rounded-[28px] p-8 text-center dark:bg-white/[0.03] dark:ring-1 dark:ring-gray-800">
          <span className="mx-auto inline-flex rounded-xl bg-brand-50 p-2.5 text-brand-600 dark:bg-brand-500/15 dark:text-brand-400">
            <BookOpen className="h-5 w-5" aria-hidden="true" />
          </span>
          <h2 className="mt-4 text-lg font-semibold text-brand-900 dark:text-white">Avval fanlaringizni tanlang</h2>
          <p className="mx-auto mt-2 max-w-md text-sm leading-6 text-gray-600 dark:text-gray-300">
            Darslar siz o‘qiyotgan fanlar bo‘yicha ochiladi. Bir marta tanlaysiz — keyin hamma mavzu shu yerda
            bo‘lim-bo‘lim bo‘lib turadi.
          </p>
          <button
            type="button"
            onClick={() => setIsSubjectModalOpen(true)}
            className="neu-primary-shadow mt-5 inline-flex h-[52px] items-center justify-center rounded-xl bg-brand-500 px-6 text-sm font-semibold text-white transition-colors hover:bg-brand-600"
          >
            Fanlarni tanlash
          </button>
        </section>
        <Suspense fallback={null}>
          <StudentSubjectManagerModal isOpen={isSubjectModalOpen} onClose={() => setIsSubjectModalOpen(false)} />
        </Suspense>
      </div>
    );
  }

  const units = data?.items ?? [];
  const showUnitView = !!activeUnit && !needle && !isLoading && !error;

  return (
    <div className="mx-auto w-full max-w-[1480px] animate-fade-in space-y-6 pb-10">
      {showUnitView && activeUnit ? (
        <UnitView
          unit={activeUnit}
          units={units}
          subjectName={activeSubjectName}
          masteryIncluded={data?.masteryIncluded ?? false}
          groups={resolveGroups(activeUnit, effectiveTopicGroups[activeUnit.id])}
          closedGroups={closedGroups}
          onToggleGroup={(key, defaultOpen) =>
            setClosedGroups((current) => ({ ...current, [key]: !(current[key] ?? !defaultOpen) }))
          }
          recommendedTopicId={recommended?.id ?? null}
          statsFor={unitStats}
          isMenuOpen={isUnitMenuOpen}
          onMenuToggle={() => setIsUnitMenuOpen((value) => !value)}
          onSelectUnit={openUnit}
          onBack={() => openUnit(null)}
          onOpenTopic={(topic) => setParam("topic", topic.id)}
          onPractise={(topic) => launchPractice(topic.id)}
          onStartUnitTest={
            activeSubject && activeUnit.questionCount > 0
              ? () => startUnitTest({ subjectId: activeSubject, unitId: activeUnit.id })
              : undefined
          }
          onStartGroupTest={
            activeSubject
              ? (groupId) => startGroupTest({ subjectId: activeSubject, unitId: activeUnit.id, groupId })
              : undefined
          }
          canTestGroup={(groupId) =>
            Boolean(onStartGroupTest) ||
            (isPrefixGroup(groupId) &&
              activeUnit.topics.some(
                (topic) =>
                  topic.questionCount > 0 &&
                  effectiveTopicGroups[activeUnit.id]?.find((group) => group.id === groupId)?.topicIds.includes(topic.id),
              ))
          }
        />
      ) : (
        <>
          <div className="flex items-start justify-between gap-4">
            <Header />
            {onBuildCustomSet ? (
              <button
                type="button"
                onClick={onBuildCustomSet}
                className="neu-raised-sm active:neu-inset-sm hidden h-11 shrink-0 items-center rounded-xl px-4 text-[15px] font-semibold text-gray-900 transition-colors hover:text-brand-600 focus-visible:outline-2 focus-visible:outline-brand-500 dark:border-[1.5px] dark:border-gray-700 dark:bg-gray-900 dark:text-white dark:hover:bg-white/[0.04] sm:inline-flex"
              >
                O‘z to‘plamingni yig‘
              </button>
            ) : null}
          </div>

          <div
            role="tablist"
            aria-label="Fanlar"
            className="-mx-4 flex gap-3 overflow-x-auto px-4 pb-1 sm:mx-0 sm:flex-wrap sm:overflow-visible sm:px-0 sm:pb-0"
          >
            {enrolled.map((subject) => {
              const isActive = subject.id === activeSubject;
              return (
                <button
                  key={subject.id}
                  type="button"
                  role="tab"
                  aria-selected={isActive}
                  onClick={() => handleSelectSubject(subject.id as SubjectId)}
                  className={`my-1.5 flex h-[42px] shrink-0 items-center rounded-full px-[18px] text-[15px] transition-colors focus-visible:outline-2 focus-visible:outline-brand-500 dark:border-[1.5px] ${
                    isActive
                      ? "neu-inset-sm font-semibold text-brand-500 dark:border-brand-500 dark:bg-brand-500 dark:text-white"
                      : "neu-raised-sm text-gray-900 hover:text-brand-600 active:neu-inset-sm dark:border-gray-700 dark:bg-gray-900 dark:text-gray-300 dark:hover:text-white"
                  }`}
                >
                  {subject.uzName}
                </button>
              );
            })}
            {otherSubjectCount > 0 ? (
              <button
                type="button"
                onClick={() => setIsSubjectModalOpen(true)}
                className="neu-raised-sm active:neu-inset-sm my-1.5 flex h-[42px] shrink-0 items-center rounded-full px-[18px] text-[15px] text-gray-500 transition-colors hover:text-gray-700 focus-visible:outline-2 focus-visible:outline-brand-500 dark:border-[1.5px] dark:border-dashed dark:border-gray-700 dark:bg-transparent dark:text-gray-400"
              >
                Yana {otherSubjectCount} ta fan
              </button>
            ) : null}
          </div>

          {recommended && recommendedUnit && !isLoading && !error ? (
            <section className="neu-primary-shadow flex flex-col gap-4 rounded-[28px] bg-brand-900 px-5 py-5 text-white sm:flex-row sm:items-center sm:gap-5 sm:px-6">
              <div className="min-w-0 flex-1">
                <p className="text-sm text-brand-200">Tavsiya etilgan keyingi qadam</p>
                <p className="font-display mt-0.5 truncate text-[19px] font-semibold">
                  {recommendedUnit.name}: {recommended.name}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setParam("topic", recommended.id)}
                className="inline-flex h-[46px] shrink-0 items-center justify-center rounded-xl bg-success-400 px-5 text-[15px] font-bold text-brand-900 transition-colors hover:bg-success-300"
              >
                Davom etish
              </button>
            </section>
          ) : null}

          {isLoading ? (
            <div className="grid gap-[18px] animate-pulse sm:grid-cols-2 xl:grid-cols-3" aria-hidden="true">
              {[0, 1, 2, 3, 4, 5].map((i) => (
                <div key={i} className="neu-raised h-[180px] rounded-[28px] dark:bg-white/[0.03]">
                  <div className="p-[22px]">
                    <div className="neu-inset-sm h-3 w-16 rounded dark:bg-gray-800" />
                    <div className="neu-inset-sm mt-4 h-5 w-40 rounded dark:bg-gray-800" />
                    <div className="neu-inset-sm mt-4 h-5 w-48 rounded dark:bg-gray-800" />
                  </div>
                </div>
              ))}
              <span className="sr-only" aria-hidden="false" role="status">
                Mavzular yuklanmoqda
              </span>
            </div>
          ) : error ? (
            <div className="neu-raised rounded-[28px] p-8 text-center dark:border dark:border-gray-800 dark:bg-gray-900">
              <AlertCircle className="mx-auto h-6 w-6 text-error-500" aria-hidden="true" />
              <p role="alert" className="mt-2 text-sm font-bold text-gray-800 dark:text-white">
                {error}
              </p>
              <button
                type="button"
                onClick={() => setRetryKey((value) => value + 1)}
                className="neu-primary-shadow mx-auto mt-4 inline-flex h-11 items-center gap-1.5 rounded-xl bg-brand-500 px-5 text-sm font-semibold text-white hover:bg-brand-600"
              >
                <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" /> Qayta urinish
              </button>
            </div>
          ) : !data || data.items.length === 0 ? (
            <section className="neu-raised rounded-[28px] p-8 text-center dark:border dark:border-gray-800 dark:bg-gray-900">
              <p className="text-sm font-bold text-gray-800 dark:text-white">Bu fanda hali mavzular yo‘q</p>
              <p className="mx-auto mt-1 max-w-md text-xs leading-5 text-gray-500 dark:text-gray-400">
                Mavzular qo‘shilishi bilan shu yerda paydo bo‘ladi. Boshqa fanni tanlab ko‘ring.
              </p>
            </section>
          ) : (
            <>
              {!data.masteryIncluded ? (
                <p className="rounded-xl border border-warning-200 bg-warning-50 p-3 text-xs font-semibold text-warning-800 dark:border-warning-500/30 dark:bg-warning-500/10 dark:text-warning-300">
                  O‘zlashtirish darajangizni ko‘rish uchun Telegram orqali tizimga kiring. Mavzularni hozir ham
                  ko‘rishingiz mumkin.
                </p>
              ) : null}

              <div className="flex flex-col-reverse gap-3 sm:flex-row sm:items-center sm:justify-between">
                <p className="text-sm text-gray-500 dark:text-gray-400" role="status">
                  {needle
                    ? `${matchCount} ta mavzu topildi`
                    : `${data.items.length} ta bo‘lim · ${allTopics.length} ta mavzu`}
                </p>
                <label className="relative w-full sm:max-w-xs">
                  <span className="sr-only">Mavzu qidirish</span>
                  <Search
                    className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400"
                    aria-hidden="true"
                  />
                  <input
                    type="text"
                    value={query}
                    onChange={(event) => setQuery(event.target.value)}
                    placeholder="Mavzu qidirish…"
                    className="neu-inset h-11 w-full rounded-xl pl-10 pr-9 text-sm text-gray-900 placeholder:text-gray-500 focus:outline-none focus-visible:outline-2 focus-visible:outline-brand-500 dark:border-[1.5px] dark:border-gray-800 dark:bg-gray-900 dark:text-white"
                  />
                  {query ? (
                    <button
                      type="button"
                      onClick={() => setQuery("")}
                      aria-label="Qidiruvni tozalash"
                      className="absolute right-2 top-1/2 -translate-y-1/2 rounded-lg p-1.5 text-gray-500 hover:text-gray-800 dark:text-gray-400 dark:hover:bg-gray-800"
                    >
                      <X className="h-4 w-4" aria-hidden="true" />
                    </button>
                  ) : null}
                </label>
              </div>

              {needle ? (
                filteredUnits.length === 0 ? (
                  <section className="neu-raised rounded-[28px] p-8 text-center dark:border dark:border-gray-800 dark:bg-gray-900">
                    <p className="text-sm font-bold text-gray-800 dark:text-white">“{query}” bo‘yicha mavzu topilmadi</p>
                    <button
                      type="button"
                      onClick={() => setQuery("")}
                      className="neu-raised-sm active:neu-inset-sm mx-auto mt-3 h-11 rounded-xl px-4 text-sm font-semibold text-gray-700 hover:text-brand-600 dark:border-[1.5px] dark:border-gray-700 dark:bg-transparent dark:text-gray-300 dark:hover:bg-white/[0.04]"
                    >
                      Qidiruvni tozalash
                    </button>
                  </section>
                ) : (
                  <div className="grid grid-cols-1 items-start gap-[18px] lg:grid-cols-2">
                    {filteredUnits.map(({ unit, topics }) => (
                      <UnitSection
                        key={`${unit.id}:${needle}`}
                        id={unit.id}
                        title={unit.name}
                        topics={topics}
                        masteryIncluded={data.masteryIncluded}
                        isFiltered
                        recommendedTopicId={recommended?.id ?? null}
                        onOpenTopic={(topic: CurriculumTopic) => setParam("topic", topic.id)}
                        onPractise={(topic: CurriculumTopic) => launchPractice(topic.id)}
                      />
                    ))}
                  </div>
                )
              ) : (
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 sm:gap-[18px] xl:grid-cols-3">
                  <CourseChallengeCard onOpen={() => setActiveTab("course_challenge")} />
                  {data.items.map((unit, index) => {
                    const stats = unitStats(unit);
                    const groups = resolveGroups(unit, effectiveTopicGroups[unit.id]);
                    return (
                      <button
                        key={unit.id}
                        type="button"
                        onClick={() => openUnit(unit.id)}
                        className="neu-raised active:neu-inset flex min-w-0 flex-col gap-3 rounded-[24px] p-4 text-left text-gray-900 transition-colors hover:outline-[1.5px] hover:outline-brand-200 focus-visible:outline-2 focus-visible:outline-brand-500 dark:bg-white/[0.03] dark:text-white dark:ring-1 dark:ring-gray-800 sm:gap-3.5 sm:rounded-[28px] sm:p-[22px]"
                      >
                        <span className="flex items-baseline justify-between gap-3">
                          <span className="hidden text-[13px] text-gray-500 dark:text-gray-400 sm:inline">
                            {index + 1}-bo‘lim
                          </span>
                          <span className="font-display min-w-0 truncate text-[17px] font-semibold text-brand-900 dark:text-white sm:hidden">
                            {unit.name}
                          </span>
                          {data.masteryIncluded ? (
                            <span className="shrink-0 text-sm font-bold text-brand-900 dark:text-white">
                              {stats.isNew ? "yangi" : `${stats.percent}%`}
                            </span>
                          ) : null}
                        </span>
                        <span className="font-display hidden text-[19px] font-semibold leading-tight text-brand-900 dark:text-white sm:block">
                          {unit.name}
                        </span>
                        {data.masteryIncluded && unit.topics.length > 0 ? (
                          unit.topics.length <= MAX_MASTERY_SQUARES ? (
                            <MasteryMosaic
                              items={mosaicItems(unit.topics)}
                              size="sm"
                              label={`${unit.name}: ${stats.settled}/${stats.total} mavzu mustahkam`}
                            />
                          ) : (
                            <LevelBar unitName={unit.name} stats={stats} />
                          )
                        ) : null}
                        <span className="hidden text-sm text-gray-500 dark:text-gray-400 sm:block">
                          {groups
                            ? `${groups.length} ta mavzu, ${unit.topicCount} ta ko‘nikma`
                            : `${unit.topicCount} ta mavzu · ${unit.questionCount.toLocaleString("uz-UZ")} ta savol`}
                          {unit.lessonCount > 0 ? ` · ${unit.lessonCount} ta dars` : ""}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}

              {data.masteryIncluded ? <Legend /> : null}
            </>
          )}
        </>
      )}

      {openTopicId ? (
        <Suspense fallback={null}>
          <TopicLessonModal
            topicId={openTopicId}
            fallbackName={openTopic?.name ?? "Mavzu"}
            contextLabel={skillContext}
            onClose={() => setParam("topic", null)}
            onPractise={launchPractice}
            shortNote={topicNotes?.[openTopicId]}
            sessionLength={skillSessionLength}
          />
        </Suspense>
      ) : null}

      <Suspense fallback={null}>
        {isSubjectModalOpen ? (
          <StudentSubjectManagerModal isOpen={isSubjectModalOpen} onClose={() => setIsSubjectModalOpen(false)} />
        ) : null}
      </Suspense>
    </div>
  );
}

function Header() {
  return (
    <header>
      <h1 className="text-[26px] font-semibold text-brand-900 dark:text-white sm:text-[30px]">Darslar</h1>
      <p className="mt-1 hidden text-sm text-gray-500 dark:text-gray-400 sm:block">
        Har bir fan bo‘yicha bo‘lim va mavzular ketma-ketligi. Mavzuni bosing — darsni o‘qing yoki darrov mashq
        qiling.
      </p>
    </header>
  );
}

function CourseChallengeCard({ onOpen }: { onOpen: () => void }) {
  return (
    <>
      <button
        type="button"
        onClick={onOpen}
        className="neu-raised active:neu-inset flex min-w-0 items-center gap-3.5 rounded-[24px] border-2 border-warning-500 px-4 py-3.5 text-left dark:bg-warning-500/10 sm:hidden"
      >
        <Sun className="h-7 w-7 shrink-0 text-warning-500" aria-hidden="true" />
        <span className="min-w-0 flex-1">
          <span className="font-display block text-[15px] font-semibold text-brand-900 dark:text-white">
            O‘zingizga ishonasizmi?
          </span>
          <span className="block text-[13px] text-warning-900 dark:text-warning-300">
            Kurs sinovi, {COURSE_CHALLENGE_QUESTIONS} ta savol
          </span>
        </span>
        <ChevronRight className="h-5 w-5 shrink-0 text-brand-900 dark:text-white" aria-hidden="true" />
      </button>

      <section className="neu-raised hidden flex-col gap-3 rounded-[28px] border-2 border-warning-500 p-[22px] dark:bg-warning-500/10 sm:flex">
        <span className="flex items-center gap-2.5 text-sm font-semibold text-warning-900 dark:text-warning-300">
          <Sun className="h-6 w-6 text-warning-500" aria-hidden="true" /> Kurs sinovi
        </span>
        <h2 className="text-[19px] font-semibold leading-tight text-brand-900 dark:text-white">O‘zingizga ishonasizmi?</h2>
        <p className="text-sm leading-6 text-warning-900 dark:text-warning-200">
          Fanning barcha mavzularidan {COURSE_CHALLENGE_QUESTIONS} ta savol — kursga tayyorligingizni tezda tekshiring.
        </p>
        <button
          type="button"
          onClick={onOpen}
          className="neu-primary-shadow mt-auto inline-flex h-11 items-center justify-center rounded-xl bg-brand-900 px-4 text-[15px] font-semibold text-white transition-colors hover:bg-brand-800 dark:bg-brand-500 dark:hover:bg-brand-600"
        >
          Kurs sinovini boshlash
        </button>
      </section>
    </>
  );
}

function LevelBar({ unitName, stats }: { unitName: string; stats: ReturnType<typeof unitMastery> }) {
  return (
    <span
      role="progressbar"
      aria-valuenow={stats.percent}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-label={`${unitName}: ${stats.settled}/${stats.total} mavzu mustahkam`}
      className="neu-inset-sm flex h-2.5 w-full overflow-hidden rounded-full dark:bg-gray-800"
    >
      {LEVEL_ORDER.map((level) => {
        const count = stats.counts[level];
        if (count === 0 || level === "untouched") return null;
        const fill =
          level === "mastered"
            ? "bg-brand-900 dark:bg-brand-400"
            : level === "strong"
              ? "bg-success-500"
              : level === "learning"
                ? "bg-success-200"
                : level === "weak"
                  ? "bg-error-200"
                  : "bg-success-100";
        return <span key={level} className={`block h-full ${fill}`} style={{ width: `${(count / stats.total) * 100}%` }} />;
      })}
    </span>
  );
}

function Legend() {
  return (
    <ul className="flex flex-wrap gap-x-4 gap-y-2" aria-label="O‘zlashtirish darajalari">
      {LEGEND_ORDER.map((level) => (
        <li key={level} className="inline-flex items-center gap-1.5 text-xs text-gray-500 dark:text-gray-400">
          <MasteryTile level={level} size="xs" />
          {MASTERY_STYLES[level].label}
        </li>
      ))}
    </ul>
  );
}

interface UnitViewProps {
  unit: CurriculumUnit;
  units: CurriculumUnit[];
  subjectName: string;
  masteryIncluded: boolean;
  groups: ResolvedGroup[] | null;
  closedGroups: Record<string, boolean>;
  onToggleGroup: (key: string, defaultOpen: boolean) => void;
  recommendedTopicId: string | null;
  statsFor: (unit: CurriculumUnit) => ReturnType<typeof unitMastery> & { isNew: boolean };
  isMenuOpen: boolean;
  onMenuToggle: () => void;
  onSelectUnit: (unitId: string) => void;
  onBack: () => void;
  onOpenTopic: (topic: CurriculumTopic) => void;
  onPractise: (topic: CurriculumTopic) => void;
  onStartUnitTest?: () => void;
  onStartGroupTest?: (groupId: string) => void;
  canTestGroup: (groupId: string) => boolean;
}

function UnitView({
  unit,
  units,
  subjectName,
  masteryIncluded,
  groups,
  closedGroups,
  onToggleGroup,
  recommendedTopicId,
  statsFor,
  isMenuOpen,
  onMenuToggle,
  onSelectUnit,
  onBack,
  onOpenTopic,
  onPractise,
  onStartUnitTest,
  onStartGroupTest,
  canTestGroup,
}: UnitViewProps) {
  const stats = statsFor(unit);
  const hasMenu = units.length > 1;

  return (
    <>
      <nav aria-label="Yo‘l" className="hidden items-center gap-2 text-[15px] font-semibold text-brand-500 dark:text-brand-400 sm:flex">
        <button type="button" onClick={onBack} className="hover:underline">
          Darslar
        </button>
        <span className="text-gray-400" aria-hidden="true">
          /
        </span>
        <button type="button" onClick={onBack} className="hover:underline">
          {subjectName}
        </button>
      </nav>

      <div className="flex items-center justify-between gap-4">
        <div className="relative flex min-w-0 items-center gap-2 sm:gap-3">
          <button
            type="button"
            onClick={onBack}
            aria-label="Bo‘limlarga qaytish"
            className="neu-raised-sm active:neu-inset-sm inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-gray-900 hover:text-brand-600 dark:bg-transparent dark:text-white dark:hover:bg-white/[0.04] sm:hidden"
          >
            <ChevronLeft className="h-5 w-5" aria-hidden="true" />
          </button>
          <h1 className="min-w-0 truncate text-[22px] font-semibold text-brand-900 dark:text-white sm:text-[40px]">
            {unit.name}
          </h1>
          {hasMenu ? (
            <button
              type="button"
              onClick={onMenuToggle}
              aria-expanded={isMenuOpen}
              aria-haspopup="listbox"
              aria-label="Boshqa bo‘limni tanlash"
              className={`inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] focus-visible:outline-2 focus-visible:outline-brand-500 dark:border-[1.5px] dark:border-gray-700 dark:bg-gray-900 dark:text-white ${
              isMenuOpen ? "neu-inset-sm text-brand-500" : "neu-raised-sm text-gray-900 hover:text-brand-600 active:neu-inset-sm"
            }`}
            >
              <ChevronDown className={`h-4 w-4 transition-transform ${isMenuOpen ? "rotate-180" : ""}`} aria-hidden="true" />
            </button>
          ) : null}

          {hasMenu && isMenuOpen ? (
            <>
              <div className="fixed inset-0 z-20" onClick={onMenuToggle} aria-hidden="true" />
              <ul
                role="listbox"
                aria-label="Bo‘limlar"
                className="neu-raised absolute left-0 top-full z-30 mt-3 max-h-[70vh] w-[436px] max-w-[calc(100vw-2rem)] space-y-1 overflow-y-auto rounded-[24px] p-3 dark:border dark:border-gray-800 dark:bg-gray-900"
              >
                {units.map((option) => {
                  const optionStats = statsFor(option);
                  const isActive = option.id === unit.id;
                  return (
                    <li key={option.id} role="option" aria-selected={isActive}>
                      <button
                        type="button"
                        onClick={() => onSelectUnit(option.id)}
                        className={`flex w-full items-center justify-between gap-3 rounded-xl px-3.5 py-2.5 text-left transition-colors ${
                          isActive ? "neu-inset-sm dark:bg-brand-500/15" : "hover:bg-gray-900/[0.04] dark:hover:bg-white/[0.04]"
                        }`}
                      >
                        <span className="min-w-0 flex-1">
                          <span
                            className={`block truncate text-base font-semibold dark:text-white ${
                              isActive ? "text-brand-500" : "text-gray-900"
                            }`}
                          >
                            {option.name}
                          </span>
                          {masteryIncluded && option.topics.length > 0 && option.topics.length <= MAX_MASTERY_SQUARES ? (
                            <MasteryMosaic
                              items={mosaicItems(option.topics)}
                              size="xs"
                              className="mt-1.5"
                              label={`${optionStats.settled}/${optionStats.total} mavzu mustahkam`}
                            />
                          ) : null}
                        </span>
                        {masteryIncluded ? (
                          <span className="shrink-0 text-sm font-bold text-brand-900 dark:text-white">
                            {optionStats.isNew ? "yangi" : `${optionStats.percent}%`}
                          </span>
                        ) : null}
                      </button>
                    </li>
                  );
                })}
              </ul>
            </>
          ) : null}
        </div>

        {onStartUnitTest ? (
          <button
            type="button"
            onClick={onStartUnitTest}
            className="neu-primary-shadow hidden h-[46px] shrink-0 items-center rounded-xl bg-brand-500 px-[18px] text-[15px] font-semibold text-white transition-colors hover:bg-brand-600 sm:inline-flex"
          >
            Bo‘lim testi
          </button>
        ) : null}
      </div>

      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between sm:neu-raised sm:rounded-[24px] sm:px-[22px] sm:py-4 sm:dark:bg-white/[0.03]">
        {masteryIncluded && unit.topics.length > 0 ? (
          unit.topics.length <= MAX_MASTERY_SQUARES ? (
            <MasteryMosaic
              items={mosaicItems(unit.topics)}
              size="md"
              label={`${unit.name}: ${stats.settled}/${stats.total} mavzu mustahkam`}
            />
          ) : (
            <span className="w-full max-w-md">
              <LevelBar unitName={unit.name} stats={stats} />
            </span>
          )
        ) : (
          <span />
        )}
        <p className="text-sm text-gray-500 dark:text-gray-400">
          {masteryIncluded
            ? `${stats.total} ko‘nikmadan ${stats.counts.mastered} tasi mukammal, ${stats.counts.strong} tasi mustahkam`
            : `${unit.topicCount} ta ko‘nikma · ${unit.questionCount.toLocaleString("uz-UZ")} ta savol`}
        </p>
      </div>

      {groups ? (
        <div className="grid grid-cols-1 items-start gap-3 sm:gap-[18px] lg:grid-cols-2">
          {groups.map((group, index) => {
            const key = `${unit.id}:${group.id}`;
            const defaultOpen = index < 2;
            return (
              <UnitSection
                key={key}
                id={key}
                title={group.name}
                topics={group.topics}
                isOpen={!(closedGroups[key] ?? !defaultOpen)}
                onToggle={() => onToggleGroup(key, defaultOpen)}
                masteryIncluded={masteryIncluded}
                isFiltered={false}
                recommendedTopicId={recommendedTopicId}
                onOpenTopic={onOpenTopic}
                onPractise={onPractise}
                onStartTest={
                  onStartGroupTest && group.id !== REST_GROUP_ID && canTestGroup(group.id) ? () => onStartGroupTest(group.id) : undefined
                }
              />
            );
          })}
        </div>
      ) : (
        <UnitSection
          id={unit.id}
          title="Ko‘nikmalar"
          topics={unit.topics}
          masteryIncluded={masteryIncluded}
          isFiltered={false}
          recommendedTopicId={recommendedTopicId}
          onOpenTopic={onOpenTopic}
          onPractise={onPractise}
        />
      )}

      {onStartUnitTest ? (
        <button
          type="button"
          onClick={onStartUnitTest}
          className="neu-primary-shadow flex h-[52px] w-full items-center justify-center rounded-2xl bg-brand-500 text-base font-semibold text-white transition-colors hover:bg-brand-600 sm:hidden"
        >
          Bo‘lim testi
        </button>
      ) : null}
    </>
  );
}
