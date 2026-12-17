"""Slice 1.8 tests: URL normalization, <think> stripping, strict ELI5 Depth 0, and prompts."""

from __future__ import annotations

import json
import re
from pathlib import Path
from typing import Any

import httpx
import pytest

from app.config import SettingsStore
from app.explain.fallback import build_context_aware_fallback, resolve_explanation_depth
from app.explain.prompts import build_explain_prompts
from app.explain.text_pipeline import sanitize_for_speech
from app.llm.client import (
    OpenAICompatibleLLMClient,
    ThinkTagStreamFilter,
    normalize_chat_completions_url,
)
from app.schemas.explain import (
    ExplainAnalysisSummary,
    ExplainContextPayload,
    ExplainDiagnosticsSummary,
    ExplainGroupSummary,
    ExplainResultsSummary,
    ExplainTarget,
    ExplainTargetKind,
)

FORBIDDEN_ELI5_PATTERNS = [
    re.compile(r"\bsd\b", re.IGNORECASE),
    re.compile(r"\bdf\b", re.IGNORECASE),
    re.compile(r"n equals", re.IGNORECASE),
    re.compile(r"p equals", re.IGNORECASE),
    re.compile(r"p-value", re.IGNORECASE),
    re.compile(r"p\s*<", re.IGNORECASE),
    re.compile(r"t-test", re.IGNORECASE),
    re.compile(r"student's", re.IGNORECASE),
    re.compile(r"welch's", re.IGNORECASE),
    re.compile(r"levene", re.IGNORECASE),
    re.compile(r"shapiro-wilk", re.IGNORECASE),
    re.compile(r"cohen's d", re.IGNORECASE),
    re.compile(r"variance", re.IGNORECASE),
    re.compile(r"standard deviation", re.IGNORECASE),
    re.compile(r"degrees of freedom", re.IGNORECASE),
    re.compile(r"heteroscedasticity", re.IGNORECASE),
    re.compile(r"homoscedasticity", re.IGNORECASE),
    re.compile(r"type i error", re.IGNORECASE),
    re.compile(r"\bpooled\b", re.IGNORECASE),
    re.compile(r"\bresiduals?\b", re.IGNORECASE),
    re.compile(r"standardized", re.IGNORECASE),
    re.compile(r"satterthwaite", re.IGNORECASE),
    re.compile(r"distribution", re.IGNORECASE),
    re.compile(r"statistically significant", re.IGNORECASE),
    re.compile(r"\bmedian\b", re.IGNORECASE),
    re.compile(r"\bwhisker", re.IGNORECASE),
    re.compile(r"\bquartile", re.IGNORECASE),
    re.compile(r"\bboxplot\b", re.IGNORECASE),
    re.compile(r"mann-whitney", re.IGNORECASE),
    re.compile(r"hodges-lehmann", re.IGNORECASE),
    re.compile(r"rank-biserial", re.IGNORECASE),
    re.compile(r"non-parametric", re.IGNORECASE),
    re.compile(r"confidence interval", re.IGNORECASE),
]


def _make_eli5_payload(
    target_id: str,
    kind: ExplainTargetKind,
    label: str,
    *,
    revision_step: int,
    dataset_loaded: bool = True,
) -> ExplainContextPayload:
    base: dict[str, Any] = {
        "request_id": f"req_eli5_{revision_step}",
        "mode": "spoken_concise",
        "user_level": "beginner",
        "audio_enabled": False,
        "comprehension_tier": "confused",
        "refinement_direction": "simpler",
        "revision_step": revision_step,
        "dataset_loaded": dataset_loaded,
        "target": ExplainTarget(
            id=target_id,
            kind=kind,
            label=label,
            parent_component="Workspace",
        ),
    }
    if dataset_loaded:
        base["analysis"] = ExplainAnalysisSummary(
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
                "mann_whitney",
            ],
        )
        base["diagnostics"] = ExplainDiagnosticsSummary(
            levene_p=0.00821,
            equal_variance_violated=True,
            shapiro_p_min=0.3672,
            normality_violated=False,
            recommended_test="welch",
        )
        base["results_summary"] = ExplainResultsSummary(
            student_t=-2.2565,
            student_df=46.0,
            student_p=0.02883,
            welch_t=-2.2565,
            welch_df=33.833,
            welch_p=0.03061,
            cohens_d=-0.6514,
            mann_whitney_u=195.5,
            mann_whitney_p=0.05781,
            mann_whitney_hl_diff=-6.1,
            mann_whitney_ci_low=-12.6,
            mann_whitney_ci_high=0.2,
            rank_biserial_r=-0.3212,
        )
    return ExplainContextPayload(**base)


