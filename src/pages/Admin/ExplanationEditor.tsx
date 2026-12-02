import { useCallback, useEffect, useMemo, useState } from "react";
import { AlertCircle, Check, Eye, Loader2, NotebookPen, RefreshCw, RotateCcw, Save, Trash2 } from "lucide-react";
import { ApiError, api } from "../../lib/api";
import {
  CURRICULUM_LIMITS,
  curriculumApi,
  curriculumDraftKey,
  curriculumErrorMessage,
  validateExplanation,
} from "../../lib/curriculumAdmin";
import type { TopicLesson } from "../../types";

/**
 * 722 topics have no lesson, so this is the surface someone will sit in for
 * hours. Three things follow from that and are not negotiable here:
 *
 *  1. Work is never lost silently. Every keystroke is mirrored into
 *     localStorage under `curriculumDraftKey`, so a crashed tab, an accidental reload or
 *     a dead network leaves the text recoverable. The draft is only cleared
 *     once the server has acknowledged the write.
 *  2. Leaving with unsaved text is always an explicit choice — beforeunload
 *     for the browser, and `onDirtyChange` so the page can guard in-app
 *     navigation the same way.
 *  3. The 50,000-character ceiling is visible while typing, not discovered on
 *     submit.
 */

type Draft = { text: string; savedAt: number };

function readDraft(topicId: string): Draft | null {
  try {
    const raw = localStorage.getItem(curriculumDraftKey(topicId));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Draft;
    return typeof parsed?.text === "string" ? parsed : null;
  } catch {
    return null;
  }
}

function writeDraft(topicId: string, text: string): void {
  try {
    localStorage.setItem(curriculumDraftKey(topicId), JSON.stringify({ text, savedAt: Date.now() } satisfies Draft));
  } catch {
    // A full or blocked localStorage must not break typing; the in-memory text
    // is still the source of truth and the unsaved-changes guard still fires.
  }
}

function clearDraft(topicId: string): void {
  try {
    localStorage.removeItem(curriculumDraftKey(topicId));
  } catch {
    /* see writeDraft */
  }
}

const formatCount = (n: number) => n.toLocaleString("uz-UZ");

interface ExplanationEditorProps {
  topicId: string;
  /** Shown in the heading while the lesson body is still loading. */
  fallbackName: string;
  onDirtyChange: (isDirty: boolean) => void;
  /** Fired after a successful save so the tree can refresh its lesson counters. */
  onSaved: () => void;
}

