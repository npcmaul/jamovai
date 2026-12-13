"""Slice 1.5 tests: B2/B3/N3/N5/N6 fixes, .env consolidation, local LLM, comprehension, speak."""

from __future__ import annotations

import asyncio
import json
import subprocess
import sys
import time
from collections.abc import AsyncIterator, Iterator
from pathlib import Path
from typing import Any

import httpx
import pytest
from fastapi.testclient import TestClient
from pydantic import ValidationError

from app.config import SettingsStore, load_env_settings
from app.explain.cache import StaticConceptCache
from app.explain.fallback import build_context_aware_fallback
from app.explain.prompts import build_explain_prompts
from app.llm.client import LLMNotConfiguredError, OpenAICompatibleLLMClient
from app.llm.local_placeholder import LocalLLMClientPlaceholder, LocalLLMConfig
from app.main import create_app
from app.schemas.explain import (
    ExplainAnalysisSummary,
    ExplainContextPayload,
    ExplainDiagnosticsSummary,
    ExplainGroupSummary,
    ExplainResultsSummary,
    ExplainTarget,
)
from app.schemas.stats import IndependentTTestOptions
from app.stats.datasets import DatasetRegistry
from app.stats.syntax import generate_independent_ttest_syntax
from app.tts.piper_provider import PiperTTSProvider
from app.tts.stub_provider import DeterministicStubTTSProvider


async def _single_clause(text: str) -> AsyncIterator[str]:
    yield text


@pytest.mark.anyio
async def test_b3_piper_bounded_queue_cancellation_completes_under_500ms(tmp_path: Path) -> None:
    """Cancelling PiperTTSProvider while its bounded queue (maxsize=4) is full must NOT deadlock."""

    class _MockPiperConfig:
        sample_rate = 22050

    class _MockPiperVoice:
        config = _MockPiperConfig()

        def synthesize_stream_raw(
            self,
            sentence: str,
            length_scale: float = 1.0,
        ) -> Iterator[bytes]:
            _ = (sentence, length_scale)
            frame = b"\x10\x00" * 2048
            for _ in range(15):
                yield frame

    provider = PiperTTSProvider(models_dir=tmp_path / "models")
    model_path, config_path = provider.resolve_voice_paths("mock_voice")
    model_path.parent.mkdir(parents=True, exist_ok=True)
    model_path.write_bytes(b"mock")
    config_path.write_text("{}", encoding="utf-8")
    provider._voices[model_path] = _MockPiperVoice()

    stream = provider.stream_pcm(
        _single_clause("Test cancellation under backpressure."),
        voice="mock_voice",
    )
    first = await anext(stream)
    assert first.sample_rate == 22050
    assert len(first.pcm_s16le) > 0

    # Let background thread fill the bounded queue completely (maxsize=4)
    await asyncio.sleep(0.05)

    t0 = time.perf_counter()
    await stream.aclose()
    elapsed = time.perf_counter() - t0
    assert elapsed < 0.5, f"Piper cancellation deadlocked or was too slow: {elapsed:.3f}s"


def test_b2_sqlite_cache_zero_resource_warnings(tmp_path: Path) -> None:
    """Repeated cache reads/writes must deterministically close SQLite handles."""
    cache = StaticConceptCache(path=tmp_path / "cache.db")
    for idx in range(5):
        entry = cache.get("ttest.option.levene")
        assert entry is not None
        cache.put_audio(
            "ttest.option.levene",
            "stub",
            "af_heart",
            1.0,
            24000,
            b"\x00\x01" * (idx + 4),
        )
        audio = cache.get_audio("ttest.option.levene", "stub", "af_heart", 1.0)
        assert audio is not None


def test_n5_dataset_registry_lru_eviction_keeps_builtin() -> None:
    registry = DatasetRegistry(max_uploads=10)
    assert registry.get("study_scores") is not None

    uploaded_ids: list[str] = []
    for i in range(12):
        csv_bytes = f"grp,val\nA,{i+1}\nA,{i+2}\nA,{i+3}\nB,{i+10}\nB,{i+11}\nB,{i+12}\n".encode()
        rec = registry.register_upload(f"batch_{i}.csv", csv_bytes)
        uploaded_ids.append(rec.summary.id)

    # Built-in study_scores MUST survive; oldest 2 uploads evicted; newest 10 kept
    assert registry.get("study_scores") is not None
    assert registry.get("study_habits") is not None
    assert registry.get(uploaded_ids[0]) is None
    assert registry.get(uploaded_ids[1]) is None
    for surviving_id in uploaded_ids[2:]:
        assert registry.get(surviving_id) is not None
    assert len(registry.list_summaries()) == 12


