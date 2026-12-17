import { PanelLeftClose, PanelLeftOpen } from "lucide-react";
import { type TranslationKey, useT } from "../i18n";
import { useWorkspaceStore } from "../store/workspaceStore";
import type { AnalysisId } from "../types/api";

interface RibbonGroup {
  titleKey: TranslationKey;
  items: { id: AnalysisId; labelKey: TranslationKey }[];
}

interface AnalysisRibbonProps {
  sidebarCollapsed?: boolean;
  onToggleSidebar?: () => void;
}

const RIBBON_GROUPS: RibbonGroup[] = [
  {
    titleKey: "ribbon.group.exploration",
    items: [{ id: "descriptives", labelKey: "ribbon.item.descriptives" }],
  },
  {
    titleKey: "ribbon.group.ttests",
    items: [
      { id: "independent_ttest", labelKey: "ribbon.item.independent_ttest" },
      { id: "paired_ttest", labelKey: "ribbon.item.paired_ttest" },
      { id: "one_sample_ttest", labelKey: "ribbon.item.one_sample_ttest" },
    ],
  },
  { titleKey: "ribbon.group.anova", items: [{ id: "one_way_anova", labelKey: "ribbon.item.one_way_anova" }] },
  {
    titleKey: "ribbon.group.regression",
    items: [{ id: "correlation_matrix", labelKey: "ribbon.item.correlation_matrix" }],
  },
  {
    titleKey: "ribbon.group.frequencies",
    items: [{ id: "chi_square", labelKey: "ribbon.item.chi_square" }],
  },
];

export function AnalysisRibbon({
  sidebarCollapsed = false,
  onToggleSidebar,
}: AnalysisRibbonProps) {
  const { t } = useT();
  const activeAnalysis = useWorkspaceStore((s) => s.activeAnalysis);
  const setActiveAnalysis = useWorkspaceStore((s) => s.setActiveAnalysis);

  return (
    <nav
      data-testid="analysis-ribbon"
      data-explain-section="Analysis Ribbon"
      aria-label={t("ribbon.analyses")}
      style={{
        backgroundColor: "var(--bg-surface)",
        borderColor: "var(--divider-workspace)",
      }}
      className="flex shrink-0 flex-wrap items-center gap-x-6 gap-y-1 border-b px-5 py-1.5"
    >
      {RIBBON_GROUPS.map((group) => (
        <div
          key={group.titleKey}
          role="group"
          aria-label={t(group.titleKey)}
          className="flex flex-col"
        >
          <span
            style={{ color: "var(--ink-muted)" }}
            className="text-[10px] font-semibold tracking-wider uppercase"
          >
            {t(group.titleKey)}
          </span>
          <div className="mt-0.5 flex gap-1">
            {group.items.map((item) => {
              const selected = activeAnalysis === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  data-testid={`analysis-${item.id}`}
                  aria-pressed={selected}
                  onClick={() => setActiveAnalysis(item.id)}
                  style={
                    selected
                      ? {
                          backgroundColor: "var(--accent-indigo)",
                          borderColor: "var(--accent-indigo)",
                          color: "var(--accent-fg)",
                        }
                      : {
                          backgroundColor: "var(--bg-subtle)",
                          borderColor: "var(--border-hairline)",
                          color: "var(--ink-primary)",
                        }
                  }
                  className="rounded-lg border px-2.5 py-1 text-xs font-medium transition hover:opacity-85"
                >
                  {t(item.labelKey)}
                </button>
              );
            })}
          </div>
        </div>
      ))}

      {onToggleSidebar && (
        <button
          type="button"
          data-testid="sidebar-toggle-button"
          aria-expanded={!sidebarCollapsed}
          aria-controls="workspace-control-sidebar"
          onClick={(event) => {
            if (!event.ctrlKey && !event.metaKey) {
              onToggleSidebar();
            }
          }}
          style={
            sidebarCollapsed
              ? {
                  backgroundColor: "var(--accent-indigo)",
                  borderColor: "var(--accent-indigo)",
                  color: "var(--accent-fg)",
                }
              : {
                  backgroundColor: "var(--bg-subtle)",
                  borderColor: "var(--border-hairline)",
                  color: "var(--ink-primary)",
                }
          }
          className="ml-auto inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-medium transition hover:opacity-85"
        >
          {sidebarCollapsed ? (
            <>
              <PanelLeftOpen className="h-3.5 w-3.5" />
              <span>{t("ribbon.showControls")}</span>
            </>
          ) : (
            <>
              <PanelLeftClose className="h-3.5 w-3.5" />
              <span>{t("ribbon.hideControls")}</span>
            </>
          )}
        </button>
      )}
    </nav>
  );
}
