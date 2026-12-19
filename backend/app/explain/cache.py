"""SQLite Tier-1 static concept cache (audio-ready for Slice 1.3)."""

from __future__ import annotations

import contextlib
import os
import sqlite3
import threading
import time
from dataclasses import dataclass
from pathlib import Path

from app.config import get_cache_path
from app.schemas.explain import ExplainContextPayload, ExplainLanguage

SEED_STATIC_CONCEPTS: dict[str, str] = {
    "ttest.option.student_t": (
        "Student's independent t-test compares the means of two separate groups by pooling their "
        "spread into a single shared variance estimate. It works best when both groups have "
        "similar variability and roughly normal distributions."
    ),
    "ttest.option.welch_t": (
        "Welch's t-test compares two group means without assuming equal variances. It adjusts the "
        "degrees of freedom downward whenever one group spreads out much wider than the other, "
        "making it the safer default when Levene's test fails."
    ),
    "ttest.option.levene": (
        "Levene's test checks whether two groups have roughly equal variances around their means. "
        "A p-value below 0.05 signals unequal variances, which means you should interpret Welch's "
        "t-test instead of Student's t-test."
    ),
    "ttest.option.shapiro_wilk": (
        "The Shapiro-Wilk test checks whether the data or within-group residuals follow a normal "
        "bell-shaped distribution. A p-value below 0.05 suggests a departure from normality, so "
        "you may want to cross-check with a non-parametric test like Mann-Whitney U."
    ),
    "ttest.option.cohens_d": (
        "Cohen's d measures effect size by expressing the difference between two group means in "
        "units of their pooled standard deviation. Values around 0.2 are considered small, 0.5 "
        "medium, and 0.8 or larger are large practical differences."
    ),
    "ttest.option.mann_whitney": (
        "Mann-Whitney U is the non-parametric rank alternative to the two-sample t-test. It ranks "
        "both groups and is preferred when normality fails or outliers skew means."
    ),
    "ttest.results.student.t": (
        "Student's t-statistic is the ratio of the difference between group means to the pooled "
        "standard error of that difference. Larger absolute values mean the observed gap stands "
        "further above random sampling noise."
    ),
    "ttest.results.welch.t": (
        "Welch's t-statistic measures how many unpooled standard errors separate the two group "
        "means. Unlike Student's t, it estimates each group's variance separately so unequal "
        "spreads do not distort the test."
    ),
    "ttest.results.student.df": (
        "Student's degrees of freedom equal the total sample size minus two, reflecting the two "
        "group means estimated from the data. Higher degrees of freedom make the t distribution "
        "narrower and closer to a standard normal curve."
    ),
    "ttest.results.welch.df": (
        "Welch's degrees of freedom use the Welch-Satterthwaite approximation, which lowers the "
        "effective degrees of freedom when group variances or sample sizes differ. That penalty "
        "keeps the false positive rate accurate under unequal variances."
    ),
    "ttest.results.student.p": (
        "Student's p-value gives the probability of seeing a mean gap at least this large if both "
        "populations truly had the same mean and equal variance. Always check Levene's test first "
        "and prefer Welch's p-value whenever group variances differ."
    ),
    "ttest.results.welch.p": (
        "Welch's p-value is the probability of observing a difference at least this extreme under "
        "the null hypothesis of equal population means, without requiring equal group variances. "
        "A value below 0.05 provides evidence of a real difference between groups."
    ),
    "ttest.results.student.cohens_d": (
        "Cohen's d reports how large the gap between the two groups is in pooled standard "
        "deviation units. While a p-value tells you whether an effect is unlikely by chance, "
        "Cohen's d tells you whether the difference is practically meaningful."
    ),
    "ttest.results.welch.cohens_d": (
        "Cohen's d quantifies the standardized magnitude of the mean difference between the two "
        "groups. Reading it alongside Welch's p-value helps separate practical importance from "
        "statistical significance."
    ),
    "ttest.results.mann_whitney.u": (
        "Mann-Whitney U summarizes rank dominance between two groups as the smaller of U1 and "
        "U2; smaller values relative to half the pair count signal stronger separation."
    ),
    "ttest.results.mann_whitney.p": (
        "Mann-Whitney p-value gives the two-sided probability of a rank shift this extreme under "
        "identical distributions; values below 0.05 indicate a systematic group shift."
    ),
    "ttest.results.mann_whitney.hl_diff": (
        "Hodges-Lehmann shift estimates the median of all pairwise differences between group one "
        "and group two, staying robust against outliers and skewed data."
    ),
    "ttest.results.mann_whitney.ci": (
        "The Mann-Whitney 95% confidence interval gives the distribution-free range of plausible "
        "values for the Hodges-Lehmann median shift between the two groups."
    ),
    "ttest.results.mann_whitney.rank_biserial_r": (
        "Rank-Biserial r is the Mann-Whitney effect size (-1 to +1, signed group one minus two); "
        "values around 0.1 are small, 0.3 medium, and 0.5 or larger are large."
    ),
    "ttest.assumptions.levene.p": (
        "Levene's p-value tests the null hypothesis that both groups have equal population "
        "variances. When this p-value falls below 0.05, equal variance is violated and Welch's "
        "t-test should be used instead of Student's t-test."
    ),
    "ttest.assumptions.levene.badge": (
        "This homogeneity diagnostic summarizes Levene's test at the 0.05 threshold. When a "
        "variance violation badge appears, Student's pooled standard error can be misleading, so "
        "rely on Welch's row in the t-test table."
    ),
    "ttest.assumptions.shapiro.p": (
        "The Shapiro-Wilk p-value tests whether the within-group residuals or individual group "
        "scores depart significantly from a normal distribution. A p-value of 0.05 or higher "
        "indicates that normality is plausible for the t-test."
    ),
    "ttest.assumptions.shapiro.badge": (
        "Summarizes the Shapiro-Wilk normality check at 0.05. When normality is violated, check "
        "Mann-Whitney U to confirm your result without assuming bell-shaped data."
    ),
    "ttest.option.boxplot": (
        "Toggling the boxplot option draws a side-by-side distribution chart of each group's "
        "median, interquartile range, whiskers, and outliers. It helps you spot unequal group "
        "spreads visually before trusting Student's t-test."
    ),
    "ttest.plot.boxplot": (
        "A group boxplot displays each group's median line, interquartile range box, and Tukey "
        "whiskers side by side. Comparing box heights lets you visually spot unequal group "
        "spreads, skewness, and potential outliers at a glance."
    ),
    "ttest.plot.boxplot.median": (
        "The horizontal line inside the box marks the group median, where half the observations "
        "fall above and half fall below. Comparing the median line against the mean diamond helps "
        "reveal skewness or extreme scores pulling the average."
    ),
    "descriptives.option.mean": (
        "The mean adds up every valid score and divides by how many there are. It is the "
        "balance point of the data, but a few extreme scores can pull it away from the "
        "typical value."
    ),
    "descriptives.option.median": (
        "The median is the middle score once all scores are sorted, so half the observations "
        "sit below it and half above. It resists extreme scores, which makes it a good check "
        "against the mean."
    ),
    "descriptives.option.sd": (
        "The standard deviation measures the typical distance between a score and the mean. "
        "A larger value means scores are more spread out around the average."
    ),
    "descriptives.option.se": (
        "The standard error of the mean is the standard deviation divided by the square root "
        "of the sample size. It tells you how precisely the sample mean estimates the true "
        "mean."
    ),
    "descriptives.option.minimum": (
        "The minimum is the smallest valid score. Compare it with plausible limits to catch "
        "typing mistakes or sensor errors."
    ),
    "descriptives.option.maximum": (
        "The maximum is the largest valid score. Compare it with plausible limits to catch "
        "typing mistakes or sensor errors."
    ),
    "descriptives.option.quartiles": (
        "Quartiles split the sorted scores into four equal parts. The first quartile has a "
        "quarter of the scores below it and the third quartile has three quarters below it."
    ),
    "descriptives.option.iqr": (
        "The interquartile range is the third quartile minus the first quartile. It measures "
        "the spread of the middle half of the data and ignores extreme scores."
    ),
    "descriptives.option.shapiro_wilk": (
        "The Shapiro-Wilk test checks whether scores look like a normal bell-shaped "
        "distribution. A p-value below 0.05 suggests a departure from normality."
    ),
    "descriptives.option.boxplot": (
        "The boxplot draws each group's median, interquartile box, whiskers, and outliers "
        "side by side so you can compare spread and skew at a glance."
    ),
    "descriptives.control.variables": (
        "Variables lists the numeric columns you can summarize. Every selected column gets "
        "its own rows with sample size, missing count, and the chosen statistics."
    ),
    "descriptives.control.split_by": (
        "Split by repeats every statistic for each level of a grouping column, so you can "
        "compare groups side by side. Rows with a blank group value are left out."
    ),
    "descriptives.plot.boxplot": (
        "A boxplot displays each group's median line, interquartile range box, and Tukey "
        "whiskers side by side. Taller boxes mean more spread and dots flag unusual scores."
    ),
    "descriptives.plot.boxplot.median": (
        "The line inside the box marks the group median, where half the observations fall "
        "above and half below. Compare it with the mean marker to spot skew."
    ),
    "paired.option.wilcoxon": (
        "Wilcoxon signed-rank ranks non-zero paired differences by size and is preferred over "
        "Student's t when differences are skewed or non-normal."
    ),
    "paired.assumptions.shapiro.badge": (
        "Summarizes the Shapiro-Wilk difference check at 0.05; when normality fails, enable "
        "Wilcoxon rank for a shape-free comparison."
    ),
    "paired.results.wilcoxon.w": (
        "Wilcoxon W+ is the sum of absolute-difference ranks for positive paired shifts."
    ),
    "paired.results.wilcoxon.p": (
        "Wilcoxon p-value gives the two-sided probability of this signed rank sum under zero shift."
    ),
    "paired.results.wilcoxon.hl_diff": (
        "Hodges-Lehmann shift estimates the median of all Walsh pairwise difference averages."
    ),
    "paired.results.wilcoxon.ci": (
        "Wilcoxon 95% CI gives a distribution-free range for the Hodges-Lehmann shift (m >= 6)."
    ),
    "paired.results.wilcoxon.rank_biserial_r": (
        "Rank-Biserial r measures Wilcoxon effect size (-1 to +1): "
        "0.1 small, 0.3 medium, 0.5+ large."
    ),
    "one_sample.option.cohens_d": (
        "Cohen's d reports effect size for Student's t, while Rank-Biserial r reports effect "
        "size for Wilcoxon signed-rank (-1 to +1)."
    ),
    "one_sample.option.wilcoxon": (
        "Wilcoxon signed-rank ranks non-zero gaps from the test value by size and is preferred "
        "over Student's t when the values are skewed or non-normal."
    ),
    "one_sample.assumptions.shapiro.badge": (
        "Summarizes the Shapiro-Wilk check of the values at 0.05; when normality fails, enable "
        "Wilcoxon rank for a shape-free comparison."
    ),
    "one_sample.results.wilcoxon.w": (
        "Wilcoxon W+ is the sum of absolute-gap ranks for values above the test value."
    ),
    "one_sample.results.wilcoxon.p": (
        "Wilcoxon p-value gives the two-sided probability of this signed rank sum when the "
        "median equals the test value."
    ),
    "one_sample.results.wilcoxon.hl_diff": (
        "Hodges-Lehmann gap estimates the median of all Walsh pairwise averages of value minus "
        "test value; add the test value to read it on the variable scale."
    ),
    "one_sample.results.wilcoxon.ci": (
        "Wilcoxon 95% CI gives a distribution-free range for the Hodges-Lehmann gap (m >= 6)."
    ),
    "one_sample.results.wilcoxon.rank_biserial_r": (
        "Rank-Biserial r measures Wilcoxon effect size (-1 to +1): "
        "0.1 small, 0.3 medium, 0.5+ large."
    ),
    "anova.results.kruskal.h": "Tie-corrected rank statistic compared with chi-square on k - 1 df.",
    "anova.results.kruskal.df": "Kruskal-Wallis df equals the number of groups minus one.",
    "anova.results.kruskal.p": "Upper-tail chi-square probability for H.",
    "anova.results.kruskal.epsilon_sq": "Rank-based effect size: max(0, (H - k + 1) / (N - k)).",
    "anova.posthoc.dscf.p": "DSCF adjusted p-value accounts for pairwise rank checks.",
    "anova.assumptions.shapiro.badge": "Shapiro-Wilk warning; Kruskal-Wallis is rank-based.",
    "anova.option.kruskal": "Adds tie-corrected Kruskal-Wallis H with k - 1 degrees of freedom.",
    "anova.option.dscf": "Adds DSCF pairwise rank-sum tests with family-wise adjusted p-values.",
}


