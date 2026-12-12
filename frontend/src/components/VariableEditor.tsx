import { type FormEvent, type KeyboardEvent, useMemo, useState } from "react";
import {
  getColumnMeasureType,
  normalizeLevelKey,
  type ColumnInfo,
  type MeasureType,
  type PreviewRow,
  type VariableUpdateRequest,
} from "../types/api";

interface VariableEditorProps {
  column: ColumnInfo;
  columns: ColumnInfo[];
  rows: PreviewRow[];
  isSaving: boolean;
  error: string | null;
  onSave: (columnName: string, update: VariableUpdateRequest) => Promise<boolean>;
  onClose: () => void;
}

const MAX_VALUE_LABEL_LEVELS = 20;

const MEASURE_OPTIONS: { value: MeasureType; label: string; hint: string }[] = [
  { value: "nominal", label: "Nominal", hint: "Unordered categories or group labels" },
  { value: "ordinal", label: "Ordinal", hint: "Ordered levels or ranks" },
  { value: "continuous", label: "Continuous", hint: "Numeric interval/ratio measurements" },
];

function extractLevelKeys(
  rows: PreviewRow[],
  column: ColumnInfo,
): { keys: string[]; totalUnique: number } {
  const isNumeric = column.kind === "numeric";
  const seen = new Set<string>();
  const ordered: string[] = [];

  for (const existingKey of Object.keys(column.value_labels ?? {})) {
    const normalized = normalizeLevelKey(existingKey, isNumeric);
    if (normalized && !seen.has(normalized)) {
      seen.add(normalized);
      ordered.push(normalized);
    }
  }

  for (const row of rows) {
    const key = normalizeLevelKey(row[column.name], isNumeric);
    if (key && !seen.has(key)) {
      seen.add(key);
      ordered.push(key);
    }
  }

  return {
    keys: ordered.slice(0, MAX_VALUE_LABEL_LEVELS),
    totalUnique: ordered.length,
  };
}

