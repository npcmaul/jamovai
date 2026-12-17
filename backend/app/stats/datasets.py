from __future__ import annotations

import csv
import io
import math
import re
import secrets
import threading
import time
from collections import OrderedDict
from dataclasses import dataclass, field
from pathlib import Path
from typing import Literal

from app.config import DATA_DIR
from app.schemas.dataset import (
    CellEdit,
    ColumnInfo,
    DatasetCellUpdateResponse,
    DatasetPreviewResponse,
    DatasetSummary,
    MeasureType,
    VariableUpdateRequest,
    VariableUpdateResponse,
)
from app.stats.primitives import canonical_group_key

MISSING_TOKENS = frozenset({"", "na", "n/a", "nan", "null", "none"})
MAX_PREVIEW_ROWS = 5000


def _normalize_cell(raw: str | None) -> str | None:
    if raw is None:
        return None
    stripped = raw.strip()
    if stripped.lower() in MISSING_TOKENS:
        return None
    return stripped


def _parse_finite_float(value: str) -> float | None:
    try:
        parsed = float(value)
    except ValueError:
        return None
    if not math.isfinite(parsed):
        return None
    return parsed


def _slugify_filename(filename: str) -> str:
    stem = Path(filename).stem.lower()
    slug = re.sub(r"[^a-z0-9]+", "_", stem).strip("_")
    return slug[:32] or "dataset"


@dataclass(slots=True)
class DatasetRecord:
    summary: DatasetSummary
    rows: list[dict[str, str | float | int | None]]
    source_columns: dict[str, str] = field(default_factory=dict)

    def preview(self, limit: int = 15) -> DatasetPreviewResponse:
        clamped = max(1, min(limit, MAX_PREVIEW_ROWS))
        return DatasetPreviewResponse(
            dataset=self.summary,
            rows=self.rows[:clamped],
            preview_limit=clamped,
        )


def parse_csv_bytes(
    content: bytes,
    dataset_id: str,
    name: str,
) -> DatasetRecord:
    """Parse UTF-8 CSV bytes into a typed DatasetRecord with inferred column kinds."""
    if not content or not content.strip():
        raise ValueError("CSV file is empty.")

    try:
        text = content.decode("utf-8-sig")
    except UnicodeDecodeError as exc:
        raise ValueError("CSV file must be valid UTF-8 text.") from exc

    reader = csv.DictReader(io.StringIO(text, newline=""))
    if not reader.fieldnames:
        raise ValueError("CSV file is missing a header row.")

    raw_headers = [header.strip() if header is not None else "" for header in reader.fieldnames]
    if any(not header for header in raw_headers):
        raise ValueError("CSV header contains an empty column name.")
    if len(set(raw_headers)) != len(raw_headers):
        raise ValueError("CSV header contains duplicate column names.")

    raw_rows: list[dict[str, str | None]] = []
    for row in reader:
        if None in row:
            raise ValueError("CSV row has more fields than header columns.")
        normalized_row: dict[str, str | None] = {}
        for orig_key, clean_key in zip(reader.fieldnames, raw_headers, strict=True):
            normalized_row[clean_key] = _normalize_cell(row.get(orig_key))
        # Skip completely blank lines
        if any(val is not None for val in normalized_row.values()):
            raw_rows.append(normalized_row)

    if not raw_rows:
        raise ValueError("CSV file contains no data rows.")

    column_infos: list[ColumnInfo] = []
    column_kinds: dict[str, Literal["numeric", "categorical"]] = {}

    for col in raw_headers:
        non_missing = [row[col] for row in raw_rows if row[col] is not None]
        missing_count = len(raw_rows) - len(non_missing)
        all_numeric = bool(non_missing) and all(
            _parse_finite_float(val) is not None for val in non_missing
        )
        kind: Literal["numeric", "categorical"] = "numeric" if all_numeric else "categorical"
        column_kinds[col] = kind

        if kind == "numeric":
            unique_vals = {_parse_finite_float(val) for val in non_missing}
        else:
            unique_vals = set(non_missing)

        column_infos.append(
            ColumnInfo(
                name=col,
                kind=kind,
                unique_count=len(unique_vals),
                missing_count=missing_count,
            )
        )

    typed_rows: list[dict[str, str | float | int | None]] = []
    for raw_row in raw_rows:
        typed: dict[str, str | float | int | None] = {}
        for col in raw_headers:
            cell = raw_row[col]
            if cell is None:
                typed[col] = None
            elif column_kinds[col] == "numeric":
                num = _parse_finite_float(cell)
                is_plain_int = (
                    num is not None
                    and num.is_integer()
                    and "." not in cell
                    and "e" not in cell.lower()
                )
                if is_plain_int:
                    typed[col] = int(num)
                else:
                    typed[col] = num
            else:
                typed[col] = cell
        typed_rows.append(typed)

    summary = DatasetSummary(
        id=dataset_id,
        name=name,
        row_count=len(typed_rows),
        columns=column_infos,
    )
    return DatasetRecord(
        summary=summary,
        rows=typed_rows,
        source_columns={col: col for col in raw_headers},
    )


