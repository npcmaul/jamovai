import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { App } from "../src/App";
import type { ExplainTransport } from "../src/api/explainSocket";
import { DICT } from "../src/i18n";
import { setExplainTransportForTests, useExplainStore } from "../src/store/explainStore";
import { useUiPrefsStore } from "../src/store/uiPrefsStore";
import { useWorkspaceStore } from "../src/store/workspaceStore";
import type {
  ChiSquareResponse,
  ColumnInfo,
  CorrelationMatrixResponse,
  DescriptivesResponse,
  IndependentTTestResponse,
  OneSampleTTestResponse,
  OneWayAnovaResponse,
  PairedTTestResponse,
} from "../src/types/api";
import type { ExplainContextPayload } from "../src/types/explain";

const COLUMNS: ColumnInfo[] = [
  { name: "exam_score", kind: "numeric", measure_type: "continuous", unique_count: 30, missing_count: 0 },
  { name: "pre_score", kind: "numeric", measure_type: "continuous", unique_count: 25, missing_count: 0 },
  { name: "study_method", kind: "categorical", measure_type: "nominal", unique_count: 2, missing_count: 0 },
  { name: "cohort", kind: "categorical", measure_type: "nominal", unique_count: 3, missing_count: 0 },
];

const IND_RESULT: IndependentTTestResponse = {
  analysis: {
    test_id: "independent_ttest",
    dataset_id: "study_scores",
    dataset_name: "study_scores.csv",
    dependent_var: "exam_score",
    grouping_var: "study_method",
    group_order: ["Crammed", "Spaced"],
    n_total: 48,
    n_used: 48,
    n_missing: 0,
    options: {
      student_t: true,
      welch_t: true,
      levene: true,
      shapiro_wilk: true,
      cohens_d: true,
      boxplot: false,
      mann_whitney: true,
    },
  },
  ttest_rows: [
    {
      test_key: "welch",
      test_name: "Welch's t",
      statistic: -2.256,
      df: 33.83,
      p_value: 0.031,
      mean_diff: -7.212,
      se_diff: 3.196,
      ci_low: null,
      ci_high: null,
      cohens_d: -0.651,
    },
    {
      test_key: "mann_whitney",
      test_name: "Mann-Whitney U",
      statistic: 195.5,
      df: null,
      p_value: 0.042,
      mean_diff: -6.1,
      se_diff: null,
      ci_low: -12.6,
      ci_high: 0.2,
      cohens_d: null,
      rank_biserial_r: -0.321,
    },
  ],
  assumptions: {
    levene: { statistic: 7.64, df1: 1, df2: 46, p_value: 0.008, center: "mean", violated: true },
    shapiro_wilk: {
      residuals_statistic: 0.94,
      residuals_p_value: 0.02,
      residuals_violated: true,
      groups: [{ group: "Crammed", n: 24, statistic: 0.93, p_value: 0.04, violated: true }],
      p_min: 0.02,
      violated: true,
    },
  },
  descriptives: [
    {
      name: "Crammed",
      n: 24,
      mean: 75.8,
      sd: 14.0,
      se: 2.86,
      median: 76.0,
      q1: 66.0,
      q3: 85.0,
      min: 48.0,
      max: 98.0,
      iqr: 19.0,
      whisker_low: 48.0,
      whisker_high: 98.0,
      outlier_count: 0,
    },
  ],
  diagnostics: {
    levene_p: 0.008,
    equal_variance_violated: true,
    shapiro_p_min: 0.02,
    normality_violated: true,
    recommended_test: "mann_whitney",
  },
  boxplot_groups: null,
  python_syntax: "import scipy.stats as stats\nprint('ok')",
  compute_ms: 2.1,
};

