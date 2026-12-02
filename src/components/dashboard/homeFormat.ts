import type { OverallStatsData } from './HomeCards';

export function formatDuration(seconds: number): string {
  const total = Math.max(0, Math.round(seconds / 60));
  const hours = Math.floor(total / 60);
  const minutes = total % 60;
  if (hours > 0) return minutes > 0 ? `${hours} soat ${minutes} daq` : `${hours} soat`;
  return `${minutes} daq`;
}

/** "1 284" — the design groups thousands with a space. */
export function formatCount(value: number): string {
  return Math.round(value).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
}

export function overallStatsItems(data: OverallStatsData): { label: string; value: string }[] {
  return [
    { label: 'yechilgan savol', value: formatCount(data.solved) },
    { label: "to'g'ri javoblar", value: `${Math.round(data.accuracy)}%` },
    ...(data.masteredSkills !== undefined ? [{ label: "mukammal ko'nikma", value: formatCount(data.masteredSkills) }] : []),
    ...(data.rank !== undefined ? [{ label: "reytingdagi o'rin", value: formatCount(data.rank) }] : []),
  ];
}
