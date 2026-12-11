from __future__ import annotations

import time
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from app.config import SettingsStore
from app.explain.cache import StaticConceptCache
from app.main import create_app


def _make_client(tmp_path: Path) -> TestClient:
    app = create_app(
        settings_store=SettingsStore(path=tmp_path / "settings.json"),
        concept_cache=StaticConceptCache(path=tmp_path / "cache.db"),
    )
    return TestClient(app)


def test_preview_and_upload_return_full_rows_up_to_5000(tmp_path: Path) -> None:
    client = _make_client(tmp_path)

    full = client.get("/api/datasets/study_scores/preview?limit=5000")
    assert full.status_code == 200
    body = full.json()
    assert body["dataset"]["row_count"] == 48
    assert len(body["rows"]) == 48

    csv_lines = ["grp,score"] + [
        f"{'A' if idx % 2 == 0 else 'B'},{50.0 + (idx % 30)}" for idx in range(500)
    ]
    upload = client.post(
        "/api/datasets/upload",
        files={"file": ("rows500.csv", "\n".join(csv_lines).encode("utf-8"), "text/csv")},
    )
    assert upload.status_code == 201
    up_body = upload.json()
    assert up_body["dataset"]["row_count"] == 500
    assert len(up_body["rows"]) == 500


def test_patch_cells_updates_dataset_and_recomputes_analyses(tmp_path: Path) -> None:
    client = _make_client(tmp_path)

    before = client.post(
        "/api/analyze/descriptives",
        json={"dataset_id": "study_scores", "variables": ["exam_score"]},
    ).json()
    before_mean = before["rows"][0]["mean"]
    assert before["rows"][0]["n"] == 48
    assert before["rows"][0]["missing"] == 0

    patch_num = client.patch(
        "/api/datasets/study_scores/cells",
        json={"edits": [{"row_index": 0, "column": "exam_score", "value": "120.5"}]},
    )
    assert patch_num.status_code == 200
    patch_body = patch_num.json()
    assert patch_body["updated_rows"]["0"]["exam_score"] == pytest.approx(120.5)
    assert patch_body["compute_ms"] < 150.0

    after = client.post(
        "/api/analyze/descriptives",
        json={"dataset_id": "study_scores", "variables": ["exam_score"]},
    ).json()
    assert after["rows"][0]["mean"] > before_mean

    patch_missing = client.patch(
        "/api/datasets/study_scores/cells",
        json={"edits": [{"row_index": 0, "column": "exam_score", "value": ""}]},
    )
    assert patch_missing.status_code == 200
    assert patch_missing.json()["updated_rows"]["0"]["exam_score"] is None
    cols = {c["name"]: c for c in patch_missing.json()["dataset"]["columns"]}
    assert cols["exam_score"]["missing_count"] == 1
    assert cols["exam_score"]["kind"] == "numeric"

    after_missing = client.post(
        "/api/analyze/descriptives",
        json={"dataset_id": "study_scores", "variables": ["exam_score"]},
    ).json()
    assert after_missing["rows"][0]["n"] == 47
    assert after_missing["rows"][0]["missing"] == 1

    ttest_after = client.post(
        "/api/analyze/independent-ttest",
        json={
            "dataset_id": "study_scores",
            "dependent_var": "exam_score",
            "grouping_var": "study_method",
        },
    )
    assert ttest_after.status_code == 200
    assert ttest_after.json()["analysis"]["n_used"] == 47
    assert ttest_after.json()["analysis"]["n_missing"] == 1


def test_patch_cells_flips_column_kind_between_numeric_and_categorical(tmp_path: Path) -> None:
    client = _make_client(tmp_path)

    flip_cat = client.patch(
        "/api/datasets/study_scores/cells",
        json={"edits": [{"row_index": 0, "column": "exam_score", "value": "typo"}]},
    )
    assert flip_cat.status_code == 200
    cols = {c["name"]: c for c in flip_cat.json()["dataset"]["columns"]}
    assert cols["exam_score"]["kind"] == "categorical"

    rejected = client.post(
        "/api/analyze/descriptives",
        json={"dataset_id": "study_scores", "variables": ["exam_score"]},
    )
    assert rejected.status_code == 422

    flip_back = client.patch(
        "/api/datasets/study_scores/cells",
        json={"edits": [{"row_index": 0, "column": "exam_score", "value": "88.5"}]},
    )
    assert flip_back.status_code == 200
    cols_back = {c["name"]: c for c in flip_back.json()["dataset"]["columns"]}
    assert cols_back["exam_score"]["kind"] == "numeric"
    assert flip_back.json()["updated_rows"]["0"]["exam_score"] == pytest.approx(88.5)

    ok = client.post(
        "/api/analyze/descriptives",
        json={"dataset_id": "study_scores", "variables": ["exam_score"]},
    )
    assert ok.status_code == 200


