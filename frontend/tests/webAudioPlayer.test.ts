import { describe, expect, it, vi } from "vitest";
import {
  type AudioBufferLike,
  type AudioBufferSourceNodeLike,
  type AudioContextLike,
  WebAudioStreamPlayer,
} from "../src/audio/webAudioPlayer";

function makePcm16Base64(sampleCount: number, amplitude = 8000): string {
  const bytes = new Uint8Array(sampleCount * 2);
  const view = new DataView(bytes.buffer);
  for (let i = 0; i < sampleCount; i += 1) {
    view.setInt16(i * 2, i % 2 === 0 ? amplitude : -amplitude, true);
  }
  let binary = "";
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i] ?? 0);
  }
  return btoa(binary);
}

interface MockNode extends AudioBufferSourceNodeLike {
  startedAt: number | null;
  stopped: boolean;
  disconnected: boolean;
}

function createMockAudioContext(currentTime = 1.0) {
  const nodes: MockNode[] = [];
  const resume = vi.fn();

  const ctx: AudioContextLike = {
    currentTime,
    state: "suspended",
    destination: {},
    resume,
    createBuffer: (_channels: number, length: number, sampleRate: number): AudioBufferLike => {
      const data = new Float32Array(length);
      return {
        duration: length / sampleRate,
        getChannelData: () => data,
      };
    },
    createBufferSource: () => {
      const node: MockNode = {
        buffer: null,
        onended: null,
        startedAt: null,
        stopped: false,
        disconnected: false,
        connect: vi.fn(),
        start: (when = 0) => {
          node.startedAt = when;
        },
        stop: () => {
          node.stopped = true;
        },
        disconnect: () => {
          node.disconnected = true;
        },
      };
      nodes.push(node);
      return node;
    },
  };

  return { ctx, nodes, resume };
}

describe("WebAudioStreamPlayer scheduling, barge-in, and mute", () => {
  it("schedules 3 consecutive PCM chunks gaplessly and tracks speaking state", () => {
    const { ctx, nodes, resume } = createMockAudioContext(1.0);
    const speakingStates: boolean[] = [];
    const player = new WebAudioStreamPlayer({
      createContext: () => ctx,
      onPlaybackStateChange: (s) => speakingStates.push(s),
    });

    // 2400 samples @ 24000 Hz = 0.1s per chunk
    const chunkB64 = makePcm16Base64(2400);

    player.prepareForRequest("req_gapless");
    expect(resume).toHaveBeenCalledTimes(1);

    expect(player.enqueuePcm16(chunkB64, 24000, "req_gapless")).toBe(true);
    expect(player.enqueuePcm16(chunkB64, 24000, "req_gapless")).toBe(true);
    expect(player.enqueuePcm16(chunkB64, 24000, "req_gapless")).toBe(true);

    expect(nodes).toHaveLength(3);
    expect(player.getActiveNodeCount()).toBe(3);
    expect(speakingStates).toEqual([true]);

    expect(nodes[0]?.startedAt).toBeCloseTo(1.015, 6);
    expect(nodes[1]?.startedAt).toBeCloseTo(1.115, 6);
    expect(nodes[2]?.startedAt).toBeCloseTo(1.215, 6);

    // Finish playback cleanly
    nodes[0]?.onended?.();
    nodes[1]?.onended?.();
    expect(player.getActiveNodeCount()).toBe(1);
    nodes[2]?.onended?.();
    expect(player.getActiveNodeCount()).toBe(0);
    expect(speakingStates).toEqual([true, false]);
  });

  it("handles rapid 3-click barge-in by stopping all prior nodes and dropping late chunks", () => {
    const { ctx, nodes } = createMockAudioContext(2.0);
    const player = new WebAudioStreamPlayer({ createContext: () => ctx });
    const chunkB64 = makePcm16Base64(1200);

    // Request 1 plays 2 chunks
    player.prepareForRequest("req_1");
    expect(player.enqueuePcm16(chunkB64, 24000, "req_1")).toBe(true);
    expect(player.enqueuePcm16(chunkB64, 24000, "req_1")).toBe(true);
    expect(player.getActiveNodeCount()).toBe(2);

    // Request 2 barges in -> req_1 nodes stopped immediately
    player.prepareForRequest("req_2");
    expect(nodes[0]?.stopped).toBe(true);
    expect(nodes[1]?.stopped).toBe(true);
    expect(player.getActiveNodeCount()).toBe(0);

    // Late chunk from req_1 MUST be dropped
    expect(player.enqueuePcm16(chunkB64, 24000, "req_1")).toBe(false);
    expect(player.enqueuePcm16(chunkB64, 24000, "req_2")).toBe(true);
    expect(player.getActiveNodeCount()).toBe(1);

    // Request 3 barges in -> req_2 node stopped immediately
    player.prepareForRequest("req_3");
    expect(nodes[2]?.stopped).toBe(true);
    expect(player.enqueuePcm16(chunkB64, 24000, "req_2")).toBe(false);
    expect(player.enqueuePcm16(chunkB64, 24000, "req_3")).toBe(true);

    // Only req_3's single node is active; zero overlap
    expect(player.getActiveNodeCount()).toBe(1);
    expect(nodes[3]?.stopped).toBe(false);
  });

  it("stops active audio immediately on mute and suppresses incoming chunks", () => {
    const { ctx, nodes } = createMockAudioContext(0.5);
    const player = new WebAudioStreamPlayer({ createContext: () => ctx });
    const chunkB64 = makePcm16Base64(1200);

    player.prepareForRequest("req_mute");
    expect(player.enqueuePcm16(chunkB64, 24000, "req_mute")).toBe(true);
    expect(player.getActiveNodeCount()).toBe(1);

    player.setMuted(true);
    expect(nodes[0]?.stopped).toBe(true);
    expect(player.getActiveNodeCount()).toBe(0);
    expect(player.enqueuePcm16(chunkB64, 24000, "req_mute")).toBe(false);
  });
});
