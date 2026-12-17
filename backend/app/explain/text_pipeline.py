"""Markdown/math speech sanitizer and low-latency clause/sentence chunker."""

from __future__ import annotations

import re

_ABBREVIATIONS = frozenset({"e.g.", "i.e.", "vs.", "etc.", "dr.", "mr.", "mrs.", "ms.", "al."})

_RE_THINK_BLOCK = re.compile(r"<think>.*?</think>", re.IGNORECASE | re.DOTALL)
_RE_THINK_TAG = re.compile(r"</?think>", re.IGNORECASE)
_RE_MD_LINK = re.compile(r"\[([^\]]+)\]\([^)]+\)")
_RE_HEADING = re.compile(r"(?m)^\s{0,3}#{1,6}\s+")
_RE_BULLET = re.compile(r"(?m)^\s*(?:[-*•]|\d+\.)\s+")
_RE_INLINE_CODE = re.compile(r"`([^`]*)`")
_RE_BOLD_ITALIC = re.compile(r"(\*\*|__|\*)")

_RE_P_GTE = re.compile(r"\bp\s*(?:>=|≥)\s*\.?([0-9]+(?:\.[0-9]+)?)", re.IGNORECASE)
_RE_P_LTE = re.compile(r"\bp\s*(?:<=|≤)\s*\.?([0-9]+(?:\.[0-9]+)?)", re.IGNORECASE)
_RE_P_LT_DOT = re.compile(r"\bp\s*<\s*\.([0-9]+)", re.IGNORECASE)
_RE_P_LT = re.compile(r"\bp\s*<\s*([0-9]+(?:\.[0-9]+)?)", re.IGNORECASE)
_RE_P_GT_DOT = re.compile(r"\bp\s*>\s*\.([0-9]+)", re.IGNORECASE)
_RE_P_GT = re.compile(r"\bp\s*>\s*([0-9]+(?:\.[0-9]+)?)", re.IGNORECASE)
_RE_P_EQ_DOT = re.compile(r"\bp\s*=\s*\.([0-9]+)", re.IGNORECASE)
_RE_P_EQ = re.compile(r"\bp\s*=\s*([0-9]+(?:\.[0-9]+)?)", re.IGNORECASE)

_RE_P_GTE_BARE = re.compile(r"\bp\s*(?:>=|≥)\b", re.IGNORECASE)
_RE_P_LTE_BARE = re.compile(r"\bp\s*(?:<=|≤)\b", re.IGNORECASE)
_RE_P_EQ_BARE = re.compile(r"\bp\s*=", re.IGNORECASE)

_RE_CHI_SQ = re.compile(r"(?:χ²|χ\^2|chi\^2)", re.IGNORECASE)
_RE_WHITESPACE = re.compile(r"\s+")


_SPEECH_TERMS: dict[str, dict[str, str]] = {
    "en": {
        "gte": "greater than or equal to",
        "lte": "less than or equal to",
        "lt": "less than",
        "gt": "greater than",
        "eq": "equals",
        "chi_sq": "chi squared",
        "neq": " not equal to ",
        "pm": " plus or minus ",
        "minus": " minus ",
    },
    "id": {
        "gte": "lebih besar atau sama dengan",
        "lte": "lebih kecil atau sama dengan",
        "lt": "kurang dari",
        "gt": "lebih dari",
        "eq": "sama dengan",
        "chi_sq": "chi kuadrat",
        "neq": " tidak sama dengan ",
        "pm": " kurang lebih ",
        "minus": " minus ",
    },
}


def _normalize_leading_dot(match: re.Match[str], operator_phrase: str) -> str:
    raw_num = match.group(0)
    digits = match.group(1)
    # Detect whether the original had a leading dot like ".001" vs "0.001"
    after_op = raw_num.split("=")[-1].split("<")[-1].split(">")[-1].split("≥")[-1].split("≤")[-1]
    if after_op.strip().startswith("."):
        return f"p {operator_phrase} 0.{digits}"
    return f"p {operator_phrase} {digits}"


