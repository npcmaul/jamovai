"""Click-to-Explain cache, text pipeline, diagnostic prompts, and WebSocket service."""

from app.explain.cache import StaticConceptCache, StaticConceptEntry, should_use_tier1_cache
from app.explain.fallback import build_context_aware_fallback
from app.explain.prompts import build_explain_prompts
from app.explain.service import handle_explain_websocket
from app.explain.text_pipeline import ClauseChunker, sanitize_for_speech

__all__ = [
    "ClauseChunker",
    "StaticConceptCache",
    "StaticConceptEntry",
    "build_context_aware_fallback",
    "build_explain_prompts",
    "handle_explain_websocket",
    "sanitize_for_speech",
    "should_use_tier1_cache",
]
