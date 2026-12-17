import { act, fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { App } from "../src/App";
import type { ExplainTransport } from "../src/api/explainSocket";
import { setExplainTransportForTests, useExplainStore } from "../src/store/explainStore";
import { DEFAULT_PAIRED_OPTIONS, useWorkspaceStore } from "../src/store/workspaceStore";
import type { ColumnInfo, PairedTTestResponse } from "../src/types/api";
import type { ExplainContextPayload } from "../src/types/explain";

const COLUMNS: ColumnInfo[] = [
  { name: "before_score", kind: "numeric", unique_count: 8, missing_count: 0 },
  { name: "after_score", kind: "numeric", unique_count: 8, missing_count: 1 },
  { name: "age", kind: "numeric", unique_count: 6, missing_count: 0 },
];

const RESULT: PairedTTestResponse = {
  analysis: {
    test_id: "paired_ttest",
    dataset_id: "study_scores",
    dataset_name: "study_scores.csv",
    variable_1: "before_score",
    variable_2: "after_score",
    n_total: 8,
    n_used: 7,
    n_missing: 1,
    options: { ...DEFAULT_PAIRED_OPTIONS },
  },
  ttest_rows: [
    {
      test_key: "student",
      test_name: "Student's",
      statistic: 2.4213,
      df: 6,
      p_value: 0.0517,
      mean_diff: 4.2857,
      sd_diff: 4.6831,
      se_diff: 1.7701,
      ci_low: -0.0457,
      ci_high: 8.6171,
      cohens_d: 0.9152,
    },
  ],
  assumptions: {
    levene: null,
    shapiro_wilk: {
      residuals_statistic: 0.9421,
      residuals_p_value: 0.0461,
      residuals_violated: true,
      groups: [
        {
          group: "Difference",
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
      name: "before_score",
      n: 7,
      mean: 72.2857,
      sd: 11.4132,
      se: 4.3137,
      median: 71,
      q1: 65,
      q3: 80,
      min: 58,
      max: 90,
      iqr: 15,
      whisker_low: 58,
      whisker_high: 90,
      outlier_count: 0,
    },
    {
      name: "after_score",
      n: 7,
      mean: 68,
      sd: 10.5357,
      se: 3.9821,
      median: 67,
      q1: 62,
      q3: 75,
      min: 54,
      max: 85,
      iqr: 13,
      whisker_low: 54,
      whisker_high: 85,
      outlier_count: 0,
    },
    {
      name: "Difference",
      n: 7,
      mean: 4.2857,
      sd: 4.6831,
      se: 1.7701,
      median: 4,
      q1: 1,
      q3: 7,
      min: -1,
      max: 11,
      iqr: 6,
      whisker_low: -1,
      whisker_high: 11,
      outlier_count: 0,
    },
  ],
  diagnostics: {
    shapiro_p: 0.0461,
    normality_violated: true,
    recommended_test: "wilcoxon",
  },
  difference_sd: 4.6831,
  boxplot_groups: [
    {
      name: "Difference",
      n: 7,
      q1: 1,
      median: 4,
      q3: 7,
      mean: 4.2857,
      whisker_low: -1,
      whisker_high: 11,
      outliers: [],
    },
  ],
  notes: [],
  python_syntax: "from scipy import stats\n# SECRET_PAIRED_SYNTAX\n",
  compute_ms: 2.1,
};

function seedPairedWorkspace(): void {
  useWorkspaceStore.setState({
    datasets: [
      { id: "study_scores", name: "study_scores.csv", row_count: 8, columns: COLUMNS },
    ],
    activeDatasetId: "study_scores",
    columns: COLUMNS,
    pairedVariable1: "before_score",
    pairedVariable2: "after_score",
    activeAnalysis: "paired_ttest",
    pairedOptions: { ...DEFAULT_PAIRED_OPTIONS },
    pairedResult: RESULT,
  });
}

describe("Paired samples t-test workspace slice", () => {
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
    seedPairedWorkspace();
  });

  afterEach(() => {
    setExplainTransportForTests(null);
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it("renders the paired t table, descriptives, normality check, and difference boxplot", () => {
    render(<App initialEntered />);

    expect(screen.getByTestId("analysis-ribbon")).toBeInTheDocument();
    expect(screen.getByTestId("paired-options")).toBeInTheDocument();
    expect(screen.getByTestId("paired-results")).toBeInTheDocument();

    const table = screen.getByTestId("paired-table");
    const headers = within(table)
      .getAllByRole("columnheader")
      .map((th) => th.textContent);
    expect(headers).toEqual(["Test", "t", "df", "p", "Mean difference", "95% CI", "Cohen's d_z"]);
    expect(within(table).getByText("2.421")).toBeInTheDocument();
    expect(within(table).getByText("0.915")).toBeInTheDocument();
    expect(table.textContent).toContain("[-0.05, 8.62]");

    const descriptives = screen.getByTestId("paired-descriptives-table");
    expect(within(descriptives).getByText("before_score")).toBeInTheDocument();
    expect(within(descriptives).getByText("Difference")).toBeInTheDocument();

    expect(screen.getByTestId("paired-shapiro-table")).toBeInTheDocument();
    expect(screen.getByText("Differences not normal")).toBeInTheDocument();
    expect(screen.getByText(/depart from a bell shape/)).toBeInTheDocument();

    expect(
      screen.getByRole("img", { name: "Group boxplot of Difference" }),
    ).toBeInTheDocument();
    expect(screen.getByText("Difference Boxplot")).toBeInTheDocument();
  });

  it("renders the difference boxplot independently of descriptives", () => {
    useWorkspaceStore.setState({
      pairedResult: {
        ...RESULT,
        descriptives: [],
        analysis: {
          ...RESULT.analysis,
          options: {
            ...RESULT.analysis.options,
            descriptives: false,
            boxplot: true,
          },
        },
      },
    });
    render(<App initialEntered />);

    expect(screen.queryByTestId("paired-descriptives-table")).toBeNull();
    expect(
      screen.getByRole("img", { name: "Group boxplot of Difference" }),
    ).toBeInTheDocument();
    expect(screen.getByText("Difference Boxplot")).toBeInTheDocument();
  });

  it("hides optional outputs when their toggles are off", () => {
    useWorkspaceStore.setState({
      pairedResult: {
        ...RESULT,
        ttest_rows: RESULT.ttest_rows.map((row) => ({ ...row, cohens_d: null })),
        assumptions: { levene: null, shapiro_wilk: null },
        descriptives: [],
        boxplot_groups: null,
        diagnostics: { shapiro_p: null, normality_violated: null },
        analysis: {
          ...RESULT.analysis,
          options: {
            ...RESULT.analysis.options,
            descriptives: false,
            shapiro_wilk: false,
            boxplot: false,
            cohens_d: false,
          },
        },
      },
    });
    render(<App initialEntered />);

    const headers = within(screen.getByTestId("paired-table"))
      .getAllByRole("columnheader")
      .map((th) => th.textContent);
    expect(headers).toEqual(["Test", "t", "df", "p", "Mean difference", "95% CI"]);
    expect(screen.queryByTestId("paired-descriptives-table")).toBeNull();
    expect(screen.queryByTestId("paired-shapiro-table")).toBeNull();
    expect(screen.queryByRole("img")).toBeNull();
    expect(screen.queryByText("Differences not normal")).toBeNull();
  });

  it("dispatches aggregate-only Ctrl/Cmd+Click explain payloads for paired targets", () => {
    render(<App initialEntered />);

    const tCell = within(screen.getByTestId("paired-table")).getByText("2.421");
    fireEvent.click(tCell, { ctrlKey: true });
    expect(sentPayloads).toHaveLength(1);
    const payload = sentPayloads[0]!;
    expect(payload.target.id).toBe("paired.results.student.t");
    expect(payload.target.label).toBe("Student's paired t statistic");
    expect(payload.analysis?.test_id).toBe("paired_ttest");
    expect(payload.analysis?.dependent_var).toBe("before_score");
    expect(payload.analysis?.grouping_var).toBe("after_score");
    expect(payload.analysis?.n_used).toBe(7);
    expect(payload.diagnostics?.shapiro_p_min).toBeCloseTo(0.0461);
    expect(payload.diagnostics?.normality_violated).toBe(true);
    expect(payload.results_summary?.paired_t).toBeCloseTo(2.4213);
    expect(payload.results_summary?.paired_df).toBeCloseTo(6);
    expect(payload.results_summary?.paired_p).toBeCloseTo(0.0517);
    expect(payload.results_summary?.paired_mean_diff).toBeCloseTo(4.2857);
    expect(payload.results_summary?.paired_sd_diff).toBeCloseTo(4.6831);
    expect(payload.results_summary?.paired_ci_low).toBeCloseTo(-0.0457);
    expect(payload.results_summary?.paired_ci_high).toBeCloseTo(8.6171);
    expect(payload.results_summary?.cohens_d).toBeCloseTo(0.9152);
    expect(payload.analysis?.groups.map((group) => group.name)).toEqual([
      "before_score",
      "after_score",
      "Difference",
    ]);

    const serialized = JSON.stringify(payload);
    expect(serialized).not.toContain("SECRET_PAIRED_SYNTAX");
    expect(serialized).not.toContain("previewRows");
    expect(serialized).not.toContain("python_syntax");

    const shapiroCell = within(screen.getByTestId("paired-shapiro-table")).getByText("0.046");
    fireEvent.click(shapiroCell, { metaKey: true });
    expect(sentPayloads[1]?.target.id).toBe("paired.assumptions.shapiro");

    const box = document.querySelector('[data-explain-id="paired.plot.boxplot"]') as Element;
    fireEvent.click(box, { ctrlKey: true });
    expect(sentPayloads[2]?.target.id).toBe("paired.plot.boxplot");
    expect(sentPayloads[2]?.target.label).toContain("Boxplot Spread");
  });

  it("switches between analyses from the ribbon and opens the runnable syntax drawer", async () => {
    const user = userEvent.setup();
    render(<App initialEntered />);

    const pairedButton = screen.getByTestId("analysis-paired_ttest");
    expect(pairedButton).toHaveAttribute("aria-pressed", "true");

    await user.click(screen.getByRole("button", { name: /Syntax Preview/i }));
    expect(screen.getByText(/SECRET_PAIRED_SYNTAX/)).toBeInTheDocument();

    await user.click(screen.getByTestId("analysis-descriptives"));
    expect(screen.getByTestId("descriptives-options")).toBeInTheDocument();
    expect(screen.queryByTestId("paired-results")).toBeNull();

    await user.click(screen.getByTestId("analysis-paired_ttest"));
    expect(screen.getByTestId("paired-results")).toBeInTheDocument();
    expect(screen.getByTestId("paired-options")).toBeInTheDocument();
  });

  it("renders unified Student + Wilcoxon APA table, 1-click CTA, small-N CI, and standalone effect table", () => {
    const wxRow = {
      test_key: "wilcoxon" as const,
      test_name: "Wilcoxon W",
      statistic: 27.0,
      df: null,
      p_value: 0.031,
      mean_diff: 4.5,
      sd_diff: null,
      se_diff: null,
      ci_low: 0.5,
      ci_high: 8.5,
      cohens_d: null,
      rank_biserial_r: 0.929,
    };

    const { rerender } = render(<App initialEntered />);
    const enableBtn = screen.getByTestId("enable-paired-wilcoxon-button");
    fireEvent.click(enableBtn, { ctrlKey: true });
    expect(useWorkspaceStore.getState().pairedOptions.wilcoxon).toBe(false);
    fireEvent.click(enableBtn, { metaKey: true });
    expect(useWorkspaceStore.getState().pairedOptions.wilcoxon).toBe(false);
    expect(sentPayloads.map((p) => p.target.id)).toEqual(["paired.option.wilcoxon", "paired.option.wilcoxon"]);
    sentPayloads.length = 0;
    fireEvent.click(enableBtn);
    expect(useWorkspaceStore.getState().pairedOptions.wilcoxon).toBe(true);

    act(() => {
      useWorkspaceStore.setState({
        pairedOptions: { ...DEFAULT_PAIRED_OPTIONS, wilcoxon: true },
        pairedResult: {
          ...RESULT,
          analysis: { ...RESULT.analysis, options: { ...DEFAULT_PAIRED_OPTIONS, wilcoxon: true } },
          ttest_rows: [...RESULT.ttest_rows, wxRow],
        },
      });
    });
    rerender(<App initialEntered />);

    expect(screen.queryByTestId("enable-paired-wilcoxon-button")).toBeNull();
    const table = screen.getByTestId("paired-table");
    const headers = within(table).getAllByRole("columnheader").map((th) => th.textContent);
    expect(headers).toEqual(["Test", "Statistic (t / W)", "df", "p", "Difference", "95% CI", "Effect Size"]);
    expect(within(table).getByText("Wilcoxon W").closest("td")).toHaveTextContent("Recommended");
    expect(within(table).getByText("27.0")).toBeInTheDocument();
    expect(within(table).getByText("[0.50, 8.50]")).toBeInTheDocument();
    expect(table.querySelector('[data-explain-id="paired.results.wilcoxon.rank_biserial_r"]')).toHaveTextContent("rrb = 0.929");
    expect(screen.getByText(/reports positive rank sum W\+/i)).toBeInTheDocument();

    fireEvent.click(within(table).getByText("27.0"), { ctrlKey: true });
    fireEvent.click(screen.getByText(/depart from a bell shape/).closest("[data-explain-id]") as Element, { ctrlKey: true });
    expect(sentPayloads[0]?.target.id).toBe("paired.results.wilcoxon.w");
    expect(sentPayloads[0]?.results_summary?.wilcoxon_w).toBeCloseTo(27.0);
    expect(sentPayloads[0]?.results_summary?.wilcoxon_ci_low).toBeCloseTo(0.5);
    expect(sentPayloads[0]?.results_summary?.rank_biserial_r).toBeCloseTo(0.929);
    expect(sentPayloads[0]?.diagnostics?.recommended_test).toBe("wilcoxon");
    expect(sentPayloads[1]?.target.id).toBe("paired.assumptions.shapiro.badge");

    act(() => {
      useWorkspaceStore.setState({
        pairedResult: {
          ...RESULT,
          analysis: { ...RESULT.analysis, options: { ...DEFAULT_PAIRED_OPTIONS, student_t: false, wilcoxon: true } },
          ttest_rows: [{ ...wxRow, ci_low: null, ci_high: null }],
        },
      });
    });
    rerender(<App initialEntered />);
    expect(screen.getByText(/unavailable for very small groups/i)).toBeInTheDocument();

    act(() => {
      useWorkspaceStore.setState({
        pairedResult: {
          ...RESULT,
          analysis: { ...RESULT.analysis, options: { ...DEFAULT_PAIRED_OPTIONS, student_t: false, wilcoxon: false, cohens_d: true } },
          ttest_rows: [],
          cohens_d: 0.9152,
        },
      });
    });
    rerender(<App initialEntered />);
    expect(screen.queryByTestId("paired-table")).toBeNull();
    const effectCell = within(screen.getByTestId("paired-effect-table")).getByText("0.915");
    fireEvent.click(effectCell, { ctrlKey: true });
    expect(sentPayloads[2]?.target.id).toBe("paired.results.cohens_d");
    expect(sentPayloads[2]?.results_summary?.cohens_d).toBeCloseTo(0.9152);
  });
});
