"""WebSocket tests for /ws/explain: Tier-1 cache, LLM stream, cancellation, and BYOK error."""

from __future__ import annotations

import asyncio
from collections.abc import AsyncIterator
from pathlib import Path
from typing import Any

from fastapi.testclient import TestClient

from app.config import SettingsStore
from app.explain.cache import StaticConceptCache
from app.llm.client import OpenAICompatibleLLMClient
from app.main import create_app


class _MockStreamingLLM:
    def __init__(self, chunks: list[str], delay_s: float = 0.0) -> None:
        self._chunks = chunks
        self._delay_s = delay_s
        self.call_count = 0
        self.cancelled_count = 0

    async def stream_explanation(
        self,
        system_prompt: str,
        user_prompt: str,
    ) -> AsyncIterator[str]:
        self.call_count += 1
        try:
            for chunk in self._chunks:
                if self._delay_s > 0:
                    await asyncio.sleep(self._delay_s)
                yield chunk
        except asyncio.CancelledError:
            self.cancelled_count += 1
            raise


class _ScriptedSlowThenFastLLM:
    def __init__(self) -> None:
        self.call_count = 0
        self.first_cancelled = False

    async def stream_explanation(
        self,
        system_prompt: str,
        user_prompt: str,
    ) -> AsyncIterator[str]:
        self.call_count += 1
        call_num = self.call_count
        if call_num == 1:
            try:
                yield "Slow first sentence "
                await asyncio.sleep(5.0)
                yield "that should never arrive."
            except asyncio.CancelledError:
                self.first_cancelled = True
                raise
        else:
            yield "Fast replacement explanation for Welch's t. "
            yield "Variance violation handled."


def _live_payload(request_id: str, target_id: str = "ttest.results.student.p") -> dict[str, Any]:
    return {
        "request_id": request_id,
        "mode": "spoken_concise",
        "user_level": "beginner",
        "target": {
            "id": target_id,
            "kind": "table_cell",
            "label": "Student's t p-value",
            "value": 0.029,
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
                {"name": "Crammed", "n": 24, "mean": 75.8, "sd": 14.0, "median": 76.0},
                {"name": "Spaced", "n": 24, "mean": 83.0, "sd": 7.0, "median": 81.7},
            ],
            "options_enabled": ["student_t", "welch_t", "levene", "shapiro_wilk", "cohens_d"],
        },
        "diagnostics": {
            "levene_p": 0.0082,
            "equal_variance_violated": True,
            "shapiro_p_min": 0.367,
            "normality_violated": False,
            "recommended_test": "welch",
        },
        "results_summary": {
            "student_t": -2.257,
            "student_df": 46.0,
            "student_p": 0.0288,
            "welch_t": -2.257,
            "welch_df": 33.83,
            "welch_p": 0.0306,
            "cohens_d": -0.651,
        },
    }


def test_ws_tier1_cache_hit_fast_and_zero_llm_calls(tmp_path: Path) -> None:
    mock_llm = _MockStreamingLLM(["Should never be called."])
    cache = StaticConceptCache(path=tmp_path / "cache.db")
    app = create_app(
        settings_store=SettingsStore(path=tmp_path / "settings.json"),
        llm_client=mock_llm,
        concept_cache=cache,
    )
    client = TestClient(app)

    with client.websocket_connect("/ws/explain") as ws:
        # Case 1: analysis=None
        ws.send_json(
            {
                "type": "explain_request",
                "payload": {
                    "request_id": "exp_t1_a",
                    "mode": "spoken_concise",
                    "target": {
                        "id": "ttest.option.levene",
                        "kind": "option_control",
                        "label": "Homogeneity test (Levene's)",
                        "parent_component": "T-Test Options Panel",
                    },
                },
            }
        )
        frames = []
        while True:
            msg = ws.receive_json()
            frames.append(msg)
            if msg["type"] == "done":
                break

        assert frames[0]["type"] == "explain_start"
        assert frames[0]["source"] == "tier1_cache"
        done_frame = frames[-1]
        assert done_frame["source"] == "tier1_cache"
        assert done_frame["latency_ms"] < 50.0
        assert "Levene" in done_frame["full_text"]
        assert any(f["type"] == "clause_ready" for f in frames)

        # Case 2: explicit mode="static_concept" even with full live analysis attached
        payload = _live_payload("exp_t1_b")
        payload["mode"] = "static_concept"
        ws.send_json({"type": "explain_request", "payload": payload})
        frames_b = []
        while True:
            msg = ws.receive_json()
            frames_b.append(msg)
            if msg["type"] == "done":
                break

        assert frames_b[-1]["source"] == "tier1_cache"
        assert frames_b[-1]["latency_ms"] < 50.0

    assert mock_llm.call_count == 0