def _coerce_numeric_cell(raw_text: str) -> int | float | None:
    num = _parse_finite_float(raw_text)
    if num is None:
        return None
    if num.is_integer() and "." not in raw_text and "e" not in raw_text.lower():
        return int(num)
    return num


def _normalize_edit_value(value: str | float | int | None) -> str | None:
    if value is None:
        return None
    if isinstance(value, bool):
        raise ValueError("Cell value cannot be a boolean.")
    if isinstance(value, int):
        return str(value)
    if isinstance(value, float):
        if not math.isfinite(value):
            raise ValueError("Cell value must be a finite number.")
        return repr(value)
    return _normalize_cell(value)


def _cell_to_raw_text(value: str | float | int | None) -> str | None:
    if value is None:
        return None
    if isinstance(value, int):
        return str(value)
    if isinstance(value, float):
        return canonical_group_key(value) or None
    return _normalize_cell(value)


def _normalize_value_labels_for_column(
    kind: Literal["numeric", "categorical"],
    value_labels: dict[str, str],
) -> dict[str, str]:
    if kind != "numeric":
        return dict(value_labels)
    normalized: dict[str, str] = {}
    for key, text in value_labels.items():
        parsed = _parse_finite_float(key)
        canon_key = canonical_group_key(parsed) if parsed is not None else key
        if canon_key in normalized and normalized[canon_key] != text:
            raise ValueError(f"Duplicate value label for level '{canon_key}'.")
        normalized[canon_key] = text
    return normalized


def _resolve_recomputed_measure(
    *,
    kind: Literal["numeric", "categorical"],
    prev_col: ColumnInfo | None,
) -> MeasureType:
    if prev_col is None:
        return "continuous" if kind == "numeric" else "nominal"
    if kind == "categorical":
        return "ordinal" if prev_col.measure_type == "ordinal" else "nominal"
    if prev_col.kind == "categorical" and prev_col.measure_type == "nominal":
        return "continuous"
    return prev_col.measure_type or "continuous"


def _recompute_value_labels(
    kind: Literal["numeric", "categorical"],
    prev_col: ColumnInfo | None,
) -> dict[str, str]:
    if prev_col is None or not prev_col.value_labels:
        return {}
    if kind != "numeric":
        return dict(prev_col.value_labels)
    canonicalized: dict[str, str] = {}
    for key, text in prev_col.value_labels.items():
        parsed = _parse_finite_float(key)
        canon_key = canonical_group_key(parsed) if parsed is not None else key
        if canon_key not in canonicalized:
            canonicalized[canon_key] = text
    return canonicalized


