import { useExplainStore } from "../store/explainStore";
import type { BarPlotLayout, BarPlotMode } from "../types/api";

interface ChiSquareBarSVGProps {
  rowLabels: string[]; colLabels: string[]; rowLevels: string[]; colLevels: string[];
  observedCounts: number[][]; values: (number | null)[][]; mode: BarPlotMode; layout: BarPlotLayout;
}

const PALETTE = ["#0278C2", "#2B3378", "#059669", "#D97706", "#7C3AED", "#DB2777", "#0891B2", "#65A30D"];
const [WIDTH, HEIGHT, LEFT, TOP, BOTTOM] = [640, 300, 56, 16, 64];
const PLOT_W = WIDTH - LEFT - 16;
const PLOT_H = HEIGHT - TOP - BOTTOM;

function barColor(rowIdx: number): string {
  return PALETTE[rowIdx % PALETTE.length]!;
}

function niceScaleMax(max: number): number {
  if (max <= 0) return 1;
  const magnitude = 10 ** Math.floor(Math.log10(max));
  return Math.ceil(max / magnitude) * magnitude;
}

function formatValue(value: number, mode: BarPlotMode): string {
  return mode === "counts" ? String(value) : `${value.toFixed(1)}%`;
}

export function ChiSquareBarSVG({
  rowLabels, colLabels, rowLevels, colLevels, observedCounts, values, mode, layout,
}: ChiSquareBarSVGProps) {
  const activeTarget = useExplainStore((s) => s.activeTarget);
  const nRows = rowLabels.length;
  const nCols = colLabels.length;
  if (nRows === 0 || nCols === 0) return null;
  const figureLabel = `Bar Plot (${mode === "counts" ? "Counts" : "% within row"})`;
  const isActive = (id: string, label: string) =>
    activeTarget?.id === id && activeTarget?.label === label ? "true" : undefined;

  const columnTotals = colLabels.map((_, c) =>
    values.reduce((sum, row) => sum + (row[c] ?? 0), 0),
  );
  const scaleSource =
    layout === "stacked"
      ? Math.max(...columnTotals, 0)
      : Math.max(...values.flatMap((row) => row.map((value) => value ?? 0)), 0);
  const scaleMax = niceScaleMax(scaleSource);
  const y = (value: number) => TOP + PLOT_H * (1 - value / scaleMax);
  const bandW = PLOT_W / nCols;
  const ticks = [0, 0.25, 0.5, 0.75, 1];

  return (
    <figure
      data-testid="chi-square-bar-plot" data-explain-id="chi_square.plot.barplot" data-explain-kind="plot_region"
      data-explain-label={figureLabel} data-explain-parent="Contingency Tables Bar Plot"
      data-explain-value={`${mode}:${layout}`} data-explain-active={isActive("chi_square.plot.barplot", figureLabel)}
      data-explain-section="Contingency Tables Results" style={{ borderColor: "var(--divider-workspace)" }}
      className="space-y-3 border-t pt-6"
    >
      <figcaption className="text-sm font-semibold">{figureLabel}</figcaption>
      <div className="flex flex-wrap gap-x-3 gap-y-1">
        {rowLabels.map((label, idx) => (
          <span key={label} style={{ color: "var(--ink-secondary)" }} className="inline-flex items-center gap-1 text-[11px]">
            <span aria-hidden="true" className="inline-block h-2.5 w-2.5 rounded-sm" style={{ backgroundColor: barColor(idx) }} />
            {label}
          </span>
        ))}
      </div>
      <div className="overflow-x-auto">
        <svg
          viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
          role="img"
          aria-label={`Bar plot of ${mode === "counts" ? "counts" : "row percentages"} by ${colLabels.join(", ")}`}
          className="h-auto w-full max-w-[680px]"
        >
          {ticks.map((tick) => {
            const gridY = y(scaleMax * tick);
            return (
              <g key={tick}>
                <line x1={LEFT} x2={WIDTH - 16} y1={gridY} y2={gridY} stroke="var(--plot-grid)" />
                <text x={LEFT - 8} y={gridY} textAnchor="end" dominantBaseline="middle" fill="var(--ink-muted)" fontSize={11}>
                  {Math.round(scaleMax * tick)}
                </text>
              </g>
            );
          })}

          {colLabels.map((colLabel, c) => {
            const bandStart = LEFT + c * bandW;
            let cumulative = 0;
            return (
              <g key={colLabel}>
                {rowLabels.map((rowLabel, r) => {
                  const value = values[r]?.[c];
                  if (value === null || value === undefined) return null;
                  const barW = layout === "grouped" ? (bandW * 0.72) / nRows : bandW * 0.5;
                  const x =
                    layout === "grouped"
                      ? bandStart + bandW * 0.14 + r * barW
                      : bandStart + bandW * 0.25;
                  const segTop = layout === "grouped" ? y(value) : y(cumulative + value);
                  const segBottom = layout === "grouped" ? TOP + PLOT_H : y(cumulative);
                  if (layout === "stacked") cumulative += value;
                  const barTitle = `${rowLabel} / ${colLabel}: ${formatValue(value, mode)}`;
                  const barLabel = `Bar for ${rowLabel} and ${colLabel}`;
                  const obs = observedCounts[r]?.[c] ?? 0;
                  return (
                    <rect
                      key={rowLabel} data-testid={`chi-square-bar-${r}-${c}`} aria-label={barTitle}
                      data-explain-id="chi_square.plot.bar" data-explain-kind="plot_region"
                      data-explain-label={barLabel} data-explain-parent="Contingency Tables Bar Plot"
                      data-explain-var-x={rowLevels[r]} data-explain-var-y={colLevels[c]}
                      data-explain-value={obs >= 2 ? String(value) : undefined}
                      data-explain-active={isActive("chi_square.plot.bar", barLabel)}
                      x={x} y={segTop} width={Math.max(2, barW - (layout === "grouped" ? 2 : 0))}
                      height={Math.max(0, segBottom - segTop)} rx={2} fill={barColor(r)}
                    >
                      <title>{barTitle}</title>
                    </rect>
                  );
                })}
                {layout === "stacked" && mode === "counts" && (
                  <text
                    x={bandStart + bandW / 2}
                    y={y(columnTotals[c] ?? 0) - 6}
                    textAnchor="middle"
                    fill="var(--ink-muted)"
                    fontSize={10}
                  >
                    {formatValue(columnTotals[c] ?? 0, mode)}
                  </text>
                )}
                <text
                  x={bandStart + bandW / 2}
                  y={TOP + PLOT_H + 12}
                  textAnchor="end"
                  dominantBaseline="hanging"
                  transform={`rotate(-25 ${bandStart + bandW / 2} ${TOP + PLOT_H + 12})`}
                  fill="var(--ink-secondary)"
                  fontSize={11}
                >
                  <title>{colLabel}</title>
                  {colLabel.length > 14 ? `${colLabel.slice(0, 13)}...` : colLabel}
                </text>
              </g>
            );
          })}

          <line x1={LEFT} x2={WIDTH - 16} y1={TOP + PLOT_H} y2={TOP + PLOT_H} stroke="var(--plot-axis)" />
          <line x1={LEFT} x2={LEFT} y1={TOP} y2={TOP + PLOT_H} stroke="var(--plot-axis)" />
        </svg>
      </div>
    </figure>
  );
}
