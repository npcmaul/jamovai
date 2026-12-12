from __future__ import annotations

import subprocess
import sys
import time
from pathlib import Path
from urllib.parse import quote

import pytest
from fastapi.testclient import TestClient

from app.config import SettingsStore
from app.explain.cache import StaticConceptCache
from app.main import create_app
from app.schemas.dataset import ColumnInfo


def _make_client(tmp_path: Path) -> TestClient:
    app = create_app(
        settings_store=SettingsStore(path=tmp_path / "settings.json"),
        concept_cache=StaticConceptCache(path=tmp_path / "cache.db"),
    )
    return TestClient(app)


def _run_syntax(script: str, csv_path: Path) -> str:
    proc = subprocess.run(
        [sys.executable, "-c", script, str(csv_path)],
        capture_output=True,
        text=True,
        check=True,
        timeout=15,
    )
    return proc.stdout


def test_column_info_defaults_and_variable_validation(tmp_path: Path) -> None:
    num_col = ColumnInfo(name="score", kind="numeric", unique_count=10)
    cat_col = ColumnInfo(name="group", kind="categorical", unique_count=2)
    assert num_col.measure_type == "continuous"
    assert cat_col.measure_type == "nominal"

    with pytest.raises(ValueError, match="continuous"):
        ColumnInfo(name="group", kind="categorical", measure_type="continuous", unique_count=2)

    client = _make_client(tmp_path)
    missing_ds = client.patch("/api/datasets/unknown/variables/exam_score", json={"label": "Score"})
    assert missing_ds.status_code == 404

    missing_col = client.patch(
        "/api/datasets/study_scores/variables/nope",
        json={"label": "Score"},
    )
    assert missing_col.status_code == 422

    for invalid_payload in [
        {},
        {"name": None},
        {"name": "   "},
        {"name": "bad\nname"},
        {"name": "bad\x7fname"},
        {"name": "study_method"},
        {"label": "bad\x7flabel"},
        {"value_labels": {"1": "Control", " 1 ": "Treatment"}},
        {"measure_type": None},
        {"extra_key": 1},
    ]:
        bad = client.patch(
            "/api/datasets/study_scores/variables/exam_score",
            json=invalid_payload,
        )
        assert bad.status_code == 422

    bad_cat_measure = client.patch(
        "/api/datasets/study_scores/variables/study_method",
        json={"measure_type": "continuous"},
    )
    assert bad_cat_measure.status_code == 422


def test_hostile_column_rename_with_slash_and_syntax_subprocess_parity(tmp_path: Path) -> None:
    csv_text = (
        "grp 'A' \"q\",score (mg/dL)\n"
        "1,10\n1,12\n1,14\n1,16\n"
        "2,20\n2,22\n2,24\n2,26\n"
    )
    csv_path = tmp_path / "hostile_vars.csv"
    csv_path.write_text(csv_text, encoding="utf-8")

    client = _make_client(tmp_path)
    upload = client.post(
        "/api/datasets/upload",
        files={"file": ("hostile_vars.csv", csv_text.encode("utf-8"), "text/csv")},
    )
    assert upload.status_code == 201
    dataset_id = upload.json()["dataset"]["id"]

    encoded_score = quote("score (mg/dL)", safe="")
    res_score = client.patch(
        f"/api/datasets/{dataset_id}/variables/{encoded_score}",
        json={
            "name": "post_score",
            "measure_type": "continuous",
            "label": "Post 'score' {mg/dL}",
        },
    )
    assert res_score.status_code == 200

    encoded_grp = quote("grp 'A' \"q\"", safe="")
    res_grp = client.patch(
        f"/api/datasets/{dataset_id}/variables/{encoded_grp}",
        json={
            "name": "condition_code",
            "measure_type": "nominal",
            "label": "Group {Code}",
            "value_labels": {"1.0": "Control 'A'", "2": "Treatment \"B\""},
        },
    )
    assert res_grp.status_code == 200
    assert res_grp.json()["updated_column"]["value_labels"] == {
        "1": "Control 'A'",
        "2": "Treatment \"B\"",
    }

    dup_num_labels = client.patch(
        f"/api/datasets/{dataset_id}/variables/condition_code",
        json={"value_labels": {"1": "Control", "1.0": "Different"}},
    )
    assert dup_num_labels.status_code == 422

    desc_resp = client.post(
        "/api/analyze/descriptives",
        json={"dataset_id": dataset_id, "variables": ["post_score"], "split_by": "condition_code"},
    )
    assert desc_resp.status_code == 200
    desc_body = desc_resp.json()
    compile(desc_body["python_syntax"], "<desc_renamed>", "exec")
    desc_out = _run_syntax(desc_body["python_syntax"], csv_path)
    expected_g1 = "Post 'score' {mg/dL} [Group {Code}=Control 'A']: n=4, missing=0, mean=13.000"
    expected_g2 = 'Post \'score\' {mg/dL} [Group {Code}=Treatment "B"]: n=4, missing=0, mean=23.000'
    assert expected_g1 in desc_out
    assert expected_g2 in desc_out

    tt_resp = client.post(
        "/api/analyze/independent-ttest",
        json={
            "dataset_id": dataset_id,
            "dependent_var": "post_score",
            "grouping_var": "condition_code",
        },
    )
    assert tt_resp.status_code == 200
    tt_body = tt_resp.json()
    compile(tt_body["python_syntax"], "<ttest_renamed>", "exec")
    tt_out = _run_syntax(tt_body["python_syntax"], csv_path)
    assert "Group Descriptives (Post 'score' {mg/dL} by Group {Code}):" in tt_out
    assert "Control 'A': n=4, mean=13.000" in tt_out
    assert "Treatment \"B\": n=4, mean=23.000" in tt_out


