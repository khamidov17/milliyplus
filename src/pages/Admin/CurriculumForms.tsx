import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { AlertTriangle, Loader2, X } from "lucide-react";
import {
  CURRICULUM_LIMITS,
  SYNTHETIC_UNIT_ID,
  curriculumErrorMessage,
  suggestTopicId,
  validateDescription,
  validateName,
  validateSortOrder,
  validateTopicId,
} from "../../lib/curriculumAdmin";
import type { CurriculumUnit, SubjectId } from "../../types";

/**
 * Portal to <body>: the page root carries `animate-fade-in`, a transform-bearing
 * class that would otherwise become the containing block for a fixed overlay
 * (same fix as TopicLessonModal and StudentSubjectManagerModal).
 */
function Modal({ title, onClose, children }: { title: string; onClose: () => void; children: React.ReactNode }) {
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  return createPortal(
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-gray-900/60 p-0 backdrop-blur-xs sm:items-center sm:p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className="max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-t-2xl bg-white shadow-theme-xl dark:bg-gray-900 sm:rounded-2xl"
      >
        <header className="flex items-center justify-between border-b border-gray-200 p-4 dark:border-gray-800 sm:p-5">
          <h2 className="text-base font-bold text-gray-900 dark:text-white">{title}</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Yopish"
            className="rounded-lg p-2 text-gray-400 hover:bg-gray-100 hover:text-gray-700 dark:hover:bg-gray-800"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </header>
        {children}
      </div>
    </div>,
    document.body,
  );
}

const fieldClass =
  "h-11 w-full rounded-xl border border-gray-200 bg-white px-3 text-sm text-gray-900 placeholder:text-gray-400 focus:border-brand-400 focus:outline-none dark:border-gray-800 dark:bg-gray-900 dark:text-white";
const areaClass =
  "min-h-24 w-full resize-y rounded-xl border border-gray-200 bg-white p-3 text-sm leading-6 text-gray-900 placeholder:text-gray-400 focus:border-brand-400 focus:outline-none dark:border-gray-800 dark:bg-gray-900 dark:text-white";
const labelClass = "block text-xs font-bold text-gray-700 dark:text-gray-300";
const hintClass = "mt-1 text-[11px] text-gray-400 dark:text-gray-500";
const errClass = "mt-1 text-[11px] font-semibold text-error-600 dark:text-error-400";

function Footer({
  isBusy,
  submitLabel,
  onCancel,
  disabled,
}: {
  isBusy: boolean;
  submitLabel: string;
  onCancel: () => void;
  disabled: boolean;
}) {
  return (
    <div className="flex items-center justify-end gap-2 border-t border-gray-200 p-4 dark:border-gray-800 sm:p-5">
      <button
        type="button"
        onClick={onCancel}
        className="min-h-11 rounded-xl border border-gray-200 px-4 text-sm font-semibold text-gray-600 hover:bg-gray-50 dark:border-gray-700 dark:text-gray-300 dark:hover:bg-white/[0.04]"
      >
        Bekor qilish
      </button>
      <button
        type="submit"
        disabled={isBusy || disabled}
        className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-brand-500 px-5 text-sm font-bold text-white hover:bg-brand-600 disabled:cursor-not-allowed disabled:bg-gray-200 disabled:text-gray-500 dark:disabled:bg-gray-800 dark:disabled:text-gray-500"
      >
        {isBusy ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : null}
        {submitLabel}
      </button>
    </div>
  );
}

// ---------------------------------------------------------------------------

export interface UnitDraft {
  /** null = creating. */
  id: string | null;
  name: string;
  description: string;
  sortOrder: number;
}