const DESC_RESULT: DescriptivesResponse = {
  analysis: {
    dataset_id: "study_scores",
    dataset_name: "study_scores.csv",
    variables: ["exam_score"],
    split_by: "study_method",
    group_order: ["Crammed"],
    n_total: 48,
    n_ungrouped: 0,
    options: {
      mean: true,
      median: true,
      sd: true,
      se: true,
      minimum: false,
      maximum: false,
      quartiles: false,
      iqr: true,
      shapiro_wilk: true,
      boxplot: false,
    },
  },
  rows: [
    {
      variable: "exam_score",
      group: "Crammed",
      n: 24,
      missing: 0,
      mean: 75.8,
      median: 76.0,
      sd: 14.0,
      se: 2.86,
      minimum: null,
      maximum: null,
      q1: null,
      q3: null,
      iqr: 19.0,
      shapiro_w: 0.93,
      shapiro_p: 0.04,
      shapiro_violated: true,
    },
  ],
  boxplots: null,
  python_syntax: "",
  compute_ms: 1.0,
};

const ANOVA_RESULT: OneWayAnovaResponse = {
  analysis: {
    test_id: "one_way_anova",
    dataset_id: "study_scores",
    dataset_name: "study_scores.csv",
    dependent_var: "exam_score",
    grouping_var: "cohort",
    group_order: ["A", "B", "C"],
    n_total: 48,
    n_used: 48,
    n_missing: 0,
    options: {
      fisher: true,
      welch: true,
      kruskal: false,
      effect_size: true,
      levene: true,
      shapiro_wilk: true,
      tukey: true,
      games_howell: false,
      dscf: false,
      boxplot: false,
    },
  },
  anova_rows: [
    { test_key: "welch", test_name: "Welch's F", f: 12.4, df1: 2, df2: 28.5, p_value: 0.001, eta_sq: 0.34, omega_sq: 0.31 },
  ],
  assumptions: {
    levene: { statistic: 5.2, df1: 2, df2: 45, p_value: 0.009, center: "mean", violated: true },
    shapiro_wilk: {
      residuals_statistic: 0.97,
      residuals_p_value: 0.3,
      residuals_violated: false,
      groups: [],
      p_min: 0.3,
      violated: false,
    },
  },
  descriptives: [
    { name: "A", n: 16, mean: 72.0, sd: 8.0, se: 2.0, median: 71.0, q1: 66, q3: 77, min: 60, max: 85, iqr: 11, whisker_low: 60, whisker_high: 85, outlier_count: 0 },
  ],
  diagnostics: {
    levene_p: 0.009,
    equal_variance_violated: true,
    shapiro_p_min: 0.3,
    normality_violated: false,
    recommended_test: "welch",
  },
  post_hoc: [{ method: "tukey", group_a: "A", group_b: "B", mean_diff: -8.5, se: 2.1, df: 45, t: -4.05, p_value: 0.001 }],
  boxplot_groups: null,
  notes: [],
  python_syntax: "",
  compute_ms: 1.5,
};

const PAIRED_RESULT: PairedTTestResponse = {
  analysis: {
    test_id: "paired_ttest",
    dataset_id: "study_scores",
    dataset_name: "study_scores.csv",
    variable_1: "exam_score",
    variable_2: "pre_score",
    n_total: 48,
    n_used: 48,
    n_missing: 0,
    options: { student_t: true, wilcoxon: false, cohens_d: true, shapiro_wilk: true, descriptives: true, boxplot: false },
  },
  ttest_rows: [
    { test_key: "student", test_name: "Student's t", statistic: 2.42, df: 47, p_value: 0.019, mean_diff: 4.5, sd_diff: 12.8, se_diff: 1.85, ci_low: 0.77, ci_high: 8.23, cohens_d: 0.35 },
  ],
  assumptions: {
    levene: null,
    shapiro_wilk: { residuals_statistic: 0.94, residuals_p_value: 0.04, residuals_violated: true, groups: [], p_min: 0.04, violated: true },
  },
  descriptives: [
    { name: "Difference", n: 48, mean: 4.5, sd: 12.8, se: 1.85, median: 4.0, q1: -2, q3: 11, min: -10, max: 25, iqr: 13, whisker_low: -10, whisker_high: 25, outlier_count: 0 },
  ],
  difference_sd: 12.8,
  diagnostics: { shapiro_p: 0.04, normality_violated: true },
  boxplot_groups: null,
  notes: [],
  python_syntax: "",
  compute_ms: 1.1,
};

