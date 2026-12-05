"""Dynamic SettingsStore-backed TTSProvider router."""

from __future__ import annotations

from collections.abc import AsyncIterator
from pathlib import Path
from typing import Any

from app.config import SettingsStore
from app.tts.base import AudioChunk, TTSProvider, TTSUnavailableError
from app.tts.cloud_ws_provider import CloudWSTTSProvider
from app.tts.kokoro_provider import KokoroONNXProvider
from app.tts.piper_provider import PiperTTSProvider


class TTSProviderRouter:
    """Routes each synthesis call to the currently configured TTS provider dynamically."""

    def __init__(
        self,
        settings_store: SettingsStore,
        *,
        models_dir: Path | None = None,
        kokoro: KokoroONNXProvider | None = None,
        piper: PiperTTSProvider | None = None,
        cloud_ws: CloudWSTTSProvider | None = None,
    ) -> None:
        self._settings_store = settings_store
        self._kokoro = kokoro if kokoro is not None else KokoroONNXProvider(models_dir=models_dir)
        self._piper = piper if piper is not None else PiperTTSProvider(models_dir=models_dir)
        self._cloud_ws = cloud_ws if cloud_ws is not None else CloudWSTTSProvider(settings_store)

    @property
    def name(self) -> str:
        return self._settings_store.load_raw().tts.provider

    def current_config(self) -> tuple[str, str, float]:
        tts = self._settings_store.load_raw().tts
        return tts.provider, tts.voice, tts.speed

    def _active_provider(self, provider_name: str) -> TTSProvider:
        if provider_name == "kokoro":
            return self._kokoro
        if provider_name == "piper":
            return self._piper
        if provider_name == "cloud_ws":
            return self._cloud_ws
        raise TTSUnavailableError(f"Unsupported TTS provider: {provider_name!r}")

    def get_status(self) -> dict[str, Any]:
        tts = self._settings_store.load_raw().tts
        kokoro_status = self._kokoro.get_status()
        piper_status = self._piper.get_status(voice=tts.voice)
        cloud_status = self._cloud_ws.get_status()
        by_name = {
            "kokoro": kokoro_status,
            "piper": piper_status,
            "cloud_ws": cloud_status,
        }
        active = by_name.get(tts.provider, {"ready": False})
        return {
            "provider": tts.provider,
            "voice": tts.voice,
            "speed": tts.speed,
            "ready": bool(active.get("ready", False)),
            "models_dir": str(self._kokoro.kokoro_dir.parent),
            "providers": by_name,
        }

    async def stream_pcm(
        self,
        clauses: AsyncIterator[str],
        *,
        voice: str,
        speed: float = 1.0,
    ) -> AsyncIterator[AudioChunk]:
        provider_name, configured_voice, configured_speed = self.current_config()
        provider = self._active_provider(provider_name)
        effective_voice = voice or configured_voice
        effective_speed = speed if speed > 0 else configured_speed
        async for chunk in provider.stream_pcm(
            clauses,
            voice=effective_voice,
            speed=effective_speed,
        ):
            yield chunk