@dataclass(frozen=True, slots=True)
class StaticConceptEntry:
    concept_id: str
    text: str
    language: ExplainLanguage = "en"
    audio_pcm: bytes | None = None
    sample_rate: int | None = None
    updated_at: float = 0.0


@dataclass(frozen=True, slots=True)
class CachedAudioEntry:
    concept_id: str
    provider: str
    voice: str
    speed_key: str
    sample_rate: int
    audio_pcm: bytes
    updated_at: float
    language: ExplainLanguage = "en"


def _format_speed_key(speed: float) -> str:
    return f"{speed:.2f}"


def should_use_tier1_cache(payload: ExplainContextPayload) -> bool:
    """Decide whether a request should be served directly from the Tier-1 static cache."""
    if payload.comprehension_tier != "initial":
        return False
    if payload.refinement_direction != "none":
        return False
    if payload.revision_step > 0:
        return False
    if not payload.dataset_loaded:
        return False
    if payload.mode == "static_concept":
        return True
    if payload.analysis is None:
        return True
    if payload.target.kind == "option_control" and payload.results_summary is None:
        return True
    return False


_CONCEPTS_SCHEMA_SQL = """
    CREATE TABLE IF NOT EXISTS static_concepts (
        concept_id TEXT NOT NULL,
        language TEXT NOT NULL DEFAULT 'en',
        text TEXT NOT NULL,
        audio_pcm BLOB,
        sample_rate INTEGER,
        updated_at REAL NOT NULL,
        PRIMARY KEY (concept_id, language)
    )
"""