def sanitize_for_speech(text: str, language: str = "en") -> str:
    """Strip Markdown syntax and normalize statistical math notation for spoken TTS."""
    if not text:
        return ""

    terms = _SPEECH_TERMS["id" if language == "id" else "en"]
    out = text
    out = _RE_THINK_BLOCK.sub("", out)
    out = _RE_THINK_TAG.sub("", out)
    out = _RE_MD_LINK.sub(r"\1", out)
    out = _RE_HEADING.sub("", out)
    out = _RE_BULLET.sub("", out)
    out = _RE_INLINE_CODE.sub(r"\1", out)
    out = _RE_BOLD_ITALIC.sub("", out)
    out = out.replace("`", "")

    # Statistical p-value expressions
    out = _RE_P_GTE.sub(lambda m: _normalize_leading_dot(m, terms["gte"]), out)
    out = _RE_P_LTE.sub(lambda m: _normalize_leading_dot(m, terms["lte"]), out)
    out = _RE_P_LT_DOT.sub(rf"p {terms['lt']} 0.\1", out)
    out = _RE_P_LT.sub(rf"p {terms['lt']} \1", out)
    out = _RE_P_GT_DOT.sub(rf"p {terms['gt']} 0.\1", out)
    out = _RE_P_GT.sub(rf"p {terms['gt']} \1", out)
    out = _RE_P_EQ_DOT.sub(rf"p {terms['eq']} 0.\1", out)
    out = _RE_P_EQ.sub(rf"p {terms['eq']} \1", out)

    out = _RE_P_GTE_BARE.sub(f"p {terms['gte']}", out)
    out = _RE_P_LTE_BARE.sub(f"p {terms['lte']}", out)
    out = _RE_P_EQ_BARE.sub(f"p {terms['eq']}", out)

    # Greek & mathematical symbols
    out = _RE_CHI_SQ.sub(terms["chi_sq"], out)
    replacements = (
        ("α", "alpha"),
        ("β", "beta"),
        ("μ", "mu"),
        ("σ", "sigma"),
        ("≥", f" {terms['gte']} "),
        ("≤", f" {terms['lte']} "),
        (">=", f" {terms['gte']} "),
        ("<=", f" {terms['lte']} "),
        ("≠", terms["neq"]),
        ("±", terms["pm"]),
        ("−", terms["minus"]),
    )
    for symbol, spoken in replacements:
        out = out.replace(symbol, spoken)

    return _RE_WHITESPACE.sub(" ", out).strip()


def _is_abbreviation_at(buffer: str, dot_index: int) -> bool:
    """Return True if the period at dot_index closes a known abbreviation like e.g. or vs."""
    start = dot_index
    while start > 0 and not buffer[start - 1].isspace():
        start -= 1
    token = buffer[start : dot_index + 1].strip("\"'([{").lower()
    return token in _ABBREVIATIONS


def _find_sentence_end(buffer: str) -> int | None:
    """Find index immediately after a complete sentence terminator followed by whitespace."""
    n = len(buffer)
    for idx, ch in enumerate(buffer):
        if ch not in ".!?":
            continue
        # Require at least one following char so we never split before seeing if a digit follows
        if idx + 1 >= n:
            continue
        next_ch = buffer[idx + 1]
        if ch == ".":
            # Never split inside decimal numbers (0.029, .001, 33.83)
            if next_ch.isdigit():
                continue
            if _is_abbreviation_at(buffer, idx):
                continue
        # Consume optional closing quotes/brackets after terminator
        end = idx + 1
        while end < n and buffer[end] in "\"')]}":
            end += 1
        if end < n and buffer[end].isspace():
            return end
    return None


def _find_clause_boundary(buffer: str, max_clause_chars: int) -> int | None:
    """Find a natural clause boundary (, ; : —) followed by whitespace when buffer is long."""
    n = len(buffer)
    best_before_limit: int | None = None
    first_any: int | None = None

    for idx, ch in enumerate(buffer):
        if ch not in ",;:—":
            continue
        if idx + 1 >= n or not buffer[idx + 1].isspace():
            continue
        end = idx + 1
        if first_any is None:
            first_any = end
        if end <= max_clause_chars:
            best_before_limit = end

    return best_before_limit if best_before_limit is not None else first_any


class ClauseChunker:
    """Incremental sentence/clause chunker that sanitizes each emitted speech unit."""

    def __init__(self, max_clause_chars: int = 120, language: str = "en") -> None:
        self._max_clause_chars = max(40, max_clause_chars)
        self._language = language
        self._buffer = ""

    def push(self, delta: str) -> list[str]:
        if not delta:
            return []
        self._buffer += delta
        emitted: list[str] = []

        while True:
            split_at = _find_sentence_end(self._buffer)
            if split_at is None and len(self._buffer) > self._max_clause_chars:
                split_at = _find_clause_boundary(self._buffer, self._max_clause_chars)
            if split_at is None:
                break

            raw_chunk = self._buffer[:split_at]
            self._buffer = self._buffer[split_at:].lstrip()
            cleaned = sanitize_for_speech(raw_chunk, language=self._language)
            if cleaned:
                emitted.append(cleaned)

        return emitted

    def flush(self) -> list[str]:
        if not self._buffer.strip():
            self._buffer = ""
            return []
        cleaned = sanitize_for_speech(self._buffer, language=self._language)
        self._buffer = ""
        return [cleaned] if cleaned else []
