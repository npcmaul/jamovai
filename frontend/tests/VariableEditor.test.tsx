import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DatasetPanel } from "../src/components/DatasetPanel";
import { DescriptivesOptionsPanel } from "../src/components/DescriptivesOptionsPanel";
import { DescriptivesPane } from "../src/components/DescriptivesPane";
import { ResultsPane } from "../src/components/ResultsPane";
import { TTestOptionsPanel } from "../src/components/TTestOptionsPanel";
import { resolveExplainTargetFromOrigin } from "../src/explain/contextAssembler";
import { useExplainStore } from "../src/store/explainStore";
import {
  DEFAULT_DESCRIPTIVES_OPTIONS,
  DEFAULT_TTEST_OPTIONS,
  useWorkspaceStore,
} from "../src/store/workspaceStore";
import type {
  ColumnInfo,
  DescriptivesResponse,
  IndependentTTestResponse,
  PreviewRow,
} from "../src/types/api";

const BASE_COLUMNS: ColumnInfo[] = [
  {
    name: "group_code",
    kind: "numeric",
    measure_type: "continuous",
    label: null,
    value_labels: {},
    unique_count: 2,
    missing_count: 0,
  },
  {
    name: "study_method",
    kind: "categorical",
    measure_type: "nominal",
    label: null,
    value_labels: {},
    unique_count: 2,
    missing_count: 0,
  },
  {
    name: "exam_score",
    kind: "numeric",
    measure_type: "continuous",
    label: null,
    value_labels: {},
    unique_count: 4,
    missing_count: 0,
  },
];

const BASE_ROWS: PreviewRow[] = [
  { group_code: 1, study_method: "Spaced", exam_score: 80 },
  { group_code: 1, study_method: "Spaced", exam_score: 84 },
  { group_code: 2, study_method: "Crammed", exam_score: 70 },
  { group_code: 2, study_method: "Crammed", exam_score: 74 },
];

function makeDescriptives(variable: string, splitBy: string | null = null): DescriptivesResponse {
  return {
    analysis: {
      dataset_id: "study_scores",
      dataset_name: "study_scores.csv",
      variables: [variable],
      split_by: splitBy,
      group_order: splitBy ? ["1", "2"] : [],
      n_total: 4,
      n_ungrouped: 0,
      options: { ...DEFAULT_DESCRIPTIVES_OPTIONS },
    },
    rows: splitBy
      ? [
          {
            variable,
            group: "1",
            n: 2,
            missing: 0,
            mean: 82,
            median: 82,
            sd: 2.83,
            se: 2,
            minimum: 80,
            maximum: 84,
            q1: 81,
            q3: 83,
            iqr: 2,
            shapiro_w: null,
            shapiro_p: null,
            shapiro_violated: null,
          },
          {
            variable,
            group: "2",
            n: 2,
            missing: 0,
            mean: 72,
            median: 72,
            sd: 2.83,
            se: 2,
            minimum: 70,
            maximum: 74,
            q1: 71,
            q3: 73,
            iqr: 2,
            shapiro_w: null,
            shapiro_p: null,
            shapiro_violated: null,
          },
        ]
      : [
          {
            variable,
            group: null,
            n: 4,
            missing: 0,
            mean: 77,
            median: 77,
            sd: 6.2,
            se: 3.1,
            minimum: 70,
            maximum: 84,
            q1: 73,
            q3: 81,
            iqr: 8,
            shapiro_w: 0.96,
            shapiro_p: 0.78,
            shapiro_violated: false,
          },
        ],
    boxplots: splitBy
      ? [
          {
            variable,
            groups: [
              {
                name: "1",
                n: 2,
                q1: 81,
                median: 82,
                q3: 83,
                mean: 82,
                whisker_low: 80,
                whisker_high: 84,
                outliers: [],
              },
              {
                name: "2",
                n: 2,
                q1: 71,
                median: 72,
                q3: 73,
                mean: 72,
                whisker_low: 70,
                whisker_high: 74,
                outliers: [],
              },
            ],
          },
        ]
      : null,
    python_syntax: "# syntax\n",
    compute_ms: 1.1,
  };
}

