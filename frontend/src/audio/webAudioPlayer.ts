export interface AudioBufferLike {
  readonly duration: number;
  getChannelData: (channel: number) => Float32Array;
}

export interface AudioBufferSourceNodeLike {
  buffer: AudioBufferLike | null;
  onended: (() => void) | null;
  connect: (destination: unknown) => void;
  start: (when?: number) => void;
  stop: (when?: number) => void;
  disconnect: () => void;
}

export interface AudioContextLike {
  readonly currentTime: number;
  readonly state: string;
  readonly destination: unknown;
  resume: () => Promise<void> | void;
  createBuffer: (
    numberOfChannels: number,
    length: number,
    sampleRate: number,
  ) => AudioBufferLike;
  createBufferSource: () => AudioBufferSourceNodeLike;
}

export interface WebAudioPlayerLike {
  prepareForRequest: (requestId: string) => void;
  enqueuePcm16: (dataB64: string, sampleRate: number, requestId: string) => boolean;
  stopAll: () => void;
  setMuted: (muted: boolean) => void;
  getActiveNodeCount: () => number;
}

export interface WebAudioStreamPlayerOptions {
  createContext?: () => AudioContextLike | null;
  onPlaybackStateChange?: (isSpeaking: boolean) => void;
}

function defaultCreateContext(): AudioContextLike | null {
  if (typeof window === "undefined") {
    return null;
  }
  const win = window as unknown as {
    AudioContext?: new () => AudioContextLike;
    webkitAudioContext?: new () => AudioContextLike;
  };
  const Ctor = win.AudioContext ?? win.webkitAudioContext;
  if (!Ctor) {
    return null;
  }
  try {
    return new Ctor();
  } catch {
    return null;
  }
}

export function decodeBase64Pcm16ToFloat32(dataB64: string): Float32Array {
  if (!dataB64) {
    return new Float32Array(0);
  }
  let binary: string;
  try {
    binary = atob(dataB64);
  } catch {
    return new Float32Array(0);
  }
  const byteLen = binary.length;
  const sampleCount = Math.floor(byteLen / 2);
  if (sampleCount <= 0) {
    return new Float32Array(0);
  }
  const bytes = new Uint8Array(sampleCount * 2);
  for (let i = 0; i < sampleCount * 2; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  const view = new DataView(bytes.buffer);
  const floats = new Float32Array(sampleCount);
  for (let i = 0; i < sampleCount; i += 1) {
    const sample = view.getInt16(i * 2, true);
    floats[i] = Math.max(-1, Math.min(1, sample / 32768));
  }
  return floats;
}

export class WebAudioStreamPlayer implements WebAudioPlayerLike {
  private readonly createContext: () => AudioContextLike | null;
  private readonly onPlaybackStateChange?: (isSpeaking: boolean) => void;
  private ctx: AudioContextLike | null = null;
  private activeRequestId: string | null = null;
  private muted = false;
  private nextStartTime = 0;
  private readonly activeNodes = new Set<AudioBufferSourceNodeLike>();
  private speaking = false;

  constructor(options: WebAudioStreamPlayerOptions = {}) {
    this.createContext = options.createContext ?? defaultCreateContext;
    this.onPlaybackStateChange = options.onPlaybackStateChange;
  }

  private notifySpeaking(next: boolean): void {
    if (this.speaking !== next) {
      this.speaking = next;
      this.onPlaybackStateChange?.(next);
    }
  }

  private ensureContext(): AudioContextLike | null {
    if (!this.ctx) {
      this.ctx = this.createContext();
    }
    return this.ctx;
  }

  prepareForRequest(requestId: string): void {
    this.stopAll();
    this.activeRequestId = requestId;
    if (this.muted) {
      return;
    }
    const ctx = this.ensureContext();
    if (ctx && ctx.state === "suspended") {
      try {
        void ctx.resume();
      } catch {
        // Ignore resume errors when called outside gesture context
      }
    }
  }

  enqueuePcm16(dataB64: string, sampleRate: number, requestId: string): boolean {
    if (this.muted || !requestId || requestId !== this.activeRequestId || sampleRate <= 0) {
      return false;
    }

    const floats = decodeBase64Pcm16ToFloat32(dataB64);
    if (floats.length === 0) {
      return false;
    }

    const ctx = this.ensureContext();
    if (!ctx) {
      return false;
    }

    const buffer = ctx.createBuffer(1, floats.length, sampleRate);
    buffer.getChannelData(0).set(floats);

    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.connect(ctx.destination);

    const startAt = Math.max(ctx.currentTime + 0.015, this.nextStartTime);
    this.nextStartTime = startAt + buffer.duration;

    this.activeNodes.add(source);
    this.notifySpeaking(true);

    source.onended = () => {
      this.activeNodes.delete(source);
      try {
        source.disconnect();
      } catch {
        // Ignore already-disconnected node
      }
      if (this.activeNodes.size === 0) {
        this.notifySpeaking(false);
      }
    };

    source.start(startAt);
    return true;
  }

  stopAll(): void {
    for (const node of this.activeNodes) {
      node.onended = null;
      try {
        node.stop();
      } catch {
        // Node may already have stopped
      }
      try {
        node.disconnect();
      } catch {
        // Ignore disconnect error
      }
    }
    this.activeNodes.clear();
    this.nextStartTime = 0;
    this.activeRequestId = null;
    this.notifySpeaking(false);
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    if (muted) {
      this.stopAll();
    }
  }

  getActiveNodeCount(): number {
    return this.activeNodes.size;
  }
}
