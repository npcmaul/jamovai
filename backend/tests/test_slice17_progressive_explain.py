"""Slice 1.7 tests: progressive depth, zero-jargon simplification, cache bypass, and WS flow."""

from __future__ import annotations

import re
from pathlib import Path
from typing import Any

import pytest
from fastapi.testclient import TestClient
from pydantic import ValidationError

from app.config import SettingsStore
from app.explain.cache import StaticConceptCache, should_use_tier1_cache
from app.explain.fallback import build_context_aware_fallback, resolve_explanation_depth
from app.explain.prompts import build_explain_prompts
from app.main import create_app
from app.schemas.explain import (
    ExplainAnalysisSummary,
    ExplainContextPayload,
    ExplainDiagnosticsSummary,
    ExplainGroupSummary,
    ExplainResultsSummary,
    ExplainTarget,
    ExplainTargetKind,
)
from app.tts.stub_provider import DeterministicStubTTSProvider

FORBIDDEN_SIMPLE_PATTERNS = [
    re.compile(r"\bsd\b", re.IGNORECASE),
    re.compile(r"\bdf\b", re.IGNORECASE),
    re.compile(r"n equals", re.IGNORECASE),
    re.compile(r"heteroscedasticity", re.IGNORECASE),
    re.compile(r"homoscedasticity", re.IGNORECASE),
    re.compile(r"type i error", re.IGNORECASE),
    re.compile(r"\bpooled\b", re.IGNORECASE),
    re.compile(r"shapiro-wilk", re.IGNORECASE),
    re.compile(r"levene", re.IGNORECASE),
    re.compile(r"cohen's d", re.IGNORECASE),
    re.compile(r"\bresiduals?\b", re.IGNORECASE),
    re.compile(r"standard deviation", re.IGNORECASE),
    re.compile(r"degrees of freedom", re.IGNORECASE),
    re.compile(r"standardized", re.IGNORECASE),
    re.compile(r"satterthwaite", re.IGNORECASE),
]


def _make_loaded_context(**overrides: Any) -> ExplainContextPayload:
    base: dict[str, Any] = {
        "request_id": "req_s17",
        "mode": "spoken_concise",
        "user_level": "beginner",
        "audio_enabled": False,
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
                ExplainGroupSummary(name="Crammed", n=24, mean=75.8, sd=14.0, median=76.0),
                ExplainGroupSummary(name="Spaced", n=24, mean=83.01, sd=7.01, median=81.7),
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
        "diagnostics": ExplainDiagnosticsSummary(
            levene_p=0.00821,
            equal_variance_violated=True,
            shapiro_p_min=0.3672,
            normality_violated=False,
            recommended_test="welch",
        ),
        "results_summary": ExplainResultsSummary(
            student_t=-2.2565,
            student_df=46.0,
            student_p=0.02883,
            welch_t=-2.2565,
            welch_df=33.833,
            welch_p=0.03061,
            cohens_d=-0.6514,
        ),
    }
    base.update(overrides)
    return ExplainContextPayload(**base)


def _assert_zero_forbidden_jargon(text: str, context: str) -> None:
    for pattern in FORBIDDEN_SIMPLE_PATTERNS:
        assert pattern.search(text) is None, (
            f"Forbidden jargon {pattern.pattern!r} in {context}: {text}"
        )


def test_schema_validates_refinement_fields_and_forbids_extras() -> None:
    ok = _make_loaded_context(refinement_direction="simpler", revision_step=2)
    assert ok.refinement_direction == "simpler"
    assert ok.revision_step == 2

    with pytest.raises(ValidationError):
        _make_loaded_context(refinement_direction="simpler", revision_step=7)

    with pytest.raises(ValidationError):
        _make_loaded_context(refinement_direction="simpler", revision_step=-1)

    with pytest.raises(ValidationError):
        ExplainContextPayload.model_validate(
            {
                "request_id": "req_extra",
                "refinement_direction": "simpler",
                "revision_step": 1,
                "raw_rows": [{"score": 99}],
                "target": {
                    "id": "ui.text.results",
                    "kind": "ui_text",
                    "label": "Results",
                    "parent_component": "Statistical Results",
                },
            }
        )


def test_tier1_cache_bypassed_for_refinement_direction_and_revision_step() -> None:
    base_static = ExplainContextPayload(
        request_id="req_cache_1",
        mode="static_concept",
        dataset_loaded=True,
        target=ExplainTarget(
            id="ttest.option.student_t",
            kind="option_control",
            label="Student's t",
            parent_component="Independent Samples t-Test Options",
        ),
    )
    assert should_use_tier1_cache(base_static) is True
    assert not should_use_tier1_cache(
        base_static.model_copy(update={"refinement_direction": "simpler"})
    )
    assert not should_use_tier1_cache(
        base_static.model_copy(update={"refinement_direction": "technical"})
    )
    assert not should_use_tier1_cache(base_static.model_copy(update={"revision_step": 1}))
    assert not should_use_tier1_cache(
        base_static.model_copy(update={"comprehension_tier": "confused"})
    )
    assert not should_use_tier1_cache(base_static.model_copy(update={"dataset_loaded": False}))


