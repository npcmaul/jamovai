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

const KRUSKAL_RESULT: OneWayAnovaResponse = {
  ...RESULT,
  analysis: {
    ...RESULT.analysis,
    options: {
      ...RESULT.analysis.options,
      kruskal: true,
      dscf: true,
      tukey: true,
      games_howell: true,
    },
  },
  anova_rows: [
    ...RESULT.anova_rows,
    {
      test_key: "kruskal",
      test_name: "Kruskal-Wallis",
      f: null,
      df1: null,
      df2: null,
      h: 7.0,
      df: 2,
      p_value: 0.0301973834,
      eta_sq: null,
      omega_sq: null,
      epsilon_sq: 0.8333333333,
    },
  ],
  diagnostics: {
    levene_p: 0.0157,
    equal_variance_violated: true,
    shapiro_p_min: 0.004,
    normality_violated: true,
    recommended_test: "kruskal",
  },
  post_hoc: [
    ...RESULT.post_hoc,
    {
      method: "dscf",
      group_a: "Crammed",
      group_b: "Solo",
      mean_diff: null,
      se: null,
      df: null,
      t: null,
      w: 6,
      p_value: 0.1932252442,
    },
    {
      method: "dscf",
      group_a: "Crammed",
      group_b: "Spaced",
      mean_diff: null,
      se: null,
      df: null,
      t: null,
      w: 6,
      p_value: 0.0855425717,
    },
  ],
};

const NORMALITY_RESULT: OneWayAnovaResponse = {
  ...RESULT,
  assumptions: {
    levene: {
      statistic: 1.2,
      df1: 2,
      df2: 45,
      p_value: 0.25,
      center: "mean",
      violated: false,
    },
    shapiro_wilk: RESULT.assumptions.shapiro_wilk,
  },
  diagnostics: {
    levene_p: 0.25,
    equal_variance_violated: false,
    shapiro_p_min: 0.004,
    normality_violated: true,
    recommended_test: "kruskal",
  },
};

