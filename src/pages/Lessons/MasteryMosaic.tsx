import type { MasteryLevel } from "../../types";
import { MASTERY_STEPS, MASTERY_STYLES, MASTERY_TILE, masteryStepIndex } from "./mastery";

const SIZES = {
  xs: "h-4 w-4 rounded-[4px] border-[1.5px]",
  sm: "h-5 w-5 rounded-[5px] border-2",
  md: "h-[22px] w-[22px] rounded-[5px] border-2",
  lg: "h-7 w-7 rounded-[7px] border-2",
} as const;

export type TileSize = keyof typeof SIZES;

export function MasteryTile({ level, size = "sm", title }: { level: MasteryLevel; size?: TileSize; title?: string }) {
  return (
    <span
      title={title ?? MASTERY_STYLES[level].label}
      className={`block shrink-0 box-border ${SIZES[size]} ${MASTERY_TILE[level]}`}
    />
  );
}

interface MosaicItem {
  id: string;
  name: string;
  level: MasteryLevel;
}

/** One tile per topic, in curriculum order. */
export function MasteryMosaic({
  items,
  size = "sm",
  label,
  className = "",
}: {
  items: readonly MosaicItem[];
  size?: TileSize;
  /** Accessible summary; the tiles themselves are decorative. */
  label: string;
  className?: string;
}) {
  return (
    <span role="img" aria-label={label} className={`flex flex-wrap gap-1 ${className}`}>
      {items.map((item) => (
        <MasteryTile key={item.id} level={item.level} size={size} title={`${item.name}: ${MASTERY_STYLES[item.level].label}`} />
      ))}
    </span>
  );
}

/** The five-rung ladder in the skill window: every rung up to the current one is filled. */
export function MasterySteps({ level }: { level: MasteryLevel }) {
  const current = masteryStepIndex(level);
  return (
    <div>
      <ol className="grid grid-cols-5 gap-1.5" aria-label={`Daraja: ${MASTERY_STYLES[level].label}`}>
        {MASTERY_STEPS.map((step, index) => {
          const isCurrent = index === current;
          return (
            <li key={step} className="flex flex-col gap-1.5" aria-current={isCurrent ? "step" : undefined}>
              <span
                className={`block h-2.5 rounded-[5px] ${
                  index <= current ? "bg-brand-900 dark:bg-brand-400" : "neu-inset-sm dark:bg-gray-700"
                }`}
              />
              <span
                className={`hidden truncate text-xs sm:block ${
                  isCurrent ? "font-bold text-gray-900 dark:text-white" : "text-gray-500 dark:text-gray-400"
                }`}
              >
                {isCurrent ? MASTERY_STYLES[level].label : MASTERY_STYLES[step].label}
              </span>
            </li>
          );
        })}
      </ol>
      <p className="mt-2 text-[13px] text-gray-500 dark:text-gray-400 sm:hidden">
        Hozir: {MASTERY_STYLES[level].label}
      </p>
    </div>
  );
}
