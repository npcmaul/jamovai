"""WebSocket tests for Slice 1.3 concurrent LLM->TTS pipelining, audio cache, and barge-in."""

from __future__ import annotations

import asyncio
import base64
from collections.abc import AsyncIterator
from pathlib import Path
from typing import Any

from fastapi.testclient import TestClient

from app.config import SettingsStore
from app.explain.cache import StaticConceptCache
from app.main import create_app
from app.tts.base import AudioChunk, TTSUnavailableError
from app.tts.stub_provider import DeterministicStubTTSProvider


def _live_payload(
    request_id: str,
    *,
    target_id: str = "ttest.results.student.p",
    audio_enabled: bool = True,
) -> dict[str, Any]:
    return {
        "request_id": request_id,
        "mode": "spoken_concise",
        "user_level": "beginner",
        "audio_enabled": audio_enabled,
        "target": {
            "id": target_id,
            "kind": "table_cell",
            "label": "Student's t p-value",
            "value": 0.02883,
            "parent_component": "Independent Samples T-Test Results Table",
        },
        "analysis": {
            "test_id": "independent_ttest",
            "dependent_var": "exam_score",
            "grouping_var": "study_method",
            "group_order": ["Crammed", "Spaced"],
            "n_used": 48,
            "n_missing": 0,
            "groups": [
                {"name": "Crammed", "n": 24, "mean": 75.8, "sd": 14.0},
                {"name": "Spaced", "n": 24, "mean": 83.01, "sd": 7.01},
            ],
            "options_enabled": ["student_t", "welch_t", "levene"],
        },
        "diagnostics": {
            "levene_p": 0.00821,
            "equal_variance_violated": True,
            "recommended_test": "welch",
        },
        "results_summary": {
            "student_p": 0.02883,
            "welch_p": 0.03061,
            "welch_df": 33.83,
        },
    }


def test_ws_true_concurrent_llm_to_tts_pipelining(tmp_path: Path) -> None:
    """Audio for clause 0 MUST arrive BEFORE clause 2 is even released by the LLM."""
    release_second_clause = asyncio.Event()
    second_clause_released = False

    class _GatedTwoClauseLLM:
        async def stream_explanation(
            self,
            system_prompt: str,
            user_prompt: str,
        ) -> AsyncIterator[str]:
            yield "Levene's test failed at p = 0.008. "
            await release_second_clause.wait()
            yield "Read Welch's row at p = 0.031 instead."

    stub_tts = DeterministicStubTTSProvider(chunks_per_clause=1, sample_rate=24000)
    app = create_app(
        settings_store=SettingsStore(path=tmp_path / "settings.json"),
        llm_client=_GatedTwoClauseLLM(),
        concept_cache=StaticConceptCache(path=tmp_path / "cache.db"),
        tts_provider=stub_tts,
    )
    client = TestClient(app)

    clause0_audio_before_release = False
    frames: list[dict[str, Any]] = []

    with client.websocket_connect("/ws/explain") as ws:
        ws.send_json({"type": "explain_request", "payload": _live_payload("exp_pipe_1")})

        while True:
            msg = ws.receive_json()
            frames.append(msg)
            if (
                msg["type"] == "audio_chunk"
                and msg["clause_index"] == 0
                and not second_clause_released
            ):
                clause0_audio_before_release = True
                second_clause_released = True
                release_second_clause.set()
            if msg["type"] == "done":
                break

    assert clause0_audio_before_release is True
    audio_chunks = [f for f in frames if f["type"] == "audio_chunk"]
    assert len(audio_chunks) == 2
    assert [c["clause_index"] for c in audio_chunks] == [0, 1]
    assert frames[-1]["ttfa_ms"] is not None
    assert frames[-1]["ttfa_ms"] >= 0.0
    for chunk in audio_chunks:
        pcm = base64.b64decode(chunk["data_b64"])
        assert len(pcm) > 0 and len(pcm) % 2 == 0


