import { Activity, Database, Home, Settings } from "lucide-react";
import { type TranslationKey, useT } from "../i18n";
import { useWorkspaceStore } from "../store/workspaceStore";
import type { AnalysisId } from "../types/api";
import { LanguageToggle } from "./LanguageToggle";

const SUBTITLE_KEYS: Record<AnalysisId, TranslationKey> = {
  descriptives: "topbar.subtitle.descriptives",
  independent_ttest: "topbar.subtitle.independent_ttest",
  paired_ttest: "topbar.subtitle.paired_ttest",
  one_sample_ttest: "topbar.subtitle.one_sample_ttest",
  one_way_anova: "topbar.subtitle.one_way_anova",
  correlation_matrix: "topbar.subtitle.correlation_matrix",
  chi_square: "topbar.subtitle.chi_square",
};

interface TopBarProps {
  onGoHome?: () => void;
}

export function TopBar({ onGoHome }: TopBarProps) {
  const datasets = useWorkspaceStore((s) => s.datasets);
  const activeDatasetId = useWorkspaceStore((s) => s.activeDatasetId);
  const activeAnalysis = useWorkspaceStore((s) => s.activeAnalysis);
  const result = useWorkspaceStore((s) => s.result);
  const isAnalyzing = useWorkspaceStore((s) => s.isAnalyzing);
  const descriptivesResult = useWorkspaceStore((s) => s.descriptivesResult);
  const isDescribing = useWorkspaceStore((s) => s.isDescribing);
  const openSettings = useWorkspaceStore((s) => s.openSettings);
  const { t } = useT();

  const activeDataset = datasets.find((d) => d.id === activeDatasetId) ?? null;
  const activeBusy = activeAnalysis === "descriptives" ? isDescribing : isAnalyzing;
  const activeComputeMs =
    activeAnalysis === "descriptives"
      ? (descriptivesResult?.compute_ms ?? null)
      : (result?.compute_ms ?? null);

  return (
    <header
      data-explain-section="Top Navigation"
      style={{
        backgroundColor: "var(--bg-surface)",
        borderColor: "var(--divider-workspace)",
        color: "var(--ink-primary)",
      }}
      className="sticky top-0 z-20 shrink-0 border-b"
    >
      {/* Citrus Brand Identity Accent Strip */}
      <div
        aria-hidden="true"
        className="h-[3px] w-full"
        style={{
          background:
            "linear-gradient(90deg, #2B3378 0%, #0278C2 62%, #F0FEA6 88%, #FFED03 100%)",
        }}
      />

      <div className="flex h-13 items-center justify-between px-5">
        <div className="flex items-center gap-3">
          <div className="flex items-center gap-2.5">
            <div
              style={{
                backgroundColor: "var(--accent-indigo)",
                color: "var(--accent-fg)",
              }}
              className="flex h-8 w-8 items-center justify-center rounded-lg text-xs font-bold tracking-tight"
            >
              J
            </div>
            <div>
              <div className="flex items-center gap-1.5">
                <h1 className="text-sm font-semibold tracking-tight">JamovAI</h1>
                <span
                  style={{
                    backgroundColor: "var(--accent-soft)",
                    color: "var(--accent-soft-ink)",
                  }}
                  className="rounded-full px-1.5 py-0.5 text-[10px] font-semibold tracking-wide uppercase"
                >
                  Pilot
                </span>
              </div>
              <p style={{ color: "var(--ink-muted)" }} className="text-[11px] leading-none">
                {t(SUBTITLE_KEYS[activeAnalysis])}
              </p>
            </div>
          </div>

          <span
            style={{ backgroundColor: "var(--divider-workspace)" }}
            className="h-5 w-px"
            aria-hidden="true"
          />

          {activeDataset ? (
            <div
              style={{
                backgroundColor: "var(--bg-subtle)",
                borderColor: "var(--border-hairline)",
                color: "var(--ink-secondary)",
              }}
              className="flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs"
            >
              <Database style={{ color: "var(--accent)" }} className="h-3.5 w-3.5" />
              <span style={{ color: "var(--ink-primary)" }} className="font-medium">
                {activeDataset.name}
              </span>
              <span style={{ color: "var(--ink-muted)" }}>·</span>
              <span className="tabular-nums">{activeDataset.row_count} {t("topbar.rows")}</span>
            </div>
          ) : (
            <div
              style={{
                backgroundColor: "var(--bg-subtle)",
                borderColor: "var(--border-hairline)",
                color: "var(--ink-muted)",
              }}
              className="rounded-full border px-2.5 py-1 text-xs"
            >
              {t("topbar.noDataset")}
            </div>
          )}
        </div>

        <div className="flex items-center gap-2.5">
          <span
            style={{ color: "var(--ink-muted)" }}
            className="hidden text-xs md:inline-block"
          >
            {t("topbar.explainHint")}
          </span>

          <div
            style={{
              backgroundColor: "var(--bg-subtle)",
              borderColor: "var(--border-hairline)",
              color: "var(--ink-secondary)",
            }}
            className="flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs"
            title={t("topbar.computeTitle")}
          >
            <Activity
              style={{ color: activeBusy ? "var(--accent)" : "var(--ink-muted)" }}
              className={`h-3.5 w-3.5 ${activeBusy ? "animate-pulse" : ""}`}
            />
            <span style={{ color: "var(--ink-primary)" }} className="tabular-nums font-medium">
              {activeBusy
                ? t("topbar.computing")
                : activeComputeMs !== null
                  ? `${activeComputeMs.toFixed(1)} ms`
                  : t("topbar.idle")}
            </span>
          </div>

          {onGoHome && (
            <button
              type="button"
              onClick={onGoHome}
              aria-label={t("topbar.home")}
              style={{
                backgroundColor: "var(--bg-surface)",
                borderColor: "var(--border-hairline)",
                color: "var(--ink-secondary)",
              }}
              className="inline-flex items-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-xs font-medium transition hover:opacity-80"
            >
              <Home style={{ color: "var(--accent-indigo)" }} className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">{t("topbar.home")}</span>
            </button>
          )}

          <LanguageToggle />

          <button
            type="button"
            onClick={openSettings}
            aria-label={t("topbar.settings")}
            style={{
              backgroundColor: "var(--bg-surface)",
              borderColor: "var(--border-hairline)",
              color: "var(--ink-primary)",
            }}
            className="inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-medium transition hover:opacity-80"
          >
            <Settings style={{ color: "var(--accent-indigo)" }} className="h-3.5 w-3.5" />
            <span>{t("topbar.settings")}</span>
          </button>
        </div>
      </div>
    </header>
  );
}
