import type {
  CellEdit,
  DatasetCellUpdateResponse,
  DatasetListResponse,
  DatasetPreviewResponse,
  DescriptivesRequest,
  DescriptivesResponse,
  DevSettingsResponse,
  DevStatusResponse,
  IndependentTTestRequest,
  IndependentTTestResponse,
  OneSampleTTestRequest,
  OneSampleTTestResponse,
  PairedTTestRequest,
  PairedTTestResponse,
  OneWayAnovaRequest,
  OneWayAnovaResponse,
  SettingsResponse,
  SettingsUpdateRequest,
  VariableUpdateRequest,
  VariableUpdateResponse,
} from "../types/api";

export class ApiError extends Error {
  status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = "ApiError";
    this.status = status;
  }
}

async function parseResponse<T>(response: Response): Promise<T> {
  if (!response.ok) {
    let detail = `Request failed (${response.status})`;
    try {
      const payload = (await response.json()) as { detail?: unknown };
      if (
        typeof payload.detail === "string" &&
        payload.detail.trim().length > 0
      ) {
        detail = payload.detail;
      } else if (Array.isArray(payload.detail)) {
        const messages = payload.detail
          .map((item) =>
            item &&
            typeof item === "object" &&
            "msg" in item &&
            typeof item.msg === "string"
              ? item.msg
              : null,
          )
          .filter(
            (msg): msg is string => msg !== null && msg.trim().length > 0,
          );
        if (messages.length > 0) {
          detail = messages.join("; ");
        }
      }
    } catch {
      // Keep default status text if response body is not JSON
    }
    throw new ApiError(detail, response.status);
  }
  return (await response.json()) as T;
}

export async function fetchDatasets(
  signal?: AbortSignal,
): Promise<DatasetListResponse> {
  const response = await fetch("/api/datasets", { signal });
  return parseResponse<DatasetListResponse>(response);
}

export async function fetchDatasetPreview(
  datasetId: string,
  limit = 5000,
  signal?: AbortSignal,
): Promise<DatasetPreviewResponse> {
  const params = new URLSearchParams({ limit: String(limit) });
  const response = await fetch(
    `/api/datasets/${encodeURIComponent(datasetId)}/preview?${params.toString()}`,
    { signal },
  );
  return parseResponse<DatasetPreviewResponse>(response);
}

export async function patchDatasetCells(
  datasetId: string,
  edits: CellEdit[],
  signal?: AbortSignal,
): Promise<DatasetCellUpdateResponse> {
  const response = await fetch(
    `/api/datasets/${encodeURIComponent(datasetId)}/cells`,
    {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ edits }),
      signal,
    },
  );
  return parseResponse<DatasetCellUpdateResponse>(response);
}

export async function patchDatasetVariable(
  datasetId: string,
  columnName: string,
  update: VariableUpdateRequest,
  signal?: AbortSignal,
): Promise<VariableUpdateResponse> {
  const response = await fetch(
    `/api/datasets/${encodeURIComponent(datasetId)}/variables/${encodeURIComponent(columnName)}`,
    {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(update),
      signal,
    },
  );
  return parseResponse<VariableUpdateResponse>(response);
}

export async function uploadDatasetCsv(
  file: File,
): Promise<DatasetPreviewResponse> {
  const formData = new FormData();
  formData.append("file", file);
  const response = await fetch("/api/datasets/upload", {
    method: "POST",
    body: formData,
  });
  return parseResponse<DatasetPreviewResponse>(response);
}

export async function runIndependentTTest(
  request: IndependentTTestRequest,
  signal?: AbortSignal,
): Promise<IndependentTTestResponse> {
  const response = await fetch("/api/analyze/independent-ttest", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(request),
    signal,
  });
  return parseResponse<IndependentTTestResponse>(response);
}

export async function runPairedTTest(
  request: PairedTTestRequest,
  signal?: AbortSignal,
): Promise<PairedTTestResponse> {
  const response = await fetch("/api/analyze/paired-ttest", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(request),
    signal,
  });
  return parseResponse<PairedTTestResponse>(response);
}

export async function runOneSampleTTest(
  request: OneSampleTTestRequest,
  signal?: AbortSignal,
): Promise<OneSampleTTestResponse> {
  const response = await fetch("/api/analyze/one-sample-ttest", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(request),
    signal,
  });
  return parseResponse<OneSampleTTestResponse>(response);
}

export async function runDescriptives(
  request: DescriptivesRequest,
  signal?: AbortSignal,
): Promise<DescriptivesResponse> {
  const response = await fetch("/api/analyze/descriptives", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(request),
    signal,
  });
  return parseResponse<DescriptivesResponse>(response);
}

export async function runOneWayAnova(
  request: OneWayAnovaRequest,
  signal?: AbortSignal,
): Promise<OneWayAnovaResponse> {
  const response = await fetch("/api/analyze/one-way-anova", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(request),
    signal,
  });
  return parseResponse<OneWayAnovaResponse>(response);
}

export async function fetchSettings(
  signal?: AbortSignal,
): Promise<SettingsResponse> {
  const response = await fetch("/api/settings", { signal });
  return parseResponse<SettingsResponse>(response);
}

export async function updateSettings(
  payload: SettingsUpdateRequest,
): Promise<SettingsResponse> {
  const response = await fetch("/api/settings", {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  return parseResponse<SettingsResponse>(response);
}

export async function fetchDevStatus(
  signal?: AbortSignal,
): Promise<DevStatusResponse> {
  const response = await fetch("/api/dev/status", { signal });
  return parseResponse<DevStatusResponse>(response);
}

export async function fetchDevSettings(
  signal?: AbortSignal,
): Promise<DevSettingsResponse> {
  const response = await fetch("/api/dev/settings", { signal });
  return parseResponse<DevSettingsResponse>(response);
}

export async function updateDevSettings(
  payload: SettingsUpdateRequest,
): Promise<DevSettingsResponse> {
  const response = await fetch("/api/dev/settings", {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  return parseResponse<DevSettingsResponse>(response);
}