def test_chained_column_swap_keeps_order_and_syntax_parity(tmp_path: Path) -> None:
    csv_text = "a,b,g\n10,100,C\n12,102,C\n14,104,C\n20,200,T\n22,202,T\n24,204,T\n"
    csv_path = tmp_path / "swap.csv"
    csv_path.write_text(csv_text, encoding="utf-8")

    client = _make_client(tmp_path)
    upload = client.post(
        "/api/datasets/upload",
        files={"file": ("swap.csv", csv_text.encode("utf-8"), "text/csv")},
    )
    dataset_id = upload.json()["dataset"]["id"]

    assert (
        client.patch(f"/api/datasets/{dataset_id}/variables/a", json={"name": "tmp"}).status_code
        == 200
    )
    assert (
        client.patch(f"/api/datasets/{dataset_id}/variables/b", json={"name": "a"}).status_code
        == 200
    )
    assert (
        client.patch(f"/api/datasets/{dataset_id}/variables/tmp", json={"name": "b"}).status_code
        == 200
    )

    preview = client.get(f"/api/datasets/{dataset_id}/preview").json()
    assert [c["name"] for c in preview["dataset"]["columns"]] == ["b", "a", "g"]
    assert list(preview["rows"][0].keys()) == ["b", "a", "g"]
    assert preview["rows"][0]["b"] == 10 and preview["rows"][0]["a"] == 100

    desc_resp = client.post(
        "/api/analyze/descriptives",
        json={"dataset_id": dataset_id, "variables": ["a"], "split_by": "g"},
    )
    assert desc_resp.status_code == 200
    out = _run_syntax(desc_resp.json()["python_syntax"], csv_path)
    assert "a [g=C]: n=3, missing=0, mean=102.000" in out
    assert "a [g=T]: n=3, missing=0, mean=202.000" in out


def test_nominal_measure_blocks_numeric_outcomes_and_allows_grouping(tmp_path: Path) -> None:
    csv_text = "code,score\n1,10\n1,12\n1,14\n2,20\n2,22\n2,24\n"
    client = _make_client(tmp_path)
    upload = client.post(
        "/api/datasets/upload",
        files={"file": ("nominal_test.csv", csv_text.encode("utf-8"), "text/csv")},
    )
    dataset_id = upload.json()["dataset"]["id"]

    r_nom = client.patch(
        f"/api/datasets/{dataset_id}/variables/code",
        json={"measure_type": "nominal"},
    )
    assert r_nom.status_code == 200

    desc_nom = client.post(
        "/api/analyze/descriptives",
        json={"dataset_id": dataset_id, "variables": ["code"]},
    )
    assert desc_nom.status_code == 422

    tt_nom = client.post(
        "/api/analyze/independent-ttest",
        json={"dataset_id": dataset_id, "dependent_var": "code", "grouping_var": "score"},
    )
    assert tt_nom.status_code == 422

    desc_split = client.post(
        "/api/analyze/descriptives",
        json={"dataset_id": dataset_id, "variables": ["score"], "split_by": "code"},
    )
    assert desc_split.status_code == 200

    r_ord = client.patch(
        f"/api/datasets/{dataset_id}/variables/score",
        json={"measure_type": "ordinal"},
    )
    assert r_ord.status_code == 200

    desc_ord = client.post(
        "/api/analyze/descriptives",
        json={"dataset_id": dataset_id, "variables": ["score"], "split_by": "code"},
    )
    assert desc_ord.status_code == 200
    tt_ord = client.post(
        "/api/analyze/independent-ttest",
        json={"dataset_id": dataset_id, "dependent_var": "score", "grouping_var": "code"},
    )
    assert tt_ord.status_code == 200


