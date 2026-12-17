import { act, fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { App } from "../src/App";
import type { ExplainTransport } from "../src/api/explainSocket";
import { assembleExplainPayload } from "../src/explain/contextAssembler";
import {
  setExplainTransportForTests,
  useExplainStore,
} from "../src/store/explainStore";
import {
  DEFAULT_CHI_SQUARE_OPTIONS,
  useWorkspaceStore,
} from "../src/store/workspaceStore";
import type {
  ChiSquareResponse,
  ColumnInfo,
  IndependentTTestResponse,
} from "../src/types/api";
import type { ExplainContextPayload } from "../src/types/explain";

const COURSE_COLUMNS: ColumnInfo[] = [
  { name: "student_id", kind: "categorical", measure_type: "nominal", unique_count: 60, missing_count: 0 },
  { name: "study_method", kind: "categorical", measure_type: "nominal", unique_count: 2, missing_count: 0 },
  { name: "exam_result", kind: "categorical", measure_type: "nominal", unique_count: 2, missing_count: 0 },
  { name: "course_track", kind: "categorical", measure_type: "nominal", unique_count: 3, missing_count: 0 },
];

const SCORES_COLUMNS: ColumnInfo[] = [
  { name: "student_id", kind: "categorical", measure_type: "nominal", unique_count: 48, missing_count: 0 },
  { name: "study_method", kind: "categorical", measure_type: "nominal", unique_count: 2, missing_count: 0 },
  { name: "exam_score", kind: "numeric", measure_type: "continuous", unique_count: 46, missing_count: 0 },
];

const OTHER_COLUMNS: ColumnInfo[] = [
  { name: "ref", kind: "categorical", measure_type: "nominal", unique_count: 40, missing_count: 0 },
  { name: "team", kind: "categorical", measure_type: "nominal", unique_count: 2, missing_count: 0 },
  { name: "outcome", kind: "categorical", measure_type: "nominal", unique_count: 2, missing_count: 0 },
];

function jsonResponse(body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status: 200,
    headers: { "Content-Type": "application/json" },
  });
}

const FULL_OPTIONS = {
  ...DEFAULT_CHI_SQUARE_OPTIONS,
  continuity_correction: true,
  likelihood_ratio: true,
  fisher_exact: true,
  contingency_coefficient: true,
  expected_counts: true,
  row_percentages: true,
  total_percentages: true,
};

const FULL_RESULT: ChiSquareResponse = {
  analysis: {
    test_id: "chi_square",
    dataset_id: "course_outcomes",
    dataset_name: "course_outcomes.csv",
    row_var: "study_method",
    col_var: "exam_result",
    n_total: 60,
    n_used: 60,
    n_missing: 0,
    options: FULL_OPTIONS,
  },
  contingency_table: {
    row_levels: ["Spaced", "Crammed"],
    col_levels: ["Pass", "Fail"],
    rows: [
      {
        row_level: "Spaced",
        cells: [
          { col_level: "Pass", observed: 20, expected: 14, row_percent: 66.7, col_percent: 71.4, total_percent: 33.3 },
          { col_level: "Fail", observed: 10, expected: 16, row_percent: 33.3, col_percent: 31.3, total_percent: 16.7 },
        ],
        total: 30,
        total_percent: 50,
      },
      {
        row_level: "Crammed",
        cells: [
          { col_level: "Pass", observed: 8, expected: 14, row_percent: 26.7, col_percent: 28.6, total_percent: 13.3 },
          { col_level: "Fail", observed: 22, expected: 16, row_percent: 73.3, col_percent: 68.8, total_percent: 36.7 },
        ],
        total: 30,
        total_percent: 50,
      },
    ],
    col_totals: [28, 32],
    col_total_percents: [46.7, 53.3],
    grand_total: 60,
  },
  tests: [
    { test_key: "pearson", test_name: "Pearson chi-square", statistic: 8.8645, df: 1, p_value: 0.0029, note: null },
    {
      test_key: "continuity_correction",
      test_name: "χ² continuity correction",
      statistic: 7.5,
      df: 1,
      p_value: 0.0062,
      note: null,
    },
    {
      test_key: "fisher_exact",
      test_name: "Fisher's exact test",
      statistic: 0.0021,
      df: null,
      p_value: 0.0021,
      note: "Fisher's exact test applies only to 2x2 tables.",
    },
  ],
  nominal: { phi: 0.3844, cramers_v: 0.3844, contingency_coefficient: 0.3588 },
  diagnostics: {
    n_rows: 2,
    n_cols: 2,
    is_2x2: true,
    total_cells: 4,
    min_expected: 14,
    cells_below_5: 0,
    cells_below_5_pct: 0,
    cochran_violated: false,
    significant: true,
  },
  notes: ["Cochran's rule check passed: every expected count is at least 5."],
  python_syntax: "from scipy.stats import chi2_contingency\n# SECRET_CHI_SYNTAX\n",
  compute_ms: 3.1,
};