@pytest.mark.parametrize(
    ("target_id", "kind", "label"),
    [
        ("ttest.option.student_t", "option_control", "Student's t"),
        ("ttest.option.welch_t", "option_control", "Welch's t"),
        ("ttest.option.levene", "option_control", "Homogeneity test (Levene's)"),
        ("ttest.option.shapiro_wilk", "option_control", "Normality test (Shapiro-Wilk)"),
        ("ttest.option.cohens_d", "option_control", "Effect size (Cohen's d)"),
        ("ttest.option.boxplot", "option_control", "Boxplot option"),
        ("ttest.results.student.p", "table_cell", "Student's t p-value"),
        ("ttest.results.welch.p", "table_cell", "Welch's t p-value"),
        ("ttest.results.student.cohens_d", "table_cell", "Student's t Cohen's d"),
        ("ttest.plot.boxplot", "plot_region", "Boxplot Spread (Crammed, SD 14.00)"),
        ("ui.text.jamovai", "ui_text", "JamovAI"),
        ("ui.text.sd", "ui_text", "SD"),
    ],
)
def test_fallback_progressive_simplification_zero_jargon_and_distinct_tiers(
    target_id: str,
    kind: ExplainTargetKind,
    label: str,
) -> None:
    target = ExplainTarget(
        id=target_id,
        kind=kind,
        label=label,
        parent_component="Workspace",
    )

    p_initial = _make_loaded_context(target=target, comprehension_tier="initial", revision_step=0)
    p_confused = _make_loaded_context(target=target, comprehension_tier="confused", revision_step=1)
    p_simpler = _make_loaded_context(
        target=target,
        comprehension_tier="confused",
        refinement_direction="simpler",
        revision_step=2,
    )
    p_technical = _make_loaded_context(
        target=target,
        comprehension_tier="understand",
        refinement_direction="technical",
        revision_step=3,
    )

    assert resolve_explanation_depth(p_simpler) == 0
    assert resolve_explanation_depth(p_confused) == 1
    assert resolve_explanation_depth(p_initial) == 3
    assert resolve_explanation_depth(p_technical) == 4

    t_initial = build_context_aware_fallback(p_initial)
    t_confused = build_context_aware_fallback(p_confused)
    t_simpler = build_context_aware_fallback(p_simpler)
    t_technical = build_context_aware_fallback(p_technical)

    _assert_zero_forbidden_jargon(t_simpler, f"{target_id}@simpler(depth=0)")
    _assert_zero_forbidden_jargon(t_confused, f"{target_id}@confused(depth=1)")
    word_count = len(t_simpler.split())
    assert word_count <= 45, f"Depth 0 too long ({word_count} words): {t_simpler}"
    assert t_simpler != t_technical
    assert t_confused != t_initial


def test_prompts_emit_forbidden_jargon_rule_and_technical_directive() -> None:
    simpler_payload = _make_loaded_context(
        comprehension_tier="confused",
        refinement_direction="simpler",
        revision_step=2,
        previous_explanation="Previous explanation.",
    )
    sys_simple, usr_simple = build_explain_prompts(simpler_payload)
    assert "FORBIDDEN JARGON RULE" in sys_simple
    assert "REFINEMENT DIRECTION (SIMPLER, revision_step=2)" in sys_simple
    assert "refinement direction: simpler" in usr_simple

    tech_payload = _make_loaded_context(
        comprehension_tier="understand",
        refinement_direction="technical",
        revision_step=3,
        previous_explanation="Simpler explanation.",
    )
    sys_tech, usr_tech = build_explain_prompts(tech_payload)
    assert "FORBIDDEN JARGON RULE" not in sys_tech
    assert "REFINEMENT DIRECTION (TECHNICAL, revision_step=3)" in sys_tech
    assert "refinement direction: technical" in usr_tech


def test_ws_explain_progressive_loop_initial_confused_simpler_technical(tmp_path: Path) -> None:
    store = SettingsStore(
        path=tmp_path / "settings.json",
        env_file=tmp_path / ".env.none",
    )
    app = create_app(
        settings_store=store,
        concept_cache=StaticConceptCache(path=tmp_path / "cache.db"),
        tts_provider=DeterministicStubTTSProvider(),
    )
    client = TestClient(app)

    steps = [
        ("s17_step0", "initial", "none", 0),
        ("s17_step1", "confused", "none", 1),
        ("s17_step2", "confused", "simpler", 2),
        ("s17_step3", "understand", "technical", 3),
    ]
    outputs: list[str] = []

    with client.websocket_connect("/ws/explain") as ws:
        prev_text: str | None = None
        for req_id, tier, direction, rev_step in steps:
            payload = _make_loaded_context(
                request_id=req_id,
                comprehension_tier=tier,
                refinement_direction=direction,
                revision_step=rev_step,
                previous_explanation=prev_text,
            )
            ws.send_json({"type": "explain_request", "payload": payload.model_dump()})
            done_msg: dict[str, Any] | None = None
            while True:
                msg = ws.receive_json()
                assert msg["request_id"] == req_id
                if msg["type"] == "done":
                    done_msg = msg
                    break
            assert done_msg is not None
            prev_text = str(done_msg["full_text"])
            outputs.append(prev_text)

    assert len(set(outputs)) == 4
    _assert_zero_forbidden_jargon(outputs[1], "ws_confused")
    _assert_zero_forbidden_jargon(outputs[2], "ws_simpler")
    assert len(outputs[2].split()) <= 45
    assert "Welch" in outputs[3] and "df" in outputs[3]