def test_ws_rapid_three_click_barge_in_cancels_llm_and_tts(tmp_path: Path) -> None:
    """3 rapid explain requests cancel #1 & #2 cleanly across both LLM and TTS."""

    class _ThreeClickLLM:
        def __init__(self) -> None:
            self.calls = 0
            self.cancelled = 0

        async def stream_explanation(
            self,
            system_prompt: str,
            user_prompt: str,
        ) -> AsyncIterator[str]:
            self.calls += 1
            call_num = self.calls
            try:
                if call_num in (1, 2):
                    yield f"Request {call_num} first clause. "
                    await asyncio.sleep(5.0)
                    yield f"Request {call_num} unreachable clause."
                else:
                    yield "Final click three explanation. "
                    yield "Zero overlap guaranteed."
            except asyncio.CancelledError:
                self.cancelled += 1
                raise

    llm = _ThreeClickLLM()
    stub_tts = DeterministicStubTTSProvider(chunk_delay_s=0.05, chunks_per_clause=4)
    app = create_app(
        settings_store=SettingsStore(path=tmp_path / "settings.json"),
        llm_client=llm,
        concept_cache=StaticConceptCache(path=tmp_path / "cache.db"),
        tts_provider=stub_tts,
    )
    client = TestClient(app)

    collected: list[dict[str, Any]] = []
    with client.websocket_connect("/ws/explain") as ws:
        # Click 1 -> wait until its first clause starts TTS, then barge in with Click 2
        ws.send_json({"type": "explain_request", "payload": _live_payload("req_1")})
        while True:
            msg = ws.receive_json()
            collected.append(msg)
            if msg["type"] == "audio_chunk" and msg["request_id"] == "req_1":
                break

        # Click 2 -> wait for cancelled(req_1) + first audio of req_2, then barge in with Click 3
        ws.send_json({"type": "explain_request", "payload": _live_payload("req_2")})
        while True:
            msg = ws.receive_json()
            collected.append(msg)
            if msg["type"] == "audio_chunk" and msg["request_id"] == "req_2":
                break

        # Click 3 -> let run to completion
        ws.send_json({"type": "explain_request", "payload": _live_payload("req_3")})
        req3_frames: list[dict[str, Any]] = []
        while True:
            msg = ws.receive_json()
            collected.append(msg)
            req3_frames.append(msg)
            if msg["type"] == "done" and msg["request_id"] == "req_3":
                break

    cancelled_ids = [f["request_id"] for f in collected if f["type"] == "cancelled"]
    assert "req_1" in cancelled_ids
    assert "req_2" in cancelled_ids
    assert llm.cancelled == 2
    assert stub_tts.cancelled_count == 2

    # After req_2 is cancelled, every remaining frame MUST belong strictly to req_3
    cancel_req2_idx = next(
        i for i, f in enumerate(req3_frames) if f == {"type": "cancelled", "request_id": "req_2"}
    )
    tail = req3_frames[cancel_req2_idx + 1 :]
    assert len(tail) > 0
    assert all(f["request_id"] == "req_3" for f in tail)
    assert any(f["type"] == "audio_chunk" for f in tail)
    assert tail[-1]["type"] == "done"


