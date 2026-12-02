import { useCallback, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router";
import {
  AlertCircle,
  AlertTriangle,
  Check,
  ChevronLeft,
  ChevronRight,
  ImageOff,
  KeyRound,
  Pencil,
  RefreshCw,
  Wrench,
  X,
} from "lucide-react";
import { QuestionStem } from "../../components/QuestionStem";
import { MathText } from "../../components/MathText";
import { ApiError } from "../../lib/api";
import {
  assetUrl,
  fetchPaper,
  fetchPapers,
  importedErrorMessage,
  patchQuestion,
  setQuestionImage,
  type ImportedPaper,
  type ImportedPapersResponse,
  type ImportedQuestion,
  type ImportedOption,
  type ReviewState,
} from "./importedQuestionsApi";

const STATE_LABEL: Record<ReviewState, string> = {
  pending: "Ko‘rilmagan",
  approved: "Tasdiqlangan",
  rejected: "Rad etilgan",
};

const STATE_DOT: Record<ReviewState, string> = {
  pending: "bg-gray-300 dark:bg-gray-700",
  approved: "bg-success-500",
  rejected: "bg-error-500",
};

const errorText = (err: unknown) =>
  err instanceof ApiError ? importedErrorMessage(err.code) : "Tarmoq xatosi. Qayta urinib ko‘ring.";

function ProgressBar({ value, max }: { value: number; max: number }) {
  const percent = max > 0 ? Math.round((value / max) * 100) : 0;
  return (
    <div className="h-2 w-full overflow-hidden rounded-full bg-gray-100 dark:bg-gray-800">
      <div className="h-full rounded-full bg-brand-500 transition-all" style={{ width: `${percent}%` }} />
    </div>
  );
}

function Badge({ tone, children }: { tone: "neutral" | "brand" | "warning" | "error" | "success"; children: React.ReactNode }) {
  const tones = {
    neutral: "border-gray-200 text-gray-600 dark:border-gray-700 dark:text-gray-300",
    brand: "border-brand-200 bg-brand-50 text-brand-600 dark:border-brand-500/30 dark:bg-brand-500/10 dark:text-brand-300",
    warning: "border-warning-200 bg-warning-50 text-warning-700 dark:border-warning-500/30 dark:bg-warning-500/10 dark:text-warning-300",
    error: "border-error-200 bg-error-50 text-error-600 dark:border-error-500/30 dark:bg-error-500/10 dark:text-error-300",
    success: "border-success-200 bg-success-50 text-success-700 dark:border-success-500/30 dark:bg-success-500/10 dark:text-success-300",
  } as const;
  return (
    <span className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-[11px] font-bold ${tones[tone]}`}>
      {children}
    </span>
  );
}

/** Exactly what a student's client would render: the same components, over the
 *  same text. Raw `$$…$$` on this screen means a student would see it too. */
function StudentPreview({ question }: { question: ImportedQuestion }) {
  return (
    <div className="space-y-4">
      <QuestionStem text={question.questionText} className="text-base text-gray-900 dark:text-white" />
      {question.options && question.options.length > 0 ? (
        <ul className="space-y-2">
          {question.options.map((option) => (
            <li
              key={option.id}
              className="flex items-start gap-3 rounded-xl border border-gray-200 p-3 text-sm text-gray-800 dark:border-gray-800 dark:text-gray-100"
            >
              <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-gray-100 text-xs font-bold text-gray-600 dark:bg-gray-800 dark:text-gray-300">
                {option.id}
              </span>
              <MathText text={option.text} />
            </li>
          ))}
        </ul>
      ) : null}
      {question.subParts && question.subParts.length > 0 ? (
        <ol className="space-y-2">
          {question.subParts.map((part) => (
            <li
              key={part.label}
              className="flex items-start gap-3 rounded-xl border border-gray-200 p-3 text-sm text-gray-800 dark:border-gray-800 dark:text-gray-100"
            >
              <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-gray-100 text-xs font-bold text-gray-600 dark:bg-gray-800 dark:text-gray-300">
                {part.label}
              </span>
              <span className="min-w-0">
                <MathText text={part.prompt} />
                {typeof part.points === "number" ? (
                  <span className="ml-2 text-xs font-semibold text-gray-500 dark:text-gray-400">[{part.points} ball]</span>
                ) : null}
              </span>
            </li>
          ))}
        </ol>
      ) : null}
    </div>
  );
}

function DiagramPicker({
  question,
  onChoose,
  isBusy,
}: {
  question: ImportedQuestion;
  onChoose: (file: string | null) => void;
  isBusy: boolean;
}) {
  const [broken, setBroken] = useState<Record<string, boolean>>({});
  const suggested = question.imageAssets[0]?.file ?? null;

  return (
    <section className="rounded-2xl border border-gray-200 bg-white p-4 dark:border-gray-800 dark:bg-white/[0.03]">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-bold text-gray-900 dark:text-white">Diagramma</h3>
        {question.imageUrl ? (
          <button
            type="button"
            disabled={isBusy}
            onClick={() => onChoose(null)}
            className="inline-flex min-h-9 items-center gap-1.5 rounded-xl border border-gray-200 px-3 text-xs font-bold text-gray-700 hover:bg-gray-50 disabled:opacity-40 dark:border-gray-700 dark:text-gray-200 dark:hover:bg-white/[0.04]"
          >
            <ImageOff className="h-3.5 w-3.5" aria-hidden="true" /> Rasmni olib tashlash
          </button>
        ) : null}
      </div>

      {question.imageNote ? (
        <p className="mt-2 text-xs leading-5 text-gray-600 dark:text-gray-300">
          <span className="font-bold">Tavsif:</span> {question.imageNote}
        </p>
      ) : null}

      {question.imageUrl ? (
        <p className="mt-3 flex items-center gap-1.5 text-xs font-bold text-success-600 dark:text-success-400">
          <Check className="h-3.5 w-3.5" aria-hidden="true" /> Rasm biriktirildi va savol matniga joylandi (yuqoridagi
          ko‘rinishda).
        </p>
      ) : (
        <p className="mt-3 text-xs font-semibold text-warning-700 dark:text-warning-300">
          Bu savolga diagramma kerak. Quyidagilardan to‘g‘risini tanlang — bitta sahifada ikkita chizma bo‘lishi mumkin.
        </p>
      )}

      {question.imageAssets.length === 0 ? (
        <p className="mt-3 text-xs text-gray-500 dark:text-gray-400">
          Bu varaqdan chizma ajratib olinmagan — rasmni qo‘lda qo‘shish kerak bo‘ladi.
        </p>
      ) : (
        <div className="mt-3 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {question.imageAssets.map(({ file, page }) => (
            <figure
              key={file}
              className="flex flex-col gap-2 rounded-xl border border-gray-200 p-2 dark:border-gray-800"
            >
              {broken[file] ? (
                <div className="flex h-28 items-center justify-center rounded-lg bg-gray-50 px-2 text-center text-[11px] font-semibold text-gray-500 dark:bg-gray-900 dark:text-gray-400">
                  Fayl bu serverda yo‘q
                </div>
              ) : (
                <img
                  src={assetUrl(file)}
                  alt={file}
                  loading="lazy"
                  onError={() => setBroken((current) => ({ ...current, [file]: true }))}
                  className="h-28 w-full rounded-lg bg-white object-contain"
                />
              )}
              <figcaption className="flex items-center justify-between gap-2 text-[11px] text-gray-500 dark:text-gray-400">
                <span>{page ? `${page}-sahifa` : "sahifa noma’lum"}</span>
                {file === suggested ? <Badge tone="brand">Tavsiya</Badge> : null}
              </figcaption>
              <button
                type="button"
                disabled={isBusy || broken[file]}
                onClick={() => onChoose(file)}
                className="inline-flex min-h-9 items-center justify-center rounded-xl bg-brand-500 px-3 text-xs font-bold text-white hover:bg-brand-600 disabled:opacity-40"
              >
                Shu rasmni tanlash
              </button>
            </figure>
          ))}
        </div>
      )}
    </section>
  );
}

function EditPanel({
  question,
  isBusy,
  onCancel,
  onSave,
}: {
  question: ImportedQuestion;
  isBusy: boolean;
  onCancel: () => void;
  onSave: (patch: { questionText: string; options?: ImportedOption[]; points?: number }) => void;
}) {
  const [text, setText] = useState(question.questionText);
  const [options, setOptions] = useState<ImportedOption[]>(question.options ?? []);
  const [points, setPoints] = useState(question.points === null ? "" : String(question.points));

  return (
    <section className="space-y-3 rounded-2xl border border-brand-200 bg-brand-50/40 p-4 dark:border-brand-500/30 dark:bg-brand-500/[0.06]">
      <label className="block">
        <span className="text-xs font-bold text-gray-700 dark:text-gray-200">Savol matni</span>
        <textarea
          value={text}
          onChange={(event) => setText(event.target.value)}
          rows={5}
          className="mt-1 w-full rounded-xl border border-gray-200 bg-white p-3 font-mono text-xs text-gray-900 focus:border-brand-400 focus:outline-none dark:border-gray-800 dark:bg-gray-900 dark:text-white"
        />
      </label>

      {options.map((option, index) => (
        <label key={option.id} className="block">
          <span className="text-xs font-bold text-gray-700 dark:text-gray-200">{option.id} varianti</span>
          <input
            type="text"
            value={option.text}
            onChange={(event) =>
              setOptions((current) =>
                current.map((item, i) => (i === index ? { ...item, text: event.target.value } : item)),
              )
            }
            className="mt-1 h-11 w-full rounded-xl border border-gray-200 bg-white px-3 font-mono text-xs text-gray-900 focus:border-brand-400 focus:outline-none dark:border-gray-800 dark:bg-gray-900 dark:text-white"
          />
        </label>
      ))}

      <label className="block max-w-40">
        <span className="text-xs font-bold text-gray-700 dark:text-gray-200">Ball</span>
        <input
          type="number"
          step="0.1"
          min="0.1"
          value={points}
          onChange={(event) => setPoints(event.target.value)}
          className="mt-1 h-11 w-full rounded-xl border border-gray-200 bg-white px-3 text-sm text-gray-900 focus:border-brand-400 focus:outline-none dark:border-gray-800 dark:bg-gray-900 dark:text-white"
        />
      </label>

      <div className="flex gap-2">
        <button
          type="button"
          disabled={isBusy}
          onClick={() => {
            const parsed = Number(points);
            onSave({
              questionText: text,
              options: options.length > 0 ? options : undefined,
              points: Number.isFinite(parsed) && parsed > 0 ? parsed : undefined,
            });
          }}
          className="inline-flex min-h-10 items-center gap-1.5 rounded-xl bg-brand-500 px-4 text-xs font-bold text-white hover:bg-brand-600 disabled:opacity-40"
        >
          Saqlash
        </button>
        <button
          type="button"
          onClick={onCancel}
          className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-gray-200 px-4 text-xs font-bold text-gray-700 hover:bg-gray-50 dark:border-gray-700 dark:text-gray-200 dark:hover:bg-white/[0.04]"
        >
          Bekor qilish
        </button>
      </div>
    </section>
  );
}

export default function QuestionsReviewPage() {
  const [params, setParams] = useSearchParams();

  const [papers, setPapers] = useState<ImportedPapersResponse | null>(null);
  const [questions, setQuestions] = useState<ImportedQuestion[]>([]);
  const [isLoadingPapers, setIsLoadingPapers] = useState(true);
  const [isLoadingPaper, setIsLoadingPaper] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [isBusy, setIsBusy] = useState(false);
  const [isEditing, setIsEditing] = useState(false);
  const [note, setNote] = useState("");

  const sourceFile = params.get("paper");
  const questionNumber = Number(params.get("q") ?? "1");

  const setParam = useCallback(
    (next: Record<string, string | null>) => {
      const merged = new URLSearchParams(params);
      for (const [key, value] of Object.entries(next)) {
        if (value === null) merged.delete(key);
        else merged.set(key, value);
      }
      setParams(merged, { replace: true });
    },
    [params, setParams],
  );

  useEffect(() => {
    let cancelled = false;
    setIsLoadingPapers(true);
    fetchPapers()
      .then((res) => {
        if (cancelled) return;
        setPapers(res);
        setLoadError(null);
      })
      .catch((err) => {
        if (!cancelled) setLoadError(errorText(err));
      })
      .finally(() => {
        if (!cancelled) setIsLoadingPapers(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!sourceFile) {
      setQuestions([]);
      return;
    }
    let cancelled = false;
    setIsLoadingPaper(true);
    setLoadError(null);
    fetchPaper(sourceFile)
      .then((res) => {
        if (!cancelled) setQuestions(res.items);
      })
      .catch((err) => {
        if (!cancelled) {
          setQuestions([]);
          setLoadError(errorText(err));
        }
      })
      .finally(() => {
        if (!cancelled) setIsLoadingPaper(false);
      });
    return () => {
      cancelled = true;
    };
  }, [sourceFile]);

  const current = useMemo(
    () => questions.find((item) => item.questionNumber === questionNumber) ?? questions[0] ?? null,
    [questions, questionNumber],
  );

  useEffect(() => {
    setNote(current?.reviewNote ?? "");
    setIsEditing(false);
    setActionError(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- reset only when switching question; re-running on reviewNote would wipe the editor after every save
  }, [current?.id]);

  const applyUpdate = useCallback((updated: ImportedQuestion) => {
    setQuestions((rows) => {
      const previous = rows.find((row) => row.id === updated.id);
      if (previous && previous.reviewState !== updated.reviewState) {
        // The overall progress is a projection of these rows, so it is adjusted
        // here rather than re-fetching all 2,295 counts after every decision.
        setPapers((state) =>
          state
            ? {
                items: state.items.map((paper) =>
                  paper.sourceFile === updated.sourceFile
                    ? {
                        ...paper,
                        [previous.reviewState]: paper[previous.reviewState] - 1,
                        [updated.reviewState]: paper[updated.reviewState] + 1,
                      }
                    : paper,
                ),
                totals: {
                  ...state.totals,
                  [previous.reviewState]: state.totals[previous.reviewState] - 1,
                  [updated.reviewState]: state.totals[updated.reviewState] + 1,
                },
              }
            : state,
        );
      }
      return rows.map((row) => (row.id === updated.id ? updated : row));
    });
  }, []);

  const run = useCallback(
    async (task: () => Promise<ImportedQuestion>) => {
      setIsBusy(true);
      setActionError(null);
      try {
        applyUpdate(await task());
      } catch (err) {
        setActionError(errorText(err));
      } finally {
        setIsBusy(false);
      }
    },
    [applyUpdate],
  );

  const goTo = (number: number) => setParam({ q: String(number) });

  const decide = (state: ReviewState) => {
    if (!current) return;
    void run(async () => {
      const updated = await patchQuestion(current.id, { reviewState: state, reviewNote: note });
      const next = questions.find((item) => item.questionNumber > current.questionNumber);
      if (state !== "pending" && next) goTo(next.questionNumber);
      return updated;
    });
  };

  const paperProgress = useMemo(() => {
    const counts = { approved: 0, rejected: 0, pending: 0 };
    for (const item of questions) counts[item.reviewState] += 1;
    return counts;
  }, [questions]);

  const selectedPaper: ImportedPaper | undefined = papers?.items.find((item) => item.sourceFile === sourceFile);

  return (
    <div className="mx-auto w-full max-w-[1480px] animate-fade-in space-y-5 pb-10">
      <header className="rounded-2xl border border-gray-200 bg-white p-5 dark:border-gray-800 dark:bg-white/[0.03]">
        <h1 className="text-xl font-bold text-gray-900 dark:text-white">Import qilingan savollarni ko‘rib chiqish</h1>
        <p className="mt-1 text-sm text-gray-600 dark:text-gray-300">
          Har bir savol o‘quvchi ko‘radigan ko‘rinishda chiqadi. Tasdiqlanmagan savol bazaga o‘tmaydi.
        </p>
        {papers ? (
          <div className="mt-4 space-y-2">
            <ProgressBar value={papers.totals.approved + papers.totals.rejected} max={papers.totals.total} />
            <p className="text-xs font-semibold text-gray-600 dark:text-gray-300">
              {papers.totals.approved} tasdiqlangan · {papers.totals.rejected} rad etilgan ·{" "}
              {papers.totals.pending} ko‘rilmagan · jami {papers.totals.total}
            </p>
          </div>
        ) : null}
      </header>

      {loadError ? (
        <div className="rounded-2xl border border-gray-200 bg-white p-8 text-center dark:border-gray-800 dark:bg-gray-900">
          <AlertCircle className="mx-auto h-6 w-6 text-error-500" aria-hidden="true" />
          <p role="alert" className="mt-2 text-sm font-bold text-gray-800 dark:text-white">
            {loadError}
          </p>
        </div>
      ) : null}

      <section className="rounded-2xl border border-gray-200 bg-white p-4 dark:border-gray-800 dark:bg-white/[0.03]">
        <label className="block">
          <span className="text-xs font-bold text-gray-700 dark:text-gray-200">Varaq</span>
          <select
            value={sourceFile ?? ""}
            disabled={isLoadingPapers}
            onChange={(event) => setParam({ paper: event.target.value || null, q: "1" })}
            className="mt-1 h-11 w-full max-w-lg rounded-xl border border-gray-200 bg-white px-3 text-sm text-gray-900 focus:border-brand-400 focus:outline-none dark:border-gray-800 dark:bg-gray-900 dark:text-white"
          >
            <option value="">{isLoadingPapers ? "Yuklanmoqda…" : "Varaqni tanlang"}</option>
            {papers?.items.map((paper) => (
              <option key={paper.sourceFile} value={paper.sourceFile}>
                MOCK {paper.mockNumber} — {paper.approved}/{paper.total} tasdiqlangan
                {paper.rejected > 0 ? `, ${paper.rejected} rad etilgan` : ""}
              </option>
            ))}
          </select>
        </label>

        {selectedPaper ? (
          <p className="mt-2 text-xs text-gray-500 dark:text-gray-400">
            Fayl: <code className="font-mono">{selectedPaper.sourceFile}</code> · bu sessiyada{" "}
            {paperProgress.approved} tasdiqlangan, {paperProgress.rejected} rad etilgan,{" "}
            {paperProgress.pending} ko‘rilmagan.
          </p>
        ) : null}

        {questions.length > 0 ? (
          <div className="mt-4 flex flex-wrap gap-1.5">
            {questions.map((item) => {
              const isCurrent = current?.id === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => goTo(item.questionNumber)}
                  aria-current={isCurrent}
                  title={`${item.questionNumber}. ${STATE_LABEL[item.reviewState]}`}
                  className={`relative flex h-9 w-9 items-center justify-center rounded-lg border text-xs font-bold transition ${
                    isCurrent
                      ? "border-brand-500 bg-brand-500 text-white"
                      : "border-gray-200 text-gray-700 hover:bg-gray-50 dark:border-gray-700 dark:text-gray-200 dark:hover:bg-white/[0.04]"
                  }`}
                >
                  {item.questionNumber}
                  <span
                    className={`absolute -right-0.5 -top-0.5 h-2 w-2 rounded-full ${STATE_DOT[item.reviewState]}`}
                    aria-hidden="true"
                  />
                  {item.repaired ? (
                    <span className="absolute -bottom-0.5 -left-0.5 h-2 w-2 rounded-full bg-warning-500" aria-hidden="true" />
                  ) : null}
                </button>
              );
            })}
          </div>
        ) : null}
      </section>

      {isLoadingPaper ? (
        <div className="h-64 animate-pulse rounded-2xl border border-gray-200 bg-white dark:border-gray-800 dark:bg-white/[0.03]" />
      ) : !current ? (
        <p className="rounded-2xl border border-gray-200 bg-white p-8 text-center text-sm text-gray-500 dark:border-gray-800 dark:bg-gray-900 dark:text-gray-400">
          Varaqni tanlang.
        </p>
      ) : (
        <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_minmax(0,380px)]">
          <div className="space-y-4">
            <section className="rounded-2xl border border-gray-200 bg-white p-5 dark:border-gray-800 dark:bg-white/[0.03]">
              <div className="flex flex-wrap items-center gap-2">
                <Badge tone="neutral">{current.questionNumber}-savol</Badge>
                <Badge tone="neutral">{current.isOpenQuestion ? "Ochiq savol" : "Test"}</Badge>
                {current.points !== null ? <Badge tone="neutral">{current.points} ball</Badge> : null}
                {current.groupId ? <Badge tone="neutral">Moslashtirish bloki {current.groupId}</Badge> : null}
                <Badge tone={current.reviewState === "approved" ? "success" : current.reviewState === "rejected" ? "error" : "neutral"}>
                  {STATE_LABEL[current.reviewState]}
                </Badge>
                <button
                  type="button"
                  onClick={() => setIsEditing((value) => !value)}
                  className="ml-auto inline-flex min-h-9 items-center gap-1.5 rounded-xl border border-gray-200 px-3 text-xs font-bold text-gray-700 hover:bg-gray-50 dark:border-gray-700 dark:text-gray-200 dark:hover:bg-white/[0.04]"
                >
                  <Pencil className="h-3.5 w-3.5" aria-hidden="true" /> {isEditing ? "Ko‘rinish" : "Tahrirlash"}
                </button>
              </div>

              {current.repaired ? (
                <div className="mt-4 flex items-start gap-2 rounded-xl border border-warning-200 bg-warning-50 p-3 dark:border-warning-500/30 dark:bg-warning-500/10">
                  <Wrench className="mt-0.5 h-4 w-4 shrink-0 text-warning-600 dark:text-warning-400" aria-hidden="true" />
                  <div>
                    <p className="text-xs font-bold text-warning-700 dark:text-warning-300">
                      Bu savol tahrir qilingan — inson tekshiruvi kerak.
                    </p>
                    <p className="mt-1 text-xs leading-5 text-warning-700 dark:text-warning-300">{current.repairNote}</p>
                  </div>
                </div>
              ) : null}

              <div className="mt-4">
                <StudentPreview question={current} />
              </div>
            </section>

            {isEditing ? (
              <EditPanel
                question={current}
                isBusy={isBusy}
                onCancel={() => setIsEditing(false)}
                onSave={(patch) =>
                  void run(async () => {
                    const updated = await patchQuestion(current.id, patch);
                    setIsEditing(false);
                    return updated;
                  })
                }
              />
            ) : null}

            {current.needsImage || current.imageUrl ? (
              <DiagramPicker
                question={current}
                isBusy={isBusy}
                onChoose={(file) => void run(() => setQuestionImage(current.id, file))}
              />
            ) : null}
          </div>

          <aside className="space-y-4">
            <section className="rounded-2xl border border-gray-200 bg-white p-4 dark:border-gray-800 dark:bg-white/[0.03]">
              <h3 className="flex items-center gap-1.5 text-sm font-bold text-gray-900 dark:text-white">
                <KeyRound className="h-4 w-4" aria-hidden="true" /> Nashr holati
              </h3>
              {current.promotedQuestionId ? (
                <p className="mt-2 text-xs font-semibold text-success-600 dark:text-success-400">
                  Bazaga o‘tkazilgan: <code className="font-mono">{current.promotedQuestionId}</code>
                </p>
              ) : (
                <ul className="mt-2 space-y-2 text-xs text-gray-600 dark:text-gray-300">
                  <li className="flex items-start gap-2">
                    <X className="mt-0.5 h-3.5 w-3.5 shrink-0 text-error-500" aria-hidden="true" />
                    <span>
                      To‘g‘ri javob kaliti yo‘q ({current.answerStatus}). Kalitsiz savol o‘quvchiga chiqarilmaydi —
                      nashr funksiyasi uni rad etadi.
                    </span>
                  </li>
                  <li className="flex items-start gap-2">
                    {current.topicId ? (
                      <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-success-500" aria-hidden="true" />
                    ) : (
                      <X className="mt-0.5 h-3.5 w-3.5 shrink-0 text-error-500" aria-hidden="true" />
                    )}
                    <span>{current.topicId ? `Mavzu: ${current.topicId}` : "Mavzu biriktirilmagan."}</span>
                  </li>
                </ul>
              )}
              {!current.isOpenQuestion && (current.options?.length ?? 0) > 4 ? (
                <p className="mt-3 flex items-start gap-2 rounded-xl border border-warning-200 bg-warning-50 p-2.5 text-[11px] font-semibold leading-5 text-warning-700 dark:border-warning-500/30 dark:bg-warning-500/10 dark:text-warning-300">
                  <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>
                    {current.options?.length} ta variant. Baza kaliti faqat A-D ni qabul qiladi, shuning uchun E/F
                    javobli savol hozir nashr qilinmaydi.
                  </span>
                </p>
              ) : null}
            </section>

            <section className="rounded-2xl border border-gray-200 bg-white p-4 dark:border-gray-800 dark:bg-white/[0.03]">
              <h3 className="text-sm font-bold text-gray-900 dark:text-white">Qaror</h3>
              <label className="mt-2 block">
                <span className="sr-only">Izoh</span>
                <textarea
                  value={note}
                  onChange={(event) => setNote(event.target.value)}
                  rows={3}
                  placeholder="Izoh (ixtiyoriy)"
                  className="w-full rounded-xl border border-gray-200 bg-white p-3 text-xs text-gray-900 placeholder:text-gray-400 focus:border-brand-400 focus:outline-none dark:border-gray-800 dark:bg-gray-900 dark:text-white"
                />
              </label>
              <div className="mt-2 flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() => decide("approved")}
                  className="inline-flex min-h-10 flex-1 items-center justify-center gap-1.5 rounded-xl bg-success-500 px-3 text-xs font-bold text-white hover:bg-success-600 disabled:opacity-40"
                >
                  <Check className="h-3.5 w-3.5" aria-hidden="true" /> Tasdiqlash
                </button>
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() => decide("rejected")}
                  className="inline-flex min-h-10 flex-1 items-center justify-center gap-1.5 rounded-xl bg-error-500 px-3 text-xs font-bold text-white hover:bg-error-600 disabled:opacity-40"
                >
                  <X className="h-3.5 w-3.5" aria-hidden="true" /> Rad etish
                </button>
                {current.reviewState !== "pending" ? (
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => decide("pending")}
                    className="inline-flex min-h-10 w-full items-center justify-center gap-1.5 rounded-xl border border-gray-200 px-3 text-xs font-bold text-gray-700 hover:bg-gray-50 disabled:opacity-40 dark:border-gray-700 dark:text-gray-200 dark:hover:bg-white/[0.04]"
                  >
                    <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" /> Qarorni qaytarish
                  </button>
                ) : null}
              </div>
              {actionError ? (
                <p role="alert" className="mt-2 text-xs font-semibold text-error-600 dark:text-error-400">
                  {actionError}
                </p>
              ) : null}

              <div className="mt-4 flex items-center justify-between gap-2">
                <button
                  type="button"
                  disabled={!questions.some((item) => item.questionNumber < current.questionNumber)}
                  onClick={() => {
                    const previous = [...questions]
                      .reverse()
                      .find((item) => item.questionNumber < current.questionNumber);
                    if (previous) goTo(previous.questionNumber);
                  }}
                  className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-gray-200 px-3 text-xs font-bold text-gray-700 hover:bg-gray-50 disabled:opacity-40 dark:border-gray-700 dark:text-gray-200 dark:hover:bg-white/[0.04]"
                >
                  <ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" /> Oldingi
                </button>
                <span className="text-xs font-semibold text-gray-500 dark:text-gray-400">
                  {current.questionNumber} / {questions.length}
                </span>
                <button
                  type="button"
                  disabled={!questions.some((item) => item.questionNumber > current.questionNumber)}
                  onClick={() => {
                    const next = questions.find((item) => item.questionNumber > current.questionNumber);
                    if (next) goTo(next.questionNumber);
                  }}
                  className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-gray-200 px-3 text-xs font-bold text-gray-700 hover:bg-gray-50 disabled:opacity-40 dark:border-gray-700 dark:text-gray-200 dark:hover:bg-white/[0.04]"
                >
                  Keyingi <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>
            </section>
          </aside>
        </div>
      )}
    </div>
  );
}
