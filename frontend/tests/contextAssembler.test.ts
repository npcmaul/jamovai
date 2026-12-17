import { beforeEach, describe, expect, it } from "vitest";
import {
  assembleExplainPayload,
  resolveExplainTargetFromOrigin,
} from "../src/explain/contextAssembler";
import { useWorkspaceStore } from "../src/store/workspaceStore";
import type { IndependentTTestResponse } from "../src/types/api";

const MOCK_RESULT: IndependentTTestResponse = {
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
      mann_whitney: false,
    },
  },
  ttest_rows: [
    {
      test_key: "student",
      test_name: "Student's t",
      statistic: -2.2565,
      df: 46,
      p_value: 0.02883,
      mean_diff: -7.2125,
      se_diff: 3.1963,
      ci_low: -13.646,
      ci_high: -0.779,
      cohens_d: -0.6514,
    },
    {
      test_key: "welch",
      test_name: "Welch's t",
      statistic: -2.2565,
      df: 33.833,
      p_value: 0.03061,
      mean_diff: -7.2125,
      se_diff: 3.1963,
      ci_low: -13.709,
      ci_high: -0.716,
      cohens_d: -0.6514,
    },
  ],
  assumptions: {
    levene: {
      statistic: 7.6334,
      df1: 1,
      df2: 46,
      p_value: 0.00821,
      center: "mean",
      violated: true,
    },
    shapiro_wilk: {
      residuals_statistic: 0.975,
      residuals_p_value: 0.4057,
      residuals_violated: false,
      groups: [
        { group: "Crammed", n: 24, statistic: 0.956, p_value: 0.3672, violated: false },
        { group: "Spaced", n: 24, statistic: 0.966, p_value: 0.5639, violated: false },
      ],
      p_min: 0.3672,
      violated: false,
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
      q1: 68.35,
      q3: 87.48,
      min: 50.2,
      max: 98.3,
      iqr: 19.13,
      whisker_low: 50.2,
      whisker_high: 98.3,
      outlier_count: 0,
    },
    {
      name: "Spaced",
      n: 24,
      mean: 83.01,
      sd: 7.01,
      se: 1.43,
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
    levene_p: 0.00821,
    equal_variance_violated: true,
    shapiro_p_min: 0.3672,
    normality_violated: false,
    recommended_test: "welch",
  },
  boxplot_groups: [
    {
      name: "Crammed",
      n: 24,
      q1: 68.35,
      median: 76.0,
      q3: 87.48,
      mean: 75.8,
      whisker_low: 50.2,
      whisker_high: 98.3,
      outliers: [12.345],
    },
    {
      name: "Spaced",
      n: 24,
      q1: 78.25,
      median: 81.7,
      q3: 86.85,
      mean: 83.01,
      whisker_low: 68.9,
      whisker_high: 96.4,
      outliers: [],
    },
  ],
  python_syntax: "from scipy import stats\n# SECRET_SYNTAX_TOKEN\n",
  compute_ms: 2.1,
};