def test_ws_tier1_audio_cache_hit_zero_tts_on_second_call(tmp_path: Path) -> None:
    stub_tts = DeterministicStubTTSProvider(chunks_per_clause=2, sample_rate=24000)
    cache = StaticConceptCache(path=tmp_path / "cache.db")
    app = create_app(
        settings_store=SettingsStore(path=tmp_path / "settings.json"),
        concept_cache=cache,
        tts_provider=stub_tts,
    )
    client = TestClient(app)

    static_req = {
        "type": "explain_request",
        "payload": {
            "request_id": "t1_first",
            "mode": "static_concept",
            "audio_enabled": True,
            "target": {
                "id": "ttest.option.welch_t",
                "kind": "option_control",
                "label": "Welch's t",
                "parent_component": "Options Panel",
            },
        },
    }

    with client.websocket_connect("/ws/explain") as ws:
        # 1st call: synthesizes & caches audio in SQLite
        ws.send_json(static_req)
        first_frames = []
        while True:
            msg = ws.receive_json()
            first_frames.append(msg)
            if msg["type"] == "done":
                break

        assert stub_tts.call_count == 1
        assert any(
            f["type"] == "audio_status" and f["status"] == "streaming" for f in first_frames
        )
        assert any(f["type"] == "audio_chunk" for f in first_frames)

        # 2nd call: serves cached audio with 0 TTS calls and ttfa_ms < 100
        second_req = {
            **static_req,
            "payload": {**static_req["payload"], "request_id": "t1_second"},
        }
        ws.send_json(second_req)
        second_frames = []
        while True:
            msg = ws.receive_json()
            second_frames.append(msg)
            if msg["type"] == "done":
                break

    assert stub_tts.call_count == 1
    assert any(f["type"] == "audio_status" and f["status"] == "cached" for f in second_frames)
    assert any(f["type"] == "audio_chunk" for f in second_frames)
    assert second_frames[-1]["ttfa_ms"] is not None
    assert second_frames[-1]["ttfa_ms"] < 100.0


def test_ws_muted_request_skips_tts_and_graceful_degradation(tmp_path: Path) -> None:
    class _FastLLM:
        async def stream_explanation(
            self,
            system_prompt: str,
            user_prompt: str,
        ) -> AsyncIterator[str]:
            yield "Levene failed at p = 0.008. Read Welch instead."

    class _UnavailableTTS:
        name = "broken"

        async def stream_pcm(
            self,
            clauses: AsyncIterator[str],
            *,
            voice: str,
            speed: float = 1.0,
        ) -> AsyncIterator[AudioChunk]:
            raise TTSUnavailableError("Missing weights for test.")
            yield  # pragma: no cover

    # Part A: Muted -> 0 TTS calls, 0 audio_chunk frames
    stub_tts = DeterministicStubTTSProvider()
    app_muted = create_app(
        settings_store=SettingsStore(path=tmp_path / "settings_m.json"),
        llm_client=_FastLLM(),
        concept_cache=StaticConceptCache(path=tmp_path / "cache_m.db"),
        tts_provider=stub_tts,
    )
    with TestClient(app_muted).websocket_connect("/ws/explain") as ws:
        ws.send_json(
            {
                "type": "explain_request",
                "payload": _live_payload("exp_muted", audio_enabled=False),
            }
        )
        frames = []
        while True:
            msg = ws.receive_json()
            frames.append(msg)
            if msg["type"] == "done":
                break

    assert stub_tts.call_count == 0
    assert not any(f["type"] == "audio_chunk" for f in frames)
    assert any(f["type"] == "audio_status" and f["status"] == "muted" for f in frames)
    assert frames[-1]["ttfa_ms"] is None

    # Part B: TTSUnavailableError -> graceful degradation, text completes cleanly
    app_unavail = create_app(
        settings_store=SettingsStore(path=tmp_path / "settings_u.json"),
        llm_client=_FastLLM(),
        concept_cache=StaticConceptCache(path=tmp_path / "cache_u.db"),
        tts_provider=_UnavailableTTS(),
    )
    with TestClient(app_unavail).websocket_connect("/ws/explain") as ws:
        ws.send_json(
            {
                "type": "explain_request",
                "payload": _live_payload("exp_unavail", audio_enabled=True),
            }
        )
        frames_u = []
        while True:
            msg = ws.receive_json()
            frames_u.append(msg)
            if msg["type"] == "done":
                break

    assert any(f["type"] == "audio_status" and f["status"] == "unavailable" for f in frames_u)
    assert frames_u[-1]["ttfa_ms"] is None
    assert "Welch" in frames_u[-1]["full_text"]
