"""Concurrent, cooperatively cancellable LLM -> TTS WebSocket handler for /ws/explain."""

from __future__ import annotations

import asyncio
import base64
import contextlib
import json
import time
from collections.abc import AsyncIterator
from typing import Any

from fastapi import WebSocket, WebSocketDisconnect
from pydantic import ValidationError

from app.config import SettingsStore
from app.explain.cache import StaticConceptCache, should_use_tier1_cache
from app.explain.fallback import build_context_aware_fallback
from app.explain.prompts import build_explain_prompts
from app.explain.text_pipeline import ClauseChunker, sanitize_for_speech
from app.llm.client import LLMClient, LLMNotConfiguredError, LLMStreamError
from app.schemas.explain import ExplainContextPayload
from app.tts.base import TTSProvider, TTSUnavailableError, slice_pcm16_bytes
from app.tts.router import TTSProviderRouter

MAX_SPEAK_TEXT_CHARS = 2400


def _resolve_tts_config(
    tts_provider: TTSProvider,
    settings_store: SettingsStore | None,
) -> tuple[str, str, float]:
    if isinstance(tts_provider, TTSProviderRouter):
        return tts_provider.current_config()
    if settings_store is not None:
        tts = settings_store.load_raw().tts
        return tts_provider.name, tts.voice, tts.speed
    return tts_provider.name, "af_heart", 1.0


async def _iter_list(items: list[str]) -> AsyncIterator[str]:
    for item in items:
        yield item