export function UnitFormModal({
  draft,
  onClose,
  onSubmit,
}: {
  draft: UnitDraft;
  onClose: () => void;
  onSubmit: (values: { name: string; description: string; sortOrder: number }) => Promise<void>;
}) {
  const [name, setName] = useState(draft.name);
  const [description, setDescription] = useState(draft.description);
  const [sortOrder, setSortOrder] = useState(String(draft.sortOrder));
  const [isBusy, setIsBusy] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);

  const nameError = validateName(name);
  const descriptionError = validateDescription(description);
  const sortOrderError = validateSortOrder(sortOrder);
  const blocked = Boolean(nameError || descriptionError || sortOrderError);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (blocked || isBusy) return;
    setIsBusy(true);
    setServerError(null);
    try {
      await onSubmit({
        name: name.trim(),
        description: description.trim(),
        sortOrder: sortOrder.trim() === "" ? 0 : Number(sortOrder),
      });
    } catch (err) {
      setServerError(curriculumErrorMessage(err));
    } finally {
      setIsBusy(false);
    }
  };

  return (
    <Modal title={draft.id ? "Bo‘limni tahrirlash" : "Yangi bo‘lim"} onClose={onClose}>
      <form onSubmit={submit}>
        <div className="space-y-4 p-4 sm:p-5">
          {serverError ? (
            <p role="alert" className="rounded-xl bg-error-50 p-3 text-xs font-semibold text-error-700 dark:bg-error-500/10 dark:text-error-300">
              {serverError}
            </p>
          ) : null}

          <div>
            <label className={labelClass} htmlFor="unit-name">
              Nom
            </label>
            <input
              id="unit-name"
              className={`${fieldClass} mt-1`}
              value={name}
              onChange={(event) => setName(event.target.value)}
              autoFocus
            />
            <p className={hintClass}>
              {name.trim().length} / {CURRICULUM_LIMITS.nameMax}
            </p>
            {nameError && name !== "" ? <p className={errClass}>{nameError}</p> : null}
          </div>

          <div>
            <label className={labelClass} htmlFor="unit-description">
              Tavsif (ixtiyoriy)
            </label>
            <textarea
              id="unit-description"
              className={`${areaClass} mt-1`}
              value={description}
              onChange={(event) => setDescription(event.target.value)}
            />
            <p className={hintClass}>
              {description.length} / {CURRICULUM_LIMITS.descriptionMax}
            </p>
            {descriptionError ? <p className={errClass}>{descriptionError}</p> : null}
          </div>

          <div>
            <label className={labelClass} htmlFor="unit-sort">
              Tartib raqami
            </label>
            <input
              id="unit-sort"
              type="number"
              className={`${fieldClass} mt-1`}
              value={sortOrder}
              onChange={(event) => setSortOrder(event.target.value)}
            />
            <p className={hintClass}>
              {CURRICULUM_LIMITS.sortOrderMin}–{CURRICULUM_LIMITS.sortOrderMax}. Kichik raqam yuqorida turadi.
            </p>
            {sortOrderError ? <p className={errClass}>{sortOrderError}</p> : null}
          </div>
        </div>
        <Footer isBusy={isBusy} disabled={blocked} submitLabel={draft.id ? "Saqlash" : "Qo‘shish"} onCancel={onClose} />
      </form>
    </Modal>
  );
}

// ---------------------------------------------------------------------------

export interface TopicDraft {
  /** null = creating; the id field is only editable then (it is the FK questions point at). */
  id: string | null;
  name: string;
  description: string;
  iconName: string;
  unitId: string | null;
  sortOrder: number;
}

export function TopicFormModal({
  draft,
  subjectId,
  units,
  onClose,
  onSubmit,
}: {
  draft: TopicDraft;
  subjectId: SubjectId;
  units: CurriculumUnit[];
  onClose: () => void;
  onSubmit: (values: {
    id: string;
    name: string;
    description: string;
    iconName: string;
    unitId: string | null;
    sortOrder: number;
  }) => Promise<void>;
}) {
  const isCreate = draft.id === null;
  const [name, setName] = useState(draft.name);
  const [id, setId] = useState(draft.id ?? "");
  const [idTouched, setIdTouched] = useState(!isCreate);
  const [description, setDescription] = useState(draft.description);
  const [iconName, setIconName] = useState(draft.iconName);
  const [unitId, setUnitId] = useState<string | null>(draft.unitId);
  const [sortOrder, setSortOrder] = useState(String(draft.sortOrder));
  const [isBusy, setIsBusy] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);

  const nameError = validateName(name);
  const idError = isCreate ? validateTopicId(id, subjectId) : null;
  const descriptionError = validateDescription(description);
  const sortOrderError = validateSortOrder(sortOrder);
  const blocked = Boolean(nameError || idError || descriptionError || sortOrderError);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (blocked || isBusy) return;
    setIsBusy(true);
    setServerError(null);
    try {
      await onSubmit({
        id: isCreate ? id.trim() : draft.id!,
        name: name.trim(),
        description: description.trim(),
        iconName: iconName.trim(),
        unitId,
        sortOrder: sortOrder.trim() === "" ? 0 : Number(sortOrder),
      });
    } catch (err) {
      setServerError(curriculumErrorMessage(err));
    } finally {
      setIsBusy(false);
    }
  };

  return (
    <Modal title={isCreate ? "Yangi mavzu" : "Mavzuni tahrirlash"} onClose={onClose}>
      <form onSubmit={submit}>
        <div className="space-y-4 p-4 sm:p-5">
          {serverError ? (
            <p role="alert" className="rounded-xl bg-error-50 p-3 text-xs font-semibold text-error-700 dark:bg-error-500/10 dark:text-error-300">
              {serverError}
            </p>
          ) : null}

          <div>
            <label className={labelClass} htmlFor="topic-name">
              Nom
            </label>
            <input
              id="topic-name"
              className={`${fieldClass} mt-1`}
              value={name}
              onChange={(event) => {
                setName(event.target.value);
                if (isCreate && !idTouched) setId(suggestTopicId(subjectId, event.target.value));
              }}
              autoFocus
            />
            <p className={hintClass}>
              {name.trim().length} / {CURRICULUM_LIMITS.nameMax}
            </p>
            {nameError && name !== "" ? <p className={errClass}>{nameError}</p> : null}
          </div>

          <div>
            <label className={labelClass} htmlFor="topic-id">
              ID
            </label>
            <input
              id="topic-id"
              className={`${fieldClass} mt-1 font-mono`}
              value={isCreate ? id : draft.id!}
              disabled={!isCreate}
              onChange={(event) => {
                setIdTouched(true);
                setId(event.target.value);
              }}
            />
            <p className={hintClass}>
              {isCreate
                ? `«${subjectId}_» bilan boshlanadi · kichik harf, raqam, pastki chiziq · 3–120 belgi`
                : "ID o‘zgarmas — savollar shu ID orqali bog‘langan."}
            </p>
            {idError && id !== "" ? <p className={errClass}>{idError}</p> : null}
          </div>

          <div>
            <label className={labelClass} htmlFor="topic-unit">
              Bo‘lim
            </label>
            <select
              id="topic-unit"
              className={`${fieldClass} mt-1`}
              value={unitId ?? ""}
              onChange={(event) => setUnitId(event.target.value === "" ? null : event.target.value)}
            >
              <option value="">Bo‘limsiz (Umumiy mavzular)</option>
              {units
                .filter((unit) => unit.id !== SYNTHETIC_UNIT_ID)
                .map((unit) => (
                  <option key={unit.id} value={unit.id}>
                    {unit.name}
                  </option>
                ))}
            </select>
            <p className={hintClass}>Fan o‘zgarmas — mavzu faqat shu fanning bo‘limlariga joylanadi.</p>
          </div>

          <div>
            <label className={labelClass} htmlFor="topic-description">
              Tavsif (ixtiyoriy)
            </label>
            <textarea
              id="topic-description"
              className={`${areaClass} mt-1`}
              value={description}
              onChange={(event) => setDescription(event.target.value)}
            />
            <p className={hintClass}>
              {description.length} / {CURRICULUM_LIMITS.descriptionMax}
            </p>
            {descriptionError ? <p className={errClass}>{descriptionError}</p> : null}
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className={labelClass} htmlFor="topic-icon">
                Ikonka nomi (ixtiyoriy)
              </label>
              <input
                id="topic-icon"
                className={`${fieldClass} mt-1`}
                value={iconName}
                onChange={(event) => setIconName(event.target.value)}
                placeholder="masalan: calculator"
              />
            </div>
            <div>
              <label className={labelClass} htmlFor="topic-sort">
                Tartib raqami
              </label>
              <input
                id="topic-sort"
                type="number"
                className={`${fieldClass} mt-1`}
                value={sortOrder}
                onChange={(event) => setSortOrder(event.target.value)}
              />
              {sortOrderError ? <p className={errClass}>{sortOrderError}</p> : null}
            </div>
          </div>
        </div>
        <Footer isBusy={isBusy} disabled={blocked} submitLabel={isCreate ? "Qo‘shish" : "Saqlash"} onCancel={onClose} />
      </form>
    </Modal>
  );
}

