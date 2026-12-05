"""Unit tests for TTSProvider adapters, PCM16 conversion, and dynamic router."""

from __future__ import annotations

import json
from collections.abc import AsyncIterator
from pathlib import Path

import numpy as np
import pytest
from fastapi.testclient import TestClient

from app.config import SettingsStore
from app.main import create_app
from app.schemas.settings import SettingsUpdateRequest, TTSSettingsUpdate
from app.tts.base import TTSUnavailableError, float32_to_pcm16
from app.tts.cloud_ws_provider import CloudWSTTSProvider
from app.tts.kokoro_provider import KokoroONNXProvider
from app.tts.piper_provider import PiperTTSProvider
from app.tts.router import TTSProviderRouter
from app.tts.stub_provider import DeterministicStubTTSProvider


async def _clauses(*items: str) -> AsyncIterator[str]:
    for item in items:
        yield item


def test_float32_to_pcm16_math_and_clamping() -> None:
    samples = np.array([-2.5, -1.0, 0.0, 0.5, 1.0, 3.0], dtype=np.float32)
    pcm = float32_to_pcm16(samples)
    decoded = np.frombuffer(pcm, dtype="<i2")

    assert decoded.tolist() == [-32767, -32767, 0, 16384, 32767, 32767]
    assert float32_to_pcm16(np.array([], dtype=np.float32)) == b""


@pytest.mark.anyio
async def test_stub_provider_yields_valid_24khz_pcm_across_clauses() -> None:
    stub = DeterministicStubTTSProvider(chunks_per_clause=2, sample_rate=24000)
    chunks = [
        chunk
        async for chunk in stub.stream_pcm(
            _clauses("First sentence.", "Second sentence."),
            voice="af_heart",
            speed=1.0,
        )
    ]

    assert stub.call_count == 1
    assert len(chunks) == 4
    assert [(c.clause_index, c.chunk_index) for c in chunks] == [(0, 0), (0, 1), (1, 0), (1, 1)]
    for chunk in chunks:
        assert chunk.sample_rate == 24000
        assert len(chunk.pcm_s16le) > 0
        assert len(chunk.pcm_s16le) % 2 == 0
        arr = np.frombuffer(chunk.pcm_s16le, dtype="<i2")
        assert int(np.max(np.abs(arr))) > 0


@pytest.mark.anyio
async def test_kokoro_provider_unavailable_when_weights_missing(tmp_path: Path) -> None:
    provider = KokoroONNXProvider(models_dir=tmp_path / "empty_models")
    status = provider.get_status()
    assert status["ready"] is False
    assert status["loaded"] is False
    assert status["model_present"] is False

    with pytest.raises(TTSUnavailableError, match="Kokoro ONNX weights not found"):
        async for _ in provider.stream_pcm(_clauses("Hello."), voice="af_heart"):
            pass


@pytest.mark.anyio
async def test_piper_and_cloud_ws_unconfigured_and_no_secret_leak(tmp_path: Path) -> None:
    piper = PiperTTSProvider(models_dir=tmp_path / "empty_models")
    assert piper.get_status()["ready"] is False
    with pytest.raises(TTSUnavailableError, match="Piper voice model not found"):
        async for _ in piper.stream_pcm(_clauses("Hello."), voice="en_US-lessac-medium"):
            pass

    secret_token = "cld-tts-supersecret-998877"
    settings = SettingsStore(path=tmp_path / "settings.json")
    settings.update(
        SettingsUpdateRequest(
            tts=TTSSettingsUpdate(
                provider="cloud_ws",
                cloud_ws_url="",
                cloud_api_key=secret_token,
            )
        )
    )
    cloud = CloudWSTTSProvider(settings)
    status = cloud.get_status()
    assert status["ready"] is False
    assert secret_token not in json.dumps(status)

    with pytest.raises(TTSUnavailableError) as exc_info:
        async for _ in cloud.stream_pcm(_clauses("Hello."), voice="nova"):
            pass
    assert secret_token not in str(exc_info.value)

    # Reject insecure non-localhost ws:// URL
    settings.update(
        SettingsUpdateRequest(
            tts=TTSSettingsUpdate(cloud_ws_url="ws://remote.example.com/tts"),
        )
    )
    with pytest.raises(TTSUnavailableError, match="wss://"):
        async for _ in cloud.stream_pcm(_clauses("Hello."), voice="nova"):
            pass


def test_router_switches_providers_dynamically_and_status_endpoint(
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setenv("JAMOVAI_DEV_SETTINGS_ENABLED", "true")
    settings = SettingsStore(path=tmp_path / "settings.json")
    router = TTSProviderRouter(settings, models_dir=tmp_path / "models")
    app = create_app(settings_store=settings, tts_provider=router)
    client = TestClient(app)

    assert router.name == "kokoro"
    res1 = client.get("/api/tts/status")
    assert res1.status_code == 200
    assert res1.json()["provider"] == "kokoro"
    assert res1.json()["ready"] is False

    # Switch to piper via settings API -> router picks it up immediately
    client.put("/api/settings", json={"tts": {"provider": "piper", "voice": "en_US-lessac-medium"}})
    assert router.name == "piper"
    res2 = client.get("/api/tts/status")
    assert res2.json()["provider"] == "piper"

    # Switch to cloud_ws with a secret -> ready=True, zero secret in status response
    secret = "cloud-key-never-echo-5544"
    client.put(
        "/api/settings",
        json={
            "tts": {
                "provider": "cloud_ws",
                "cloud_ws_url": "wss://tts.example.test/ws",
                "cloud_api_key": secret,
            }
        },
    )
    assert router.name == "cloud_ws"
    res3 = client.get("/api/tts/status")
    assert res3.status_code == 200
    assert res3.json()["provider"] == "cloud_ws"
    assert res3.json()["ready"] is True
    assert secret not in res3.text
