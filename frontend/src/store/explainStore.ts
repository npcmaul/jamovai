import { create } from "zustand";
import { ExplainSocketClient, type ExplainTransport } from "../api/explainSocket";
import { WebAudioStreamPlayer, type WebAudioPlayerLike } from "../audio/webAudioPlayer";
import {
  assembleExplainPayload,
  createExplainRequestId,
  createSpeakRequestId,
  readFocusPair,
} from "../explain/contextAssembler";
import type { AnalysisId } from "../types/api";
import type {
  ComprehensionTier,
  ExplainAudioStatus,
  ExplainContextPayload,
  ExplainErrorCode,
  ExplainServerEvent,
  ExplainSource,
  ExplainTarget,
  RefinementDirection,
} from "../types/explain";
import { type UiLanguage, useUiPrefsStore } from "./uiPrefsStore";
import { useWorkspaceStore } from "./workspaceStore";

export type ExplainStatus = "idle" | "streaming" | "done" | "error" | "cancelled";

export interface SavedExplanationLevel {
  comprehensionTier: ComprehensionTier;
  refinementDirection: RefinementDirection;
  revisionStep: number;
}

export interface ExplainState {
  isOpen: boolean;
  status: ExplainStatus;
  activeRequestId: string | null;
  activeTarget: ExplainTarget | null;
  anchorElement: Element | null;
  anchorRect: DOMRect | null;
  lastPayload: ExplainContextPayload | null;
  comprehensionTier: ComprehensionTier;
  hasSelectedComprehension: boolean;
  refinementDirection: RefinementDirection;
  revisionStep: number;
  source: ExplainSource | null;
  streamText: string;
  clauses: string[];
  latencyMs: number | null;
  errorCode: ExplainErrorCode | null;
  errorMessage: string | null;

  /** Session-scoped sticky explanation levels preserved across bubble close/reopen. */
  savedTargetLevels: Record<string, SavedExplanationLevel>;
  preferredSimplifiedLevel: SavedExplanationLevel | null;

  /** Per-bubble voice state — strictly non-persistent (always resets to false on close/reopen). */
  bubbleVoiceEnabled: boolean;
  isSpeaking: boolean;
  audioStatus: ExplainAudioStatus;
  audioProvider: string | null;
  ttfaMs: number | null;
  audioNotice: string | null;

  openAndExplain: (payload: ExplainContextPayload, anchorElement?: Element | null) => void;
  requestExplain: (payload: ExplainContextPayload) => void;
  toggleBubbleVoice: () => void;
  refineExplanation: (tier: Exclude<ComprehensionTier, "initial">) => void;
  explainAgain: (direction: Exclude<RefinementDirection, "none">) => void;
  reexplainForLanguage: (language: UiLanguage) => void;
  closeBubble: () => void;
  cancelExplain: () => void;
  handleServerEvent: (event: ExplainServerEvent) => void;
  resetForTests: () => void;
}

let transport: ExplainTransport | null = null;
let audioPlayer: WebAudioPlayerLike | null = null;
let imperativelyHighlightedEl: Element | null = null;

function clearImperativeHighlight(): void {
  if (imperativelyHighlightedEl) {
    imperativelyHighlightedEl.removeAttribute("data-explain-active");
    imperativelyHighlightedEl.classList.remove("explain-active-target");
    imperativelyHighlightedEl = null;
  }
}

function applyImperativeHighlight(anchor: Element | null | undefined): void {
  clearImperativeHighlight();
  if (!anchor) {
    return;
  }
  if (!anchor.hasAttribute("data-explain-id")) {
    anchor.setAttribute("data-explain-active", "true");
    anchor.classList.add("explain-active-target");
    imperativelyHighlightedEl = anchor;
  }
}

function safeBoundingRect(el: Element | null | undefined): DOMRect | null {
  if (!el || typeof el.getBoundingClientRect !== "function") {
    return null;
  }
  return el.getBoundingClientRect();
}

