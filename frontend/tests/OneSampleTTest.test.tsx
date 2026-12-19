import { act, fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { App } from "../src/App";
import type { ExplainTransport } from "../src/api/explainSocket";
import {
  setExplainTransportForTests,
  useExplainStore,
} from "../src/store/explainStore";
import {
  DEFAULT_ONE_SAMPLE_OPTIONS,
  useWorkspaceStore,
} from "../src/store/workspaceStore";
import type { ColumnInfo, OneSampleTTestResponse } from "../src/types/api";
import type { ExplainContextPayload } from "../src/types/explain";

const COLUMNS: ColumnInfo[] = [
  { name: "score", kind: "numeric", unique_count: 7, missing_count: 1 },
  { name: "note", kind: "categorical", unique_count: 8, missing_count: 0 },
];

const RESULT: OneSampleTTestResponse = {
  analysis: {
    test_id: "one_sample_ttest",
    dataset_id: "scores",
    dataset_name: "scores.csv",
    variable: "score",
    test_value: 18,
    n_total: 8,
    n_used: 7,
    n_missing: 1,
    options: { ...DEFAULT_ONE_SAMPLE_OPTIONS },
  },
  ttest_rows: [
    {
      test_key: "student",
      test_name: "Student's",
      statistic: 2.4213,
      df: 6,
      p_value: 0.0517,
      mean: 22.2857,
      sd: 4.6831,
      se: 1.7701,
      ci_low: 17.9543,
      ci_high: 26.6171,
      cohens_d: 0.9152,
      hl_diff: null,
      rank_biserial_r: null,
    },
  ],
  cohens_d: 0.9152,
  assumptions: {
    levene: null,
    shapiro_wilk: {
      residuals_statistic: 0.9421,
      residuals_p_value: 0.0461,
      residuals_violated: true,
      groups: [
        {
          group: "score",
          n: 7,
          statistic: 0.9421,
          p_value: 0.0461,
          violated: true,
        },
      ],
      p_min: 0.0461,
      violated: true,
    },
  },
  descriptives: [
    {
      name: "score",
      n: 7,
      mean: 22.2857,
      sd: 4.6831,
      se: 1.7701,
      median: 22,
      q1: 19,
      q3: 26,
      min: 15,
      max: 31,
      iqr: 7,
      whisker_low: 15,
      whisker_high: 31,
      outlier_count: 0,
    },
  ],
  variable_sd: 4.6831,
  diagnostics: { shapiro_p: 0.0461, normality_violated: true },
  boxplot_groups: [
    {
      name: "score",
      n: 7,
      q1: 19,
      median: 22,
      q3: 26,
      mean: 22.2857,
      whisker_low: 15,
      whisker_high: 31,
      outliers: [],
    },
  ],
  notes: [],
  python_syntax: "from scipy import stats\n# SECRET_ONE_SAMPLE_SYNTAX\n",
  compute_ms: 2.1,
};

describe("One-sample t-test workspace slice", () => {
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
        { id: "scores", name: "scores.csv", row_count: 8, columns: COLUMNS },
      ],
      activeDatasetId: "scores",
      columns: COLUMNS,
      activeAnalysis: "one_sample_ttest",
      oneSampleVariable: "score",
      oneSampleTestValue: 18,
      oneSampleOptions: { ...DEFAULT_ONE_SAMPLE_OPTIONS },
      oneSampleResult: RESULT,
    });
  });

  afterEach(() => {
    setExplainTransportForTests(null);
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it("renders the table, selected-column summary, normality state, and plot", () => {
    render(<App initialEntered />);
    expect(screen.getByTestId("one-sample-options")).toBeInTheDocument();
    const table = screen.getByTestId("one-sample-table");
    expect(within(table).getByText("2.421")).toBeInTheDocument();
    expect(table.textContent).toContain("[17.95, 26.62]");
    expect(
      screen.getByTestId("one-sample-descriptives-table"),
    ).toBeInTheDocument();
    expect(screen.getByTestId("one-sample-shapiro-table")).toBeInTheDocument();
    expect(screen.getByText("Values not normal")).toBeInTheDocument();
    expect(
      screen.getByRole("img", { name: "Group boxplot of score" }),
    ).toBeInTheDocument();
  });

  it("keeps the boxplot when the descriptives table is off and emits only aggregate explain data", () => {
    useWorkspaceStore.setState({
      oneSampleResult: {
        ...RESULT,
        descriptives: [],
        analysis: {
          ...RESULT.analysis,
          options: { ...RESULT.analysis.options, descriptives: false },
        },
      },
    });
    render(<App initialEntered />);
    expect(screen.queryByTestId("one-sample-descriptives-table")).toBeNull();
    expect(
      screen.getByRole("img", { name: "Group boxplot of score" }),
    ).toBeInTheDocument();
    fireEvent.click(
      within(screen.getByTestId("one-sample-table")).getByText("2.421"),
      { ctrlKey: true },
    );
    expect(payloads[0]?.analysis?.test_id).toBe("one_sample_ttest");
    expect(payloads[0]?.results_summary?.one_sample_t).toBeCloseTo(2.4213);
    expect(payloads[0]?.results_summary?.one_sample_test_value).toBe(18);
    expect(JSON.stringify(payloads[0])).not.toContain(
      "SECRET_ONE_SAMPLE_SYNTAX",
    );
  });

  it("renders standalone Cohen's d when Student's t is off and grounds follow-up CI explain", () => {
    useWorkspaceStore.setState({
      oneSampleOptions: { ...DEFAULT_ONE_SAMPLE_OPTIONS, student_t: false },
      oneSampleResult: {
        ...RESULT,
        ttest_rows: [],
        cohens_d: 0.9152,
        analysis: {
          ...RESULT.analysis,
          options: { ...DEFAULT_ONE_SAMPLE_OPTIONS, student_t: false },
        },
      },
    });
    render(<App initialEntered />);
    expect(screen.queryByTestId("one-sample-table")).toBeNull();
    const effectTable = screen.getByTestId("one-sample-effect-table");
    const dCell = within(effectTable).getByText("0.915");
    fireEvent.click(dCell, { ctrlKey: true });
    expect(payloads[0]?.target.id).toBe("one_sample.results.cohens_d");
    expect(payloads[0]?.results_summary?.one_sample_d).toBeCloseTo(0.9152);

    act(() => {
      useWorkspaceStore.setState({
        oneSampleOptions: { ...DEFAULT_ONE_SAMPLE_OPTIONS },
        oneSampleResult: RESULT,
      });
    });
    const ciCell = within(screen.getByTestId("one-sample-table")).getByText(
      "[17.95, 26.62]",
    );
    fireEvent.click(ciCell, { ctrlKey: true });
    expect(payloads[1]?.target.id).toBe("one_sample.results.ci");
    expect(payloads[1]?.target.value).toBe("[17.95, 26.62]");
    expect(payloads[1]?.results_summary?.one_sample_ci_low).toBeCloseTo(17.9543);
    expect(payloads[1]?.results_summary?.one_sample_ci_high).toBeCloseTo(26.6171);

    useExplainStore.getState().explainAgain("simpler");
    const followUp = payloads[2];
    expect(followUp?.analysis?.test_id).toBe("one_sample_ttest");
    expect(followUp?.results_summary?.one_sample_t).toBeCloseTo(2.4213);
    expect(followUp?.results_summary?.one_sample_ci_low).toBeCloseTo(17.9543);
    expect(followUp?.results_summary?.one_sample_ci_high).toBeCloseTo(26.6171);
    expect(followUp?.results_summary?.one_sample_test_value).toBe(18);
  });

  it("switches via the ribbon, toggles syntax preview, and accepts cleared/negative test values", async () => {
    const user = userEvent.setup();
    const analyzeRequests: { test_value: number; variable: string }[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        if (url.includes("/api/analyze/one-sample-ttest") && init?.body) {
          const parsed = JSON.parse(String(init.body)) as {
            test_value: number;
            variable: string;
          };
          analyzeRequests.push(parsed);
          return new Response(
            JSON.stringify({
              ...RESULT,
              analysis: { ...RESULT.analysis, test_value: parsed.test_value },
            }),
            { status: 200, headers: { "Content-Type": "application/json" } },
          );
        }
        return new Response(JSON.stringify({}), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }),
    );

    render(<App initialEntered />);
    expect(screen.getByTestId("analysis-one_sample_ttest")).toHaveAttribute(
      "aria-pressed",
      "true",
    );

    await user.click(screen.getByRole("button", { name: /Syntax Preview/i }));
    expect(screen.getByText(/SECRET_ONE_SAMPLE_SYNTAX/)).toBeInTheDocument();

    await user.click(screen.getByTestId("analysis-descriptives"));
    expect(screen.getByTestId("descriptives-options")).toBeInTheDocument();
    await user.click(screen.getByTestId("analysis-one_sample_ttest"));
    expect(screen.getByTestId("one-sample-results")).toBeInTheDocument();

    const input = screen.getByLabelText("Test value") as HTMLInputElement;
    await user.clear(input);
    expect(input.value).toBe("");
    expect(screen.getByText("Enter a finite test value.")).toBeInTheDocument();

    await user.type(input, "-5.5");
    expect(input.value).toBe("-5.5");
    expect(analyzeRequests.at(-1)?.test_value).toBe(-5.5);
  });

  it("reconciles oneSampleVariable when metadata flips numeric to nominal", async () => {
    const twoNumColumns: ColumnInfo[] = [
      {
        name: "score",
        kind: "numeric",
        measure_type: "continuous",
        unique_count: 7,
        missing_count: 1,
      },
      {
        name: "bonus",
        kind: "numeric",
        measure_type: "continuous",
        unique_count: 7,
        missing_count: 0,
      },
      {
        name: "note",
        kind: "categorical",
        measure_type: "nominal",
        unique_count: 8,
        missing_count: 0,
      },
    ];
    useWorkspaceStore.setState({
      datasets: [
        { id: "scores", name: "scores.csv", row_count: 8, columns: twoNumColumns },
      ],
      columns: twoNumColumns,
      oneSampleVariable: "score",
    });

    const analyzedVariables: string[] = [];
    const updatedColumns: ColumnInfo[] = [
      { ...twoNumColumns[0]!, measure_type: "nominal" },
      twoNumColumns[1]!,
      twoNumColumns[2]!,
    ];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        if (url.includes("/variables/score")) {
          return new Response(
            JSON.stringify({
              dataset: {
                id: "scores",
                name: "scores.csv",
                row_count: 8,
                columns: updatedColumns,
              },
              previous_name: "score",
              updated_column: updatedColumns[0],
            }),
            { status: 200, headers: { "Content-Type": "application/json" } },
          );
        }
        if (url.includes("/api/analyze/one-sample-ttest") && init?.body) {
          const parsed = JSON.parse(String(init.body)) as { variable: string };
          analyzedVariables.push(parsed.variable);
          return new Response(
            JSON.stringify({
              ...RESULT,
              analysis: { ...RESULT.analysis, variable: parsed.variable },
            }),
            { status: 200, headers: { "Content-Type": "application/json" } },
          );
        }
        return new Response(JSON.stringify({}), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }),
    );

    const applied = await useWorkspaceStore
      .getState()
      .updateVariableMetadata("score", { measure_type: "nominal" });
    expect(applied).toBe(true);
    expect(useWorkspaceStore.getState().oneSampleVariable).toBe("bonus");
    expect(analyzedVariables).toEqual(["bonus"]);
  });

  it("shows empty-option guidance when all outputs are off and green normality badge when normal", () => {
    useWorkspaceStore.setState({
      oneSampleOptions: {
        student_t: false,
        wilcoxon: false,
        cohens_d: false,
        shapiro_wilk: false,
        descriptives: false,
        boxplot: false,
      },
      oneSampleResult: {
        ...RESULT,
        ttest_rows: [],
        cohens_d: null,
        assumptions: { levene: null, shapiro_wilk: null },
        descriptives: [],
        boxplot_groups: null,
        diagnostics: { shapiro_p: null, normality_violated: null },
        analysis: {
          ...RESULT.analysis,
          options: {
            student_t: false,
            wilcoxon: false,
            cohens_d: false,
            shapiro_wilk: false,
            descriptives: false,
            boxplot: false,
          },
        },
      },
    });
    const { rerender } = render(<App initialEntered />);
    expect(
      screen.getByText("Enable at least one output option on the left."),
    ).toBeInTheDocument();

    act(() => {
      useWorkspaceStore.setState({
        oneSampleResult: {
          ...RESULT,
          diagnostics: { shapiro_p: 0.42, normality_violated: false },
        },
      });
    });
    rerender(<App initialEntered />);
    expect(screen.getByText(/Values look normal/)).toBeInTheDocument();

    act(() => {
      useWorkspaceStore.setState({
        oneSampleOptions: {
          student_t: false,
          wilcoxon: false,
          cohens_d: true,
          shapiro_wilk: false,
          descriptives: false,
          boxplot: false,
        },
        oneSampleResult: {
          ...RESULT,
          ttest_rows: [],
          cohens_d: null,
          assumptions: { levene: null, shapiro_wilk: null },
          descriptives: [],
          boxplot_groups: null,
          diagnostics: { shapiro_p: null, normality_violated: null },
          notes: [
            "Cohen's d is undefined because the sample standard deviation is zero.",
          ],
          analysis: {
            ...RESULT.analysis,
            options: {
              student_t: false,
              wilcoxon: false,
              cohens_d: true,
              shapiro_wilk: false,
              descriptives: false,
              boxplot: false,
            },
          },
        },
      });
    });
    rerender(<App initialEntered />);
    expect(
      screen.queryByText("Enable at least one output option on the left."),
    ).toBeNull();
    expect(
      screen.getByText(
        "Cohen's d is undefined because the sample standard deviation is zero.",
      ),
    ).toBeInTheDocument();
  });

  it("renders unified Student + Wilcoxon APA table, hides df/SD/SE when Wilcoxon-only, and gates one_sample_d", () => {
    const wxRow = {
      test_key: "wilcoxon" as const,
      test_name: "Wilcoxon W",
      statistic: 27.0,
      df: null,
      p_value: 0.031,
      mean: null,
      sd: null,
      se: null,
      ci_low: 0.5,
      ci_high: 8.5,
      cohens_d: null,
      hl_diff: 4.5,
      rank_biserial_r: 0.929,
    };

    const { rerender } = render(<App initialEntered />);
    const enableBtn = screen.getByTestId("enable-one-sample-wilcoxon-button");
    fireEvent.click(enableBtn, { ctrlKey: true });
    expect(useWorkspaceStore.getState().oneSampleOptions.wilcoxon).toBe(false);
    fireEvent.click(enableBtn, { metaKey: true });
    expect(useWorkspaceStore.getState().oneSampleOptions.wilcoxon).toBe(false);
    expect(payloads.map((p) => p.target.id)).toEqual([
      "one_sample.option.wilcoxon",
      "one_sample.option.wilcoxon",
    ]);
    payloads.length = 0;

    act(() => {
      fireEvent.click(enableBtn);
    });
    expect(useWorkspaceStore.getState().oneSampleOptions.wilcoxon).toBe(true);

    act(() => {
      useWorkspaceStore.setState({
        oneSampleOptions: { ...DEFAULT_ONE_SAMPLE_OPTIONS, wilcoxon: true },
        oneSampleResult: {
          ...RESULT,
          analysis: {
            ...RESULT.analysis,
            options: { ...DEFAULT_ONE_SAMPLE_OPTIONS, wilcoxon: true },
          },
          diagnostics: {
            shapiro_p: 0.0461,
            normality_violated: true,
            recommended_test: "wilcoxon",
          },
          ttest_rows: [...RESULT.ttest_rows, wxRow],
        },
      });
    });
    rerender(<App initialEntered />);

    expect(screen.queryByTestId("enable-one-sample-wilcoxon-button")).toBeNull();
    const table = screen.getByTestId("one-sample-table");
    const bothHeaders = within(table)
      .getAllByRole("columnheader")
      .map((th) => th.textContent);
    expect(bothHeaders).toEqual([
      "Test",
      "Statistic (t / W)",
      "df",
      "p",
      "Mean / HL gap",
      "SD",
      "SE",
      "95% CI",
      "Effect Size",
    ]);
    expect(within(table).getByText("Wilcoxon W").closest("td")).toHaveTextContent(
      "Recommended",
    );
    expect(
      table.querySelector('[data-explain-id="one_sample.results.wilcoxon.rank_biserial_r"]'),
    ).toHaveTextContent("rrb = 0.929");
    expect(
      table.querySelector('[data-explain-id="one_sample.results.cohens_d"]'),
    ).toHaveTextContent("d = 0.915");
    expect(
      screen.getByText(/Implied pseudomedian of the variable = 22\.500/i),
    ).toBeInTheDocument();

    act(() => {
      fireEvent.click(within(table).getByText("27.0"), { ctrlKey: true });
      fireEvent.click(
        screen.getByText(/values depart from a bell shape/i).closest("[data-explain-id]") as Element,
        { ctrlKey: true },
      );
    });
    expect(payloads[0]?.target.id).toBe("one_sample.results.wilcoxon.w");
    expect(payloads[0]?.results_summary?.wilcoxon_w).toBeCloseTo(27.0);
    expect(payloads[0]?.results_summary?.wilcoxon_hl).toBeCloseTo(4.5);
    expect(payloads[0]?.results_summary?.wilcoxon_ci_low).toBeCloseTo(0.5);
    expect(payloads[0]?.results_summary?.rank_biserial_r).toBeCloseTo(0.929);
    expect(payloads[0]?.diagnostics?.recommended_test).toBe("wilcoxon");
    expect(payloads[1]?.target.id).toBe("one_sample.assumptions.shapiro.badge");

    act(() => {
      useWorkspaceStore.setState({
        oneSampleOptions: {
          ...DEFAULT_ONE_SAMPLE_OPTIONS,
          student_t: false,
          wilcoxon: true,
        },
        oneSampleResult: {
          ...RESULT,
          cohens_d: 0.9152,
          analysis: {
            ...RESULT.analysis,
            options: {
              ...DEFAULT_ONE_SAMPLE_OPTIONS,
              student_t: false,
              wilcoxon: true,
            },
          },
          diagnostics: {
            shapiro_p: 0.0461,
            normality_violated: true,
            recommended_test: "wilcoxon",
          },
          ttest_rows: [{ ...wxRow, ci_low: null, ci_high: null }],
        },
      });
    });
    rerender(<App initialEntered />);

    const wxTable = screen.getByTestId("one-sample-table");
    const wxHeaders = within(wxTable)
      .getAllByRole("columnheader")
      .map((th) => th.textContent);
    expect(wxHeaders).toEqual(["Test", "W", "p", "HL", "95% CI", "Rank-Biserial r"]);
    expect(screen.getByText(/needs at least 6 non-zero gaps/i)).toBeInTheDocument();

    act(() => {
      fireEvent.click(within(wxTable).getByText("27.0"), { ctrlKey: true });
    });
    expect(payloads[2]?.results_summary?.one_sample_d).toBeNull();
  });
});