def test_ws_mocked_llm_streams_deltas_and_sanitized_clauses(tmp_path: Path) -> None:
    mock_llm = _MockStreamingLLM(
        [
            "**Watch out:** Levene's test failed at `p = 0.008`. ",
            "Read Welch's row where p = 0.031 instead!",
        ]
    )
    app = create_app(
        settings_store=SettingsStore(path=tmp_path / "settings.json"),
        llm_client=mock_llm,
        concept_cache=StaticConceptCache(path=tmp_path / "cache.db"),
    )
    client = TestClient(app)

    with client.websocket_connect("/ws/explain") as ws:
        ws.send_json({"type": "explain_request", "payload": _live_payload("exp_stream_1")})
        frames = []
        while True:
            msg = ws.receive_json()
            frames.append(msg)
            if msg["type"] == "done":
                break

    assert frames[0]["type"] == "explain_start"
    assert frames[0]["source"] == "llm_stream"
    deltas = [f for f in frames if f["type"] == "text_delta"]
    clauses = [f for f in frames if f["type"] == "clause_ready"]
    assert len(deltas) == 2
    assert len(clauses) == 2
    assert "**" not in clauses[0]["text"]
    assert "`" not in clauses[0]["text"]
    assert "p equals 0.008" in clauses[0]["text"]
    assert "p equals 0.031" in clauses[1]["text"]
    assert frames[-1]["source"] == "llm_stream"
    assert mock_llm.call_count == 1


def test_ws_explicit_cancel_and_rapid_barge_in_replacement(tmp_path: Path) -> None:
    # Part A: explicit cancel frame interrupts slow stream cleanly
    slow_llm = _MockStreamingLLM(["First slow chunk ", "second slow chunk."], delay_s=0.15)
    app = create_app(
        settings_store=SettingsStore(path=tmp_path / "settings_a.json"),
        llm_client=slow_llm,
        concept_cache=StaticConceptCache(path=tmp_path / "cache_a.db"),
    )
    client = TestClient(app)

    with client.websocket_connect("/ws/explain") as ws:
        ws.send_json({"type": "explain_request", "payload": _live_payload("exp_cancel_1")})
        # Wait until first delta arrives so the task is definitely mid-stream
        while True:
            msg = ws.receive_json()
            if msg["type"] == "text_delta":
                break
        ws.send_json({"type": "cancel", "request_id": "exp_cancel_1"})
        cancel_msg = ws.receive_json()
        assert cancel_msg == {"type": "cancelled", "request_id": "exp_cancel_1"}

    assert slow_llm.cancelled_count == 1

    # Part B: rapid second explain_request cancels first task and completes with zero interleaving
    scripted_llm = _ScriptedSlowThenFastLLM()
    app2 = create_app(
        settings_store=SettingsStore(path=tmp_path / "settings_b.json"),
        llm_client=scripted_llm,
        concept_cache=StaticConceptCache(path=tmp_path / "cache_b.db"),
    )
    client2 = TestClient(app2)

    with client2.websocket_connect("/ws/explain") as ws:
        ws.send_json({"type": "explain_request", "payload": _live_payload("exp_slow_1")})
        while True:
            msg = ws.receive_json()
            if msg["type"] == "text_delta" and msg["request_id"] == "exp_slow_1":
                break

        ws.send_json(
            {
                "type": "explain_request",
                "payload": _live_payload("exp_fast_2", target_id="ttest.results.welch.p"),
            }
        )

        post_barge_frames = []
        while True:
            msg = ws.receive_json()
            post_barge_frames.append(msg)
            if msg["type"] == "done" and msg["request_id"] == "exp_fast_2":
                break

    assert scripted_llm.first_cancelled is True
    assert post_barge_frames[0] == {"type": "cancelled", "request_id": "exp_slow_1"}
    after_cancel = post_barge_frames[1:]
    assert all(frame["request_id"] == "exp_fast_2" for frame in after_cancel)
    assert "Welch's t" in after_cancel[-1]["full_text"]


def test_ws_unconfigured_byok_degrades_to_local_context_fallback(tmp_path: Path) -> None:
    settings = SettingsStore(path=tmp_path / "empty_settings.json")
    llm = OpenAICompatibleLLMClient(settings)
    app = create_app(
        settings_store=settings,
        llm_client=llm,
        concept_cache=StaticConceptCache(path=tmp_path / "cache.db"),
    )
    client = TestClient(app)

    # /ws/explain gracefully serves grounded local_context_fallback instead of exposing an API error
    with client.websocket_connect("/ws/explain") as ws:
        ws.send_json({"type": "explain_request", "payload": _live_payload("exp_nokey")})
        frames = []
        while True:
            msg = ws.receive_json()
            frames.append(msg)
            if msg["type"] == "done":
                break

    assert frames[0]["type"] == "explain_start"
    assert frames[0]["source"] == "local_context_fallback"
    done = frames[-1]
    assert done["request_id"] == "exp_nokey"
    assert done["source"] == "local_context_fallback"
    assert "Levene" in done["full_text"]
    assert "Welch" in done["full_text"]
    assert "0.008" in done["full_text"]