function mapNextTier(
  current: ComprehensionTier,
  direction: Exclude<RefinementDirection, "none">,
): ComprehensionTier {
  if (direction === "simpler") {
    if (current === "understand") return "partial";
    if (current === "partial") return "confused";
    if (current === "confused") return "confused";
    return "partial";
  }
  if (current === "confused") return "partial";
  if (current === "partial") return "understand";
  return "understand";
}

function getTransport(onEvent: (event: ExplainServerEvent) => void): ExplainTransport {
  if (!transport) {
    transport = new ExplainSocketClient(onEvent);
  }
  return transport;
}

function getAudioPlayer(onPlaybackChange: (isSpeaking: boolean) => void): WebAudioPlayerLike {
  if (!audioPlayer) {
    audioPlayer = new WebAudioStreamPlayer({ onPlaybackStateChange: onPlaybackChange });
  }
  return audioPlayer;
}

export function setExplainTransportForTests(custom: ExplainTransport | null): void {
  if (transport) {
    transport.disconnect();
  }
  transport = custom;
}

export function setAudioPlayerForTests(custom: WebAudioPlayerLike | null): void {
  if (audioPlayer) {
    audioPlayer.stopAll();
  }
  audioPlayer = custom;
}

function buildFollowUpPayload(
  state: Pick<ExplainState, "activeTarget" | "anchorElement" | "lastPayload" | "bubbleVoiceEnabled" | "streamText">,
  nextReqId: string,
  tier: Exclude<ComprehensionTier, "initial"> | ComprehensionTier,
  direction: RefinementDirection,
  step: number,
  overrides?: { language?: UiLanguage; previousExplanation?: string | null },
): ExplainContextPayload | null {
  if (!state.activeTarget) {
    return null;
  }
  const wsState = useWorkspaceStore.getState();
  const targetAnalysis: AnalysisId = state.activeTarget.id.startsWith("descriptives.")
    ? "descriptives"
    : state.activeTarget.id.startsWith("anova.")
      ? "one_way_anova"
      : state.activeTarget.id.startsWith("paired.")
        ? "paired_ttest"
        : state.activeTarget.id.startsWith("one_sample.")
          ? "one_sample_ttest"
          : state.activeTarget.id.startsWith("correlation.")
            ? "correlation_matrix"
            : state.activeTarget.id.startsWith("chi_square.")
              ? "chi_square"
              : state.activeTarget.id.startsWith("ttest.")
                ? "independent_ttest"
                : wsState.activeAnalysis;
  const focusVariable =
    state.anchorElement
      ?.closest("[data-explain-variable]")
      ?.getAttribute("data-explain-variable")
      ?.trim() ||
    (state.lastPayload?.analysis?.test_id === "descriptives"
      ? state.lastPayload.analysis.dependent_var
      : undefined);
  const focusPair: readonly [string, string] | undefined =
    readFocusPair(state.anchorElement) ??
    (state.lastPayload?.analysis?.test_id === "correlation_matrix" &&
    state.lastPayload.analysis.grouping_var
      ? [state.lastPayload.analysis.dependent_var, state.lastPayload.analysis.grouping_var]
      : state.lastPayload?.analysis?.test_id === "chi_square" &&
          state.lastPayload.results_summary?.chi_cell_row &&
          state.lastPayload.results_summary?.chi_cell_col
        ? [
            state.lastPayload.results_summary.chi_cell_row,
            state.lastPayload.results_summary.chi_cell_col,
          ]
        : undefined);

  return assembleExplainPayload(
    state.activeTarget,
    {
      activeDatasetId: wsState.activeDatasetId,
      result: wsState.result,
      options: wsState.options,
      activeAnalysis: targetAnalysis,
      descriptivesResult: wsState.descriptivesResult,
      anovaResult: wsState.anovaResult,
      pairedResult: wsState.pairedResult,
      oneSampleResult: wsState.oneSampleResult,
      correlationResult: wsState.correlationResult,
      chiSquareResult: wsState.chiSquareResult,
    },
    {
      requestId: nextReqId,
      mode: state.lastPayload?.mode ?? "spoken_concise",
      userLevel: state.lastPayload?.user_level ?? "beginner",
      language: overrides?.language ?? useUiPrefsStore.getState().language,
      audioEnabled: state.bubbleVoiceEnabled,
      comprehensionTier: tier,
      refinementDirection: direction,
      revisionStep: step,
      previousExplanation:
        overrides && "previousExplanation" in overrides
          ? overrides.previousExplanation
          : state.streamText.trim() || null,
      focusVariable,
      focusPair,
    },
  );
}

