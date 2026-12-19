from __future__ import annotations

import subprocess
import sys
import warnings
from pathlib import Path

import numpy as np
import pytest
from fastapi.testclient import TestClient

from app.main import create_app
from app.schemas.regression import LinearRegressionOptions, LinearRegressionRequest
from app.stats import regression_diagnostics
from app.stats.datasets import DatasetRegistry, parse_csv_bytes
from app.stats.engine import SciPyStatsEngine


def _csv() -> str:
    rows = ["group,x,y"]
    for i in range(20):
        group, x = ("A", i) if i < 10 else ("B", i - 10)
        noise = (-1, 1, 0, 0, 0, 0, 0, 0, 1, -1)[x]
        rows.append(f"{group},{x},{4 + 2 * x + (3 if group == 'B' else 0) + noise}")
    rows.append("A,,30")
    return "\n".join(rows) + "\n"


def _record():
    return parse_csv_bytes(_csv().encode(), dataset_id="reg", name="reg.csv")


def _request() -> LinearRegressionRequest:
    return LinearRegressionRequest(
        dataset_id="reg",
        dependent_var="y",
        covariates=["x"],
        factors=["group"],
        options=LinearRegressionOptions(standardized_beta=True),
    )


def test_ols_coefficients_complete_cases_and_factor_labels() -> None:
    dataset = _record()
    factor = next(column for column in dataset.summary.columns if column.name == "group")
    factor.value_labels = {"A": "Control", "B": "Treatment"}
    result = SciPyStatsEngine().run_linear_regression(dataset, _request())
    by_term = {item.term: item for item in result.coefficients}

    assert result.analysis.n_total == 21
    assert result.analysis.n_used == 20
    assert result.analysis.n_excluded == 1
    assert result.analysis.reference_levels == {"group": "A"}
    assert by_term["x"].estimate == pytest.approx(2.0)
    assert by_term["group[Treatment]"].estimate == pytest.approx(3.0)
    assert by_term["group[Treatment]"].level_label == "Treatment"
    assert by_term["x"].standard_error is not None
    assert by_term["x"].ci_low < by_term["x"].estimate < by_term["x"].ci_high
    assert by_term["x"].standardized_beta == pytest.approx(
        2.0 * np.std([row["x"] for row in dataset.rows[:20]], ddof=1)
        / np.std([row["y"] for row in dataset.rows[:20]], ddof=1)
    )
    assert result.f_statistic is not None and result.f_p_value is not None
    assert result.notes == ["1 rows excluded by listwise deletion."]


def test_linear_regression_validates_predictors_and_reference_levels() -> None:
    engine, dataset = SciPyStatsEngine(), _record()
    with pytest.raises(ValueError, match="at least one predictor"):
        engine.run_linear_regression(
            dataset,
            LinearRegressionRequest(dataset_id="reg", dependent_var="y"),
        )
    with pytest.raises(ValueError, match="Reference level"):
        engine.run_linear_regression(
            dataset,
            LinearRegressionRequest(
                dataset_id="reg",
                dependent_var="y",
                covariates=["x"],
                factors=["group"],
                reference_levels={"group": "missing"},
            ),
        )
    with pytest.raises(ValueError, match="must be distinct"):
        engine.run_linear_regression(
            dataset,
            LinearRegressionRequest(
                dataset_id="reg",
                dependent_var="y",
                covariates=["x", "x"],
            ),
        )


def test_numeric_nominal_factor_and_perfect_fit_are_supported() -> None:
    dataset = parse_csv_bytes(
        b"group,y\n0,1\n0,1\n0,1\n1,4\n1,4\n1,4\n",
        dataset_id="coded",
        name="coded.csv",
    )
    factor = next(column for column in dataset.summary.columns if column.name == "group")
    factor.measure_type = "nominal"
    factor.value_labels = {"0": "Control", "1": "Treatment"}
    request = LinearRegressionRequest(
        dataset_id="coded",
        dependent_var="y",
        factors=["group"],
        reference_levels={"group": "0.0"},
    )

    result = SciPyStatsEngine().run_linear_regression(dataset, request)
    treatment = next(row for row in result.coefficients if row.predictor == "group")

    assert result.analysis.reference_levels == {"group": "0"}
    assert treatment.term == "group[Treatment]"
    assert treatment.estimate == pytest.approx(3.0)
    assert treatment.standardized_beta is None
    assert result.f_statistic is None


@pytest.mark.parametrize("scale", [1e-10, 1e-160, 1e-200])
def test_small_scale_outcomes_keep_stable_fit_statistics(scale: float) -> None:
    dataset = parse_csv_bytes(
        f"x,y\n0,0\n1,{scale}\n2,0\n3,{scale}\n".encode(),
        dataset_id="small-scale",
        name="small-scale.csv",
    )
    request = LinearRegressionRequest(
        dataset_id="small-scale",
        dependent_var="y",
        covariates=["x"],
    )

    result = SciPyStatsEngine().run_linear_regression(dataset, request)

    assert result.r_squared == pytest.approx(0.2, rel=1e-12)
    assert result.rmse == pytest.approx(np.sqrt(0.2) * scale, rel=1e-12)
    slope = next(row for row in result.coefficients if row.term == "x")
    assert slope.estimate == pytest.approx(0.2 * scale, rel=1e-12)
    assert slope.standard_error == pytest.approx(np.sqrt(0.08) * scale, rel=1e-12)


