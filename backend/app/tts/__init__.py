"""Async TTSProvider adapters and dynamic settings-backed router."""

from app.tts.base import AudioChunk, TTSProvider, TTSUnavailableError, float32_to_pcm16
from app.tts.cloud_ws_provider import CloudWSTTSProvider
from app.tts.kokoro_provider import KokoroONNXProvider
from app.tts.piper_provider import PiperTTSProvider
from app.tts.router import TTSProviderRouter
from app.tts.stub_provider import DeterministicStubTTSProvider

__all__ = [
    "AudioChunk",
    "CloudWSTTSProvider",
    "DeterministicStubTTSProvider",
    "KokoroONNXProvider",
    "PiperTTSProvider",
    "TTSProvider",
    "TTSProviderRouter",
    "TTSUnavailableError",
    "float32_to_pcm16",
]
