"""Explicit Local LLM integration placeholder for developer-owned local models.

Integration Guide (Ollama / llama.cpp / vLLM / Custom Python Local Model):
---------------------------------------------------------------------------
Option A — OpenAI-compatible local server (zero code changes needed):
    1. Copy `.env.example` to `.env` in the repository root.
    2. Set:
         JAMOVAI_LOCAL_LLM_ENABLED=true
         JAMOVAI_LOCAL_LLM_BASE_URL=http://127.0.0.1:11434/v1
         JAMOVAI_LOCAL_LLM_MODEL=qwen2.5:7b-instruct
    3. `OpenAICompatibleLLMClient` automatically routes streaming SSE requests to
       `JAMOVAI_LOCAL_LLM_BASE_URL/chat/completions` without requiring an API key on localhost.

Option B — Custom in-process Python local LLM (llama-cpp-python, mlx, transformers, etc.):
    1. Implement `LocalLLMClientPlaceholder.stream_explanation(self, system_prompt, user_prompt)`
       below so it yields short text chunks (`AsyncIterator[str]`) asynchronously.
    2. Inject `LocalLLMClientPlaceholder(LocalLLMConfig(...))` into `create_app(llm_client=...)`.
    3. Respect cooperative cancellation (`asyncio.CancelledError`) inside token generation loops
       and keep RAM below 1.0 GiB when sharing the host with Kokoro ONNX.
"""

from __future__ import annotations

from collections.abc import AsyncIterator
from dataclasses import dataclass

from app.llm.client import LLMNotConfiguredError


@dataclass(frozen=True, slots=True)
class LocalLLMConfig:
    """Configuration snapshot for a developer-provided local LLM backend."""

    enabled: bool = False
    base_url: str = "http://127.0.0.1:11434/v1"
    model: str = "local-model-placeholder"
    api_key: str = ""


class LocalLLMClientPlaceholder:
    """Placeholder adapter implementing the narrow `LLMClient` protocol.

    Replace the body of `stream_explanation` to wire a custom local Python inference runtime.
    Until replaced (or until an OpenAI-compatible local server is enabled in `.env`),
    it raises `LLMNotConfiguredError` so `/ws/explain` serves `local_context_fallback` cleanly.
    """

    def __init__(self, config: LocalLLMConfig | None = None) -> None:
        self.config = config if config is not None else LocalLLMConfig()

    async def stream_explanation(
        self,
        system_prompt: str,
        user_prompt: str,
    ) -> AsyncIterator[str]:
        _ = (system_prompt, user_prompt)
        raise LLMNotConfiguredError(
            "Local LLM placeholder is active. Enable JAMOVAI_LOCAL_LLM_ENABLED=true with a "
            "running local endpoint in .env, or implement LocalLLMClientPlaceholder."
        )
        yield  # pragma: no cover
