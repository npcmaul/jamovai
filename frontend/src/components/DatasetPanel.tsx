import { Maximize2, Minimize2, Upload } from "lucide-react";
import { type ChangeEvent, useRef, useState } from "react";
import { useWorkspaceStore } from "../store/workspaceStore";
import { EditableSpreadsheetGrid } from "./EditableSpreadsheetGrid";

export function DatasetPanel() {
  const datasets = useWorkspaceStore((s) => s.datasets);
  const activeDatasetId = useWorkspaceStore((s) => s.activeDatasetId);
  const columns = useWorkspaceStore((s) => s.columns);
  const previewRows = useWorkspaceStore((s) => s.previewRows);
  const isLoadingDataset = useWorkspaceStore((s) => s.isLoadingDataset);
  const uploadError = useWorkspaceStore((s) => s.uploadError);
  const isSavingCell = useWorkspaceStore((s) => s.isSavingCell);
  const editError = useWorkspaceStore((s) => s.editError);
  const selectDataset = useWorkspaceStore((s) => s.selectDataset);
  const clearDataset = useWorkspaceStore((s) => s.clearDataset);
  const uploadCsv = useWorkspaceStore((s) => s.uploadCsv);
  const editDatasetCell = useWorkspaceStore((s) => s.editDatasetCell);
  const [expanded, setExpanded] = useState(false);

  const activeDataset = datasets.find((ds) => ds.id === activeDatasetId) ?? null;

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const handleFileChange = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (file) {
      void uploadCsv(file);
    }
    event.target.value = "";
  };

  const handleDatasetChange = (value: string) => {
    if (!value) {
      clearDataset();
      return;
    }
    void selectDataset(value);
  };

  return (
    <section
      data-explain-section="Dataset Panel"
      data-card-accent="indigo"
      style={{
        backgroundColor: "var(--bg-control-card)",
        borderColor: "var(--border-hairline)",
        borderLeftColor: "var(--accent-indigo)",
        color: "var(--ink-primary)",
      }}
      className="overflow-hidden rounded-xl border border-l-4 shadow-2xs"
    >
      <div
        style={{
          borderColor: "var(--border-hairline)",
          backgroundColor: "var(--card-header-indigo)",
        }}
        className="flex items-center justify-between border-b px-4 py-3"
      >
        <div>
          <h2
            style={{ color: "var(--accent-indigo)" }}
            className="text-xs font-semibold tracking-wide uppercase"
          >
            Dataset
          </h2>
          <p style={{ color: "var(--ink-muted)" }} className="text-[11px]">
            Editable local sheet - raw rows stay on this machine
          </p>
        </div>

        <div className="flex items-center gap-1.5">
          {previewRows.length > 0 && (
            <button
              type="button"
              data-testid="toggle-sheet-expand"
              onClick={() => setExpanded((prev) => !prev)}
              aria-label={expanded ? "Compact spreadsheet view" : "Expand spreadsheet view"}
              style={{
                backgroundColor: "var(--bg-subtle)",
                borderColor: "var(--border-hairline)",
                color: "var(--ink-secondary)",
              }}
              className="inline-flex items-center gap-1 rounded-xl border px-2 py-1.5 text-xs font-medium transition hover:opacity-85"
            >
              {expanded ? (
                <Minimize2 className="h-3.5 w-3.5" />
              ) : (
                <Maximize2 className="h-3.5 w-3.5" />
              )}
            </button>
          )}
          <input
            ref={fileInputRef}
            type="file"
            accept=".csv,text/csv"
            onChange={handleFileChange}
            className="hidden"
            aria-label="Upload CSV file"
          />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            disabled={isLoadingDataset}
            style={{
              backgroundColor: "var(--bg-subtle)",
              borderColor: "var(--border-hairline)",
              color: "var(--ink-primary)",
            }}
            className="inline-flex items-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-xs font-medium transition hover:opacity-85 disabled:opacity-50"
          >
            <Upload style={{ color: "var(--ink-muted)" }} className="h-3.5 w-3.5" />
            <span>Upload CSV</span>
          </button>
        </div>
      </div>

      <div className="space-y-3 p-4">
        <div>
          <label
            htmlFor="dataset-select"
            style={{ color: "var(--ink-secondary)" }}
            className="mb-1 block text-xs font-medium"
          >
            Active Dataset
          </label>
          <select
            id="dataset-select"
            value={activeDatasetId ?? ""}
            onChange={(e) => handleDatasetChange(e.target.value)}
            disabled={isLoadingDataset}
            style={{
              backgroundColor: "var(--bg-surface)",
              borderColor: "var(--border-hairline)",
              color: "var(--ink-primary)",
            }}
            className="w-full rounded-xl border px-2.5 py-1.5 text-xs focus:outline-none"
          >
            <option value="">No dataset (empty workspace)</option>
            {datasets.map((ds) => (
              <option key={ds.id} value={ds.id}>
                {ds.name} ({ds.row_count} rows)
              </option>
            ))}
          </select>
        </div>

        {(uploadError || editError) && (
          <div
            role="alert"
            style={{
              backgroundColor: "var(--err-bg)",
              borderColor: "var(--err-border)",
              color: "var(--err-ink)",
            }}
            className="rounded-xl border px-3 py-2 text-xs"
          >
            {uploadError ?? editError}
          </div>
        )}

        {columns.length > 0 && (
          <div className="flex flex-wrap gap-1.5">
            {columns.map((col) => (
              <span
                key={col.name}
                style={{
                  backgroundColor: "var(--bg-subtle)",
                  borderColor: "var(--border-hairline)",
                  color: "var(--ink-secondary)",
                }}
                className="inline-flex items-center gap-1 rounded-lg border px-2 py-0.5 text-[11px]"
              >
                <span style={{ color: "var(--ink-primary)" }} className="font-medium">
                  {col.name}
                </span>
                <span
                  style={{
                    backgroundColor: "var(--bg-surface)",
                    borderColor: "var(--border-hairline)",
                    color: "var(--ink-muted)",
                  }}
                  className="rounded border px-1 text-[10px] font-medium"
                >
                  {col.kind === "numeric" ? "num" : `cat:${col.unique_count}`}
                </span>
              </span>
            ))}
          </div>
        )}

        <EditableSpreadsheetGrid
          key={activeDatasetId ?? "empty"}
          columns={columns}
          rows={previewRows}
          totalRowCount={activeDataset?.row_count ?? previewRows.length}
          isLoading={isLoadingDataset}
          isSaving={isSavingCell}
          expanded={expanded}
          onCommitCell={editDatasetCell}
        />
      </div>
    </section>
  );
}
