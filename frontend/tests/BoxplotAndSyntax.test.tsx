import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { App } from "../src/App";
import type { ExplainTransport } from "../src/api/explainSocket";
import { setExplainTransportForTests, useExplainStore } from "../src/store/explainStore";
import { useWorkspaceStore } from "../src/store/workspaceStore";
import type { IndependentTTestResponse } from "../src/types/api";
import type { ExplainContextPayload } from "../src/types/explain";

const BOXPLOT_RESULT: IndependentTTestResponse = {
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
      boxplot: true,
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
      outlier_count: 1,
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
      outliers: [29.5],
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
  python_syntax:
    "# JamovAI — Reproducible Independent Samples t-Test\nfrom scipy import stats\nlev = stats.levene(g1, g2, center='mean')\n",
  compute_ms: 2.3,
};

describe("Interactive SVG Boxplot & Python Syntax Preview Drawer", () => {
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
      previewRows: [{ student_id: "S01_RAW_SECRET", study_method: "Spaced", exam_score: 90.0 }],
      columns: [
        { name: "study_method", kind: "categorical", unique_count: 2, missing_count: 0 },
        { name: "exam_score", kind: "numeric", unique_count: 46, missing_count: 0 },
      ],
      dependentVar: "exam_score",
      groupingVar: "study_method",
      result: BOXPLOT_RESULT,
    });
  });

  afterEach(() => {
    setExplainTransportForTests(null);
    vi.restoreAllMocks();
  });

  it("renders SVG boxplot primitives and intercepts SVG median + spread Ctrl/Cmd+Clicks without leaking raw rows or outliers", () => {
    const { container } = render(<App initialEntered />);

    const svg = screen.getByRole("img", {
      name: /Group boxplot of exam_score by study_method/i,
    });
    expect(svg).toBeInTheDocument();
    // 1 outlier circle in Crammed + 1 legend outlier circle
    expect(svg.querySelectorAll("circle")).toHaveLength(2);

    // 1. Ctrl+Click on SVG median line hit rect -> dispatches ttest.plot.boxplot.median
    const medianGroup = container.querySelector(
      '[data-explain-id="ttest.plot.boxplot.median"][data-explain-label="Boxplot Median (Spaced)"]',
    );
    expect(medianGroup).not.toBeNull();
    const medianHitRect = medianGroup?.querySelector("rect");
    expect(medianHitRect).not.toBeNull();

    fireEvent.click(medianHitRect as Element, { ctrlKey: true });
    expect(sentPayloads).toHaveLength(1);
    expect(sentPayloads[0]?.target.id).toBe("ttest.plot.boxplot.median");
    expect(sentPayloads[0]?.target.kind).toBe("plot_region");
    expect(sentPayloads[0]?.target.value).toBeCloseTo(81.7);

    // 2. Cmd+Click (metaKey) on Crammed IQR box dispatches ttest.plot.boxplot
    const crammedGroup = container.querySelector(
      '[data-explain-id="ttest.plot.boxplot"][data-explain-label="Boxplot Spread (Crammed, SD 14.00)"]',
    );
    expect(crammedGroup).not.toBeNull();
    const iqrRect = crammedGroup?.querySelector("rect");
    expect(iqrRect).not.toBeNull();

    fireEvent.click(iqrRect as Element, { metaKey: true });
    expect(sentPayloads).toHaveLength(2);
    expect(sentPayloads[1]?.target.id).toBe("ttest.plot.boxplot");
    expect(sentPayloads[1]?.target.kind).toBe("plot_region");
    expect(sentPayloads[1]?.target.value).toBeCloseTo(14.0);

    // Zero leakage of previewRows or boxplot outliers into ExplainContextPayload
    const serialized = JSON.stringify(sentPayloads);
    expect(serialized).not.toContain("S01_RAW_SECRET");
    expect(serialized).not.toContain("29.5");
    expect(serialized).not.toContain("outliers");
    expect(serialized).not.toContain("python_syntax");
  });

  it("toggles Syntax Preview drawer and copies Python code to clipboard", async () => {
    const user = userEvent.setup();
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", {
      value: { writeText },
      configurable: true,
    });

    render(<App initialEntered />);

    expect(screen.queryByLabelText("Python Syntax Preview")).not.toBeInTheDocument();

    const toggleBtn = screen.getByRole("button", { name: /Syntax Preview/i });
    await user.click(toggleBtn);

    const drawer = screen.getByLabelText("Python Syntax Preview");
    expect(drawer).toBeInTheDocument();
    expect(drawer).toHaveTextContent("stats.levene(g1, g2, center='mean')");

    await user.click(screen.getByRole("button", { name: /Copy Python/i }));
    expect(writeText).toHaveBeenCalledWith(BOXPLOT_RESULT.python_syntax);
    expect(await screen.findByText("Copied")).toBeInTheDocument();

    // Collapse drawer again
    await user.click(toggleBtn);
    expect(screen.queryByLabelText("Python Syntax Preview")).not.toBeInTheDocument();
  });
});