def test_n6_generated_syntax_handles_non_numeric_and_zero_variance(tmp_path: Path) -> None:
    csv_file = tmp_path / "edge.csv"
    csv_file.write_text(
        "grp,score\n"
        "A,10\nA,10\nA,10\nA,not_a_number\n"
        "B,10\nB,10\nB,10\nB,oops\n",
        encoding="utf-8",
    )
    syntax = generate_independent_ttest_syntax(
        dataset_name="edge.csv",
        dependent_var="score",
        grouping_var="grp",
        group_order=["A", "B"],
        options=IndependentTTestOptions(
            student_t=True,
            welch_t=True,
            cohens_d=True,
            levene=False,
            shapiro_wilk=False,
            boxplot=False,
        ),
    )
    proc = subprocess.run(
        [sys.executable, "-c", syntax, str(csv_file)],
        capture_output=True,
        text=True,
        check=True,
        timeout=15,
    )
    assert "Welch's t: t=0.000, df=4.00, p=1.00000" in proc.stdout


@pytest.mark.anyio
async def test_env_consolidation_secretstr_local_llm_and_dev_gate(tmp_path: Path) -> None:
    env_file = tmp_path / ".env"
    remote_secret = "sk-env-secret-11223344"
    cloud_secret = "cld-env-secret-55667788"
    env_file.write_text(
        f"JAMOVAI_DEV_SETTINGS_ENABLED=false\n"
        f"JAMOVAI_LOCAL_LLM_ENABLED=true\n"
        f"JAMOVAI_LOCAL_LLM_BASE_URL=http://127.0.0.1:11434/v1\n"
        f"JAMOVAI_LOCAL_LLM_MODEL=qwen2.5:3b\n"
        f"JAMOVAI_LLM_API_KEY={remote_secret}\n"
        f"JAMOVAI_TTS_PROVIDER=kokoro\n"
        f"JAMOVAI_TTS_CLOUD_API_KEY={cloud_secret}\n",
        encoding="utf-8",
    )

    loaded = load_env_settings(env_file)
    assert loaded.dev_settings_enabled is False
    assert loaded.local_llm_enabled is True
    assert loaded.local_llm_model == "qwen2.5:3b"
    assert remote_secret not in repr(loaded)
    assert cloud_secret not in repr(loaded)

    # LocalLLMClientPlaceholder hook raises LLMNotConfiguredError cleanly
    placeholder = LocalLLMClientPlaceholder(LocalLLMConfig(enabled=True))
    with pytest.raises(LLMNotConfiguredError, match="Local LLM placeholder"):
        async for _ in placeholder.stream_explanation("sys", "usr"):
            pass

    # Unconfigured remote OpenAICompatibleLLMClient raises LLMNotConfiguredError cleanly
    empty_store = SettingsStore(
        path=tmp_path / "empty_settings.json",
        env_file=tmp_path / ".env.none",
    )
    with pytest.raises(LLMNotConfiguredError):
        async for _ in OpenAICompatibleLLMClient(empty_store).stream_explanation("sys", "usr"):
            pass

    # OpenAICompatibleLLMClient routes to local_llm_base_url when local_llm_enabled=True
    settings_store = SettingsStore(path=tmp_path / "settings.json", env_file=env_file)
    seen_urls: list[str] = []

    def mock_local_handler(request: httpx.Request) -> httpx.Response:
        seen_urls.append(str(request.url))
        body = json.loads(request.content.decode("utf-8"))
        assert body["model"] == "qwen2.5:3b"
        sse = 'data: {"choices":[{"delta":{"content":"Local model reply."}}]}\n\ndata: [DONE]\n\n'
        return httpx.Response(200, content=sse.encode("utf-8"))

    llm = OpenAICompatibleLLMClient(
        settings_store,
        transport=httpx.MockTransport(mock_local_handler),
    )
    chunks = [c async for c in llm.stream_explanation("sys", "usr")]
    assert "".join(chunks) == "Local model reply."
    assert seen_urls == ["http://127.0.0.1:11434/v1/chat/completions"]

    # /api/dev/settings gated with 403 when JAMOVAI_DEV_SETTINGS_ENABLED=false
    app_locked = create_app(
        settings_store=settings_store,
        concept_cache=StaticConceptCache(path=tmp_path / "cache.db"),
    )
    client_locked = TestClient(app_locked)
    status_resp = client_locked.get("/api/dev/status")
    assert status_resp.status_code == 200
    assert status_resp.json() == {
        "dev_settings_enabled": False,
        "llm_mode": "local",
        "llm_configured": True,
        "tts_provider": "kokoro",
    }
    assert remote_secret not in status_resp.text
    assert cloud_secret not in status_resp.text
    assert client_locked.get("/api/dev/settings").status_code == 403
    assert client_locked.put("/api/dev/settings", json={"tts": {"speed": 1.1}}).status_code == 403

    # /api/dev/settings returns 200 when JAMOVAI_DEV_SETTINGS_ENABLED=true and masks secrets
    env_file.write_text(
        env_file.read_text(encoding="utf-8").replace(
            "JAMOVAI_DEV_SETTINGS_ENABLED=false",
            "JAMOVAI_DEV_SETTINGS_ENABLED=true",
        ),
        encoding="utf-8",
    )
    dev_get = client_locked.get("/api/dev/settings")
    assert dev_get.status_code == 200
    assert remote_secret not in dev_get.text
    assert cloud_secret not in dev_get.text
    assert dev_get.json()["local_llm"]["enabled"] is True
    assert dev_get.json()["llm"]["has_api_key"] is True


