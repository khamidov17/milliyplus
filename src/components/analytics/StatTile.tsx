import { ReactNode } from "react";

interface StatTileProps {
  label: string;
  /** Already-formatted. Pass "—" for "no data", never 0 — they mean different things. */
  value: ReactNode;
  hint?: string;
  /** Signed change vs the comparison window, in percentage points. */
  deltaPp?: number | null;
  icon?: ReactNode;
}

/**
 * A single number is a stat tile, not a chart — no plot, so no hover layer.
 * The delta is the only coloured element, and it carries an arrow glyph as well
 * as colour so direction never depends on hue alone.
 */
export default function StatTile({ label, value, hint, deltaPp, icon }: StatTileProps) {
  const hasDelta = typeof deltaPp === "number" && Number.isFinite(deltaPp);
  const up = hasDelta && deltaPp! >= 0;

  return (
    <div className="rounded-2xl border border-gray-200 bg-white p-5 dark:border-gray-800 dark:bg-white/[0.03]">
      {icon && (
        <div className="mb-4 flex h-11 w-11 items-center justify-center rounded-xl bg-gray-100 text-gray-800 dark:bg-gray-800 dark:text-white/90">
          {icon}
        </div>
      )}
      <span className="text-theme-sm block text-gray-500 dark:text-gray-400">{label}</span>
      <div className="mt-2 flex items-end justify-between gap-3">
        <h4 className="text-title-sm font-bold text-gray-800 dark:text-white/90">{value}</h4>
        {hasDelta && (
          <span
            className={`flex items-center gap-1 rounded-full px-2 py-0.5 text-theme-xs font-medium ${
              up
                ? "bg-success-50 text-success-600 dark:bg-success-500/15 dark:text-success-500"
                : "bg-error-50 text-error-600 dark:bg-error-500/15 dark:text-error-500"
            }`}
          >
            <span aria-hidden="true">{up ? "▲" : "▼"}</span>
            {Math.abs(deltaPp!).toFixed(1)} pp
          </span>
        )}
      </div>
      {hint && <p className="text-theme-xs mt-1 text-gray-500 dark:text-gray-400">{hint}</p>}
    </div>
  );
}