const ONE_SAMPLE_RESULT: OneSampleTTestResponse = {
  analysis: {
    test_id: "one_sample_ttest",
    dataset_id: "study_scores",
    dataset_name: "study_scores.csv",
    variable: "exam_score",
    test_value: 75,
    n_total: 48,
    n_used: 48,
    n_missing: 0,
    options: { student_t: true, wilcoxon: false, cohens_d: true, shapiro_wilk: true, descriptives: true, boxplot: false },
  },
  ttest_rows: [
    { test_key: "student", test_name: "Student's t", statistic: 2.1, df: 47, p_value: 0.041, mean: 79.4, sd: 14.5, se: 2.09, ci_low: 75.18, ci_high: 83.62, cohens_d: 0.303, hl_diff: null, rank_biserial_r: null },
  ],
  cohens_d: 0.303,
  assumptions: {
    levene: null,
    shapiro_wilk: { residuals_statistic: 0.98, residuals_p_value: 0.42, residuals_violated: false, groups: [], p_min: 0.42, violated: false },
  },
  descriptives: [
    { name: "exam_score", n: 48, mean: 79.4, sd: 14.5, se: 2.09, median: 79.0, q1: 70, q3: 88, min: 50, max: 99, iqr: 18, whisker_low: 50, whisker_high: 99, outlier_count: 0 },
  ],
  variable_sd: 14.5,
  diagnostics: { shapiro_p: 0.42, normality_violated: false },
  boxplot_groups: null,
  notes: [],
  python_syntax: "",
  compute_ms: 1.0,
};

const CORR_RESULT: CorrelationMatrixResponse = {
  analysis: {
    test_id: "correlation_matrix",
    dataset_id: "study_habits",
    dataset_name: "study_habits.csv",
    variables: ["exam_score", "pre_score"],
    n_total: 30,
    options: {
      pearson: true,
      spearman: false,
      kendall: false,
      report_significance: true,
      flag_significant: true,
      report_n: true,
      ci: true,
      heatmap: false,
    },
  },
  pairs: [
    {
      var_x: "pre_score",
      var_y: "exam_score",
      n: 30,
      pearson: { estimate: 0.65, p_value: 0.0001, stars: "***", ci_low: 0.38, ci_high: 0.82 },
      spearman: null,
      kendall: null,
    },
  ],
  heatmap_metric: null,
  diagnostics: {
    pair_count: 1,
    significant_pair_count: 1,
    min_pair_n: 30,
    max_pair_n: 30,
    strongest_pair: "exam_score & pre_score",
    strongest_r: 0.65,
  },
  notes: [],
  python_syntax: "",
  compute_ms: 1.0,
};

