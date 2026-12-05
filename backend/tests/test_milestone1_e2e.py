"""Milestone 1 end-to-end acceptance suite verifying all core exit criteria."""

from __future__ import annotations

import asyncio
import json
from collections.abc import AsyncIterator
from pathlib import Path
from typing import Any

import httpx
import pytest
from fastapi.testclient import TestClient

from app.config import SettingsStore
from app.explain.cache import StaticConceptCache
from app.explain.prompts import build_explain_prompts
from app.llm.client import OpenAICompatibleLLMClient
from app.main import create_app
from app.schemas.explain import (
    ExplainAnalysisSummary,
    ExplainContextPayload,
    ExplainDiagnosticsSummary,
    ExplainGroupSummary,
    ExplainResultsSummary,
    ExplainTarget,
)
from app.schemas.settings import LLMSettingsUpdate, SettingsUpdateRequest, TTSSettingsUpdate
from app.stats.datasets import DatasetRegistry
from app.tts.stub_provider import DeterministicStubTTSProvider


@pytest.mark.anyio
async def test_milestone1_exit_criteria_end_to_end(
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """Verify speed, diagnostic grounding, zero-leak privacy, audio cache, barge-in, secrets."""
    settings_store = SettingsStore(path=tmp_path / "settings.json")
    llm_secret = "sk-m1-e2e-never-leak-7788"
    cloud_secret = "cld-m1-e2e-never-leak-3344"
    settings_store.update(
        SettingsUpdateRequest(
            llm=LLMSettingsUpdate(
                base_url="https://api.example.test/v1",
                model="gpt-4o-mini",
                api_key=llm_secret,
            ),
            tts=TTSSettingsUpdate(
                provider="kokoro",
                voice="af_heart",
                speed=1.0,
                cloud_api_key=cloud_secret,
            ),
        )
    )

    # 1. Secret hygiene on REST endpoints (locked by default, masked when unlocked)
    stub_tts = DeterministicStubTTSProvider(chunk_delay_s=0.02, chunks_per_clause=2)
    cache = StaticConceptCache(path=tmp_path / "cache.db")
    app = create_app(
        settings_store=settings_store,
        concept_cache=cache,
        tts_provider=stub_tts,
    )
    client = TestClient(app)

    locked_resp = client.get("/api/settings")
    assert locked_resp.status_code == 403
    assert llm_secret not in locked_resp.text
    assert cloud_secret not in locked_resp.text

    monkeypatch.setenv("JAMOVAI_DEV_SETTINGS_ENABLED", "true")
    settings_resp = client.get("/api/settings")
    assert settings_resp.status_code == 200
    assert llm_secret not in settings_resp.text
    assert cloud_secret not in settings_resp.text
    monkeypatch.setenv("JAMOVAI_DEV_SETTINGS_ENABLED", "false")

    tts_status_resp = client.get("/api/tts/status")
    assert tts_status_resp.status_code == 200
    assert llm_secret not in tts_status_resp.text
    assert cloud_secret not in tts_status_resp.text

    # 2. Reactive speed (< 150 ms) with boxplot=True & python_syntax populated
    analyze_resp = client.post(
        "/api/analyze/independent-ttest",
        json={
            "dataset_id": "study_scores",
            "dependent_var": "exam_score",
            "grouping_var": "study_method",
            "options": {
                "student_t": True,
                "welch_t": True,
                "levene": True,
                "shapiro_wilk": True,
                "cohens_d": True,
                "boxplot": True,
            },
        },
    )
    assert analyze_resp.status_code == 200
    data = analyze_resp.json()
    assert data["compute_ms"] < 150.0
    assert data["diagnostics"]["equal_variance_violated"] is True
    assert data["boxplot_groups"] is not None
    assert len(data["boxplot_groups"]) == 2
    assert "stats.levene" in data["python_syntax"]

    # 3. Diagnostic grounding + Zero-leak privacy audit on student.p AND boxplot plot targets
    registry = DatasetRegistry()
    study = registry.get("study_scores")
    assert study is not None
    raw_ids = [str(row["student_id"]) for row in study.rows]

    rows_by_key = {row["test_key"]: row for row in data["ttest_rows"]}
    base_kwargs = {
        "mode": "spoken_concise",
        "user_level": "beginner",
        "analysis": ExplainAnalysisSummary(
            dependent_var=data["analysis"]["dependent_var"],
            grouping_var=data["analysis"]["grouping_var"],
            group_order=data["analysis"]["group_order"],
            n_used=data["analysis"]["n_used"],
            n_missing=data["analysis"]["n_missing"],
            groups=[
                ExplainGroupSummary(
                    name=d["name"],
                    n=d["n"],
                    mean=d["mean"],
                    sd=d["sd"],
                    median=d["median"],
                )
                for d in data["descriptives"]
            ],
            options_enabled=[
                "student_t",
                "welch_t",
                "levene",
                "shapiro_wilk",
                "cohens_d",
                "boxplot",
            ],
        ),
        "diagnostics": ExplainDiagnosticsSummary(**data["diagnostics"]),
        "results_summary": ExplainResultsSummary(
            student_t=rows_by_key["student"]["statistic"],
            student_df=rows_by_key["student"]["df"],
            student_p=rows_by_key["student"]["p_value"],
            welch_t=rows_by_key["welch"]["statistic"],
            welch_df=rows_by_key["welch"]["df"],
            welch_p=rows_by_key["welch"]["p_value"],
            cohens_d=rows_by_key["student"]["cohens_d"],
        ),
    }

    targets = [
        ExplainTarget(
            id="ttest.results.student.p",
            kind="table_cell",
            label="Student's t p-value",
            value=rows_by_key["student"]["p_value"],
            parent_component="Independent Samples T-Test Results Table",
        ),
        ExplainTarget(
            id="ttest.plot.boxplot",
            kind="plot_region",
            label="Boxplot Spread (Crammed, SD 14.00)",
            value=14.0,
            parent_component="Group Boxplot",
        ),
        ExplainTarget(
            id="ttest.plot.boxplot.median",
            kind="plot_region",
            label="Boxplot Median (Spaced)",
            value=81.7,
            parent_component="Group Boxplot",
        ),
    ]

    captured: list[str] = []

    def mock_handler(request: httpx.Request) -> httpx.Response:
        captured.append(request.content.decode("utf-8"))
        sse = (
            'data: {"choices":[{"delta":{"content":"Levene failed. Read Welch instead."}}]}\n\n'
            "data: [DONE]\n\n"
        )
        return httpx.Response(200, content=sse.encode("utf-8"))

    llm_client = OpenAICompatibleLLMClient(
        settings_store,
        transport=httpx.MockTransport(mock_handler),
    )

    for idx, target in enumerate(targets):
        payload = ExplainContextPayload(request_id=f"e2e_req_{idx}", target=target, **base_kwargs)
        sys_p, usr_p = build_explain_prompts(payload)
        if target.id == "ttest.results.student.p":
            assert "ACTIVE DIAGNOSTIC ALERT" in sys_p
            assert "Welch" in sys_p
            assert str(data["diagnostics"]["levene_p"]) in usr_p
        chunks = [c async for c in llm_client.stream_explanation(sys_p, usr_p)]
        assert "".join(chunks)

    assert len(captured) == 3
    for body in captured:
        for sid in raw_ids:
            assert sid not in body
        forbidden_tokens = (
            "student_id",
            "outliers",
            "boxplot_groups",
            "preview_rows",
            "python_syntax",
        )
        for forbidden in forbidden_tokens:
            assert forbidden not in body
        assert "levene_p" in body
        assert "welch_p" in body

    # 4. Tier-1 cached audio (< 100 ms) for new boxplot seeds + rapid 3-click barge-in
    class _BargeLLM:
        def __init__(self) -> None:
            self.calls = 0
            self.cancelled = 0

        async def stream_explanation(
            self, system_prompt: str, user_prompt: str
        ) -> AsyncIterator[str]:
            self.calls += 1
            num = self.calls
            try:
                if num < 3:
                    yield f"Barge attempt {num} lead sentence. "
                    await asyncio.sleep(5.0)
                    yield "Unreachable."
                else:
                    yield "Final click three wins cleanly."
            except asyncio.CancelledError:
                self.cancelled += 1
                raise

    barge_llm = _BargeLLM()
    barge_tts = DeterministicStubTTSProvider(chunk_delay_s=0.04, chunks_per_clause=4)
    ws_app = create_app(
        settings_store=settings_store,
        llm_client=barge_llm,
        concept_cache=cache,
        tts_provider=barge_tts,
    )
    ws_client = TestClient(ws_app)

    with ws_client.websocket_connect("/ws/explain") as ws:
        # Warm then cached Tier-1 check for ttest.plot.boxplot.median
        for rid in ("m1_t1_1", "m1_t1_2"):
            ws.send_json(
                {
                    "type": "explain_request",
                    "payload": {
                        "request_id": rid,
                        "mode": "static_concept",
                        "audio_enabled": True,
                        "target": {
                            "id": "ttest.plot.boxplot.median",
                            "kind": "plot_region",
                            "label": "Boxplot Median (Spaced)",
                            "value": 81.7,
                            "parent_component": "Group Boxplot",
                        },
                    },
                }
            )
            frames: list[dict[str, Any]] = []
            while True:
                msg = ws.receive_json()
                frames.append(msg)
                if msg["type"] == "done":
                    break
            if rid == "m1_t1_2":
                assert any(f["type"] == "audio_status" and f["status"] == "cached" for f in frames)
                assert frames[-1]["ttfa_ms"] is not None
                assert frames[-1]["ttfa_ms"] < 100.0

        # Rapid 3-click barge-in
        base_live = json.loads(
            ExplainContextPayload(
                request_id="b1", target=targets[0], **base_kwargs
            ).model_dump_json()
        )
        ws.send_json({"type": "explain_request", "payload": {**base_live, "request_id": "b1"}})
        while ws.receive_json()["type"] != "audio_chunk":
            pass
        ws.send_json({"type": "explain_request", "payload": {**base_live, "request_id": "b2"}})
        while True:
            m = ws.receive_json()
            if m["type"] == "audio_chunk" and m["request_id"] == "b2":
                break
        ws.send_json({"type": "explain_request", "payload": {**base_live, "request_id": "b3"}})
        tail: list[dict[str, Any]] = []
        while True:
            m = ws.receive_json()
            tail.append(m)
            if m["type"] == "done" and m["request_id"] == "b3":
                break

    assert barge_llm.cancelled == 2
    assert barge_tts.cancelled_count == 2
    c_idx = next(i for i, f in enumerate(tail) if f == {"type": "cancelled", "request_id": "b2"})
    assert all(f["request_id"] == "b3" for f in tail[c_idx + 1 :])
