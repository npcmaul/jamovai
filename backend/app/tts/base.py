"""Core TTSProvider protocol, AudioChunk dataclass, and PCM16 helpers."""

from __future__ import annotations

from collections.abc import AsyncIterator, Iterator
from dataclasses import dataclass
from typing import Protocol

import numpy as np


@dataclass(frozen=True, slots=True)
class AudioChunk:
    """Mono 16-bit signed little-endian PCM frame emitted by a TTSProvider."""

    pcm_s16le: bytes
    sample_rate: int
    clause_index: int
    chunk_index: int


class TTSUnavailableError(RuntimeError):
    """Raised when a TTS provider's weights, package, or endpoint are unavailable."""


class TTSProvider(Protocol):
    """Narrow async streaming interface isolating TTS backends."""

    name: str

    def stream_pcm(
        self,
        clauses: AsyncIterator[str],
        *,
        voice: str,
        speed: float = 1.0,
    ) -> AsyncIterator[AudioChunk]: ...


def float32_to_pcm16(samples: np.ndarray) -> bytes:
    """Convert float32 audio samples in [-1, 1] to mono little-endian Int16 PCM bytes."""
    arr = np.asarray(samples, dtype=np.float32).reshape(-1)
    if arr.size == 0:
        return b""
    clipped = np.clip(arr, -1.0, 1.0)
    scaled = np.rint(clipped * 32767.0).astype("<i2")
    return scaled.tobytes()


def slice_pcm16_bytes(
    pcm_bytes: bytes,
    sample_rate: int,
    max_seconds: float = 0.5,
) -> Iterator[bytes]:
    """Slice Int16 PCM bytes into aligned frames of at most max_seconds duration."""
    if not pcm_bytes:
        return
    max_samples = max(1, int(sample_rate * max_seconds))
    frame_bytes = max_samples * 2  # 2 bytes per Int16 sample
    for offset in range(0, len(pcm_bytes), frame_bytes):
        chunk = pcm_bytes[offset : offset + frame_bytes]
        if chunk:
            yield chunk