const CHI_RESULT: ChiSquareResponse = {
  analysis: {
    test_id: "chi_square",
    dataset_id: "course_outcomes",
    dataset_name: "course_outcomes.csv",
    row_var: "study_method",
    col_var: "cohort",
    n_total: 60,
    n_used: 60,
    n_missing: 0,
    options: {
      chi_squared: true,
      continuity_correction: false,
      likelihood_ratio: false,
      fisher_exact: false,
      phi_cramers_v: true,
      contingency_coefficient: true,
      expected_counts: true,
      row_percentages: true,
      col_percentages: false,
      total_percentages: false,
      bar_plot: true,
      bar_plot_mode: "counts",
      bar_plot_layout: "grouped",
    },
  },
  contingency_table: {
    row_levels: ["Crammed", "Spaced"],
    col_levels: ["A", "B"],
    rows: [
      {
        row_level: "Crammed",
        cells: [
          { col_level: "A", observed: 10, expected: 15.0, row_percent: 33.3, col_percent: null, total_percent: null },
          { col_level: "B", observed: 20, expected: 15.0, row_percent: 66.7, col_percent: null, total_percent: null },
        ],
        total: 30,
        total_percent: 50.0,
      },
      {
        row_level: "Spaced",
        cells: [
          { col_level: "A", observed: 20, expected: 15.0, row_percent: 66.7, col_percent: null, total_percent: null },
          { col_level: "B", observed: 10, expected: 15.0, row_percent: 33.3, col_percent: null, total_percent: null },
        ],
        total: 30,
        total_percent: 50.0,
      },
    ],
    col_totals: [30, 30],
    col_total_percents: [50.0, 50.0],
    grand_total: 60,
  },
  tests: [{ test_key: "pearson", test_name: "Pearson chi-square", statistic: 6.667, df: 1, p_value: 0.01, note: null }],
  nominal: { phi: 0.333, cramers_v: 0.333, contingency_coefficient: 0.316 },
  diagnostics: {
    n_rows: 2,
    n_cols: 2,
    is_2x2: true,
    total_cells: 4,
    min_expected: 15.0,
    cells_below_5: 0,
    cells_below_5_pct: 0,
    cochran_violated: false,
    significant: true,
  },
  notes: [],
  python_syntax: "",
  compute_ms: 1.0,
};

