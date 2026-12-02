import { useState } from "react";
import { ChevronDown, ChevronRight, Play, Search } from "lucide-react";
import type { CurriculumTopic } from "../../types";
import { MASTERY_STYLES, masteryHint } from "./mastery";
import { MasteryTile } from "./MasteryMosaic";

/**
 * How many topic rows a card paints before the "show more" button. Even after
 * the prefix derivation a remainder unit can legitimately hold 200+ topics, so
 * the whole list is never mounted at once — the student pages into it, or
 * searches.
 */
const FIRST_PAGE = 20;
const PAGE_STEP = 40;

interface UnitSectionProps {
  /** Stable id for the panel's aria-controls. */
  id: string;
  title: string;
  topics: CurriculumTopic[];
  /** Only read when `onToggle` is set; a card without it is always open. */
  isOpen?: boolean;
  onToggle?: () => void;
  masteryIncluded: boolean;
  /** True while a search is filtering — changes the empty copy, nothing else. */
  isFiltered: boolean;
  recommendedTopicId?: string | null;
  onOpenTopic: (topic: CurriculumTopic) => void;
  onPractise: (topic: CurriculumTopic) => void;
  /** "Mavzu testi"; rendered only when provided. */
  onStartTest?: () => void;
}

export default function UnitSection({
  id,
  title,
  topics,
  isOpen = true,
  onToggle,
  masteryIncluded,
  isFiltered,
  recommendedTopicId,
  onOpenTopic,
  onPractise,
  onStartTest,
}: UnitSectionProps) {
  const [visible, setVisible] = useState(FIRST_PAGE);

  const open = onToggle ? isOpen : true;
  const shown = topics.slice(0, visible);
  const remaining = topics.length - shown.length;
  const panelId = `unit-panel-${id}`;

  const heading = (
    <span className="font-display min-w-0 truncate text-[15px] font-semibold text-brand-900 dark:text-white sm:text-[17px]">
      {title}
    </span>
  );

  return (
    <section className="neu-raised rounded-[24px] px-4 py-4 dark:bg-white/[0.03] dark:ring-1 dark:ring-gray-800 sm:rounded-[28px] sm:px-[22px] sm:py-5">
      <div className="flex items-center justify-between gap-3">
        {onToggle ? (
          <h3 className="min-w-0 flex-1">
            <button
              type="button"
              onClick={onToggle}
              aria-expanded={open}
              aria-controls={panelId}
              className="flex w-full min-w-0 items-center justify-between gap-3 rounded-lg text-left focus-visible:outline-2 focus-visible:outline-brand-500"
            >
              {heading}
              <span className="flex shrink-0 items-center gap-2 text-[13px] text-gray-500 dark:text-gray-400">
                {!open ? `${topics.length} ta ko‘nikma` : null}
                <ChevronDown
                  className={`h-5 w-5 text-gray-500 transition-transform ${open ? "rotate-180" : ""}`}
                  aria-hidden="true"
                />
              </span>
            </button>
          </h3>
        ) : (
          <h3 className="flex min-w-0 flex-1">{heading}</h3>
        )}
        {onStartTest && open ? (
          <button
            type="button"
            onClick={onStartTest}
            className="neu-raised-sm active:neu-inset-sm h-9 shrink-0 rounded-xl px-3.5 text-sm font-semibold text-brand-500 transition-colors hover:text-brand-600 focus-visible:outline-2 focus-visible:outline-brand-500 dark:border-[1.5px] dark:border-gray-700 dark:bg-transparent dark:text-brand-400"
          >
            Mavzu testi
          </button>
        ) : null}
      </div>

      {open ? (
        <div id={panelId} className="mt-4">
          {topics.length === 0 ? (
            <p className="neu-inset flex items-center gap-2 rounded-[18px] px-4 py-4 text-sm text-gray-500 dark:border dark:border-gray-800 dark:bg-transparent dark:text-gray-400">
              <Search className="h-4 w-4 shrink-0" aria-hidden="true" />
              {isFiltered ? "Bu bo‘limda mos mavzu topilmadi." : "Bu bo‘limga hali mavzu biriktirilmagan."}
            </p>
          ) : (
            <>
              <ul className="space-y-2.5">
                {shown.map((topic) => {
                  const level = topic.mastery?.level ?? null;
                  const isRecommended = topic.id === recommendedTopicId;
                  const hint = masteryHint(topic.mastery);
                  const status = isRecommended
                    ? "Tavsiya etilgan"
                    : masteryIncluded && level
                      ? MASTERY_STYLES[level].label
                      : null;
                  return (
                    <li
                      key={topic.id}
                      className={`neu-raised-sm flex items-center gap-2 rounded-2xl pl-3 pr-2 dark:border dark:border-gray-800 sm:pl-4 ${
                        isRecommended
                          ? "outline outline-[1.5px] outline-offset-[-1.5px] outline-brand-500 dark:bg-brand-500/15"
                          : "dark:bg-transparent"
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => onOpenTopic(topic)}
                        className="group flex min-h-16 min-w-0 flex-1 items-center gap-3.5 rounded-xl py-3 text-left focus-visible:outline-2 focus-visible:outline-brand-500"
                      >
                        <MasteryTile level={masteryIncluded && level ? level : "untouched"} size="lg" />
                        <span className="min-w-0 flex-1">
                          <span
                            className={`block truncate text-[15px] text-gray-900 group-hover:text-brand-600 dark:text-white dark:group-hover:text-brand-400 sm:text-base ${
                              isRecommended ? "font-semibold" : "font-medium"
                            }`}
                          >
                            {topic.name}
                          </span>
                          <span
                            className={`mt-0.5 block truncate text-[13px] ${
                              isRecommended ? "text-brand-700 dark:text-brand-300" : "text-gray-500 dark:text-gray-400"
                            }`}
                          >
                            {status ? `${status}, ` : ""}
                            {topic.questionCount.toLocaleString("uz-UZ")} ta savol
                            {topic.hasExplanation ? " · Dars bor" : ""}
                            {hint ? <span className="hidden sm:inline">{` · ${hint}`}</span> : null}
                          </span>
                        </span>
                        <ChevronRight
                          className={`h-[18px] w-[18px] shrink-0 ${
                            isRecommended ? "text-brand-500" : "text-gray-500"
                          }`}
                          aria-hidden="true"
                        />
                      </button>
                      <button
                        type="button"
                        onClick={() => onPractise(topic)}
                        disabled={topic.questionCount === 0}
                        aria-label={`${topic.name} mavzusini mashq qilish`}
                        title="Mashq qilish"
                        className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-brand-500 transition-colors hover:bg-brand-500/10 hover:text-brand-600 active:neu-inset-sm focus-visible:outline-2 focus-visible:outline-brand-500 disabled:cursor-not-allowed disabled:text-gray-400 disabled:hover:bg-transparent dark:text-brand-400 dark:hover:bg-brand-500/15 dark:disabled:text-gray-600"
                      >
                        <Play className="h-4 w-4" aria-hidden="true" />
                      </button>
                    </li>
                  );
                })}
              </ul>
              {remaining > 0 ? (
                <div className="pt-4">
                  <button
                    type="button"
                    onClick={() => setVisible((value) => value + PAGE_STEP)}
                    className="neu-raised-sm active:neu-inset-sm min-h-11 w-full rounded-xl text-sm font-semibold text-gray-700 transition-colors hover:text-brand-600 focus-visible:outline-2 focus-visible:outline-brand-500 dark:border-[1.5px] dark:border-gray-700 dark:bg-transparent dark:text-gray-300 dark:hover:bg-white/[0.04]"
                  >
                    Yana {Math.min(remaining, PAGE_STEP)} ta mavzu ({remaining} ta qoldi)
                  </button>
                </div>
              ) : null}
            </>
          )}
        </div>
      ) : null}
    </section>
  );
}
