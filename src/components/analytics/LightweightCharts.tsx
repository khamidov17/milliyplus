import { useId } from "react";

type LineSeries = {
  name: string;
  color: string;
  values: Array<number | null>;
};

interface LineChartProps {
  labels: string[];
  series: LineSeries[];
  height?: number;
  max?: number;
  valueSuffix?: string;
  area?: boolean;
  referenceValue?: number;
  referenceLabel?: string;
}

const WIDTH = 720;
const LEFT = 48;
const RIGHT = 18;
const TOP = 18;
const BOTTOM = 44;

function pointsFor(values: Array<number | null>, max: number, height: number) {
  const plotWidth = WIDTH - LEFT - RIGHT;
  const plotHeight = height - TOP - BOTTOM;
  const denominator = Math.max(1, values.length - 1);
  return values.map((value, index) => ({
    value,
    x: LEFT + (index / denominator) * plotWidth,
    y: value === null ? null : TOP + plotHeight - (Math.max(0, Math.min(max, value)) / max) * plotHeight,
  }));
}

function linePath(points: ReturnType<typeof pointsFor>) {
  let drawing = false;
  return points.reduce((path, point) => {
    if (point.y === null) {
      drawing = false;
      return path;
    }
    const command = drawing ? "L" : "M";
    drawing = true;
    return `${path}${command}${point.x.toFixed(2)},${point.y.toFixed(2)} `;
  }, "");
}

export function LightweightLineChart({
  labels,
  series,
  height = 300,
  max,
  valueSuffix = "",
  area = false,
  referenceValue,
  referenceLabel,
}: LineChartProps) {
  const gradientId = useId().replace(/:/g, "");
  const observedMax = Math.max(1, ...series.flatMap((item) => item.values.map((value) => value ?? 0)));
  const yMax = Math.max(1, max ?? Math.ceil(observedMax * 1.1));
  const plotBottom = height - BOTTOM;
  const labelEvery = Math.max(1, Math.ceil(labels.length / 7));

  return (
    <div className="min-w-[480px]" role="img" aria-label={series.map((item) => item.name).join(", ")}>
      {series.length > 1 && (
        <div className="mb-3 flex flex-wrap gap-x-4 gap-y-2 text-xs text-gray-600 dark:text-gray-300">
          {series.map((item) => (
            <span key={item.name} className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: item.color }} />
              {item.name}
            </span>
          ))}
        </div>
      )}
      <svg viewBox={`0 0 ${WIDTH} ${height}`} className="h-auto w-full" aria-hidden="true">
        <defs>
          {series.map((item, index) => (
            <linearGradient key={item.name} id={`${gradientId}-${index}`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={item.color} stopOpacity="0.28" />
              <stop offset="100%" stopColor={item.color} stopOpacity="0" />
            </linearGradient>
          ))}
        </defs>
        {[0, 0.25, 0.5, 0.75, 1].map((ratio) => {
          const y = TOP + (1 - ratio) * (height - TOP - BOTTOM);
          return (
            <g key={ratio}>
              <line x1={LEFT} x2={WIDTH - RIGHT} y1={y} y2={y} className="stroke-gray-100 dark:stroke-gray-800" />
              <text x={LEFT - 8} y={y + 4} textAnchor="end" className="fill-gray-400 text-[11px] dark:fill-gray-500">
                {Math.round(yMax * ratio)}{valueSuffix}
              </text>
            </g>
          );
        })}
        {labels.map((label, index) => {
          if (index % labelEvery !== 0 && index !== labels.length - 1) return null;
          const x = LEFT + (index / Math.max(1, labels.length - 1)) * (WIDTH - LEFT - RIGHT);
          return <text key={`${label}-${index}`} x={x} y={height - 14} textAnchor="middle" className="fill-gray-400 text-[11px] dark:fill-gray-500">{label}</text>;
        })}
        {referenceValue !== undefined && (
          <g>
            <line
              x1={LEFT}
              x2={WIDTH - RIGHT}
              y1={TOP + (1 - Math.min(1, Math.max(0, referenceValue / yMax))) * (height - TOP - BOTTOM)}
              y2={TOP + (1 - Math.min(1, Math.max(0, referenceValue / yMax))) * (height - TOP - BOTTOM)}
              className="stroke-gray-400 dark:stroke-gray-500"
              strokeDasharray="5 5"
            />
            {referenceLabel && (
              <text x={LEFT + 5} y={TOP + (1 - Math.min(1, Math.max(0, referenceValue / yMax))) * (height - TOP - BOTTOM) - 6} className="fill-gray-500 text-[11px] dark:fill-gray-400">
                {referenceLabel}
              </text>
            )}
          </g>
        )}
        {series.map((item, index) => {
          const points = pointsFor(item.values, yMax, height);
          const path = linePath(points);
          const valid = points.filter((point) => point.y !== null);
          const first = valid[0];
          const last = valid[valid.length - 1];
          const areaPath = first && last ? `${path}L${last.x},${plotBottom} L${first.x},${plotBottom} Z` : "";
          return (
            <g key={item.name}>
              {area && series.length === 1 && areaPath && <path d={areaPath} fill={`url(#${gradientId}-${index})`} />}
              <path d={path} fill="none" stroke={item.color} strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
              {valid.map((point, pointIndex) => (
                <circle key={pointIndex} cx={point.x} cy={point.y!} r="3.5" fill={item.color}>
                  <title>{labels[points.indexOf(point)]}: {point.value}{valueSuffix}</title>
                </circle>
              ))}
            </g>
          );
        })}
      </svg>
    </div>
  );
}

