import { PanelLeftClose, PanelLeftOpen } from "lucide-react";
import { useWorkspaceStore } from "../store/workspaceStore";
import type { AnalysisId } from "../types/api";

interface RibbonGroup {
  title: string;
  items: { id: AnalysisId; label: string }[];
}

interface AnalysisRibbonProps {
  sidebarCollapsed?: boolean;
  onToggleSidebar?: () => void;
}

const RIBBON_GROUPS: RibbonGroup[] = [
  {
    title: "Exploration",
    items: [{ id: "descriptives", label: "Descriptives" }],
  },
  {
    title: "T-Tests",
    items: [
      { id: "independent_ttest", label: "Independent Samples" },
      { id: "paired_ttest", label: "Paired Samples" },
      { id: "one_sample_ttest", label: "One Sample" },
    ],
  },
  { title: "ANOVA", items: [{ id: "one_way_anova", label: "One-Way" }] },
  {
    title: "Regression",
    items: [{ id: "correlation_matrix", label: "Correlation Matrix" }],
  },
  {
    title: "Frequencies",
    items: [{ id: "chi_square", label: "Contingency Tables" }],
  },
];

export function AnalysisRibbon({
  sidebarCollapsed = false,
  onToggleSidebar,
}: AnalysisRibbonProps) {
  const activeAnalysis = useWorkspaceStore((s) => s.activeAnalysis);
  const setActiveAnalysis = useWorkspaceStore((s) => s.setActiveAnalysis);

  return (
    <nav
      data-testid="analysis-ribbon"
      data-explain-section="Analysis Ribbon"
      aria-label="Analyses"
      style={{
        backgroundColor: "var(--bg-surface)",
        borderColor: "var(--divider-workspace)",
      }}
      className="flex shrink-0 flex-wrap items-center gap-x-6 gap-y-1 border-b px-5 py-1.5"
    >
      {RIBBON_GROUPS.map((group) => (
        <div
          key={group.title}
          role="group"
          aria-label={group.title}
          className="flex flex-col"
        >
          <span
            style={{ color: "var(--ink-muted)" }}
            className="text-[10px] font-semibold tracking-wider uppercase"
          >
            {group.title}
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
                  {item.label}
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
              <span>Show Controls</span>
            </>
          ) : (
            <>
              <PanelLeftClose className="h-3.5 w-3.5" />
              <span>Hide Controls</span>
            </>
          )}
        </button>
      )}
    </nav>
  );
}
