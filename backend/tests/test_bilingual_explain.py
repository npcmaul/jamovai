"""Tests for S4.2.a bilingual EN/ID explain pipeline, partitioned cache, and Kokoro guard."""

from __future__ import annotations

import contextlib
import sqlite3
from collections.abc import AsyncIterator
from pathlib import Path
from typing import Any

import pytest
from fastapi.testclient import TestClient
from pydantic import ValidationError

from app.config import SettingsStore
from app.explain.cache import StaticConceptCache
from app.explain.prompts import build_explain_prompts
from app.explain.service import KOKORO_ID_UNAVAILABLE_MSG
from app.explain.text_pipeline import ClauseChunker, sanitize_for_speech
from app.llm.client import OpenAICompatibleLLMClient
from app.main import create_app
from app.schemas.explain import ExplainContextPayload, ExplainTarget
from app.tts.stub_provider import DeterministicStubTTSProvider


class _MockIndonesianLLM:
    def __init__(self, chunks: list[str] | None = None) -> None:
        self._chunks = chunks or [
            "Nilai p sama dengan 0.03 menunjukkan perbedaan yang nyata. ",
            "Kelompok Spaced rata-rata lebih tinggi.",
        ]
        self.call_count = 0
        self.prompts: list[tuple[str, str]] = []

    async def stream_explanation(
        self,
        system_prompt: str,
        user_prompt: str,
    ) -> AsyncIterator[str]:
        self.call_count += 1
        self.prompts.append((system_prompt, user_prompt))
        for chunk in self._chunks:
            yield chunk


def _live_payload(
    request_id: str,
    *,
    language: str = "id",
    mode: str = "spoken_concise",
    audio_enabled: bool = False,
    target_id: str = "ttest.results.student.p",
    with_analysis: bool = True,
) -> dict[str, Any]:
    payload: dict[str, Any] = {
        "request_id": request_id,
        "mode": mode,
        "user_level": "beginner",
        "language": language,
        "audio_enabled": audio_enabled,
        "target": {
            "id": target_id,
            "kind": "option_control" if not with_analysis else "table_cell",
            "label": "Student's t p-value",
            "value": 0.029 if with_analysis else None,
            "parent_component": "Results Table",
        },
    }
    if with_analysis:
        payload["analysis"] = {
            "test_id": "independent_ttest",
            "dependent_var": "exam_score",
            "grouping_var": "study_method",
            "group_order": ["Crammed", "Spaced"],
            "n_used": 48,
            "n_missing": 0,
            "groups": [
                {"name": "Crammed", "n": 24, "mean": 75.8, "sd": 14.0, "median": 76.0},
                {"name": "Spaced", "n": 24, "mean": 83.0, "sd": 7.0, "median": 81.7},
            ],
            "options_enabled": ["student_t", "welch_t", "levene"],
        }
        payload["results_summary"] = {"student_p": 0.0288, "welch_p": 0.0306}
    return payload


def _drain_until_done(ws: Any) -> list[dict[str, Any]]:
    frames: list[dict[str, Any]] = []
    while True:
        msg = ws.receive_json()
        frames.append(msg)
        if msg["type"] in {"done", "error", "cancelled"}:
            return frames


def test_schema_language_validation_and_ws_rejection(tmp_path: Path) -> None:
    default_payload = ExplainContextPayload(
        request_id="req_en",
        target=ExplainTarget(
            id="ttest.option.levene",
            kind="option_control",
            label="Levene's",
            parent_component="Options",
        ),
    )
    assert default_payload.language == "en"

    id_payload = ExplainContextPayload.model_validate(
        _live_payload("req_id", language="id", with_analysis=False)
    )
    assert id_payload.language == "id"

    with pytest.raises(ValidationError):
        ExplainContextPayload.model_validate(
            _live_payload("req_fr", language="fr", with_analysis=False)
        )

    app = create_app(
        settings_store=SettingsStore(path=tmp_path / "settings.json"),
        concept_cache=StaticConceptCache(path=tmp_path / "cache.db"),
    )
    with TestClient(app).websocket_connect("/ws/explain") as ws:
        ws.send_json(
            {
                "type": "explain_request",
                "payload": _live_payload("req_bad", language="fr", with_analysis=False),
            }
        )
        frames = _drain_until_done(ws)
        assert frames[-1]["type"] == "error"
        assert frames[-1]["code"] == "invalid_payload"

        ws.send_json(
            {
                "type": "speak_text",
                "request_id": "spk_bad",
                "text": "Halo",
                "language": "fr",
            }
        )
        spk_frames = _drain_until_done(ws)
        assert spk_frames[-1]["type"] == "error"
        assert spk_frames[-1]["code"] == "invalid_payload"


