import { type KeyboardEvent, type MouseEvent, memo, useCallback, useRef, useState } from "react";
import {
  formatCellValueLabel,
  getMeasureBadge,
  type ColumnInfo,
  type PreviewCell,
  type PreviewRow,
} from "../types/api";

interface EditableSpreadsheetGridProps {
  columns: ColumnInfo[];
  rows: PreviewRow[];
  totalRowCount: number;
  isLoading: boolean;
  isSaving: boolean;
  expanded: boolean;
  activeVariableColumn?: string | null;
  onSelectVariable?: (columnName: string) => void;
  onCommitCell: (rowIndex: number, column: string, value: PreviewCell) => Promise<boolean>;
}

interface EditingCell {
  rowIndex: number;
  column: string;
}

const VIRTUALIZE_THRESHOLD = 60;
const ROW_HEIGHT = 28;
const HEADER_HEIGHT = 28;
const OVERSCAN = 8;
const DEFAULT_VIEWPORT_HEIGHT = 240;

function cellToDraft(value: PreviewCell | undefined): string {
  return value === null || value === undefined ? "" : String(value);
}

interface SpreadsheetRowProps {
  rowIndex: number;
  row: PreviewRow;
  columns: ColumnInfo[];
  editingColumn: string | null;
  draftValue: string;
  onDraftChange: (value: string) => void;
  onStartEdit: (rowIndex: number, column: string, currentValue: PreviewCell | undefined) => void;
  onCommit: (rowIndex: number, column: string, nextTarget: EditingCell | null, fromBlur?: boolean) => void;
  onCancel: (rowIndex: number, column: string) => void;
  onKeyNav: (
    event: KeyboardEvent<HTMLInputElement>,
    rowIndex: number,
    colIndex: number,
  ) => void;
}

const SpreadsheetRow = memo(function SpreadsheetRow({
  rowIndex,
  row,
  columns,
  editingColumn,
  draftValue,
  onDraftChange,
  onStartEdit,
  onCommit,
  onCancel,
  onKeyNav,
}: SpreadsheetRowProps) {
  const handleCellClick = (
    event: MouseEvent<HTMLTableCellElement>,
    column: string,
    val: PreviewCell | undefined,
  ) => {
    if (event.ctrlKey || event.metaKey) {
      return;
    }
    if (editingColumn === column) {
      return;
    }
    onStartEdit(rowIndex, column, val);
  };

  return (
    <tr
      style={{ borderColor: "var(--border-hairline)", height: `${ROW_HEIGHT}px` }}
      className="border-b last:border-b-0"
    >
      <td
        data-raw-data-cell="true"
        data-column-name="row_index"
        data-column-kind="index"
        style={{ color: "var(--ink-muted)" }}
        className="px-2.5 py-1 text-[11px] select-none"
      >
        {rowIndex + 1}
      </td>
      {columns.map((col, colIndex) => {
        const val = row[col.name];
        const isEditing = editingColumn === col.name;
        const mappedLabel = formatCellValueLabel(val, col);
        return (
          <td
            key={col.name}
            data-testid={`cell-${rowIndex}-${col.name}`}
            data-raw-data-cell="true"
            data-column-name={col.name}
            data-column-kind={col.kind}
            data-row-index={rowIndex}
            title={!isEditing && mappedLabel ? `Raw value: ${String(val)}` : undefined}
            onClick={(event) => handleCellClick(event, col.name, val)}
            style={{
              color: col.kind === "numeric" ? "var(--ink-primary)" : "var(--ink-secondary)",
              backgroundColor: isEditing ? "var(--bg-subtle)" : undefined,
            }}
            className={`cursor-text px-2 py-0.5 whitespace-nowrap ${
              col.kind === "numeric" && !mappedLabel ? "font-mono" : ""
            }`}
          >
            {isEditing ? (
              <input
                type="text"
                autoFocus
                data-testid={`cell-input-${rowIndex}-${col.name}`}
                data-raw-data-cell="true"
                data-column-name={col.name}
                data-column-kind={col.kind}
                aria-label={`Edit ${col.name} row ${rowIndex + 1}`}
                value={draftValue}
                onChange={(event) => onDraftChange(event.target.value)}
                onBlur={() => onCommit(rowIndex, col.name, null, true)}
                onKeyDown={(event) => {
                  if (event.key === "Escape") {
                    event.preventDefault();
                    onCancel(rowIndex, col.name);
                    return;
                  }
                  onKeyNav(event, rowIndex, colIndex);
                }}
                style={{
                  backgroundColor: "var(--bg-surface)",
                  borderColor: "var(--accent)",
                  color: "var(--ink-primary)",
                }}
                className="w-full min-w-[4.5rem] rounded border px-1.5 py-0.5 text-xs focus:outline-none"
              />
            ) : val === null || val === undefined ? (
              <span style={{ color: "var(--ink-muted)" }} className="italic">
                NA
              </span>
            ) : (
              mappedLabel ?? String(val)
            )}
          </td>
        );
      })}
    </tr>
  );
});

