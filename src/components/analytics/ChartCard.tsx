import { ReactNode, useState } from "react";

interface Column<T> {
  header: string;
  cell: (row: T) => ReactNode;
  align?: "left" | "right";
}

interface ChartCardProps<T> {
  title: string;
  subtitle?: string;
  action?: ReactNode;
  children: ReactNode;
  /**
   * The same data the chart draws, as rows. Several light-mode series sit below
   * 3:1 against the card surface, and the relief rule makes a table view
   * mandatory rather than optional whenever that is true — it is also the
   * accessible path for anyone the colours fail.
   */
  tableRows?: T[];
  tableColumns?: Column<T>[];
}

export default function ChartCard<T>({
  title,
  subtitle,
  action,
  children,
  tableRows,
  tableColumns,
}: ChartCardProps<T>) {
  const [showTable, setShowTable] = useState(false);
  const hasTable = Boolean(tableRows?.length && tableColumns?.length);

  return (
    <div className="rounded-2xl border border-gray-200 bg-white px-5 pb-5 pt-5 dark:border-gray-800 dark:bg-white/[0.03] sm:px-6 sm:pt-6">
      <div className="mb-5 flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h3 className="text-lg font-semibold text-gray-800 dark:text-white/90">{title}</h3>
          {subtitle && (
            <p className="text-theme-sm mt-1 text-gray-500 dark:text-gray-400">{subtitle}</p>
          )}
        </div>
        <div className="flex items-center gap-2">
          {action}
          {hasTable && (
            <button
              type="button"
              onClick={() => setShowTable((v) => !v)}
              aria-pressed={showTable}
              className="text-theme-xs rounded-lg border border-gray-200 px-3 py-1.5 font-medium text-gray-700 hover:bg-gray-50 dark:border-gray-700 dark:text-gray-300 dark:hover:bg-gray-800"
            >
              {showTable ? "Show chart" : "Show table"}
            </button>
          )}
        </div>
      </div>

      {showTable && hasTable ? (
        <div className="max-w-full overflow-x-auto">
          <table className="min-w-full text-left text-sm">
            <thead>
              <tr className="border-b border-gray-200 dark:border-gray-800">
                {tableColumns!.map((c) => (
                  <th
                    key={c.header}
                    scope="col"
                    className={`text-theme-xs px-3 py-2.5 font-medium text-gray-500 dark:text-gray-400 ${
                      c.align === "right" ? "text-right" : "text-left"
                    }`}
                  >
                    {c.header}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {tableRows!.map((row, i) => (
                <tr key={i} className="border-b border-gray-100 last:border-0 dark:border-gray-800/60">
                  {tableColumns!.map((c) => (
                    <td
                      key={c.header}
                      className={`px-3 py-2.5 text-gray-700 dark:text-gray-300 ${
                        c.align === "right" ? "text-right tabular-nums" : "text-left"
                      }`}
                    >
                      {c.cell(row)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="max-w-full overflow-x-auto custom-scrollbar">{children}</div>
      )}
    </div>
  );
}
