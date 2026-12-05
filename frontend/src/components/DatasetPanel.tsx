import { Upload } from "lucide-react";
import { type ChangeEvent, useRef } from "react";
import { useWorkspaceStore } from "../store/workspaceStore";

export function DatasetPanel() {
  const datasets = useWorkspaceStore((s) => s.datasets);
  const activeDatasetId = useWorkspaceStore((s) => s.activeDatasetId);
  const columns = useWorkspaceStore((s) => s.columns);
  const previewRows = useWorkspaceStore((s) => s.previewRows);
  const isLoadingDataset = useWorkspaceStore((s) => s.isLoadingDataset);
  const uploadError = useWorkspaceStore((s) => s.uploadError);
  const selectDataset = useWorkspaceStore((s) => s.selectDataset);
  const clearDataset = useWorkspaceStore((s) => s.clearDataset);
  const uploadCsv = useWorkspaceStore((s) => s.uploadCsv);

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
            Local preview only — raw rows stay on this machine
          </p>
        </div>

        <div>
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

        {uploadError && (
          <div
            role="alert"
            style={{
              backgroundColor: "var(--err-bg)",
              borderColor: "var(--err-border)",
              color: "var(--err-ink)",
            }}
            className="rounded-xl border px-3 py-2 text-xs"
          >
            {uploadError}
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

        <div
          style={{ borderColor: "var(--border-hairline)" }}
          className="max-h-52 overflow-auto rounded-xl border"
        >
          {previewRows.length === 0 ? (
            <div style={{ color: "var(--ink-muted)" }} className="p-4 text-center text-xs">
              {isLoadingDataset ? "Loading preview..." : "No dataset loaded."}
            </div>
          ) : (
            <table className="w-full border-collapse text-left text-xs tabular-nums">
              <thead
                style={{
                  backgroundColor: "var(--bg-subtle)",
                  color: "var(--ink-secondary)",
                }}
                className="sticky top-0 text-[11px] font-semibold"
              >
                <tr>
                  <th
                    style={{ borderColor: "var(--border-hairline)", color: "var(--ink-muted)" }}
                    className="border-b px-2.5 py-1.5"
                  >
                    #
                  </th>
                  {columns.map((col) => (
                    <th
                      key={col.name}
                      style={{ borderColor: "var(--border-hairline)" }}
                      className="border-b px-2.5 py-1.5"
                    >
                      {col.name}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody style={{ backgroundColor: "var(--bg-surface)" }}>
                {previewRows.map((row, idx) => (
                  <tr
                    key={idx}
                    style={{ borderColor: "var(--border-hairline)" }}
                    className="border-b last:border-b-0"
                  >
                    <td
                      data-raw-data-cell="true"
                      data-column-name="row_index"
                      data-column-kind="index"
                      style={{ color: "var(--ink-muted)" }}
                      className="px-2.5 py-1 text-[11px]"
                    >
                      {idx + 1}
                    </td>
                    {columns.map((col) => {
                      const val = row[col.name];
                      return (
                        <td
                          key={col.name}
                          data-raw-data-cell="true"
                          data-column-name={col.name}
                          data-column-kind={col.kind}
                          style={{
                            color:
                              col.kind === "numeric"
                                ? "var(--ink-primary)"
                                : "var(--ink-secondary)",
                          }}
                          className={`px-2.5 py-1 ${col.kind === "numeric" ? "font-mono" : ""}`}
                        >
                          {val === null || val === undefined ? (
                            <span style={{ color: "var(--ink-muted)" }} className="italic">
                              NA
                            </span>
                          ) : (
                            String(val)
                          )}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
        {previewRows.length > 0 && (
          <p style={{ color: "var(--ink-muted)" }} className="text-[11px]">
            Showing first {previewRows.length} rows.
          </p>
        )}
      </div>
    </section>
  );
}
