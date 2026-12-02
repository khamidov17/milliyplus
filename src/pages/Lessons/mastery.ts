import { AlertTriangle, Circle, CircleCheck, CircleDot, TrendingUp, Trophy } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import type { MasteryLevel, TopicMastery } from "../../types";

/**
 * Every level carries an icon and an Uzbek label as well as a colour: the tree
 * has to stay readable for a colour-blind student, and `untouched` ("hali
 * boshlanmagan") must never be mistaken for `weak` ("qiynalyapsiz").
 */
export interface MasteryStyle {
  label: string;
  Icon: LucideIcon;
  /** Chip: background + text + border, light and dark. */
  chip: string;
  /** Solid fill for the progress bar / row marker. */
  fill: string;
  /** Row accent rail. */
  rail: string;
}

export const MASTERY_STYLES: Record<MasteryLevel, MasteryStyle> = {
  untouched: {
    label: "Boshlanmagan",
    Icon: Circle,
    chip: "border-gray-200 bg-gray-50 text-gray-600 dark:border-gray-700 dark:bg-gray-800 dark:text-gray-300",
    fill: "bg-gray-300 dark:bg-gray-600",
    rail: "bg-gray-200 dark:bg-gray-700",
  },
  started: {
    label: "Boshlandi",
    Icon: CircleDot,
    chip: "border-blue-light-200 bg-blue-light-50 text-blue-light-700 dark:border-blue-light-500/30 dark:bg-blue-light-500/15 dark:text-blue-light-300",
    fill: "bg-blue-light-500",
    rail: "bg-blue-light-400",
  },
  weak: {
    label: "Zaif",
    Icon: AlertTriangle,
    chip: "border-error-200 bg-error-50 text-error-700 dark:border-error-500/30 dark:bg-error-500/15 dark:text-error-300",
    fill: "bg-error-500",
    rail: "bg-error-500",
  },
  learning: {
    label: "O‘rganilmoqda",
    Icon: TrendingUp,
    chip: "border-orange-200 bg-orange-50 text-orange-700 dark:border-orange-500/30 dark:bg-orange-500/15 dark:text-orange-300",
    fill: "bg-orange-500",
    rail: "bg-orange-500",
  },
  strong: {
    label: "Mustahkam",
    Icon: CircleCheck,
    chip: "border-brand-200 bg-brand-50 text-brand-700 dark:border-brand-500/30 dark:bg-brand-500/15 dark:text-brand-300",
    fill: "bg-brand-500",
    rail: "bg-brand-500",
  },
  mastered: {
    label: "Mukammal",
    Icon: Trophy,
    chip: "border-success-200 bg-success-50 text-success-700 dark:border-success-500/30 dark:bg-success-500/15 dark:text-success-300",
    fill: "bg-success-500",
    rail: "bg-success-500",
  },
};

/** Levels that count as "this topic is done" in a unit's progress figure. */
export const SETTLED_LEVELS: ReadonlySet<MasteryLevel> = new Set<MasteryLevel>(["strong", "mastered"]);

/** Below this the server refuses to grade accuracy — say so instead of implying 3/3 is mastery. */
export const MASTERY_MIN_ATTEMPTS = 5;

export function masteryHint(mastery: TopicMastery | null): string | null {
  if (!mastery) return null;
  if (mastery.attempted === 0) return "Hali javob berilmagan";
  if (mastery.attempted < MASTERY_MIN_ATTEMPTS) {
    return `${mastery.correct}/${mastery.attempted} to‘g‘ri · baho uchun yana ${MASTERY_MIN_ATTEMPTS - mastery.attempted} ta javob kerak`;
  }
  return `${mastery.correct}/${mastery.attempted} to‘g‘ri · ${mastery.accuracy}% aniqlik`;
}

export function formatMinutes(seconds: number): string {
  if (seconds <= 0) return "0 daqiqa";
  const minutes = Math.round(seconds / 60);
  if (minutes < 1) return "1 daqiqadan kam";
  if (minutes < 60) return `${minutes} daqiqa`;
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return rest === 0 ? `${hours} soat` : `${hours} soat ${rest} daqiqa`;
}

/** Bar/square order: what the student has finished reads first, left to right. */
export const LEVEL_ORDER: readonly MasteryLevel[] = [
  "mastered",
  "strong",
  "learning",
  "weak",
  "started",
  "untouched",
];

export interface UnitMastery {
  total: number;
  counts: Record<MasteryLevel, number>;
  /** strong + mastered — the figure the unit header quotes. */
  settled: number;
  /** settled / total, rounded. */
  percent: number;
  /** Topics with at least one answer. */
  touched: number;
}

export function unitMastery(topics: readonly { mastery: TopicMastery | null }[]): UnitMastery {
  const counts: Record<MasteryLevel, number> = {
    untouched: 0,
    started: 0,
    weak: 0,
    learning: 0,
    strong: 0,
    mastered: 0,
  };
  let touched = 0;
  for (const topic of topics) {
    const level = topic.mastery?.level ?? "untouched";
    counts[level] += 1;
    if ((topic.mastery?.attempted ?? 0) > 0) touched += 1;
  }
  const total = topics.length;
  const settled = counts.strong + counts.mastered;
  return { total, counts, settled, percent: total > 0 ? Math.round((settled / total) * 100) : 0, touched };
}

/**
 * Khan-style per-topic squares are only legible while they stay squares. Past
 * this a unit gets the proportional bar alone.
 */
export const MAX_MASTERY_SQUARES = 30;

/**
 * The mosaic tile per level (Registon style guide). Filled levels keep a
 * transparent border so every tile is the same size as the outlined ones.
 * Each tile also carries the level label (title / row copy), never colour alone.
 */
export const MASTERY_TILE: Record<MasteryLevel, string> = {
  untouched: "neu-inset-sm border-transparent dark:border-gray-600 dark:bg-transparent",
  started: "neu-inset-sm border-success-500 dark:bg-transparent",
  weak: "border-transparent bg-error-100 dark:bg-error-500/40",
  learning: "border-transparent bg-success-100 dark:bg-success-500/35",
  strong: "border-transparent bg-success-500",
  mastered: "border-transparent bg-brand-900 dark:bg-brand-400",
};

/** The five-step ladder the skill window draws; `weak` sits on the "started" rung. */
export const MASTERY_STEPS: readonly MasteryLevel[] = ["untouched", "started", "learning", "strong", "mastered"];

export function masteryStepIndex(level: MasteryLevel): number {
  return level === "weak" ? 1 : MASTERY_STEPS.indexOf(level);
}
