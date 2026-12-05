"""Shared pytest fixtures isolating unit tests from local weights and root .env."""

from __future__ import annotations

from pathlib import Path

import pytest

_ENV_VARS_TO_CLEAR = (
    "JAMOVAI_KOKORO_MODEL_PATH",
    "JAMOVAI_KOKORO_VOICES_PATH",
    "JAMOVAI_DEV_SETTINGS_ENABLED",
    "JAMOVAI_LOCAL_LLM_ENABLED",
    "JAMOVAI_LOCAL_LLM_BASE_URL",
    "JAMOVAI_LOCAL_LLM_MODEL",
    "JAMOVAI_LOCAL_LLM_API_KEY",
    "JAMOVAI_LLM_BASE_URL",
    "JAMOVAI_LLM_MODEL",
    "JAMOVAI_LLM_API_KEY",
    "JAMOVAI_TTS_PROVIDER",
    "JAMOVAI_TTS_VOICE",
    "JAMOVAI_TTS_SPEED",
    "JAMOVAI_TTS_CLOUD_WS_URL",
    "JAMOVAI_TTS_CLOUD_API_KEY",
)


@pytest.fixture(autouse=True)
def _isolate_local_runtime(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    """Isolate unit tests from local ONNX weights and developer root .env files."""
    monkeypatch.setenv("JAMOVAI_MODELS_DIR", str(tmp_path / "models"))
    monkeypatch.setenv("JAMOVAI_ENV_FILE", str(tmp_path / ".env.missing"))
    for key in _ENV_VARS_TO_CLEAR:
        monkeypatch.delenv(key, raising=False)
