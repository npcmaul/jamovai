"""In-memory dataset registry, CSV parsing, and built-in sample loader."""

from __future__ import annotations

import csv
import io
import math
import re
import secrets
from collections import OrderedDict
from dataclasses import dataclass
from pathlib import Path
from typing import Literal

from app.config import DATA_DIR
from app.schemas.dataset import ColumnInfo, DatasetPreviewResponse, DatasetSummary

MISSING_TOKENS = frozenset({"", "na", "n/a", "nan", "null", "none"})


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
    """In-memory parsed dataset with typed preview rows and column metadata."""

    summary: DatasetSummary
    rows: list[dict[str, str | float | int | None]]

    def preview(self, limit: int = 15) -> DatasetPreviewResponse:
        clamped = max(1, min(limit, 200))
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
    return DatasetRecord(summary=summary, rows=typed_rows)


class DatasetRegistry:
    """In-memory registry of built-in and LRU-bounded user-uploaded datasets."""

    def __init__(self, builtin_data_dir: Path | None = None, *, max_uploads: int = 10) -> None:
        self._builtin_ids: set[str] = set()
        self._datasets: dict[str, DatasetRecord] = {}
        self._upload_lru: OrderedDict[str, None] = OrderedDict()
        self._max_uploads = max(1, max_uploads)
        self._data_dir = builtin_data_dir if builtin_data_dir is not None else DATA_DIR
        self._load_builtin_datasets()

    def _load_builtin_datasets(self) -> None:
        study_scores_path = self._data_dir / "study_scores.csv"
        if study_scores_path.exists():
            record = parse_csv_bytes(
                study_scores_path.read_bytes(),
                dataset_id="study_scores",
                name="study_scores.csv",
            )
            self._datasets[record.summary.id] = record
            self._builtin_ids.add(record.summary.id)

    def list_summaries(self) -> list[DatasetSummary]:
        return [record.summary for record in self._datasets.values()]

    def get(self, dataset_id: str) -> DatasetRecord | None:
        record = self._datasets.get(dataset_id)
        if record is not None and dataset_id in self._upload_lru:
            self._upload_lru.move_to_end(dataset_id)
        return record

    def register_upload(self, filename: str, content: bytes) -> DatasetRecord:
        clean_name = Path(filename or "uploaded.csv").name
        slug = _slugify_filename(clean_name)
        dataset_id = f"{slug}_{secrets.token_hex(4)}"
        record = parse_csv_bytes(content, dataset_id=dataset_id, name=clean_name)
        self._datasets[dataset_id] = record
        self._upload_lru[dataset_id] = None

        while len(self._upload_lru) > self._max_uploads:
            evicted_id, _ = self._upload_lru.popitem(last=False)
            if evicted_id not in self._builtin_ids:
                self._datasets.pop(evicted_id, None)

        return record