export function VariableEditor({
  column,
  columns,
  rows,
  isSaving,
  error,
  onSave,
  onClose,
}: VariableEditorProps) {
  const [draftName, setDraftName] = useState(column.name);
  const [draftMeasure, setDraftMeasure] = useState<MeasureType>(getColumnMeasureType(column));
  const [draftLabel, setDraftLabel] = useState(column.label ?? "");
  const [draftValueLabels, setDraftValueLabels] = useState<Record<string, string>>(() => {
    const initial: Record<string, string> = {};
    const isNumeric = column.kind === "numeric";
    for (const [key, text] of Object.entries(column.value_labels ?? {})) {
      const normalized = normalizeLevelKey(key, isNumeric);
      if (normalized && !(normalized in initial)) {
        initial[normalized] = text;
      }
    }
    return initial;
  });
  const [localError, setLocalError] = useState<string | null>(null);

  const { keys: levelKeys, totalUnique } = useMemo(
    () => extractLevelKeys(rows, column),
    [rows, column],
  );

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const cleanedName = draftName.trim();
    if (!cleanedName) {
      setLocalError("Variable name cannot be empty.");
      return;
    }
    if (
      cleanedName !== column.name &&
      columns.some((other) => other.name === cleanedName)
    ) {
      setLocalError(`Variable '${cleanedName}' already exists.`);
      return;
    }
    if (column.kind === "categorical" && draftMeasure === "continuous") {
      setLocalError("Categorical columns cannot be Continuous.");
      return;
    }
    setLocalError(null);

    const cleanedValueLabels: Record<string, string> = {};
    for (const [key, labelText] of Object.entries(draftValueLabels)) {
      const cleaned = labelText.trim();
      if (cleaned) {
        cleanedValueLabels[key] = cleaned;
      }
    }

    await onSave(column.name, {
      name: cleanedName,
      measure_type: draftMeasure,
      label: draftLabel.trim() || null,
      value_labels: cleanedValueLabels,
    });
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLElement>) => {
    if (event.key === "Escape") {
      event.preventDefault();
      onClose();
    }
  };

  const activeError = localError ?? error;

  return (
    <form
      data-testid="variable-editor"
      onSubmit={(e) => void handleSubmit(e)}
      onKeyDown={handleKeyDown}
      style={{
        backgroundColor: "var(--bg-subtle)",
        borderColor: "var(--border-hairline)",
        borderLeftColor: "var(--accent)",
      }}
      className="space-y-3 rounded-xl border border-l-4 p-3 text-xs"
    >
      <div className="flex items-center justify-between gap-2">
        <div className="min-w-0">
          <p
            style={{ color: "var(--accent-indigo)" }}
            className="text-[10px] font-semibold tracking-wider uppercase"
          >
            Variable Setup
          </p>
          <p style={{ color: "var(--ink-primary)" }} className="truncate font-semibold">
            {column.name}
          </p>
        </div>
        <div className="flex items-center gap-1.5">
          <span
            style={{
              backgroundColor: "var(--bg-control-card)",
              borderColor: "var(--border-hairline)",
              color: "var(--ink-muted)",
            }}
            className="rounded border px-1.5 py-0.5 text-[10px] font-medium"
          >
            {column.kind}
          </span>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close variable editor"
            style={{
              borderColor: "var(--border-hairline)",
              color: "var(--ink-secondary)",
            }}
            className="rounded border px-1.5 py-0.5 text-[11px] hover:opacity-80"
          >
            Close
          </button>
        </div>
      </div>

      {activeError && (
        <div
          role="alert"
          style={{
            backgroundColor: "var(--err-bg)",
            borderColor: "var(--err-border)",
            color: "var(--err-ink)",
          }}
          className="rounded-lg border px-2.5 py-1.5 text-[11px]"
        >
          {activeError}
        </div>
      )}

      <div className="grid grid-cols-1 gap-2.5">
        <div>
          <label
            htmlFor="variable-name-input"
            style={{ color: "var(--ink-secondary)" }}
            className="mb-1 block text-[11px] font-medium"
          >
            Variable Name
          </label>
          <input
            id="variable-name-input"
            data-testid="variable-name-input"
            type="text"
            value={draftName}
            maxLength={64}
            onChange={(e) => {
              setDraftName(e.target.value);
              if (localError) {
                setLocalError(null);
              }
            }}
            style={{
              backgroundColor: "var(--bg-control-card)",
              borderColor: "var(--border-hairline)",
              color: "var(--ink-primary)",
            }}
            className="w-full rounded-lg border px-2.5 py-1.5 text-xs focus:outline-none"
          />
        </div>

        <div>
          <span
            style={{ color: "var(--ink-secondary)" }}
            className="mb-1 block text-[11px] font-medium"
          >
            Measure Type
          </span>
          <div className="grid grid-cols-3 gap-1.5">
            {MEASURE_OPTIONS.map((option) => {
              const disabled = column.kind === "categorical" && option.value === "continuous";
              const active = draftMeasure === option.value;
              return (
                <button
                  key={option.value}
                  type="button"
                  data-testid={`measure-type-${option.value}`}
                  disabled={disabled}
                  title={
                    disabled
                      ? "Continuous requires numeric values in all non-empty cells"
                      : option.hint
                  }
                  onClick={() => {
                    setDraftMeasure(option.value);
                    if (localError) {
                      setLocalError(null);
                    }
                  }}
                  style={
                    active
                      ? {
                          backgroundColor: "var(--accent)",
                          borderColor: "var(--accent)",
                          color: "var(--accent-fg)",
                        }
                      : {
                          backgroundColor: "var(--bg-control-card)",
                          borderColor: "var(--border-hairline)",
                          color: "var(--ink-primary)",
                        }
                  }
                  className="truncate rounded-lg border px-1.5 py-1 text-[11px] font-medium transition disabled:cursor-not-allowed disabled:opacity-45"
                >
                  {option.label}
                </button>
              );
            })}
          </div>
          {column.kind === "categorical" && (
            <p style={{ color: "var(--ink-muted)" }} className="mt-1 text-[10px]">
              Categorical columns support Nominal or Ordinal only.
            </p>
          )}
        </div>

        <div>
          <label
            htmlFor="variable-label-input"
            style={{ color: "var(--ink-secondary)" }}
            className="mb-1 block text-[11px] font-medium"
          >
            Description / Label
          </label>
          <input
            id="variable-label-input"
            data-testid="variable-label-input"
            type="text"
            value={draftLabel}
            maxLength={160}
            placeholder="Optional descriptive label for tables & syntax"
            onChange={(e) => setDraftLabel(e.target.value)}
            style={{
              backgroundColor: "var(--bg-control-card)",
              borderColor: "var(--border-hairline)",
              color: "var(--ink-primary)",
            }}
            className="w-full rounded-lg border px-2.5 py-1.5 text-xs focus:outline-none"
          />
        </div>

        {levelKeys.length > 0 && (
          <div
            data-raw-data-cell="true"
            data-column-name={column.name}
            data-column-kind={column.kind}
            className="space-y-1.5"
          >
            <div className="flex items-center justify-between">
              <span
                style={{ color: "var(--ink-secondary)" }}
                className="text-[11px] font-medium"
              >
                Value Labels (Levels)
              </span>
              {totalUnique > MAX_VALUE_LABEL_LEVELS && (
                <span style={{ color: "var(--ink-muted)" }} className="text-[10px]">
                  Showing {MAX_VALUE_LABEL_LEVELS} of {totalUnique}
                </span>
              )}
            </div>
            <div className="max-h-36 space-y-1 overflow-y-auto pr-1">
              {levelKeys.map((key) => (
                <div
                  key={key}
                  data-raw-data-cell="true"
                  data-column-name={column.name}
                  data-column-kind={column.kind}
                  className="flex items-center gap-2"
                >
                  <span
                    data-raw-data-cell="true"
                    data-column-name={column.name}
                    data-column-kind={column.kind}
                    style={{
                      backgroundColor: "var(--bg-control-card)",
                      borderColor: "var(--border-hairline)",
                      color: "var(--ink-secondary)",
                    }}
                    className="w-20 shrink-0 truncate rounded border px-1.5 py-1 font-mono text-[11px]"
                    title={key}
                  >
                    {key}
                  </span>
                  <input
                    data-raw-data-cell="true"
                    data-column-name={column.name}
                    data-column-kind={column.kind}
                    data-testid={`value-label-input-${key}`}
                    type="text"
                    maxLength={80}
                    placeholder="Display label"
                    value={draftValueLabels[key] ?? ""}
                    onChange={(e) =>
                      setDraftValueLabels((prev) => ({
                        ...prev,
                        [key]: e.target.value,
                      }))
                    }
                    style={{
                      backgroundColor: "var(--bg-control-card)",
                      borderColor: "var(--border-hairline)",
                      color: "var(--ink-primary)",
                    }}
                    className="min-w-0 flex-1 rounded border px-2 py-1 text-[11px] focus:outline-none"
                  />
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      <div className="flex items-center justify-end gap-2 pt-1">
        <button
          type="button"
          data-testid="variable-cancel-btn"
          onClick={onClose}
          disabled={isSaving}
          style={{
            backgroundColor: "var(--bg-control-card)",
            borderColor: "var(--border-hairline)",
            color: "var(--ink-secondary)",
          }}
          className="rounded-lg border px-2.5 py-1 text-xs font-medium hover:opacity-85 disabled:opacity-50"
        >
          Cancel
        </button>
        <button
          type="submit"
          data-testid="variable-save-btn"
          disabled={isSaving}
          style={{
            backgroundColor: "var(--accent-indigo)",
            borderColor: "var(--accent-indigo)",
            color: "#ffffff",
          }}
          className="rounded-lg border px-3 py-1 text-xs font-medium transition hover:opacity-90 disabled:opacity-50"
        >
          {isSaving ? "Saving..." : "Apply"}
        </button>
      </div>
    </form>
  );
}
