import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { App } from "../src/App";
import type { ExplainTransport } from "../src/api/explainSocket";
import { setExplainTransportForTests, useExplainStore } from "../src/store/explainStore";
import { DEFAULT_DESCRIPTIVES_OPTIONS, useWorkspaceStore } from "../src/store/workspaceStore";
import type { ColumnInfo, DescriptivesResponse, PreviewRow } from "../src/types/api";
import type { ExplainContextPayload } from "../src/types/explain";

const COLUMNS: ColumnInfo[] = [
  { name: "student_id", kind: "categorical", unique_count: 3, missing_count: 0 },
  { name: "study_method", kind: "categorical", unique_count: 2, missing_count: 0 },
  { name: "exam_score", kind: "numeric", unique_count: 3, missing_count: 0 },
];

const ROWS: PreviewRow[] = [
  { student_id: "S01_RAW_SECRET", study_method: "Spaced", exam_score: 80 },
  { student_id: "S02_RAW_SECRET", study_method: "Spaced", exam_score: 90 },
  { student_id: "S03_RAW_SECRET", study_method: "Crammed", exam_score: 70 },
];

function makeDescriptivesResult(mean: number, maximum = 90): DescriptivesResponse {
  return {
    analysis: {
      dataset_id: "study_scores",
      dataset_name: "study_scores.csv",
      variables: ["exam_score"],
      split_by: null,
      group_order: [],
      n_total: 3,
      n_ungrouped: 0,
      options: { ...DEFAULT_DESCRIPTIVES_OPTIONS },
    },
    rows: [
      {
        variable: "exam_score",
        group: null,
        n: 3,
        missing: 0,
        mean,
        median: 80,
        sd: 10,
        se: 5.77,
        minimum: 70,
        maximum,
        q1: 75,
        q3: 85,
        iqr: 10,
        shapiro_w: 0.99,
        shapiro_p: 0.85,
        shapiro_violated: false,
      },
    ],
    boxplots: null,
    python_syntax: "# syntax\n",
    compute_ms: 1.5,
  };
}

function seedGridWorkspace(rows: PreviewRow[] = ROWS): void {
  useWorkspaceStore.setState({
    datasets: [
      { id: "study_scores", name: "study_scores.csv", row_count: rows.length, columns: COLUMNS },
    ],
    activeDatasetId: "study_scores",
    columns: COLUMNS,
    previewRows: rows,
    dependentVar: "exam_score",
    groupingVar: "study_method",
    activeAnalysis: "descriptives",
    descriptivesVariables: ["exam_score"],
    descriptivesSplitBy: "",
    descriptivesOptions: { ...DEFAULT_DESCRIPTIVES_OPTIONS },
    descriptivesResult: makeDescriptivesResult(80),
  });
}