const CANONICAL_CHI_EXPLAIN_IDS = new Set([
  "chi_square.option.chi_squared",
  "chi_square.option.continuity_correction",
  "chi_square.option.likelihood_ratio",
  "chi_square.option.fisher_exact",
  "chi_square.option.phi_cramers_v",
  "chi_square.option.contingency_coefficient",
  "chi_square.option.expected_counts",
  "chi_square.option.row_percentages",
  "chi_square.option.col_percentages",
  "chi_square.option.total_percentages",
  "chi_square.option.bar_plot",
  "chi_square.option.bar_plot_mode",
  "chi_square.option.bar_plot_layout",
  "chi_square.control.rows",
  "chi_square.control.columns",
  "chi_square.control.swap",
  "chi_square.results.observed",
  "chi_square.results.expected",
  "chi_square.results.row_percent",
  "chi_square.results.col_percent",
  "chi_square.results.total_percent",
  "chi_square.results.total",
  "chi_square.tests.pearson",
  "chi_square.tests.continuity_correction",
  "chi_square.tests.likelihood_ratio",
  "chi_square.tests.fisher_exact",
  "chi_square.tests.df",
  "chi_square.tests.pearson.p",
  "chi_square.tests.continuity_correction.p",
  "chi_square.tests.likelihood_ratio.p",
  "chi_square.tests.fisher_exact.p",
  "chi_square.nominal.phi",
  "chi_square.nominal.cramers_v",
  "chi_square.nominal.contingency_coefficient",
  "chi_square.plot.barplot",
  "chi_square.plot.bar",
  "chi_square.diagnostics.cochran",
]);