def test_linear_regression_api_and_extra_field_rejection() -> None:
    registry = DatasetRegistry()
    record = registry.register_upload("reg.csv", _csv().encode())
    client = TestClient(create_app(dataset_registry=registry))
    payload = _request().model_dump()
    payload["dataset_id"] = record.summary.id
    response = client.post("/api/analyze/linear-regression", json=payload)

    assert response.status_code == 200
    assert response.json()["analysis"]["test_id"] == "linear_regression"
    payload["unexpected"] = True
    assert client.post("/api/analyze/linear-regression", json=payload).status_code == 422


def test_diagnostics_are_deterministic_and_generated_syntax_executes(tmp_path: Path) -> None:
    dataset = _record()
    result = SciPyStatsEngine().run_linear_regression(dataset, _request())
    diagnostics = result.diagnostics

    assert diagnostics.shapiro_w is not None
    assert diagnostics.shapiro_p is not None
    assert diagnostics.breusch_pagan is not None
    assert diagnostics.breusch_pagan_df == 2
    assert diagnostics.breusch_pagan_p is not None
    assert diagnostics.durbin_watson is not None
    assert diagnostics.autocorrelation is not None
    assert diagnostics.durbin_watson_p is not None
    assert diagnostics.durbin_watson_reps == 1000
    assert diagnostics.durbin_watson_seed == 20260
    assert [term.predictor for term in diagnostics.collinearity] == ["x", "group"]
    assert all(np.isfinite(term.gvif) for term in diagnostics.collinearity)

    repeated = SciPyStatsEngine().run_linear_regression(dataset, _request())
    assert repeated.diagnostics.durbin_watson_p == diagnostics.durbin_watson_p
    assert "statsmodels" not in result.python_syntax
    assert "STANDARDIZED = True" in result.python_syntax
    compile(result.python_syntax, "<linear-regression>", "exec")
    csv_path = tmp_path / "reg.csv"
    csv_path.write_text(_csv(), encoding="utf-8")
    completed = subprocess.run(
        [sys.executable, "-W", "error", "-c", result.python_syntax, str(csv_path)],
        capture_output=True,
        text=True,
        check=False,
    )

    assert completed.returncode == 0, completed.stderr
    assert f"R2={result.r_squared:.6g}" in completed.stdout
    assert "Breusch-Pagan (Koenker)" in completed.stdout
    assert "Durbin-Watson" in completed.stdout
    assert "GVIF^(1/(2df))" in completed.stdout
    assert f"p={diagnostics.durbin_watson_p:.6g}" in completed.stdout


def test_regression_diagnostics_fit_within_reactive_budget_on_500_rows() -> None:
    rows = ["x,y"]
    for i in range(500):
        x = i / 10
        residual = ((i * 37) % 19 - 9) * (1 + i / 500)
        rows.append(f"{x},{3 + 0.25 * x + residual}")
    dataset = parse_csv_bytes(
        ("\n".join(rows) + "\n").encode(),
        dataset_id="reg-500",
        name="reg-500.csv",
    )
    request = LinearRegressionRequest(
        dataset_id="reg-500",
        dependent_var="y",
        covariates=["x"],
    )

    result = SciPyStatsEngine().run_linear_regression(dataset, request)

    assert result.analysis.n_used == 500
    assert result.diagnostics.durbin_watson_p is not None
    assert result.compute_ms < 150.0


def test_large_regression_bootstrap_uses_bounded_batches(monkeypatch: pytest.MonkeyPatch) -> None:
    n = 30_000
    predictors = np.column_stack((np.ones(n), np.linspace(-1.0, 1.0, n)))
    residuals = np.sin(np.arange(n) * 0.13)
    real_default_rng = np.random.default_rng
    batch_shapes: list[tuple[int, ...]] = []

    class RecordingRng:
        def __init__(self, seed: int):
            self.rng = real_default_rng(seed)

        def integers(self, low: int, high: int, size: tuple[int, ...]) -> np.ndarray:
            batch_shapes.append(size)
            return self.rng.integers(low, high, size=size)

    monkeypatch.setattr(
        regression_diagnostics.np.random,
        "default_rng",
        lambda seed: RecordingRng(seed),
    )
    result = regression_diagnostics.compute_regression_diagnostics(
        predictors,
        residuals,
        {"x": [0]},
    )

    assert result.durbin_watson_p is not None
    assert len(batch_shapes) == regression_diagnostics.DW_BOOTSTRAP_REPS // 8
    assert max(shape[1] for shape in batch_shapes) == 8


def test_extreme_finite_outcomes_keep_api_and_generated_ci_safe(tmp_path: Path) -> None:
    dataset = parse_csv_bytes(
        b"x,y\n0,1e308\n1,0\n2,1e308\n3,0\n",
        dataset_id="extreme",
        name="extreme.csv",
    )
    request = LinearRegressionRequest(
        dataset_id="extreme",
        dependent_var="y",
        covariates=["x"],
    )

    with warnings.catch_warnings():
        warnings.simplefilter("error", RuntimeWarning)
        result = SciPyStatsEngine().run_linear_regression(dataset, request)

    assert any(
        coefficient.ci_low is None or coefficient.ci_high is None
        for coefficient in result.coefficients
    )
    csv_path = tmp_path / "extreme.csv"
    csv_path.write_text("x,y\n0,1e308\n1,0\n2,1e308\n3,0\n", encoding="utf-8")
    completed = subprocess.run(
        [sys.executable, "-W", "error", "-c", result.python_syntax, str(csv_path)],
        capture_output=True,
        text=True,
        check=False,
    )

    assert completed.returncode == 0, completed.stderr
    assert "95% CI=[" in completed.stdout
    assert "NA]" in completed.stdout
    assert "inf" not in completed.stdout.lower()