// ---------------------------------------------------------------------------

export function ConfirmDialog({
  title,
  body,
  confirmLabel,
  tone = "danger",
  isBusy,
  error,
  onCancel,
  onConfirm,
}: {
  title: string;
  body: React.ReactNode;
  confirmLabel: string;
  tone?: "danger" | "default";
  isBusy: boolean;
  error: string | null;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  return (
    <Modal title={title} onClose={onCancel}>
      <div className="space-y-3 p-4 sm:p-5">
        {tone === "danger" ? (
          <span className="inline-flex rounded-xl bg-warning-50 p-2.5 text-warning-600 dark:bg-warning-500/10 dark:text-warning-400">
            <AlertTriangle className="h-5 w-5" aria-hidden="true" />
          </span>
        ) : null}
        <div className="text-sm leading-6 text-gray-600 dark:text-gray-300">{body}</div>
        {error ? (
          <p role="alert" className="rounded-xl bg-error-50 p-3 text-xs font-semibold text-error-700 dark:bg-error-500/10 dark:text-error-300">
            {error}
          </p>
        ) : null}
      </div>
      <div className="flex items-center justify-end gap-2 border-t border-gray-200 p-4 dark:border-gray-800 sm:p-5">
        <button
          type="button"
          onClick={onCancel}
          className="min-h-11 rounded-xl border border-gray-200 px-4 text-sm font-semibold text-gray-600 hover:bg-gray-50 dark:border-gray-700 dark:text-gray-300 dark:hover:bg-white/[0.04]"
        >
          Bekor qilish
        </button>
        <button
          type="button"
          onClick={onConfirm}
          disabled={isBusy}
          className={`inline-flex min-h-11 items-center gap-2 rounded-xl px-5 text-sm font-bold text-white disabled:cursor-not-allowed disabled:bg-gray-200 disabled:text-gray-500 dark:disabled:bg-gray-800 dark:disabled:text-gray-500 ${
            tone === "danger" ? "bg-error-500 hover:bg-error-600" : "bg-brand-500 hover:bg-brand-600"
          }`}
        >
          {isBusy ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : null}
          {confirmLabel}
        </button>
      </div>
    </Modal>
  );
}
