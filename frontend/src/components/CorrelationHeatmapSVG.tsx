import { useExplainStore } from "../store/explainStore";
import {
  formatVariableDisplay,
  type ColumnInfo,
  type CorrelationMethod,
  type CorrelationPair,
} from "../types/api";

interface CorrelationHeatmapSVGProps {
  variables: string[];
  columns: ColumnInfo[];
  pairs: CorrelationPair[];
  metric: CorrelationMethod;
  flagSignificant: boolean;
}

const METRIC_TITLES: Record<CorrelationMethod, string> = {
  pearson: "Pearson's r",
  spearman: "Spearman's rho",
  kendall: "Kendall's tau-b",
};

const POS_RGB: readonly [number, number, number] = [2, 120, 194];
const NEG_RGB: readonly [number, number, number] = [43, 51, 120];

function rgbForCorrelation(r: number): [number, number, number] {
  const rgb = r >= 0 ? POS_RGB : NEG_RGB;
  const weight = Math.min(1, Math.abs(r));
  return rgb.map((ch) => Math.round(255 + (ch - 255) * weight)) as [number, number, number];
}

export function fillForCorrelation(r: number | null): string {
  if (r === null) return "#f3f5f9";
  return `#${rgbForCorrelation(r).map((ch) => ch.toString(16).padStart(2, "0")).join("")}`;
}

export function inkForCorrelation(r: number | null): "#ffffff" | "#111827" {
  if (r === null) return "#111827";
  const [cr, cg, cb] = rgbForCorrelation(r).map((ch) => {
    const s = ch / 255;
    return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  }) as [number, number, number];
  return 0.2126 * cr + 0.7152 * cg + 0.0722 * cb < 0.198 ? "#ffffff" : "#111827";
}

export function formatSignedFixed(val: number, digits: number): string {
  const fixed = val.toFixed(digits);
  return /^-[0.]+$/.test(fixed) ? fixed.slice(1) : fixed;
}

function shortLabel(text: string): string {
  return text.length > 14 ? `${text.slice(0, 13)}...` : text;
}

