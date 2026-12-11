import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { App } from "../src/App";
import type { ExplainTransport } from "../src/api/explainSocket";
import { setExplainTransportForTests, useExplainStore } from "../src/store/explainStore";
import { DEFAULT_DESCRIPTIVES_OPTIONS, useWorkspaceStore } from "../src/store/workspaceStore";
import type {
  ColumnInfo,
  DescriptivesResponse,
  DescriptivesRow,
} from "../src/types/api";
import type { ExplainContextPayload } from "../src/types/explain";

const OUTLIER_VALUE = 99.9137;
const SOLO_MEAN = 4242.5731;

function makeRow(overrides: Partial<DescriptivesRow>): DescriptivesRow {
  return {
    variable: "exam_score",
    group: null,
    n: 24,
    missing: 0,
    mean: 75.79583,
    median: 76,
    sd: 14.00408,
    se: 2.85857,
    minimum: 50.2,
    maximum: 98.3,
    q1: 68.35,
    q3: 87.475,
    iqr: 19.125,
    shapiro_w: 0.95622,
    shapiro_p: 0.36723,
    shapiro_violated: false,
    ...overrides,
  };
}

const COLUMNS: ColumnInfo[] = [
  { name: "study_method", kind: "categorical", unique_count: 3, missing_count: 0 },
  { name: "exam_score", kind: "numeric", unique_count: 46, missing_count: 0 },
  { name: "hours", kind: "numeric", unique_count: 12, missing_count: 0 },
];

const RESULT: DescriptivesResponse = {
  analysis: {
    dataset_id: "study_scores",
    dataset_name: "study_scores.csv",
    variables: ["exam_score", "hours"],
    split_by: "study_method",
    group_order: ["Crammed", "Solo", "Spaced"],
    n_total: 49,
    n_ungrouped: 0,
    options: { ...DEFAULT_DESCRIPTIVES_OPTIONS, quartiles: true },
  },
  rows: [
    makeRow({ group: "Crammed" }),
    makeRow({
      group: "Spaced",
      mean: 83.00833,
      median: 81.7,
      sd: 7.00533,
      shapiro_p: 0.0004,
      shapiro_violated: true,
    }),
    makeRow({
      group: "Solo",
      n: 1,
      mean: 5,
      median: 5,
      sd: null,
      se: null,
      minimum: 5,
      maximum: 5,
      q1: 5,
      q3: 5,
      iqr: 0,
      shapiro_w: null,
      shapiro_p: null,
      shapiro_violated: null,
    }),
    makeRow({ variable: "hours", group: "Crammed", mean: 3.5, median: 3, sd: 1.1, se: 0.2 }),
    makeRow({ variable: "hours", group: "Spaced", mean: 6.5, median: 6, sd: 1.9, se: 0.4 }),
    makeRow({
      variable: "hours",
      group: "Solo",
      n: 1,
      mean: SOLO_MEAN,
      median: SOLO_MEAN,
      sd: null,
      se: null,
      minimum: SOLO_MEAN,
      maximum: SOLO_MEAN,
      q1: SOLO_MEAN,
      q3: SOLO_MEAN,
      iqr: 0,
      shapiro_w: null,
      shapiro_p: null,
      shapiro_violated: null,
    }),
  ],
  boxplots: [
    {
      variable: "exam_score",
      groups: [
        {
          name: "Crammed",
          n: 24,
          q1: 68.35,
          median: 76,
          q3: 87.475,
          mean: 75.79583,
          whisker_low: 50.2,
          whisker_high: 98.3,
          outliers: [OUTLIER_VALUE],
        },
        {
          name: "Spaced",
          n: 24,
          q1: 78.25,
          median: 81.7,
          q3: 86.85,
          mean: 83.00833,
          whisker_low: 68.9,
          whisker_high: 96.4,
          outliers: [],
        },
      ],
    },
    {
      variable: "hours",
      groups: [
        {
          name: "Crammed",
          n: 24,
          q1: 2.5,
          median: 3,
          q3: 4.5,
          mean: 3.5,
          whisker_low: 1,
          whisker_high: 6,
          outliers: [],
        },
      ],
    },
  ],
  python_syntax: "# JamovAI - Reproducible Descriptives (Python)\nSECRET_SYNTAX_MARKER = 1\n",
  compute_ms: 2.1,
};