def test_three_tier_comprehension_dataset_awareness_and_strict_privacy() -> None:
    # 1. dataset_loaded=False explicitly states no dataset is loaded
    unloaded_payload = ExplainContextPayload(
        request_id="req_nodata",
        dataset_loaded=False,
        target=ExplainTarget(
            id="ttest.option.shapiro_wilk",
            kind="ui_text",
            label="Normality test (Shapiro-Wilk)",
            parent_component="T-Test Options Panel",
        ),
    )
    sys_no, _ = build_explain_prompts(unloaded_payload)
    assert "DATASET NOT LOADED RULE" in sys_no
    fb_no = build_context_aware_fallback(unloaded_payload)
    assert "not been loaded" in fb_no.lower() or "no dataset is loaded" in fb_no.lower()
    assert "Shapiro-Wilk" in fb_no

    # 2. dataset_loaded=True produces distinct outputs for all 3 comprehension tiers
    base_kwargs: dict[str, Any] = {
        "dataset_loaded": True,
        "target": ExplainTarget(
            id="ttest.results.student.p",
            kind="table_cell",
            label="Student's t p-value",
            value=0.02883,
            parent_component="Independent Samples T-Test Results Table",
        ),
        "analysis": ExplainAnalysisSummary(
            dependent_var="exam_score",
            grouping_var="study_method",
            group_order=["Crammed", "Spaced"],
            n_used=48,
            groups=[
                ExplainGroupSummary(name="Crammed", n=24, mean=75.8, sd=14.0),
                ExplainGroupSummary(name="Spaced", n=24, mean=83.01, sd=7.01),
            ],
            options_enabled=["student_t", "welch_t", "levene", "shapiro_wilk"],
        ),
        "diagnostics": ExplainDiagnosticsSummary(
            levene_p=0.00821,
            equal_variance_violated=True,
            shapiro_p_min=0.3672,
            normality_violated=False,
            recommended_test="welch",
        ),
        "results_summary": ExplainResultsSummary(
            student_t=-2.257,
            student_df=46.0,
            student_p=0.02883,
            welch_t=-2.257,
            welch_df=33.83,
            welch_p=0.03061,
            cohens_d=-0.651,
        ),
    }

    tier_outputs: dict[str, str] = {}
    for tier in ("initial", "understand", "partial", "confused"):
        payload = ExplainContextPayload(
            request_id=f"req_{tier}",
            comprehension_tier=tier,
            previous_explanation="Previous bubble summary." if tier != "initial" else None,
            **base_kwargs,
        )
        sys_p, _ = build_explain_prompts(payload)
        if tier != "initial":
            assert f"COMPREHENSION TIER ({tier.upper()})" in sys_p
        text = build_context_aware_fallback(payload)
        assert "0.031" in text or "Welch" in text
        tier_outputs[tier] = text

    assert len(set(tier_outputs.values())) == 4

    # 3. extra="forbid" still rejects raw rows on ui_text target
    with pytest.raises(ValidationError):
        ExplainContextPayload.model_validate(
            {
                "request_id": "req_bad_rows",
                "target": {
                    "id": "ui.heading",
                    "kind": "ui_text",
                    "label": "Results",
                    "parent_component": "Workspace",
                },
                "rows": [{"student_id": "S01"}],
            }
        )


def test_ws_speak_text_streams_audio_and_supports_cancel(tmp_path: Path) -> None:
    stub_tts = DeterministicStubTTSProvider(chunk_delay_s=0.04, chunks_per_clause=4)
    app = create_app(
        settings_store=SettingsStore(path=tmp_path / "settings.json"),
        concept_cache=StaticConceptCache(path=tmp_path / "cache.db"),
        tts_provider=stub_tts,
    )
    client = TestClient(app)

    with client.websocket_connect("/ws/explain") as ws:
        # 1. Complete speak_text stream
        ws.send_json(
            {
                "type": "speak_text",
                "request_id": "spk_1",
                "text": "Levene failed at p = 0.008. Read Welch instead.",
            }
        )
        frames = []
        while True:
            msg = ws.receive_json()
            frames.append(msg)
            if msg["type"] == "done":
                break

        assert any(f["type"] == "audio_chunk" for f in frames)
        assert frames[-1]["source"] == "tts_only"
        assert frames[-1]["ttfa_ms"] is not None
        assert "p equals 0.008" in frames[-1]["full_text"]

        # 2. Cancel speak_text mid-stream
        ws.send_json(
            {
                "type": "speak_text",
                "request_id": "spk_cancel",
                "text": "Sentence one is long. Sentence two should be cancelled.",
            }
        )
        while ws.receive_json()["type"] != "audio_chunk":
            pass
        ws.send_json({"type": "cancel", "request_id": "spk_cancel"})
        cancelled = ws.receive_json()
        assert cancelled == {"type": "cancelled", "request_id": "spk_cancel"}

    assert stub_tts.cancelled_count == 1
