import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from "vitest";
import { App } from "../src/App";
import type { ExplainTransport } from "../src/api/explainSocket";
import type { WebAudioPlayerLike } from "../src/audio/webAudioPlayer";
import {
  setAudioPlayerForTests,
  setExplainTransportForTests,
  useExplainStore,
} from "../src/store/explainStore";
import { useUiPrefsStore } from "../src/store/uiPrefsStore";
import { useWorkspaceStore } from "../src/store/workspaceStore";
import type { IndependentTTestResponse } from "../src/types/api";
import type { ExplainContextPayload } from "../src/types/explain";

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
    shapiro_wilk: null,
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
    shapiro_p_min: null,
    normality_violated: null,
    recommended_test: "welch",
  },
  boxplot_groups: null,
  python_syntax: "from scipy import stats\n",
  compute_ms: 1.8,
};

function createMockPlayer() {
  return {
    prepareForRequest: vi.fn(),
    enqueuePcm16: vi.fn().mockReturnValue(true),
    stopAll: vi.fn(),
    setMuted: vi.fn(),
    getActiveNodeCount: vi.fn().mockReturnValue(0),
  };
}

describe("Slice 1.8 Citrus sidebar, independent scroll, sticky ELI5 loop, voice reset, and privacy", () => {
  let sentExplains: ExplainContextPayload[];
  let sentSpeaks: { requestId: string; text: string }[];
  let cancelSpy: Mock<(requestId?: string) => void>;
  let mockPlayer: ReturnType<typeof createMockPlayer>;

  beforeEach(() => {
    useWorkspaceStore.getState().resetForTests();
    useExplainStore.getState().resetForTests();
    useUiPrefsStore.getState().resetForTests();

    sentExplains = [];
    sentSpeaks = [];
    cancelSpy = vi.fn<(requestId?: string) => void>();
    mockPlayer = createMockPlayer();

    const mockTransport: ExplainTransport = {
      sendExplain: (payload) => sentExplains.push(payload),
      sendSpeakText: (requestId, text) => sentSpeaks.push({ requestId, text }),
      sendCancel: (reqId) => {
        cancelSpy(reqId);
      },
      disconnect: vi.fn(),
    };
    setExplainTransportForTests(mockTransport);
    setAudioPlayerForTests(mockPlayer as unknown as WebAudioPlayerLike);

    vi.spyOn(useWorkspaceStore.getState(), "initialize").mockResolvedValue();
    vi.spyOn(useWorkspaceStore.getState(), "runAnalysis").mockResolvedValue();

    useWorkspaceStore.setState({
      datasets: [
        {
          id: "study_scores",
          name: "study_scores.csv",
          row_count: 48,
          columns: [
            { name: "student_id", kind: "categorical", unique_count: 48, missing_count: 0 },
            { name: "study_method", kind: "categorical", unique_count: 2, missing_count: 0 },
            { name: "exam_score", kind: "numeric", unique_count: 46, missing_count: 0 },
          ],
        },
      ],
      activeDatasetId: "study_scores",
      columns: [
        { name: "student_id", kind: "categorical", unique_count: 48, missing_count: 0 },
        { name: "study_method", kind: "categorical", unique_count: 2, missing_count: 0 },
        { name: "exam_score", kind: "numeric", unique_count: 46, missing_count: 0 },
      ],
      previewRows: [
        { student_id: "S01_RAW_SECRET", study_method: "Spaced", exam_score: 91.4 },
      ],
      dependentVar: "exam_score",
      groupingVar: "study_method",
      result: SAMPLE_RESULT,
    });
  });

  afterEach(() => {
    setExplainTransportForTests(null);
    setAudioPlayerForTests(null);
    vi.restoreAllMocks();
  });

  it("renders Indigo-tinted independent-scroll sidebar with colored card borders vs pure-white results-document and zero solid highlight outlines", async () => {
    render(<App initialEntered />);

    expect(screen.queryByText(/Explain Mode:/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/AI Voice Explainer/i)).not.toBeInTheDocument();

    const sidebar = screen.getByTestId("control-sidebar");
    const docSheet = screen.getByTestId("results-document");
    expect(sidebar).toHaveAttribute("data-scroll-pane", "controls");
    expect(docSheet).toHaveAttribute("data-scroll-pane", "document");
    expect(sidebar.className).toContain("sidebar-scroll");
    expect(sidebar.className).toContain("lg:overflow-y-auto");
    expect(sidebar.className).toContain("lg:overscroll-contain");
    expect(docSheet.className).toContain("document-scroll");
    expect(docSheet.className).toContain("lg:overflow-y-auto");
    expect(docSheet.className).toContain("lg:overscroll-contain");
    expect(sidebar.getAttribute("style")).toContain("var(--bg-sidebar-gradient)");
    expect(docSheet.getAttribute("style")).toContain("var(--bg-document)");

    // Colored left border accents on sidebar component cards
    expect(sidebar.querySelector('[data-card-accent="indigo"]')).not.toBeNull();
    expect(sidebar.querySelector('[data-card-accent="cerulean"]')).not.toBeNull();

    // Academic results sections render directly onto results-document without outer rounded-2xl card chrome
    expect(docSheet.querySelector(".rounded-2xl")).toBeNull();

    const fsMod = (await import("node:fs" as string)) as {
      readFileSync: (path: string, encoding: string) => string;
    };
    const indexCss = fsMod.readFileSync("src/index.css", "utf8");
    expect(indexCss).not.toMatch(/outline:\s*2px\s+solid/i);
    expect(indexCss).toContain("#2B3378");
    expect(indexCss).toContain("#0278C2");
    expect(indexCss).toContain("#F0FEA6");
    expect(indexCss).toContain("#FFED03");
    expect(indexCss).toContain(".explain-active-target");
    expect(indexCss).toContain("border: none;");
    expect(indexCss).toContain("outline: none;");
    expect(indexCss).toContain(".sidebar-scroll");
    expect(indexCss).toContain(".document-scroll");
  });

  it("opens silently on Ctrl/Cmd+Click, toggles per-bubble voice via speak_text, and always resets voice OFF on close/reopen", () => {
    render(<App initialEntered />);

    const pCell = screen.getByText("0.029");
    fireEvent.click(pCell, { altKey: true });
    expect(screen.queryByTestId("explain-bubble")).not.toBeInTheDocument();

    fireEvent.click(pCell, { ctrlKey: true });
    expect(screen.getByTestId("explain-bubble")).toBeInTheDocument();
    expect(pCell.getAttribute("data-explain-active")).toBe("true");
    expect(sentExplains).toHaveLength(1);
    expect(sentExplains[0]?.audio_enabled).toBe(false);

    const reqId = sentExplains[0]!.request_id;
    act(() => {
      useExplainStore.getState().handleServerEvent({
        type: "done",
        request_id: reqId,
        source: "local_context_fallback",
        full_text: "Your p-value is 0.029, indicating a significant group difference.",
        latency_ms: 14,
      });
    });

    const voiceBtn = screen.getByRole("button", { name: /Read explanation aloud/i });
    expect(voiceBtn).toHaveAttribute("aria-pressed", "false");

    fireEvent.click(voiceBtn);
    expect(sentSpeaks).toHaveLength(1);
    expect(mockPlayer.prepareForRequest).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole("button", { name: /Stop voice playback/i }));
    expect(mockPlayer.stopAll).toHaveBeenCalled();
    expect(cancelSpy).toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: /Read explanation aloud/i }));
    expect(useExplainStore.getState().bubbleVoiceEnabled).toBe(true);

    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByTestId("explain-bubble")).not.toBeInTheDocument();
    expect(useExplainStore.getState().bubbleVoiceEnabled).toBe(false);

    fireEvent.click(pCell, { metaKey: true });
    expect(useExplainStore.getState().bubbleVoiceEnabled).toBe(false);
    expect(sentExplains.at(-1)?.audio_enabled).toBe(false);
  });

  it("persists simplified/ELI5 level across bubble close & reopen on same or new targets, while resetting voice OFF and clearing sticky on More technical/Understand", () => {
    render(<App initialEntered />);

    const pCell = screen.getByText("0.029");
    fireEvent.click(pCell, { ctrlKey: true });
    const req1 = sentExplains[0]!.request_id;

    act(() => {
      useExplainStore.getState().handleServerEvent({
        type: "done",
        request_id: req1,
        source: "local_context_fallback",
        full_text: "Initial explanation.",
        latency_ms: 10,
      });
    });

    // Initial footer: "Did this make sense?"
    expect(screen.getByTestId("explain-footer-prompt")).toHaveTextContent("Did this make sense?");
    expect(screen.queryByTestId("explain-level-badge")).not.toBeInTheDocument();

    // Step 1: Click "I don't understand" -> Plain level
    fireEvent.click(screen.getByRole("button", { name: "I don't understand" }));
    expect(sentExplains[1]?.comprehension_tier).toBe("confused");
    expect(sentExplains[1]?.revision_step).toBe(1);
    expect(screen.getByTestId("explain-footer-prompt")).toHaveTextContent("Explain again?");
    expect(screen.getByTestId("explain-level-badge")).toHaveTextContent("Plain");

    const req2 = sentExplains[1]!.request_id;
    act(() => {
      useExplainStore.getState().handleServerEvent({
        type: "done",
        request_id: req2,
        source: "local_context_fallback",
        full_text: "Plain everyday explanation.",
        latency_ms: 9,
      });
    });

    // Step 2: Click "Simpler" -> ELI5 level, turn Voice ON, then close bubble
    fireEvent.click(screen.getByRole("button", { name: "Simpler" }));
    expect(sentExplains[2]?.comprehension_tier).toBe("confused");
    expect(sentExplains[2]?.refinement_direction).toBe("simpler");
    expect(sentExplains[2]?.revision_step).toBe(2);
    expect(screen.getByTestId("explain-level-badge")).toHaveTextContent("ELI5");

    const req3 = sentExplains[2]!.request_id;
    act(() => {
      useExplainStore.getState().handleServerEvent({
        type: "done",
        request_id: req3,
        source: "local_context_fallback",
        full_text: "Kid-friendly basketball analogy.",
        latency_ms: 8,
      });
    });

    fireEvent.click(screen.getByRole("button", { name: /Read explanation aloud/i }));
    expect(useExplainStore.getState().bubbleVoiceEnabled).toBe(true);

    // Close bubble -> voice resets OFF, saved ELI5 level persists!
    fireEvent.keyDown(document, { key: "Escape" });
    expect(useExplainStore.getState().isOpen).toBe(false);
    expect(useExplainStore.getState().bubbleVoiceEnabled).toBe(false);
    expect(useExplainStore.getState().preferredSimplifiedLevel).toEqual({
      comprehensionTier: "confused",
      refinementDirection: "simpler",
      revisionStep: 2,
    });

    // Reopen on the SAME target -> resumes immediately at ELI5 + "Explain again?" + voice OFF
    fireEvent.click(pCell, { ctrlKey: true });
    expect(sentExplains[3]?.comprehension_tier).toBe("confused");
    expect(sentExplains[3]?.refinement_direction).toBe("simpler");
    expect(sentExplains[3]?.revision_step).toBe(2);
    expect(sentExplains[3]?.audio_enabled).toBe(false);
    expect(screen.getByTestId("explain-footer-prompt")).toHaveTextContent("Explain again?");
    expect(screen.getByTestId("explain-level-badge")).toHaveTextContent("ELI5");
    expect(useExplainStore.getState().bubbleVoiceEnabled).toBe(false);

    // Close and open a DIFFERENT target ("Student's t" checkbox) -> resumes preferred ELI5 level!
    fireEvent.keyDown(document, { key: "Escape" });
    const studentCheckbox = screen.getByRole("checkbox", { name: /Student's t/i });
    fireEvent.click(studentCheckbox, { ctrlKey: true });
    expect(sentExplains[4]?.target.id).toBe("ttest.option.student_t");
    expect(sentExplains[4]?.comprehension_tier).toBe("confused");
    expect(sentExplains[4]?.refinement_direction).toBe("simpler");
    expect(sentExplains[4]?.revision_step).toBe(2);
    expect(screen.getByTestId("explain-level-badge")).toHaveTextContent("ELI5");

    // Step up twice via "More technical" (confused -> partial -> understand) -> clears preferredSimplifiedLevel
    act(() => {
      useExplainStore.getState().handleServerEvent({
        type: "done",
        request_id: sentExplains[4]!.request_id,
        source: "local_context_fallback",
        full_text: "ELI5 switch analogy.",
        latency_ms: 8,
      });
    });

    fireEvent.click(screen.getByRole("button", { name: "More technical" }));
    expect(sentExplains[5]?.comprehension_tier).toBe("partial");
    expect(sentExplains[5]?.refinement_direction).toBe("technical");
    act(() => {
      useExplainStore.getState().handleServerEvent({
        type: "done",
        request_id: sentExplains[5]!.request_id,
        source: "local_context_fallback",
        full_text: "Standard statistical note.",
        latency_ms: 8,
      });
    });

    fireEvent.click(screen.getByRole("button", { name: "More technical" }));
    expect(sentExplains[6]?.comprehension_tier).toBe("understand");
    expect(sentExplains[6]?.refinement_direction).toBe("technical");
    expect(useExplainStore.getState().preferredSimplifiedLevel).toBeNull();
    expect(screen.getByTestId("explain-level-badge")).toHaveTextContent("Technical");
  });

  it("explains arbitrary UI text when dataset is unloaded and masks raw dataset preview cells", () => {
    render(<App initialEntered />);

    const secretCell = screen.getByText("S01_RAW_SECRET");
    fireEvent.click(secretCell, { ctrlKey: true });
    expect(sentExplains).toHaveLength(1);
    const cellPayload = sentExplains[0]!;
    expect(cellPayload.target.id).toBe("dataset.column.student_id");
    expect(cellPayload.target.kind).toBe("ui_text");
    expect(cellPayload.target.label).toBe("Column student_id (categorical)");
    expect(JSON.stringify(cellPayload)).not.toContain("S01_RAW_SECRET");
    expect(JSON.stringify(cellPayload)).not.toContain("91.4");

    fireEvent.pointerDown(document.body);
    expect(screen.queryByTestId("explain-bubble")).not.toBeInTheDocument();

    act(() => {
      useWorkspaceStore.getState().clearDataset();
    });

    const titleHeading = screen.getByRole("heading", { name: "JamovAI" });
    fireEvent.click(titleHeading, { ctrlKey: true });
    expect(screen.getByTestId("explain-bubble")).toBeInTheDocument();
    expect(titleHeading.getAttribute("data-explain-active")).toBe("true");
    expect(titleHeading.classList.contains("explain-active-target")).toBe(true);
    expect(sentExplains).toHaveLength(2);
    const emptyCtxPayload = sentExplains[1]!;
    expect(emptyCtxPayload.target.kind).toBe("ui_text");
    expect(emptyCtxPayload.target.label).toBe("JamovAI");
    expect(emptyCtxPayload.dataset_loaded).toBe(false);
    expect(emptyCtxPayload.analysis).toBeUndefined();
    expect(emptyCtxPayload.diagnostics).toBeUndefined();
    expect(emptyCtxPayload.results_summary).toBeUndefined();
  });
});
