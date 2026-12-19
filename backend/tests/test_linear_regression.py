from __future__ import annotations

import numpy as np
import pytest
from fastapi.testclient import TestClient

from app.main import create_app
from app.schemas.regression import LinearRegressionOptions, LinearRegressionRequest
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
