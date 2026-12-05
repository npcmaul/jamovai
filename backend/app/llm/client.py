"""Async OpenAI-compatible SSE streaming LLM client."""

from __future__ import annotations

import json
import re
from collections.abc import AsyncIterator
from typing import Protocol
from urllib.parse import urlparse

import httpx

from app.config import SettingsStore

LOCAL_HOSTNAMES = frozenset({"localhost", "127.0.0.1", "::1"})

_THINK_OPEN = "<think>"
_THINK_CLOSE = "</think>"
_RE_STRAY_THINK_TAG = re.compile(r"</?think>", re.IGNORECASE)


def normalize_chat_completions_url(base_url: str) -> str:
    """Normalize an OpenAI-compatible base URL into a /chat/completions endpoint."""
    cleaned = base_url.strip().rstrip("/")
    if not cleaned:
        return ""
    lowered = cleaned.lower()
    if lowered.endswith("/chat/completions"):
        return cleaned
    if lowered.endswith("/models"):
        cleaned = cleaned[: -len("/models")].rstrip("/")
    return f"{cleaned}/chat/completions"


def _trailing_tag_prefix_len(text: str, candidates: tuple[str, ...]) -> int:
    """Return length of the longest trailing suffix of text that prefixes any candidate tag."""
    low = text.lower()
    max_len = 0
    for tag in candidates:
        limit = min(len(low), len(tag) - 1)
        for length in range(1, limit + 1):
            if low.endswith(tag[:length]) and length > max_len:
                max_len = length
    return max_len


class ThinkTagStreamFilter:
    """Incremental filter that strips <think>...</think> spans across split SSE chunks."""

    def __init__(self) -> None:
        self._buf = ""
        self._in_think = False
        self._emitted_any = False

    def push(self, chunk: str) -> str:
        if not chunk:
            return ""
        self._buf += chunk
        out_parts: list[str] = []

        while self._buf:
            low = self._buf.lower()
            if self._in_think:
                close_idx = low.find(_THINK_CLOSE)
                if close_idx != -1:
                    self._buf = self._buf[close_idx + len(_THINK_CLOSE) :]
                    if not self._emitted_any:
                        self._buf = self._buf.lstrip()
                    self._in_think = False
                    continue
                keep = _trailing_tag_prefix_len(self._buf, (_THINK_CLOSE,))
                self._buf = self._buf[-keep:] if keep > 0 else ""
                break

            open_idx = low.find(_THINK_OPEN)
            close_idx = low.find(_THINK_CLOSE)

            if open_idx != -1 and (close_idx == -1 or open_idx < close_idx):
                if open_idx > 0:
                    out_parts.append(self._buf[:open_idx])
                    self._emitted_any = True
                self._buf = self._buf[open_idx + len(_THINK_OPEN) :]
                self._in_think = True
                continue

            if close_idx != -1:
                if close_idx > 0:
                    out_parts.append(self._buf[:close_idx])
                    self._emitted_any = True
                self._buf = self._buf[close_idx + len(_THINK_CLOSE) :]
                if not self._emitted_any:
                    self._buf = self._buf.lstrip()
                continue

            hold = _trailing_tag_prefix_len(self._buf, (_THINK_OPEN, _THINK_CLOSE))
            if hold > 0:
                emit = self._buf[:-hold]
                self._buf = self._buf[-hold:]
            else:
                emit = self._buf
                self._buf = ""

            if emit:
                out_parts.append(emit)
                self._emitted_any = True
            break

        return "".join(out_parts)

    def flush(self) -> str:
        if self._in_think:
            self._buf = ""
            self._in_think = False
            return ""
        remaining = _RE_STRAY_THINK_TAG.sub("", self._buf)
        self._buf = ""
        if not self._emitted_any:
            remaining = remaining.lstrip()
        if remaining:
            self._emitted_any = True
        return remaining


class LLMNotConfiguredError(RuntimeError):
    """Raised when a remote LLM endpoint is requested without a saved BYOK API key."""


