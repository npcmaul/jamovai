import { Maximize2, Minimize2, Upload } from "lucide-react";
import { type ChangeEvent, useRef, useState } from "react";
import { useT } from "../i18n";
import { useWorkspaceStore } from "../store/workspaceStore";
import { getMeasureBadge } from "../types/api";
import { EditableSpreadsheetGrid } from "./EditableSpreadsheetGrid";
import { VariableEditor } from "./VariableEditor";

export function DatasetPanel() {
  const { t } = useT();
  const datasets = useWorkspaceStore((s) => s.datasets);
  const activeDatasetId = useWorkspaceStore((s) => s.activeDatasetId);
  const columns = useWorkspaceStore((s) => s.columns);
  const previewRows = useWorkspaceStore((s) => s.previewRows);
  const isLoadingDataset = useWorkspaceStore((s) => s.isLoadingDataset);
  const uploadError = useWorkspaceStore((s) => s.uploadError);
  const isSavingCell = useWorkspaceStore((s) => s.isSavingCell);
  const editError = useWorkspaceStore((s) => s.editError);
  const editingVariableColumn = useWorkspaceStore((s) => s.editingVariableColumn);
  const isSavingVariable = useWorkspaceStore((s) => s.isSavingVariable);
  const variableError = useWorkspaceStore((s) => s.variableError);
  const selectDataset = useWorkspaceStore((s) => s.selectDataset);
  const clearDataset = useWorkspaceStore((s) => s.clearDataset);
  const uploadCsv = useWorkspaceStore((s) => s.uploadCsv);
  const editDatasetCell = useWorkspaceStore((s) => s.editDatasetCell);
  const openVariableEditor = useWorkspaceStore((s) => s.openVariableEditor);
  const closeVariableEditor = useWorkspaceStore((s) => s.closeVariableEditor);
  const updateVariableMetadata = useWorkspaceStore((s) => s.updateVariableMetadata);
  const [expanded, setExpanded] = useState(false);

  const activeDataset = datasets.find((ds) => ds.id === activeDatasetId) ?? null;
  const editingColumn = columns.find((col) => col.name === editingVariableColumn) ?? null;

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
      data-explain-section={t("data.section")}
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
            {t("data.title")}
          </h2>
          <p style={{ color: "var(--ink-muted)" }} className="text-[11px]">
            {t("data.subtitle")}
          </p>
        </div>

        <div className="flex items-center gap-1.5">
          {previewRows.length > 0 && (
            <button
              type="button"
              data-testid="toggle-sheet-expand"
              onClick={() => setExpanded((prev) => !prev)}
              aria-label={expanded ? t("data.compactSheet") : t("data.expandSheet")}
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
            aria-label={t("data.uploadAria")}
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
            <span>{t("data.upload")}</span>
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
            {t("data.activeLabel")}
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
            <option value="">{t("data.noneOption")}</option>
            {datasets.map((ds) => (
              <option key={ds.id} value={ds.id}>
                {ds.name} ({ds.row_count} {t("topbar.rows")})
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
            {columns.map((col) => {
              const isSelected = editingVariableColumn === col.name;
              const badge = getMeasureBadge(col);
              return (
                <button
                  key={col.name}
                  type="button"
                  data-testid={`variable-chip-${col.name}`}
                  title={col.label ?? t("data.editChip", { name: col.name })}
                  onClick={(event) => {
                    if (!event.ctrlKey && !event.metaKey) {
                      openVariableEditor(col.name);
                    }
                  }}
                  style={{
                    backgroundColor: isSelected ? "var(--accent-soft)" : "var(--bg-subtle)",
                    borderColor: isSelected ? "var(--accent)" : "var(--border-hairline)",
                    color: isSelected ? "var(--accent-soft-ink)" : "var(--ink-secondary)",
                  }}
                  className="inline-flex cursor-pointer items-center gap-1 rounded-lg border px-2 py-0.5 text-[11px] transition hover:opacity-85"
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
                    {col.kind === "numeric" ? badge : `${badge}:${col.unique_count}`}
                  </span>
                </button>
              );
            })}
          </div>
        )}

        {editingColumn && (
          <VariableEditor
            key={`${activeDatasetId ?? ""}:${editingColumn.name}:${editingColumn.kind}`}
            column={editingColumn}
            columns={columns}
            rows={previewRows}
            isSaving={isSavingVariable}
            error={variableError}
            onSave={updateVariableMetadata}
            onClose={closeVariableEditor}
          />
        )}

        <EditableSpreadsheetGrid
          key={activeDatasetId ?? "empty"}
          columns={columns}
          rows={previewRows}
          totalRowCount={activeDataset?.row_count ?? previewRows.length}
          isLoading={isLoadingDataset}
          isSaving={isSavingCell}
          expanded={expanded}
          activeVariableColumn={editingVariableColumn}
          onSelectVariable={openVariableEditor}
          onCommitCell={editDatasetCell}
        />
      </div>
    </section>
  );
}
