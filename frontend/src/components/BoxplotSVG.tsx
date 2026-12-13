import { useExplainStore } from "../store/explainStore";
import {
  lookupValueLabel,
  type BoxplotGroupData,
  type GroupDescriptives,
} from "../types/api";

interface BoxplotSVGProps {
  groups: BoxplotGroupData[];
  descriptives: Pick<GroupDescriptives, "name" | "sd">[];
  dependentVar: string;
  groupingVar: string | null;
  dependentLabel?: string;
  groupingLabel?: string;
  groupLabels?: Record<string, string>;
  groupingIsNumeric?: boolean;
  varianceViolated: boolean;
  explainPrefix?: "ttest" | "descriptives" | "anova" | "paired" | "one_sample";
}

const WIDTH = 640;
const HEIGHT = 280;
const PAD_LEFT = 64;
const PAD_RIGHT = 28;
const PAD_TOP = 36;
const PAD_BOTTOM = 52;
const PLOT_WIDTH = WIDTH - PAD_LEFT - PAD_RIGHT;
const PLOT_HEIGHT = HEIGHT - PAD_TOP - PAD_BOTTOM;

export function BoxplotSVG({
  groups,
  descriptives,
  dependentVar,
  groupingVar,
  dependentLabel,
  groupingLabel,
  groupLabels,
  groupingIsNumeric = false,
  varianceViolated,
  explainPrefix = "ttest",
}: BoxplotSVGProps) {
  const activeTarget = useExplainStore((s) => s.activeTarget);

  if (groups.length === 0) {
    return null;
  }

  const descByName = new Map(descriptives.map((d) => [d.name, d]));
  const spreadId = `${explainPrefix}.plot.boxplot`;
  const medianId = `${explainPrefix}.plot.boxplot.median`;
  const dependentDisplay = dependentLabel ?? dependentVar;
  const groupingDisplay = groupingVar ? (groupingLabel ?? groupingVar) : null;
  const groupingPhrase = groupingDisplay ? ` by ${groupingDisplay}` : "";

  const allValues: number[] = [];
  for (const grp of groups) {
    allValues.push(
      grp.whisker_low,
      grp.whisker_high,
      grp.q1,
      grp.median,
      grp.q3,
      grp.mean,
    );
    for (const out of grp.outliers) {
      allValues.push(out);
    }
  }

  const rawMin = Math.min(...allValues);
  const rawMax = Math.max(...allValues);
  const span = rawMax - rawMin;
  const pad = span > 0 ? span * 0.1 : Math.max(1, Math.abs(rawMin) * 0.1);
  const yMin = rawMin - pad;
  const yMax = rawMax + pad;

  const yScale = (val: number): number => {
    const ratio = (val - yMin) / (yMax - yMin || 1);
    return PAD_TOP + PLOT_HEIGHT * (1 - ratio);
  };

  const tickCount = 5;
  const ticks = Array.from({ length: tickCount }, (_, idx) => {
    const frac = idx / (tickCount - 1);
    const val = yMin + frac * (yMax - yMin);
    return { val, y: yScale(val) };
  });

  const colSpacing = PLOT_WIDTH / groups.length;
  const boxWidth = Math.min(84, colSpacing * 0.38);
  const capHalf = boxWidth * 0.32;

  return (
    <section
      data-explain-section="Group Boxplot"
      data-explain-variable={
        explainPrefix === "descriptives" ||
        explainPrefix === "anova" ||
        explainPrefix === "one_sample"
          ? dependentVar
          : undefined
      }
      style={{
        borderColor: "var(--divider-workspace)",
      }}
      className="border-t pt-6"
    >
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-sm font-semibold">
            {explainPrefix === "paired" ? "Difference Boxplot" : "Boxplot"}
          </h3>
          <p style={{ color: "var(--ink-muted)" }} className="text-[11px]">
            Distribution of{" "}
            <span
              style={{ color: "var(--ink-primary)" }}
              className="font-medium"
            >
              {dependentDisplay}
            </span>
            {groupingDisplay ? (
              <>
                {" "}
                by{" "}
                <span
                  style={{ color: "var(--ink-primary)" }}
                  className="font-medium"
                >
                  {groupingDisplay}
                </span>
              </>
            ) : null}{" "}
            (Ctrl / ⌘ + Click a box or median line to explain)
          </p>
        </div>

        {varianceViolated && (
          <span
            style={{
              backgroundColor: "var(--warn-bg)",
              borderColor: "var(--warn-border)",
              color: "var(--warn-ink)",
            }}
            className="rounded-full border px-2.5 py-0.5 text-[11px] font-medium"
          >
            Unequal spreads highlighted
          </span>
        )}
      </div>

      <svg
        role="img"
        aria-label={`Group boxplot of ${dependentDisplay}${groupingPhrase}`}
        viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
        className="h-auto w-full max-w-[680px] select-none"
      >
        {/* Horizontal gridlines and Y-axis ticks */}
        {ticks.map((tick, idx) => (
          <g key={idx}>
            <line
              x1={PAD_LEFT}
              x2={WIDTH - PAD_RIGHT}
              y1={tick.y}
              y2={tick.y}
              stroke="var(--plot-grid)"
              strokeWidth={1}
              strokeDasharray={idx === 0 ? undefined : "3 3"}
            />
            <text
              x={PAD_LEFT - 10}
              y={tick.y + 4}
              textAnchor="end"
              fontSize={11}
              fill="var(--ink-muted)"
              style={{ fontVariantNumeric: "tabular-nums" }}
            >
              {tick.val.toFixed(1)}
            </text>
          </g>
        ))}

        {/* Axes */}
        <line
          x1={PAD_LEFT}
          x2={PAD_LEFT}
          y1={PAD_TOP}
          y2={PAD_TOP + PLOT_HEIGHT}
          stroke="var(--plot-axis)"
          strokeWidth={1.25}
        />
        <line
          x1={PAD_LEFT}
          x2={WIDTH - PAD_RIGHT}
          y1={PAD_TOP + PLOT_HEIGHT}
          y2={PAD_TOP + PLOT_HEIGHT}
          stroke="var(--plot-axis)"
          strokeWidth={1.25}
        />

        {/* Compact top-right legend */}
        <g
          transform={`translate(${WIDTH - 245}, 12)`}
          fontSize={10.5}
          fill="var(--ink-secondary)"
        >
          <line
            x1={0}
            x2={14}
            y1={5}
            y2={5}
            stroke="var(--plot-median)"
            strokeWidth={2.5}
          />
          <text x={18} y={9}>
            Median
          </text>

          <polygon points="74,1 79,5 74,9 69,5" fill="var(--accent)" />
          <text x={84} y={9}>
            Mean
          </text>

          <rect
            x={124}
            y={0}
            width={12}
            height={10}
            rx={1.5}
            fill={
              varianceViolated
                ? "var(--plot-box-warn-fill)"
                : "var(--plot-box-fill)"
            }
            stroke={
              varianceViolated
                ? "var(--plot-box-warn-stroke)"
                : "var(--plot-box-stroke)"
            }
            strokeWidth={1.25}
          />
          <text x={140} y={9}>
            IQR
          </text>

          <circle
            cx={175}
            cy={5}
            r={3.5}
            fill="var(--plot-outlier-fill)"
            stroke="var(--plot-outlier-stroke)"
            strokeWidth={1.5}
          />
          <text x={183} y={9}>
            Outlier
          </text>
        </g>

        {/* Per-group boxplots */}
        {groups.map((grp, idx) => {
          const cx = PAD_LEFT + colSpacing * (idx + 0.5);
          const yQ1 = yScale(grp.q1);
          const yQ3 = yScale(grp.q3);
          const yMed = yScale(grp.median);
          const yMean = yScale(grp.mean);
          const yLow = yScale(grp.whisker_low);
          const yHigh = yScale(grp.whisker_high);
          const boxHeight = Math.max(2, yQ1 - yQ3);

          const desc = descByName.get(grp.name);
          const sd = desc ? desc.sd : 0;
          const groupDisplay =
            lookupValueLabel(grp.name, groupLabels, groupingIsNumeric) ??
            grp.name;
          const scope =
            explainPrefix === "descriptives" ? ` of ${dependentDisplay}` : "";
          const spreadLabel = `Boxplot Spread${scope} (${groupDisplay}, SD ${sd.toFixed(2)})`;
          const medianLabel = `Boxplot Median${scope} (${groupDisplay})`;

          const spreadActive =
            activeTarget?.id === spreadId &&
            activeTarget?.label === spreadLabel;
          const medianActive =
            activeTarget?.id === medianId &&
            activeTarget?.label === medianLabel;

          const boxFill = varianceViolated
            ? "var(--plot-box-warn-fill)"
            : "var(--plot-box-fill)";
          const boxStroke = varianceViolated
            ? "var(--plot-box-warn-stroke)"
            : "var(--plot-box-stroke)";

          return (
            <g key={grp.name}>
              {/* Outer group spread target (box + whiskers + mean + outliers) */}
              <g
                data-explain-id={spreadId}
                data-explain-kind="plot_region"
                data-explain-label={spreadLabel}
                data-explain-value={String(sd)}
                data-explain-parent="Group Boxplot"
                data-explain-active={spreadActive ? "true" : undefined}
              >
                {/* Whisker vertical stems */}
                <line
                  x1={cx}
                  x2={cx}
                  y1={yHigh}
                  y2={yQ3}
                  stroke="var(--plot-whisker)"
                  strokeWidth={1.5}
                />
                <line
                  x1={cx}
                  x2={cx}
                  y1={yQ1}
                  y2={yLow}
                  stroke="var(--plot-whisker)"
                  strokeWidth={1.5}
                />

                {/* Whisker caps */}
                <line
                  x1={cx - capHalf}
                  x2={cx + capHalf}
                  y1={yHigh}
                  y2={yHigh}
                  stroke="var(--plot-whisker)"
                  strokeWidth={1.5}
                />
                <line
                  x1={cx - capHalf}
                  x2={cx + capHalf}
                  y1={yLow}
                  y2={yLow}
                  stroke="var(--plot-whisker)"
                  strokeWidth={1.5}
                />

                {/* IQR Box */}
                <rect
                  x={cx - boxWidth / 2}
                  y={yQ3}
                  width={boxWidth}
                  height={boxHeight}
                  rx={3}
                  fill={boxFill}
                  stroke={boxStroke}
                  strokeWidth={1.75}
                />

                {/* Mean diamond marker */}
                <polygon
                  points={`${cx},${yMean - 5} ${cx + 5},${yMean} ${cx},${yMean + 5} ${cx - 5},${yMean}`}
                  fill="var(--accent)"
                  stroke="var(--bg-surface)"
                  strokeWidth={1}
                />

                {/* Outlier markers */}
                {grp.outliers.map((outVal, outIdx) => (
                  <circle
                    key={`${grp.name}-out-${outIdx}`}
                    cx={cx}
                    cy={yScale(outVal)}
                    r={4}
                    fill="var(--plot-outlier-fill)"
                    stroke="var(--plot-outlier-stroke)"
                    strokeWidth={1.75}
                  />
                ))}

                {/* Inner clickable Median Line target (14px tall transparent hit area) */}
                <g
                  data-explain-id={medianId}
                  data-explain-kind="plot_region"
                  data-explain-label={medianLabel}
                  data-explain-value={String(grp.median)}
                  data-explain-parent="Group Boxplot"
                  data-explain-active={medianActive ? "true" : undefined}
                >
                  <rect
                    x={cx - boxWidth / 2}
                    y={yMed - 7}
                    width={boxWidth}
                    height={14}
                    fill="transparent"
                  />
                  <line
                    x1={cx - boxWidth / 2}
                    x2={cx + boxWidth / 2}
                    y1={yMed}
                    y2={yMed}
                    stroke="var(--plot-median)"
                    strokeWidth={2.75}
                  />
                </g>
              </g>

              {/* X-axis group label + n/SD summary */}
              <text
                x={cx}
                y={PAD_TOP + PLOT_HEIGHT + 20}
                textAnchor="middle"
                fontSize={12}
                fontWeight={600}
                fill="var(--ink-primary)"
              >
                {groupDisplay}
              </text>
              <text
                x={cx}
                y={PAD_TOP + PLOT_HEIGHT + 36}
                textAnchor="middle"
                fontSize={10.5}
                fill="var(--ink-muted)"
                style={{ fontVariantNumeric: "tabular-nums" }}
              >
                n = {grp.n} · SD = {sd.toFixed(2)}
              </text>
            </g>
          );
        })}
      </svg>
    </section>
  );
}
