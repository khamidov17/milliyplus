import { useMemo, useRef, useState } from "react";
import { ArrowDown, ArrowDownAZ, ArrowUp, Loader2, RotateCcw, Save, Search, X } from "lucide-react";
import { CURRICULUM_LIMITS } from "../../lib/curriculumAdmin";

/**
 * Reordering has to survive a 351-topic unit, so this is deliberately NOT
 * drag-and-drop: dragging row 300 to position 2 through an auto-scrolling
 * viewport is unusable, and unreachable by keyboard.
 *
 * Instead each row carries the operation an admin actually wants — "put this
 * at position N" — typed directly, plus one-step nudges for fine work and an
 * alphabetical pass for the bulk case. Search jumps to a row rather than
 * filtering the list, because a filtered list makes positions lie.
 *
 * The whole ordered list is submitted in one request; the server rejects any
 * id that is not already in this unit, so nothing here can move a topic
 * between units or subjects.
 */

export interface ReorderItem {
  id: string;
  name: string;
}

interface ReorderPanelProps {
  title: string;
  items: ReorderItem[];
  isSaving: boolean;
  error: string | null;
  onCancel: () => void;
  onSave: (orderedIds: string[]) => void;
}

/**
 * Committed on Enter or blur, not per keystroke: typing "12" would otherwise
 * move the row to position 1 on the first digit and re-render the field out
 * from under the second.
 */
function PositionInput({
  label,
  position,
  max,
  onCommit,
}: {
  label: string;
  position: number;
  max: number;
  onCommit: (target: number) => void;
}) {
  const [draft, setDraft] = useState(String(position));
  const [isEditing, setIsEditing] = useState(false);

  const commit = () => {
    setIsEditing(false);
    const target = Number(draft);
    if (!Number.isInteger(target) || target < 1 || target > max) {
      setDraft(String(position));
      return;
    }
    if (target !== position) onCommit(target);
  };

  return (
    <label className="shrink-0">
      <span className="sr-only">{label}</span>
      <input
        type="number"
        min={1}
        max={max}
        value={isEditing ? draft : String(position)}
        onFocus={() => {
          setDraft(String(position));
          setIsEditing(true);
        }}
        onChange={(event) => setDraft(event.target.value)}
        onBlur={commit}
        onKeyDown={(event) => {
          if (event.key === "Enter") {
            event.preventDefault();
            event.currentTarget.blur();
          }
        }}
        className="h-9 w-16 rounded-lg border border-gray-200 bg-white px-2 text-center text-xs font-bold text-gray-700 focus:border-brand-400 focus:outline-none dark:border-gray-700 dark:bg-gray-900 dark:text-gray-200"
      />
    </label>
  );
}

const move = (list: ReorderItem[], from: number, to: number): ReorderItem[] => {
  const clamped = Math.max(0, Math.min(list.length - 1, to));
  if (clamped === from) return list;
  const next = list.slice();
  const [item] = next.splice(from, 1);
  next.splice(clamped, 0, item);
  return next;
};