_AUDIO_SCHEMA_SQL = """
    CREATE TABLE IF NOT EXISTS static_concept_audio (
        concept_id TEXT NOT NULL,
        language TEXT NOT NULL DEFAULT 'en',
        provider TEXT NOT NULL,
        voice TEXT NOT NULL,
        speed_key TEXT NOT NULL,
        sample_rate INTEGER NOT NULL,
        audio_pcm BLOB NOT NULL,
        updated_at REAL NOT NULL,
        PRIMARY KEY (concept_id, language, provider, voice, speed_key)
    )
"""


def _ensure_language_partitioned_table(
    conn: sqlite3.Connection,
    table: str,
    create_sql: str,
    legacy_columns: str,
) -> None:
    cols = {str(row[1]) for row in conn.execute(f"PRAGMA table_info({table})").fetchall()}
    if not cols:
        conn.execute(create_sql)
        return
    if "language" in cols:
        return
    legacy = f"{table}_legacy"
    conn.execute(f"DROP TABLE IF EXISTS {legacy}")
    conn.execute(f"ALTER TABLE {table} RENAME TO {legacy}")
    conn.execute(create_sql)
    conn.execute(f"INSERT INTO {table} ({legacy_columns}) SELECT {legacy_columns} FROM {legacy}")
    conn.execute(f"DROP TABLE {legacy}")


