import { render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  ExplainSocketClient,
  type ExplainTransport,
  MAX_RECONNECT_ATTEMPTS,
} from "../src/api/explainSocket";
import type { WebAudioPlayerLike } from "../src/audio/webAudioPlayer";
import { ResultsPane } from "../src/components/ResultsPane";
import {
  setAudioPlayerForTests,
  setExplainTransportForTests,
  useExplainStore,
} from "../src/store/explainStore";
import { useWorkspaceStore } from "../src/store/workspaceStore";
import type { IndependentTTestResponse } from "../src/types/api";
import type { ExplainContextPayload, ExplainServerEvent } from "../src/types/explain";

const PAYLOAD_1: ExplainContextPayload = {
  request_id: "exp_b1_1",
  mode: "spoken_concise",
  user_level: "beginner",
  target: {
    id: "ttest.results.student.p",
    kind: "table_cell",
    label: "Student's t p-value",
    value: 0.029,
    parent_component: "Results Table",
  },
};

describe("Slice 1.5 frontend regressions (B1 stale-frame/reconnect, N2 Shapiro highlight, N4 dataset race)", () => {
  beforeEach(() => {
    useWorkspaceStore.getState().resetForTests();
    useExplainStore.getState().resetForTests();
  });

  afterEach(() => {
    setExplainTransportForTests(null);
    setAudioPlayerForTests(null);
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it("B1 store: drops late text_delta, clause_ready, audio_chunk, and done frames after cancelExplain()", () => {
    const transport: ExplainTransport = {
      sendExplain: vi.fn(),
      sendCancel: vi.fn(),
      disconnect: vi.fn(),
    };
    const mockPlayer = {
      prepareForRequest: vi.fn(),
      enqueuePcm16: vi.fn().mockReturnValue(true),
      stopAll: vi.fn(),
      setMuted: vi.fn(),
      getActiveNodeCount: vi.fn().mockReturnValue(0),
    };
    setExplainTransportForTests(transport);
    setAudioPlayerForTests(mockPlayer as unknown as WebAudioPlayerLike);

    useExplainStore.getState().requestExplain(PAYLOAD_1);
    useExplainStore.getState().handleServerEvent({
      type: "text_delta",
      request_id: "exp_b1_1",
      delta: "Partial text ",
    });

    // User clicks Stop -> activeRequestId becomes null, status becomes cancelled
    useExplainStore.getState().cancelExplain();
    expect(useExplainStore.getState().status).toBe("cancelled");
    expect(useExplainStore.getState().activeRequestId).toBeNull();

    // Late in-flight frames from the cancelled request arrive over WS
    useExplainStore.getState().handleServerEvent({
      type: "text_delta",
      request_id: "exp_b1_1",
      delta: "RESURRECTED!",
    });
    useExplainStore.getState().handleServerEvent({
      type: "clause_ready",
      request_id: "exp_b1_1",
      clause_index: 0,
      text: "RESURRECTED!",
    });
    useExplainStore.getState().handleServerEvent({
      type: "audio_chunk",
      request_id: "exp_b1_1",
      clause_index: 0,
      chunk_index: 0,
      sample_rate: 24000,
      encoding: "pcm_s16le",
      data_b64: "AAAA",
    });
    useExplainStore.getState().handleServerEvent({
      type: "done",
      request_id: "exp_b1_1",
      source: "llm_stream",
      full_text: "Partial text RESURRECTED!",
      latency_ms: 42,
    });

    const state = useExplainStore.getState();
    expect(state.status).toBe("cancelled");
    expect(state.streamText).toBe("Partial text ");
    expect(state.clauses).toEqual([]);
    expect(mockPlayer.enqueuePcm16).not.toHaveBeenCalled();
  });

  it("B1 socket: drops stale frames after cancel, clears pending on error, and caps reconnects", () => {
    vi.useFakeTimers();

    class FakeWebSocket {
      static CONNECTING = 0;
      static OPEN = 1;
      static CLOSING = 2;
      static CLOSED = 3;
      static instances: FakeWebSocket[] = [];

      readyState = FakeWebSocket.CONNECTING;
      sent: string[] = [];
      onopen: (() => void) | null = null;
      onmessage: ((e: MessageEvent) => void) | null = null;
      onerror: (() => void) | null = null;
      onclose: (() => void) | null = null;

      constructor(public url: string) {
        FakeWebSocket.instances.push(this);
      }

      send(data: string) {
        this.sent.push(data);
      }

      close() {
        this.readyState = FakeWebSocket.CLOSED;
      }
    }

    vi.stubGlobal("WebSocket", FakeWebSocket);

    const events: ExplainServerEvent[] = [];
    const client = new ExplainSocketClient((ev) => events.push(ev), "ws://127.0.0.1:8000/ws/explain");

    // 1. Open, send request, cancel, then receive stale frame -> MUST be dropped
    client.sendExplain(PAYLOAD_1);
    const ws1 = FakeWebSocket.instances[0]!;
    ws1.readyState = FakeWebSocket.OPEN;
    ws1.onopen?.();
    client.sendCancel("exp_b1_1");
    ws1.onmessage?.(
      new MessageEvent("message", {
        data: JSON.stringify({ type: "text_delta", request_id: "exp_b1_1", delta: "stale" }),
      }),
    );
    expect(events).toHaveLength(0);

    // 2. Error while connecting clears pendingFrame so onclose does NOT reconnect/replay
    client.disconnect();
    FakeWebSocket.instances = [];
    client.sendExplain({ ...PAYLOAD_1, request_id: "exp_err" });
    const wsErr = FakeWebSocket.instances[0]!;
    wsErr.onerror?.();
    wsErr.onclose?.();
    vi.advanceTimersByTime(10000);
    expect(FakeWebSocket.instances).toHaveLength(1);
    expect(events.at(-1)?.type).toBe("error");

    // 3. Repeated clean closes without onerror cap reconnect attempts at MAX_RECONNECT_ATTEMPTS
    events.length = 0;
    FakeWebSocket.instances = [];
    client.sendExplain({ ...PAYLOAD_1, request_id: "exp_retry_cap" });
    for (let i = 0; i < MAX_RECONNECT_ATTEMPTS + 3; i += 1) {
      const current = FakeWebSocket.instances.at(-1)!;
      current.onclose?.();
      vi.advanceTimersByTime(5000);
    }
    expect(FakeWebSocket.instances).toHaveLength(1 + MAX_RECONNECT_ATTEMPTS);
    expect(events.some((e) => e.type === "error" && e.request_id === "exp_retry_cap")).toBe(true);
    client.disconnect();
  });

  it("N2: highlights only the clicked per-group Shapiro-Wilk cell, not Pooled Residuals", () => {
    const sample: IndependentTTestResponse = {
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
      ttest_rows: [],
      assumptions: {
        levene: null,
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
      descriptives: [],
      diagnostics: {
        levene_p: null,
        equal_variance_violated: null,
        shapiro_p_min: 0.3672,
        normality_violated: false,
        recommended_test: null,
      },
      boxplot_groups: null,
      python_syntax: "",
      compute_ms: 1.0,
    };

    useWorkspaceStore.setState({ result: sample });
    useExplainStore.setState({
      activeTarget: {
        id: "ttest.assumptions.shapiro.p",
        kind: "table_cell",
        label: "Shapiro-Wilk p-value (Crammed)",
        value: 0.3672,
        parent_component: "Normality Test Table",
      },
    });

    const { container } = render(<ResultsPane />);
    const pooled = container.querySelector(
      '[data-explain-label="Shapiro-Wilk p-value (Pooled Residuals)"]',
    );
    const crammed = container.querySelector(
      '[data-explain-label="Shapiro-Wilk p-value (Crammed)"]',
    );
    const spaced = container.querySelector(
      '[data-explain-label="Shapiro-Wilk p-value (Spaced)"]',
    );

    expect(pooled?.getAttribute("data-explain-active")).toBeNull();
    expect(crammed?.getAttribute("data-explain-active")).toBe("true");
    expect(spaced?.getAttribute("data-explain-active")).toBeNull();
  });

  it("N4: selectDataset aborts stale preview requests on rapid dataset switching", async () => {
    const signals: AbortSignal[] = [];
    let resolveB!: (resp: Response) => void;

    vi.spyOn(useWorkspaceStore.getState(), "runAnalysis").mockResolvedValue();

    const fetchMock = vi.fn().mockImplementation((url: string, init?: RequestInit) => {
      if (init?.signal) {
        signals.push(init.signal);
      }
      if (url.includes("ds_a")) {
        return new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener("abort", () => {
            reject(new DOMException("Aborted", "AbortError"));
          });
        });
      }
      return new Promise<Response>((resolve) => {
        resolveB = resolve;
      });
    });

    vi.stubGlobal("fetch", fetchMock);

    const pA = useWorkspaceStore.getState().selectDataset("ds_a");
    const pB = useWorkspaceStore.getState().selectDataset("ds_b");

    expect(signals).toHaveLength(2);
    expect(signals[0]?.aborted).toBe(true);
    expect(signals[1]?.aborted).toBe(false);

    resolveB(
      new Response(
        JSON.stringify({
          dataset: {
            id: "ds_b",
            name: "b.csv",
            row_count: 10,
            columns: [
              { name: "g", kind: "categorical", unique_count: 2, missing_count: 0 },
              { name: "y", kind: "numeric", unique_count: 10, missing_count: 0 },
            ],
          },
          rows: [{ g: "X", y: 1 }],
          preview_limit: 15,
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      ),
    );

    await Promise.all([pA, pB]);
    expect(useWorkspaceStore.getState().activeDatasetId).toBe("ds_b");
  });
});