def test_legacy_sqlite_cache_migrates_and_partitions_en_and_id(tmp_path: Path) -> None:
    db_path = tmp_path / "legacy_cache.db"
    with contextlib.closing(sqlite3.connect(str(db_path))) as conn, conn:
        conn.execute(
            """
            CREATE TABLE static_concepts (
                concept_id TEXT PRIMARY KEY,
                text TEXT NOT NULL,
                audio_pcm BLOB,
                sample_rate INTEGER,
                updated_at REAL NOT NULL
            )
            """
        )
        conn.execute(
            """
            CREATE TABLE static_concept_audio (
                concept_id TEXT NOT NULL,
                provider TEXT NOT NULL,
                voice TEXT NOT NULL,
                speed_key TEXT NOT NULL,
                sample_rate INTEGER NOT NULL,
                audio_pcm BLOB NOT NULL,
                updated_at REAL NOT NULL,
                PRIMARY KEY (concept_id, provider, voice, speed_key)
            )
            """
        )
        conn.execute(
            "INSERT INTO static_concepts VALUES (?, ?, NULL, NULL, ?)",
            ("custom.legacy.item", "Legacy English text", 1.0),
        )
        conn.execute(
            "INSERT INTO static_concept_audio VALUES (?, ?, ?, ?, ?, ?, ?)",
            ("custom.legacy.item", "stub", "af_heart", "1.00", 24000, b"\x01\x02\x03\x04", 1.0),
        )
        conn.commit()

    cache = StaticConceptCache(path=db_path)
    legacy_en = cache.get("custom.legacy.item")
    assert legacy_en is not None
    assert legacy_en.language == "en"
    assert legacy_en.text == "Legacy English text"
    assert cache.get("custom.legacy.item", language="id") is None

    seed_en = cache.get("ttest.option.levene", language="en")
    assert seed_en is not None and "Levene" in seed_en.text
    assert cache.get("ttest.option.levene", language="id") is None

    cache.put("custom.legacy.item", "Teks Indonesia baru", language="id")
    en_after = cache.get("custom.legacy.item", language="en")
    assert en_after is not None and en_after.text == "Legacy English text"
    id_entry = cache.get("custom.legacy.item", language="id")
    assert id_entry is not None and id_entry.text == "Teks Indonesia baru"

    legacy_audio = cache.get_audio("custom.legacy.item", "stub", "af_heart", 1.0)
    assert legacy_audio is not None and legacy_audio.audio_pcm == b"\x01\x02\x03\x04"
    assert cache.get_audio("custom.legacy.item", "stub", "af_heart", 1.0, language="id") is None
    cache.put_audio(
        "custom.legacy.item", "piper", "id_voice", 1.0, 22050, b"\x05\x06", language="id"
    )
    id_audio = cache.get_audio(
        "custom.legacy.item", "piper", "id_voice", 1.0, language="id"
    )
    assert id_audio is not None and id_audio.audio_pcm == b"\x05\x06"


