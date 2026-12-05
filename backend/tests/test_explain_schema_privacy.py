"""Privacy audit, strict schema validation, and diagnostic-grounding prompt tests."""

from __future__ import annotations

import json
from pathlib import Path

import httpx
import pytest
from pydantic import ValidationError

from app.config import SettingsStore
from app.explain.prompts import build_explain_prompts
from app.llm.client import OpenAICompatibleLLMClient
from app.schemas.explain import (
    ExplainAnalysisSummary,
    ExplainContextPayload,
    ExplainDiagnosticsSummary,
    ExplainGroupSummary,
    ExplainResultsSummary,
    ExplainTarget,
)
from app.schemas.settings import LLMSettingsUpdate, SettingsUpdateRequest
from app.schemas.stats import IndependentTTestRequest
from app.stats.datasets import DatasetRegistry
from app.stats.engine import SciPyStatsEngine


def _build_study_scores_payload() -> ExplainContextPayload:
    registry = DatasetRegistry()
    dataset = registry.get("study_scores")
    assert dataset is not None
    engine = SciPyStatsEngine()
    res = engine.run_independent_ttest(
        dataset,
        IndependentTTestRequest(
            dataset_id="study_scores",
            dependent_var="exam_score",
            grouping_var="study_method",
        ),
    )

    rows_by_key = {row.test_key: row for row in res.ttest_rows}
    student = rows_by_key["student"]
    welch = rows_by_key["welch"]

    return ExplainContextPayload(
        request_id="exp_privacy_1",
        mode="spoken_concise",
        user_level="beginner",
        target=ExplainTarget(
            id="ttest.results.student.p",
            kind="table_cell",
            label="Student's t p-value",
            value=student.p_value,
            parent_component="Independent Samples T-Test Results Table",
        ),
        analysis=ExplainAnalysisSummary(
            dependent_var=res.analysis.dependent_var,
            grouping_var=res.analysis.grouping_var,
            group_order=res.analysis.group_order,
            n_used=res.analysis.n_used,
            n_missing=res.analysis.n_missing,
            groups=[
                ExplainGroupSummary(
                    name=d.name,
                    n=d.n,
                    mean=d.mean,
                    sd=d.sd,
                    median=d.median,
                )
                for d in res.descriptives
            ],
            options_enabled=["student_t", "welch_t", "levene", "shapiro_wilk", "cohens_d"],
        ),
        diagnostics=ExplainDiagnosticsSummary(
            levene_p=res.diagnostics.levene_p,
            equal_variance_violated=res.diagnostics.equal_variance_violated,
            shapiro_p_min=res.diagnostics.shapiro_p_min,
            normality_violated=res.diagnostics.normality_violated,
            recommended_test=res.diagnostics.recommended_test,
        ),
        results_summary=ExplainResultsSummary(
            student_t=student.statistic,
            student_df=student.df,
            student_p=student.p_value,
            welch_t=welch.statistic,
            welch_df=welch.df,
            welch_p=welch.p_value,
            cohens_d=student.cohens_d,
        ),
    )


@pytest.mark.parametrize("bad_field", ["rows", "preview_rows", "observations", "raw_data"])
def test_explain_schema_forbids_raw_row_fields(bad_field: str) -> None:
    payload_dict = {
        "request_id": "exp_bad",
        "target": {
            "id": "ttest.results.student.p",
            "kind": "table_cell",
            "label": "Student's t p-value",
            "value": 0.029,
            "parent_component": "Results Table",
        },
        bad_field: [{"student_id": "S01", "exam_score": 88.2}],
    }
    with pytest.raises(ValidationError):
        ExplainContextPayload.model_validate(payload_dict)


def test_explain_target_forbids_non_scalar_value() -> None:
    with pytest.raises(ValidationError):
        ExplainTarget.model_validate(
            {
                "id": "ttest.results.student.p",
                "kind": "table_cell",
                "label": "Student's t p-value",
                "value": [88.2, 74.1],
                "parent_component": "Results Table",
            }
        )


def test_diagnostic_grounding_prompt_warns_and_recommends_welch() -> None:
    payload = _build_study_scores_payload()
    system_prompt, user_prompt = build_explain_prompts(payload)

    assert "equal_variance_violated" in system_prompt
    assert "ACTIVE DIAGNOSTIC ALERT" in system_prompt
    assert "Levene" in system_prompt
    assert "Welch" in system_prompt
    assert "ttest.results.student.p" in user_prompt
    assert '"equal_variance_violated":true' in user_prompt


@pytest.mark.anyio
async def test_outbound_llm_privacy_audit_zero_raw_rows(tmp_path: Path) -> None:
    registry = DatasetRegistry()
    dataset = registry.get("study_scores")
    assert dataset is not None
    raw_student_ids = [str(row["student_id"]) for row in dataset.rows]
    assert len(raw_student_ids) == 48

    settings_store = SettingsStore(path=tmp_path / "settings.json")
    settings_store.update(
        SettingsUpdateRequest(
            llm=LLMSettingsUpdate(
                base_url="https://api.example.test/v1",
                model="gpt-4o-mini",
                api_key="sk-test-privacy-audit-9999",
            )
        )
    )

    captured_requests: list[dict[str, object]] = []

    def handler(request: httpx.Request) -> httpx.Response:
        captured_requests.append(json.loads(request.content.decode("utf-8")))
        sse_body = (
            'data: {"choices":[{"delta":{"content":"Levene failed. "}}]}\n\n'
            'data: {"choices":[{"delta":{"content":"Read Welch instead."}}]}\n\n'
            "data: [DONE]\n\n"
        )
        return httpx.Response(
            status_code=200,
            headers={"Content-Type": "text/event-stream"},
            content=sse_body.encode("utf-8"),
        )

    transport = httpx.MockTransport(handler)
    client = OpenAICompatibleLLMClient(settings_store, transport=transport)

    payload = _build_study_scores_payload()
    system_prompt, user_prompt = build_explain_prompts(payload)

    chunks: list[str] = []
    async for chunk in client.stream_explanation(system_prompt, user_prompt):
        chunks.append(chunk)

    assert "".join(chunks) == "Levene failed. Read Welch instead."
    assert len(captured_requests) == 1

    outbound_serialized = json.dumps(captured_requests[0])

    # Zero raw dataset row identifiers or raw row container keys may leave the host
    for sid in raw_student_ids:
        assert sid not in outbound_serialized
    for forbidden_key in ("student_id", "preview_rows", "raw_data", "observations"):
        assert forbidden_key not in outbound_serialized

    # Structured statistical grounding MUST be present
    for expected_key in ("levene_p", "equal_variance_violated", "student_p", "welch_p"):
        assert expected_key in outbound_serialized
