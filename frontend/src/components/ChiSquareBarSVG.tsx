import type { BarPlotLayout, BarPlotMode } from "../types/api";

interface ChiSquareBarSVGProps {
  rowLabels: string[];
  colLabels: string[];
  values: number[][];
  mode: BarPlotMode;
  layout: BarPlotLayout;
}

const PALETTE = ["#0278C2", "#2B3378", "#059669", "#D97706", "#7C3AED", "#DB2777", "#0891B2", "#65A30D"];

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

export function ChiSquareBarSVG({ rowLabels, colLabels, values, mode, layout }: ChiSquareBarSVGProps) {
  const nRows = rowLabels.length;
  const nCols = colLabels.length;
  if (nRows === 0 || nCols === 0) return null;

  const [width, height, left, top, bottom] = [640, 300, 56, 16, 64];
  const plotW = width - left - 16;
  const plotH = height - top - bottom;
  const scaleMax = niceScaleMax(Math.max(...values.flat(), 0));
  const y = (value: number) => top + plotH * (1 - value / scaleMax);
  const bandW = plotW / nCols;
  const ticks = [0, 0.25, 0.5, 0.75, 1];
  const stackedTotals = colLabels.map((_, c) => values.reduce((sum, row) => sum + (row[c] ?? 0), 0));

  return (
    <figure
      data-testid="chi-square-bar-plot"
      data-explain-section="Contingency Tables Results"
      style={{ borderColor: "var(--divider-workspace)" }}
      className="space-y-3 border-t pt-6"
    >
      <figcaption className="text-sm font-semibold">Bar Plot ({mode === "counts" ? "Counts" : "% within row"})</figcaption>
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
          viewBox={`0 0 ${width} ${height}`}
          role="img"
          aria-label={`Bar plot of ${mode === "counts" ? "counts" : "row percentages"} by ${colLabels.join(", ")}`}
          className="h-auto w-full max-w-[680px]"
        >
          {ticks.map((tick) => {
            const gridY = y(scaleMax * tick);
            return (
              <g key={tick}>
                <line x1={left} x2={width - 16} y1={gridY} y2={gridY} stroke="var(--plot-grid)" />
                <text x={left - 8} y={gridY} textAnchor="end" dominantBaseline="middle" fill="var(--ink-muted)" fontSize={11}>
                  {Math.round(scaleMax * tick)}
                </text>
              </g>
            );
          })}

          {colLabels.map((colLabel, c) => {
            const bandStart = left + c * bandW;
            return (
              <g key={colLabel}>
                {layout === "grouped"
                  ? rowLabels.map((rowLabel, r) => {
                      const value = values[r]?.[c] ?? 0;
                      const barW = (bandW * 0.72) / nRows;
                      const x = bandStart + bandW * 0.14 + r * barW;
                      return (
                        <rect
                          key={rowLabel}
                          data-testid={`chi-square-bar-${r}-${c}`}
                          x={x}
                          y={y(value)}
                          width={Math.max(2, barW - 2)}
                          height={Math.max(0, top + plotH - y(value))}
                          rx={2}
                          fill={barColor(r)}
                        >
                          <title>{`${rowLabel} / ${colLabel}: ${formatValue(value, mode)}`}</title>
                        </rect>
                      );
                    })
                  : (() => {
                      let cumulative = 0;
                      return rowLabels.map((rowLabel, r) => {
                        const value = values[r]?.[c] ?? 0;
                        const segTop = y(cumulative + value);
                        cumulative += value;
                        return (
                          <rect
                            key={rowLabel}
                            data-testid={`chi-square-bar-${r}-${c}`}
                            x={bandStart + bandW * 0.25}
                            y={segTop}
                            width={bandW * 0.5}
                            height={Math.max(0, y(cumulative) - segTop)}
                            fill={barColor(r)}
                          >
                            <title>{`${rowLabel} / ${colLabel}: ${formatValue(value, mode)}`}</title>
                          </rect>
                        );
                      });
                    })()}
                {layout === "stacked" && (
                  <text x={bandStart + bandW / 2} y={y(stackedTotals[c] ?? 0) - 6} textAnchor="middle" fill="var(--ink-muted)" fontSize={10}>
                    {formatValue(stackedTotals[c] ?? 0, mode)}
                  </text>
                )}
                <text
                  x={bandStart + bandW / 2}
                  y={top + plotH + 12}
                  textAnchor="end"
                  dominantBaseline="hanging"
                  transform={`rotate(-25 ${bandStart + bandW / 2} ${top + plotH + 12})`}
                  fill="var(--ink-secondary)"
                  fontSize={11}
                >
                  <title>{colLabel}</title>
                  {colLabel.length > 14 ? `${colLabel.slice(0, 13)}...` : colLabel}
                </text>
              </g>
            );
          })}

          <line x1={left} x2={width - 16} y1={top + plotH} y2={top + plotH} stroke="var(--plot-axis)" />
          <line x1={left} x2={left} y1={top} y2={top + plotH} stroke="var(--plot-axis)" />
        </svg>
      </div>
    </figure>
  );
}
