"""Optional Cloud WebSocket streaming TTSProvider adapter."""

from __future__ import annotations

import asyncio
import base64
import json
from collections.abc import AsyncIterator
from typing import Any
from urllib.parse import urlparse

import websockets

from app.config import SettingsStore
from app.tts.base import AudioChunk, TTSUnavailableError, slice_pcm16_bytes

LOCAL_WS_HOSTS = frozenset({"localhost", "127.0.0.1", "::1"})


def _validate_cloud_ws_url(url: str) -> str:
    clean = url.strip()
    if not clean:
        raise TTSUnavailableError(
            "Cloud WebSocket TTS URL is not configured. Set Cloud WebSocket URL in Settings."
        )
    parsed = urlparse(clean)
    scheme = (parsed.scheme or "").lower()
    host = (parsed.hostname or "").lower()
    if scheme == "wss":
        return clean
    if scheme == "ws" and host in LOCAL_WS_HOSTS:
        return clean
    raise TTSUnavailableError(
        "Cloud WebSocket TTS URL must use wss:// (or ws:// on localhost/127.0.0.1)."
    )


class CloudWSTTSProvider:
    """Streams synthesized PCM audio over a user-configured Cloud TTS WebSocket."""

    name = "cloud_ws"

    def __init__(self, settings_store: SettingsStore, *, default_sample_rate: int = 24000) -> None:
        self._settings_store = settings_store
        self._default_sample_rate = default_sample_rate

    def get_status(self) -> dict[str, Any]:
        tts = self._settings_store.load_raw().tts
        ready = False
        try:
            _validate_cloud_ws_url(tts.cloud_ws_url)
            ready = True
        except TTSUnavailableError:
            ready = False
        return {
            "provider": self.name,
            "ready": ready,
            "cloud_ws_url_configured": bool(tts.cloud_ws_url.strip()),
            "has_cloud_api_key": bool(tts.cloud_api_key.strip()),
        }

    async def stream_pcm(
        self,
        clauses: AsyncIterator[str],
        *,
        voice: str,
        speed: float = 1.0,
    ) -> AsyncIterator[AudioChunk]:
        tts = self._settings_store.load_raw().tts
        url = _validate_cloud_ws_url(tts.cloud_ws_url)
        api_key = tts.cloud_api_key.strip()

        headers: dict[str, str] = {}
        if api_key:
            headers["Authorization"] = f"Bearer {api_key}"

        clamped_speed = max(0.5, min(2.0, float(speed)))
        clause_idx = 0

        try:
            async with websockets.connect(
                url,
                additional_headers=headers or None,
                open_timeout=10.0,
                close_timeout=2.0,
            ) as ws:
                async for clause in clauses:
                    text = clause.strip()
                    if not text:
                        continue
                    await ws.send(
                        json.dumps({"text": text, "voice": voice, "speed": clamped_speed})
                    )

                    chunk_idx = 0
                    while True:
                        try:
                            raw_msg = await asyncio.wait_for(ws.recv(), timeout=15.0)
                        except TimeoutError:
                            break
                        except websockets.ConnectionClosed:
                            break

                        if isinstance(raw_msg, bytes):
                            for frame in slice_pcm16_bytes(
                                raw_msg, self._default_sample_rate, max_seconds=0.5
                            ):
                                yield AudioChunk(
                                    pcm_s16le=frame,
                                    sample_rate=self._default_sample_rate,
                                    clause_index=clause_idx,
                                    chunk_index=chunk_idx,
                                )
                                chunk_idx += 1
                            continue

                        try:
                            data = json.loads(raw_msg)
                        except json.JSONDecodeError:
                            continue
                        if not isinstance(data, dict):
                            continue
                        if data.get("done") is True or data.get("type") in {"done", "clause_done"}:
                            break
                        if data.get("type") == "error":
                            raise TTSUnavailableError(
                                f"Cloud TTS endpoint error: {data.get('message', 'unknown error')}"
                            )

                        audio_b64 = data.get("audio_b64")
                        if isinstance(audio_b64, str) and audio_b64:
                            sr = int(data.get("sample_rate") or self._default_sample_rate)
                            pcm_bytes = base64.b64decode(audio_b64)
                            for frame in slice_pcm16_bytes(pcm_bytes, sr, max_seconds=0.5):
                                yield AudioChunk(
                                    pcm_s16le=frame,
                                    sample_rate=sr,
                                    clause_index=clause_idx,
                                    chunk_index=chunk_idx,
                                )
                                chunk_idx += 1

                    clause_idx += 1
        except asyncio.CancelledError:
            raise
        except TTSUnavailableError:
            raise
        except Exception as exc:  # noqa: BLE001
            raise TTSUnavailableError(f"Cloud WebSocket TTS connection failed: {exc}") from exc