def _recompute_column(
    rows: list[dict[str, str | float | int | None]],
    col: str,
    *,
    prev_col: ColumnInfo | None = None,
) -> ColumnInfo:
    raw_texts = [_cell_to_raw_text(row.get(col)) for row in rows]
    non_missing = [text for text in raw_texts if text is not None]
    missing_count = len(rows) - len(non_missing)
    all_numeric = bool(non_missing) and all(
        _parse_finite_float(text) is not None for text in non_missing
    )
    kind: Literal["numeric", "categorical"] = "numeric" if all_numeric else "categorical"

    if kind == "numeric":
        unique_vals: set[object] = {_parse_finite_float(text) for text in non_missing}
        for row, text in zip(rows, raw_texts, strict=True):
            row[col] = None if text is None else _coerce_numeric_cell(text)
    else:
        unique_vals = set(non_missing)
        for row, text in zip(rows, raw_texts, strict=True):
            row[col] = text

    return ColumnInfo(
        name=col,
        kind=kind,
        measure_type=_resolve_recomputed_measure(kind=kind, prev_col=prev_col),
        label=prev_col.label if prev_col is not None else None,
        value_labels=_recompute_value_labels(kind, prev_col),
        unique_count=len(unique_vals),
        missing_count=missing_count,
    )