def test_tier1_read_through_id_mode_and_offline_isolation(tmp_path: Path) -> None:
    cache = StaticConceptCache(path=tmp_path / "cache.db")
    offline_settings = SettingsStore(path=tmp_path / "offline_settings.json")
    offline_app = create_app(
        settings_store=offline_settings,
        llm_client=OpenAICompatibleLLMClient(offline_settings),
        concept_cache=cache,
    )
    with TestClient(offline_app).websocket_connect("/ws/explain") as ws:
        ws.send_json(
            {
                "type": "explain_request",
                "payload": _live_payload(
                    "id_offline_1",
                    language="id",
                    mode="static_concept",
                    target_id="ttest.option.levene",
                    with_analysis=False,
                ),
            }
        )
        offline_frames = _drain_until_done(ws)

    assert offline_frames[0]["source"] == "local_context_fallback"
    assert "Levene" in offline_frames[-1]["full_text"]
    assert cache.get("ttest.option.levene", language="id") is None

    id_llm = _MockIndonesianLLM(["Uji Levene memeriksa kesamaan sebaran dua kelompok."])
    online_app = create_app(
        settings_store=SettingsStore(path=tmp_path / "online_settings.json"),
        llm_client=id_llm,
        concept_cache=cache,
    )
    with TestClient(online_app).websocket_connect("/ws/explain") as ws:
        ws.send_json(
            {
                "type": "explain_request",
                "payload": _live_payload(
                    "id_miss_1",
                    language="id",
                    mode="static_concept",
                    target_id="ttest.option.levene",
                    with_analysis=False,
                ),
            }
        )
        first_frames = _drain_until_done(ws)

        ws.send_json(
            {
                "type": "explain_request",
                "payload": _live_payload(
                    "id_hit_2",
                    language="id",
                    mode="static_concept",
                    target_id="ttest.option.levene",
                    with_analysis=False,
                ),
            }
        )
        second_frames = _drain_until_done(ws)

        ws.send_json(
            {
                "type": "explain_request",
                "payload": _live_payload(
                    "en_hit_3",
                    language="en",
                    mode="static_concept",
                    target_id="ttest.option.levene",
                    with_analysis=False,
                ),
            }
        )
        en_frames = _drain_until_done(ws)

    assert id_llm.call_count == 1
    assert first_frames[-1]["source"] == "llm_stream"
    assert "Uji Levene" in first_frames[-1]["full_text"]
    assert second_frames[-1]["source"] == "tier1_cache"
    assert second_frames[-1]["latency_ms"] < 50.0
    assert "Uji Levene" in second_frames[-1]["full_text"]
    assert en_frames[-1]["source"] == "tier1_cache"
    assert "equal variances" in en_frames[-1]["full_text"]


def test_prompts_and_text_pipeline_respect_language_without_en_regression() -> None:
    en_payload = ExplainContextPayload.model_validate(
        _live_payload("p_en", language="en", with_analysis=True)
    )
    en_sys, en_user = build_explain_prompts(en_payload)
    assert "Use plain spoken English only" in en_sys
    assert "BAHASA INDONESIA" not in en_sys
    assert "output language: Bahasa Indonesia" not in en_user

    id_payload = ExplainContextPayload.model_validate(
        _live_payload("p_id", language="id", with_analysis=True)
    )
    id_sys, id_user = build_explain_prompts(id_payload)
    assert "LANGUAGE RULE (BAHASA INDONESIA)" in id_sys
    assert "Use plain spoken English only" not in id_sys
    assert "output language: Bahasa Indonesia" in id_user

    id_eli5 = id_payload.model_copy(
        update={
            "comprehension_tier": "confused",
            "refinement_direction": "simpler",
            "revision_step": 2,
        }
    )
    id_eli5_sys, _ = build_explain_prompts(id_eli5)
    assert "INDONESIAN ELI5 RULE" in id_eli5_sys
    assert "Bahasa Indonesia with zero technical jargon" in id_eli5_sys

    assert sanitize_for_speech("p = 0.03 and p < .001", language="en") == (
        "p equals 0.03 and p less than 0.001"
    )
    assert sanitize_for_speech("p = 0.03 dan χ² ≤ 5, p ≥ 0.05", language="id") == (
        "p sama dengan 0.03 dan chi kuadrat lebih kecil atau sama dengan 5, "
        "p lebih besar atau sama dengan 0.05"
    )
    chunker = ClauseChunker(language="id")
    clauses = chunker.push("Hasil p < 0.05. ") + chunker.flush()
    assert clauses == ["Hasil p kurang dari 0.05."]