describe("contextAssembler privacy, universal targeting, and grounding", () => {
  beforeEach(() => {
    useWorkspaceStore.getState().resetForTests();
    useWorkspaceStore.setState({
      activeDatasetId: "study_scores",
      previewRows: [
        { student_id: "S01_SECRET_ROW", study_method: "Spaced", exam_score: 91.4 },
        { student_id: "S02_SECRET_ROW", study_method: "Crammed", exam_score: 54.2 },
      ],
      result: MOCK_RESULT,
    });
  });

  it("builds a grounded ExplainContextPayload with zero raw previewRows leaked", () => {
    const state = useWorkspaceStore.getState();
    const payload = assembleExplainPayload(
      {
        id: "ttest.results.student.p",
        kind: "table_cell",
        label: "Student's t p-value",
        value: 0.02883,
        parent_component: "Independent Samples T-Test Results Table",
      },
      state,
    );

    const serialized = JSON.stringify(payload);
    expect(serialized).not.toContain("S01_SECRET_ROW");
    expect(serialized).not.toContain("S02_SECRET_ROW");
    expect(serialized).not.toContain("previewRows");
    expect(serialized).not.toContain("preview_rows");
    expect(serialized).not.toContain("student_id");
    expect(serialized).not.toContain("12.345");
    expect(serialized).not.toContain("outliers");
    expect(serialized).not.toContain("SECRET_SYNTAX_TOKEN");

    expect(payload.dataset_loaded).toBe(true);
    expect(payload.audio_enabled).toBe(false);
    expect(payload.comprehension_tier).toBe("initial");
    expect(payload.target.id).toBe("ttest.results.student.p");
    expect(payload.analysis?.dependent_var).toBe("exam_score");
    expect(payload.analysis?.groups).toHaveLength(2);
    expect(payload.diagnostics?.equal_variance_violated).toBe(true);
    expect(payload.diagnostics?.levene_p).toBeCloseTo(0.00821);
    expect(payload.results_summary?.student_p).toBeCloseTo(0.02883);
    expect(payload.results_summary?.welch_p).toBeCloseTo(0.03061);
  });

  it("omits dataset analysis context when activeDatasetId is null", () => {
    const payload = assembleExplainPayload(
      {
        id: "ui.text.independent_samples_t_test",
        kind: "ui_text",
        label: "Independent Samples t-Test",
        parent_component: "Independent Samples t-Test Options",
      },
      {
        activeDatasetId: null,
        result: null,
        options: useWorkspaceStore.getState().options,
      },
    );

    expect(payload.dataset_loaded).toBe(false);
    expect(payload.analysis).toBeUndefined();
    expect(payload.diagnostics).toBeUndefined();
    expect(payload.results_summary).toBeUndefined();
  });

  it("masks raw data preview cells to column metadata and resolves arbitrary UI text safely", () => {
    const rawTd = document.createElement("td");
    rawTd.setAttribute("data-raw-data-cell", "true");
    rawTd.setAttribute("data-column-name", "exam_score");
    rawTd.setAttribute("data-column-kind", "numeric");
    rawTd.textContent = "99.99_PRIVATE_SCORE";

    const resolvedRaw = resolveExplainTargetFromOrigin(rawTd);
    expect(resolvedRaw).not.toBeNull();
    expect(resolvedRaw?.target.id).toBe("dataset.column.exam_score");
    expect(resolvedRaw?.target.label).toBe("Column exam_score (numeric)");
    expect(JSON.stringify(resolvedRaw?.target)).not.toContain("99.99_PRIVATE_SCORE");

    const section = document.createElement("section");
    section.setAttribute("data-explain-section", "Group Descriptives");
    const th = document.createElement("th");
    th.textContent = "Median";
    section.appendChild(th);

    const resolvedUi = resolveExplainTargetFromOrigin(th);
    expect(resolvedUi).not.toBeNull();
    expect(resolvedUi?.target).toEqual({
      id: "ui.text.median",
      kind: "ui_text",
      label: "Median",
      parent_component: "Group Descriptives",
    });
  });

  it("extracts Mann-Whitney summary fields without polluting cohens_d or leaking raw rows", () => {
    const withMw: IndependentTTestResponse = {
      ...MOCK_RESULT,
      analysis: {
        ...MOCK_RESULT.analysis,
        options: { ...MOCK_RESULT.analysis.options, mann_whitney: true },
      },
      ttest_rows: [
        ...MOCK_RESULT.ttest_rows,
        {
          test_key: "mann_whitney",
          test_name: "Mann-Whitney U",
          statistic: 195.5,
          df: null,
          p_value: 0.05781,
          mean_diff: -6.1,
          se_diff: null,
          ci_low: -12.6,
          ci_high: 0.2,
          cohens_d: null,
          rank_biserial_r: -0.3212,
        },
      ],
      diagnostics: {
        ...MOCK_RESULT.diagnostics,
        shapiro_p_min: 0.012,
        normality_violated: true,
        recommended_test: "mann_whitney",
      },
    };
    const payload = assembleExplainPayload(
      {
        id: "ttest.results.mann_whitney.rank_biserial_r",
        kind: "table_cell",
        label: "Mann-Whitney U Rank-Biserial r",
        value: -0.3212,
        parent_component: "Independent Samples T-Test Results Table",
      },
      {
        activeDatasetId: "study_scores",
        result: withMw,
        options: withMw.analysis.options,
      },
    );
    expect(payload.diagnostics?.recommended_test).toBe("mann_whitney");
    expect(payload.results_summary?.cohens_d).toBeCloseTo(-0.6514);
    expect(payload.results_summary?.mann_whitney_u).toBeCloseTo(195.5);
    expect(payload.results_summary?.mann_whitney_p).toBeCloseTo(0.05781);
    expect(payload.results_summary?.mann_whitney_hl_diff).toBeCloseTo(-6.1);
    expect(payload.results_summary?.mann_whitney_ci_low).toBeCloseTo(-12.6);
    expect(payload.results_summary?.mann_whitney_ci_high).toBeCloseTo(0.2);
    expect(payload.results_summary?.rank_biserial_r).toBeCloseTo(-0.3212);
    expect(JSON.stringify(payload)).not.toContain("previewRows");
  });
});