async def handle_explain_websocket(
    websocket: WebSocket,
    *,
    llm_client: LLMClient,
    concept_cache: StaticConceptCache,
    tts_provider: TTSProvider,
    settings_store: SettingsStore | None = None,
) -> None:
    """Serve /ws/explain with concurrent LLM->TTS pipelining, fallback, and speak_text."""
    await websocket.accept()
    send_lock = asyncio.Lock()
    active_task: asyncio.Task[None] | None = None
    active_request_id: str | None = None
    disconnected = False

    async def safe_send(message: dict[str, Any]) -> bool:
        nonlocal disconnected
        if disconnected:
            return False
        async with send_lock:
            if disconnected:
                return False
            try:
                await websocket.send_json(message)
                return True
            except (WebSocketDisconnect, RuntimeError):
                disconnected = True
                return False

    async def cancel_active(*, emit_cancelled: bool, target_request_id: str | None = None) -> None:
        nonlocal active_task, active_request_id
        if active_task is None:
            return
        if target_request_id is not None and active_request_id != target_request_id:
            return
        task_to_cancel = active_task
        cancelled_id = active_request_id
        active_task = None
        active_request_id = None

        if not task_to_cancel.done():
            task_to_cancel.cancel()
            try:
                await task_to_cancel
            except asyncio.CancelledError:
                pass
            if emit_cancelled and cancelled_id is not None:
                await safe_send({"type": "cancelled", "request_id": cancelled_id})

    async def stream_clauses_audio(
        *,
        req_id: str,
        clauses: list[str],
        provider_name: str,
        voice: str,
        speed: float,
        start: float,
    ) -> tuple[float | None, bytes, int | None]:
        """Stream synthesized audio chunks for pre-chunked clauses; return (ttfa, pcm, sr)."""
        ttfa_ms: float | None = None
        collected_pcm = bytearray()
        sample_rate_seen: int | None = None
        announced_streaming = False

        if not clauses:
            return None, b"", None

        tts_stream = tts_provider.stream_pcm(
            _iter_list(clauses),
            voice=voice,
            speed=speed,
        )
        try:
            async for chunk in tts_stream:
                if not announced_streaming:
                    announced_streaming = True
                    await safe_send(
                        {
                            "type": "audio_status",
                            "request_id": req_id,
                            "provider": provider_name,
                            "status": "streaming",
                            "message": f"Streaming audio via {provider_name}",
                        }
                    )
                if ttfa_ms is None:
                    ttfa_ms = round((time.perf_counter() - start) * 1000.0, 3)
                sample_rate_seen = chunk.sample_rate
                collected_pcm.extend(chunk.pcm_s16le)
                await safe_send(
                    {
                        "type": "audio_chunk",
                        "request_id": req_id,
                        "clause_index": chunk.clause_index,
                        "chunk_index": chunk.chunk_index,
                        "sample_rate": chunk.sample_rate,
                        "encoding": "pcm_s16le",
                        "data_b64": base64.b64encode(chunk.pcm_s16le).decode("ascii"),
                    }
                )
        except TTSUnavailableError as exc:
            await safe_send(
                {
                    "type": "audio_status",
                    "request_id": req_id,
                    "provider": provider_name,
                    "status": "unavailable",
                    "message": str(exc),
                }
            )
        finally:
            aclose = getattr(tts_stream, "aclose", None)
            if callable(aclose):
                with contextlib.suppress(Exception):
                    await aclose()

        return ttfa_ms, bytes(collected_pcm), sample_rate_seen

    async def emit_local_fallback(
        *,
        payload: ExplainContextPayload,
        provider_name: str,
        voice: str,
        speed: float,
        start: float,
    ) -> None:
        req_id = payload.request_id
        clean_text = sanitize_for_speech(build_context_aware_fallback(payload))
        await safe_send(
            {
                "type": "explain_start",
                "request_id": req_id,
                "source": "local_context_fallback",
                "target_id": payload.target.id,
                "target_label": payload.target.label,
            }
        )
        await safe_send(
            {
                "type": "text_delta",
                "request_id": req_id,
                "delta": clean_text,
            }
        )
        chunker = ClauseChunker()
        clauses = chunker.push(clean_text) + chunker.flush()
        for idx, clause in enumerate(clauses):
            await safe_send(
                {
                    "type": "clause_ready",
                    "request_id": req_id,
                    "clause_index": idx,
                    "text": clause,
                }
            )

        ttfa_ms: float | None = None
        if not payload.audio_enabled:
            await safe_send(
                {
                    "type": "audio_status",
                    "request_id": req_id,
                    "provider": provider_name,
                    "status": "muted",
                    "message": "Voice muted",
                }
            )
        else:
            ttfa_ms, _, _ = await stream_clauses_audio(
                req_id=req_id,
                clauses=clauses,
                provider_name=provider_name,
                voice=voice,
                speed=speed,
                start=start,
            )

        latency_ms = round((time.perf_counter() - start) * 1000.0, 3)
        await safe_send(
            {
                "type": "done",
                "request_id": req_id,
                "source": "local_context_fallback",
                "full_text": clean_text,
                "latency_ms": latency_ms,
                "ttfa_ms": ttfa_ms,
            }
        )

    async def run_speak_task(req_id: str, raw_text: str) -> None:
        nonlocal active_task, active_request_id
        start = time.perf_counter()
        provider_name, voice, speed = _resolve_tts_config(tts_provider, settings_store)

        try:
            clean_text = sanitize_for_speech(raw_text)
            chunker = ClauseChunker()
            clauses = chunker.push(clean_text) + chunker.flush()
            ttfa_ms, _, _ = await stream_clauses_audio(
                req_id=req_id,
                clauses=clauses,
                provider_name=provider_name,
                voice=voice,
                speed=speed,
                start=start,
            )
            latency_ms = round((time.perf_counter() - start) * 1000.0, 3)
            await safe_send(
                {
                    "type": "done",
                    "request_id": req_id,
                    "source": "tts_only",
                    "full_text": clean_text,
                    "latency_ms": latency_ms,
                    "ttfa_ms": ttfa_ms,
                }
            )
        except asyncio.CancelledError:
            raise
        except WebSocketDisconnect:
            return
        except Exception as exc:  # noqa: BLE001
            await safe_send(
                {
                    "type": "error",
                    "request_id": req_id,
                    "code": "llm_error",
                    "message": f"Speech playback error: {exc}",
                }
            )
        finally:
            if active_request_id == req_id:
                active_task = None
                active_request_id = None

    async def run_explain_task(payload: ExplainContextPayload) -> None:
        nonlocal active_task, active_request_id
        req_id = payload.request_id
        start = time.perf_counter()
        provider_name, voice, speed = _resolve_tts_config(tts_provider, settings_store)

        try:
            if should_use_tier1_cache(payload):
                entry = concept_cache.get(payload.target.id)
                raw_text = (
                    entry.text
                    if entry is not None
                    else build_context_aware_fallback(payload)
                )
                clean_text = sanitize_for_speech(raw_text)
                await safe_send(
                    {
                        "type": "explain_start",
                        "request_id": req_id,
                        "source": "tier1_cache",
                        "target_id": payload.target.id,
                        "target_label": payload.target.label,
                    }
                )
                await safe_send(
                    {
                        "type": "text_delta",
                        "request_id": req_id,
                        "delta": clean_text,
                    }
                )
                chunker = ClauseChunker()
                clauses = chunker.push(clean_text) + chunker.flush()
                for idx, clause in enumerate(clauses):
                    await safe_send(
                        {
                            "type": "clause_ready",
                            "request_id": req_id,
                            "clause_index": idx,
                            "text": clause,
                        }
                    )

                ttfa_ms: float | None = None
                if not payload.audio_enabled:
                    await safe_send(
                        {
                            "type": "audio_status",
                            "request_id": req_id,
                            "provider": provider_name,
                            "status": "muted",
                            "message": "Voice muted",
                        }
                    )
                else:
                    cached_audio = concept_cache.get_audio(
                        payload.target.id,
                        provider_name,
                        voice,
                        speed,
                    )
                    if cached_audio is not None and cached_audio.audio_pcm:
                        await safe_send(
                            {
                                "type": "audio_status",
                                "request_id": req_id,
                                "provider": provider_name,
                                "status": "cached",
                                "message": "Serving cached Tier-1 concept audio",
                            }
                        )
                        for idx, pcm_slice in enumerate(
                            slice_pcm16_bytes(
                                cached_audio.audio_pcm,
                                cached_audio.sample_rate,
                                max_seconds=0.5,
                            )
                        ):
                            if ttfa_ms is None:
                                ttfa_ms = round((time.perf_counter() - start) * 1000.0, 3)
                            await safe_send(
                                {
                                    "type": "audio_chunk",
                                    "request_id": req_id,
                                    "clause_index": 0,
                                    "chunk_index": idx,
                                    "sample_rate": cached_audio.sample_rate,
                                    "encoding": "pcm_s16le",
                                    "data_b64": base64.b64encode(pcm_slice).decode("ascii"),
                                }
                            )
                    elif clauses:
                        ttfa_ms, collected_pcm, sample_rate_seen = await stream_clauses_audio(
                            req_id=req_id,
                            clauses=clauses,
                            provider_name=provider_name,
                            voice=voice,
                            speed=speed,
                            start=start,
                        )
                        if collected_pcm and sample_rate_seen is not None:
                            concept_cache.put_audio(
                                payload.target.id,
                                provider_name,
                                voice,
                                speed,
                                sample_rate_seen,
                                collected_pcm,
                            )

                latency_ms = round((time.perf_counter() - start) * 1000.0, 3)
                await safe_send(
                    {
                        "type": "done",
                        "request_id": req_id,
                        "source": "tier1_cache",
                        "full_text": clean_text,
                        "latency_ms": latency_ms,
                        "ttfa_ms": ttfa_ms,
                    }
                )
                return

            # Live LLM streaming path (concurrent producer-consumer with TTS when audio_enabled)
            system_prompt, user_prompt = build_explain_prompts(payload)
            raw_parts: list[str] = []
            ttfa_holder: dict[str, float | None] = {"ttfa_ms": None}
            clause_queue: asyncio.Queue[str | None] = asyncio.Queue()

            async def producer() -> None:
                stream = llm_client.stream_explanation(system_prompt, user_prompt)
                chunker = ClauseChunker()
                clause_index = 0
                started = False
                try:
                    async for delta in stream:
                        if not started:
                            started = True
                            await safe_send(
                                {
                                    "type": "explain_start",
                                    "request_id": req_id,
                                    "source": "llm_stream",
                                    "target_id": payload.target.id,
                                    "target_label": payload.target.label,
                                }
                            )
                            if not payload.audio_enabled:
                                await safe_send(
                                    {
                                        "type": "audio_status",
                                        "request_id": req_id,
                                        "provider": provider_name,
                                        "status": "muted",
                                        "message": "Voice muted",
                                    }
                                )
                        raw_parts.append(delta)
                        await safe_send(
                            {
                                "type": "text_delta",
                                "request_id": req_id,
                                "delta": delta,
                            }
                        )
                        for clause in chunker.push(delta):
                            await safe_send(
                                {
                                    "type": "clause_ready",
                                    "request_id": req_id,
                                    "clause_index": clause_index,
                                    "text": clause,
                                }
                            )
                            if payload.audio_enabled:
                                await clause_queue.put(clause)
                            clause_index += 1

                    if not started:
                        await safe_send(
                            {
                                "type": "explain_start",
                                "request_id": req_id,
                                "source": "llm_stream",
                                "target_id": payload.target.id,
                                "target_label": payload.target.label,
                            }
                        )

                    for clause in chunker.flush():
                        await safe_send(
                            {
                                "type": "clause_ready",
                                "request_id": req_id,
                                "clause_index": clause_index,
                                "text": clause,
                            }
                        )
                        if payload.audio_enabled:
                            await clause_queue.put(clause)
                        clause_index += 1
                finally:
                    aclose = getattr(stream, "aclose", None)
                    if callable(aclose):
                        with contextlib.suppress(Exception):
                            await aclose()
                    if payload.audio_enabled:
                        await clause_queue.put(None)

            async def consumer() -> None:
                if not payload.audio_enabled:
                    return

                first_clause = await clause_queue.get()
                if first_clause is None:
                    return

                async def queue_clauses() -> AsyncIterator[str]:
                    yield first_clause
                    while True:
                        nxt = await clause_queue.get()
                        if nxt is None:
                            break
                        yield nxt

                announced_streaming = False
                tts_stream = tts_provider.stream_pcm(
                    queue_clauses(),
                    voice=voice,
                    speed=speed,
                )
                try:
                    async for chunk in tts_stream:
                        if not announced_streaming:
                            announced_streaming = True
                            await safe_send(
                                {
                                    "type": "audio_status",
                                    "request_id": req_id,
                                    "provider": provider_name,
                                    "status": "streaming",
                                    "message": f"Streaming audio via {provider_name}",
                                }
                            )
                        if ttfa_holder["ttfa_ms"] is None:
                            ttfa_holder["ttfa_ms"] = round(
                                (time.perf_counter() - start) * 1000.0, 3
                            )
                        await safe_send(
                            {
                                "type": "audio_chunk",
                                "request_id": req_id,
                                "clause_index": chunk.clause_index,
                                "chunk_index": chunk.chunk_index,
                                "sample_rate": chunk.sample_rate,
                                "encoding": "pcm_s16le",
                                "data_b64": base64.b64encode(chunk.pcm_s16le).decode("ascii"),
                            }
                        )
                except TTSUnavailableError as exc:
                    await safe_send(
                        {
                            "type": "audio_status",
                            "request_id": req_id,
                            "provider": provider_name,
                            "status": "unavailable",
                            "message": str(exc),
                        }
                    )
                    while True:
                        drained = await clause_queue.get()
                        if drained is None:
                            break
                finally:
                    aclose = getattr(tts_stream, "aclose", None)
                    if callable(aclose):
                        with contextlib.suppress(Exception):
                            await aclose()

            producer_task = asyncio.create_task(producer())
            consumer_task = asyncio.create_task(consumer())
            try:
                await producer_task
                await consumer_task
            except BaseException:
                for task in (producer_task, consumer_task):
                    if not task.done():
                        task.cancel()
                await asyncio.gather(producer_task, consumer_task, return_exceptions=True)
                raise

            full_text = sanitize_for_speech("".join(raw_parts))
            latency_ms = round((time.perf_counter() - start) * 1000.0, 3)
            await safe_send(
                {
                    "type": "done",
                    "request_id": req_id,
                    "source": "llm_stream",
                    "full_text": full_text,
                    "latency_ms": latency_ms,
                    "ttfa_ms": ttfa_holder["ttfa_ms"],
                }
            )

        except asyncio.CancelledError:
            raise
        except WebSocketDisconnect:
            return
        except LLMNotConfiguredError:
            await emit_local_fallback(
                payload=payload,
                provider_name=provider_name,
                voice=voice,
                speed=speed,
                start=start,
            )
        except LLMStreamError as exc:
            await safe_send(
                {
                    "type": "error",
                    "request_id": req_id,
                    "code": "llm_error",
                    "message": str(exc),
                }
            )
        except Exception as exc:  # noqa: BLE001
            await safe_send(
                {
                    "type": "error",
                    "request_id": req_id,
                    "code": "llm_error",
                    "message": f"Unexpected explanation error: {exc}",
                }
            )
        finally:
            if active_request_id == req_id:
                active_task = None
                active_request_id = None

    try:
        while True:
            raw_message = await websocket.receive_text()
            try:
                frame = json.loads(raw_message)
            except json.JSONDecodeError:
                await safe_send(
                    {
                        "type": "error",
                        "request_id": "",
                        "code": "invalid_payload",
                        "message": "WebSocket frame must be valid JSON.",
                    }
                )
                continue

            if not isinstance(frame, dict):
                await safe_send(
                    {
                        "type": "error",
                        "request_id": "",
                        "code": "invalid_payload",
                        "message": "WebSocket frame must be a JSON object.",
                    }
                )
                continue

            msg_type = frame.get("type")
            if msg_type == "cancel":
                req_id = frame.get("request_id")
                target_id = req_id if isinstance(req_id, str) and req_id else None
                await cancel_active(emit_cancelled=True, target_request_id=target_id)
                continue

            if msg_type == "speak_text":
                req_id = frame.get("request_id")
                text = frame.get("text")
                if not isinstance(req_id, str) or not req_id.strip():
                    await safe_send(
                        {
                            "type": "error",
                            "request_id": "",
                            "code": "invalid_payload",
                            "message": "speak_text requires a non-empty request_id.",
                        }
                    )
                    continue
                if not isinstance(text, str) or not text.strip():
                    await safe_send(
                        {
                            "type": "error",
                            "request_id": req_id,
                            "code": "invalid_payload",
                            "message": "speak_text requires non-empty text.",
                        }
                    )
                    continue
                if len(text) > MAX_SPEAK_TEXT_CHARS:
                    await safe_send(
                        {
                            "type": "error",
                            "request_id": req_id,
                            "code": "invalid_payload",
                            "message": f"speak_text exceeds {MAX_SPEAK_TEXT_CHARS} characters.",
                        }
                    )
                    continue

                await cancel_active(emit_cancelled=True)
                active_request_id = req_id.strip()
                active_task = asyncio.create_task(run_speak_task(active_request_id, text))
                continue

            if msg_type == "explain_request":
                raw_payload = frame.get("payload")
                fallback_req_id = ""
                if isinstance(raw_payload, dict) and isinstance(
                    raw_payload.get("request_id"), str
                ):
                    fallback_req_id = raw_payload["request_id"]
                try:
                    payload = ExplainContextPayload.model_validate(raw_payload)
                except ValidationError as exc:
                    await safe_send(
                        {
                            "type": "error",
                            "request_id": fallback_req_id,
                            "code": "invalid_payload",
                            "message": f"Invalid ExplainContextPayload: {exc.errors()[0]['msg']}",
                        }
                    )
                    continue

                await cancel_active(emit_cancelled=True)
                active_request_id = payload.request_id
                active_task = asyncio.create_task(run_explain_task(payload))
                continue

            await safe_send(
                {
                    "type": "error",
                    "request_id": "",
                    "code": "invalid_payload",
                    "message": f"Unsupported WebSocket message type: {msg_type!r}",
                }
            )
    except WebSocketDisconnect:
        disconnected = True
    finally:
        disconnected = True
        await cancel_active(emit_cancelled=False)
