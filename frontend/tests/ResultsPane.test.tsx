import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";
import { ResultsPane, formatPValue } from "../src/components/ResultsPane";
import { useWorkspaceStore } from "../src/store/workspaceStore";
import type { IndependentTTestResponse } from "../src/types/api";

const SAMPLE_RESULT: IndependentTTestResponse = {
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
        { group: "Spaced", n: 24, statistic: 0.967, p_value: 0.5639, violated: false },
      ],
      p_min: 0.3672,
      violated: false,
    },
  },
  descriptives: [
    {
      name: "Crammed",
      n: 24,
      mean: 75.796,
      sd: 14.004,
      se: 2.859,
      median: 76.2,
      q1: 65.1,
      q3: 85.4,
      min: 50.2,
      max: 98.3,
      iqr: 20.3,
      whisker_low: 50.2,
      whisker_high: 98.3,
      outlier_count: 0,
    },
    {
      name: "Spaced",
      n: 24,
      mean: 83.008,
      sd: 7.005,
      se: 1.43,
      median: 82.8,
      q1: 78.4,
      q3: 87.9,
      min: 68.9,
      max: 96.4,
      iqr: 9.5,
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
      q1: 65.1,
      median: 76.2,
      q3: 85.4,
      mean: 75.796,
      whisker_low: 50.2,
      whisker_high: 98.3,
      outliers: [],
    },
    {
      name: "Spaced",
      n: 24,
      q1: 78.4,
      median: 82.8,
      q3: 87.9,
      mean: 83.008,
      whisker_low: 68.9,
      whisker_high: 96.4,
      outliers: [],
    },
  ],
  python_syntax: "from scipy import stats\nprint('ok')\n",
  compute_ms: 1.8,
};