def test_patch_and_recompute_500_row_csv_under_150ms(tmp_path: Path) -> None:
    client = _make_client(tmp_path)
    csv_lines = ["grp,score,bonus"] + [
        f"{'A' if idx % 2 == 0 else 'B'},{60.0 + (idx % 25)},{idx % 10}" for idx in range(500)
    ]
    upload = client.post(
        "/api/datasets/upload",
        files={"file": ("bench500.csv", "\n".join(csv_lines).encode("utf-8"), "text/csv")},
    )
    assert upload.status_code == 201
    dataset_id = upload.json()["dataset"]["id"]

    t0 = time.perf_counter()
    patch_resp = client.patch(
        f"/api/datasets/{dataset_id}/cells",
        json={"edits": [{"row_index": 499, "column": "score", "value": "99.5"}]},
    )
    assert patch_resp.status_code == 200
    desc_resp = client.post(
        "/api/analyze/descriptives",
        json={"dataset_id": dataset_id, "variables": ["score", "bonus"], "split_by": "grp"},
    )
    assert desc_resp.status_code == 200
    elapsed_ms = (time.perf_counter() - t0) * 1000.0
    assert elapsed_ms < 150.0


def test_patch_cells_validation_and_errors(tmp_path: Path) -> None:
    client = _make_client(tmp_path)

    assert (
        client.patch(
            "/api/datasets/missing_ds/cells",
            json={"edits": [{"row_index": 0, "column": "exam_score", "value": 10}]},
        ).status_code
        == 404
    )
    assert (
        client.patch(
            "/api/datasets/study_scores/cells",
            json={"edits": [{"row_index": 999, "column": "exam_score", "value": 10}]},
        ).status_code
        == 422
    )
    assert (
        client.patch(
            "/api/datasets/study_scores/cells",
            json={"edits": [{"row_index": 0, "column": "unknown_col", "value": 10}]},
        ).status_code
        == 422
    )
    assert (
        client.patch(
            "/api/datasets/study_scores/cells",
            json={"edits": [{"row_index": 0, "column": "exam_score", "value": True}]},
        ).status_code
        == 422
    )
    assert (
        client.patch(
            "/api/datasets/study_scores/cells",
            json={"edits": []},
        ).status_code
        == 422
    )
    assert (
        client.patch(
            "/api/datasets/study_scores/cells",
            json={
                "edits": [{"row_index": 0, "column": "exam_score", "value": 10}],
                "extra_field": 1,
            },
        ).status_code
        == 422
    )
    assert (
        client.patch(
            "/api/datasets/study_scores/cells",
            json={"edits": [{"row_index": True, "column": "exam_score", "value": "999.0"}]},
        ).status_code
        == 422
    )
    preview_after_bool = client.get("/api/datasets/study_scores/preview?limit=5").json()
    assert preview_after_bool["rows"][1]["exam_score"] != 999.0


def test_patch_cells_returns_all_retyped_rows_on_column_kind_flip(tmp_path: Path) -> None:
    client = _make_client(tmp_path)

    upload = client.post(
        "/api/datasets/upload",
        files={"file": ("retype.csv", b"code,val\n01,10\nfoo,20\n", "text/csv")},
    )
    assert upload.status_code == 201
    up_body = upload.json()
    ds_id = up_body["dataset"]["id"]
    assert up_body["dataset"]["columns"][0]["kind"] == "categorical"
    assert up_body["rows"][0]["code"] == "01"

    flipped = client.patch(
        f"/api/datasets/{ds_id}/cells",
        json={"edits": [{"row_index": 1, "column": "code", "value": "02"}]},
    )
    assert flipped.status_code == 200
    body = flipped.json()
    assert body["dataset"]["columns"][0]["kind"] == "numeric"
    assert body["updated_rows"] == {
        "0": {"code": 1, "val": 10},
        "1": {"code": 2, "val": 20},
    }

    flipped_back = client.patch(
        f"/api/datasets/{ds_id}/cells",
        json={"edits": [{"row_index": 1, "column": "code", "value": "bar"}]},
    )
    assert flipped_back.status_code == 200
    back_body = flipped_back.json()
    assert back_body["dataset"]["columns"][0]["kind"] == "categorical"
    assert back_body["updated_rows"] == {
        "0": {"code": "1", "val": 10},
        "1": {"code": "bar", "val": 20},
    }