class StaticConceptCache:
    """SQLite-backed Tier-1 static concept cache seeded with beginner spoken definitions."""

    def __init__(self, path: Path | None = None) -> None:
        self._explicit_path = path
        self._lock = threading.Lock()
        self._initialized_path: Path | None = None

    @property
    def path(self) -> Path:
        return self._explicit_path if self._explicit_path is not None else get_cache_path()

    def _connect(self, target: Path) -> sqlite3.Connection:
        parent = target.parent
        parent.mkdir(parents=True, exist_ok=True)
        os.chmod(parent, 0o700)
        return sqlite3.connect(str(target), check_same_thread=False)

    def _ensure_initialized(self) -> None:
        target = self.path
        if self._initialized_path == target and target.exists():
            return
        with self._lock:
            if self._initialized_path == target and target.exists():
                return
            now = time.time()
            with contextlib.closing(self._connect(target)) as conn, conn:
                _ensure_language_partitioned_table(
                    conn,
                    "static_concepts",
                    _CONCEPTS_SCHEMA_SQL,
                    "concept_id, text, audio_pcm, sample_rate, updated_at",
                )
                _ensure_language_partitioned_table(
                    conn,
                    "static_concept_audio",
                    _AUDIO_SCHEMA_SQL,
                    "concept_id, provider, voice, speed_key, sample_rate, audio_pcm, updated_at",
                )
                conn.executemany(
                    """
                    INSERT OR IGNORE INTO static_concepts
                        (concept_id, language, text, audio_pcm, sample_rate, updated_at)
                    VALUES (?, 'en', ?, NULL, NULL, ?)
                    """,
                    [(cid, text, now) for cid, text in SEED_STATIC_CONCEPTS.items()],
                )
                conn.commit()
            self._initialized_path = target

    def get(
        self,
        concept_id: str,
        *,
        language: ExplainLanguage = "en",
    ) -> StaticConceptEntry | None:
        self._ensure_initialized()
        with self._lock, contextlib.closing(self._connect(self.path)) as conn, conn:
            row = conn.execute(
                """
                SELECT concept_id, language, text, audio_pcm, sample_rate, updated_at
                FROM static_concepts
                WHERE concept_id = ? AND language = ?
                """,
                (concept_id, language),
            ).fetchone()
        if row is None:
            return None
        row_lang: ExplainLanguage = "id" if row[1] == "id" else "en"
        return StaticConceptEntry(
            concept_id=str(row[0]),
            language=row_lang,
            text=str(row[2]),
            audio_pcm=bytes(row[3]) if row[3] is not None else None,
            sample_rate=int(row[4]) if row[4] is not None else None,
            updated_at=float(row[5]),
        )

    def put(
        self,
        concept_id: str,
        text: str,
        *,
        language: ExplainLanguage = "en",
        audio_pcm: bytes | None = None,
        sample_rate: int | None = None,
    ) -> None:
        self._ensure_initialized()
        now = time.time()
        with self._lock, contextlib.closing(self._connect(self.path)) as conn, conn:
            conn.execute(
                """
                INSERT INTO static_concepts
                    (concept_id, language, text, audio_pcm, sample_rate, updated_at)
                VALUES (?, ?, ?, ?, ?, ?)
                ON CONFLICT(concept_id, language) DO UPDATE SET
                    text = excluded.text,
                    audio_pcm = excluded.audio_pcm,
                    sample_rate = excluded.sample_rate,
                    updated_at = excluded.updated_at
                """,
                (concept_id, language, text, audio_pcm, sample_rate, now),
            )
            conn.commit()

    def get_audio(
        self,
        concept_id: str,
        provider: str,
        voice: str,
        speed: float,
        *,
        language: ExplainLanguage = "en",
    ) -> CachedAudioEntry | None:
        self._ensure_initialized()
        speed_key = _format_speed_key(speed)
        with self._lock, contextlib.closing(self._connect(self.path)) as conn, conn:
            row = conn.execute(
                """
                SELECT concept_id, language, provider, voice, speed_key, sample_rate, audio_pcm,
                    updated_at
                FROM static_concept_audio
                WHERE concept_id = ? AND language = ? AND provider = ? AND voice = ?
                    AND speed_key = ?
                """,
                (concept_id, language, provider, voice, speed_key),
            ).fetchone()
        if row is None:
            return None
        row_lang: ExplainLanguage = "id" if row[1] == "id" else "en"
        return CachedAudioEntry(
            concept_id=str(row[0]),
            language=row_lang,
            provider=str(row[2]),
            voice=str(row[3]),
            speed_key=str(row[4]),
            sample_rate=int(row[5]),
            audio_pcm=bytes(row[6]),
            updated_at=float(row[7]),
        )

    def put_audio(
        self,
        concept_id: str,
        provider: str,
        voice: str,
        speed: float,
        sample_rate: int,
        audio_pcm: bytes,
        *,
        language: ExplainLanguage = "en",
    ) -> None:
        self._ensure_initialized()
        speed_key = _format_speed_key(speed)
        now = time.time()
        with self._lock, contextlib.closing(self._connect(self.path)) as conn, conn:
            conn.execute(
                """
                INSERT INTO static_concept_audio
                    (concept_id, language, provider, voice, speed_key, sample_rate, audio_pcm,
                     updated_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?)
                ON CONFLICT(concept_id, language, provider, voice, speed_key) DO UPDATE SET
                    sample_rate = excluded.sample_rate,
                    audio_pcm = excluded.audio_pcm,
                    updated_at = excluded.updated_at
                """,
                (concept_id, language, provider, voice, speed_key, sample_rate, audio_pcm, now),
            )
            conn.commit()