function seedDescriptivesWorkspace(): void {
  useWorkspaceStore.setState({
    datasets: [{ id: "study_scores", name: "study_scores.csv", row_count: 49, columns: COLUMNS }],
    activeDatasetId: "study_scores",
    columns: COLUMNS,
    dependentVar: "exam_score",
    groupingVar: "study_method",
    activeAnalysis: "descriptives",
    descriptivesVariables: ["exam_score", "hours"],
    descriptivesSplitBy: "study_method",
    descriptivesOptions: { ...DEFAULT_DESCRIPTIVES_OPTIONS, quartiles: true },
    descriptivesResult: RESULT,
  });
}

describe("Slice 2.1 Exploration -> Descriptives workspace", () => {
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
    seedDescriptivesWorkspace();
  });

  afterEach(() => {
    setExplainTransportForTests(null);
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it("renders the APA table, Shapiro-Wilk table, and SVG boxplots with the Descriptives panel", () => {
    render(<App initialEntered />);

    expect(screen.getByTestId("analysis-ribbon")).toBeInTheDocument();
    expect(screen.getByTestId("descriptives-options")).toBeInTheDocument();
    expect(screen.queryByTestId("descriptives-results")).toBeInTheDocument();
    expect(screen.queryByRole("checkbox", { name: /Student's t/i })).toBeNull();

    const table = screen.getByTestId("descriptives-table");
    const headers = within(table)
      .getAllByRole("columnheader")
      .map((th) => th.textContent);
    expect(headers).toEqual([
      "Variable",
      "study_method",
      "N",
      "Missing",
      "Mean",
      "Median",
      "SD",
      "SE",
      "Min",
      "Max",
      "Q1",
      "Q3",
    ]);
    expect(within(table).getAllByRole("row")).toHaveLength(1 + RESULT.rows.length);
    expect(within(table).getByText("75.80")).toBeInTheDocument();
    expect(within(table).getByText("83.01")).toBeInTheDocument();
    expect(within(table).getByText("3.50")).toBeInTheDocument();
    expect(within(table).getByText("6.50")).toBeInTheDocument();
    expect(within(table).getAllByText("—").length).toBeGreaterThan(0);

    const shapiro = screen.getByTestId("descriptives-shapiro-table");
    expect(within(shapiro).getByText("< .001")).toBeInTheDocument();
    expect(screen.getByText("Normality departure detected")).toBeInTheDocument();

    expect(
      screen.getByRole("img", { name: "Group boxplot of exam_score by study_method" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("img", { name: "Group boxplot of hours by study_method" }),
    ).toBeInTheDocument();
    expect(document.querySelectorAll(".rounded-2xl")).toHaveLength(0);
  });

  it("hides optional columns and tables when their options are off", () => {
    useWorkspaceStore.setState({
      descriptivesResult: {
        ...RESULT,
        analysis: {
          ...RESULT.analysis,
          split_by: null,
          options: {
            ...DEFAULT_DESCRIPTIVES_OPTIONS,
            quartiles: false,
            shapiro_wilk: false,
            boxplot: false,
          },
        },
        boxplots: null,
      },
    });
    render(<App initialEntered />);

    const headers = within(screen.getByTestId("descriptives-table"))
      .getAllByRole("columnheader")
      .map((th) => th.textContent);
    expect(headers).not.toContain("Q1");
    expect(headers).not.toContain("study_method");
    expect(screen.queryByTestId("descriptives-shapiro-table")).toBeNull();
    expect(screen.queryByRole("img")).toBeNull();
  });

  it("omits the normality badge when no group has enough rows for Shapiro-Wilk", () => {
    useWorkspaceStore.setState({
      descriptivesResult: {
        ...RESULT,
        rows: [
          makeRow({
            group: "Solo",
            n: 2,
            sd: 1.0,
            se: 0.7,
            shapiro_w: null,
            shapiro_p: null,
            shapiro_violated: null,
          }),
        ],
      },
    });
    render(<App initialEntered />);
    expect(screen.getByTestId("descriptives-shapiro-table")).toBeInTheDocument();
    expect(screen.queryByText(/Normality plausible/)).toBeNull();
    expect(screen.queryByText(/Normality departure detected/)).toBeNull();
  });

  it("opens the runnable Python syntax drawer", async () => {
    const user = userEvent.setup();
    render(<App initialEntered />);
    await user.click(screen.getByRole("button", { name: /Syntax Preview/i }));
    expect(screen.getByText(/SECRET_SYNTAX_MARKER/)).toBeInTheDocument();
  });

  it("dispatches Ctrl/Cmd+Click explain targets with aggregate-only payloads", () => {
    render(<App initialEntered />);

    const meanCell = screen.getAllByText("75.80")[0] as HTMLElement;
    fireEvent.click(meanCell, { ctrlKey: true });
    expect(sentPayloads).toHaveLength(1);
    const meanPayload = sentPayloads[0];
    expect(meanPayload?.target.id).toBe("descriptives.stat.mean");
    expect(meanPayload?.target.label).toBe("Mean of exam_score (Crammed)");
    expect(meanPayload?.target.value).toBeCloseTo(75.79583);
    expect(meanPayload?.analysis?.test_id).toBe("descriptives");
    expect(meanPayload?.analysis?.dependent_var).toBe("exam_score");
    expect(meanPayload?.analysis?.grouping_var).toBe("study_method");
    expect(meanPayload?.analysis?.groups.map((g) => g.name)).toEqual(["Crammed", "Spaced"]);
    expect(meanPayload?.diagnostics?.shapiro_p_min).toBeCloseTo(0.0004);
    expect(meanPayload?.diagnostics?.normality_violated).toBe(true);

    const hoursSd = within(screen.getByTestId("descriptives-table")).getAllByText("1.90")[0];
    fireEvent.click(hoursSd as HTMLElement, { metaKey: true });
    expect(sentPayloads).toHaveLength(2);
    expect(sentPayloads[1]?.target.id).toBe("descriptives.stat.sd");
    expect(sentPayloads[1]?.analysis?.dependent_var).toBe("hours");

    const shapiroP = within(screen.getByTestId("descriptives-shapiro-table")).getByText("< .001");
    fireEvent.click(shapiroP, { ctrlKey: true });
    expect(sentPayloads[2]?.target.id).toBe("descriptives.shapiro.p");

    const meanCheckbox = screen.getByRole("checkbox", { name: /Mean/ });
    fireEvent.click(meanCheckbox, { ctrlKey: true });
    expect(sentPayloads[3]?.target.id).toBe("descriptives.option.mean");
    expect(useWorkspaceStore.getState().descriptivesOptions.mean).toBe(true);

    const spreadTarget = document.querySelector(
      '[data-explain-id="descriptives.plot.boxplot"]',
    ) as Element;
    const medianLine = document.querySelector(
      '[data-explain-id="descriptives.plot.boxplot.median"] line',
    ) as Element;
    fireEvent.click(medianLine, { ctrlKey: true });
    expect(sentPayloads[4]?.target.id).toBe("descriptives.plot.boxplot.median");
    expect(sentPayloads[4]?.target.kind).toBe("plot_region");
    fireEvent.click(spreadTarget.querySelector("rect") as Element, { ctrlKey: true });
    expect(sentPayloads[5]?.target.id).toBe("descriptives.plot.boxplot");

    for (const payload of sentPayloads) {
      const wire = JSON.stringify(payload);
      expect(wire).not.toContain(String(OUTLIER_VALUE));
      expect(wire).not.toContain(String(SOLO_MEAN));
      expect(wire).not.toContain("SECRET_SYNTAX_MARKER");
      expect(wire).not.toContain("outliers");
      expect(wire).not.toContain("previewRows");
      expect(payload.analysis?.groups.every((g) => g.n >= 2)).toBe(true);
    }
  });

  it("recomputes reactively when split-by and statistics options change, aborting stale requests", async () => {
    const signals: AbortSignal[] = [];
    const bodies: Record<string, unknown>[] = [];
    const fetchMock = vi.fn().mockImplementation((_url: string, init?: RequestInit) => {
      if (init?.signal) {
        signals.push(init.signal);
      }
      bodies.push(JSON.parse(String(init?.body)) as Record<string, unknown>);
      return Promise.resolve(
        new Response(JSON.stringify(RESULT), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        }),
      );
    });
    vi.stubGlobal("fetch", fetchMock);

    render(<App initialEntered />);

    fireEvent.change(screen.getByLabelText(/Split by/i), { target: { value: "" } });
    fireEvent.click(screen.getByRole("checkbox", { name: /IQR/ }));

    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
    expect(fetchMock.mock.calls[0]?.[0]).toBe("/api/analyze/descriptives");
    expect(bodies[0]).toMatchObject({
      dataset_id: "study_scores",
      variables: ["exam_score", "hours"],
      split_by: null,
    });
    expect(bodies[1]).toMatchObject({ options: { iqr: true, quartiles: true } });
    expect(signals[0]?.aborted).toBe(true);
    expect(signals[1]?.aborted).toBe(false);
  });

  it("switches between Descriptives and Independent Samples from the ribbon", async () => {
    const fetchMock = vi.fn().mockImplementation((url: string) => {
      if (url === "/api/analyze/independent-ttest") {
        return Promise.resolve(
          new Response(JSON.stringify({ detail: "forced test error" }), { status: 422 }),
        );
      }
      return Promise.resolve(
        new Response(JSON.stringify(RESULT), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        }),
      );
    });
    vi.stubGlobal("fetch", fetchMock);
    const user = userEvent.setup();

    render(<App initialEntered />);
    expect(screen.getByTestId("analysis-descriptives")).toHaveAttribute("aria-pressed", "true");

    await user.click(screen.getByTestId("analysis-independent_ttest"));
    expect(screen.getByRole("checkbox", { name: /Student's t/i })).toBeInTheDocument();
    expect(screen.queryByTestId("descriptives-options")).toBeNull();
    await waitFor(() => expect(screen.getByText("forced test error")).toBeInTheDocument());

    await user.click(screen.getByTestId("analysis-descriptives"));
    expect(screen.getByTestId("descriptives-options")).toBeInTheDocument();
    expect(screen.getByTestId("descriptives-results")).toBeInTheDocument();
  });

  it("removes the split-by column from the selected variables and shows API errors", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue(
        new Response(JSON.stringify({ detail: "Variable 'x' is not numeric." }), { status: 422 }),
      );
    vi.stubGlobal("fetch", fetchMock);

    useWorkspaceStore.getState().setDescriptivesSplitBy("hours");
    expect(useWorkspaceStore.getState().descriptivesVariables).toEqual(["exam_score"]);

    render(<App initialEntered />);
    await waitFor(() =>
      expect(screen.getByText("Variable 'x' is not numeric.")).toBeInTheDocument(),
    );
    expect(screen.getByText("Unable to run Descriptives")).toBeInTheDocument();
  });

  it("asks for a variable when none is selected without calling the API", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    useWorkspaceStore.setState({ descriptivesVariables: [] });

    await useWorkspaceStore.getState().runDescriptivesAnalysis();

    expect(fetchMock).not.toHaveBeenCalled();
    expect(useWorkspaceStore.getState().descriptivesError).toBe(
      "Select at least one numeric variable.",
    );
    expect(useWorkspaceStore.getState().descriptivesResult).toBeNull();
  });

  it("preserves descriptives context and focus variable during refine and explain-again", () => {
    render(<App initialEntered />);

    const hoursSd = within(screen.getByTestId("descriptives-table")).getAllByText("1.90")[0];
    fireEvent.click(hoursSd as HTMLElement, { ctrlKey: true });
    expect(sentPayloads).toHaveLength(1);
    expect(sentPayloads[0]?.analysis?.test_id).toBe("descriptives");
    expect(sentPayloads[0]?.analysis?.dependent_var).toBe("hours");

    act(() => {
      useExplainStore.getState().refineExplanation("confused");
    });
    expect(sentPayloads).toHaveLength(2);
    expect(sentPayloads[1]?.comprehension_tier).toBe("confused");
    expect(sentPayloads[1]?.analysis?.test_id).toBe("descriptives");
    expect(sentPayloads[1]?.analysis?.dependent_var).toBe("hours");

    act(() => {
      useExplainStore.getState().explainAgain("simpler");
    });
    expect(sentPayloads).toHaveLength(3);
    expect(sentPayloads[2]?.refinement_direction).toBe("simpler");
    expect(sentPayloads[2]?.analysis?.test_id).toBe("descriptives");
    expect(sentPayloads[2]?.analysis?.dependent_var).toBe("hours");
  });

  it("never leaks singleton (n = 1) observations when Ctrl+Clicking Solo cells", () => {
    render(<App initialEntered />);

    const soloMeanCell = within(screen.getByTestId("descriptives-table")).getAllByText("4242.57")[0];
    fireEvent.click(soloMeanCell as HTMLElement, { ctrlKey: true });

    expect(sentPayloads).toHaveLength(1);
    const payload = sentPayloads[0];
    expect(payload?.target.id).toBe("descriptives.stat.mean");
    expect(payload?.target.value).toBeUndefined();
    expect(JSON.stringify(payload)).not.toContain(String(SOLO_MEAN));
    expect(JSON.stringify(payload)).not.toContain("4242.57");
  });

  it("clears stale descriptives and surfaces dataset load errors on failed selectDataset", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        new Response(JSON.stringify({ detail: "Dataset b evicted" }), { status: 404 }),
      ),
    );

    render(<App initialEntered />);
    await act(async () => {
      await useWorkspaceStore.getState().selectDataset("dataset_b");
    });

    expect(useWorkspaceStore.getState().descriptivesResult).toBeNull();
    expect(useWorkspaceStore.getState().descriptivesError).toBe("Dataset b evicted");
    expect(screen.getByText("Unable to run Descriptives")).toBeInTheDocument();
    expect(screen.getByText("Dataset b evicted")).toBeInTheDocument();
  });

  it("aborts in-flight descriptives from Dataset A when switching tab and dataset", async () => {
    let resolveDescriptivesA!: (resp: Response) => void;
    const signals: AbortSignal[] = [];

    const fetchMock = vi.fn().mockImplementation((url: string, init?: RequestInit) => {
      if (url === "/api/analyze/descriptives") {
        if (init?.signal) {
          signals.push(init.signal);
        }
        return new Promise<Response>((resolve, reject) => {
          resolveDescriptivesA = resolve;
          init?.signal?.addEventListener("abort", () => {
            reject(new DOMException("Aborted", "AbortError"));
          });
        });
      }
      if (url.startsWith("/api/datasets/dataset_b/preview")) {
        return Promise.resolve(
          new Response(
            JSON.stringify({
              dataset: { id: "dataset_b", name: "b.csv", row_count: 10, columns: COLUMNS },
              rows: [],
              preview_limit: 15,
            }),
            { status: 200, headers: { "Content-Type": "application/json" } },
          ),
        );
      }
      return Promise.resolve(
        new Response(
          JSON.stringify({
            analysis: {
              test_id: "independent_ttest",
              dataset_id: "dataset_b",
              dataset_name: "b.csv",
              dependent_var: "exam_score",
              grouping_var: "study_method",
              group_order: ["Crammed", "Spaced"],
              n_total: 10,
              n_used: 10,
              n_missing: 0,
              options: useWorkspaceStore.getState().options,
            },
            ttest_rows: [],
            assumptions: { levene: null, shapiro_wilk: null },
            descriptives: [],
            diagnostics: {
              levene_p: null,
              equal_variance_violated: null,
              shapiro_p_min: null,
              normality_violated: null,
              recommended_test: null,
            },
            boxplot_groups: null,
            python_syntax: "",
            compute_ms: 1.0,
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        ),
      );
    });
    vi.stubGlobal("fetch", fetchMock);

    const pendingDesc = useWorkspaceStore.getState().runDescriptivesAnalysis();
    useWorkspaceStore.getState().setActiveAnalysis("independent_ttest");
    await useWorkspaceStore.getState().selectDataset("dataset_b");

    expect(signals[0]?.aborted).toBe(true);
    resolveDescriptivesA(
      new Response(JSON.stringify(RESULT), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
    );
    await pendingDesc;

    expect(useWorkspaceStore.getState().activeDatasetId).toBe("dataset_b");
    expect(useWorkspaceStore.getState().descriptivesResult).toBeNull();
  });
});
