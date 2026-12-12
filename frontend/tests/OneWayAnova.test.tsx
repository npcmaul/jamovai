import { fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { App } from "../src/App";
import type { ExplainTransport } from "../src/api/explainSocket";
import { setExplainTransportForTests, useExplainStore } from "../src/store/explainStore";
import { DEFAULT_ANOVA_OPTIONS, useWorkspaceStore } from "../src/store/workspaceStore";
import type { ColumnInfo, OneWayAnovaResponse } from "../src/types/api";
import type { ExplainContextPayload } from "../src/types/explain";

const COLUMNS: ColumnInfo[] = [
  { name: "study_method", kind: "categorical", unique_count: 3, missing_count: 0 },
  { name: "exam_score", kind: "numeric", unique_count: 46, missing_count: 0 },
  { name: "hours", kind: "numeric", unique_count: 12, missing_count: 0 },
];

const RESULT: OneWayAnovaResponse = {
  analysis: {
    test_id: "one_way_anova",
    dataset_id: "study_scores",
    dataset_name: "study_scores.csv",
    dependent_var: "exam_score",
    grouping_var: "study_method",
    group_order: ["Crammed", "Solo", "Spaced"],
    n_total: 49,
    n_used: 48,
    n_missing: 1,
    options: {
      ...DEFAULT_ANOVA_OPTIONS,
      tukey: true,
      games_howell: true,
      boxplot: true,
    },
  },
  anova_rows: [
    {
      test_key: "fisher",
      test_name: "Fisher's",
      f: 28.9663,
      df1: 2,
      df2: 45,
      p_value: 0.0004,
      eta_sq: 0.5628,
      omega_sq: 0.5411,
    },
    {
      test_key: "welch",
      test_name: "Welch's",
      f: 21.4321,
      df1: 2,
      df2: 27.5,
      p_value: 0.0021,
      eta_sq: null,
      omega_sq: null,
    },
  ],
  assumptions: {
    levene: {
      statistic: 6.421,
      df1: 2,
      df2: 45,
      p_value: 0.0034,
      center: "mean",
      violated: true,
    },
    shapiro_wilk: {
      residuals_statistic: 0.9812,
      residuals_p_value: 0.4567,
      residuals_violated: false,
      groups: [
        { group: "Crammed", n: 24, statistic: 0.9562, p_value: 0.3672, violated: false },
        { group: "Spaced", n: 23, statistic: 0.9661, p_value: 0.5639, violated: false },
      ],
      p_min: 0.3672,
      violated: false,
    },
  },
  descriptives: [
    {
      name: "Crammed",
      n: 24,
      mean: 75.79583,
      sd: 14.00408,
      se: 2.85857,
      median: 76,
      q1: 68.35,
      q3: 87.475,
      min: 50.2,
      max: 98.3,
      iqr: 19.125,
      whisker_low: 50.2,
      whisker_high: 98.3,
      outlier_count: 0,
    },
    {
      name: "Solo",
      n: 2,
      mean: 64.5,
      sd: 9.19239,
      se: 6.5,
      median: 64.5,
      q1: 57.5,
      q3: 71.5,
      min: 58,
      max: 71,
      iqr: 14,
      whisker_low: 58,
      whisker_high: 71,
      outlier_count: 0,
    },
    {
      name: "Spaced",
      n: 22,
      mean: 83.00833,
      sd: 7.00533,
      se: 1.49342,
      median: 81.7,
      q1: 78.25,
      q3: 86.85,
      min: 68.9,
      max: 96.4,
      iqr: 8.6,
      whisker_low: 68.9,
      whisker_high: 96.4,
      outlier_count: 0,
    },
  ],
  diagnostics: {
    levene_p: 0.0034,
    equal_variance_violated: true,
    shapiro_p_min: 0.3672,
    normality_violated: false,
    recommended_test: "welch",
  },
  post_hoc: [
    {
      method: "tukey",
      group_a: "Crammed",
      group_b: "Solo",
      mean_diff: 11.29583,
      se: 6.3621,
      df: 45,
      t: 1.7755,
      p_value: 0.1934,
    },
    {
      method: "games_howell",
      group_a: "Spaced",
      group_b: "Solo",
      mean_diff: 18.50833,
      se: 8.2411,
      df: 2.43,
      t: 2.2458,
      p_value: 0.1742,
    },
  ],
  boxplot_groups: [
    {
      name: "Crammed",
      n: 24,
      q1: 68.35,
      median: 76,
      q3: 87.475,
      mean: 75.79583,
      whisker_low: 50.2,
      whisker_high: 98.3,
      outliers: [99.9137],
    },
    {
      name: "Solo",
      n: 2,
      q1: 57.5,
      median: 64.5,
      q3: 71.5,
      mean: 64.5,
      whisker_low: 58,
      whisker_high: 71,
      outliers: [],
    },
    {
      name: "Spaced",
      n: 22,
      q1: 78.25,
      median: 81.7,
      q3: 86.85,
      mean: 83.00833,
      whisker_low: 68.9,
      whisker_high: 96.4,
      outliers: [],
    },
  ],
  notes: [],
  python_syntax: "from scipy import stats\n# SECRET_ANOVA_SYNTAX\n",
  compute_ms: 3.4,
};

function seedAnovaWorkspace(): void {
  useWorkspaceStore.setState({
    datasets: [{ id: "study_scores", name: "study_scores.csv", row_count: 49, columns: COLUMNS }],
    activeDatasetId: "study_scores",
    columns: COLUMNS,
    dependentVar: "exam_score",
    groupingVar: "study_method",
    activeAnalysis: "one_way_anova",
    anovaOptions: { ...DEFAULT_ANOVA_OPTIONS, tukey: true, games_howell: true, boxplot: true },
    anovaResult: RESULT,
  });
}

describe("One-Way ANOVA workspace slice", () => {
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
    seedAnovaWorkspace();
  });

  afterEach(() => {
    setExplainTransportForTests(null);
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it("renders the ANOVA table, descriptives, assumptions, post-hoc tables, and boxplot", () => {
    render(<App initialEntered />);

    expect(screen.getByTestId("analysis-ribbon")).toBeInTheDocument();
    expect(screen.getByTestId("anova-options")).toBeInTheDocument();
    expect(screen.getByTestId("anova-results")).toBeInTheDocument();

    const table = screen.getByTestId("anova-table");
    const headers = within(table)
      .getAllByRole("columnheader")
      .map((th) => th.textContent);
    expect(headers).toEqual(["Test", "F", "df1", "df2", "p", "η²", "ω²"]);
    expect(within(table).getAllByRole("row")).toHaveLength(3);
    expect(within(table).getByText("28.966")).toBeInTheDocument();
    expect(within(table).getByText("21.432")).toBeInTheDocument();

    const descriptives = screen.getByTestId("anova-descriptives-table");
    expect(within(descriptives).getByText("75.80")).toBeInTheDocument();
    expect(within(descriptives).getByText("83.01")).toBeInTheDocument();

    expect(screen.getByTestId("anova-levene-table")).toBeInTheDocument();
    expect(screen.getByTestId("anova-shapiro-table")).toBeInTheDocument();
    expect(screen.getByText("Unequal spreads detected")).toBeInTheDocument();
    expect(screen.getByText(/Welch's F is the safer overall test/)).toBeInTheDocument();

    const tukey = screen.getByTestId("anova-posthoc-tukey-table");
    expect(within(tukey).getByText("Crammed − Solo")).toBeInTheDocument();
    const gamesHowell = screen.getByTestId("anova-posthoc-games_howell-table");
    expect(within(gamesHowell).getByText("Spaced − Solo")).toBeInTheDocument();

    expect(
      screen.getByRole("img", { name: "Group boxplot of exam_score by study_method" }),
    ).toBeInTheDocument();
  });

  it("hides optional outputs when their toggles are off", () => {
    useWorkspaceStore.setState({
      anovaResult: {
        ...RESULT,
        anova_rows: RESULT.anova_rows.map((row) => ({
          ...row,
          eta_sq: null,
          omega_sq: null,
        })),
        assumptions: { levene: null, shapiro_wilk: null },
        post_hoc: [],
        boxplot_groups: null,
        diagnostics: {
          ...RESULT.diagnostics,
          levene_p: null,
          equal_variance_violated: null,
          shapiro_p_min: null,
          normality_violated: null,
          recommended_test: null,
        },
      },
    });
    render(<App initialEntered />);

    const headers = within(screen.getByTestId("anova-table"))
      .getAllByRole("columnheader")
      .map((th) => th.textContent);
    expect(headers).toEqual(["Test", "F", "df1", "df2", "p"]);
    expect(screen.queryByTestId("anova-levene-table")).toBeNull();
    expect(screen.queryByTestId("anova-shapiro-table")).toBeNull();
    expect(screen.queryByTestId("anova-posthoc-tukey-table")).toBeNull();
    expect(screen.queryByTestId("anova-posthoc-games_howell-table")).toBeNull();
    expect(screen.queryByRole("img")).toBeNull();
  });

  it("dispatches aggregate-only Ctrl/Cmd+Click explain payloads for ANOVA targets", () => {
    render(<App initialEntered />);

    const fCell = within(screen.getByTestId("anova-table")).getByText("28.966");
    fireEvent.click(fCell, { ctrlKey: true });
    expect(sentPayloads).toHaveLength(1);
    const payload = sentPayloads[0]!;
    expect(payload.target.id).toBe("anova.results.fisher.f");
    expect(payload.target.label).toBe("Fisher's F statistic");
    expect(payload.analysis?.test_id).toBe("one_way_anova");
    expect(payload.analysis?.dependent_var).toBe("exam_score");
    expect(payload.analysis?.grouping_var).toBe("study_method");
    expect(payload.analysis?.groups.map((group) => group.name)).toEqual([
      "Crammed",
      "Solo",
      "Spaced",
    ]);
    expect(payload.diagnostics?.equal_variance_violated).toBe(true);
    expect(payload.diagnostics?.recommended_test).toBe("welch");
    expect(payload.results_summary?.anova_f).toBeCloseTo(28.9663);
    expect(payload.results_summary?.anova_p).toBeCloseTo(0.0004);
    expect(payload.results_summary?.eta_sq).toBeCloseTo(0.5628);
    expect(payload.results_summary?.welch_anova_f).toBeCloseTo(21.4321);

    const serialized = JSON.stringify(payload);
    expect(serialized).not.toContain("99.9137");
    expect(serialized).not.toContain("outliers");
    expect(serialized).not.toContain("SECRET_ANOVA_SYNTAX");
    expect(serialized).not.toContain("previewRows");

    const welchBox = screen.getByRole("checkbox", { name: /Welch's F/ });
    fireEvent.click(welchBox, { ctrlKey: true });
    expect(sentPayloads[1]?.target.id).toBe("anova.option.welch");
    expect(useWorkspaceStore.getState().anovaOptions.welch).toBe(true);

    const spread = document.querySelector('[data-explain-id="anova.plot.boxplot"]') as Element;
    fireEvent.click(spread, { metaKey: true });
    expect(sentPayloads[2]?.target.id).toBe("anova.plot.boxplot");
    expect(sentPayloads[2]?.target.label).toContain("Boxplot Spread");
  });

  it("switches between analyses from the ribbon and opens the runnable syntax drawer", async () => {
    const user = userEvent.setup();
    render(<App initialEntered />);

    const anovaButton = screen.getByTestId("analysis-one_way_anova");
    expect(anovaButton).toHaveAttribute("aria-pressed", "true");

    await user.click(screen.getByRole("button", { name: /Syntax Preview/i }));
    expect(screen.getByText(/SECRET_ANOVA_SYNTAX/)).toBeInTheDocument();

    await user.click(screen.getByTestId("analysis-descriptives"));
    expect(screen.getByTestId("descriptives-options")).toBeInTheDocument();
    expect(screen.queryByTestId("anova-results")).toBeNull();

    await user.click(screen.getByTestId("analysis-one_way_anova"));
    expect(screen.getByTestId("anova-results")).toBeInTheDocument();
    expect(screen.getByTestId("anova-options")).toBeInTheDocument();
  });
});