@pytest.mark.parametrize(
    ("raw_url", "expected"),
    [
        ("http://127.0.0.1:8018/v1", "http://127.0.0.1:8018/v1/chat/completions"),
        ("http://127.0.0.1:8018/v1/", "http://127.0.0.1:8018/v1/chat/completions"),
        ("http://127.0.0.1:8018/v1/models", "http://127.0.0.1:8018/v1/chat/completions"),
        ("http://127.0.0.1:8018/v1/models/", "http://127.0.0.1:8018/v1/chat/completions"),
        (
            "http://127.0.0.1:8018/v1/chat/completions",
            "http://127.0.0.1:8018/v1/chat/completions",
        ),
        (
            "http://127.0.0.1:8018/v1/chat/completions/",
            "http://127.0.0.1:8018/v1/chat/completions",
        ),
    ],
)
def test_normalize_chat_completions_url(raw_url: str, expected: str) -> None:
    assert normalize_chat_completions_url(raw_url) == expected


@pytest.mark.anyio
async def test_stream_think_tag_stripping_across_split_chunks_and_url_normalization(
    tmp_path: Path,
) -> None:
    # 1. Unit test ThinkTagStreamFilter on 1-2 char fragmented tags
    filt = ThinkTagStreamFilter()
    fragments = ["<th", "ink>secret ", "chain of thought</thi", "nk>\n  Real answer.", " Done!"]
    emitted = [filt.push(frag) for frag in fragments]
    emitted.append(filt.flush())
    assert "".join(emitted) == "Real answer. Done!"

    # 2. sanitize_for_speech also removes full or stray think tags
    assert sanitize_for_speech("<think>hidden\nreasoning</think> Plain text.") == "Plain text."
    assert sanitize_for_speech("Answer </think> clean.") == "Answer clean."

    # 3. End-to-end client normalizes /v1/models and strips <think> from SSE stream
    env_file = tmp_path / ".env"
    env_file.write_text(
        "JAMOVAI_LOCAL_LLM_ENABLED=true\n"
        "JAMOVAI_LOCAL_LLM_BASE_URL=http://127.0.0.1:8018/v1/models\n"
        "JAMOVAI_LOCAL_LLM_MODEL=Qwen3-4B-Instruct-2507\n"
        "JAMOVAI_LOCAL_LLM_API_KEY=local\n",
        encoding="utf-8",
    )
    store = SettingsStore(path=tmp_path / "settings.json", env_file=env_file)
    seen_urls: list[str] = []

    def handler(request: httpx.Request) -> httpx.Response:
        seen_urls.append(str(request.url))
        body = json.loads(request.content.decode("utf-8"))
        assert body["max_tokens"] == 320
        chunks = [
            "<thi",
            "nk>internal plan</th",
            "ink>\nSpaced study wins clearly.",
        ]
        sse = "".join(
            f'data: {json.dumps({"choices": [{"delta": {"content": c}}]})}\n\n' for c in chunks
        )
        sse += "data: [DONE]\n\n"
        return httpx.Response(200, content=sse.encode("utf-8"))

    client = OpenAICompatibleLLMClient(store, transport=httpx.MockTransport(handler))
    out = [delta async for delta in client.stream_explanation("sys", "usr")]
    assert seen_urls == ["http://127.0.0.1:8018/v1/chat/completions"]
    assert "".join(out) == "Spaced study wins clearly."