export default function ReorderPanel({ title, items, isSaving, error, onCancel, onSave }: ReorderPanelProps) {
  const [order, setOrder] = useState<ReorderItem[]>(items);
  const [query, setQuery] = useState("");
  const [focusedId, setFocusedId] = useState<string | null>(null);
  const rowRefs = useRef<Record<string, HTMLLIElement | null>>({});

  const isDirty = useMemo(
    () => order.some((item, index) => items[index]?.id !== item.id),
    [order, items],
  );
  const tooMany = order.length > CURRICULUM_LIMITS.reorderMax;

  const jumpToMatch = () => {
    const needle = query.trim().toLowerCase();
    if (!needle) return;
    const hit = order.find((item) => item.name.toLowerCase().includes(needle) || item.id.toLowerCase().includes(needle));
    if (!hit) return;
    setFocusedId(hit.id);
    rowRefs.current[hit.id]?.scrollIntoView({ block: "center", behavior: "smooth" });
  };

  return (
    <section className="rounded-2xl border border-brand-200 bg-white dark:border-brand-500/30 dark:bg-white/[0.03]">
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-gray-200 p-4 dark:border-gray-800">
        <div>
          <h3 className="text-sm font-bold text-gray-900 dark:text-white">Tartiblash · {title}</h3>
          <p className="mt-0.5 text-xs text-gray-500 dark:text-gray-400">
            {order.length} ta element. Tartib raqamini yozing yoki strelkalar bilan suring.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setOrder((current) => current.slice().sort((a, b) => a.name.localeCompare(b.name, "uz")))}
            className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-gray-200 px-3 text-xs font-semibold text-gray-600 hover:bg-gray-50 dark:border-gray-700 dark:text-gray-300 dark:hover:bg-white/[0.04]"
          >
            <ArrowDownAZ className="h-3.5 w-3.5" aria-hidden="true" /> Alifbo bo‘yicha
          </button>
          <button
            type="button"
            onClick={() => setOrder(items)}
            disabled={!isDirty}
            className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-gray-200 px-3 text-xs font-semibold text-gray-600 hover:bg-gray-50 disabled:opacity-40 dark:border-gray-700 dark:text-gray-300 dark:hover:bg-white/[0.04]"
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" /> Qaytarish
          </button>
          <button
            type="button"
            onClick={onCancel}
            className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-gray-200 px-3 text-xs font-semibold text-gray-600 hover:bg-gray-50 dark:border-gray-700 dark:text-gray-300 dark:hover:bg-white/[0.04]"
          >
            <X className="h-3.5 w-3.5" aria-hidden="true" /> Yopish
          </button>
          <button
            type="button"
            onClick={() => onSave(order.map((item) => item.id))}
            disabled={!isDirty || isSaving || tooMany}
            className="inline-flex min-h-10 items-center gap-1.5 rounded-xl bg-brand-500 px-4 text-xs font-bold text-white hover:bg-brand-600 disabled:cursor-not-allowed disabled:bg-gray-200 disabled:text-gray-500 dark:disabled:bg-gray-800 dark:disabled:text-gray-500"
          >
            {isSaving ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
            ) : (
              <Save className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            Tartibni saqlash
          </button>
        </div>
      </header>

      {tooMany ? (
        <p
          role="alert"
          className="border-b border-error-200 bg-error-50 px-4 py-2.5 text-xs font-semibold text-error-700 dark:border-error-500/30 dark:bg-error-500/10 dark:text-error-300"
        >
          Bir so‘rovda {CURRICULUM_LIMITS.reorderMax} tadan ko‘p element tartiblab bo‘lmaydi (hozir {order.length}).
        </p>
      ) : null}
      {error ? (
        <p
          role="alert"
          className="border-b border-error-200 bg-error-50 px-4 py-2.5 text-xs font-semibold text-error-700 dark:border-error-500/30 dark:bg-error-500/10 dark:text-error-300"
        >
          {error}
        </p>
      ) : null}

      <div className="border-b border-gray-200 p-3 dark:border-gray-800">
        <label className="relative block">
          <span className="sr-only">Ro‘yxatdan topish</span>
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" aria-hidden="true" />
          <input
            type="text"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter") {
                event.preventDefault();
                jumpToMatch();
              }
            }}
            placeholder="Topish va o‘sha qatorga o‘tish — Enter"
            className="h-10 w-full rounded-xl border border-gray-200 bg-white pl-9 pr-3 text-sm text-gray-900 placeholder:text-gray-400 focus:border-brand-400 focus:outline-none dark:border-gray-800 dark:bg-gray-900 dark:text-white"
          />
        </label>
      </div>

      <ol className="max-h-[55vh] divide-y divide-gray-100 overflow-y-auto dark:divide-gray-800">
        {order.map((item, index) => {
          const isFocused = focusedId === item.id;
          return (
            <li
              key={item.id}
              ref={(node) => {
                rowRefs.current[item.id] = node;
              }}
              className={`flex items-center gap-2 px-3 py-2 ${
                isFocused ? "bg-brand-50 dark:bg-brand-500/10" : ""
              }`}
            >
              <PositionInput
                label={`${item.name} uchun tartib raqami`}
                position={index + 1}
                max={order.length}
                onCommit={(target) => {
                  setFocusedId(item.id);
                  setOrder((current) => move(current, index, target - 1));
                }}
              />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-semibold text-gray-800 dark:text-gray-100">
                  {item.name}
                </span>
                <span className="block truncate font-mono text-[11px] text-gray-400 dark:text-gray-500">{item.id}</span>
              </span>
              <span className="flex shrink-0 items-center gap-1">
                <button
                  type="button"
                  aria-label={`${item.name} — yuqoriga`}
                  disabled={index === 0}
                  onClick={() => {
                    setFocusedId(item.id);
                    setOrder((current) => move(current, index, index - 1));
                  }}
                  className="rounded-lg border border-gray-200 p-1.5 text-gray-500 hover:bg-gray-50 disabled:opacity-30 dark:border-gray-700 dark:text-gray-400 dark:hover:bg-white/[0.04]"
                >
                  <ArrowUp className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  aria-label={`${item.name} — pastga`}
                  disabled={index === order.length - 1}
                  onClick={() => {
                    setFocusedId(item.id);
                    setOrder((current) => move(current, index, index + 1));
                  }}
                  className="rounded-lg border border-gray-200 p-1.5 text-gray-500 hover:bg-gray-50 disabled:opacity-30 dark:border-gray-700 dark:text-gray-400 dark:hover:bg-white/[0.04]"
                >
                  <ArrowDown className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </span>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