describe("Slice 2.2 Editable Spreadsheet Grid", () => {
  let sentPayloads: ExplainContextPayload[];

  beforeEach(() => {
    useWorkspaceStore.getState().resetForTests();
    useExplainStore.getState().resetForTests();
    sentPayloads = [];
    const mockTransport: ExplainTransport = {
      sendExplain: (payload) => sentPayloads.push(payload),
      sendCancel: vi.fn(),
      disconnect: vi.fn(),
    };
    setExplainTransportForTests(mockTransport);
    vi.spyOn(useWorkspaceStore.getState(), "initialize").mockResolvedValue();
    seedGridWorkspace();
  });

  afterEach(() => {
    setExplainTransportForTests(null);
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it("edits a cell inline with Enter, persists via PATCH, and reactively recomputes Descriptives", async () => {
    const patchBodies: unknown[] = [];
    const fetchMock = vi.fn().mockImplementation((url: string, init?: RequestInit) => {
      if (url === "/api/datasets/study_scores/cells" && init?.method === "PATCH") {
        patchBodies.push(JSON.parse(String(init.body)));
        return Promise.resolve(
          new Response(
            JSON.stringify({
              dataset: { id: "study_scores", name: "study_scores.csv", row_count: 3, columns: COLUMNS },
              updated_rows: {
                "0": { student_id: "S01_RAW_SECRET", study_method: "Spaced", exam_score: 110 },
              },
              compute_ms: 0.9,
            }),
            { status: 200, headers: { "Content-Type": "application/json" } },
          ),
        );
      }
      if (url === "/api/analyze/descriptives") {
        return Promise.resolve(
          new Response(JSON.stringify(makeDescriptivesResult(90, 110)), {
            status: 200,
            headers: { "Content-Type": "application/json" },
          }),
        );
      }
      return Promise.reject(new Error(`Unexpected fetch: ${url}`));
    });
    vi.stubGlobal("fetch", fetchMock);

    render(<App initialEntered />);

    fireEvent.click(screen.getByTestId("cell-0-exam_score"));
    const input = screen.getByTestId("cell-input-0-exam_score") as HTMLInputElement;
    expect(input.value).toBe("80");

    fireEvent.change(input, { target: { value: "110" } });
    fireEvent.keyDown(input, { key: "Enter" });

    await waitFor(() => expect(patchBodies).toHaveLength(1));
    expect(patchBodies[0]).toEqual({
      edits: [{ row_index: 0, column: "exam_score", value: "110" }],
    });
    await waitFor(() =>
      expect(within(screen.getByTestId("descriptives-table")).getByText("90.00")).toBeInTheDocument(),
    );
    expect(screen.getByTestId("cell-0-exam_score")).toHaveTextContent("110");
    expect(screen.getByTestId("cell-input-1-exam_score")).toBeInTheDocument();
  });

  it("cancels on Escape without fetching and sends null when clearing a cell", async () => {
    const patchBodies: unknown[] = [];
    const fetchMock = vi.fn().mockImplementation((url: string, init?: RequestInit) => {
      if (url === "/api/datasets/study_scores/cells") {
        patchBodies.push(JSON.parse(String(init?.body)));
        return Promise.resolve(
          new Response(
            JSON.stringify({
              dataset: { id: "study_scores", name: "study_scores.csv", row_count: 3, columns: COLUMNS },
              updated_rows: {
                "2": { student_id: "S03_RAW_SECRET", study_method: "Crammed", exam_score: null },
              },
              compute_ms: 0.7,
            }),
            { status: 200, headers: { "Content-Type": "application/json" } },
          ),
        );
      }
      return Promise.resolve(
        new Response(JSON.stringify(makeDescriptivesResult(85)), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        }),
      );
    });
    vi.stubGlobal("fetch", fetchMock);

    render(<App initialEntered />);

    fireEvent.click(screen.getByTestId("cell-0-exam_score"));
    const input0 = screen.getByTestId("cell-input-0-exam_score");
    fireEvent.change(input0, { target: { value: "999" } });
    fireEvent.keyDown(input0, { key: "Escape" });
    expect(screen.queryByTestId("cell-input-0-exam_score")).toBeNull();
    expect(patchBodies).toHaveLength(0);

    fireEvent.click(screen.getByTestId("cell-2-exam_score"));
    const input2 = screen.getByTestId("cell-input-2-exam_score");
    fireEvent.change(input2, { target: { value: "   " } });
    fireEvent.keyDown(input2, { key: "Enter" });

    await waitFor(() => expect(patchBodies).toHaveLength(1));
    expect(patchBodies[0]).toEqual({
      edits: [{ row_index: 2, column: "exam_score", value: null }],
    });
    await waitFor(() => expect(screen.getByTestId("cell-2-exam_score")).toHaveTextContent("NA"));
  });

  it("masks raw cell values on Ctrl/Cmd+Click both in display mode and active input mode", () => {
    render(<App initialEntered />);

    const cell = screen.getByTestId("cell-0-student_id");
    fireEvent.click(cell, { ctrlKey: true });
    expect(screen.queryByTestId("cell-input-0-student_id")).toBeNull();
    expect(sentPayloads).toHaveLength(1);
    expect(sentPayloads[0]?.target.id).toBe("dataset.column.student_id");
    expect(JSON.stringify(sentPayloads[0])).not.toContain("S01_RAW_SECRET");

    fireEvent.click(cell);
    const input = screen.getByTestId("cell-input-0-student_id");
    fireEvent.change(input, { target: { value: "TOP_SECRET_ROW_999" } });
    fireEvent.click(input, { metaKey: true });

    expect(sentPayloads).toHaveLength(2);
    expect(sentPayloads[1]?.target.id).toBe("dataset.column.student_id");
    expect(JSON.stringify(sentPayloads[1])).not.toContain("TOP_SECRET_ROW_999");
    expect(JSON.stringify(sentPayloads[1])).not.toContain("S01_RAW_SECRET");
  });

  it("virtualizes 500-row datasets and toggles expanded sheet height cleanly", () => {
    const manyRows: PreviewRow[] = Array.from({ length: 500 }, (_, idx) => ({
      student_id: `S${idx + 1}`,
      study_method: idx % 2 === 0 ? "Spaced" : "Crammed",
      exam_score: 60 + (idx % 30),
    }));
    seedGridWorkspace(manyRows);

    render(<App initialEntered />);
    const grid = screen.getByTestId("spreadsheet-grid");
    const renderedDataRows = within(grid)
      .getAllByRole("row")
      .filter((tr) => tr.getAttribute("aria-hidden") !== "true");
    expect(renderedDataRows.length).toBeLessThan(40);
    expect(screen.getByText(/Showing all 500 rows/)).toBeInTheDocument();

    expect(grid.className).toContain("max-h-60");
    fireEvent.click(screen.getByTestId("toggle-sheet-expand"));
    expect(grid.className).toContain("max-h-[420px]");

    fireEvent.scroll(grid, { target: { scrollTop: 28 * 250 } });
    expect(screen.getByTestId("cell-250-student_id")).toHaveTextContent("S251");
  });

  it("shows PATCH errors in DatasetPanel and aborts in-flight cell edits on dataset switch", async () => {
    let resolvePatchA!: (resp: Response) => void;
    const signals: AbortSignal[] = [];

    const fetchMock = vi.fn().mockImplementation((url: string, init?: RequestInit) => {
      if (url === "/api/datasets/study_scores/cells") {
        if (init?.signal) {
          signals.push(init.signal);
        }
        return new Promise<Response>((resolve, reject) => {
          resolvePatchA = resolve;
          init?.signal?.addEventListener("abort", () => {
            reject(new DOMException("Aborted", "AbortError"));
          });
        });
      }
      if (url.startsWith("/api/datasets/dataset_b/preview")) {
        return Promise.resolve(
          new Response(
            JSON.stringify({
              dataset: { id: "dataset_b", name: "b.csv", row_count: 1, columns: COLUMNS },
              rows: [{ student_id: "B1", study_method: "Spaced", exam_score: 55 }],
              preview_limit: 5000,
            }),
            { status: 200, headers: { "Content-Type": "application/json" } },
          ),
        );
      }
      return Promise.resolve(
        new Response(JSON.stringify(makeDescriptivesResult(55)), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        }),
      );
    });
    vi.stubGlobal("fetch", fetchMock);

    const pendingEdit = useWorkspaceStore.getState().editDatasetCell(0, "exam_score", "99");
    await waitFor(() => expect(signals).toHaveLength(1));
    await useWorkspaceStore.getState().selectDataset("dataset_b");
    expect(signals[0]?.aborted).toBe(true);

    resolvePatchA(
      new Response(
        JSON.stringify({
          dataset: { id: "study_scores", name: "study_scores.csv", row_count: 3, columns: COLUMNS },
          updated_rows: { "0": { student_id: "S01_RAW_SECRET", study_method: "Spaced", exam_score: 99 } },
          compute_ms: 0.5,
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      ),
    );
    await pendingEdit;
    expect(useWorkspaceStore.getState().previewRows[0]?.exam_score).toBe(55);

    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        new Response(JSON.stringify({ detail: "Row index 99 out of range" }), { status: 422 }),
      ),
    );
    render(<App initialEntered />);
    await act(async () => {
      await useWorkspaceStore.getState().editDatasetCell(99, "exam_score", "10");
    });
    expect(screen.getByText("Row index 99 out of range")).toBeInTheDocument();
  });

  it("serializes rapid same-row cell edits in strict FIFO order without clobbering prior edits", async () => {
    const twoNumCols: ColumnInfo[] = [
      { name: "grp", kind: "categorical", unique_count: 2, missing_count: 0 },
      { name: "score", kind: "numeric", unique_count: 2, missing_count: 0 },
      { name: "bonus", kind: "numeric", unique_count: 2, missing_count: 0 },
    ];
    useWorkspaceStore.setState({
      datasets: [{ id: "two_num", name: "two_num.csv", row_count: 2, columns: twoNumCols }],
      activeDatasetId: "two_num",
      columns: twoNumCols,
      previewRows: [
        { grp: "A", score: 80, bonus: 10 },
        { grp: "B", score: 70, bonus: 20 },
      ],
      dependentVar: "score",
      groupingVar: "grp",
      descriptivesVariables: ["score", "bonus"],
    });

    const patchRequests: unknown[] = [];
    let resolveFirstPatch!: (resp: Response) => void;
    let resolveSecondPatch!: (resp: Response) => void;

    const fetchMock = vi.fn().mockImplementation((url: string, init?: RequestInit) => {
      if (url === "/api/datasets/two_num/cells") {
        const body = JSON.parse(String(init?.body));
        patchRequests.push(body);
        if (patchRequests.length === 1) {
          return new Promise<Response>((resolve) => {
            resolveFirstPatch = resolve;
          });
        }
        return new Promise<Response>((resolve) => {
          resolveSecondPatch = resolve;
        });
      }
      return Promise.resolve(
        new Response(JSON.stringify(makeDescriptivesResult(95)), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        }),
      );
    });
    vi.stubGlobal("fetch", fetchMock);

    const p1 = useWorkspaceStore.getState().editDatasetCell(0, "score", "110");
    const p2 = useWorkspaceStore.getState().editDatasetCell(0, "bonus", "99");

    await waitFor(() => expect(patchRequests).toHaveLength(1));
    expect(patchRequests[0]).toEqual({
      edits: [{ row_index: 0, column: "score", value: "110" }],
    });

    resolveFirstPatch(
      new Response(
        JSON.stringify({
          dataset: { id: "two_num", name: "two_num.csv", row_count: 2, columns: twoNumCols },
          updated_rows: { "0": { grp: "A", score: 110, bonus: 10 } },
          compute_ms: 0.5,
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      ),
    );

    await waitFor(() => expect(patchRequests).toHaveLength(2));
    expect(patchRequests[1]).toEqual({
      edits: [{ row_index: 0, column: "bonus", value: "99" }],
    });

    const colsMissingBonus: ColumnInfo[] = [
      twoNumCols[0]!,
      twoNumCols[1]!,
      { name: "bonus", kind: "numeric", unique_count: 2, missing_count: 1 },
    ];
    resolveSecondPatch(
      new Response(
        JSON.stringify({
          dataset: { id: "two_num", name: "two_num.csv", row_count: 2, columns: colsMissingBonus },
          updated_rows: { "0": { grp: "A", score: 110, bonus: 99 } },
          compute_ms: 0.5,
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      ),
    );

    await Promise.all([p1, p2]);
    expect(useWorkspaceStore.getState().previewRows[0]).toEqual({
      grp: "A",
      score: 110,
      bonus: 99,
    });
    expect(useWorkspaceStore.getState().columns[2]?.missing_count).toBe(1);
    expect(useWorkspaceStore.getState().isSavingCell).toBe(false);
  });

  it("reconciles Descriptives and t-Test selections when an edit flips a column to categorical", async () => {
    const initialCols: ColumnInfo[] = [
      { name: "grp", kind: "categorical", unique_count: 2, missing_count: 0 },
      { name: "score", kind: "numeric", unique_count: 3, missing_count: 0 },
      { name: "bonus", kind: "numeric", unique_count: 3, missing_count: 0 },
    ];
    const flippedCols: ColumnInfo[] = [
      { name: "grp", kind: "categorical", unique_count: 2, missing_count: 0 },
      { name: "score", kind: "categorical", unique_count: 3, missing_count: 0 },
      { name: "bonus", kind: "numeric", unique_count: 3, missing_count: 0 },
    ];
    useWorkspaceStore.setState({
      datasets: [{ id: "ds_flip", name: "flip.csv", row_count: 3, columns: initialCols }],
      activeDatasetId: "ds_flip",
      columns: initialCols,
      previewRows: [
        { grp: "A", score: 80, bonus: 10 },
        { grp: "A", score: 85, bonus: 12 },
        { grp: "B", score: 90, bonus: 14 },
      ],
      dependentVar: "score",
      groupingVar: "grp",
      activeAnalysis: "descriptives",
      descriptivesVariables: ["score", "bonus"],
      descriptivesSplitBy: "",
    });

    const analyzeBodies: unknown[] = [];
    const fetchMock = vi.fn().mockImplementation((url: string, init?: RequestInit) => {
      if (url === "/api/datasets/ds_flip/cells") {
        return Promise.resolve(
          new Response(
            JSON.stringify({
              dataset: { id: "ds_flip", name: "flip.csv", row_count: 3, columns: flippedCols },
              updated_rows: { "0": { grp: "A", score: "typo", bonus: 10 } },
              compute_ms: 0.6,
            }),
            { status: 200, headers: { "Content-Type": "application/json" } },
          ),
        );
      }
      if (url === "/api/analyze/descriptives") {
        analyzeBodies.push(JSON.parse(String(init?.body)));
        return Promise.resolve(
          new Response(
            JSON.stringify({
              ...makeDescriptivesResult(12),
              analysis: {
                ...makeDescriptivesResult(12).analysis,
                dataset_id: "ds_flip",
                variables: ["bonus"],
              },
              rows: [{ ...makeDescriptivesResult(12).rows[0]!, variable: "bonus" }],
            }),
            { status: 200, headers: { "Content-Type": "application/json" } },
          ),
        );
      }
      return Promise.reject(new Error(`Unexpected fetch: ${url}`));
    });
    vi.stubGlobal("fetch", fetchMock);

    render(<App initialEntered />);

    fireEvent.click(screen.getByTestId("cell-0-score"));
    const input = screen.getByTestId("cell-input-0-score");
    fireEvent.change(input, { target: { value: "typo" } });
    fireEvent.keyDown(input, { key: "Enter" });

    await waitFor(() => expect(analyzeBodies).toHaveLength(1));
    expect(analyzeBodies[0]).toMatchObject({ variables: ["bonus"] });
    expect(useWorkspaceStore.getState().descriptivesVariables).toEqual(["bonus"]);
    expect(useWorkspaceStore.getState().dependentVar).toBe("bonus");
    expect(useWorkspaceStore.getState().groupingVar).toBe("grp");
    expect(
      within(screen.getByTestId("descriptives-variable-list")).queryByRole("checkbox", {
        name: "score",
      }),
    ).toBeNull();
  });

  it("auto-scrolls virtualized grid when pressing Enter past the rendered row window", () => {
    const manyRows: PreviewRow[] = Array.from({ length: 500 }, (_, idx) => ({
      student_id: `S${idx + 1}`,
      study_method: idx % 2 === 0 ? "Spaced" : "Crammed",
      exam_score: 60 + (idx % 30),
    }));
    seedGridWorkspace(manyRows);

    render(<App initialEntered />);
    const grid = screen.getByTestId("spreadsheet-grid");

    fireEvent.click(screen.getByTestId("cell-16-exam_score"));
    const input16 = screen.getByTestId("cell-input-16-exam_score");
    fireEvent.keyDown(input16, { key: "Enter" });

    expect(screen.getByTestId("cell-input-17-exam_score")).toBeInTheDocument();
    expect(grid.scrollTop).toBeGreaterThan(0);
  });
});
