"""Tests for secure local BYOK settings persistence, masking, and permissions."""

from __future__ import annotations

import json
import stat
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from app.main import create_app


def test_settings_locked_when_dev_settings_disabled(
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    settings_file = tmp_path / ".local" / "settings.json"
    monkeypatch.setenv("JAMOVAI_SETTINGS_PATH", str(settings_file))
    monkeypatch.setenv("JAMOVAI_DEV_SETTINGS_ENABLED", "false")
    client = TestClient(create_app())

    assert client.get("/api/settings").status_code == 403
    assert client.put("/api/settings", json={"tts": {"speed": 1.1}}).status_code == 403
    assert client.get("/api/dev/settings").status_code == 403
    assert client.put("/api/dev/settings", json={"tts": {"speed": 1.1}}).status_code == 403


def test_settings_defaults_save_permissions_and_masking(
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    settings_file = tmp_path / ".local" / "settings.json"
    monkeypatch.setenv("JAMOVAI_SETTINGS_PATH", str(settings_file))
    monkeypatch.setenv("JAMOVAI_DEV_SETTINGS_ENABLED", "true")
    client = TestClient(create_app())

    # Safe defaults when settings file does not exist yet
    initial = client.get("/api/settings")
    assert initial.status_code == 200
    body = initial.json()
    assert body["llm"] == {
        "base_url": "https://api.openai.com/v1",
        "model": "gpt-4o-mini",
        "has_api_key": False,
        "api_key_preview": "",
    }
    assert body["tts"] == {
        "provider": "kokoro",
        "voice": "af_heart",
        "speed": 1.0,
        "cloud_ws_url": "",
        "has_cloud_api_key": False,
        "cloud_api_key_preview": "",
    }
    assert not settings_file.exists()

    # Save API keys and verify response never contains raw secret
    llm_secret = "sk-proj-supersecret9876543210"
    cloud_secret = "tts-short"
    updated = client.put(
        "/api/settings",
        json={
            "llm": {
                "base_url": "https://openrouter.ai/api/v1",
                "model": "google/gemini-2.5-flash",
                "api_key": llm_secret,
            },
            "tts": {
                "provider": "cloud_ws",
                "voice": "nova",
                "speed": 1.15,
                "cloud_ws_url": "wss://tts.example.test/stream",
                "cloud_api_key": cloud_secret,
            },
        },
    )
    assert updated.status_code == 200
    assert llm_secret not in updated.text
    assert cloud_secret not in updated.text

    put_body = updated.json()
    assert put_body["llm"]["has_api_key"] is True
    assert put_body["llm"]["api_key_preview"] == "sk-...3210"
    assert put_body["tts"]["provider"] == "cloud_ws"
    assert put_body["tts"]["has_cloud_api_key"] is True
    assert put_body["tts"]["cloud_api_key_preview"] == "****"

    # Verify permissions on directory (0700) and file (0600)
    assert settings_file.exists()
    file_mode = stat.S_IMODE(settings_file.stat().st_mode)
    dir_mode = stat.S_IMODE(settings_file.parent.stat().st_mode)
    assert file_mode == 0o600
    assert dir_mode == 0o700

    # GET also never leaks plaintext secrets
    fetched = client.get("/api/settings")
    assert fetched.status_code == 200
    assert llm_secret not in fetched.text
    assert cloud_secret not in fetched.text
    assert fetched.json()["llm"]["api_key_preview"] == "sk-...3210"


def test_settings_preserve_and_clear_keys(
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    settings_file = tmp_path / "settings.json"
    monkeypatch.setenv("JAMOVAI_SETTINGS_PATH", str(settings_file))
    monkeypatch.setenv("JAMOVAI_DEV_SETTINGS_ENABLED", "true")
    client = TestClient(create_app())

    secret = "sk-keep-me-alive-9988"
    client.put("/api/settings", json={"llm": {"api_key": secret}})

    # Omitting api_key or sending null preserves existing key
    res_omit = client.put("/api/settings", json={"llm": {"model": "gpt-4.1-mini"}})
    assert res_omit.status_code == 200
    assert res_omit.json()["llm"]["has_api_key"] is True
    assert res_omit.json()["llm"]["model"] == "gpt-4.1-mini"

    res_null = client.put("/api/settings", json={"llm": {"api_key": None}})
    assert res_null.status_code == 200
    assert res_null.json()["llm"]["has_api_key"] is True
    persisted = json.loads(settings_file.read_text(encoding="utf-8"))
    assert persisted["llm"]["api_key"] == secret

    # Explicit clear_api_key clears key
    res_clear = client.put("/api/settings", json={"llm": {"clear_api_key": True}})
    assert res_clear.status_code == 200
    assert res_clear.json()["llm"]["has_api_key"] is False
    assert res_clear.json()["llm"]["api_key_preview"] == ""

    # Re-set and clear via explicit empty string ""
    client.put("/api/settings", json={"llm": {"api_key": secret}})
    res_empty = client.put("/api/settings", json={"llm": {"api_key": ""}})
    assert res_empty.status_code == 200
    assert res_empty.json()["llm"]["has_api_key"] is False

    # Invalid TTS speed rejected with 422
    bad_speed = client.put("/api/settings", json={"tts": {"speed": 5.0}})
    assert bad_speed.status_code == 422
