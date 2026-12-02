import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { AlertCircle, NotebookPen, RefreshCw, X } from "lucide-react";
import { api, ApiError } from "../../lib/api";
import type { TopicLesson } from "../../types";
import { formatMinutes, masteryHint } from "./mastery";
import { MasterySteps } from "./MasteryMosaic";
import type { SkillWindowExtras } from "./bankTypes";

export interface TopicLessonModalProps extends SkillWindowExtras {
  topicId: string;
  /** Shown while the detail request is still in flight, so the sheet never opens blank. */
  fallbackName: string;
  /** Line above the title, e.g. the unit name. */
  contextLabel?: string;
  onClose: () => void;
  onPractise: (topicId: string) => void;
}

export default function TopicLessonModal({
  topicId,
  fallbackName,
  contextLabel,
  onClose,
  onPractise,
  shortNote,
  sessionLength,
}: TopicLessonModalProps) {
  const [lesson, setLesson] = useState<TopicLesson | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [retryKey, setRetryKey] = useState(0);

  useEffect(() => {
    let cancelled = false;
    setIsLoading(true);
    setError(null);
    api
      .get<TopicLesson>(`/api/curriculum/topics/${encodeURIComponent(topicId)}`)
      .then((res) => {
        if (!cancelled) setLesson(res);
      })
      .catch((err) => {
        if (cancelled) return;
        setLesson(null);
        if (err instanceof ApiError && err.status === 404) {
          setError("Bu mavzu topilmadi. U o‘chirilgan yoki nomi o‘zgargan bo‘lishi mumkin.");
        } else if (err instanceof ApiError && err.status === 401) {
          setError("Darsni ochish uchun Telegram orqali tizimga kiring.");
        } else {
          setError("Darsni yuklab bo‘lmadi. Ulanishni tekshirib, qayta urinib ko‘ring.");
        }
      })
      .finally(() => {
        if (!cancelled) setIsLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [topicId, retryKey]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  const explanation = (lesson?.explanation ?? "").trim();
  const note = (shortNote ?? "").trim();
  const mastery = lesson?.mastery ?? null;
  const hint = masteryHint(mastery);
  const questionCount = lesson?.questionCount ?? 0;
  const canPractise = !isLoading && lesson !== null && questionCount > 0;
  const shownCount = sessionLength && questionCount > 0 ? Math.min(sessionLength, questionCount) : questionCount;

  // Portal straight to <body>: the page root carries `animate-fade-in`, a
  // transform-bearing class, which would otherwise become the containing block
  // for this fixed overlay (same fix as StudentSubjectManagerModal).
  return createPortal(
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-brand-900/50 p-5 backdrop-blur-xs"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={lesson?.name ?? fallbackName}
        className="neu-modal flex max-h-[92vh] w-full max-w-[560px] flex-col overflow-hidden rounded-[24px] dark:border dark:border-gray-800 dark:bg-gray-900 sm:rounded-[28px]"
      >
        <div className="flex items-start justify-between gap-4 px-[22px] pt-[22px] sm:px-8 sm:pt-8">
          <div className="min-w-0">
            {contextLabel ? (
              <p className="truncate text-sm text-gray-500 dark:text-gray-400">{contextLabel}</p>
            ) : null}
            <h2 className="mt-0.5 text-[22px] font-semibold leading-tight text-brand-900 dark:text-white sm:text-[26px]">
              {lesson?.name ?? fallbackName}
            </h2>
            {lesson?.description ? (
              <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">{lesson.description}</p>
            ) : null}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Yopish"
            className="neu-raised-sm active:neu-inset-sm inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-gray-900 transition-colors hover:text-brand-600 focus-visible:outline-2 focus-visible:outline-brand-500 dark:bg-gray-800 dark:text-white dark:hover:bg-gray-700 sm:h-11 sm:w-11"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        <div className="flex-1 space-y-[22px] overflow-y-auto px-[22px] py-[22px] sm:px-8">
          {isLoading ? (
            <div className="animate-pulse space-y-3" aria-hidden="true">
              <div className="grid grid-cols-5 gap-1.5">
                {[0, 1, 2, 3, 4].map((i) => (
                  <div key={i} className="neu-inset-sm h-2.5 rounded-[5px] dark:bg-gray-800" />
                ))}
              </div>
              <div className="neu-inset h-24 rounded-[18px] dark:bg-gray-800" />
            </div>
          ) : error ? (
            <div className="neu-inset rounded-[18px] p-6 text-center dark:bg-white/[0.03]">
              <AlertCircle className="mx-auto h-6 w-6 text-error-500" aria-hidden="true" />
              <p role="alert" className="mt-2 text-sm font-semibold text-gray-800 dark:text-white">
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
          ) : (
            <>
              {mastery ? (
                <div>
                  <MasterySteps level={mastery.level} />
                  <p className="mt-2 text-xs text-gray-500 dark:text-gray-400">
                    {hint}
                    {mastery.timeSpentSeconds > 0 ? ` · ${formatMinutes(mastery.timeSpentSeconds)} sarflangan` : ""}
                  </p>
                </div>
              ) : null}

              {note ? (
                <div className="neu-inset rounded-[18px] px-5 py-[18px] dark:bg-white/[0.03]">
                  <p className="text-sm font-semibold text-gray-500 dark:text-gray-400">Qisqa eslatma</p>
                  <p className="mt-1.5 whitespace-pre-wrap text-base leading-relaxed text-gray-900 dark:text-white">
                    {note}
                  </p>
                </div>
              ) : null}

              {explanation ? (
                <div className="neu-inset rounded-[18px] px-5 py-[18px] dark:bg-white/[0.03]">
                  <p className="text-sm font-semibold text-gray-500 dark:text-gray-400">Dars</p>
                  <article className="whitespace-pre-wrap mt-1.5 text-[15px] leading-7 text-gray-800 dark:text-gray-200">
                    {explanation}
                  </article>
                  {lesson?.explanationUpdatedAt ? (
                    <p className="mt-3 text-xs text-gray-500 dark:text-gray-500">
                      Yangilangan: {new Date(lesson.explanationUpdatedAt).toLocaleDateString("uz-UZ")}
                    </p>
                  ) : null}
                </div>
              ) : !note ? (
                <div className="neu-inset rounded-[18px] px-5 py-[18px] dark:bg-white/[0.03]">
                  <p className="flex items-center gap-2 text-sm font-semibold text-gray-700 dark:text-gray-200">
                    <NotebookPen className="h-4 w-4 text-gray-500" aria-hidden="true" />
                    Bu mavzuning dars matni hali yozilmagan
                  </p>
                  <p className="mt-1 text-[13px] leading-5 text-gray-500 dark:text-gray-400">
                    {questionCount > 0
                      ? "Dars tayyorlanmoqda. Hozircha eng yaxshi yo‘l — shu mavzu savollarini yechib ko‘rish: har bir javobdan keyin to‘g‘ri variant darrov ko‘rsatiladi."
                      : "Dars ham, savollar ham hali qo‘shilmagan. Tez orada shu yerda paydo bo‘ladi."}
                  </p>
                </div>
              ) : null}
            </>
          )}
        </div>

        <div className="space-y-4 px-[22px] pb-[22px] sm:px-8 sm:pb-8">
          {!isLoading && !error && questionCount > 0 ? (
            <p className="flex flex-wrap items-baseline gap-x-6 gap-y-1 text-[15px] text-gray-700 dark:text-gray-300">
              <span>
                <span className="font-display text-xl font-semibold text-brand-900 dark:text-white">{shownCount}</span>{" "}
                ta savol{sessionLength ? "" : " mavzuda"}
              </span>
              <span>Vaqt cheklanmagan</span>
              <span className="hidden sm:inline">Javob darhol tekshiriladi</span>
            </p>
          ) : null}
          <button
            type="button"
            disabled={!canPractise}
            onClick={() => onPractise(topicId)}
            className="neu-primary-shadow flex h-[54px] w-full items-center justify-center rounded-2xl bg-brand-500 px-5 text-[17px] font-semibold text-white transition-colors hover:bg-brand-600 disabled:cursor-not-allowed disabled:neu-inset-sm disabled:text-gray-500 dark:disabled:bg-gray-800 dark:disabled:text-gray-500 sm:h-[58px]"
          >
            Boshlash
          </button>
          {!isLoading && !error && questionCount === 0 ? (
            <p className="text-center text-xs text-gray-500 dark:text-gray-400">
              Bu mavzuda hozircha savol yo‘q — boshqa mavzuni tanlang.
            </p>
          ) : null}
        </div>
      </div>
    </div>,
    document.body,
  );
}
