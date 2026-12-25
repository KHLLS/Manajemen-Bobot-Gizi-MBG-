"use client";

import type { ReactNode } from "react";

export type DataTableColumn<T> = {
  key: string;
  header: ReactNode;
  align?: "left" | "center" | "right";
  className?: string;
  cell: (row: T) => ReactNode;
};

export type DataTableProps<T> = {
  rows: T[];
  columns: DataTableColumn<T>[];
  rowKey: (row: T) => string;
  emptyState?: ReactNode;
  className?: string;
};

/**
 * Clean hairline data table adapted from the hermesui "Data Table" layout pattern,
 * themed with MBG's green sage design tokens.
 */
export function DataTable<T>({
  rows,
  columns,
  rowKey,
  emptyState,
  className = "",
}: DataTableProps<T>) {
  if (rows.length === 0 && emptyState) {
    return <div className={className}>{emptyState}</div>;
  }

  return (
    <div
      className={`rounded-2xl border border-[#DCE8DF] bg-white overflow-x-auto ${className}`}
    >
      <table className="w-full text-left border-collapse text-xs">
        <thead>
          <tr className="border-b border-[#DCE8DF] bg-[#F7FBF8] text-[#5C6B60]">
            {columns.map((col) => (
              <th
                key={col.key}
                className={`py-2.5 px-3 font-medium whitespace-nowrap ${
                  col.align === "right"
                    ? "text-right"
                    : col.align === "center"
                    ? "text-center"
                    : "text-left"
                } ${col.className ?? ""}`}
              >
                {col.header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-[#EEF3EF]">
          {rows.map((row) => (
            <tr
              key={rowKey(row)}
              className="transition-colors hover:bg-[#F5FAF6]"
            >
              {columns.map((col) => (
                <td
                  key={col.key}
                  className={`py-3 px-3 ${
                    col.align === "right"
                      ? "text-right"
                      : col.align === "center"
                      ? "text-center"
                      : "text-left"
                  } ${col.className ?? ""}`}
                >
                  {col.cell(row)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