export function CorrelationHeatmapSVG({
  variables,
  columns,
  pairs,
  metric,
  flagSignificant,
}: CorrelationHeatmapSVGProps) {
  const activeTarget = useExplainStore((s) => s.activeTarget);
  const n = variables.length;
  if (n < 2) return null;

  const isActive = (id: string, label: string) =>
    activeTarget?.id === id && activeTarget?.label === label ? "true" : undefined;
  const figureLabel = `Correlation Heatmap (${METRIC_TITLES[metric]})`;

  const pairMap = new Map(pairs.map((p) => [`${p.var_x}\0${p.var_y}`, p]));
  const labels = variables.map((v) => formatVariableDisplay(v, columns));
  const cell = n <= 6 ? 64 : Math.max(38, Math.floor(420 / n));
  const [leftPad, topPad, rightPad, bottomPad] = [120, 14, 18, 68];
  const width = leftPad + n * cell + rightPad;
  const height = topPad + n * cell + bottomPad;
  const fontSize = n <= 6 ? 12 : 10;

  return (
    <figure
      data-testid="correlation-heatmap" data-explain-id="correlation.plot.heatmap"
      data-explain-kind="plot_region" data-explain-label={figureLabel}
      data-explain-parent="Correlation Matrix Heatmap" data-explain-value={metric}
      data-explain-active={isActive("correlation.plot.heatmap", figureLabel)}
      style={{ borderColor: "var(--divider-workspace)" }} className="space-y-3 border-t pt-6"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <figcaption className="text-sm font-semibold">
          Correlation Heatmap ({METRIC_TITLES[metric]})
        </figcaption>
        <div style={{ color: "var(--ink-muted)" }} className="flex items-center gap-2 text-[11px]">
          <span>-1.0</span>
          <span
            aria-hidden="true"
            className="inline-block h-2.5 w-24 rounded-sm border"
            style={{
              borderColor: "var(--border-hairline)",
              background: "linear-gradient(90deg, #2B3378 0%, #ffffff 50%, #0278C2 100%)",
            }}
          />
          <span>+1.0</span>
        </div>
      </div>

      <div className="overflow-x-auto">
        <svg
          viewBox={`0 0 ${width} ${height}`}
          role="img"
          aria-label={`Correlation heatmap showing ${METRIC_TITLES[metric]}`}
          className="h-auto w-full max-w-[680px]"
        >
          {variables.map((rowVar, rowIdx) => {
            const y = topPad + rowIdx * cell;
            return (
              <g key={rowVar}>
                <text
                  x={leftPad - 8}
                  y={y + cell / 2}
                  textAnchor="end"
                  dominantBaseline="middle"
                  fill="var(--ink-secondary)"
                  fontSize={11}
                >
                  <title>{labels[rowIdx]}</title>
                  {shortLabel(labels[rowIdx]!)}
                </text>

                {variables.map((colVar, colIdx) => {
                  if (colIdx > rowIdx) return null;
                  const x = leftPad + colIdx * cell;
                  if (colIdx === rowIdx) {
                    return (
                      <g key={colVar}>
                        <rect
                          x={x + 1} y={y + 1} width={cell - 2} height={cell - 2} rx={3}
                          fill="var(--bg-subtle)" stroke="var(--border-hairline)"
                        />
                        <text
                          x={x + cell / 2} y={y + cell / 2}
                          textAnchor="middle" dominantBaseline="middle"
                          fill="var(--ink-muted)" fontSize={fontSize}
                        >
                          -
                        </text>
                      </g>
                    );
                  }

                  const pair = pairMap.get(`${rowVar}\0${colVar}`);
                  const metricData = pair?.[metric] ?? null;
                  const est = metricData?.estimate ?? null;
                  const stars = flagSignificant ? (metricData?.stars ?? "") : "";
                  const ink = inkForCorrelation(est);
                  const text = est === null ? "NA" : `${formatSignedFixed(est, 2)}${stars}`;
                  const tileLabel = `Heatmap cell for ${labels[rowIdx]} and ${labels[colIdx]}`;

                  return (
                    <g
                      key={colVar} data-explain-id="correlation.plot.cell"
                      data-explain-kind="plot_region" data-explain-label={tileLabel}
                      data-explain-parent="Correlation Matrix Heatmap"
                      data-explain-var-x={rowVar} data-explain-var-y={colVar}
                      data-explain-value={pair && pair.n >= 2 && est !== null ? String(est) : undefined}
                      data-explain-active={isActive("correlation.plot.cell", tileLabel)}
                    >
                      <rect
                        data-testid={`heatmap-cell-${rowIdx}-${colIdx}`}
                        x={x + 1} y={y + 1} width={cell - 2} height={cell - 2} rx={3}
                        fill={fillForCorrelation(est)} stroke="var(--border-hairline)"
                      >
                        <title>
                          {est === null
                            ? `${labels[rowIdx]} vs ${labels[colIdx]}: NA`
                            : `${labels[rowIdx]} vs ${labels[colIdx]}: ${formatSignedFixed(est, 3)}${stars}`}
                        </title>
                      </rect>
                      <text
                        x={x + cell / 2} y={y + cell / 2}
                        textAnchor="middle" dominantBaseline="middle"
                        fill={ink} fontSize={fontSize} fontWeight={est !== null && stars ? 600 : 500}
                      >
                        {text}
                      </text>
                    </g>
                  );
                })}
              </g>
            );
          })}

          {variables.map((colVar, colIdx) => {
            const cx = leftPad + colIdx * cell + cell / 2;
            const cy = topPad + n * cell + 14;
            return (
              <text
                key={`col-${colVar}`}
                x={cx} y={cy} textAnchor="end" dominantBaseline="hanging"
                transform={`rotate(-28 ${cx} ${cy})`} fill="var(--ink-secondary)" fontSize={11}
              >
                <title>{labels[colIdx]}</title>
                {shortLabel(labels[colIdx]!)}
              </text>
            );
          })}
        </svg>
      </div>
    </figure>
  );
}
