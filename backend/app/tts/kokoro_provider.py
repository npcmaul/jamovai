"""Lazy-loaded local CPU kokoro-onnx streaming TTSProvider."""

from __future__ import annotations

import asyncio
import contextlib
import os
from collections.abc import AsyncIterator
from pathlib import Path
from typing import Any

from app.config import get_models_dir
from app.tts.base import AudioChunk, TTSUnavailableError, float32_to_pcm16, slice_pcm16_bytes

KOKORO_RELEASE_BASE = (
    "https://github.com/thewh1teagle/kokoro-onnx/releases/download/model-files-v1.0"
)


def _split_lead_clause(text: str, *, trigger_chars: int = 44, target_chars: int = 34) -> list[str]:
    """Split a long first clause at a natural phrase/word boundary to lower CPU TTFA."""
    cleaned = text.strip()
    if len(cleaned) <= trigger_chars:
        return [cleaned] if cleaned else []

    # Prefer natural punctuation inside [18, trigger_chars]
    for sep in (", ", "; ", ": ", " — "):
        pos = cleaned.find(sep, 18, trigger_chars)
        if pos != -1:
            head = cleaned[: pos + len(sep)].strip()
            tail = cleaned[pos + len(sep) :].strip()
            if head and tail:
                return [head, tail]

    # Otherwise split on the nearest word boundary around target_chars
    split_idx = cleaned.rfind(" ", 18, min(len(cleaned), target_chars + 8))
    if split_idx == -1:
        split_idx = cleaned.find(" ", target_chars)
    if split_idx == -1:
        return [cleaned]

    head = cleaned[:split_idx].strip()
    tail = cleaned[split_idx:].strip()
    if len(tail) < 12:
        return [cleaned]
    return [head, tail]


class KokoroONNXProvider:
    """Local Apache-2.0 ONNX TTS adapter (lazy-loaded on first speech synthesis call)."""

    name = "kokoro"

    def __init__(self, models_dir: Path | None = None) -> None:
        self._explicit_models_dir = models_dir
        self._load_lock = asyncio.Lock()
        self._kokoro: Any | None = None
        self._loaded_paths: tuple[Path, Path] | None = None
        self._available_voices: set[str] | None = None

    @property
    def kokoro_dir(self) -> Path:
        base = (
            self._explicit_models_dir
            if self._explicit_models_dir is not None
            else get_models_dir()
        )
        return base / "kokoro"

    def resolve_paths(self) -> tuple[Path, Path]:
        """Resolve ONNX model and voices paths, preferring AVX2-fast FP32 over int8."""
        model_override = os.environ.get("JAMOVAI_KOKORO_MODEL_PATH", "").strip()
        voices_override = os.environ.get("JAMOVAI_KOKORO_VOICES_PATH", "").strip()
        kdir = self.kokoro_dir

        if model_override:
            model_path = Path(model_override)
        else:
            fp32_path = kdir / "kokoro-v1.0.onnx"
            int8_path = kdir / "kokoro-v1.0.int8.onnx"
            model_path = fp32_path if fp32_path.exists() else int8_path

        voices_path = Path(voices_override) if voices_override else (kdir / "voices-v1.0.bin")
        return model_path, voices_path

    def get_status(self) -> dict[str, Any]:
        model_path, voices_path = self.resolve_paths()
        model_exists = model_path.is_file()
        voices_exists = voices_path.is_file()
        ready = model_exists and voices_exists
        return {
            "provider": self.name,
            "ready": ready,
            "loaded": self._kokoro is not None and self._loaded_paths == (model_path, voices_path),
            "models_dir": str(self.kokoro_dir),
            "model_file": model_path.name,
            "model_present": model_exists,
            "voices_file": voices_path.name,
            "voices_present": voices_exists,
        }

    async def _ensure_loaded(self) -> Any:
        model_path, voices_path = self.resolve_paths()
        if not model_path.is_file() or not voices_path.is_file():
            missing: list[str] = []
            if not model_path.is_file():
                missing.append(str(model_path))
            if not voices_path.is_file():
                missing.append(str(voices_path))
            raise TTSUnavailableError(
                f"Kokoro ONNX weights not found ({', '.join(missing)}). "
                f"Download kokoro-v1.0.onnx and voices-v1.0.bin from "
                f"{KOKORO_RELEASE_BASE} into {self.kokoro_dir}."
            )

        if self._kokoro is not None and self._loaded_paths == (model_path, voices_path):
            return self._kokoro

        async with self._load_lock:
            if self._kokoro is not None and self._loaded_paths == (model_path, voices_path):
                return self._kokoro

            def _load() -> tuple[Any, set[str]]:
                try:
                    import onnxruntime as ort
                    from kokoro_onnx import Kokoro
                except ImportError as exc:
                    raise TTSUnavailableError(
                        "kokoro-onnx package is not installed in the backend environment."
                    ) from exc

                # Cap intra-op threads to avoid contention on hybrid laptop CPUs
                opts = ort.SessionOptions()
                opts.intra_op_num_threads = min(8, os.cpu_count() or 4)
                opts.inter_op_num_threads = 1
                opts.graph_optimization_level = ort.GraphOptimizationLevel.ORT_ENABLE_ALL

                session = ort.InferenceSession(
                    str(model_path),
                    sess_options=opts,
                    providers=["CPUExecutionProvider"],
                )
                instance = Kokoro.from_session(session, str(voices_path))
                voices = set(instance.get_voices()) if hasattr(instance, "get_voices") else set()
                return instance, voices

            instance, voices = await asyncio.to_thread(_load)
            self._kokoro = instance
            self._loaded_paths = (model_path, voices_path)
            self._available_voices = voices
            return instance

    def _select_voice(self, requested: str) -> str:
        clean = requested.strip() or "af_heart"
        if not self._available_voices:
            return clean
        if clean in self._available_voices:
            return clean
        if "af_heart" in self._available_voices:
            return "af_heart"
        return next(iter(sorted(self._available_voices)))

    async def stream_pcm(
        self,
        clauses: AsyncIterator[str],
        *,
        voice: str,
        speed: float = 1.0,
    ) -> AsyncIterator[AudioChunk]:
        kokoro = await self._ensure_loaded()
        effective_voice = self._select_voice(voice)
        clamped_speed = max(0.5, min(2.0, float(speed)))

        clause_idx = 0
        async for clause in clauses:
            text = clause.strip()
            if not text:
                continue

            segments = _split_lead_clause(text) if clause_idx == 0 else [text]
            chunk_idx = 0
            for seg_idx, segment in enumerate(segments):
                pause = 0.05 if seg_idx < len(segments) - 1 else 0.15
                stream = kokoro.create_stream(
                    segment,
                    voice=effective_voice,
                    speed=clamped_speed,
                    lang="en-us",
                    sentence_pause=pause,
                    clause_pause=0.05,
                )
                try:
                    async for samples, sample_rate in stream:
                        pcm_bytes = float32_to_pcm16(samples)
                        if not pcm_bytes:
                            continue
                        for frame in slice_pcm16_bytes(
                            pcm_bytes, int(sample_rate), max_seconds=0.5
                        ):
                            yield AudioChunk(
                                pcm_s16le=frame,
                                sample_rate=int(sample_rate),
                                clause_index=clause_idx,
                                chunk_index=chunk_idx,
                            )
                            chunk_idx += 1
                except asyncio.CancelledError:
                    raise
                finally:
                    with contextlib.suppress(Exception):
                        await stream.aclose()

            clause_idx += 1