describe("ResultsPane APA rendering", () => {
  beforeEach(() => {
    useWorkspaceStore.getState().resetForTests();
  });

  it("formats APA p-values properly", () => {
    expect(formatPValue(0.0004)).toBe("< .001");
    expect(formatPValue(0.02883)).toBe("0.029");
  });

  it("renders APA t-test table, variance violation badge, and descriptives", () => {
    useWorkspaceStore.setState({ result: SAMPLE_RESULT });
    render(<ResultsPane />);

    expect(screen.getByText("Student's t")).toBeInTheDocument();
    expect(screen.getByText("Welch's t")).toBeInTheDocument();
    expect(screen.getByText("33.83")).toBeInTheDocument();
    expect(screen.getByText("0.029")).toBeInTheDocument();
    expect(screen.getByText(/Variance Violation.*prefer Welch's t/i)).toBeInTheDocument();
    expect(screen.getByText("Normality plausible (p ≥ .05)")).toBeInTheDocument();
    expect(screen.getByText("83.01")).toBeInTheDocument();
    expect(screen.getByText("75.80")).toBeInTheDocument();
  });

  it("renders interactive SVG boxplot when boxplot option is checked and hides when unchecked", () => {
    useWorkspaceStore.setState({
      result: SAMPLE_RESULT,
      options: { ...useWorkspaceStore.getState().options, boxplot: true },
    });
    const { rerender } = render(<ResultsPane />);
    expect(
      screen.getByRole("img", { name: /Group boxplot of exam_score by study_method/i }),
    ).toBeInTheDocument();

    act(() => {
      useWorkspaceStore.setState({
        options: { ...useWorkspaceStore.getState().options, boxplot: false },
      });
    });
    rerender(<ResultsPane />);
    expect(
      screen.queryByRole("img", { name: /Group boxplot of exam_score by study_method/i }),
    ).not.toBeInTheDocument();
  });

  it("renders clear inline validation error when analyzeError is present", () => {
    useWorkspaceStore.setState({
      analyzeError: "Grouping variable 'cohort' must have exactly 2 non-empty groups (found 3).",
    });
    render(<ResultsPane />);
    expect(screen.getByRole("alert")).toHaveTextContent("exactly 2 non-empty groups");
  });

  it("renders unified APA table with Mann-Whitney U, Hodges-Lehmann CI, Rank-Biserial r, and small-N dash", () => {
    const mwRow = {
      test_key: "mann_whitney" as const,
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
    };
    useWorkspaceStore.setState({
      result: {
        ...SAMPLE_RESULT,
        analysis: {
          ...SAMPLE_RESULT.analysis,
          options: { ...SAMPLE_RESULT.analysis.options, mann_whitney: true },
        },
        ttest_rows: [...SAMPLE_RESULT.ttest_rows, mwRow],
      },
    });
    const { rerender } = render(<ResultsPane />);

    const table = screen.getAllByRole("table")[0]!;
    const headers = within(table).getAllByRole("columnheader").map((th) => th.textContent);
    expect(headers).toEqual([
      "Test",
      "Statistic (t / U)",
      "df",
      "p",
      "Difference",
      "SE diff",
      "95% CI",
      "Effect Size",
    ]);
    expect(within(table).getByText("Mann-Whitney U")).toBeInTheDocument();
    expect(within(table).getByText("195.5")).toBeInTheDocument();
    expect(within(table).getByText("-6.100")).toBeInTheDocument();
    expect(within(table).getByText("[-12.60, 0.20]")).toBeInTheDocument();
    expect(within(table).getAllByText(/d = -0\.651/)).toHaveLength(2);
    expect(
      table.querySelector('[data-explain-id="ttest.results.mann_whitney.rank_biserial_r"]'),
    ).toHaveTextContent("rrb = -0.321");
    expect(within(table).getAllByText("—")).toHaveLength(2);

    // Mann-Whitney only with small-N null CI
    act(() => {
      useWorkspaceStore.setState({
        result: {
          ...SAMPLE_RESULT,
          analysis: {
            ...SAMPLE_RESULT.analysis,
            options: {
              ...SAMPLE_RESULT.analysis.options,
              student_t: false,
              welch_t: false,
              mann_whitney: true,
            },
          },
          ttest_rows: [{ ...mwRow, ci_low: null, ci_high: null }],
        },
      });
    });
    rerender(<ResultsPane />);
    const mwOnlyHeaders = within(screen.getAllByRole("table")[0]!)
      .getAllByRole("columnheader")
      .map((th) => th.textContent);
    expect(mwOnlyHeaders).toEqual([
      "Test",
      "Statistic (U)",
      "df",
      "p",
      "Hodges-Lehmann Δ",
      "SE diff",
      "95% CI",
      "Rank-Biserial r",
    ]);
    expect(screen.getByText(/unavailable for very small groups/i)).toBeInTheDocument();
  });

  it("shows Normality Violation badge + 1-click Enable button, preserves Ctrl/Cmd+Click, and marks Recommended once enabled", () => {
    const skewedDiag = {
      ...SAMPLE_RESULT.diagnostics,
      shapiro_p_min: 0.011,
      normality_violated: true,
      recommended_test: "mann_whitney" as const,
    };
    useWorkspaceStore.setState({
      result: { ...SAMPLE_RESULT, diagnostics: skewedDiag },
    });
    const { rerender } = render(<ResultsPane />);

    expect(screen.getByText(/Normality Violation \(Shapiro-Wilk p = 0\.011\)/i)).toBeInTheDocument();
    const enableBtn = screen.getByTestId("enable-mann-whitney-button");

    fireEvent.click(enableBtn, { ctrlKey: true });
    expect(useWorkspaceStore.getState().options.mann_whitney).toBe(false);
    fireEvent.click(enableBtn, { metaKey: true });
    expect(useWorkspaceStore.getState().options.mann_whitney).toBe(false);

    fireEvent.click(enableBtn);
    expect(useWorkspaceStore.getState().options.mann_whitney).toBe(true);

    act(() => {
      useWorkspaceStore.setState({
        result: {
          ...SAMPLE_RESULT,
          diagnostics: skewedDiag,
          analysis: {
            ...SAMPLE_RESULT.analysis,
            options: { ...SAMPLE_RESULT.analysis.options, mann_whitney: true },
          },
          ttest_rows: [
            ...SAMPLE_RESULT.ttest_rows,
            {
              test_key: "mann_whitney",
              test_name: "Mann-Whitney U",
              statistic: 120.0,
              df: null,
              p_value: 0.004,
              mean_diff: -9.5,
              se_diff: null,
              ci_low: -15.0,
              ci_high: -3.0,
              cohens_d: null,
              rank_biserial_r: -0.583,
            },
          ],
        },
      });
    });
    rerender(<ResultsPane />);
    expect(screen.queryByTestId("enable-mann-whitney-button")).toBeNull();
    const mwCell = screen.getByText("Mann-Whitney U").closest("td");
    expect(mwCell).toHaveTextContent("Recommended");
  });
});
