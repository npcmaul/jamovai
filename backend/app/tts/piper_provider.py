"""Optional local Piper ONNX TTSProvider (lazy-imported fallback)."""

from __future__ import annotations

import asyncio
import concurrent.futures
import threading
from collections.abc import AsyncIterator
from pathlib import Path
from typing import Any

from app.config import get_models_dir
from app.tts.base import AudioChunk, TTSUnavailableError, slice_pcm16_bytes


class PiperTTSProvider:
    """Fast local CPU fallback backed by optional piper-tts voice models."""

    name = "piper"

    def __init__(self, models_dir: Path | None = None) -> None:
        self._explicit_models_dir = models_dir
        self._load_lock = asyncio.Lock()
        self._voices: dict[Path, Any] = {}

    @property
    def piper_dir(self) -> Path:
        base = (
            self._explicit_models_dir
            if self._explicit_models_dir is not None
            else get_models_dir()
        )
        return base / "piper"

    def resolve_voice_paths(self, voice: str) -> tuple[Path, Path]:
        clean = Path(voice.strip() or "en_US-lessac-medium").name
        stem = clean[:-5] if clean.endswith(".onnx") else clean
        model_path = self.piper_dir / f"{stem}.onnx"
        config_path = self.piper_dir / f"{stem}.onnx.json"
        return model_path, config_path

    def get_status(self, voice: str = "en_US-lessac-medium") -> dict[str, Any]:
        package_installed = False
        try:
            import importlib.util

            package_installed = importlib.util.find_spec("piper") is not None
        except (ImportError, ValueError):
            package_installed = False

        model_path, config_path = self.resolve_voice_paths(voice)
        model_present = model_path.is_file() and config_path.is_file()
        return {
            "provider": self.name,
            "ready": package_installed and model_present,
            "package_installed": package_installed,
            "models_dir": str(self.piper_dir),
            "model_file": model_path.name,
            "model_present": model_present,
        }

    async def _load_voice(self, voice: str) -> Any:
        model_path, config_path = self.resolve_voice_paths(voice)
        if not model_path.is_file() or not config_path.is_file():
            raise TTSUnavailableError(
                f"Piper voice model not found at {model_path} (+ {config_path.name}). "
                f"Install optional 'piper-tts' and place the voice files in {self.piper_dir}."
            )

        if model_path in self._voices:
            return self._voices[model_path]

        async with self._load_lock:
            if model_path in self._voices:
                return self._voices[model_path]

            def _init_piper() -> Any:
                try:
                    from piper.voice import PiperVoice
                except ImportError as exc:
                    raise TTSUnavailableError(
                        "Optional package 'piper-tts' is not installed. "
                        "Install with 'uv sync --extra piper' or switch TTS provider to 'kokoro'."
                    ) from exc
                return PiperVoice.load(str(model_path), config_path=str(config_path))

            loaded = await asyncio.to_thread(_init_piper)
            self._voices[model_path] = loaded
            return loaded

    async def stream_pcm(
        self,
        clauses: AsyncIterator[str],
        *,
        voice: str,
        speed: float = 1.0,
    ) -> AsyncIterator[AudioChunk]:
        piper_voice = await self._load_voice(voice)
        sample_rate = int(getattr(getattr(piper_voice, "config", None), "sample_rate", 22050))
        clamped_speed = max(0.5, min(2.0, float(speed)))
        length_scale = 1.0 / clamped_speed

        loop = asyncio.get_running_loop()
        clause_idx = 0

        async for clause in clauses:
            text = clause.strip()
            if not text:
                continue

            queue: asyncio.Queue[bytes | Exception | None] = asyncio.Queue(maxsize=4)
            stop_event = threading.Event()

            def _worker(
                sentence: str,
                out_queue: asyncio.Queue[bytes | Exception | None],
                cancel_flag: threading.Event,
            ) -> None:
                def _put_cancellable(payload_item: bytes | Exception | None) -> bool:
                    if cancel_flag.is_set():
                        return False
                    try:
                        fut = asyncio.run_coroutine_threadsafe(out_queue.put(payload_item), loop)
                    except RuntimeError:
                        return False
                    while True:
                        if cancel_flag.is_set():
                            fut.cancel()
                            return False
                        try:
                            fut.result(timeout=0.05)
                            return True
                        except concurrent.futures.TimeoutError:
                            continue
                        except (concurrent.futures.CancelledError, RuntimeError):
                            return False

                try:
                    for raw_pcm in piper_voice.synthesize_stream_raw(
                        sentence,
                        length_scale=length_scale,
                    ):
                        if cancel_flag.is_set():
                            break
                        if raw_pcm and not _put_cancellable(bytes(raw_pcm)):
                            break
                except Exception as exc:
                    _put_cancellable(exc)
                finally:
                    _put_cancellable(None)

            worker_task = asyncio.create_task(
                asyncio.to_thread(_worker, text, queue, stop_event)
            )
            chunk_idx = 0
            try:
                while True:
                    item = await queue.get()
                    if item is None:
                        break
                    if isinstance(item, Exception):
                        raise TTSUnavailableError(f"Piper synthesis failed: {item}") from item
                    for frame in slice_pcm16_bytes(item, sample_rate, max_seconds=0.5):
                        yield AudioChunk(
                            pcm_s16le=frame,
                            sample_rate=sample_rate,
                            clause_index=clause_idx,
                            chunk_index=chunk_idx,
                        )
                        chunk_idx += 1
            except asyncio.CancelledError:
                stop_event.set()
                raise
            finally:
                stop_event.set()
                while True:
                    try:
                        queue.get_nowait()
                    except asyncio.QueueEmpty:
                        break
                if not worker_task.done():
                    worker_task.cancel()
                await asyncio.gather(worker_task, return_exceptions=True)

            clause_idx += 1
