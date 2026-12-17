import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { App } from "../src/App";
import type { ExplainTransport } from "../src/api/explainSocket";
import { setExplainTransportForTests, useExplainStore } from "../src/store/explainStore";
import { useWorkspaceStore } from "../src/store/workspaceStore";
import type { IndependentTTestResponse } from "../src/types/api";
import type { ExplainContextPayload } from "../src/types/explain";

const LIVE_RESULT: IndependentTTestResponse = {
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
  boxplot_groups: null,
  python_syntax: "from scipy import stats\n",
  compute_ms: 1.9,
};

describe("Ctrl/Cmd+Click-to-Explain capture interaction", () => {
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
    vi.spyOn(useWorkspaceStore.getState(), "runAnalysis").mockResolvedValue();

    useWorkspaceStore.setState({
      datasets: [
        {
          id: "study_scores",
          name: "study_scores.csv",
          row_count: 48,
          columns: [
            { name: "study_method", kind: "categorical", unique_count: 2, missing_count: 0 },
            { name: "exam_score", kind: "numeric", unique_count: 46, missing_count: 0 },
          ],
        },
      ],
      activeDatasetId: "study_scores",
      columns: [
        { name: "study_method", kind: "categorical", unique_count: 2, missing_count: 0 },
        { name: "exam_score", kind: "numeric", unique_count: 46, missing_count: 0 },
      ],
      dependentVar: "exam_score",
      groupingVar: "study_method",
      result: LIVE_RESULT,
    });
  });

  afterEach(() => {
    setExplainTransportForTests(null);
    vi.restoreAllMocks();
  });

  it("toggles checkbox on normal click, intercepts Ctrl+Click and Cmd+Click without toggling, ignores Alt+Click, and dispatches p-value cell", () => {
    render(<App initialEntered />);

    const studentCheckbox = screen.getByRole("checkbox", {
      name: /Student's t/i,
    }) as HTMLInputElement;
    expect(studentCheckbox.checked).toBe(true);

    // 1. Ctrl+Click does NOT toggle checkbox and dispatches ttest.option.student_t
    fireEvent.click(studentCheckbox, { ctrlKey: true });
    expect(useWorkspaceStore.getState().options.student_t).toBe(true);
    expect(sentPayloads).toHaveLength(1);
    expect(sentPayloads[0]?.target.id).toBe("ttest.option.student_t");

    // 2. Normal click DOES toggle checkbox and does NOT dispatch explain
    fireEvent.click(studentCheckbox);
    expect(useWorkspaceStore.getState().options.student_t).toBe(false);
    expect(sentPayloads).toHaveLength(1);

    // 3. Alt+Click is no longer an explain trigger (does NOT dispatch explain)
    fireEvent.click(studentCheckbox, { altKey: true });
    expect(sentPayloads).toHaveLength(1);

    // 4. Cmd+Click (metaKey) on checkbox does NOT toggle and dispatches explain
    const beforeMeta = useWorkspaceStore.getState().options.student_t;
    fireEvent.click(studentCheckbox, { metaKey: true });
    expect(useWorkspaceStore.getState().options.student_t).toBe(beforeMeta);
    expect(sentPayloads).toHaveLength(2);
    expect(sentPayloads[1]?.target.id).toBe("ttest.option.student_t");

    // 5. Ctrl+Clicking Student's p-value cell dispatches ttest.results.student.p with live numeric value
    const pCell = screen.getByText("0.029");
    fireEvent.click(pCell, { ctrlKey: true });
    expect(sentPayloads).toHaveLength(3);
    expect(sentPayloads[2]?.target.id).toBe("ttest.results.student.p");
    expect(sentPayloads[2]?.target.value).toBeCloseTo(0.02883);
  });

  it("grounds Shapiro-Wilk Normality Violation badge and Enable Mann-Whitney button on Ctrl/Cmd+Click without mutating", () => {
    useWorkspaceStore.setState({
      result: {
        ...LIVE_RESULT,
        diagnostics: {
          ...LIVE_RESULT.diagnostics,
          shapiro_p_min: 0.011,
          normality_violated: true,
          recommended_test: "mann_whitney",
        },
      },
    });
    render(<App initialEntered />);

    const enableBtn = screen.getByTestId("enable-mann-whitney-button");
    fireEvent.click(enableBtn, { ctrlKey: true });
    expect(useWorkspaceStore.getState().options.mann_whitney).toBe(false);
    expect(sentPayloads[0]?.target.id).toBe("ttest.option.mann_whitney");

    fireEvent.click(enableBtn, { metaKey: true });
    expect(useWorkspaceStore.getState().options.mann_whitney).toBe(false);
    expect(sentPayloads[1]?.target.id).toBe("ttest.option.mann_whitney");

    const badgeText = screen.getByText(/Normality Violation \(Shapiro-Wilk/i);
    fireEvent.click(badgeText, { ctrlKey: true });
    expect(sentPayloads[2]?.target.id).toBe("ttest.assumptions.shapiro.badge");
  });
});
