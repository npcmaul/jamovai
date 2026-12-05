import type {
  DatasetListResponse,
  DatasetPreviewResponse,
  DevSettingsResponse,
  DevStatusResponse,
  IndependentTTestRequest,
  IndependentTTestResponse,
  SettingsResponse,
  SettingsUpdateRequest,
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
      if (typeof payload.detail === "string" && payload.detail.trim().length > 0) {
        detail = payload.detail;
      }
    } catch {
      // Keep default status text if response body is not JSON
    }
    throw new ApiError(detail, response.status);
  }
  return (await response.json()) as T;
}

export async function fetchDatasets(signal?: AbortSignal): Promise<DatasetListResponse> {
  const response = await fetch("/api/datasets", { signal });
  return parseResponse<DatasetListResponse>(response);
}

export async function fetchDatasetPreview(
  datasetId: string,
  limit = 15,
  signal?: AbortSignal,
): Promise<DatasetPreviewResponse> {
  const params = new URLSearchParams({ limit: String(limit) });
  const response = await fetch(
    `/api/datasets/${encodeURIComponent(datasetId)}/preview?${params.toString()}`,
    { signal },
  );
  return parseResponse<DatasetPreviewResponse>(response);
}

export async function uploadDatasetCsv(file: File): Promise<DatasetPreviewResponse> {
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

export async function fetchSettings(signal?: AbortSignal): Promise<SettingsResponse> {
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

export async function fetchDevStatus(signal?: AbortSignal): Promise<DevStatusResponse> {
  const response = await fetch("/api/dev/status", { signal });
  return parseResponse<DevStatusResponse>(response);
}

export async function fetchDevSettings(signal?: AbortSignal): Promise<DevSettingsResponse> {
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