function makeTTestResult(depVar: string, groupVar: string): IndependentTTestResponse {
  return {
    analysis: {
      test_id: "independent_ttest",
      dataset_id: "study_scores",
      dataset_name: "study_scores.csv",
      dependent_var: depVar,
      grouping_var: groupVar,
      group_order: ["1", "2"],
      n_total: 4,
      n_used: 4,
      n_missing: 0,
      options: { ...DEFAULT_TTEST_OPTIONS },
    },
    ttest_rows: [
      {
        test_key: "student",
        test_name: "Student's t",
        statistic: 3.53,
        df: 2,
        p_value: 0.041,
        mean_diff: 10,
        se_diff: 2.83,
        ci_low: 1.5,
        ci_high: 18.5,
        cohens_d: 1.2,
      },
    ],
    assumptions: {
      levene: {
        statistic: 1.42,
        df1: 1,
        df2: 4,
        p_value: 0.299,
        center: "mean",
        violated: false,
      },
      shapiro_wilk: {
        residuals_statistic: 0.97,
        residuals_p_value: 0.85,
        residuals_violated: false,
        groups: [
          { group: "1", n: 3, statistic: 0.96, p_value: 0.81, violated: false },
          { group: "2", n: 3, statistic: 0.95, p_value: 0.77, violated: false },
        ],
        p_min: 0.77,
        violated: false,
      },
    },
    descriptives: [
      {
        name: "1",
        n: 3,
        mean: 82,
        median: 82,
        sd: 2.83,
        se: 1.63,
        q1: 81,
        q3: 83,
        min: 80,
        max: 84,
        iqr: 2,
        whisker_low: 80,
        whisker_high: 84,
        outlier_count: 0,
      },
      {
        name: "2",
        n: 3,
        mean: 72,
        median: 72,
        sd: 2.83,
        se: 1.63,
        q1: 71,
        q3: 73,
        min: 70,
        max: 74,
        iqr: 2,
        whisker_low: 70,
        whisker_high: 74,
        outlier_count: 0,
      },
    ],
    diagnostics: {
      levene_p: null,
      equal_variance_violated: false,
      shapiro_p_min: 0.77,
      normality_violated: false,
      recommended_test: "student",
    },
    boxplot_groups: [
      {
        name: "1",
        n: 3,
        q1: 81,
        median: 82,
        q3: 83,
        mean: 82,
        whisker_low: 80,
        whisker_high: 84,
        outliers: [],
      },
      {
        name: "2",
        n: 3,
        q1: 71,
        median: 72,
        q3: 73,
        mean: 72,
        whisker_low: 70,
        whisker_high: 74,
        outliers: [],
      },
    ],
    python_syntax: "# syntax\n",
    compute_ms: 1.2,
  };
}

function seedWorkspace(overrides: Record<string, unknown> = {}): void {
  useWorkspaceStore.setState({
    datasets: [
      {
        id: "study_scores",
        name: "study_scores.csv",
        row_count: BASE_ROWS.length,
        columns: BASE_COLUMNS,
      },
    ],
    activeDatasetId: "study_scores",
    columns: BASE_COLUMNS,
    previewRows: BASE_ROWS,
    activeAnalysis: "descriptives",
    dependentVar: "exam_score",
    groupingVar: "group_code",
    descriptivesVariables: ["exam_score"],
    descriptivesSplitBy: "group_code",
    descriptivesResult: makeDescriptives("exam_score", "group_code"),
    ...overrides,
  });
}