interface BarDatum {
  label: string;
  value: number;
  color: string;
  displayValue?: string;
  detail?: string;
}

export function LightweightHorizontalBars({ rows, max = 100 }: { rows: BarDatum[]; max?: number }) {
  const safeMax = Math.max(1, max);
  return (
    <div className="min-w-[420px] space-y-3 py-2" role="img" aria-label="Horizontal bar chart">
      {rows.map((row) => (
        <div key={row.label} className="grid grid-cols-[minmax(110px,0.8fr)_minmax(220px,2fr)_52px] items-center gap-3 text-xs">
          <span className="truncate font-medium text-gray-700 dark:text-gray-300" title={row.label}>{row.label}</span>
          <div className="h-7 overflow-hidden rounded-md bg-gray-100 dark:bg-gray-800" title={row.detail}>
            <div className="flex h-full min-w-0 items-center justify-end rounded-md px-2 text-[11px] font-semibold text-white transition-[width] duration-300" style={{ width: `${Math.max(row.value > 0 ? 3 : 0, Math.min(100, (row.value / safeMax) * 100))}%`, backgroundColor: row.color }}>
              {row.value >= safeMax * 0.16 ? (row.displayValue ?? row.value) : ""}
            </div>
          </div>
          <span className="text-right font-semibold tabular-nums text-gray-700 dark:text-gray-300">{row.displayValue ?? row.value}</span>
        </div>
      ))}
    </div>
  );
}

export function LightweightColumns({ rows }: { rows: BarDatum[] }) {
  const max = Math.max(1, ...rows.map((row) => row.value));
  return (
    <div className="min-w-[520px] py-3" role="img" aria-label="Column chart">
      <div className="flex h-64 items-end gap-1.5 border-b border-gray-200 px-1 pt-8 dark:border-gray-700">
        {rows.map((row) => (
          <div key={row.label} className="group flex h-full min-w-0 flex-1 items-end" title={row.detail ?? `${row.label}: ${row.displayValue ?? row.value}`}>
            <div
              className="relative w-full rounded-t transition-[height] duration-300"
              style={{
                height: `${Math.max(row.value > 0 ? 3 : 0, (row.value / max) * 100)}%`,
                backgroundColor: row.color,
              }}
            >
              {row.value > 0 && (
                <span className="pointer-events-none absolute -top-6 left-1/2 z-10 -translate-x-1/2 whitespace-nowrap text-[10px] font-semibold tabular-nums text-gray-700 dark:text-gray-200">
                  {row.displayValue ?? row.value}
                </span>
              )}
            </div>
          </div>
        ))}
      </div>
      <div className="mt-2 flex gap-1.5 px-1">
        {rows.map((row, index) => (
          <span key={row.label} className="min-w-0 flex-1 text-center text-[10px] text-gray-400 dark:text-gray-500">{index % 3 === 0 ? row.label : ""}</span>
        ))}
      </div>
    </div>
  );
}