@pytest.mark.parametrize(
    ("target_id", "kind", "label", "dataset_loaded"),
    [
        ("ttest.option.student_t", "option_control", "Student's t", True),
        ("ttest.option.welch_t", "option_control", "Welch's t", True),
        ("ttest.option.levene", "option_control", "Homogeneity test (Levene's)", True),
        ("ttest.option.shapiro_wilk", "option_control", "Normality test (Shapiro-Wilk)", True),
        ("ttest.option.cohens_d", "option_control", "Effect size (Cohen's d)", True),
        ("ttest.option.mann_whitney", "option_control", "Mann-Whitney U", True),
        ("ttest.option.boxplot", "option_control", "Boxplot option", True),
        ("ttest.results.student.p", "table_cell", "Student's t p-value", True),
        ("ttest.results.welch.p", "table_cell", "Welch's t p-value", True),
        ("ttest.results.student.cohens_d", "table_cell", "Student's t Cohen's d", True),
        ("ttest.results.mann_whitney.u", "table_cell", "Mann-Whitney U statistic", True),
        ("ttest.results.mann_whitney.p", "table_cell", "Mann-Whitney U p-value", True),
        ("ttest.results.mann_whitney.hl_diff", "table_cell", "Hodges-Lehmann location shift", True),
        (
            "ttest.results.mann_whitney.ci",
            "table_cell",
            "Mann-Whitney 95% confidence interval",
            True,
        ),
        (
            "ttest.results.mann_whitney.rank_biserial_r",
            "table_cell",
            "Mann-Whitney U Rank-Biserial r",
            True,
        ),
        ("ttest.assumptions.shapiro.badge", "diagnostic_badge", "Normality Departure Badge", True),
        ("ttest.results.descriptives.mean", "table_cell", "Group Descriptives", True),
        ("ttest.plot.boxplot", "plot_region", "Boxplot Spread (Crammed, SD 14.00)", True),
        ("dataset.column.exam_score", "ui_text", "Column exam_score (numeric)", True),
        ("syntax.drawer", "ui_text", "Python Syntax Preview", True),
        ("ui.text.jamovai", "ui_text", "JamovAI", True),
        ("ui.text.empty_heading", "ui_text", "Results", False),
    ],
)
def test_strict_eli5_depth0_zero_jargon_word_cap_and_cycling_analogies(
    target_id: str,
    kind: str,
    label: str,
    dataset_loaded: bool,
) -> None:
    p_even = _make_eli5_payload(
        target_id,
        kind,
        label,
        revision_step=2,
        dataset_loaded=dataset_loaded,
    )
    p_odd = _make_eli5_payload(
        target_id,
        kind,
        label,
        revision_step=3,
        dataset_loaded=dataset_loaded,
    )

    assert resolve_explanation_depth(p_even) == 0
    assert resolve_explanation_depth(p_odd) == 0

    t_even = build_context_aware_fallback(p_even)
    t_odd = build_context_aware_fallback(p_odd)

    assert t_even != t_odd, f"Expected fresh cycling ELI5 analogy for {target_id}"
    for tag, txt in (("step=2", t_even), ("step=3", t_odd)):
        assert len(txt.split()) <= 45, f"ELI5 too long ({len(txt.split())}w) for {target_id}@{tag}"
        for pattern in FORBIDDEN_ELI5_PATTERNS:
            assert pattern.search(txt) is None, (
                f"Forbidden ELI5 term {pattern.pattern!r} in {target_id}@{tag}: {txt}"
            )


def test_prompts_emit_eli5_mode_and_hide_technical_test_names() -> None:
    p_eli5 = _make_eli5_payload(
        "ttest.results.student.p",
        "table_cell",
        "Student's t p-value",
        revision_step=2,
    )
    sys_prompt, _ = build_explain_prompts(p_eli5)
    assert "ELI5 MODE (EXPLAIN LIKE I'M 5)" in sys_prompt
    assert "ACTIVE DIAGNOSTIC ALERT (ELI5)" in sys_prompt
    assert "bumpy trampoline" in sys_prompt
    # In ELI5 mode, diagnostic alert must NOT force the model to cite Levene/Welch/standard dev
    assert "You MUST explicitly warn about the Levene variance violation" not in sys_prompt
