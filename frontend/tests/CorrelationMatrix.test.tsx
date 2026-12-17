import { act, fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { App } from "../src/App";
import type { ExplainTransport } from "../src/api/explainSocket";
import { fillForCorrelation, inkForCorrelation } from "../src/components/CorrelationHeatmapSVG";
import { assembleExplainPayload } from "../src/explain/contextAssembler";
import {
  setExplainTransportForTests,
  useExplainStore,
} from "../src/store/explainStore";
import {
  DEFAULT_CORRELATION_OPTIONS,
  useWorkspaceStore,
} from "../src/store/workspaceStore";
import type {
  ColumnInfo,
  CorrelationMatrixResponse,
  IndependentTTestResponse,
} from "../src/types/api";
import type { ExplainContextPayload } from "../src/types/explain";

const HABITS_COLUMNS: ColumnInfo[] = [
  { name: "student_id", kind: "categorical", measure_type: "nominal", unique_count: 30, missing_count: 0 },
  { name: "study_hours", kind: "numeric", measure_type: "continuous", unique_count: 30, missing_count: 0 },
  { name: "sleep_hours", kind: "numeric", measure_type: "continuous", unique_count: 29, missing_count: 0 },
  { name: "practice_score", kind: "numeric", measure_type: "continuous", unique_count: 30, missing_count: 0 },
  { name: "exam_score", kind: "numeric", measure_type: "continuous", unique_count: 30, missing_count: 0 },
];

const SINGLE_NUMERIC_COLUMNS: ColumnInfo[] = [
  { name: "student_id", kind: "categorical", measure_type: "nominal", unique_count: 48, missing_count: 0 },
  { name: "exam_score", kind: "numeric", measure_type: "continuous", unique_count: 46, missing_count: 0 },
];

function makeMetric(
  estimate: number | null,
  p_value: number | null,
  stars: "" | "*" | "**" | "***" = "",
  ci_low: number | null = null,
  ci_high: number | null = null,
) {
  return { estimate, p_value, stars, ci_low, ci_high };
}

const FULL_RESULT: CorrelationMatrixResponse = {
  analysis: {
    test_id: "correlation_matrix",
    dataset_id: "study_habits",
    dataset_name: "study_habits.csv",
    variables: ["study_hours", "sleep_hours", "practice_score", "exam_score"],
    n_total: 30,
    options: {
      ...DEFAULT_CORRELATION_OPTIONS,
      spearman: true,
      kendall: true,
      flag_significant: true,
      report_n: true,
      ci: true,
    },
  },
  pairs: [
    {
      var_x: "sleep_hours",
      var_y: "study_hours",
      n: 30,
      pearson: makeMetric(-0.81, 0.0002, "***", -0.905, -0.635),
      spearman: makeMetric(-0.79, 0.0004, "***"),
      kendall: makeMetric(-0.62, 0.0012, "**"),
    },
    {
      var_x: "practice_score",
      var_y: "study_hours",
      n: 30,
      pearson: makeMetric(1.0, 0.0, "***", 1.0, 1.0),
      spearman: makeMetric(0.95, 0.0, "***"),
      kendall: makeMetric(0.88, 0.0, "***"),
    },
    {
      var_x: "practice_score",
      var_y: "sleep_hours",
      n: 30,
      pearson: makeMetric(-0.0001, 0.98, "", -0.36, 0.36),
      spearman: makeMetric(0.02, 0.91, ""),
      kendall: makeMetric(0.01, 0.94, ""),
    },
    {
      var_x: "exam_score",
      var_y: "study_hours",
      n: 28,
      pearson: makeMetric(null, null, "", null, null),
      spearman: makeMetric(null, null, ""),
      kendall: makeMetric(null, null, ""),
    },
    {
      var_x: "exam_score",
      var_y: "sleep_hours",
      n: 30,
      pearson: makeMetric(0.45, 0.012, "*", 0.11, 0.70),
      spearman: makeMetric(0.43, 0.017, "*"),
      kendall: makeMetric(0.31, 0.02, "*"),
    },
    {
      var_x: "exam_score",
      var_y: "practice_score",
      n: 30,
      pearson: makeMetric(0.9802, 0.00001, "***", 0.958, 0.991),
      spearman: makeMetric(0.97, 0.00001, "***"),
      kendall: makeMetric(0.89, 0.00001, "***"),
    },
  ],
  heatmap_metric: "pearson",
  diagnostics: {
    pair_count: 6,
    significant_pair_count: 4,
    min_pair_n: 28,
    max_pair_n: 30,
    strongest_pair: "practice_score vs study_hours",
    strongest_r: 1.0,
  },
  notes: ["Correlation is undefined for constant variable pairs: exam_score vs study_hours."],
  python_syntax: "from scipy import stats\n# SECRET_CORR_SYNTAX\n",
  compute_ms: 4.2,
};

describe("Correlation Matrix workspace slice (S3.5.b)", () => {
  let payloads: ExplainContextPayload[];

  beforeEach(() => {
    useWorkspaceStore.getState().resetForTests();
    useExplainStore.getState().resetForTests();
    payloads = [];
    const transport: ExplainTransport = {
      sendExplain: (payload) => payloads.push(payload),
      sendCancel: vi.fn(),
      disconnect: vi.fn(),
    };
    setExplainTransportForTests(transport);
    vi.spyOn(useWorkspaceStore.getState(), "initialize").mockResolvedValue();
    useWorkspaceStore.setState({
      datasets: [
        { id: "study_scores", name: "study_scores.csv", row_count: 48, columns: SINGLE_NUMERIC_COLUMNS },
        { id: "study_habits", name: "study_habits.csv", row_count: 30, columns: HABITS_COLUMNS },
      ],
      activeDatasetId: "study_habits",
      columns: HABITS_COLUMNS,
      activeAnalysis: "correlation_matrix",
      correlationVariables: ["study_hours", "sleep_hours", "practice_score", "exam_score"],
      correlationOptions: { ...FULL_RESULT.analysis.options },
      correlationResult: FULL_RESULT,
    });
  });

  afterEach(() => {
    setExplainTransportForTests(null);
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it("renders Jamovi stacked sub-rows APA table, Citrus heatmap, syntax drawer, and zero rounded-2xl cards", async () => {
    const errSpy = vi.spyOn(console, "error");
    const user = userEvent.setup();
    const { container } = render(<App initialEntered />);

    expect(errSpy).not.toHaveBeenCalled();
    expect(screen.getByTestId("correlation-options")).toBeInTheDocument();
    expect(screen.getByTestId("analysis-correlation_matrix")).toHaveAttribute("aria-pressed", "true");
    expect(container.querySelectorAll(".rounded-2xl")).toHaveLength(0);

    const table = screen.getByTestId("correlation-matrix-table");
    const rows = within(table).getAllByRole("row");
    expect(rows[0]?.textContent).toContain("study_hours");
    expect(within(table).getByText("-0.810***")).toBeInTheDocument();
    expect(within(table).getAllByText("< .001").length).toBeGreaterThan(0);
    expect(within(table).getByText("[-0.905, -0.635]")).toBeInTheDocument();
    expect(within(table).getByText("-0.790***")).toBeInTheDocument();
    expect(within(table).getByText("-0.620**")).toBeInTheDocument();
    expect(within(table).getByText("0.000")).toBeInTheDocument();
    expect(within(table).queryByText("-0.000")).toBeNull();
    expect(within(table).getAllByText("NA").length).toBeGreaterThan(0);
    expect(within(table).getAllByText("-")).toHaveLength(4);
    expect(screen.getByText("Note. * p < .05, ** p < .01, *** p < .001")).toBeInTheDocument();
    expect(screen.getByText(/constant variable pairs/)).toBeInTheDocument();

    const heatmap = screen.getByTestId("correlation-heatmap");
    expect(within(heatmap).getByText("Correlation Heatmap (Pearson's r)")).toBeInTheDocument();
    const posCell = screen.getByTestId("heatmap-cell-2-0");
    const negCell = screen.getByTestId("heatmap-cell-1-0");
    const naCell = screen.getByTestId("heatmap-cell-3-0");
    expect(posCell).toHaveAttribute("fill", "#0278c2");
    expect(negCell).toHaveAttribute("fill", fillForCorrelation(-0.81));
    expect(fillForCorrelation(-1)).toBe("#2b3378");
    expect(naCell).toHaveAttribute("fill", "#f3f5f9");
    expect(heatmap.textContent).not.toContain("SECRET_ROW_DATA");

    await user.click(screen.getByRole("button", { name: /Syntax Preview/i }));
    expect(screen.getByText(/SECRET_CORR_SYNTAX/)).toBeInTheDocument();
  });

  it("guides 1-numeric datasets and loads study_habits on 1 click with up to 4 auto-selected variables", async () => {
    const user = userEvent.setup();
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes("/api/datasets/study_habits/preview")) {
        return new Response(
          JSON.stringify({
            dataset: { id: "study_habits", name: "study_habits.csv", row_count: 30, columns: HABITS_COLUMNS },
            rows: [],
            preview_limit: 5000,
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      if (url.includes("/api/analyze/correlation-matrix")) {
        return new Response(JSON.stringify(FULL_RESULT), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }
      return new Response(JSON.stringify({}), { status: 200 });
    });
    vi.stubGlobal("fetch", fetchMock);

    act(() => {
      useWorkspaceStore.setState({
        activeDatasetId: "study_scores",
        columns: SINGLE_NUMERIC_COLUMNS,
        correlationVariables: [],
        correlationResult: null,
        activeAnalysis: "independent_ttest",
      });
    });

    render(<App initialEntered />);
    await user.click(screen.getByTestId("analysis-correlation_matrix"));

    expect(screen.getByTestId("correlation-insufficient-vars")).toBeInTheDocument();
    const loadBtn = screen.getByTestId("load-study-habits-button");
    await user.click(loadBtn);

    expect(useWorkspaceStore.getState().activeDatasetId).toBe("study_habits");
    expect(useWorkspaceStore.getState().correlationVariables).toEqual([
      "study_hours",
      "sleep_hours",
      "practice_score",
      "exam_score",
    ]);
    expect(screen.getByTestId("correlation-matrix-table")).toBeInTheDocument();
  });

  it("handles decoupled options: Spearman-only without p-value, all-off, and heatmap=false", () => {
    const spearmanOnlyOpts = {
      ...DEFAULT_CORRELATION_OPTIONS,
      pearson: false,
      spearman: true,
      report_significance: false,
      flag_significant: true,
      ci: true,
      heatmap: true,
    };
    act(() => {
      useWorkspaceStore.setState({
        correlationOptions: spearmanOnlyOpts,
        correlationResult: {
          ...FULL_RESULT,
          analysis: { ...FULL_RESULT.analysis, options: spearmanOnlyOpts },
          heatmap_metric: "spearman",
          notes: ["95% confidence intervals apply only to Pearson's r."],
        },
      });
    });

    const { rerender } = render(<App initialEntered />);
    const table = screen.getByTestId("correlation-matrix-table");
    expect(within(table).getByText("-0.790***")).toBeInTheDocument();
    expect(within(table).queryByText("p-value")).toBeNull();
    expect(within(table).queryByText("95% CI")).toBeNull();
    expect(screen.getByText("Correlation Heatmap (Spearman's rho)")).toBeInTheDocument();
    expect(screen.getByText("95% confidence intervals apply only to Pearson's r.")).toBeInTheDocument();

    act(() => {
      const noPlotOpts = { ...spearmanOnlyOpts, heatmap: false };
      useWorkspaceStore.setState({
        correlationOptions: noPlotOpts,
        correlationResult: {
          ...FULL_RESULT,
          analysis: { ...FULL_RESULT.analysis, options: noPlotOpts },
          heatmap_metric: "spearman",
        },
      });
    });
    rerender(<App initialEntered />);
    expect(screen.queryByTestId("correlation-heatmap")).toBeNull();

    act(() => {
      const allOffOpts = { ...spearmanOnlyOpts, spearman: false, heatmap: true };
      useWorkspaceStore.setState({
        correlationOptions: allOffOpts,
        correlationResult: {
          ...FULL_RESULT,
          analysis: { ...FULL_RESULT.analysis, options: allOffOpts },
          heatmap_metric: null,
          notes: ["Enable at least one correlation coefficient (Pearson, Spearman, or Kendall)."],
        },
      });
    });
    rerender(<App initialEntered />);
    expect(screen.queryByTestId("correlation-matrix-table")).toBeNull();
    expect(screen.queryByTestId("correlation-heatmap")).toBeNull();
    expect(screen.getByText(/Enable at least one correlation coefficient/)).toBeInTheDocument();
  });

  it("enforces the 15-variable cap in options and store", () => {
    const sixteenCols: ColumnInfo[] = Array.from({ length: 16 }, (_, idx) => ({
      name: `v${idx + 1}`,
      kind: "numeric",
      measure_type: "continuous",
      unique_count: 10,
      missing_count: 0,
    }));
    const firstFifteen = sixteenCols.slice(0, 15).map((c) => c.name);
    act(() => {
      useWorkspaceStore.setState({
        columns: sixteenCols,
        correlationVariables: firstFifteen,
      });
    });

    render(<App initialEntered />);
    const list = screen.getByTestId("correlation-variable-list");
    const sixteenthCheckbox = within(list).getByRole("checkbox", { name: "v16" });
    expect(sixteenthCheckbox).toBeDisabled();
    expect(screen.getByText(/Maximum of 15 variables selected/)).toBeInTheDocument();

    useWorkspaceStore.getState().toggleCorrelationVariable("v16");
    expect(useWorkspaceStore.getState().correlationVariables).toHaveLength(15);
  });

  it("reconciles renamed and nominal-flipped variables and aborts stale requests on dataset switch", async () => {
    const updatedCols: ColumnInfo[] = [
      HABITS_COLUMNS[0]!,
      { ...HABITS_COLUMNS[1]!, name: "hours_studied" },
      { ...HABITS_COLUMNS[2]!, measure_type: "nominal" },
      HABITS_COLUMNS[3]!,
      HABITS_COLUMNS[4]!,
    ];
    const requestedVars: string[][] = [];
    let abortCaptured = false;

    vi.stubGlobal(
      "fetch",
      vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        if (url.includes("/variables/study_hours")) {
          return Promise.resolve(
            new Response(
              JSON.stringify({
                dataset: { id: "study_habits", name: "study_habits.csv", row_count: 30, columns: updatedCols },
                previous_name: "study_hours",
                updated_column: updatedCols[1],
              }),
              { status: 200, headers: { "Content-Type": "application/json" } },
            ),
          );
        }
        if (url.includes("/api/analyze/correlation-matrix") && init?.body) {
          const parsed = JSON.parse(String(init.body)) as { variables: string[] };
          requestedVars.push(parsed.variables);
          if (parsed.variables.includes("slow_trigger")) {
            return new Promise<Response>((_resolve, reject) => {
              init.signal?.addEventListener("abort", () => {
                abortCaptured = true;
                reject(new DOMException("Aborted", "AbortError"));
              });
            });
          }
          return Promise.resolve(
            new Response(JSON.stringify(FULL_RESULT), {
              status: 200,
              headers: { "Content-Type": "application/json" },
            }),
          );
        }
        if (url.includes("/api/datasets/study_scores/preview")) {
          return Promise.resolve(
            new Response(
              JSON.stringify({
                dataset: { id: "study_scores", name: "study_scores.csv", row_count: 48, columns: SINGLE_NUMERIC_COLUMNS },
                rows: [],
                preview_limit: 5000,
              }),
              { status: 200, headers: { "Content-Type": "application/json" } },
            ),
          );
        }
        return Promise.resolve(new Response(JSON.stringify({}), { status: 200 }));
      }),
    );

    const applied = await useWorkspaceStore
      .getState()
      .updateVariableMetadata("study_hours", { name: "hours_studied" });
    expect(applied).toBe(true);
    expect(useWorkspaceStore.getState().correlationVariables).toEqual([
      "hours_studied",
      "practice_score",
      "exam_score",
    ]);
    expect(requestedVars.at(-1)).toEqual(["hours_studied", "practice_score", "exam_score"]);

    useWorkspaceStore.setState({
      correlationVariables: ["slow_trigger", "practice_score"],
    });
    const pendingRun = useWorkspaceStore.getState().runCorrelationAnalysis();
    await useWorkspaceStore.getState().selectDataset("study_scores");
    await pendingRun;

    expect(abortCaptured).toBe(true);
    expect(useWorkspaceStore.getState().activeDatasetId).toBe("study_scores");
    expect(useWorkspaceStore.getState().correlationResult).toBeNull();
  });

  it("never leaks stale independent_ttest summaries and resolves correlation_matrix when loaded", () => {
    const staleTTestResult: IndependentTTestResponse = {
      analysis: {
        test_id: "independent_ttest",
        dataset_id: "study_habits",
        dataset_name: "study_habits.csv",
        dependent_var: "exam_score",
        grouping_var: "study_method",
        group_order: ["A", "B"],
        n_total: 30,
        n_used: 30,
        n_missing: 0,
        options: {
          student_t: true,
          welch_t: true,
          levene: true,
          shapiro_wilk: true,
          cohens_d: true,
          boxplot: true,
          mann_whitney: false,
        },
      },
      ttest_rows: [],
      assumptions: { levene: null, shapiro_wilk: null },
      descriptives: [],
      diagnostics: {
        levene_p: null,
        equal_variance_violated: null,
        shapiro_p_min: null,
        normality_violated: null,
        recommended_test: null,
      },
      boxplot_groups: null,
      python_syntax: "",
      compute_ms: 1.0,
    };

    const payload = assembleExplainPayload(
      {
        id: "correlation.placeholder",
        kind: "ui_text",
        label: "Correlation Matrix",
        parent_component: "Correlation Matrix Results",
      },
      {
        activeDatasetId: "study_habits",
        result: staleTTestResult,
        options: staleTTestResult.analysis.options,
        activeAnalysis: "correlation_matrix",
      },
    );
    expect(payload.analysis).toBeUndefined();
    expect(payload.results_summary).toBeUndefined();

    useWorkspaceStore.setState({ result: staleTTestResult });
    render(<App initialEntered />);
    fireEvent.click(within(screen.getByTestId("correlation-matrix-table")).getByText("-0.810***"), {
      ctrlKey: true,
    });
    expect(payloads[0]?.analysis?.test_id).toBe("correlation_matrix");
    expect(payloads[0]?.results_summary?.student_t).toBeUndefined();
  });

  it("wires Click-to-Explain on table cells, heatmap tiles, options, syntax preview, and refinements", async () => {
    const user = userEvent.setup();
    render(<App initialEntered />);

    const table = screen.getByTestId("correlation-matrix-table");
    const rCell = within(table).getByText("-0.810***");
    fireEvent.click(rCell, { ctrlKey: true });

    expect(payloads).toHaveLength(1);
    const p0 = payloads[0]!;
    expect(p0.target.id).toBe("correlation.results.pearson");
    expect(p0.analysis?.test_id).toBe("correlation_matrix");
    expect(p0.analysis?.dependent_var).toBe("sleep_hours");
    expect(p0.analysis?.grouping_var).toBe("study_hours");
    expect(p0.results_summary?.corr_method).toBe("pearson");
    expect(p0.results_summary?.corr_estimate).toBe(-0.81);
    expect(p0.results_summary?.corr_pair_n).toBe(30);
    expect(JSON.stringify(p0)).not.toContain("SECRET_CORR_SYNTAX");
    expect(table.querySelectorAll('[data-explain-active="true"]')).toHaveLength(1);
    expect(rCell).toHaveAttribute("data-explain-active", "true");

    const spearmanPCell = within(table).getByText("0.017");
    fireEvent.click(spearmanPCell, { ctrlKey: true });
    expect(payloads[1]?.target.id).toBe("correlation.results.spearman.p");
    expect(payloads[1]?.results_summary?.corr_method).toBe("spearman");
    expect(payloads[1]?.results_summary?.corr_estimate).toBe(0.43);
    expect(payloads[1]?.analysis?.dependent_var).toBe("exam_score");
    expect(payloads[1]?.analysis?.grouping_var).toBe("sleep_hours");
    expect(table.querySelectorAll('[data-explain-active="true"]')).toHaveLength(1);

    act(() => {
      useExplainStore.getState().refineExplanation("confused");
      useExplainStore.getState().explainAgain("technical");
    });
    expect(payloads[2]?.analysis?.dependent_var).toBe("exam_score");
    expect(payloads[2]?.analysis?.grouping_var).toBe("sleep_hours");
    expect(payloads[2]?.results_summary?.corr_method).toBe("spearman");
    expect(payloads[3]?.analysis?.dependent_var).toBe("exam_score");
    expect(payloads[3]?.analysis?.grouping_var).toBe("sleep_hours");
    expect(payloads[3]?.results_summary?.corr_method).toBe("spearman");

    fireEvent.click(within(table).getByText("[-0.905, -0.635]"), { ctrlKey: true });
    expect(payloads[4]?.target.id).toBe("correlation.results.ci");
    expect(payloads[4]?.target.value).toBe("[-0.905, -0.635]");
    expect(payloads[4]?.results_summary?.corr_ci_low).toBe(-0.905);
    expect(payloads[4]?.results_summary?.corr_ci_high).toBe(-0.635);

    const tile = screen.getByTestId("heatmap-cell-1-0");
    fireEvent.click(tile, { ctrlKey: true });
    expect(payloads[5]?.target.id).toBe("correlation.plot.cell");
    expect(payloads[5]?.analysis?.dependent_var).toBe("sleep_hours");
    expect(payloads[5]?.analysis?.grouping_var).toBe("study_hours");
    expect(tile.closest("g")).toHaveAttribute("data-explain-active", "true");
    expect(screen.getByTestId("correlation-heatmap")).not.toHaveAttribute("data-explain-active", "true");

    fireEvent.click(within(screen.getByTestId("correlation-heatmap")).getByText("Correlation Heatmap (Pearson's r)"), {
      ctrlKey: true,
    });
    expect(payloads[6]?.target.id).toBe("correlation.plot.heatmap");
    expect(payloads[6]?.analysis?.grouping_var).toBe("");
    expect(screen.getByTestId("correlation-heatmap")).toHaveAttribute("data-explain-active", "true");

    const optionsPanel = screen.getByTestId("correlation-options");
    const spearmanCheckbox = within(optionsPanel).getByRole("checkbox", { name: /Spearman's rho/i });
    expect(spearmanCheckbox).toBeChecked();
    await user.keyboard("{Control>}");
    fireEvent.click(within(optionsPanel).getByText("Spearman's rho"), { ctrlKey: true });
    expect(spearmanCheckbox).toBeChecked();
    expect(payloads[7]?.target.id).toBe("correlation.option.spearman");
    expect(payloads[7]?.analysis?.grouping_var).toBe("");

    fireEvent.click(screen.getByRole("button", { name: /Syntax Preview/i }), { ctrlKey: true });
    expect(payloads[8]?.target.id).toBe("syntax.preview");
    expect(payloads[8]?.analysis?.test_id).toBe("correlation_matrix");
  });

  it("suppresses singleton n < 2 pair values, pluralizes 0 vs 1 numeric copy, and switches heatmap ink by luminance", () => {
    const singletonResult: CorrelationMatrixResponse = {
      ...FULL_RESULT,
      analysis: { ...FULL_RESULT.analysis, variables: ["study_hours", "sleep_hours"] },
      pairs: [
        {
          var_x: "sleep_hours",
          var_y: "study_hours",
          n: 1,
          pearson: makeMetric(0.5, 0.62, "", null, null),
          spearman: null,
          kendall: null,
        },
      ],
    };
    useWorkspaceStore.setState({
      correlationVariables: ["study_hours", "sleep_hours"],
      correlationResult: singletonResult,
    });
    render(<App initialEntered />);

    const table = screen.getByTestId("correlation-matrix-table");
    const singletonEstimateCell = within(table).getByText("0.500");
    expect(singletonEstimateCell).not.toHaveAttribute("data-explain-value");
    fireEvent.click(singletonEstimateCell, { ctrlKey: true });
    expect(payloads[0]?.results_summary?.corr_estimate).toBeNull();
    expect(payloads[0]?.results_summary?.corr_p).toBeNull();

    const nCell = within(table).getByText("1");
    expect(nCell).toHaveAttribute("data-explain-value", "1");

    expect(inkForCorrelation(0.55)).toBe("#111827");
    expect(inkForCorrelation(0.98)).toBe("#ffffff");
    expect(inkForCorrelation(-0.55)).toBe("#111827");
    expect(inkForCorrelation(-0.65)).toBe("#111827");
    expect(inkForCorrelation(-0.7)).toBe("#ffffff");
    expect(inkForCorrelation(null)).toBe("#111827");

    act(() => {
      useWorkspaceStore.setState({ columns: [HABITS_COLUMNS[0]!] });
    });
    expect(screen.getByText(/has 0 numeric variables\./)).toBeInTheDocument();

    act(() => {
      useWorkspaceStore.setState({ columns: SINGLE_NUMERIC_COLUMNS });
    });
    expect(screen.getByText(/has 1 numeric variable\./)).toBeInTheDocument();
  });
});
