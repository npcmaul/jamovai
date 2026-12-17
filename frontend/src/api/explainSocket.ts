import type { ExplainContextPayload, ExplainLanguage, ExplainServerEvent } from "../types/explain";

export type ExplainEventListener = (event: ExplainServerEvent) => void;

export interface ExplainTransport {
  sendExplain: (payload: ExplainContextPayload) => void;
  sendSpeakText?: (requestId: string, text: string, language?: ExplainLanguage) => void;
  sendCancel: (requestId?: string) => void;
  disconnect: () => void;
}

export const MAX_RECONNECT_ATTEMPTS = 5;

function buildDefaultWsUrl(): string {
  if (typeof window === "undefined") {
    return "ws://127.0.0.1:8000/ws/explain";
  }
  const protocol = window.location.protocol === "https:" ? "wss:" : "ws:";
  return `${protocol}//${window.location.host}/ws/explain`;
}

export class ExplainSocketClient implements ExplainTransport {
  private ws: WebSocket | null = null;
  private readonly url: string;
  private readonly onEvent: ExplainEventListener;
  private pendingFrame: Record<string, unknown> | null = null;
  private activeRequestId: string | null = null;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private reconnectAttempt = 0;
  private manuallyClosed = false;

  constructor(onEvent: ExplainEventListener, url?: string) {
    this.onEvent = onEvent;
    this.url = url ?? buildDefaultWsUrl();
  }

  private ensureConnected(): void {
    if (
      this.ws &&
      (this.ws.readyState === WebSocket.OPEN || this.ws.readyState === WebSocket.CONNECTING)
    ) {
      return;
    }

    this.manuallyClosed = false;
    const socket = new WebSocket(this.url);
    this.ws = socket;

    socket.onopen = () => {
      this.reconnectAttempt = 0;
      if (this.pendingFrame) {
        const queued = this.pendingFrame;
        this.pendingFrame = null;
        this.transmit(queued);
      }
    };

    socket.onmessage = (event: MessageEvent) => {
      try {
        const parsed = JSON.parse(String(event.data)) as ExplainServerEvent;
        // Strict request_id guard: drop any stale frame even when activeRequestId is null
        if (parsed.request_id && parsed.request_id !== this.activeRequestId) {
          return;
        }
        if (parsed.type === "done" || parsed.type === "error" || parsed.type === "cancelled") {
          this.activeRequestId = null;
        }
        this.onEvent(parsed);
      } catch {
        // Ignore malformed server frame
      }
    };

    socket.onerror = () => {
      const reqId = this.activeRequestId;
      this.activeRequestId = null;
      this.pendingFrame = null;
      if (reqId) {
        this.onEvent({
          type: "error",
          request_id: reqId,
          code: "connection_error",
          message: "Could not reach /ws/explain on the local backend.",
        });
      }
    };

    socket.onclose = () => {
      this.ws = null;
      if (!this.manuallyClosed && this.pendingFrame && this.activeRequestId) {
        this.scheduleReconnect();
      }
    };
  }

  private scheduleReconnect(): void {
    if (this.reconnectTimer !== null) {
      return;
    }
    if (this.reconnectAttempt >= MAX_RECONNECT_ATTEMPTS) {
      const failedReqId = this.activeRequestId;
      this.pendingFrame = null;
      this.activeRequestId = null;
      if (failedReqId) {
        this.onEvent({
          type: "error",
          request_id: failedReqId,
          code: "connection_error",
          message: "Unable to reconnect to /ws/explain after repeated attempts.",
        });
      }
      return;
    }

    const delayMs = Math.min(500 * 2 ** this.reconnectAttempt, 4000);
    this.reconnectAttempt += 1;
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      if (!this.manuallyClosed && this.pendingFrame && this.activeRequestId) {
        this.ensureConnected();
      }
    }, delayMs);
  }

  private transmit(frame: Record<string, unknown>): boolean {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) {
      return false;
    }
    this.ws.send(JSON.stringify(frame));
    return true;
  }

  sendExplain(payload: ExplainContextPayload): void {
    if (this.activeRequestId && this.activeRequestId !== payload.request_id) {
      this.transmit({ type: "cancel", request_id: this.activeRequestId });
    }
    this.activeRequestId = payload.request_id;
    this.ensureConnected();
    const frame = { type: "explain_request", payload };
    if (!this.transmit(frame)) {
      this.pendingFrame = frame;
    }
  }

  sendSpeakText(requestId: string, text: string, language?: ExplainLanguage): void {
    if (this.activeRequestId && this.activeRequestId !== requestId) {
      this.transmit({ type: "cancel", request_id: this.activeRequestId });
    }
    this.activeRequestId = requestId;
    this.ensureConnected();
    const frame = language
      ? { type: "speak_text", request_id: requestId, text, language }
      : { type: "speak_text", request_id: requestId, text };
    if (!this.transmit(frame)) {
      this.pendingFrame = frame;
    }
  }

  sendCancel(requestId?: string): void {
    const targetId = requestId ?? this.activeRequestId ?? undefined;
    this.pendingFrame = null;
    if (!targetId || targetId === this.activeRequestId) {
      this.activeRequestId = null;
    }
    this.transmit(targetId ? { type: "cancel", request_id: targetId } : { type: "cancel" });
  }

  disconnect(): void {
    this.manuallyClosed = true;
    this.pendingFrame = null;
    this.activeRequestId = null;
    this.reconnectAttempt = 0;
    if (this.reconnectTimer !== null) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.ws) {
      this.ws.close();
      this.ws = null;
    }
  }
}