def test_cell_edits_preserve_metadata_and_canonicalize_flipped_value_labels(tmp_path: Path) -> None:
    csv_text = "code,score\n01,10\nfoo,20\n02,30\n"
    client = _make_client(tmp_path)
    upload = client.post(
        "/api/datasets/upload",
        files={"file": ("preserve.csv", csv_text.encode("utf-8"), "text/csv")},
    )
    dataset_id = upload.json()["dataset"]["id"]

    assert (
        client.patch(
            f"/api/datasets/{dataset_id}/variables/score",
            json={
                "name": "final_score",
                "measure_type": "ordinal",
                "label": "Final Exam",
                "value_labels": {"10": "Low"},
            },
        ).status_code
        == 200
    )
    assert (
        client.patch(
            f"/api/datasets/{dataset_id}/variables/code",
            json={"value_labels": {"01": "Cohort One", "02": "Cohort Two"}},
        ).status_code
        == 200
    )

    keep_ord = client.patch(
        f"/api/datasets/{dataset_id}/cells",
        json={"edits": [{"row_index": 1, "column": "final_score", "value": "typo"}]},
    )
    assert keep_ord.status_code == 200
    cols_keep = {c["name"]: c for c in keep_ord.json()["dataset"]["columns"]}
    assert cols_keep["final_score"]["kind"] == "categorical"
    assert cols_keep["final_score"]["measure_type"] == "ordinal"
    assert cols_keep["final_score"]["label"] == "Final Exam"
    assert cols_keep["final_score"]["value_labels"] == {"10": "Low"}

    flip_code = client.patch(
        f"/api/datasets/{dataset_id}/cells",
        json={"edits": [{"row_index": 1, "column": "code", "value": "01"}]},
    )
    assert flip_code.status_code == 200
    cols_flip = {c["name"]: c for c in flip_code.json()["dataset"]["columns"]}
    assert cols_flip["code"]["kind"] == "numeric"
    assert cols_flip["code"]["measure_type"] == "continuous"
    assert cols_flip["code"]["value_labels"] == {"1": "Cohort One", "2": "Cohort Two"}

    demote = client.patch(
        f"/api/datasets/{dataset_id}/variables/code",
        json={"measure_type": "continuous"},
    )
    assert demote.status_code == 200
    flip_text = client.patch(
        f"/api/datasets/{dataset_id}/cells",
        json={"edits": [{"row_index": 0, "column": "code", "value": "alpha"}]},
    )
    assert flip_text.status_code == 200
    cols_demoted = {c["name"]: c for c in flip_text.json()["dataset"]["columns"]}
    assert cols_demoted["code"]["kind"] == "categorical"
    assert cols_demoted["code"]["measure_type"] == "nominal"


def test_500_row_variable_rename_and_recompute_under_150ms(tmp_path: Path) -> None:
    csv_lines = ["grp,score"] + [
        f"{'A' if idx % 2 == 0 else 'B'},{50.0 + (idx % 30)}" for idx in range(500)
    ]
    client = _make_client(tmp_path)
    upload = client.post(
        "/api/datasets/upload",
        files={"file": ("perf500.csv", "\n".join(csv_lines).encode("utf-8"), "text/csv")},
    )
    dataset_id = upload.json()["dataset"]["id"]

    start = time.perf_counter()
    rename = client.patch(
        f"/api/datasets/{dataset_id}/variables/score",
        json={"name": "exam_total", "label": "Exam Total"},
    )
    desc = client.post(
        "/api/analyze/descriptives",
        json={"dataset_id": dataset_id, "variables": ["exam_total"], "split_by": "grp"},
    )
    elapsed_ms = (time.perf_counter() - start) * 1000.0

    assert rename.status_code == 200
    assert desc.status_code == 200
    assert elapsed_ms < 150.0
