"""FastAPI application entrypoint for JamovAI."""

from __future__ import annotations

from typing import Any

from fastapi import FastAPI, File, HTTPException, Query, UploadFile, WebSocket
from fastapi.middleware.cors import CORSMiddleware

from app.config import MAX_UPLOAD_BYTES, SettingsStore
from app.explain.cache import StaticConceptCache
from app.explain.service import handle_explain_websocket
from app.llm.client import LLMClient, OpenAICompatibleLLMClient
from app.schemas.anova import OneWayAnovaRequest, OneWayAnovaResponse
from app.schemas.correlation import CorrelationMatrixRequest, CorrelationMatrixResponse
from app.schemas.dataset import (
    DatasetCellUpdateRequest,
    DatasetCellUpdateResponse,
    DatasetListResponse,
    DatasetPreviewResponse,
    VariableUpdateRequest,
    VariableUpdateResponse,
)
from app.schemas.descriptives import DescriptivesRequest, DescriptivesResponse
from app.schemas.one_sample_ttest import OneSampleTTestRequest, OneSampleTTestResponse
from app.schemas.paired_ttest import PairedTTestRequest, PairedTTestResponse
from app.schemas.settings import (
    DevSettingsResponse,
    DevStatusResponse,
    SettingsResponse,
    SettingsUpdateRequest,
)
from app.schemas.stats import IndependentTTestRequest, IndependentTTestResponse
from app.stats.datasets import MAX_PREVIEW_ROWS, DatasetRegistry
from app.stats.engine import SciPyStatsEngine, StatsEngine
from app.tts.base import TTSProvider
from app.tts.router import TTSProviderRouter