describe("Slice 2.3 Variable Editor", () => {
  beforeEach(() => {
    useWorkspaceStore.getState().resetForTests();
    useExplainStore.getState().resetForTests();
    vi.restoreAllMocks();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("opens from chip or column header (not Ctrl+Click) and persists variable rename reactively", async () => {
    seedWorkspace();

    const updatedCol: ColumnInfo = {
      name: "final_score",
      kind: "numeric",
      measure_type: "continuous",
      label: "Final Exam (%)",
      value_labels: {},
      unique_count: 4,
      missing_count: 0,
    };
    const nextCols = [BASE_COLUMNS[0]!, BASE_COLUMNS[1]!, updatedCol];

    const fetchMock = vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = typeof input === "string" ? input : input instanceof Request ? input.url : "";
      if (url.includes("/variables/exam_score")) {
        return new Response(
          JSON.stringify({
            dataset: { id: "study_scores", name: "study_scores.csv", row_count: 4, columns: nextCols },
            updated_column: updatedCol,
            previous_name: "exam_score",
            compute_ms: 0.7,
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      return new Response(JSON.stringify(makeDescriptives("final_score", "group_code")), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    });

    render(
      <div>
        <DatasetPanel />
        <DescriptivesOptionsPanel />
        <DescriptivesPane />
      </div>,
    );

    fireEvent.click(screen.getByTestId("column-header-exam_score"), { ctrlKey: true });
    expect(screen.queryByTestId("variable-editor")).toBeNull();

    fireEvent.click(screen.getByTestId("variable-chip-exam_score"));
    expect(screen.getByTestId("variable-editor")).toBeInTheDocument();

    fireEvent.change(screen.getByTestId("variable-name-input"), { target: { value: "final_score" } });
    fireEvent.change(screen.getByTestId("variable-label-input"), {
      target: { value: "Final Exam (%)" },
    });
    fireEvent.click(screen.getByTestId("variable-save-btn"));

    await waitFor(() => expect(screen.queryByTestId("variable-editor")).toBeNull());

    expect(screen.getByTestId("variable-chip-final_score")).toBeInTheDocument();
    expect(screen.getByTestId("column-header-final_score")).toBeInTheDocument();
    expect(useWorkspaceStore.getState().descriptivesVariables).toEqual(["final_score"]);
    expect(useWorkspaceStore.getState().dependentVar).toBe("final_score");
    expect(useWorkspaceStore.getState().previewRows[0]?.final_score).toBe(80);
    expect("exam_score" in (useWorkspaceStore.getState().previewRows[0] ?? {})).toBe(false);

    const resultsTable = screen.getByTestId("descriptives-table");
    expect(within(resultsTable).getAllByText("Final Exam (%)").length).toBeGreaterThan(0);
    const statCell = within(resultsTable).getByText("80.00");
    expect(statCell.getAttribute("data-explain-variable")).toBe("final_score");
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("disables Continuous for categorical columns and filters Nominal columns out of numeric outcomes", async () => {
    const onlyExamCols: ColumnInfo[] = [
      {
        name: "study_method",
        kind: "categorical",
        measure_type: "nominal",
        label: null,
        value_labels: {},
        unique_count: 2,
        missing_count: 0,
      },
      {
        name: "exam_score",
        kind: "numeric",
        measure_type: "continuous",
        label: null,
        value_labels: {},
        unique_count: 4,
        missing_count: 0,
      },
    ];
    seedWorkspace({
      columns: onlyExamCols,
      datasets: [{ id: "study_scores", name: "study_scores.csv", row_count: 4, columns: onlyExamCols }],
      activeAnalysis: "independent_ttest",
      dependentVar: "exam_score",
      groupingVar: "study_method",
      descriptivesVariables: ["exam_score"],
      descriptivesSplitBy: "",
    });

    let resolveInFlightTTest!: (response: Response) => void;
    const nominalExamCol: ColumnInfo = {
      name: "exam_score",
      kind: "numeric",
      measure_type: "nominal",
      label: null,
      value_labels: {},
      unique_count: 4,
      missing_count: 0,
    };

    vi.spyOn(globalThis, "fetch").mockImplementation((input) => {
      const url = typeof input === "string" ? input : input instanceof Request ? input.url : "";
      if (url.includes("/analyze/independent-ttest")) {
        return new Promise<Response>((resolve) => {
          resolveInFlightTTest = resolve;
        });
      }
      if (url.includes("/variables/exam_score")) {
        return Promise.resolve(
          new Response(
            JSON.stringify({
              dataset: {
                id: "study_scores",
                name: "study_scores.csv",
                row_count: 4,
                columns: [onlyExamCols[0]!, nominalExamCol],
              },
              updated_column: nominalExamCol,
              previous_name: "exam_score",
              compute_ms: 0.5,
            }),
            { status: 200, headers: { "Content-Type": "application/json" } },
          ),
        );
      }
      return Promise.reject(new Error(`Unexpected fetch ${url}`));
    });

    render(
      <div>
        <DatasetPanel />
        <DescriptivesOptionsPanel />
        <TTestOptionsPanel />
      </div>,
    );

    fireEvent.click(screen.getByTestId("column-header-study_method"));
    expect(screen.getByTestId("measure-type-continuous")).toBeDisabled();

    const inFlightTTest = useWorkspaceStore.getState().runAnalysis();

    fireEvent.click(screen.getByTestId("column-header-exam_score"));
    fireEvent.click(screen.getByTestId("measure-type-nominal"));
    fireEvent.click(screen.getByTestId("variable-save-btn"));

    await waitFor(() => expect(useWorkspaceStore.getState().dependentVar).toBe(""));
    expect(useWorkspaceStore.getState().descriptivesVariables).toEqual([]);
    expect(within(screen.getByTestId("descriptives-variable-list")).getByText("No numeric columns")).toBeInTheDocument();

    resolveInFlightTTest(
      new Response(JSON.stringify(makeTTestResult("exam_score", "study_method")), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
    );
    await act(async () => {
      await inFlightTTest;
    });
    expect(useWorkspaceStore.getState().result).toBeNull();
  });

  it("propagates value_labels across grid cells, tables, boxplot, and blocks ELI5 value-label leaks", async () => {
    seedWorkspace({
      activeAnalysis: "independent_ttest",
      result: makeTTestResult("exam_score", "group_code"),
    });

    const labeledGroupCol: ColumnInfo = {
      name: "group_code",
      kind: "numeric",
      measure_type: "nominal",
      label: "Study Condition",
      value_labels: { "1": "Control", "2": "Treatment" },
      unique_count: 2,
      missing_count: 0,
    };
    const nextCols = [labeledGroupCol, BASE_COLUMNS[1]!, { ...BASE_COLUMNS[2]!, label: "Final Exam (%)" }];

    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = typeof input === "string" ? input : input instanceof Request ? input.url : "";
      if (url.includes("/variables/group_code")) {
        return new Response(
          JSON.stringify({
            dataset: { id: "study_scores", name: "study_scores.csv", row_count: 4, columns: nextCols },
            updated_column: labeledGroupCol,
            previous_name: "group_code",
            compute_ms: 0.6,
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      if (url.includes("/analyze/independent-ttest")) {
        return new Response(JSON.stringify(makeTTestResult("exam_score", "group_code")), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }
      return new Response(JSON.stringify(makeDescriptives("exam_score", "group_code")), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    });

    render(
      <div>
        <DatasetPanel />
        <ResultsPane />
      </div>,
    );

    fireEvent.click(screen.getByTestId("variable-chip-group_code"));
    const levelInput1 = screen.getByTestId("value-label-input-1");
    const targetFromInput = resolveExplainTargetFromOrigin(levelInput1);
    expect(targetFromInput?.target).toEqual({
      id: "dataset.column.group_code",
      kind: "ui_text",
      label: "Column group_code (numeric)",
      parent_component: "Dataset Preview",
    });
    expect(targetFromInput?.target.value).toBeUndefined();

    fireEvent.change(screen.getByTestId("variable-label-input"), {
      target: { value: "Study Condition" },
    });
    fireEvent.click(screen.getByTestId("measure-type-nominal"));
    fireEvent.change(levelInput1, { target: { value: "Control" } });
    fireEvent.change(screen.getByTestId("value-label-input-2"), { target: { value: "Treatment" } });
    fireEvent.click(screen.getByTestId("variable-save-btn"));

    await waitFor(() => expect(screen.queryByTestId("variable-editor")).toBeNull());

    expect(screen.getByTestId("cell-0-group_code")).toHaveTextContent("Control");
    expect(screen.getByTestId("cell-2-group_code")).toHaveTextContent("Treatment");
    expect(screen.getByText("Group: Control")).toBeInTheDocument();
    expect(screen.getByText("Group: Treatment")).toBeInTheDocument();
    expect(
      screen.getByRole("img", { name: "Group boxplot of Final Exam (%) by Study Condition" }),
    ).toBeInTheDocument();
    const leveneTable = screen
      .getByText("Homogeneity of Variances Test (Levene's, center = mean)")
      .closest("div")!
      .parentElement!.querySelector("table")!;
    expect(within(leveneTable).getByText("Final Exam (%)")).toBeInTheDocument();
    expect(within(leveneTable).queryByText("exam_score")).toBeNull();
    expect(screen.getAllByText("Control").length).toBeGreaterThanOrEqual(2);
  });

  it("serializes cell edits with variable updates in FIFO order and aborts cleanly on dataset switch", async () => {
    seedWorkspace({
      datasets: [
        { id: "study_scores", name: "study_scores.csv", row_count: 4, columns: BASE_COLUMNS },
        { id: "other_ds", name: "other_ds.csv", row_count: 1, columns: BASE_COLUMNS },
      ],
    });

    const events: string[] = [];
    let releaseCellPatch!: () => void;
    let releaseSecondVarPatch!: (resp: Response) => void;

    vi.spyOn(globalThis, "fetch").mockImplementation((input, init) => {
      const url = typeof input === "string" ? input : input instanceof Request ? input.url : "";
      if (url.includes("/cells")) {
        events.push("start:cell");
        return new Promise<Response>((resolve) => {
          releaseCellPatch = () => {
            events.push("end:cell");
            resolve(
              new Response(
                JSON.stringify({
                  dataset: { id: "study_scores", name: "study_scores.csv", row_count: 4, columns: BASE_COLUMNS },
                  updated_rows: { "0": { group_code: 1, study_method: "Spaced", exam_score: 95 } },
                  compute_ms: 0.4,
                }),
                { status: 200, headers: { "Content-Type": "application/json" } },
              ),
            );
          };
        });
      }
      if (url.includes("/variables/exam_score")) {
        events.push("start:var");
        return new Promise<Response>((resolve, reject) => {
          releaseSecondVarPatch = resolve;
          const signal = init?.signal ?? (input instanceof Request ? input.signal : undefined);
          signal?.addEventListener("abort", () => reject(new DOMException("Aborted", "AbortError")));
        });
      }
      if (url.includes("/variables/group_code")) {
        events.push("start:var1");
        const nextCols = [
          { ...BASE_COLUMNS[0]!, label: "Cohort" },
          BASE_COLUMNS[1]!,
          BASE_COLUMNS[2]!,
        ];
        return Promise.resolve(
          new Response(
            JSON.stringify({
              dataset: { id: "study_scores", name: "study_scores.csv", row_count: 4, columns: nextCols },
              updated_column: nextCols[0]!,
              previous_name: "group_code",
              compute_ms: 0.3,
            }),
            { status: 200, headers: { "Content-Type": "application/json" } },
          ),
        );
      }
      if (url.includes("/other_ds/preview")) {
        return Promise.resolve(
          new Response(
            JSON.stringify({
              dataset: { id: "other_ds", name: "other_ds.csv", row_count: 1, columns: BASE_COLUMNS },
              rows: [{ group_code: 1, study_method: "Spaced", exam_score: 50 }],
              preview_limit: 5000,
            }),
            { status: 200, headers: { "Content-Type": "application/json" } },
          ),
        );
      }
      return Promise.resolve(
        new Response(JSON.stringify(makeDescriptives("exam_score", "group_code")), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        }),
      );
    });

    const pCell = useWorkspaceStore.getState().editDatasetCell(0, "exam_score", "95");
    const pVar1 = useWorkspaceStore.getState().updateVariableMetadata("group_code", { label: "Cohort" });

    await waitFor(() => expect(events).toEqual(["start:cell"]));
    releaseCellPatch();
    expect(await pCell).toBe(true);
    expect(await pVar1).toBe(true);
    expect(events).toEqual(["start:cell", "end:cell", "start:var1"]);

    const pVar2 = useWorkspaceStore.getState().updateVariableMetadata("exam_score", { name: "renamed_stale" });
    await waitFor(() => expect(events).toContain("start:var"));
    await useWorkspaceStore.getState().selectDataset("other_ds");
    expect(typeof releaseSecondVarPatch).toBe("function");
    expect(await pVar2).toBe(false);
    expect(useWorkspaceStore.getState().activeDatasetId).toBe("other_ds");
    expect(useWorkspaceStore.getState().columns.map((c) => c.name)).toEqual([
      "group_code",
      "study_method",
      "exam_score",
    ]);
    expect(useWorkspaceStore.getState().previewRows[0]?.exam_score).toBe(50);
  });

  it("closes atomically on PATCH without remounting and preserves switched column editor mid-save", async () => {
    seedWorkspace();

    let resolvePatch1!: (resp: Response) => void;
    let resolveAnalysis1!: (resp: Response) => void;
    let resolvePatch2!: (resp: Response) => void;
    let resolveAnalysis2!: (resp: Response) => void;
    let analysisCount = 0;

    const renamedExamCol: ColumnInfo = {
      name: "final_score",
      kind: "numeric",
      measure_type: "continuous",
      label: null,
      value_labels: {},
      unique_count: 4,
      missing_count: 0,
    };
    const nextCols1 = [BASE_COLUMNS[0]!, BASE_COLUMNS[1]!, renamedExamCol];
    const relabeledFinalCol: ColumnInfo = { ...renamedExamCol, label: "Updated" };
    const nextCols2 = [BASE_COLUMNS[0]!, BASE_COLUMNS[1]!, relabeledFinalCol];

    vi.spyOn(globalThis, "fetch").mockImplementation((input) => {
      const url = typeof input === "string" ? input : input instanceof Request ? input.url : "";
      if (url.includes("/variables/exam_score")) {
        return new Promise<Response>((resolve) => {
          resolvePatch1 = resolve;
        });
      }
      if (url.includes("/variables/final_score")) {
        return new Promise<Response>((resolve) => {
          resolvePatch2 = resolve;
        });
      }
      if (url.includes("/analyze/descriptives")) {
        analysisCount += 1;
        if (analysisCount === 1) {
          return new Promise<Response>((resolve) => {
            resolveAnalysis1 = resolve;
          });
        }
        return new Promise<Response>((resolve) => {
          resolveAnalysis2 = resolve;
        });
      }
      return Promise.reject(new Error(`Unexpected fetch ${url}`));
    });

    render(<DatasetPanel />);

    fireEvent.click(screen.getByTestId("variable-chip-exam_score"));
    fireEvent.change(screen.getByTestId("variable-name-input"), { target: { value: "final_score" } });
    fireEvent.click(screen.getByTestId("variable-save-btn"));

    await waitFor(() => expect(typeof resolvePatch1).toBe("function"));
    resolvePatch1(
      new Response(
        JSON.stringify({
          dataset: { id: "study_scores", name: "study_scores.csv", row_count: 4, columns: nextCols1 },
          updated_column: renamedExamCol,
          previous_name: "exam_score",
          compute_ms: 0.4,
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      ),
    );

    await waitFor(() => expect(typeof resolveAnalysis1).toBe("function"));
    expect(screen.queryByTestId("variable-editor")).toBeNull();
    expect(useWorkspaceStore.getState().editingVariableColumn).toBeNull();

    resolveAnalysis1(
      new Response(JSON.stringify(makeDescriptives("final_score", "group_code")), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
    );

    fireEvent.click(screen.getByTestId("variable-chip-final_score"));
    fireEvent.change(screen.getByTestId("variable-label-input"), { target: { value: "Updated" } });
    fireEvent.click(screen.getByTestId("variable-save-btn"));
    await waitFor(() => expect(typeof resolvePatch2).toBe("function"));

    fireEvent.click(screen.getByTestId("variable-chip-study_method"));
    expect(useWorkspaceStore.getState().editingVariableColumn).toBe("study_method");
    expect(screen.getByTestId("variable-name-input")).toHaveValue("study_method");

    resolvePatch2(
      new Response(
        JSON.stringify({
          dataset: { id: "study_scores", name: "study_scores.csv", row_count: 4, columns: nextCols2 },
          updated_column: relabeledFinalCol,
          previous_name: "final_score",
          compute_ms: 0.4,
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      ),
    );
    await waitFor(() => expect(typeof resolveAnalysis2).toBe("function"));
    resolveAnalysis2(
      new Response(JSON.stringify(makeDescriptives("final_score", "group_code")), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
    );

    await waitFor(() => expect(useWorkspaceStore.getState().isSavingVariable).toBe(false));
    expect(useWorkspaceStore.getState().editingVariableColumn).toBe("study_method");
    expect(screen.getByTestId("variable-editor")).toBeInTheDocument();
    expect(screen.getByTestId("variable-name-input")).toHaveValue("study_method");
  });

  it("resolves scientific-notation numeric value labels across grid cells and VariableEditor", async () => {
    const sciCols: ColumnInfo[] = [
      {
        name: "dose",
        kind: "numeric",
        measure_type: "nominal",
        label: null,
        value_labels: { "1e-05": "Micro-dose" },
        unique_count: 2,
        missing_count: 0,
      },
      BASE_COLUMNS[2]!,
    ];
    const sciRows: PreviewRow[] = [
      { dose: 0.00001, exam_score: 80 },
      { dose: 0.00002, exam_score: 75 },
    ];
    seedWorkspace({
      datasets: [{ id: "study_scores", name: "study_scores.csv", row_count: 2, columns: sciCols }],
      columns: sciCols,
      previewRows: sciRows,
      descriptivesVariables: ["exam_score"],
      descriptivesSplitBy: "dose",
    });

    const updatedDoseCol: ColumnInfo = {
      ...sciCols[0]!,
      value_labels: { "1e-05": "Nano-dose" },
    };

    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = typeof input === "string" ? input : input instanceof Request ? input.url : "";
      if (url.includes("/variables/dose")) {
        return new Response(
          JSON.stringify({
            dataset: {
              id: "study_scores",
              name: "study_scores.csv",
              row_count: 2,
              columns: [updatedDoseCol, sciCols[1]!],
            },
            updated_column: updatedDoseCol,
            previous_name: "dose",
            compute_ms: 0.4,
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      return new Response(JSON.stringify(makeDescriptives("exam_score", "dose")), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    });

    render(<DatasetPanel />);

    expect(screen.getByTestId("cell-0-dose")).toHaveTextContent("Micro-dose");
    fireEvent.click(screen.getByTestId("variable-chip-dose"));

    const doseInput = screen.getByTestId("value-label-input-0.00001");
    expect(doseInput).toHaveValue("Micro-dose");
    expect(screen.queryByTestId("value-label-input-1e-05")).toBeNull();

    fireEvent.change(doseInput, { target: { value: "Nano-dose" } });
    fireEvent.click(screen.getByTestId("variable-save-btn"));

    await waitFor(() => expect(screen.queryByTestId("variable-editor")).toBeNull());
    expect(screen.getByTestId("cell-0-dose")).toHaveTextContent("Nano-dose");
  });
});