def test_kokoro_id_tts_guard_and_piper_stub_passthrough(tmp_path: Path) -> None:
    class _KokoroNamedStub(DeterministicStubTTSProvider):
        name = "kokoro"

    kokoro_stub = _KokoroNamedStub(chunks_per_clause=1)
    cache = StaticConceptCache(path=tmp_path / "cache.db")
    cache.put("ttest.option.levene", "Uji Levene dalam Bahasa Indonesia.", language="id")

    app_kokoro = create_app(
        settings_store=SettingsStore(path=tmp_path / "settings_k.json"),
        llm_client=_MockIndonesianLLM(["Hasil menunjukkan p = 0.02."]),
        concept_cache=cache,
        tts_provider=kokoro_stub,
    )
    with TestClient(app_kokoro).websocket_connect("/ws/explain") as ws:
        # 1. Live LLM stream in id mode
        ws.send_json(
            {
                "type": "explain_request",
                "payload": _live_payload("k_live", language="id", audio_enabled=True),
            }
        )
        live_frames = _drain_until_done(ws)
        assert any(
            f["type"] == "audio_status"
            and f["status"] == "unavailable"
            and f["message"] == KOKORO_ID_UNAVAILABLE_MSG
            for f in live_frames
        )
        assert not any(f["type"] == "audio_chunk" for f in live_frames)

        # 2. Tier-1 cache hit in id mode
        ws.send_json(
            {
                "type": "explain_request",
                "payload": _live_payload(
                    "k_t1",
                    language="id",
                    mode="static_concept",
                    audio_enabled=True,
                    target_id="ttest.option.levene",
                    with_analysis=False,
                ),
            }
        )
        t1_frames = _drain_until_done(ws)
        assert any(
            f["type"] == "audio_status"
            and f["status"] == "unavailable"
            and f["message"] == KOKORO_ID_UNAVAILABLE_MSG
            for f in t1_frames
        )
        assert not any(f["type"] == "audio_chunk" for f in t1_frames)

        # 3. speak_text in id mode
        ws.send_json(
            {
                "type": "speak_text",
                "request_id": "k_spk",
                "text": "Penjelasan singkat.",
                "language": "id",
            }
        )
        spk_frames = _drain_until_done(ws)
        assert any(
            f["type"] == "audio_status"
            and f["status"] == "unavailable"
            and f["message"] == KOKORO_ID_UNAVAILABLE_MSG
            for f in spk_frames
        )
        assert not any(f["type"] == "audio_chunk" for f in spk_frames)

    assert kokoro_stub.call_count == 0

    # 4. Local fallback in id mode with Kokoro
    offline_settings = SettingsStore(path=tmp_path / "settings_off.json")
    app_kokoro_offline = create_app(
        settings_store=offline_settings,
        llm_client=OpenAICompatibleLLMClient(offline_settings),
        concept_cache=StaticConceptCache(path=tmp_path / "cache_off.db"),
        tts_provider=kokoro_stub,
    )
    with TestClient(app_kokoro_offline).websocket_connect("/ws/explain") as ws:
        ws.send_json(
            {
                "type": "explain_request",
                "payload": _live_payload("k_fb", language="id", audio_enabled=True),
            }
        )
        fb_frames = _drain_until_done(ws)
        assert any(
            f["type"] == "audio_status"
            and f["status"] == "unavailable"
            and f["message"] == KOKORO_ID_UNAVAILABLE_MSG
            for f in fb_frames
        )
        assert not any(f["type"] == "audio_chunk" for f in fb_frames)
    assert kokoro_stub.call_count == 0

    # 5. Non-Kokoro (e.g. Piper) plays normally in id mode
    class _PiperNamedStub(DeterministicStubTTSProvider):
        name = "piper"

    piper_stub = _PiperNamedStub(chunks_per_clause=1)
    app_piper = create_app(
        settings_store=SettingsStore(path=tmp_path / "settings_p.json"),
        llm_client=_MockIndonesianLLM(["Hasil menunjukkan p = 0.02."]),
        concept_cache=cache,
        tts_provider=piper_stub,
    )
    with TestClient(app_piper).websocket_connect("/ws/explain") as ws:
        ws.send_json(
            {
                "type": "explain_request",
                "payload": _live_payload("p_live", language="id", audio_enabled=True),
            }
        )
        piper_frames = _drain_until_done(ws)
        assert any(f["type"] == "audio_chunk" for f in piper_frames)
        ws.send_json(
            {
                "type": "speak_text",
                "request_id": "p_spk",
                "text": "Penjelasan p = 0.02.",
                "language": "id",
            }
        )
        piper_spk_frames = _drain_until_done(ws)
        assert any(f["type"] == "audio_chunk" for f in piper_spk_frames)

    assert piper_stub.call_count == 2