def create_app(
    *,
    dataset_registry: DatasetRegistry | None = None,
    stats_engine: StatsEngine | None = None,
    settings_store: SettingsStore | None = None,
    llm_client: LLMClient | None = None,
    concept_cache: StaticConceptCache | None = None,
    tts_provider: TTSProvider | None = None,
) -> FastAPI:
    """Create and wire the JamovAI FastAPI application."""
    app = FastAPI(title="JamovAI Backend", version="0.1.0")

    app.add_middleware(
        CORSMiddleware,
        allow_origins=[
            "http://127.0.0.1:5173",
            "http://localhost:5173",
            "http://127.0.0.1:4173",
            "http://localhost:4173",
        ],
        allow_credentials=False,
        allow_methods=["GET", "POST", "PUT", "PATCH", "OPTIONS"],
        allow_headers=["Content-Type"],
    )

    registry = dataset_registry if dataset_registry is not None else DatasetRegistry()
    engine: StatsEngine = stats_engine if stats_engine is not None else SciPyStatsEngine()
    settings = settings_store if settings_store is not None else SettingsStore()
    llm: LLMClient = (
        llm_client if llm_client is not None else OpenAICompatibleLLMClient(settings)
    )
    cache = concept_cache if concept_cache is not None else StaticConceptCache()
    tts: TTSProvider = tts_provider if tts_provider is not None else TTSProviderRouter(settings)

    app.state.dataset_registry = registry
    app.state.stats_engine = engine
    app.state.settings_store = settings
    app.state.llm_client = llm
    app.state.concept_cache = cache
    app.state.tts_provider = tts

    @app.get("/api/health")
    def health() -> dict[str, str]:
        return {"status": "ok", "service": "jamovai-backend"}

    @app.get("/api/datasets", response_model=DatasetListResponse)
    def list_datasets() -> DatasetListResponse:
        return DatasetListResponse(datasets=registry.list_summaries())

    @app.get("/api/datasets/{dataset_id}/preview", response_model=DatasetPreviewResponse)
    def preview_dataset(
        dataset_id: str,
        limit: int = Query(default=15, ge=1, le=MAX_PREVIEW_ROWS),
    ) -> DatasetPreviewResponse:
        record = registry.get(dataset_id)
        if record is None:
            raise HTTPException(status_code=404, detail=f"Dataset '{dataset_id}' not found.")
        return record.preview(limit=limit)

    @app.patch("/api/datasets/{dataset_id}/cells", response_model=DatasetCellUpdateResponse)
    def update_dataset_cells(
        dataset_id: str,
        payload: DatasetCellUpdateRequest,
    ) -> DatasetCellUpdateResponse:
        try:
            updated = registry.update_cells(dataset_id, payload.edits)
        except ValueError as exc:
            raise HTTPException(status_code=422, detail=str(exc)) from exc
        if updated is None:
            raise HTTPException(status_code=404, detail=f"Dataset '{dataset_id}' not found.")
        return updated

    @app.patch(
        "/api/datasets/{dataset_id}/variables/{column_name:path}",
        response_model=VariableUpdateResponse,
    )
    def update_dataset_variable(
        dataset_id: str,
        column_name: str,
        payload: VariableUpdateRequest,
    ) -> VariableUpdateResponse:
        try:
            updated = registry.update_variable(dataset_id, column_name, payload)
        except ValueError as exc:
            raise HTTPException(status_code=422, detail=str(exc)) from exc
        if updated is None:
            raise HTTPException(status_code=404, detail=f"Dataset '{dataset_id}' not found.")
        return updated

    @app.post("/api/datasets/upload", response_model=DatasetPreviewResponse, status_code=201)
    async def upload_dataset(file: UploadFile = File(...)) -> DatasetPreviewResponse:  # noqa: B008
        filename = file.filename or "uploaded.csv"
        if not filename.lower().endswith(".csv"):
            raise HTTPException(status_code=400, detail="Only .csv files are supported.")

        content = await file.read(MAX_UPLOAD_BYTES + 1)
        if len(content) > MAX_UPLOAD_BYTES:
            raise HTTPException(
                status_code=413,
                detail="CSV file exceeds the 5 MB upload limit.",
            )

        try:
            record = registry.register_upload(filename, content)
        except ValueError as exc:
            raise HTTPException(status_code=422, detail=str(exc)) from exc

        return record.preview(limit=MAX_PREVIEW_ROWS)

    @app.post("/api/analyze/independent-ttest", response_model=IndependentTTestResponse)
    def analyze_independent_ttest(
        payload: IndependentTTestRequest,
    ) -> IndependentTTestResponse:
        record = registry.get(payload.dataset_id)
        if record is None:
            raise HTTPException(
                status_code=404, detail=f"Dataset '{payload.dataset_id}' not found."
            )
        try:
            return engine.run_independent_ttest(record, payload)
        except ValueError as exc:
            raise HTTPException(status_code=422, detail=str(exc)) from exc

    @app.post("/api/analyze/descriptives", response_model=DescriptivesResponse)
    def analyze_descriptives(payload: DescriptivesRequest) -> DescriptivesResponse:
        record = registry.get(payload.dataset_id)
        if record is None:
            raise HTTPException(
                status_code=404, detail=f"Dataset '{payload.dataset_id}' not found."
            )
        try:
            return engine.run_descriptives(record, payload)
        except ValueError as exc:
            raise HTTPException(status_code=422, detail=str(exc)) from exc

    @app.post("/api/analyze/one-way-anova", response_model=OneWayAnovaResponse)
    def analyze_one_way_anova(payload: OneWayAnovaRequest) -> OneWayAnovaResponse:
        record = registry.get(payload.dataset_id)
        if record is None:
            raise HTTPException(
                status_code=404, detail=f"Dataset '{payload.dataset_id}' not found."
            )
        try:
            return engine.run_one_way_anova(record, payload)
        except ValueError as exc:
            raise HTTPException(status_code=422, detail=str(exc)) from exc

    @app.post("/api/analyze/paired-ttest", response_model=PairedTTestResponse)
    def analyze_paired_ttest(payload: PairedTTestRequest) -> PairedTTestResponse:
        record = registry.get(payload.dataset_id)
        if record is None:
            raise HTTPException(
                status_code=404, detail=f"Dataset '{payload.dataset_id}' not found."
            )
        try:
            return engine.run_paired_ttest(record, payload)
        except ValueError as exc:
            raise HTTPException(status_code=422, detail=str(exc)) from exc

    @app.post("/api/analyze/one-sample-ttest", response_model=OneSampleTTestResponse)
    def analyze_one_sample_ttest(payload: OneSampleTTestRequest) -> OneSampleTTestResponse:
        record = registry.get(payload.dataset_id)
        if record is None:
            raise HTTPException(
                status_code=404, detail=f"Dataset '{payload.dataset_id}' not found."
            )
        try:
            return engine.run_one_sample_ttest(record, payload)
        except ValueError as exc:
            raise HTTPException(status_code=422, detail=str(exc)) from exc

    @app.post("/api/analyze/correlation-matrix", response_model=CorrelationMatrixResponse)
    def analyze_correlation_matrix(
        payload: CorrelationMatrixRequest,
    ) -> CorrelationMatrixResponse:
        record = registry.get(payload.dataset_id)
        if record is None:
            raise HTTPException(
                status_code=404, detail=f"Dataset '{payload.dataset_id}' not found."
            )
        try:
            return engine.run_correlation_matrix(record, payload)
        except ValueError as exc:
            raise HTTPException(status_code=422, detail=str(exc)) from exc

    def _require_dev_settings_enabled() -> None:
        if not settings.is_dev_settings_enabled():
            raise HTTPException(
                status_code=403,
                detail=(
                    "Developer settings are disabled. "
                    "Set JAMOVAI_DEV_SETTINGS_ENABLED=true in .env."
                ),
            )

    @app.get("/api/settings", response_model=SettingsResponse)
    def get_settings() -> SettingsResponse:
        _require_dev_settings_enabled()
        return settings.get_public()

    @app.put("/api/settings", response_model=SettingsResponse)
    def update_settings(payload: SettingsUpdateRequest) -> SettingsResponse:
        _require_dev_settings_enabled()
        return settings.update(payload)

    @app.get("/api/dev/status", response_model=DevStatusResponse)
    def get_dev_status() -> DevStatusResponse:
        return settings.get_dev_status()

    @app.get("/api/dev/settings", response_model=DevSettingsResponse)
    def get_dev_settings() -> DevSettingsResponse:
        _require_dev_settings_enabled()
        return settings.get_dev_public()

    @app.put("/api/dev/settings", response_model=DevSettingsResponse)
    def update_dev_settings(payload: SettingsUpdateRequest) -> DevSettingsResponse:
        _require_dev_settings_enabled()
        return settings.update_dev(payload)

    @app.get("/api/tts/status")
    def get_tts_status() -> dict[str, Any]:
        if isinstance(tts, TTSProviderRouter):
            return tts.get_status()
        cfg = settings.load_raw().tts
        return {
            "provider": tts.name,
            "voice": cfg.voice,
            "speed": cfg.speed,
            "ready": True,
        }

    @app.websocket("/ws/explain")
    async def explain_ws(websocket: WebSocket) -> None:
        await handle_explain_websocket(
            websocket,
            llm_client=llm,
            concept_cache=cache,
            tts_provider=tts,
            settings_store=settings,
        )

    return app


app = create_app()