export default function ExplanationEditor({
  topicId,
  fallbackName,
  onDirtyChange,
  onSaved,
}: ExplanationEditorProps) {
  const [lesson, setLesson] = useState<TopicLesson | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [retryKey, setRetryKey] = useState(0);

  const [text, setText] = useState("");
  /** What the server last confirmed. `text !== baseline` is the whole definition of dirty. */
  const [baseline, setBaseline] = useState("");
  const [restoredDraftAt, setRestoredDraftAt] = useState<number | null>(null);

  const [isSaving, setIsSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [savedAt, setSavedAt] = useState<number | null>(null);
  const [isPreview, setIsPreview] = useState(false);

  const isDirty = text !== baseline;
  const overLimit = validateExplanation(text);

  useEffect(() => {
    onDirtyChange(isDirty);
  }, [isDirty, onDirtyChange]);

  // Unmounting must clear the flag, or the page keeps guarding navigation
  // against an editor that is no longer on screen.
  useEffect(() => () => onDirtyChange(false), [onDirtyChange]);

  // Load the lesson, then let any local draft win over it — the draft is by
  // definition newer than what the server holds.
  useEffect(() => {
    let cancelled = false;
    setIsLoading(true);
    setLoadError(null);
    setSaveError(null);
    setSavedAt(null);
    setIsPreview(false);
    api
      .get<TopicLesson>(`/api/curriculum/topics/${encodeURIComponent(topicId)}`)
      .then((res) => {
        if (cancelled) return;
        setLesson(res);
        setBaseline(res.explanation);
        const draft = readDraft(topicId);
        if (draft && draft.text !== res.explanation) {
          setText(draft.text);
          setRestoredDraftAt(draft.savedAt);
        } else {
          if (draft) clearDraft(topicId);
          setText(res.explanation);
          setRestoredDraftAt(null);
        }
      })
      .catch((err) => {
        if (cancelled) return;
        setLesson(null);
        setLoadError(
          err instanceof ApiError && err.status === 404
            ? "Mavzu topilmadi. U o‘chirilgan yoki ID o‘zgargan bo‘lishi mumkin."
            : curriculumErrorMessage(err),
        );
      })
      .finally(() => {
        if (!cancelled) setIsLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [topicId, retryKey]);

  // Mirror to localStorage on a short debounce rather than every keystroke.
  useEffect(() => {
    if (isLoading) return;
    if (!isDirty) {
      clearDraft(topicId);
      return;
    }
    const handle = window.setTimeout(() => writeDraft(topicId, text), 500);
    return () => window.clearTimeout(handle);
  }, [text, isDirty, isLoading, topicId]);

  // The browser's own guard. In-app navigation is guarded by the page through
  // onDirtyChange; this covers reload, tab close and address-bar navigation.
  useEffect(() => {
    if (!isDirty) return;
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [isDirty]);

  const save = useCallback(async () => {
    if (isSaving || !isDirty) return;
    const problem = validateExplanation(text);
    if (problem) {
      setSaveError(problem);
      return;
    }
    setIsSaving(true);
    setSaveError(null);
    try {
      const updated = await curriculumApi.updateTopic(topicId, { explanation: text });
      setBaseline(updated.explanation);
      setText(updated.explanation);
      setLesson((current) =>
        current
          ? { ...current, explanation: updated.explanation, explanationUpdatedAt: updated.explanationUpdatedAt }
          : current,
      );
      clearDraft(topicId);
      setRestoredDraftAt(null);
      setSavedAt(Date.now());
      onSaved();
    } catch (err) {
      // The draft stays on disk on purpose: a failed save is exactly when the
      // text must survive.
      writeDraft(topicId, text);
      setSaveError(curriculumErrorMessage(err));
    } finally {
      setIsSaving(false);
    }
  }, [isDirty, isSaving, onSaved, text, topicId]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "s") {
        event.preventDefault();
        void save();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [save]);

  const counter = useMemo(() => {
    const used = text.length;
    const ratio = used / CURRICULUM_LIMITS.explanationMax;
    const tone =
      used > CURRICULUM_LIMITS.explanationMax
        ? "text-error-600 dark:text-error-400"
        : ratio > 0.9
          ? "text-warning-600 dark:text-warning-400"
          : "text-gray-400 dark:text-gray-500";
    return { used, tone };
  }, [text]);

  if (isLoading) {
    return (
      <div className="flex min-h-[60vh] items-center justify-center rounded-2xl border border-gray-200 bg-white dark:border-gray-800 dark:bg-white/[0.03]">
        <Loader2 className="h-5 w-5 animate-spin text-gray-400" aria-hidden="true" />
        <span className="sr-only" role="status">
          Dars matni yuklanmoqda
        </span>
      </div>
    );
  }

  if (loadError) {
    return (
      <div className="rounded-2xl border border-gray-200 bg-white p-8 text-center dark:border-gray-800 dark:bg-white/[0.03]">
        <AlertCircle className="mx-auto h-6 w-6 text-error-500" aria-hidden="true" />
        <p role="alert" className="mt-2 text-sm font-bold text-gray-800 dark:text-white">
          {loadError}
        </p>
        <button
          type="button"
          onClick={() => setRetryKey((v) => v + 1)}
          className="mx-auto mt-4 inline-flex min-h-11 items-center gap-1.5 rounded-xl bg-brand-500 px-4 text-sm font-bold text-white hover:bg-brand-600"
        >
          <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" /> Qayta urinish
        </button>
      </div>
    );
  }

  return (
    <div className="flex min-h-[60vh] flex-col rounded-2xl border border-gray-200 bg-white dark:border-gray-800 dark:bg-white/[0.03]">
      <header className="flex flex-wrap items-start justify-between gap-3 border-b border-gray-200 p-4 dark:border-gray-800 sm:p-5">
        <div className="min-w-0">
          <h2 className="truncate text-base font-bold text-gray-900 dark:text-white">
            {lesson?.name ?? fallbackName}
          </h2>
          <p className="mt-0.5 font-mono text-xs text-gray-400 dark:text-gray-500">{topicId}</p>
          <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">
            {lesson?.explanationUpdatedAt
              ? `Oxirgi yangilanish: ${new Date(lesson.explanationUpdatedAt).toLocaleString("uz-UZ")}`
              : "Dars matni hali yozilmagan"}
            {lesson ? ` · ${formatCount(lesson.questionCount)} ta savol` : ""}
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setIsPreview((v) => !v)}
            aria-pressed={isPreview}
            className={`inline-flex min-h-10 items-center gap-1.5 rounded-xl border px-3 text-xs font-bold transition-colors ${
              isPreview
                ? "border-brand-500 bg-brand-50 text-brand-700 dark:border-brand-500/40 dark:bg-brand-500/10 dark:text-brand-300"
                : "border-gray-200 text-gray-600 hover:bg-gray-50 dark:border-gray-700 dark:text-gray-300 dark:hover:bg-white/[0.04]"
            }`}
          >
            <Eye className="h-3.5 w-3.5" aria-hidden="true" /> Ko‘rinishi
          </button>
          <button
            type="button"
            onClick={() => void save()}
            disabled={!isDirty || isSaving || overLimit !== null}
            className="inline-flex min-h-10 items-center gap-1.5 rounded-xl bg-brand-500 px-4 text-xs font-bold text-white transition-colors hover:bg-brand-600 disabled:cursor-not-allowed disabled:bg-gray-200 disabled:text-gray-500 dark:disabled:bg-gray-800 dark:disabled:text-gray-500"
          >
            {isSaving ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
            ) : (
              <Save className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            Saqlash
            <kbd className="ml-1 hidden rounded border border-white/30 px-1 text-[10px] font-semibold sm:inline">
              ⌘S
            </kbd>
          </button>
        </div>
      </header>

      {restoredDraftAt ? (
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-warning-200 bg-warning-50 px-4 py-2.5 dark:border-warning-500/30 dark:bg-warning-500/10 sm:px-5">
          <p className="text-xs font-semibold text-warning-700 dark:text-warning-300">
            Saqlanmagan qoralama tiklandi ({new Date(restoredDraftAt).toLocaleString("uz-UZ")}). Saqlamaguningizcha
            serverda eski matn turibdi.
          </p>
          <button
            type="button"
            onClick={() => {
              setText(baseline);
              clearDraft(topicId);
              setRestoredDraftAt(null);
            }}
            className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-warning-300 px-2.5 text-xs font-bold text-warning-800 hover:bg-warning-100 dark:border-warning-500/40 dark:text-warning-200 dark:hover:bg-warning-500/20"
          >
            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" /> Qoralamani tashlash
          </button>
        </div>
      ) : null}

      {saveError ? (
        <p
          role="alert"
          className="border-b border-error-200 bg-error-50 px-4 py-2.5 text-xs font-semibold text-error-700 dark:border-error-500/30 dark:bg-error-500/10 dark:text-error-300 sm:px-5"
        >
          {saveError}
        </p>
      ) : null}

      <div className="flex-1 p-4 sm:p-5">
        {isPreview ? (
          <article className="min-h-[40vh] whitespace-pre-wrap rounded-xl border border-dashed border-gray-300 bg-gray-50 p-4 text-sm leading-7 text-gray-700 dark:border-gray-700 dark:bg-white/[0.02] dark:text-gray-300">
            {text.trim() || "Matn bo‘sh — talabaga «dars matni hali yozilmagan» ko‘rinadi."}
          </article>
        ) : (
          <>
            <label className="sr-only" htmlFor="explanation-body">
              Dars matni
            </label>
            <textarea
              id="explanation-body"
              value={text}
              onChange={(event) => setText(event.target.value)}
              spellCheck={false}
              placeholder="Mavzuni tushuntiring. Talaba buni Darslar bo‘limida shu holicha o‘qiydi — bo‘sh qator xatboshi bo‘lib ko‘rinadi."
              className="min-h-[46vh] w-full resize-y rounded-xl border border-gray-200 bg-white p-4 text-[15px] leading-7 text-gray-900 placeholder:text-gray-400 focus:border-brand-400 focus:outline-none dark:border-gray-800 dark:bg-gray-900 dark:text-white"
            />
          </>
        )}
      </div>

      <footer className="flex flex-wrap items-center justify-between gap-3 border-t border-gray-200 px-4 py-3 dark:border-gray-800 sm:px-5">
        <p className={`text-xs font-semibold ${counter.tone}`} role="status">
          {formatCount(counter.used)} / {formatCount(CURRICULUM_LIMITS.explanationMax)} belgi
          {overLimit ? " · limitdan oshdi" : ""}
        </p>
        <div className="flex items-center gap-3">
          {isDirty ? (
            <span className="inline-flex items-center gap-1.5 text-xs font-bold text-warning-600 dark:text-warning-400">
              <span className="h-1.5 w-1.5 rounded-full bg-warning-500" aria-hidden="true" /> Saqlanmagan o‘zgarish
            </span>
          ) : savedAt ? (
            <span className="inline-flex items-center gap-1.5 text-xs font-bold text-success-600 dark:text-success-400">
              <Check className="h-3.5 w-3.5" aria-hidden="true" /> Saqlandi
            </span>
          ) : (
            <span className="inline-flex items-center gap-1.5 text-xs text-gray-400 dark:text-gray-500">
              <NotebookPen className="h-3.5 w-3.5" aria-hidden="true" /> O‘zgarish yo‘q
            </span>
          )}
          {isDirty ? (
            <button
              type="button"
              onClick={() => {
                setText(baseline);
                clearDraft(topicId);
                setRestoredDraftAt(null);
              }}
              className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-gray-200 px-2.5 text-xs font-semibold text-gray-600 hover:bg-gray-50 dark:border-gray-700 dark:text-gray-300 dark:hover:bg-white/[0.04]"
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" /> Bekor qilish
            </button>
          ) : null}
        </div>
      </footer>
    </div>
  );
}
