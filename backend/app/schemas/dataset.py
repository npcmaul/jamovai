from __future__ import annotations

import math
from typing import Any, Literal

from pydantic import BaseModel, ConfigDict, Field, StrictInt, field_validator, model_validator

MAX_CELL_EDITS_PER_REQUEST = 500
MAX_VARIABLE_NAME_LENGTH = 64
MAX_VARIABLE_LABEL_LENGTH = 160
MAX_VALUE_LABELS = 50
MAX_VALUE_LABEL_TEXT_LENGTH = 80
MeasureType = Literal["nominal", "ordinal", "continuous"]


def _validate_clean_text(value: str, *, field_label: str, max_length: int) -> str:
    cleaned = value.strip()
    if any(ord(ch) < 32 or ord(ch) == 127 for ch in cleaned):
        raise ValueError(f"{field_label} cannot contain control characters.")
    if len(cleaned) > max_length:
        raise ValueError(f"{field_label} must be {max_length} characters or fewer.")
    return cleaned


class ColumnInfo(BaseModel):
    model_config = ConfigDict(extra="forbid")

    name: str
    kind: Literal["numeric", "categorical"]
    measure_type: MeasureType | None = None
    label: str | None = None
    value_labels: dict[str, str] = Field(default_factory=dict)
    unique_count: int
    missing_count: int = 0

    @model_validator(mode="after")
    def _default_and_validate_measure(self) -> ColumnInfo:
        if self.measure_type is None:
            self.measure_type = "continuous" if self.kind == "numeric" else "nominal"
        elif self.kind == "categorical" and self.measure_type == "continuous":
            raise ValueError("Categorical columns cannot have a continuous measure type.")
        return self


class DatasetSummary(BaseModel):
    model_config = ConfigDict(extra="forbid")

    id: str
    name: str
    row_count: int
    columns: list[ColumnInfo]


class DatasetListResponse(BaseModel):
    model_config = ConfigDict(extra="forbid")

    datasets: list[DatasetSummary]


class DatasetPreviewResponse(BaseModel):
    model_config = ConfigDict(extra="forbid")

    dataset: DatasetSummary
    rows: list[dict[str, str | float | int | None]]
    preview_limit: int


class CellEdit(BaseModel):
    model_config = ConfigDict(extra="forbid")

    row_index: StrictInt = Field(ge=0)
    column: str = Field(min_length=1)
    value: str | float | int | None = None

    @field_validator("value", mode="before")
    @classmethod
    def _reject_bool_and_non_finite(cls, value: Any) -> Any:
        if isinstance(value, bool):
            raise ValueError("Cell value cannot be a boolean.")
        if isinstance(value, float) and not math.isfinite(value):
            raise ValueError("Cell value must be a finite number.")
        return value


class DatasetCellUpdateRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    edits: list[CellEdit] = Field(min_length=1, max_length=MAX_CELL_EDITS_PER_REQUEST)


class DatasetCellUpdateResponse(BaseModel):
    model_config = ConfigDict(extra="forbid")

    dataset: DatasetSummary
    updated_rows: dict[int, dict[str, str | float | int | None]]
    compute_ms: float


class VariableUpdateRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    name: str | None = None
    measure_type: MeasureType | None = None
    label: str | None = None
    value_labels: dict[str, str] | None = None

    @field_validator("name")
    @classmethod
    def _validate_name(cls, value: str | None) -> str | None:
        if value is None:
            raise ValueError("Variable name cannot be null.")
        cleaned = _validate_clean_text(
            value,
            field_label="Variable name",
            max_length=MAX_VARIABLE_NAME_LENGTH,
        )
        if not cleaned:
            raise ValueError("Variable name cannot be empty.")
        return cleaned

    @field_validator("label")
    @classmethod
    def _validate_label(cls, value: str | None) -> str | None:
        if value is None:
            return None
        cleaned = _validate_clean_text(
            value,
            field_label="Variable label",
            max_length=MAX_VARIABLE_LABEL_LENGTH,
        )
        return cleaned or None

    @field_validator("value_labels")
    @classmethod
    def _validate_value_labels(cls, value: dict[str, str] | None) -> dict[str, str] | None:
        if value is None:
            raise ValueError("value_labels cannot be null.")
        if len(value) > MAX_VALUE_LABELS:
            raise ValueError(f"At most {MAX_VALUE_LABELS} value labels are supported.")
        cleaned: dict[str, str] = {}
        seen_keys: set[str] = set()
        for raw_key, raw_label in value.items():
            key = _validate_clean_text(
                raw_key,
                field_label="Value label key",
                max_length=MAX_VARIABLE_NAME_LENGTH,
            )
            if not key:
                raise ValueError("Value label key cannot be empty.")
            if key in seen_keys:
                raise ValueError(f"Duplicate value label key '{key}'.")
            seen_keys.add(key)
            label_text = _validate_clean_text(
                raw_label,
                field_label="Value label text",
                max_length=MAX_VALUE_LABEL_TEXT_LENGTH,
            )
            if label_text:
                cleaned[key] = label_text
        return cleaned

    @model_validator(mode="after")
    def _require_non_empty_patch(self) -> VariableUpdateRequest:
        if not self.model_fields_set:
            raise ValueError("At least one variable field must be updated.")
        if "measure_type" in self.model_fields_set and self.measure_type is None:
            raise ValueError("measure_type cannot be null.")
        return self


class VariableUpdateResponse(BaseModel):
    model_config = ConfigDict(extra="forbid")

    dataset: DatasetSummary
    updated_column: ColumnInfo
    previous_name: str
    compute_ms: float