function seedKruskalWorkspace(): void {
  seedAnovaWorkspace();
  useWorkspaceStore.setState({
    anovaOptions: {
      ...DEFAULT_ANOVA_OPTIONS,
      kruskal: true,
      dscf: true,
      tukey: true,
      games_howell: true,
      boxplot: true,
    },
    anovaResult: KRUSKAL_RESULT,
  });
}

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

  it("renders the Kruskal-Wallis row, epsilon squared, recommended badge, and DSCF table", () => {
    seedKruskalWorkspace();
    render(<App initialEntered />);

    const table = screen.getByTestId("anova-table");
    const headers = within(table)
      .getAllByRole("columnheader")
      .map((th) => th.textContent);
    expect(headers).toEqual(["Test", "F / H", "df1 / df", "df2", "p", "η²", "ω²", "ε²"]);

    const rows = within(table).getAllByRole("row");
    expect(rows).toHaveLength(4);
    const kruskalRow = rows[3]!;
    expect(within(kruskalRow).getByText("Kruskal-Wallis")).toBeInTheDocument();
    expect(within(kruskalRow).getByText("Recommended")).toBeInTheDocument();
    expect(kruskalRow).toHaveStyle({ backgroundColor: "var(--warn-bg)" });
    expect(within(kruskalRow).getByText("7.000")).toBeInTheDocument();
    expect(within(kruskalRow).getByText("0.030")).toBeInTheDocument();
    expect(within(kruskalRow).getByText("0.833")).toBeInTheDocument();
    expect(within(kruskalRow).getAllByText("—")).toHaveLength(3);
    expect(within(table).getAllByText("Recommended")).toHaveLength(1);
    expect(within(rows[1]!).getAllByText("—").length).toBeGreaterThanOrEqual(1);

    expect(
      screen.getByText("Normality looks violated, so Kruskal-Wallis H is the safer overall test."),
    ).toBeInTheDocument();
    expect(screen.queryByTestId("enable-kruskal-wallis-button")).toBeNull();

    const dscf = screen.getByTestId("anova-posthoc-dscf-table");
    expect(
      within(dscf)
        .getAllByRole("columnheader")
        .map((th) => th.textContent),
    ).toEqual(["Comparison", "W", "p"]);
    expect(within(dscf).getByText("Crammed − Solo")).toBeInTheDocument();
    expect(within(dscf).getAllByText("6.000")).toHaveLength(2);
    expect(within(dscf).getByText("0.193")).toBeInTheDocument();
    expect(within(dscf).getByText("Crammed − Spaced")).toBeInTheDocument();
    expect(screen.getByTestId("anova-posthoc-tukey-table")).toBeInTheDocument();
    expect(screen.getByTestId("anova-posthoc-games_howell-table")).toBeInTheDocument();
  });

  it("omits epsilon squared when Kruskal-Wallis has no effect size", () => {
    seedKruskalWorkspace();
    useWorkspaceStore.setState({
      anovaResult: {
        ...KRUSKAL_RESULT,
        analysis: {
          ...KRUSKAL_RESULT.analysis,
          options: { ...KRUSKAL_RESULT.analysis.options, effect_size: false },
        },
        anova_rows: KRUSKAL_RESULT.anova_rows.map((row) => ({
          ...row,
          eta_sq: null,
          omega_sq: null,
          epsilon_sq: row.test_key === "kruskal" ? null : undefined,
        })),
      },
    });
    render(<App initialEntered />);

    const table = screen.getByTestId("anova-table");
    expect(
      within(table)
        .getAllByRole("columnheader")
        .map((th) => th.textContent),
    ).toEqual(["Test", "F / H", "df1 / df", "df2", "p"]);
    const rows = within(table).getAllByRole("row");
    expect(rows).toHaveLength(4);
    expect(within(rows[3]!).getByText("7.000")).toBeInTheDocument();
    expect(within(rows[3]!).getByText("Recommended")).toBeInTheDocument();
    expect(within(rows[3]!).queryByText("0.833")).toBeNull();
    expect(screen.getByTestId("anova-posthoc-dscf-table")).toBeInTheDocument();
  });

  it("renders a DSCF table without a Kruskal-Wallis row", () => {
    seedAnovaWorkspace();
    useWorkspaceStore.setState({
      anovaOptions: {
        ...DEFAULT_ANOVA_OPTIONS,
        dscf: true,
        tukey: true,
        games_howell: true,
        boxplot: true,
      },
      anovaResult: {
        ...RESULT,
        analysis: {
          ...RESULT.analysis,
          options: {
            ...RESULT.analysis.options,
            kruskal: false,
            dscf: true,
            tukey: true,
            games_howell: true,
          },
        },
        post_hoc: [
          ...RESULT.post_hoc,
          {
            method: "dscf",
            group_a: "Crammed",
            group_b: "Solo",
            mean_diff: null,
            se: null,
            df: null,
            t: null,
            w: 6,
            p_value: 0.1932252442,
          },
        ],
      },
    });
    render(<App initialEntered />);

    const headers = within(screen.getByTestId("anova-table"))
      .getAllByRole("columnheader")
      .map((th) => th.textContent);
    expect(headers).toEqual(["Test", "F", "df1", "df2", "p", "η²", "ω²"]);
    expect(screen.queryByText("Kruskal-Wallis")).toBeNull();
    const dscf = screen.getByTestId("anova-posthoc-dscf-table");
    expect(within(dscf).getByText("6.000")).toBeInTheDocument();
  });

  it("dispatches aggregate-only explain payloads for Kruskal-Wallis, DSCF, and options", () => {
    seedKruskalWorkspace();
    render(<App initialEntered />);

    const table = screen.getByTestId("anova-table");
    fireEvent.click(within(table).getByText("7.000"), { ctrlKey: true });
    expect(sentPayloads).toHaveLength(1);
    const hPayload = sentPayloads[0]!;
    expect(hPayload.target.id).toBe("anova.results.kruskal.h");
    expect(hPayload.target.label).toBe("Kruskal-Wallis H statistic");
    expect(hPayload.results_summary?.kruskal_h).toBeCloseTo(7.0);
    expect(hPayload.results_summary?.kruskal_df).toBeCloseTo(2.0);
    expect(hPayload.results_summary?.kruskal_p).toBeCloseTo(0.0301973834);
    expect(hPayload.results_summary?.kruskal_epsilon_sq).toBeCloseTo(0.8333333333);
    expect(hPayload.diagnostics?.recommended_test).toBe("kruskal");
    expect(hPayload.diagnostics?.normality_violated).toBe(true);

    const dfCell = table.querySelector('[data-explain-id="anova.results.kruskal.df"]')!;
    fireEvent.click(dfCell, { ctrlKey: true });
    expect(sentPayloads[1]?.target.id).toBe("anova.results.kruskal.df");
    expect(sentPayloads[1]?.target.label).toBe("Kruskal-Wallis degrees of freedom");

    const pCell = table.querySelector('[data-explain-id="anova.results.kruskal.p"]')!;
    fireEvent.click(pCell, { ctrlKey: true });
    expect(sentPayloads[2]?.target.id).toBe("anova.results.kruskal.p");
    expect(sentPayloads[2]?.target.label).toBe("Kruskal-Wallis p");

    const epsCell = table.querySelector('[data-explain-id="anova.results.kruskal.epsilon_sq"]')!;
    fireEvent.click(epsCell, { ctrlKey: true });
    expect(sentPayloads[3]?.target.id).toBe("anova.results.kruskal.epsilon_sq");
    expect(sentPayloads[3]?.target.label).toBe("Epsilon squared effect size");
    expect(String(sentPayloads[3]?.target.value)).toContain("0.833");
    expect(String(sentPayloads[3]?.target.value)).not.toContain("NaN");

    const dscfP = screen
      .getByTestId("anova-posthoc-dscf-table")
      .querySelector('[data-explain-id="anova.posthoc.dscf.p"]')!;
    fireEvent.click(dscfP, { ctrlKey: true });
    expect(sentPayloads[4]?.target.id).toBe("anova.posthoc.dscf.p");
    expect(sentPayloads[4]?.target.label).toContain("DSCF");
    expect(sentPayloads[4]?.target.label).toContain("p");

    const kruskalBox = screen.getByRole("checkbox", { name: /Kruskal-Wallis H/ });
    expect(kruskalBox).toBeChecked();
    fireEvent.click(kruskalBox, { ctrlKey: true });
    expect(sentPayloads[5]?.target.id).toBe("anova.option.kruskal");
    expect(useWorkspaceStore.getState().anovaOptions.kruskal).toBe(true);

    const dscfBox = screen.getByRole("checkbox", { name: /DSCF pairwise/ });
    expect(dscfBox).toBeChecked();
    fireEvent.click(dscfBox, { ctrlKey: true });
    expect(sentPayloads[6]?.target.id).toBe("anova.option.dscf");
    expect(useWorkspaceStore.getState().anovaOptions.dscf).toBe(true);

    fireEvent.click(kruskalBox);
    expect(useWorkspaceStore.getState().anovaOptions.kruskal).toBe(false);
    fireEvent.click(kruskalBox);
    expect(useWorkspaceStore.getState().anovaOptions.kruskal).toBe(true);
    fireEvent.click(dscfBox);
    expect(useWorkspaceStore.getState().anovaOptions.dscf).toBe(false);
  });

  it("shows a one-click Enable Kruskal-Wallis CTA when normality is violated", () => {
    useWorkspaceStore.setState({
      anovaOptions: { ...DEFAULT_ANOVA_OPTIONS },
      anovaResult: NORMALITY_RESULT,
    });
    render(<App initialEntered />);

    const badge = document.querySelector('[data-explain-id="anova.assumptions.shapiro.badge"]');
    expect(badge).not.toBeNull();
    expect(badge).toHaveAttribute("data-explain-kind", "diagnostic_badge");
    expect(badge).toHaveAttribute("data-explain-label", "Normality Violation Badge (Shapiro-Wilk)");
    expect(badge).toHaveAttribute("data-explain-parent", "ANOVA Assumption Checks");
    expect(badge).toHaveAttribute("data-explain-value", "0.004");
    expect(
      within(badge as HTMLElement).getByText(
        "Normality looks violated, so Kruskal-Wallis H is the safer overall test.",
      ),
    ).toBeInTheDocument();

    const cta = screen.getByTestId("enable-kruskal-wallis-button");
    expect(cta).toHaveTextContent("Enable Kruskal-Wallis");
    expect(cta).toHaveAttribute("data-explain-id", "anova.option.kruskal");
    expect(cta).toHaveAttribute("data-explain-kind", "option_control");
    expect(cta).toHaveAttribute("data-explain-label", "Kruskal-Wallis option");
    expect(cta).toHaveAttribute("data-explain-parent", "ANOVA Assumption Checks");
    expect(cta).toHaveAttribute("data-explain-value", "false");
    expect(screen.getByRole("checkbox", { name: /Kruskal-Wallis H/ })).not.toBeChecked();

    fireEvent.click(cta, { ctrlKey: true });
    expect(sentPayloads).toHaveLength(1);
    expect(sentPayloads[0]?.target.id).toBe("anova.option.kruskal");
    expect(useWorkspaceStore.getState().anovaOptions.kruskal).toBe(false);
    expect(screen.getByTestId("enable-kruskal-wallis-button")).toBeInTheDocument();

    fireEvent.click(screen.getByTestId("enable-kruskal-wallis-button"));
    expect(useWorkspaceStore.getState().anovaOptions.kruskal).toBe(true);
    expect(screen.queryByTestId("enable-kruskal-wallis-button")).toBeNull();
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
