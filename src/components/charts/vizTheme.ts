import { useTheme } from "../../context/useTheme";

/**
 * Categorical series palette.
 *
 * Both columns were checked with the data-viz validator rather than picked by
 * eye — lightness band, chroma floor, adjacent-pair CVD separation, normal-vision
 * separation and contrast against the actual chart surface (#fcfcfb light,
 * #101828 dark, matching TailAdmin's card backgrounds). Slot 1 is TailAdmin's
 * own brand-500, which clears the band in both modes.
 *
 * Assign slots in fixed order and never cycle them: a series keeps its colour
 * when a filter changes how many series are on screen. Past five, fold the tail
 * into "Other" or facet into small multiples rather than inventing a sixth hue.
 *
 * In light mode aqua/yellow/magenta sit below 3:1 against the surface, so every
 * chart using them ships direct labels or the paired table view (the relief rule).
 */
export const SERIES_LIGHT = [
  "#465fff", // blue    — brand
  "#eb6834", // orange
  "#1baf7a", // aqua
  "#eda100", // yellow
  "#e87ba4", // magenta
] as const;

export const SERIES_DARK = [
  "#465fff",
  "#d95926",
  "#199e70",
  "#c98500",
  "#d55181",
] as const;

/** Reserved for state, never reused as "series N". */
export const STATUS = {
  good: { light: "#12b76a", dark: "#32d583" },
  warning: { light: "#f79009", dark: "#fdb022" },
  critical: { light: "#f04438", dark: "#f97066" },
} as const;

/** Single-hue ramp for magnitude (accuracy heat, mastery). Light → dark. */
export const SEQUENTIAL_LIGHT = ["#ecf3ff", "#c2d6ff", "#7592ff", "#465fff", "#2a31d8"];
export const SEQUENTIAL_DARK = ["#161950", "#252dae", "#3641f5", "#465fff", "#9cb9ff"];

export function useViz() {
  const { theme } = useTheme();
  const isDark = theme === "dark";

  const series = isDark ? [...SERIES_DARK] : [...SERIES_LIGHT];
  const sequential = isDark ? SEQUENTIAL_DARK : SEQUENTIAL_LIGHT;
  return { isDark, series, sequential };
}