describe("S4.2.b Bilingual Workspace Dictionary", () => {
  let sentExplains: ExplainContextPayload[];

  beforeEach(() => {
    useWorkspaceStore.getState().resetForTests();
    useExplainStore.getState().resetForTests();
    useUiPrefsStore.getState().resetForTests();
    useUiPrefsStore.getState().setLanguage("id");

    sentExplains = [];
    const transport: ExplainTransport = {
      sendExplain: (payload) => sentExplains.push(payload),
      sendSpeakText: vi.fn(),
      sendCancel: vi.fn(),
      disconnect: vi.fn(),
    };
    setExplainTransportForTests(transport);
    vi.spyOn(useWorkspaceStore.getState(), "initialize").mockResolvedValue();
    vi.spyOn(useWorkspaceStore.getState(), "runAnalysis").mockResolvedValue();
    vi.spyOn(useWorkspaceStore.getState(), "runDescriptivesAnalysis").mockResolvedValue();
    vi.spyOn(useWorkspaceStore.getState(), "runAnovaAnalysis").mockResolvedValue();
    vi.spyOn(useWorkspaceStore.getState(), "runPairedAnalysis").mockResolvedValue();
    vi.spyOn(useWorkspaceStore.getState(), "runOneSampleAnalysis").mockResolvedValue();
    vi.spyOn(useWorkspaceStore.getState(), "runCorrelationAnalysis").mockResolvedValue();
    vi.spyOn(useWorkspaceStore.getState(), "runChiSquareAnalysis").mockResolvedValue();
  });

  afterEach(() => {
    setExplainTransportForTests(null);
    vi.restoreAllMocks();
  });

  it("enforces non-empty EN/ID entries, matching placeholders, and safe key prefixes", () => {
    const forbiddenPrefixes = [
      "ttest.",
      "descriptives.",
      "anova.",
      "paired.",
      "one_sample.",
      "correlation.",
      "chi_square.",
      "syntax.",
      "workspace.",
    ];
    const placeholders = (text: string) =>
      Array.from(text.matchAll(/\{(\w+)\}/g), (m) => m[1]).sort();

    for (const [key, [en, id]] of Object.entries(DICT)) {
      expect(en.trim().length, `${key} EN empty`).toBeGreaterThan(0);
      expect(id.trim().length, `${key} ID empty`).toBeGreaterThan(0);
      expect(
        placeholders(id),
        `${key} placeholder mismatch`,
      ).toEqual(placeholders(en));
      expect(
        forbiddenPrefixes.some((prefix) => key.startsWith(prefix)),
        `${key} uses forbidden S4.0 explain prefix`,
      ).toBe(false);
    }
  });

  it("translates App, DatasetPanel, Independent t-Test, SyntaxDrawer, and localized Ctrl+Click headers in ID mode", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", {
      value: { writeText },
      configurable: true,
    });

    useWorkspaceStore.setState({
      datasets: [
        { id: "study_scores", name: "study_scores.csv", row_count: 48, columns: COLUMNS },
        { id: "study_habits", name: "study_habits.csv", row_count: 30, columns: COLUMNS },
        { id: "course_outcomes", name: "course_outcomes.csv", row_count: 60, columns: COLUMNS },
      ],
      activeDatasetId: "study_scores",
      columns: COLUMNS,
      dependentVar: "exam_score",
      groupingVar: "study_method",
      options: { ...IND_RESULT.analysis.options, mann_whitney: false },
      result: IND_RESULT,
    });

    render(<App initialEntered />);

    expect(screen.getByText("Kontrol Data & Analisis")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Unggah CSV" })).toBeInTheDocument();
    expect(screen.getByLabelText("Dataset Aktif")).toBeInTheDocument();
    expect(screen.getByLabelText("Variabel Dependen")).toBeInTheDocument();
    expect(screen.getByText("Direkomendasikan")).toBeInTheDocument();
    expect(screen.getByTestId("enable-mann-whitney-button")).toHaveTextContent(
      "Aktifkan Mann-Whitney U",
    );

    // Universal APA symbols & proper test names remain intact in ID mode
    expect(screen.getByRole("columnheader", { name: "df" })).toBeInTheDocument();
    expect(screen.getByRole("columnheader", { name: "95% CI" })).toBeInTheDocument();
    expect(screen.getByRole("columnheader", { name: "Mean" })).toBeInTheDocument();
    expect(screen.getByRole("columnheader", { name: "SD" })).toBeInTheDocument();
    expect(screen.getByRole("columnheader", { name: "SE" })).toBeInTheDocument();
    const resultsDoc = screen.getByTestId("results-document");
    expect(within(resultsDoc).getByText("Welch's t")).toBeInTheDocument();
    expect(within(resultsDoc).getByText("Mann-Whitney U")).toBeInTheDocument();

    // SyntaxDrawer toggle & copy in ID mode
    fireEvent.click(screen.getByRole("button", { name: "Pratinjau Sintaks" }));
    expect(screen.getByLabelText("Pratinjau Sintaks Python")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Salin Python" }));
    expect(await screen.findByText("Tersalin")).toBeInTheDocument();

    // Ctrl+Click preserves immutable data-explain-id while sending Indonesian label/parent
    fireEvent.click(screen.getByText("195.5"), { ctrlKey: true });
    expect(sentExplains).toHaveLength(1);
    expect(sentExplains[0]?.language).toBe("id");
    expect(sentExplains[0]?.target.id).toBe("ttest.results.mann_whitney.u");
    expect(sentExplains[0]?.target.label).toBe("Statistik Mann-Whitney U");
    expect(sentExplains[0]?.target.parent_component).toBe("Tabel Hasil Uji-t Sampel Independen");
  });

  it("renders Indonesian copy across Descriptives, ANOVA, Paired, One-Sample, Correlation, and Chi-Square in ID mode", () => {
    useWorkspaceStore.setState({
      datasets: [
        { id: "study_scores", name: "study_scores.csv", row_count: 48, columns: COLUMNS },
        { id: "study_habits", name: "study_habits.csv", row_count: 30, columns: COLUMNS },
        { id: "course_outcomes", name: "course_outcomes.csv", row_count: 60, columns: COLUMNS },
      ],
      activeDatasetId: "study_scores",
      columns: COLUMNS,
      descriptivesVariables: ["exam_score"],
      descriptivesResult: DESC_RESULT,
      anovaResult: ANOVA_RESULT,
      pairedVariable1: "exam_score",
      pairedVariable2: "pre_score",
      pairedResult: PAIRED_RESULT,
      oneSampleVariable: "exam_score",
      oneSampleResult: ONE_SAMPLE_RESULT,
      correlationVariables: ["exam_score", "pre_score"],
      correlationResult: CORR_RESULT,
      chiSquareRowVar: "study_method",
      chiSquareColVar: "cohort",
      chiSquareResult: CHI_RESULT,
    });

    render(<App initialEntered />);

    // 1. Descriptives
    fireEvent.click(screen.getByTestId("analysis-descriptives"));
    expect(screen.getByText("Statistik Deskriptif")).toBeInTheDocument();
    expect(screen.getByLabelText("Pisahkan berdasarkan (opsional)")).toBeInTheDocument();
    expect(within(screen.getByTestId("descriptives-table")).getByRole("columnheader", { name: "IQR" })).toBeInTheDocument();

    // 2. One-Way ANOVA
    fireEvent.click(screen.getByTestId("analysis-one_way_anova"));
    expect(screen.getByText("Ringkasan ANOVA")).toBeInTheDocument();
    expect(screen.getByText("Perbandingan Post-Hoc")).toBeInTheDocument();
    expect(screen.getByText("Sebaran tidak sama terdeteksi")).toBeInTheDocument();

    // 3. Paired Samples
    fireEvent.click(screen.getByTestId("analysis-paired_ttest"));
    expect(screen.getByText("Variabel Berpasangan")).toBeInTheDocument();
    expect(within(screen.getByTestId("paired-descriptives-table")).getByRole("columnheader", { name: "Pengukuran" })).toBeInTheDocument();
    expect(within(screen.getByTestId("paired-descriptives-table")).getByText("Selisih")).toBeInTheDocument();

    // 4. One-Sample
    fireEvent.click(screen.getByTestId("analysis-one_sample_ttest"));
    expect(screen.getByText("Sampel dan pembanding")).toBeInTheDocument();
    expect(screen.getByLabelText("Nilai uji")).toBeInTheDocument();
    expect(screen.getByText(/terhadap 75\.000/)).toBeInTheDocument();

    // 5. Correlation Matrix (computed + insufficient-vars CTA)
    fireEvent.click(screen.getByTestId("analysis-correlation_matrix"));
    expect(screen.getByText("Koefisien Korelasi")).toBeInTheDocument();
    expect(within(screen.getByTestId("correlation-matrix-table")).getByRole("columnheader", { name: "Metrik" })).toBeInTheDocument();
    expect(within(screen.getByTestId("correlation-matrix-table")).getAllByText("Nilai-p")).toHaveLength(2);

    // 6. Contingency Tables (computed + segmented controls)
    fireEvent.click(screen.getByTestId("analysis-chi_square"));
    expect(screen.getByText("Nilai batang")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Berkelompok" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Bertumpuk" })).toBeInTheDocument();
    expect(screen.getByText("Uji χ²")).toBeInTheDocument();
    expect(within(screen.getByTestId("chi-square-results")).getByText("Asosiasi Nominal")).toBeInTheDocument();
    expect(within(screen.getByTestId("chi-square-nominal-table")).getByText("Koefisien kontingensi")).toBeInTheDocument();

    // Insufficient-variable CTAs in ID mode
    act(() => {
      useWorkspaceStore.setState({ columns: [COLUMNS[0]!, COLUMNS[2]!], correlationResult: null, chiSquareResult: null });
    });
    expect(screen.getByText("Diperlukan minimal 2 variabel kategorikal")).toBeInTheDocument();
    expect(screen.getByTestId("load-course-outcomes-button")).toHaveTextContent(
      "Muat Course Outcomes (3 variabel kategorikal)",
    );
    fireEvent.click(screen.getByTestId("analysis-correlation_matrix"));
    expect(screen.getByText("Diperlukan minimal 2 variabel numerik")).toBeInTheDocument();
    expect(screen.getByTestId("load-study-habits-button")).toHaveTextContent(
      "Muat Study Habits (4 variabel numerik)",
    );
  });
});