class LLMStreamError(RuntimeError):
    """Raised when the upstream LLM streaming endpoint returns an error or invalid stream."""


class LLMClient(Protocol):
    """Narrow async protocol isolating LLM providers."""

    def stream_explanation(
        self,
        system_prompt: str,
        user_prompt: str,
    ) -> AsyncIterator[str]: ...


class OpenAICompatibleLLMClient:
    """Streams chat completions via SSE from any OpenAI-compatible endpoint."""

    def __init__(
        self,
        settings_store: SettingsStore,
        *,
        transport: httpx.AsyncBaseTransport | None = None,
    ) -> None:
        self._settings_store = settings_store
        self._transport = transport

    async def stream_explanation(
        self,
        system_prompt: str,
        user_prompt: str,
    ) -> AsyncIterator[str]:
        stored_all = self._settings_store.load_raw()
        if stored_all.local_llm.enabled:
            base_url = stored_all.local_llm.base_url.strip()
            model = stored_all.local_llm.model.strip() or "local-model-placeholder"
            api_key = stored_all.local_llm.api_key.strip()
        else:
            base_url = stored_all.llm.base_url.strip()
            model = stored_all.llm.model.strip() or "gpt-4o-mini"
            api_key = stored_all.llm.api_key.strip()

        if not base_url:
            raise LLMNotConfiguredError(
                "Configure JAMOVAI_LOCAL_LLM_BASE_URL or JAMOVAI_LLM_BASE_URL in .env "
                "(or in Developer Settings)."
            )

        hostname = (urlparse(base_url).hostname or "").lower()
        if not api_key and hostname not in LOCAL_HOSTNAMES:
            raise LLMNotConfiguredError(
                "Configure a BYOK API key in .env / Developer Settings "
                "(or enable JAMOVAI_LOCAL_LLM_ENABLED=true for a local endpoint)."
            )

        endpoint = normalize_chat_completions_url(base_url)
        headers = {"Content-Type": "application/json"}
        if api_key:
            headers["Authorization"] = f"Bearer {api_key}"

        request_body = {
            "model": model,
            "stream": True,
            "temperature": 0.2,
            "max_tokens": 320,
            "messages": [
                {"role": "system", "content": system_prompt},
                {"role": "user", "content": user_prompt},
            ],
        }

        timeout = httpx.Timeout(connect=10.0, read=45.0, write=10.0, pool=10.0)
        think_filter = ThinkTagStreamFilter()
        try:
            async with httpx.AsyncClient(timeout=timeout, transport=self._transport) as client:
                async with client.stream(
                    "POST",
                    endpoint,
                    headers=headers,
                    json=request_body,
                ) as response:
                    if response.status_code >= 400:
                        raw_err = (await response.aread()).decode("utf-8", errors="replace")[:240]
                        raise LLMStreamError(
                            f"Upstream LLM returned HTTP {response.status_code}: {raw_err}"
                        )

                    async for raw_line in response.aiter_lines():
                        line = raw_line.strip()
                        if not line or line.startswith(":"):
                            continue
                        if not line.startswith("data:"):
                            continue
                        data_str = line[5:].strip()
                        if data_str == "[DONE]":
                            break
                        try:
                            event = json.loads(data_str)
                        except json.JSONDecodeError:
                            continue

                        choices = event.get("choices")
                        if not isinstance(choices, list) or not choices:
                            continue
                        delta = choices[0].get("delta")
                        if not isinstance(delta, dict):
                            continue
                        content = delta.get("content")
                        if isinstance(content, str) and content:
                            visible = think_filter.push(content)
                            if visible:
                                yield visible

                    tail = think_filter.flush()
                    if tail:
                        yield tail
        except (LLMNotConfiguredError, LLMStreamError):
            raise
        except httpx.HTTPError as exc:
            raise LLMStreamError(f"Failed to connect to LLM endpoint: {exc}") from exc