export function EditableSpreadsheetGrid({
  columns,
  rows,
  totalRowCount,
  isLoading,
  isSaving,
  expanded,
  activeVariableColumn,
  onSelectVariable,
  onCommitCell,
}: EditableSpreadsheetGridProps) {
  const [editing, setEditing] = useState<EditingCell | null>(null);
  const [draftValue, setDraftValue] = useState("");
  const [scrollTop, setScrollTop] = useState(0);
  const [viewportHeight, setViewportHeight] = useState(DEFAULT_VIEWPORT_HEIGHT);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const handledCellKeyRef = useRef<string | null>(null);

  const scrollRowIntoView = useCallback(
    (targetRowIndex: number) => {
      if (rows.length <= VIRTUALIZE_THRESHOLD) {
        return;
      }
      const el = containerRef.current;
      const currentHeight =
        el && el.clientHeight > 0
          ? el.clientHeight
          : viewportHeight > 0
            ? viewportHeight
            : DEFAULT_VIEWPORT_HEIGHT;
      const bodyViewport = Math.max(ROW_HEIGHT, currentHeight - HEADER_HEIGHT);
      const rowTop = targetRowIndex * ROW_HEIGHT;
      const rowBottom = rowTop + ROW_HEIGHT;
      let nextScrollTop = scrollTop;
      if (rowTop < scrollTop) {
        nextScrollTop = rowTop;
      } else if (rowBottom > scrollTop + bodyViewport) {
        nextScrollTop = Math.max(0, rowBottom - bodyViewport);
      }
      if (nextScrollTop !== scrollTop) {
        if (el) {
          el.scrollTop = nextScrollTop;
        }
        setScrollTop(nextScrollTop);
      }
    },
    [rows.length, scrollTop, viewportHeight],
  );

  const startEdit = useCallback(
    (rowIndex: number, column: string, currentValue: PreviewCell | undefined) => {
      handledCellKeyRef.current = null;
      setEditing({ rowIndex, column });
      setDraftValue(cellToDraft(currentValue));
    },
    [],
  );

  const commitActive = useCallback(
    (rowIndex: number, column: string, nextTarget: EditingCell | null, fromBlur = false) => {
      const cellKey = `${rowIndex}:${column}`;
      if (fromBlur && handledCellKeyRef.current === cellKey) {
        handledCellKeyRef.current = null;
        return;
      }
      if (!editing || editing.rowIndex !== rowIndex || editing.column !== column) {
        return;
      }
      const original = cellToDraft(rows[rowIndex]?.[column]);
      const trimmedDraft = draftValue.trim();
      const changed = trimmedDraft !== original.trim();

      if (!fromBlur) {
        handledCellKeyRef.current = cellKey;
      } else {
        handledCellKeyRef.current = null;
      }

      if (nextTarget !== null) {
        scrollRowIntoView(nextTarget.rowIndex);
        const nextRow = rows[nextTarget.rowIndex];
        setEditing(nextTarget);
        setDraftValue(cellToDraft(nextRow?.[nextTarget.column]));
      } else {
        setEditing(null);
        setDraftValue("");
      }

      if (changed) {
        void onCommitCell(rowIndex, column, trimmedDraft === "" ? null : trimmedDraft);
      }
    },
    [draftValue, editing, onCommitCell, rows, scrollRowIntoView],
  );

  const cancelActive = useCallback((rowIndex: number, column: string) => {
    handledCellKeyRef.current = `${rowIndex}:${column}`;
    setEditing(null);
    setDraftValue("");
  }, []);

  const handleKeyNav = useCallback(
    (event: KeyboardEvent<HTMLInputElement>, rowIndex: number, colIndex: number) => {
      const column = columns[colIndex]?.name;
      if (!column) {
        return;
      }
      if (event.key === "Enter") {
        event.preventDefault();
        const nextRow = rowIndex + 1;
        if (nextRow < rows.length) {
          commitActive(rowIndex, column, { rowIndex: nextRow, column });
        } else {
          commitActive(rowIndex, column, null);
        }
        return;
      }
      if (event.key === "Tab") {
        event.preventDefault();
        const step = event.shiftKey ? -1 : 1;
        const flatIndex = rowIndex * columns.length + colIndex + step;
        const maxIndex = rows.length * columns.length - 1;
        if (flatIndex >= 0 && flatIndex <= maxIndex) {
          const nextRow = Math.floor(flatIndex / columns.length);
          const nextCol = columns[flatIndex % columns.length]?.name ?? column;
          commitActive(rowIndex, column, { rowIndex: nextRow, column: nextCol });
        } else {
          commitActive(rowIndex, column, null);
        }
      }
    },
    [columns, commitActive, rows.length],
  );

  const shouldVirtualize = rows.length > VIRTUALIZE_THRESHOLD;
  const effectiveHeight = viewportHeight > 0 ? viewportHeight : DEFAULT_VIEWPORT_HEIGHT;
  const startIndex = shouldVirtualize
    ? Math.max(0, Math.floor(scrollTop / ROW_HEIGHT) - OVERSCAN)
    : 0;
  const endIndex = shouldVirtualize
    ? Math.min(rows.length, Math.ceil((scrollTop + effectiveHeight) / ROW_HEIGHT) + OVERSCAN)
    : rows.length;
  const topSpacerHeight = startIndex * ROW_HEIGHT;
  const bottomSpacerHeight = Math.max(0, (rows.length - endIndex) * ROW_HEIGHT);
  const visibleRows = rows.slice(startIndex, endIndex);

  return (
    <div className="space-y-1.5">
      <div
        ref={containerRef}
        data-testid="spreadsheet-grid"
        onScroll={(event) => {
          if (!shouldVirtualize) {
            return;
          }
          const el = event.currentTarget;
          setScrollTop(el.scrollTop);
          if (el.clientHeight > 0 && el.clientHeight !== viewportHeight) {
            setViewportHeight(el.clientHeight);
          }
        }}
        style={{ borderColor: "var(--border-hairline)" }}
        className={`${expanded ? "max-h-[420px]" : "max-h-60"} overflow-auto rounded-xl border`}
      >
        {rows.length === 0 ? (
          <div style={{ color: "var(--ink-muted)" }} className="p-4 text-center text-xs">
            {isLoading ? "Loading dataset..." : "No dataset loaded."}
          </div>
        ) : (
          <table className="w-full border-collapse text-left text-xs tabular-nums">
            <thead
              style={{
                backgroundColor: "var(--bg-subtle)",
                color: "var(--ink-secondary)",
              }}
              className="sticky top-0 z-10 text-[11px] font-semibold"
            >
              <tr>
                <th
                  style={{ borderColor: "var(--border-hairline)", color: "var(--ink-muted)" }}
                  className="border-b px-2.5 py-1.5"
                >
                  #
                </th>
                {columns.map((col) => {
                  const isActive = activeVariableColumn === col.name;
                  return (
                    <th
                      key={col.name}
                      style={{
                        borderColor: "var(--border-hairline)",
                        backgroundColor: isActive ? "var(--accent-soft)" : undefined,
                      }}
                      className="border-b px-2.5 py-1.5 whitespace-nowrap"
                    >
                      {onSelectVariable ? (
                        <button
                          type="button"
                          data-testid={`column-header-${col.name}`}
                          title={col.label ?? `Edit ${col.name}`}
                          onClick={(event) => {
                            if (!event.ctrlKey && !event.metaKey) {
                              onSelectVariable(col.name);
                            }
                          }}
                          className="inline-flex cursor-pointer items-center gap-1 hover:opacity-80"
                        >
                          <span>{col.name}</span>
                          <span
                            style={{ color: "var(--ink-muted)" }}
                            className="text-[9px] font-medium uppercase"
                          >
                            {getMeasureBadge(col)}
                          </span>
                        </button>
                      ) : (
                        col.name
                      )}
                    </th>
                  );
                })}
              </tr>
            </thead>
            <tbody style={{ backgroundColor: "var(--bg-surface)" }}>
              {topSpacerHeight > 0 && (
                <tr aria-hidden="true" style={{ height: `${topSpacerHeight}px` }}>
                  <td colSpan={columns.length + 1} className="p-0" />
                </tr>
              )}
              {visibleRows.map((row, offset) => {
                const rowIndex = startIndex + offset;
                const editingColumn = editing?.rowIndex === rowIndex ? editing.column : null;
                return (
                  <SpreadsheetRow
                    key={rowIndex}
                    rowIndex={rowIndex}
                    row={row}
                    columns={columns}
                    editingColumn={editingColumn}
                    draftValue={editingColumn !== null ? draftValue : ""}
                    onDraftChange={setDraftValue}
                    onStartEdit={startEdit}
                    onCommit={commitActive}
                    onCancel={cancelActive}
                    onKeyNav={handleKeyNav}
                  />
                );
              })}
              {bottomSpacerHeight > 0 && (
                <tr aria-hidden="true" style={{ height: `${bottomSpacerHeight}px` }}>
                  <td colSpan={columns.length + 1} className="p-0" />
                </tr>
              )}
            </tbody>
          </table>
        )}
      </div>

      {rows.length > 0 && (
        <div
          style={{ color: "var(--ink-muted)" }}
          className="flex items-center justify-between text-[11px]"
        >
          <span>
            {rows.length < totalRowCount
              ? `Showing ${rows.length} of ${totalRowCount} rows`
              : `Showing all ${rows.length} rows`}{" "}
            (click any cell to edit)
          </span>
          {isSaving && (
            <span style={{ color: "var(--accent)" }} className="font-medium">
              Saving...
            </span>
          )}
        </div>
      )}
    </div>
  );
}
