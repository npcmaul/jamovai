import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useWorkspaceStore } from "../src/store/workspaceStore";
import type { IndependentTTestResponse } from "../src/types/api";

function makeTTestResponse(cohensD: number | null, computeMs: number): IndependentTTestResponse {
  return {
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
        cohens_d: cohensD !== null,
        boxplot: false,
      },
    },
    ttest_rows: [
      {
        test_key: "student",
        test_name: "Student's t",
        statistic: -2.256,
        df: 46,
        p_value: 0.029,
        mean_diff: -7.212,
        se_diff: 3.196,
        ci_low: -13.646,
        ci_high: -0.779,
        cohens_d: cohensD,
      },
    ],
    assumptions: {
      levene: {
        statistic: 7.633,
        df1: 1,
        df2: 46,
        p_value: 0.008,
        center: "mean",
        violated: true,
      },
      shapiro_wilk: null,
    },
    descriptives: [],
    diagnostics: {
      levene_p: 0.008,
      equal_variance_violated: true,
      shapiro_p_min: null,
      normality_violated: null,
      recommended_test: "welch",
    },
    boxplot_groups: null,
    python_syntax: "from scipy import stats\n",
    compute_ms: computeMs,
  };
}

describe("workspaceStore reactive analysis and cancellation", () => {
  beforeEach(() => {
    useWorkspaceStore.getState().resetForTests();
    useWorkspaceStore.setState({
      activeDatasetId: "study_scores",
      dependentVar: "exam_score",
      groupingVar: "study_method",
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("aborts an in-flight analyze request when another option is toggled rapidly", async () => {
    const signals: AbortSignal[] = [];
    let resolveFirst!: (resp: Response) => void;
    let resolveSecond!: (resp: Response) => void;

    const fetchMock = vi.fn().mockImplementation((_url: string, init?: RequestInit) => {
      if (init?.signal) {
        signals.push(init.signal);
      }
      if (signals.length === 1) {
        return new Promise<Response>((resolve, reject) => {
          resolveFirst = resolve;
          init?.signal?.addEventListener("abort", () => {
            reject(new DOMException("Aborted", "AbortError"));
          });
        });
      }
      return new Promise<Response>((resolve) => {
        resolveSecond = resolve;
      });
    });

    vi.stubGlobal("fetch", fetchMock);

    // Rapidly toggle two options before the first fetch resolves
    useWorkspaceStore.getState().toggleOption("cohens_d");
    useWorkspaceStore.getState().toggleOption("shapiro_wilk");

    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(signals).toHaveLength(2);
    expect(signals[0]?.aborted).toBe(true);
    expect(signals[1]?.aborted).toBe(false);

    // Resolve second (latest) request
    resolveSecond(
      new Response(JSON.stringify(makeTTestResponse(null, 2.4)), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
    );

    // Even if first somehow resolved late, it is already aborted
    resolveFirst(
      new Response(JSON.stringify(makeTTestResponse(-0.65, 9.9)), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
    );

    await vi.waitFor(() => {
      expect(useWorkspaceStore.getState().isAnalyzing).toBe(false);
    });

    expect(useWorkspaceStore.getState().result?.compute_ms).toBe(2.4);
    expect(useWorkspaceStore.getState().options.cohens_d).toBe(false);
    expect(useWorkspaceStore.getState().options.shapiro_wilk).toBe(false);
  });
});