describe("Contingency Tables workspace slice (S3.6.b & S3.6.c)", () => {
  let payloads: ExplainContextPayload[] = [];

  beforeEach(() => {
    payloads = [];
    useWorkspaceStore.getState().resetForTests();
    useExplainStore.getState().resetForTests();
    setExplainTransportForTests({
      sendExplain: (payload) => {
        payloads.push(payload);
      },
      sendSpeakText: vi.fn(),
      sendCancel: vi.fn(),
      disconnect: vi.fn(),
    } satisfies ExplainTransport);
    vi.spyOn(useWorkspaceStore.getState(), "initialize").mockResolvedValue();
    useWorkspaceStore.setState({
      datasets: [
        { id: "study_scores", name: "study_scores.csv", row_count: 48, columns: SCORES_COLUMNS },
        { id: "course_outcomes", name: "course_outcomes.csv", row_count: 60, columns: COURSE_COLUMNS },
      ],
      activeDatasetId: "course_outcomes",
      columns: COURSE_COLUMNS,
      activeAnalysis: "chi_square",
      chiSquareRowVar: "study_method",
      chiSquareColVar: "exam_result",
      chiSquareOptions: { ...FULL_OPTIONS },
      chiSquareResult: FULL_RESULT,
    });
  });

  afterEach(() => {
    setExplainTransportForTests(null);
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it("renders stacked APA contingency rows, chi-square tests, nominal association, Citrus bar plot, and syntax", async () => {
    const errSpy = vi.spyOn(console, "error");
    const user = userEvent.setup();
    const { container } = render(<App initialEntered />);

    expect(errSpy).not.toHaveBeenCalled();
    expect(screen.getByTestId("chi-square-options")).toBeInTheDocument();
    expect(screen.getByTestId("analysis-chi_square")).toHaveAttribute("aria-pressed", "true");
    expect(container.querySelectorAll(".rounded-2xl")).toHaveLength(0);
    expect(screen.getByText(/study_method x exam_result/)).toBeInTheDocument();

    const table = screen.getByTestId("chi-square-contingency-table");
    expect(within(table).getByText("Spaced")).toBeInTheDocument();
    expect(within(table).getAllByText("Observed")).toHaveLength(2);
    expect(within(table).getAllByText("Expected")).toHaveLength(2);
    expect(within(table).getAllByText("% within row")).toHaveLength(2);
    expect(within(table).getAllByText("% within total")).toHaveLength(2);
    expect(within(table).getByText("20")).toBeInTheDocument();
    expect(within(table).getAllByText("14.0")).toHaveLength(2);
    expect(within(table).getByText("66.7%")).toBeInTheDocument();
    expect(within(table).getAllByText("33.3%").length).toBeGreaterThan(0);
    expect(within(table).getByText("60")).toBeInTheDocument();

    const testsTable = screen.getByTestId("chi-square-tests-table");
    expect(within(testsTable).getByText("Pearson chi-square")).toBeInTheDocument();
    expect(within(testsTable).getByText("8.864")).toBeInTheDocument();
    expect(within(testsTable).getByText("0.003")).toBeInTheDocument();
    expect(within(testsTable).getByText("Fisher's exact test applies only to 2x2 tables.")).toBeInTheDocument();

    const nominalTable = screen.getByTestId("chi-square-nominal-table");
    expect(within(nominalTable).getByText("Cramér's V")).toBeInTheDocument();
    expect(within(nominalTable).getAllByText("0.384")).toHaveLength(2);
    expect(within(nominalTable).getByText("Contingency coefficient")).toBeInTheDocument();

    const barPlot = screen.getByTestId("chi-square-bar-plot");
    expect(within(barPlot).getByText("Bar Plot (Counts)")).toBeInTheDocument();
    expect(screen.getAllByTestId(/^chi-square-bar-\d/)).toHaveLength(4);
    expect(screen.getByTestId("chi-square-bar-0-0").querySelector("title")?.textContent).toBe("Spaced / Pass: 20");

    await user.click(screen.getByRole("button", { name: /Syntax Preview/i }));
    expect(screen.getByText(/SECRET_CHI_SYNTAX/)).toBeInTheDocument();
  });

  it("guides low-cardinality datasets and loads course_outcomes in one click", async () => {
    const user = userEvent.setup();
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes("/api/datasets/course_outcomes/preview")) {
        return new Response(
          JSON.stringify({
            dataset: {
              id: "course_outcomes",
              name: "course_outcomes.csv",
              row_count: 60,
              columns: COURSE_COLUMNS,
            },
            rows: [],
            preview_limit: 5000,
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      if (url.includes("/api/analyze/chi-square")) {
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
        columns: SCORES_COLUMNS,
        chiSquareRowVar: "study_method",
        chiSquareColVar: "",
        chiSquareResult: null,
        activeAnalysis: "independent_ttest",
      });
    });

    render(<App initialEntered />);
    await user.click(screen.getByTestId("analysis-chi_square"));

    expect(screen.getByTestId("chi-square-insufficient-vars")).toBeInTheDocument();
    await user.click(screen.getByTestId("load-course-outcomes-button"));

    expect(useWorkspaceStore.getState().activeDatasetId).toBe("course_outcomes");
    expect(useWorkspaceStore.getState().chiSquareRowVar).toBe("study_method");
    expect(useWorkspaceStore.getState().chiSquareColVar).toBe("exam_result");
    expect(screen.getByTestId("chi-square-contingency-table")).toBeInTheDocument();
  });

  it("swaps rows and columns, validates equal picks, and honours decoupled options", async () => {
    const runSpy = vi.spyOn(useWorkspaceStore.getState(), "runChiSquareAnalysis").mockResolvedValue();
    act(() => {
      useWorkspaceStore.getState().swapChiSquareVariables();
    });
    expect(runSpy).toHaveBeenCalledTimes(1);
    expect(useWorkspaceStore.getState().chiSquareRowVar).toBe("exam_result");
    expect(useWorkspaceStore.getState().chiSquareColVar).toBe("study_method");

    act(() => {
      useWorkspaceStore.setState({
        chiSquareColVar: "exam_result",
        chiSquareError: "Rows and columns must be different variables.",
        chiSquareResult: FULL_RESULT,
      });
    });
    const { rerender } = render(<App initialEntered />);
    expect(screen.getAllByRole("alert").some((el) => el.textContent?.includes("Rows and columns must be different variables."))).toBe(true);

    const minimalOptions = {
      ...DEFAULT_CHI_SQUARE_OPTIONS,
      phi_cramers_v: false,
      bar_plot: false,
    };
    act(() => {
      useWorkspaceStore.setState({
        chiSquareColVar: "course_track",
        chiSquareError: null,
        chiSquareOptions: minimalOptions,
        chiSquareResult: {
          ...FULL_RESULT,
          analysis: { ...FULL_RESULT.analysis, options: minimalOptions },
          tests: [],
          nominal: null,
          notes: ["Enable at least one chi-square test to evaluate association."],
        },
      });
    });
    rerender(<App initialEntered />);

    expect(screen.queryByTestId("chi-square-tests-table")).toBeNull();
    expect(screen.queryByTestId("chi-square-nominal-table")).toBeNull();
    expect(screen.queryByTestId("chi-square-bar-plot")).toBeNull();
    expect(screen.getByText(/Enable at least one chi-square test/)).toBeInTheDocument();
    const table = screen.getByTestId("chi-square-contingency-table");
    expect(within(table).queryByText("Expected")).toBeNull();
    expect(within(table).queryByText("% within row")).toBeNull();
  });

  it("discards a stale chi-square response after the dataset changes", async () => {
    let resolveFirst: ((response: Response) => void) | null = null;
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.includes("/api/datasets/other/preview")) {
        return jsonResponse({
          dataset: { id: "other", name: "other.csv", row_count: 40, columns: OTHER_COLUMNS },
          rows: [],
          preview_limit: 5000,
        });
      }
      if (url.includes("/api/analyze/chi-square")) {
        const body = JSON.parse(String(init?.body)) as { dataset_id: string };
        if (body.dataset_id === "course_outcomes" && resolveFirst === null) {
          return new Promise<Response>((resolve) => {
            resolveFirst = resolve;
          });
        }
        return jsonResponse({
          ...FULL_RESULT,
          analysis: { ...FULL_RESULT.analysis, dataset_id: body.dataset_id },
        });
      }
      return jsonResponse({});
    });
    vi.stubGlobal("fetch", fetchMock);

    act(() => {
      useWorkspaceStore.setState({
        activeDatasetId: "course_outcomes",
        columns: COURSE_COLUMNS,
        activeAnalysis: "correlation_matrix",
        chiSquareRowVar: "study_method",
        chiSquareColVar: "exam_result",
        chiSquareResult: null,
      });
    });
    const pending = useWorkspaceStore.getState().runChiSquareAnalysis();

    await act(async () => {
      await useWorkspaceStore.getState().selectDataset("other");
    });
    expect(useWorkspaceStore.getState().activeDatasetId).toBe("other");
    expect(useWorkspaceStore.getState().chiSquareResult).toBeNull();

    await act(async () => {
      resolveFirst?.(jsonResponse(FULL_RESULT));
      await pending;
    });
    expect(useWorkspaceStore.getState().chiSquareResult).toBeNull();
  });

  it("never turns missing row percentages into zero-height bars", () => {
    const percentOptions = {
      ...FULL_OPTIONS,
      row_percentages: false,
      bar_plot_mode: "row_percent" as const,
    };
    act(() => {
      useWorkspaceStore.setState({
        chiSquareOptions: percentOptions,
        chiSquareResult: {
          ...FULL_RESULT,
          analysis: { ...FULL_RESULT.analysis, options: percentOptions },
          contingency_table: {
            ...FULL_RESULT.contingency_table,
            rows: FULL_RESULT.contingency_table.rows.map((row) => ({
              ...row,
              cells: row.cells.map((cell) => ({ ...cell, row_percent: null })),
            })),
          },
        },
      });
    });

    render(<App initialEntered />);
    expect(screen.getByText("Bar Plot (% within row)")).toBeInTheDocument();
    expect(screen.queryAllByTestId(/^chi-square-bar-\d/)).toHaveLength(0);
  });

  it("sizes stacked bars by column totals and hides the row-percent stack label", () => {
    const stackedCounts = {
      ...FULL_OPTIONS,
      row_percentages: false,
      bar_plot_layout: "stacked" as const,
    };
    const table = {
      ...FULL_RESULT.contingency_table,
      rows: [
        {
          row_level: "Spaced",
          cells: [
            { col_level: "Pass", observed: 16, expected: 14, row_percent: 53.3, col_percent: 76.2, total_percent: 26.7 },
            { col_level: "Fail", observed: 14, expected: 16, row_percent: 46.7, col_percent: 35.9, total_percent: 23.3 },
          ],
          total: 30,
          total_percent: 50,
        },
        {
          row_level: "Crammed",
          cells: [
            { col_level: "Pass", observed: 5, expected: 7, row_percent: 16.7, col_percent: 23.8, total_percent: 8.3 },
            { col_level: "Fail", observed: 25, expected: 23, row_percent: 83.3, col_percent: 64.1, total_percent: 41.7 },
          ],
          total: 30,
          total_percent: 50,
        },
      ],
      col_totals: [21, 39],
      col_total_percents: [35, 65],
    };
    act(() => {
      useWorkspaceStore.setState({
        chiSquareOptions: stackedCounts,
        chiSquareResult: {
          ...FULL_RESULT,
          analysis: { ...FULL_RESULT.analysis, options: stackedCounts },
          contingency_table: table,
        },
      });
    });

    const assertStackedColumns = (plot: HTMLElement, colTotals: [number, number], scaleMax: number) => {
      expect(plot.querySelectorAll("rect")).toHaveLength(4);
      for (const c of [0, 1] as const) {
        const base = within(plot).getByTestId(`chi-square-bar-0-${c}`);
        const upper = within(plot).getByTestId(`chi-square-bar-1-${c}`);
        const baseTop = Number(base.getAttribute("y"));
        const baseHeight = Number(base.getAttribute("height"));
        const upperTop = Number(upper.getAttribute("y"));
        const upperHeight = Number(upper.getAttribute("height"));
        expect(baseHeight).toBeGreaterThan(0);
        expect(upperHeight).toBeGreaterThan(0);
        expect(baseTop).toBeGreaterThanOrEqual(16);
        expect(upperTop).toBeGreaterThanOrEqual(16);
        expect(baseTop + baseHeight).toBeCloseTo(236, 4);
        expect(upperTop + upperHeight).toBeCloseTo(baseTop, 4);
        const expectedTop = 16 + 220 * (1 - colTotals[c] / scaleMax);
        expect(upperTop).toBeCloseTo(expectedTop, 4);
        expect(baseHeight + upperHeight).toBeCloseTo(236 - expectedTop, 4);
      }
    };

    const { unmount } = render(<App initialEntered />);
    const countPlot = screen.getByTestId("chi-square-bar-plot");
    assertStackedColumns(countPlot, [21, 39], 40);
    expect(within(countPlot).getByText("21")).toBeInTheDocument();
    expect(within(countPlot).getByText("39")).toBeInTheDocument();
    unmount();

    const percentOptions = { ...stackedCounts, row_percentages: true, bar_plot_mode: "row_percent" as const };
    act(() => {
      useWorkspaceStore.setState({
        chiSquareOptions: percentOptions,
        chiSquareResult: {
          ...FULL_RESULT,
          analysis: { ...FULL_RESULT.analysis, options: percentOptions },
          contingency_table: table,
        },
      });
    });
    render(<App initialEntered />);
    const percentPlot = screen.getByTestId("chi-square-bar-plot");
    assertStackedColumns(percentPlot, [70, 130], 200);
    expect(within(percentPlot).queryByText(/^\d+(\.\d+)?%$/)).toBeNull();
  });

  it("switches bar mode and layout through the store and options panel", async () => {
    const runSpy = vi.spyOn(useWorkspaceStore.getState(), "runChiSquareAnalysis").mockResolvedValue();
    const user = userEvent.setup();
    render(<App initialEntered />);

    act(() => {
      useWorkspaceStore.getState().setChiSquareBarPlotLayout("stacked");
    });
    expect(runSpy).toHaveBeenCalledTimes(1);
    expect(useWorkspaceStore.getState().chiSquareOptions.bar_plot_layout).toBe("stacked");

    act(() => {
      useWorkspaceStore.getState().setChiSquareBarPlotMode("row_percent");
    });
    expect(runSpy).toHaveBeenCalledTimes(2);
    expect(useWorkspaceStore.getState().chiSquareOptions.bar_plot_mode).toBe("row_percent");

    act(() => {
      useWorkspaceStore.setState({
        chiSquareOptions: { ...FULL_OPTIONS, bar_plot_mode: "row_percent", bar_plot_layout: "stacked" },
        chiSquareResult: {
          ...FULL_RESULT,
          analysis: {
            ...FULL_RESULT.analysis,
            options: { ...FULL_OPTIONS, bar_plot_mode: "row_percent", bar_plot_layout: "stacked" },
          },
        },
      });
    });
    expect(screen.getByText("Bar Plot (% within row)")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Stacked" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getAllByTestId(/^chi-square-bar-\d/)).toHaveLength(4);

    await user.click(screen.getByRole("button", { name: "Grouped" }));
    expect(runSpy).toHaveBeenCalledTimes(3);
    expect(useWorkspaceStore.getState().chiSquareOptions.bar_plot_layout).toBe("grouped");
  });

  it("never leaks stale independent_ttest summaries and resolves chi_square when loaded", () => {
    const staleTTestResult: IndependentTTestResponse = {
      analysis: {
        test_id: "independent_ttest",
        dataset_id: "course_outcomes",
        dataset_name: "course_outcomes.csv",
        dependent_var: "exam_score",
        grouping_var: "study_method",
        group_order: ["A", "B"],
        n_total: 60,
        n_used: 60,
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

    const emptyPayload = assembleExplainPayload(
      {
        id: "chi_square.placeholder",
        kind: "ui_text",
        label: "Contingency Tables",
        parent_component: "Contingency Tables Results",
      },
      {
        activeDatasetId: "course_outcomes",
        result: staleTTestResult,
        options: staleTTestResult.analysis.options,
        chiSquareResult: null,
        activeAnalysis: "chi_square",
      },
    );
    expect(emptyPayload.analysis).toBeUndefined();
    expect(emptyPayload.results_summary).toBeUndefined();

    useWorkspaceStore.setState({ result: staleTTestResult });
    render(<App initialEntered />);
    fireEvent.click(within(screen.getByTestId("chi-square-contingency-table")).getByText("20"), {
      ctrlKey: true,
    });
    expect(payloads[0]?.analysis?.test_id).toBe("chi_square");
    expect(payloads[0]?.results_summary?.student_t).toBeUndefined();
    expect(payloads[0]?.results_summary?.chi_cell_observed).toBe(20);
  });

  it("wires Click-to-Explain across cells, tests, nominal, bar SVG, notes, options, and refinements", async () => {
    const runSpy = vi.spyOn(useWorkspaceStore.getState(), "runChiSquareAnalysis").mockResolvedValue();
    const user = userEvent.setup();
    const { container } = render(<App initialEntered />);

    const emittedIds = Array.from(container.querySelectorAll('[data-explain-id^="chi_square."]'))
      .map((el) => el.getAttribute("data-explain-id")!)
      .filter(Boolean);
    expect(emittedIds.length).toBeGreaterThan(0);
    for (const id of emittedIds) {
      expect(CANONICAL_CHI_EXPLAIN_IDS.has(id)).toBe(true);
    }

    const ctTable = screen.getByTestId("chi-square-contingency-table");
    const obsCell = within(ctTable).getByText("20");
    fireEvent.click(obsCell, { ctrlKey: true });
    expect(payloads[0]?.target.id).toBe("chi_square.results.observed");
    expect(payloads[0]?.results_summary?.chi_cell_row).toBe("Spaced");
    expect(payloads[0]?.results_summary?.chi_cell_col).toBe("Pass");
    expect(payloads[0]?.results_summary?.chi_cell_observed).toBe(20);
    expect(payloads[0]?.results_summary?.chi_cell_expected).toBe(14);
    expect(JSON.stringify(payloads[0])).not.toContain("SECRET_CHI_SYNTAX");
    expect(ctTable.querySelectorAll('[data-explain-active="true"]')).toHaveLength(1);
    expect(obsCell).toHaveAttribute("data-explain-active", "true");

    fireEvent.click(within(ctTable).getByText("66.7%"), { ctrlKey: true });
    expect(payloads[1]?.target.id).toBe("chi_square.results.row_percent");
    expect(payloads[1]?.results_summary?.chi_cell_row_pct).toBe(66.7);

    act(() => {
      useExplainStore.getState().refineExplanation("confused");
      useExplainStore.getState().explainAgain("technical");
    });
    expect(payloads[2]?.analysis?.test_id).toBe("chi_square");
    expect(payloads[2]?.results_summary?.chi_cell_row).toBe("Spaced");
    expect(payloads[2]?.results_summary?.chi_cell_col).toBe("Pass");
    expect(payloads[3]?.analysis?.test_id).toBe("chi_square");
    expect(payloads[3]?.results_summary?.chi_cell_row).toBe("Spaced");
    expect(payloads[3]?.results_summary?.chi_cell_col).toBe("Pass");

    const testsTable = screen.getByTestId("chi-square-tests-table");
    const fisherPCell = testsTable.querySelector('[data-explain-id="chi_square.tests.fisher_exact.p"]');
    expect(fisherPCell).not.toBeNull();
    fireEvent.click(fisherPCell!, { ctrlKey: true });
    expect(payloads[4]?.target.id).toBe("chi_square.tests.fisher_exact.p");
    expect(payloads[4]?.results_summary?.chi_test_key).toBe("fisher_exact");
    expect(payloads[4]?.results_summary?.chi_p).toBe(0.0021);

    const nominalTable = screen.getByTestId("chi-square-nominal-table");
    fireEvent.click(within(nominalTable).getByText("Cramér's V"), { ctrlKey: true });
    expect(payloads[5]?.target.id).toBe("chi_square.nominal.cramers_v");
    expect(payloads[5]?.results_summary?.chi_cramers_v).toBe(0.3844);

    const bar = screen.getByTestId("chi-square-bar-0-0");
    fireEvent.click(bar, { ctrlKey: true });
    expect(payloads[6]?.target.id).toBe("chi_square.plot.bar");
    expect(payloads[6]?.results_summary?.chi_cell_row).toBe("Spaced");
    expect(payloads[6]?.results_summary?.chi_cell_col).toBe("Pass");
    expect(bar).toHaveAttribute("data-explain-active", "true");
    expect(screen.getByTestId("chi-square-bar-plot")).not.toHaveAttribute("data-explain-active", "true");

    fireEvent.click(screen.getByText("Bar Plot (Counts)"), { ctrlKey: true });
    expect(payloads[7]?.target.id).toBe("chi_square.plot.barplot");
    expect(screen.getByTestId("chi-square-bar-plot")).toHaveAttribute("data-explain-active", "true");

    fireEvent.click(screen.getByText(/Cochran's rule check passed/), { ctrlKey: true });
    expect(payloads[8]?.target.id).toBe("chi_square.diagnostics.cochran");
    expect(payloads[8]?.diagnostics?.chi_cochran_violated).toBe(false);

    const optionsPanel = screen.getByTestId("chi-square-options");
    const pearsonCheckbox = within(optionsPanel).getByRole("checkbox", { name: /Pearson chi-square/i });
    expect(pearsonCheckbox).toBeChecked();
    await user.keyboard("{Control>}");
    fireEvent.click(within(optionsPanel).getByText("Pearson chi-square"), { ctrlKey: true });
    fireEvent.click(within(optionsPanel).getByRole("button", { name: "Stacked" }), { ctrlKey: true });
    fireEvent.click(within(optionsPanel).getByRole("button", { name: /Swap rows and columns/i }), { ctrlKey: true });
    expect(pearsonCheckbox).toBeChecked();
    expect(useWorkspaceStore.getState().chiSquareOptions.bar_plot_layout).toBe("grouped");
    expect(useWorkspaceStore.getState().chiSquareRowVar).toBe("study_method");
    expect(runSpy).not.toHaveBeenCalled();
    expect(payloads[9]?.target.id).toBe("chi_square.option.chi_squared");
    expect(payloads[10]?.target.id).toBe("chi_square.option.bar_plot_layout");
    expect(payloads[11]?.target.id).toBe("chi_square.control.swap");

    fireEvent.click(screen.getByRole("button", { name: /Syntax Preview/i }), { ctrlKey: true });
    expect(payloads[12]?.target.id).toBe("syntax.preview");
    expect(payloads[12]?.analysis?.test_id).toBe("chi_square");
  });

  it("masks singleton observed < 2 cells across table metrics, totals, and both bar modes", () => {
    const sparseBase: ChiSquareResponse = {
      ...FULL_RESULT,
      contingency_table: {
        ...FULL_RESULT.contingency_table,
        rows: [
          {
            row_level: "Spaced",
            cells: [
              { col_level: "Pass", observed: 1, expected: 3.0, row_percent: 100.0, col_percent: 5.0, total_percent: 3.2 },
              { col_level: "Fail", observed: 0, expected: 2.0, row_percent: 0.0, col_percent: 0.0, total_percent: 0.0 },
            ],
            total: 1,
            total_percent: 3.2,
          },
          {
            row_level: "Crammed",
            cells: [
              { col_level: "Pass", observed: 10, expected: 8.0, row_percent: 33.3, col_percent: 95.0, total_percent: 32.3 },
              { col_level: "Fail", observed: 20, expected: 18.0, row_percent: 66.7, col_percent: 100.0, total_percent: 64.5 },
            ],
            total: 30,
            total_percent: 96.8,
          },
        ],
        col_totals: [11, 20],
        col_total_percents: [35.5, 64.5],
        grand_total: 31,
      },
      diagnostics: { ...FULL_RESULT.diagnostics, min_expected: 2.0, cells_below_5: 2, cells_below_5_pct: 50, cochran_violated: true },
    };

    const sparseOptions = { ...FULL_OPTIONS, col_percentages: true };
    act(() => {
      useWorkspaceStore.setState({
        chiSquareOptions: sparseOptions,
        chiSquareResult: { ...sparseBase, analysis: { ...sparseBase.analysis, options: sparseOptions } },
      });
    });

    const { rerender } = render(<App initialEntered />);
    const table = screen.getByTestId("chi-square-contingency-table");
    const obsOneCells = within(table).getAllByText("1");
    expect(obsOneCells[0]).not.toHaveAttribute("data-explain-value");
    expect(within(table).getByText("3.0")).not.toHaveAttribute("data-explain-value");
    const sparseRowPctCell = table.querySelector(
      '[data-explain-id="chi_square.results.row_percent"][data-explain-var-x="Spaced"][data-explain-var-y="Pass"]',
    );
    expect(sparseRowPctCell).not.toBeNull();
    expect(sparseRowPctCell!).not.toHaveAttribute("data-explain-value");
    const denseColPctCell = table.querySelector(
      '[data-explain-id="chi_square.results.col_percent"][data-explain-var-x="Crammed"][data-explain-var-y="Fail"]',
    );
    expect(denseColPctCell).toHaveAttribute("data-explain-value", "100");
    expect(within(table).getByText("5.0%")).not.toHaveAttribute("data-explain-value");
    expect(within(table).getAllByText("3.2%")[0]).not.toHaveAttribute("data-explain-value");
    expect(within(table).getAllByText("3.2%")[1]).not.toHaveAttribute("data-explain-value");
    expect(obsOneCells[1]).not.toHaveAttribute("data-explain-value");

    fireEvent.click(obsOneCells[0]!, { ctrlKey: true });
    expect(payloads[0]?.results_summary?.chi_cell_observed).toBeNull();
    expect(payloads[0]?.results_summary?.chi_cell_expected).toBeNull();
    expect(payloads[0]?.results_summary?.chi_cell_row_pct).toBeNull();
    expect(payloads[0]?.results_summary?.chi_cell_col_pct).toBeNull();
    expect(payloads[0]?.results_summary?.chi_cell_total_pct).toBeNull();
    expect(payloads[0]?.results_summary?.chi_cell_row).toBe("Spaced");
    expect(payloads[0]?.results_summary?.chi_cell_col).toBe("Pass");

    const countBar00 = screen.getByTestId("chi-square-bar-0-0");
    const countBar01 = screen.getByTestId("chi-square-bar-0-1");
    expect(countBar00).not.toHaveAttribute("data-explain-value");
    expect(countBar01).not.toHaveAttribute("data-explain-value");
    expect(screen.getByTestId("chi-square-bar-1-0")).toHaveAttribute("data-explain-value", "10");
    fireEvent.click(countBar00, { ctrlKey: true });
    expect(payloads[1]?.results_summary?.chi_cell_observed).toBeNull();
    expect(payloads[1]?.results_summary?.chi_cell_row_pct).toBeNull();

    const pctPlotOptions = { ...sparseOptions, row_percentages: false, bar_plot_mode: "row_percent" as const };
    act(() => {
      useWorkspaceStore.setState({
        chiSquareOptions: pctPlotOptions,
        chiSquareResult: { ...sparseBase, analysis: { ...sparseBase.analysis, options: pctPlotOptions } },
      });
    });
    rerender(<App initialEntered />);
    expect(screen.getByTestId("chi-square-bar-0-0")).not.toHaveAttribute("data-explain-value");
    expect(screen.getByTestId("chi-square-bar-1-0")).toHaveAttribute("data-explain-value", "33.3");
  });
});
