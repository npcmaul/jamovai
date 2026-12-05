"""Unit tests for speech sanitization and incremental ClauseChunker."""

from __future__ import annotations

from app.explain.text_pipeline import ClauseChunker, sanitize_for_speech


def test_sanitize_for_speech_strips_markdown_and_verbalizes_math() -> None:
    raw = (
        "### Result\n"
        "- **Student's t** shows `p < .001` while `p = 0.029` vs threshold α = 0.05.\n"
        "Also check [Welch's test](https://example.test) when p ≥ 0.05 or p ≤ 0.01, "
        "and compare χ² or ± values (p < 0.05)."
    )
    cleaned = sanitize_for_speech(raw)

    assert "**" not in cleaned
    assert "`" not in cleaned
    assert "#" not in cleaned
    assert "https://example.test" not in cleaned
    assert "Welch's test" in cleaned
    assert "p less than 0.001" in cleaned
    assert "p equals 0.029" in cleaned
    assert "alpha" in cleaned
    assert "p greater than or equal to 0.05" in cleaned
    assert "p less than or equal to 0.01" in cleaned
    assert "chi squared" in cleaned
    assert "plus or minus" in cleaned
    assert "p less than 0.05" in cleaned


def test_clause_chunker_preserves_decimals_and_abbreviations() -> None:
    chunker = ClauseChunker(max_clause_chars=120)
    deltas = [
        "Student's t gives p = 0.029 with df = 33.83, e.g. below p < .001? ",
        "No, watch Levene's test at p = 0.008. ",
        "Read Welch's row instead!",
    ]

    clauses: list[str] = []
    for delta in deltas:
        clauses.extend(chunker.push(delta))
    clauses.extend(chunker.flush())

    assert len(clauses) == 3
    assert "0.029" in clauses[0]
    assert "33.83" in clauses[0]
    assert "0.001" in clauses[0]
    assert "e.g." in clauses[0]
    assert "0.008" in clauses[1]
    assert "Welch's row instead!" in clauses[2]


def test_clause_chunker_splits_long_sentence_on_clause_boundary() -> None:
    chunker = ClauseChunker(max_clause_chars=120)
    long_sentence = (
        "Although Student's t shows a statistically significant gap between Spaced and Crammed "
        "scores, Levene's test reveals substantially unequal group variances; therefore you "
        "should interpret Welch's adjusted degrees of freedom instead."
    )

    emitted = chunker.push(long_sentence)
    remaining = chunker.flush()
    all_clauses = emitted + remaining

    assert len(emitted) >= 1
    assert len(all_clauses) >= 2
    assert all_clauses[0].endswith(",") or all_clauses[0].endswith(";")
    assert "Welch's adjusted degrees of freedom instead." in all_clauses[-1]