const initialActiveBubbleState = {
  isOpen: false,
  status: "idle" as ExplainStatus,
  activeRequestId: null as string | null,
  activeTarget: null as ExplainTarget | null,
  anchorElement: null as Element | null,
  anchorRect: null as DOMRect | null,
  lastPayload: null as ExplainContextPayload | null,
  comprehensionTier: "initial" as ComprehensionTier,
  hasSelectedComprehension: false,
  refinementDirection: "none" as RefinementDirection,
  revisionStep: 0,
  source: null as ExplainSource | null,
  streamText: "",
  clauses: [] as string[],
  latencyMs: null as number | null,
  errorCode: null as ExplainErrorCode | null,
  errorMessage: null as string | null,
  bubbleVoiceEnabled: false,
  isSpeaking: false,
  audioStatus: "idle" as ExplainAudioStatus,
  audioProvider: null as string | null,
  ttfaMs: null as number | null,
  audioNotice: null as string | null,
};

const initialExplainState = {
  ...initialActiveBubbleState,
  savedTargetLevels: {} as Record<string, SavedExplanationLevel>,
  preferredSimplifiedLevel: null as SavedExplanationLevel | null,
};

export const useExplainStore = create<ExplainState>((set, get) => ({
  ...initialExplainState,

  openAndExplain: (payload: ExplainContextPayload, anchorElement?: Element | null) => {
    const state = get();
    const prevReqId = state.activeRequestId;
    if (audioPlayer) {
      audioPlayer.stopAll();
      audioPlayer.setMuted(true);
    }
    if (transport && prevReqId) {
      transport.sendCancel(prevReqId);
    }

    const anchor = anchorElement ?? null;
    applyImperativeHighlight(anchor);

    const isFreshInitial =
      !payload.comprehension_tier || payload.comprehension_tier === "initial";
    const resumed = isFreshInitial
      ? (state.savedTargetLevels[payload.target.id] ?? state.preferredSimplifiedLevel)
      : null;

    const effectiveTier: ComprehensionTier = resumed
      ? resumed.comprehensionTier
      : (payload.comprehension_tier ?? "initial");
    const effectiveDirection: RefinementDirection = resumed
      ? resumed.refinementDirection
      : (payload.refinement_direction ?? "none");
    const effectiveStep: number = resumed
      ? resumed.revisionStep
      : (payload.revision_step ?? 0);

    const outboundPayload: ExplainContextPayload = {
      ...payload,
      language: payload.language ?? useUiPrefsStore.getState().language,
      audio_enabled: false,
      comprehension_tier: effectiveTier,
      refinement_direction: effectiveDirection,
      revision_step: effectiveStep,
    };

    set({
      isOpen: true,
      status: "streaming",
      activeRequestId: outboundPayload.request_id,
      activeTarget: outboundPayload.target,
      anchorElement: anchor,
      anchorRect: safeBoundingRect(anchor),
      lastPayload: outboundPayload,
      comprehensionTier: effectiveTier,
      hasSelectedComprehension: resumed !== null,
      refinementDirection: effectiveDirection,
      revisionStep: effectiveStep,
      source: null,
      streamText: "",
      clauses: [],
      latencyMs: null,
      errorCode: null,
      errorMessage: null,
      bubbleVoiceEnabled: false,
      isSpeaking: false,
      audioStatus: "muted",
      audioProvider: null,
      ttfaMs: null,
      audioNotice: null,
    });

    const client = getTransport((event) => get().handleServerEvent(event));
    client.sendExplain(outboundPayload);
  },

  requestExplain: (payload: ExplainContextPayload) => {
    get().openAndExplain(payload, null);
  },

  toggleBubbleVoice: () => {
    const state = get();
    if (!state.isOpen) {
      return;
    }

    const player = getAudioPlayer((speaking) => set({ isSpeaking: speaking }));

    if (state.bubbleVoiceEnabled) {
      player.stopAll();
      player.setMuted(true);
      const reqId = state.activeRequestId;
      if (transport && reqId && reqId.startsWith("spk_")) {
        transport.sendCancel(reqId);
      }
      set({
        bubbleVoiceEnabled: false,
        isSpeaking: false,
        audioStatus: "muted",
        audioNotice: null,
        activeRequestId: reqId && reqId.startsWith("spk_") ? null : state.activeRequestId,
      });
      return;
    }

    const textToSpeak = state.streamText.trim();
    const language = useUiPrefsStore.getState().language;
    const client = getTransport((event) => get().handleServerEvent(event));

    if (textToSpeak.length > 0 && state.status !== "streaming") {
      const speakReqId = createSpeakRequestId();
      player.setMuted(false);
      player.prepareForRequest(speakReqId);

      set({
        bubbleVoiceEnabled: true,
        activeRequestId: speakReqId,
        audioStatus: "streaming",
        audioNotice: null,
      });

      if (client.sendSpeakText) {
        client.sendSpeakText(speakReqId, textToSpeak, language);
      } else if (state.lastPayload) {
        client.sendExplain({
          ...state.lastPayload,
          request_id: speakReqId,
          language,
          audio_enabled: true,
        });
      }
      return;
    }

    if (state.lastPayload) {
      const nextReqId = createExplainRequestId();
      player.setMuted(false);
      player.prepareForRequest(nextReqId);
      const outbound: ExplainContextPayload = {
        ...state.lastPayload,
        request_id: nextReqId,
        language,
        audio_enabled: true,
      };
      set({
        bubbleVoiceEnabled: true,
        activeRequestId: nextReqId,
        lastPayload: outbound,
        status: "streaming",
        streamText: "",
        clauses: [],
        audioStatus: "streaming",
        audioNotice: null,
      });
      client.sendExplain(outbound);
    }
  },

  refineExplanation: (tier: Exclude<ComprehensionTier, "initial">) => {
    const state = get();
    if (!state.isOpen || !state.activeTarget) {
      return;
    }

    const prevReqId = state.activeRequestId;
    const player = getAudioPlayer((speaking) => set({ isSpeaking: speaking }));
    const nextReqId = createExplainRequestId();

    if (state.bubbleVoiceEnabled) {
      player.setMuted(false);
      player.prepareForRequest(nextReqId);
    } else {
      player.stopAll();
      player.setMuted(true);
    }

    if (transport && prevReqId) {
      transport.sendCancel(prevReqId);
    }

    const refinedPayload = buildFollowUpPayload(state, nextReqId, tier, "none", 1);
    if (!refinedPayload) {
      return;
    }

    const savedLevel: SavedExplanationLevel = {
      comprehensionTier: tier,
      refinementDirection: "none",
      revisionStep: 1,
    };

    set({
      isOpen: true,
      status: "streaming",
      activeRequestId: nextReqId,
      lastPayload: refinedPayload,
      comprehensionTier: tier,
      hasSelectedComprehension: true,
      refinementDirection: "none",
      revisionStep: 1,
      savedTargetLevels: {
        ...state.savedTargetLevels,
        [state.activeTarget.id]: savedLevel,
      },
      preferredSimplifiedLevel:
        tier === "confused" || tier === "partial" ? savedLevel : null,
      streamText: "",
      clauses: [],
      latencyMs: null,
      errorCode: null,
      errorMessage: null,
      isSpeaking: false,
      audioStatus: state.bubbleVoiceEnabled ? "streaming" : "muted",
      audioNotice: null,
    });

    const client = getTransport((event) => get().handleServerEvent(event));
    client.sendExplain(refinedPayload);
  },

  explainAgain: (direction: Exclude<RefinementDirection, "none">) => {
    const state = get();
    if (!state.isOpen || !state.activeTarget) {
      return;
    }

    const prevReqId = state.activeRequestId;
    const player = getAudioPlayer((speaking) => set({ isSpeaking: speaking }));
    const nextReqId = createExplainRequestId();
    const nextStep = Math.min(state.revisionStep + 1, 6);
    const nextTier = mapNextTier(state.comprehensionTier, direction);

    if (state.bubbleVoiceEnabled) {
      player.setMuted(false);
      player.prepareForRequest(nextReqId);
    } else {
      player.stopAll();
      player.setMuted(true);
    }

    if (transport && prevReqId) {
      transport.sendCancel(prevReqId);
    }

    const followUpPayload = buildFollowUpPayload(state, nextReqId, nextTier, direction, nextStep);
    if (!followUpPayload) {
      return;
    }

    const savedLevel: SavedExplanationLevel = {
      comprehensionTier: nextTier,
      refinementDirection: direction,
      revisionStep: nextStep,
    };

    const nextPreferredSimplified =
      direction === "simpler" || nextTier !== "understand"
        ? savedLevel
        : null;

    set({
      isOpen: true,
      status: "streaming",
      activeRequestId: nextReqId,
      lastPayload: followUpPayload,
      comprehensionTier: nextTier,
      hasSelectedComprehension: true,
      refinementDirection: direction,
      revisionStep: nextStep,
      savedTargetLevels: {
        ...state.savedTargetLevels,
        [state.activeTarget.id]: savedLevel,
      },
      preferredSimplifiedLevel: nextPreferredSimplified,
      streamText: "",
      clauses: [],
      latencyMs: null,
      errorCode: null,
      errorMessage: null,
      isSpeaking: false,
      audioStatus: state.bubbleVoiceEnabled ? "streaming" : "muted",
      audioNotice: null,
    });

    const client = getTransport((event) => get().handleServerEvent(event));
    client.sendExplain(followUpPayload);
  },

  reexplainForLanguage: (language: UiLanguage) => {
    const state = get();
    if (!state.isOpen || !state.activeTarget || state.lastPayload?.language === language) {
      return;
    }
    const prevReqId = state.activeRequestId;
    if (audioPlayer) {
      audioPlayer.stopAll();
      audioPlayer.setMuted(true);
    }
    if (transport && prevReqId) {
      transport.sendCancel(prevReqId);
    }
    const nextReqId = createExplainRequestId();
    const nextPayload = buildFollowUpPayload(
      { ...state, bubbleVoiceEnabled: false },
      nextReqId,
      state.comprehensionTier,
      state.refinementDirection,
      state.revisionStep,
      { language, previousExplanation: null },
    );
    if (!nextPayload) {
      return;
    }
    set({
      status: "streaming",
      activeRequestId: nextReqId,
      lastPayload: nextPayload,
      source: null,
      streamText: "",
      clauses: [],
      latencyMs: null,
      errorCode: null,
      errorMessage: null,
      bubbleVoiceEnabled: false,
      isSpeaking: false,
      audioStatus: "muted",
      audioProvider: null,
      ttfaMs: null,
      audioNotice: null,
    });
    const client = getTransport((event) => get().handleServerEvent(event));
    client.sendExplain(nextPayload);
  },

  closeBubble: () => {
    const state = get();
    const reqId = state.activeRequestId;
    if (audioPlayer) {
      audioPlayer.stopAll();
      audioPlayer.setMuted(true);
    }
    if (transport && reqId) {
      transport.sendCancel(reqId);
    }
    clearImperativeHighlight();
    // Preserve savedTargetLevels and preferredSimplifiedLevel across bubble close/reopen,
    // while resetting active bubble state and non-persistent voice state to OFF.
    set({
      ...initialActiveBubbleState,
      clauses: [],
      savedTargetLevels: state.savedTargetLevels,
      preferredSimplifiedLevel: state.preferredSimplifiedLevel,
    });
  },

  cancelExplain: () => {
    const reqId = get().activeRequestId;
    if (audioPlayer) {
      audioPlayer.stopAll();
    }
    if (transport) {
      transport.sendCancel(reqId ?? undefined);
    }
    set((state) => ({
      status: state.status === "streaming" ? "cancelled" : state.status,
      activeRequestId: null,
      isSpeaking: false,
    }));
  },

  handleServerEvent: (event: ExplainServerEvent) => {
    const state = get();
    // Strict B1 guard: reject any frame with a request_id that does not match activeRequestId
    // (including when activeRequestId is null after Stop/cancel or bubble close).
    if (event.request_id && event.request_id !== state.activeRequestId) {
      return;
    }

    switch (event.type) {
      case "explain_start":
        set({
          status: "streaming",
          source: event.source,
          errorCode: null,
          errorMessage: null,
        });
        break;
      case "text_delta":
        set((prev) => ({
          status: "streaming",
          streamText: prev.streamText + event.delta,
        }));
        break;
      case "clause_ready":
        set((prev) => ({
          clauses: [...prev.clauses, event.text],
        }));
        break;
      case "audio_status":
        set({
          audioStatus: event.status,
          audioProvider: event.provider,
          audioNotice: event.status === "unavailable" ? event.message : null,
        });
        break;
      case "audio_chunk": {
        if (!state.bubbleVoiceEnabled) {
          break;
        }
        const player = getAudioPlayer((speaking) => set({ isSpeaking: speaking }));
        player.enqueuePcm16(event.data_b64, event.sample_rate, event.request_id);
        break;
      }
      case "done":
        if (event.source === "tts_only") {
          set((prev) => ({
            status: "done",
            streamText: prev.streamText || event.full_text,
            ttfaMs: event.ttfa_ms ?? prev.ttfaMs,
            activeRequestId: null,
          }));
        } else {
          set((prev) => ({
            status: "done",
            source: event.source,
            streamText: event.full_text || prev.streamText,
            latencyMs: event.latency_ms,
            ttfaMs: event.ttfa_ms ?? null,
            activeRequestId: null,
          }));
        }
        break;
      case "cancelled":
        if (event.request_id === state.activeRequestId) {
          if (audioPlayer) {
            audioPlayer.stopAll();
          }
          set({
            status: "cancelled",
            activeRequestId: null,
            isSpeaking: false,
          });
        }
        break;
      case "error":
        if (audioPlayer) {
          audioPlayer.stopAll();
        }
        set({
          status: "error",
          errorCode: event.code,
          errorMessage: event.message,
          activeRequestId: null,
          isSpeaking: false,
        });
        break;
    }
  },

  resetForTests: () => {
    clearImperativeHighlight();
    if (transport) {
      transport.disconnect();
      transport = null;
    }
    if (audioPlayer) {
      audioPlayer.stopAll();
      audioPlayer = null;
    }
    set({
      ...initialExplainState,
      clauses: [],
      savedTargetLevels: {},
      preferredSimplifiedLevel: null,
    });
  },
}));

useUiPrefsStore.subscribe((next, prev) => {
  if (next.language !== prev.language) {
    useExplainStore.getState().reexplainForLanguage(next.language);
  }
});