class DatasetRegistry:
    """In-memory registry of built-in and LRU-bounded user-uploaded datasets."""

    def __init__(self, builtin_data_dir: Path | None = None, *, max_uploads: int = 10) -> None:
        self._lock = threading.RLock()
        self._builtin_ids: set[str] = set()
        self._datasets: dict[str, DatasetRecord] = {}
        self._upload_lru: OrderedDict[str, None] = OrderedDict()
        self._max_uploads = max(1, max_uploads)
        self._data_dir = builtin_data_dir if builtin_data_dir is not None else DATA_DIR
        self._load_builtin_datasets()

    def _load_builtin_datasets(self) -> None:
        for dataset_id, filename in (
            ("study_scores", "study_scores.csv"),
            ("study_habits", "study_habits.csv"),
            ("course_outcomes", "course_outcomes.csv"),
        ):
            path = self._data_dir / filename
            if not path.exists():
                continue
            record = parse_csv_bytes(path.read_bytes(), dataset_id=dataset_id, name=filename)
            self._datasets[record.summary.id] = record
            self._builtin_ids.add(record.summary.id)

    def list_summaries(self) -> list[DatasetSummary]:
        with self._lock:
            return [record.summary for record in self._datasets.values()]

    def get(self, dataset_id: str) -> DatasetRecord | None:
        with self._lock:
            record = self._datasets.get(dataset_id)
            if record is not None and dataset_id in self._upload_lru:
                self._upload_lru.move_to_end(dataset_id)
            return record

    def register_upload(self, filename: str, content: bytes) -> DatasetRecord:
        clean_name = Path(filename or "uploaded.csv").name
        slug = _slugify_filename(clean_name)
        dataset_id = f"{slug}_{secrets.token_hex(4)}"
        record = parse_csv_bytes(content, dataset_id=dataset_id, name=clean_name)
        with self._lock:
            self._datasets[dataset_id] = record
            self._upload_lru[dataset_id] = None

            while len(self._upload_lru) > self._max_uploads:
                evicted_id, _ = self._upload_lru.popitem(last=False)
                if evicted_id not in self._builtin_ids:
                    self._datasets.pop(evicted_id, None)

        return record

    def update_cells(
        self,
        dataset_id: str,
        edits: list[CellEdit],
    ) -> DatasetCellUpdateResponse | None:
        start = time.perf_counter()
        with self._lock:
            record = self._datasets.get(dataset_id)
            if record is None:
                return None
            if dataset_id in self._upload_lru:
                self._upload_lru.move_to_end(dataset_id)

            col_names = {col.name for col in record.summary.columns}
            row_count = len(record.rows)
            normalized_edits: list[tuple[int, str, str | None]] = []
            for edit in edits:
                if edit.row_index >= row_count:
                    raise ValueError(
                        f"Row index {edit.row_index} out of range (dataset has {row_count} rows)."
                    )
                if edit.column not in col_names:
                    raise ValueError(f"Column '{edit.column}' not found in dataset.")
                normalized_edits.append(
                    (edit.row_index, edit.column, _normalize_edit_value(edit.value))
                )

            next_rows = [dict(row) for row in record.rows]
            touched_columns: set[str] = set()
            touched_row_indices: set[int] = set()
            for row_index, column, norm_val in normalized_edits:
                next_rows[row_index][column] = norm_val
                touched_columns.add(column)
                touched_row_indices.add(row_index)

            next_columns: list[ColumnInfo] = []
            for col in record.summary.columns:
                if col.name in touched_columns:
                    next_columns.append(_recompute_column(next_rows, col.name, prev_col=col))
                else:
                    next_columns.append(col)

            next_summary = DatasetSummary(
                id=record.summary.id,
                name=record.summary.name,
                row_count=len(next_rows),
                columns=next_columns,
            )
            self._datasets[dataset_id] = DatasetRecord(
                summary=next_summary,
                rows=next_rows,
                source_columns=dict(record.source_columns),
            )
            changed_row_indices = set(touched_row_indices)
            for idx, (old_row, new_row) in enumerate(zip(record.rows, next_rows, strict=True)):
                if idx in changed_row_indices:
                    continue
                for col_name in touched_columns:
                    old_val = old_row.get(col_name)
                    new_val = new_row.get(col_name)
                    if type(old_val) is not type(new_val) or old_val != new_val:
                        changed_row_indices.add(idx)
                        break
            updated_rows = {idx: dict(next_rows[idx]) for idx in sorted(changed_row_indices)}

        compute_ms = round((time.perf_counter() - start) * 1000.0, 3)
        return DatasetCellUpdateResponse(
            dataset=next_summary,
            updated_rows=updated_rows,
            compute_ms=compute_ms,
        )

    def update_variable(
        self,
        dataset_id: str,
        column_name: str,
        update: VariableUpdateRequest,
    ) -> VariableUpdateResponse | None:
        start = time.perf_counter()
        with self._lock:
            record = self._datasets.get(dataset_id)
            if record is None:
                return None
            if dataset_id in self._upload_lru:
                self._upload_lru.move_to_end(dataset_id)

            target_index = next(
                (idx for idx, col in enumerate(record.summary.columns) if col.name == column_name),
                None,
            )
            if target_index is None:
                raise ValueError(f"Column '{column_name}' not found in dataset.")

            current_col = record.summary.columns[target_index]
            target_name = (
                update.name
                if "name" in update.model_fields_set and update.name is not None
                else current_col.name
            )
            if target_name != column_name and any(
                col.name == target_name for col in record.summary.columns
            ):
                raise ValueError(f"Variable name '{target_name}' already exists in dataset.")

            default_measure: MeasureType = (
                "continuous" if current_col.kind == "numeric" else "nominal"
            )
            target_measure: MeasureType = (
                update.measure_type
                if "measure_type" in update.model_fields_set and update.measure_type is not None
                else (current_col.measure_type or default_measure)
            )
            if current_col.kind == "categorical" and target_measure == "continuous":
                raise ValueError("Categorical columns cannot have a continuous measure type.")

            target_label = (
                update.label if "label" in update.model_fields_set else current_col.label
            )
            target_value_labels = (
                _normalize_value_labels_for_column(current_col.kind, update.value_labels)
                if "value_labels" in update.model_fields_set and update.value_labels is not None
                else dict(current_col.value_labels)
            )

            updated_col = ColumnInfo(
                name=target_name,
                kind=current_col.kind,
                measure_type=target_measure,
                label=target_label,
                value_labels=target_value_labels,
                unique_count=current_col.unique_count,
                missing_count=current_col.missing_count,
            )

            next_columns = list(record.summary.columns)
            next_columns[target_index] = updated_col

            if target_name != column_name:
                next_rows = [
                    {(target_name if k == column_name else k): v for k, v in row.items()}
                    for row in record.rows
                ]
            else:
                next_rows = [dict(row) for row in record.rows]

            next_source_columns = dict(record.source_columns)
            if target_name != column_name:
                original_name = next_source_columns.pop(column_name, column_name)
                next_source_columns[target_name] = original_name

            next_summary = DatasetSummary(
                id=record.summary.id,
                name=record.summary.name,
                row_count=len(next_rows),
                columns=next_columns,
            )
            self._datasets[dataset_id] = DatasetRecord(
                summary=next_summary,
                rows=next_rows,
                source_columns=next_source_columns,
            )

        compute_ms = round((time.perf_counter() - start) * 1000.0, 3)
        return VariableUpdateResponse(
            dataset=next_summary,
            updated_column=updated_col,
            previous_name=column_name,
            compute_ms=compute_ms,
        )
