import { act, fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from "vitest";
import { App } from "../src/App";
import type { ExplainTransport } from "../src/api/explainSocket";
import type { WebAudioPlayerLike } from "../src/audio/webAudioPlayer";
import { SettingsModal } from "../src/components/SettingsModal";
import {
  setAudioPlayerForTests,
  setExplainTransportForTests,
  useExplainStore,
} from "../src/store/explainStore";
import { UI_PREFS_STORAGE_KEY, useUiPrefsStore } from "../src/store/uiPrefsStore";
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
  compute_ms: 1.5,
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

describe("S4.2.a Bilingual EN/ID Foundation", () => {
  let sentExplains: ExplainContextPayload[];
  let sentSpeaks: { requestId: string; text: string; language?: string }[];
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

    const transport: ExplainTransport = {
      sendExplain: (payload) => sentExplains.push(payload),
      sendSpeakText: (requestId, text, language) =>
        sentSpeaks.push({ requestId, text, language }),
      sendCancel: (reqId) => cancelSpy(reqId),
      disconnect: vi.fn(),
    };
    setExplainTransportForTests(transport);
    setAudioPlayerForTests(mockPlayer as unknown as WebAudioPlayerLike);
    vi.spyOn(useWorkspaceStore.getState(), "initialize").mockResolvedValue();
    vi.spyOn(useWorkspaceStore.getState(), "runAnalysis").mockResolvedValue();
  });

  afterEach(() => {
    setExplainTransportForTests(null);
    setAudioPlayerForTests(null);
    vi.restoreAllMocks();
  });

  it("places LanguageToggle left of Display and Settings, persists EN/ID, translates chrome, and blocks Ctrl/Cmd+Click toggle", async () => {
    const user = userEvent.setup();
    render(<App />);

    const landingToggle = screen.getByTestId("language-toggle");
    const displayBtn = screen.getByRole("button", { name: "Display" });
    expect(
      Boolean(
        landingToggle.compareDocumentPosition(displayBtn) & Node.DOCUMENT_POSITION_FOLLOWING,
      ),
    ).toBe(true);
    expect(document.documentElement.lang).toBe("en");

    // Ctrl+Click / Cmd+Click must NOT toggle language
    fireEvent.click(landingToggle, { ctrlKey: true });
    expect(useUiPrefsStore.getState().language).toBe("en");
    fireEvent.click(landingToggle, { metaKey: true });
    expect(useUiPrefsStore.getState().language).toBe("en");

    await user.click(landingToggle);
    expect(useUiPrefsStore.getState().language).toBe("id");
    expect(document.documentElement.lang).toBe("id");
    expect(document.documentElement.getAttribute("data-language")).toBe("id");
    expect(
      JSON.parse(window.localStorage.getItem(UI_PREFS_STORAGE_KEY) ?? "{}").language,
    ).toBe("id");

    expect(screen.getByRole("button", { name: "Tampilan" })).toBeInTheDocument();
    expect(screen.getByTestId("landing-try-button")).toHaveAccessibleName("Coba");
    expect(screen.getByText(/Klik statistik mana saja\./i)).toBeInTheDocument();

    await user.click(screen.getByTestId("landing-try-button"));

    const topToggle = screen.getByTestId("language-toggle");
    const settingsBtn = screen.getByRole("button", { name: "Pengaturan" });
    expect(
      Boolean(
        topToggle.compareDocumentPosition(settingsBtn) & Node.DOCUMENT_POSITION_FOLLOWING,
      ),
    ).toBe(true);
    expect(screen.getByRole("button", { name: "Beranda" })).toBeInTheDocument();
    expect(screen.getByText("Belum ada dataset")).toBeInTheDocument();
    expect(screen.getByRole("navigation", { name: "Analisis" })).toBeInTheDocument();
    expect(screen.getByTestId("analysis-independent_ttest")).toHaveTextContent(
      "Sampel Independen",
    );
    expect(screen.getByTestId("sidebar-toggle-button")).toHaveTextContent(
      "Sembunyikan Kontrol",
    );
  });

  it("mirrors Language selection in SettingsModal and restores EN on Reset defaults", async () => {
    const user = userEvent.setup();
    useWorkspaceStore.setState({ isSettingsOpen: true });
    render(<SettingsModal />);

    await user.click(screen.getByRole("button", { name: "Bahasa Indonesia" }));
    expect(useUiPrefsStore.getState().language).toBe("id");
    expect(document.documentElement.lang).toBe("id");
    expect(screen.getByRole("heading", { name: "Pengaturan Tampilan" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Selesai" })).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /Atur ulang/i }));
    expect(useUiPrefsStore.getState().language).toBe("en");
    expect(document.documentElement.lang).toBe("en");
    expect(screen.getByRole("heading", { name: "Display Settings" })).toBeInTheDocument();
  });

  it("auto re-explains open ExplainBubble on EN/ID toggle, preserves ELI5 depth, shows ID offline note, and passes language to voice", async () => {
    const user = userEvent.setup();
    useWorkspaceStore.setState({
      activeDatasetId: "study_scores",
      result: SAMPLE_RESULT,
    });
    render(<App initialEntered />);

    const pCell = screen.getByText("0.029");
    fireEvent.click(pCell, { ctrlKey: true });
    expect(sentExplains).toHaveLength(1);
    expect(sentExplains[0]?.language).toBe("en");

    act(() => {
      useExplainStore.getState().handleServerEvent({
        type: "done",
        request_id: sentExplains[0]!.request_id,
        source: "local_context_fallback",
        full_text: "Initial English fallback.",
        latency_ms: 8,
      });
    });
    expect(screen.queryByTestId("explain-offline-lang-note")).not.toBeInTheDocument();

    // Step down to ELI5 (confused + simpler, step 2)
    fireEvent.click(screen.getByRole("button", { name: "I don't understand" }));
    act(() => {
      useExplainStore.getState().handleServerEvent({
        type: "done",
        request_id: sentExplains[1]!.request_id,
        source: "llm_stream",
        full_text: "Plain English text.",
        latency_ms: 8,
      });
    });
    fireEvent.click(screen.getByRole("button", { name: "Simpler" }));
    act(() => {
      useExplainStore.getState().handleServerEvent({
        type: "done",
        request_id: sentExplains[2]!.request_id,
        source: "llm_stream",
        full_text: "ELI5 English analogy.",
        latency_ms: 8,
      });
    });

    // Enable voice, then toggle EN -> ID via TopBar toggle
    fireEvent.click(screen.getByRole("button", { name: /Read explanation aloud/i }));
    expect(useExplainStore.getState().bubbleVoiceEnabled).toBe(true);

    const toggleIcon = screen.getByTestId("language-toggle").querySelector("svg");
    expect(toggleIcon).not.toBeNull();
    await user.click(toggleIcon!);
    expect(useExplainStore.getState().isOpen).toBe(true);
    expect(screen.getByTestId("explain-bubble")).toBeInTheDocument();
    expect(cancelSpy).toHaveBeenCalled();
    expect(mockPlayer.stopAll).toHaveBeenCalled();
    expect(useExplainStore.getState().bubbleVoiceEnabled).toBe(false);
    expect(sentExplains).toHaveLength(4);

    const reexplain = sentExplains[3]!;
    expect(reexplain.language).toBe("id");
    expect(reexplain.previous_explanation).toBeNull();
    expect(reexplain.comprehension_tier).toBe("confused");
    expect(reexplain.refinement_direction).toBe("simpler");
    expect(reexplain.revision_step).toBe(2);
    expect(reexplain.audio_enabled).toBe(false);
    expect(screen.getByTestId("explain-level-badge")).toHaveTextContent("ELI5");
    expect(screen.getByTestId("explain-footer-prompt")).toHaveTextContent("Jelaskan lagi?");

    // Offline fallback in ID mode shows subtle Indonesian note
    act(() => {
      useExplainStore.getState().handleServerEvent({
        type: "done",
        request_id: reexplain.request_id,
        source: "local_context_fallback",
        full_text: "English fallback summary.",
        latency_ms: 7,
      });
    });
    expect(screen.getByTestId("explain-offline-lang-note")).toBeInTheDocument();

    // Clicking Voice in ID mode passes language="id" and surfaces Kokoro unavailable notice
    fireEvent.click(screen.getByRole("button", { name: "Bacakan penjelasan" }));
    expect(sentSpeaks.at(-1)?.language).toBe("id");
    act(() => {
      useExplainStore.getState().handleServerEvent({
        type: "audio_status",
        request_id: sentSpeaks.at(-1)!.requestId,
        provider: "kokoro",
        status: "unavailable",
        message: "Suara lokal Kokoro hanya mendukung bahasa Inggris.",
      });
    });
    expect(
      screen.getByText("Suara lokal Kokoro hanya mendukung bahasa Inggris."),
    ).toBeInTheDocument();

    // Finish tts_only request, then refine via "Lebih sederhana" -> llm_stream hides offline note
    act(() => {
      useExplainStore.getState().handleServerEvent({
        type: "done",
        request_id: sentSpeaks.at(-1)!.requestId,
        source: "tts_only",
        full_text: "English fallback summary.",
        latency_ms: 4,
      });
    });
    expect(screen.getByTestId("explain-offline-lang-note")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Lebih sederhana" }));
    expect(sentExplains).toHaveLength(5);
    act(() => {
      useExplainStore.getState().handleServerEvent({
        type: "done",
        request_id: sentExplains[4]!.request_id,
        source: "llm_stream",
        full_text: "Penjelasan dalam Bahasa Indonesia.",
        latency_ms: 12,
      });
    });
    expect(screen.queryByTestId("explain-offline-lang-note")).not.toBeInTheDocument();

    await user.click(within(screen.getByTestId("language-toggle")).getByText("EN"));
    expect(useExplainStore.getState().isOpen).toBe(true);
    expect(screen.getByTestId("explain-bubble")).toBeInTheDocument();
    expect(sentExplains).toHaveLength(6);
    expect(sentExplains[5]?.language).toBe("en");
    expect(sentExplains[5]?.previous_explanation).toBeNull();

    await user.click(screen.getByRole("heading", { name: "JamovAI" }));
    expect(useExplainStore.getState().isOpen).toBe(false);
    expect(screen.queryByTestId("explain-bubble")).not.toBeInTheDocument();
  });
});
