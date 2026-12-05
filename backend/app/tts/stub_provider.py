"""Deterministic zero-weight PCM TTSProvider for fast unit/CI tests."""

from __future__ import annotations

import asyncio
from collections.abc import AsyncIterator

import numpy as np

from app.tts.base import AudioChunk, float32_to_pcm16


class DeterministicStubTTSProvider:
    """Synthesizes deterministic 24 kHz mono PCM16 sine frames with zero external weights."""

    name = "stub"

    def __init__(
        self,
        *,
        chunk_delay_s: float = 0.0,
        chunks_per_clause: int = 2,
        sample_rate: int = 24000,
        samples_per_chunk: int = 1200,
    ) -> None:
        self._chunk_delay_s = chunk_delay_s
        self._chunks_per_clause = max(1, chunks_per_clause)
        self._sample_rate = sample_rate
        self._samples_per_chunk = max(64, samples_per_chunk)
        self.call_count = 0
        self.cancelled_count = 0
        self.synthesized_clauses: list[str] = []

    def _make_pcm_frame(self, freq_hz: float) -> bytes:
        t = np.arange(self._samples_per_chunk, dtype=np.float32) / float(self._sample_rate)
        wave = 0.25 * np.sin(2.0 * np.pi * freq_hz * t)
        return float32_to_pcm16(wave)

    async def stream_pcm(
        self,
        clauses: AsyncIterator[str],
        *,
        voice: str,
        speed: float = 1.0,
    ) -> AsyncIterator[AudioChunk]:
        self.call_count += 1
        clause_idx = 0
        try:
            async for clause in clauses:
                text = clause.strip()
                if not text:
                    continue
                self.synthesized_clauses.append(text)
                base_freq = 330.0 + (clause_idx % 5) * 55.0
                for chunk_idx in range(self._chunks_per_clause):
                    if self._chunk_delay_s > 0:
                        await asyncio.sleep(self._chunk_delay_s)
                    pcm = self._make_pcm_frame(base_freq + chunk_idx * 20.0)
                    yield AudioChunk(
                        pcm_s16le=pcm,
                        sample_rate=self._sample_rate,
                        clause_index=clause_idx,
                        chunk_index=chunk_idx,
                    )
                clause_idx += 1
        except asyncio.CancelledError:
            self.cancelled_count += 1
            raise
