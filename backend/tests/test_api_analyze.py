"""Integration tests for health, dataset, upload, and t-test REST endpoints."""

from __future__ import annotations

from pathlib import Path

from fastapi.testclient import TestClient

from app.config import SettingsStore
from app.main import create_app


def _make_client(tmp_path: Path) -> TestClient:
    app = create_app(settings_store=SettingsStore(path=tmp_path / "settings.json"))
    return TestClient(app)


def test_health_and_builtin_datasets(tmp_path: Path) -> None:
    client = _make_client(tmp_path)

    health = client.get("/api/health")
    assert health.status_code == 200
    assert health.json() == {"status": "ok", "service": "jamovai-backend"}

    datasets = client.get("/api/datasets")
    assert datasets.status_code == 200
    items = datasets.json()["datasets"]
    assert any(item["id"] == "study_scores" and item["row_count"] == 48 for item in items)

    preview = client.get("/api/datasets/study_scores/preview?limit=10")
    assert preview.status_code == 200
    body = preview.json()
    assert body["dataset"]["id"] == "study_scores"
    assert len(body["rows"]) == 10
    col_kinds = {col["name"]: col["kind"] for col in body["dataset"]["columns"]}
    assert col_kinds["exam_score"] == "numeric"
    assert col_kinds["study_method"] == "categorical"


def test_analyze_study_scores_endpoint(tmp_path: Path) -> None:
    client = _make_client(tmp_path)

    resp = client.post(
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
                "boxplot": False,
            },
        },
    )
    assert resp.status_code == 200
    data = resp.json()
    assert data["compute_ms"] < 150.0
    assert data["diagnostics"]["equal_variance_violated"] is True
    assert data["diagnostics"]["normality_violated"] is False
    assert len(data["ttest_rows"]) == 2
    assert len(data["descriptives"]) == 2


def test_csv_upload_and_error_handling(tmp_path: Path) -> None:
    client = _make_client(tmp_path)

    valid_csv = (
        "group,value,cohort\n"
        "Ctrl,10.2,X\nCtrl,11.1,Y\nCtrl,9.8,Z\nCtrl,10.5,X\n"
        "Treat,15.3,Y\nTreat,16.1,Z\nTreat,14.8,X\nTreat,15.9,Y\n"
    )
    upload = client.post(
        "/api/datasets/upload",
        files={"file": ("trial_data.csv", valid_csv.encode("utf-8"), "text/csv")},
    )
    assert upload.status_code == 201
    uploaded = upload.json()
    dataset_id = uploaded["dataset"]["id"]
    assert uploaded["dataset"]["name"] == "trial_data.csv"
    assert uploaded["dataset"]["row_count"] == 8

    # Analyze valid 2-group column
    ok_res = client.post(
        "/api/analyze/independent-ttest",
        json={
            "dataset_id": dataset_id,
            "dependent_var": "value",
            "grouping_var": "group",
        },
    )
    assert ok_res.status_code == 200
    assert ok_res.json()["analysis"]["n_used"] == 8

    # Analyze invalid 3-group column -> HTTP 422
    bad_group = client.post(
        "/api/analyze/independent-ttest",
        json={
            "dataset_id": dataset_id,
            "dependent_var": "value",
            "grouping_var": "cohort",
        },
    )
    assert bad_group.status_code == 422
    assert "exactly 2" in bad_group.json()["detail"]

    # Reject empty CSV -> HTTP 422
    empty_upload = client.post(
        "/api/datasets/upload",
        files={"file": ("empty.csv", b"", "text/csv")},
    )
    assert empty_upload.status_code == 422

    # Reject non-CSV extension -> HTTP 400
    bad_ext = client.post(
        "/api/datasets/upload",
        files={"file": ("notes.txt", b"a,b\n1,2\n", "text/plain")},
    )
    assert bad_ext.status_code == 400

    # Unknown dataset -> HTTP 404
    missing_ds = client.post(
        "/api/analyze/independent-ttest",
        json={
            "dataset_id": "does_not_exist",
            "dependent_var": "value",
            "grouping_var": "group",
        },
    )
    assert missing_ds.status_code == 404
