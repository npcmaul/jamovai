import type {
  AnalysisId,
  ChiSquareResponse,
  ChiSquareTestKey,
  CorrelationMatrixResponse,
  CorrelationMethod,
  DescriptivesResponse,
  IndependentTTestOptions,
  IndependentTTestResponse,
  OneWayAnovaResponse,
  PairedTTestResponse,
  OneSampleTTestResponse,
} from "../types/api";
import type {
  ComprehensionTier,
  ExplainAnalysisSummary,
  ExplainContextPayload,
  ExplainDiagnosticsSummary,
  ExplainLanguage,
  ExplainMode,
  ExplainResultsSummary,
  ExplainTarget,
  ExplainTargetKind,
  ExplainUserLevel,
  RefinementDirection,
} from "../types/explain";

export function readFocusPair(el: Element | null | undefined): readonly [string, string] | undefined {
  const pairEl = el?.closest("[data-explain-var-x][data-explain-var-y]");
  const varX = pairEl?.getAttribute("data-explain-var-x")?.trim();
  const varY = pairEl?.getAttribute("data-explain-var-y")?.trim();
  return varX && varY ? [varX, varY] : undefined;
}

function enabledOptions(options: object): string[] {
  return Object.entries(options)
    .filter(([, enabled]) => enabled === true)
    .map(([key]) => key);
}

const VALID_KINDS = new Set<ExplainTargetKind>([
  "option_control",
  "table_cell",
  "diagnostic_badge",
  "plot_region",
  "ui_text",
]);

const READABLE_TEXT_SELECTOR =
  "h1,h2,h3,h4,h5,h6,p,span,label,th,td,button,legend,code,text,li,dt,dd,figcaption";

const IGNORED_CONTAINER_TAGS = new Set([
  "HTML",
  "BODY",
  "MAIN",
  "SECTION",
  "ARTICLE",
  "ASIDE",
  "HEADER",
  "FOOTER",
  "NAV",
  "TABLE",
  "TBODY",
  "THEAD",
  "TR",
  "UL",
  "OL",
  "DIV",
  "FORM",
]);

let requestCounter = 0;

export function createExplainRequestId(): string {
  requestCounter += 1;
  const rand = Math.random().toString(36).slice(2, 6);
  return `exp_${Date.now().toString(36)}_${requestCounter}_${rand}`;
}

export function createSpeakRequestId(): string {
  requestCounter += 1;
  const rand = Math.random().toString(36).slice(2, 6);
  return `spk_${Date.now().toString(36)}_${requestCounter}_${rand}`;
}

function slugify(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 48);
}

function parseScalarValue(
  raw: string | undefined,
): string | number | boolean | null | undefined {
  if (raw === undefined || raw === "") {
    return undefined;
  }
  if (raw === "true") return true;
  if (raw === "false") return false;
  const numeric = Number(raw);
  if (Number.isFinite(numeric) && raw.trim() !== "") {
    return numeric;
  }
  return raw;
}

export function extractExplainTargetFromElement(
  element: Element,
): ExplainTarget | null {
  const id = element.getAttribute("data-explain-id")?.trim();
  const kindRaw = element.getAttribute("data-explain-kind")?.trim() as
    ExplainTargetKind | undefined;
  if (!id || !kindRaw || !VALID_KINDS.has(kindRaw)) {
    return null;
  }

  const label = element.getAttribute("data-explain-label")?.trim() || id;
  const parentComponent =
    element.getAttribute("data-explain-parent")?.trim() || "JamovAI Workspace";
  const rawVal = element.getAttribute("data-explain-value");
  const value = parseScalarValue(rawVal === null ? undefined : rawVal);

  const target: ExplainTarget = {
    id,
    kind: kindRaw,
    label,
    parent_component: parentComponent,
  };
  if (value !== undefined) {
    target.value = value;
  }
  return target;
}

export interface ResolvedExplainTarget {
  target: ExplainTarget;
  anchor: Element;
  variable?: string;
  focusPair?: readonly [string, string];
}

/**
 * Resolve a Ctrl/Cmd+Click element into a privacy-safe ExplainTarget, anchor, and optional variable.
 *
 * Raw preview cells (`data-raw-data-cell="true"`) emit column metadata only (`dataset.column.<col>`).
 */
export function resolveExplainTargetFromOrigin(
  origin: Element,
): ResolvedExplainTarget | null {
  if (origin.closest("#explain-bubble-root, [role='dialog']")) {
    return null;
  }

  const rawCell = origin.closest("[data-raw-data-cell='true']");
  if (rawCell) {
    const colName =
      rawCell.getAttribute("data-column-name")?.trim() || "dataset_column";
    const colKind = rawCell.getAttribute("data-column-kind")?.trim() || "value";
    const colSlug = slugify(colName) || "column";
    return {
      anchor: rawCell,
      target: {
        id: `dataset.column.${colSlug}`,
        kind: "ui_text",
        label: `Column ${colName} (${colKind})`,
        parent_component: "Dataset Preview",
      },
    };
  }

  const explicitEl = origin.closest("[data-explain-id]");
  if (explicitEl) {
    const target = extractExplainTargetFromElement(explicitEl);
    if (target) {
      const variable = explicitEl
        .closest("[data-explain-variable]")
        ?.getAttribute("data-explain-variable")
        ?.trim();
      const focusPair = readFocusPair(explicitEl);
      return {
        target,
        anchor: explicitEl,
        ...(variable ? { variable } : {}),
        ...(focusPair ? { focusPair } : {}),
      };
    }
  }

  const candidate = origin.closest(READABLE_TEXT_SELECTOR);
  if (
    !candidate ||
    IGNORED_CONTAINER_TAGS.has(candidate.tagName.toUpperCase())
  ) {
    return null;
  }
  if (candidate.closest("[data-raw-data-cell='true']")) {
    return null;
  }

  const cleanedText = (candidate.textContent ?? "").replace(/\s+/g, " ").trim();
  if (cleanedText.length < 1 || cleanedText.length > 140) {
    return null;
  }

  const section =
    candidate
      .closest("[data-explain-section]")
      ?.getAttribute("data-explain-section")
      ?.trim() || "JamovAI Workspace";
  const textSlug = slugify(cleanedText) || "item";

  return {
    anchor: candidate,
    target: {
      id: `ui.text.${textSlug}`,
      kind: "ui_text",
      label: cleanedText.slice(0, 120),
      parent_component: section,
    },
  };
}

export interface WorkspaceExplainSnapshot {
  activeDatasetId?: string | null;
  result: IndependentTTestResponse | null;
  options: IndependentTTestOptions;
  activeAnalysis?: AnalysisId;
  descriptivesResult?: DescriptivesResponse | null;
  anovaResult?: OneWayAnovaResponse | null;
  pairedResult?: PairedTTestResponse | null;
  oneSampleResult?: OneSampleTTestResponse | null;
  correlationResult?: CorrelationMatrixResponse | null;
  chiSquareResult?: ChiSquareResponse | null;
}

export interface AssembleExplainOptions {
  mode?: ExplainMode;
  userLevel?: ExplainUserLevel;
  language?: ExplainLanguage;
  requestId?: string;
  audioEnabled?: boolean;
  comprehensionTier?: ComprehensionTier;
  refinementDirection?: RefinementDirection;
  revisionStep?: number;
  previousExplanation?: string | null;
  focusVariable?: string;
  focusPair?: readonly [string, string];
}

const NORMALITY_ALPHA = 0.05;
const MIN_NON_IDENTIFYING_GROUP_N = 2;

function summarizeDescriptives(
  res: DescriptivesResponse,
  focusVariable: string | undefined,
): {
  analysis: ExplainAnalysisSummary;
  diagnostics: ExplainDiagnosticsSummary;
} | null {
  const variable =
    focusVariable !== undefined &&
    res.analysis.variables.includes(focusVariable)
      ? focusVariable
      : res.analysis.variables[0];
  if (variable === undefined) {
    return null;
  }

  const variableRows = res.rows.filter((row) => row.variable === variable);
  const groups = variableRows.flatMap((row) =>
    row.n >= MIN_NON_IDENTIFYING_GROUP_N &&
    row.mean !== null &&
    row.sd !== null &&
    row.median !== null
      ? [
          {
            name: row.group ?? "All",
            n: row.n,
            mean: row.mean,
            sd: row.sd,
            median: row.median,
          },
        ]
      : [],
  );
  const shapiroPs = variableRows.flatMap((row) =>
    row.shapiro_p !== null ? [row.shapiro_p] : [],
  );
  const shapiroMin = shapiroPs.length > 0 ? Math.min(...shapiroPs) : null;

  const optionsEnabled = enabledOptions(res.analysis.options);

  return {
    analysis: {
      test_id: "descriptives",
      dependent_var: variable,
      grouping_var: res.analysis.split_by ?? "",
      group_order: [...res.analysis.group_order],
      n_used: variableRows.reduce((sum, row) => sum + row.n, 0),
      n_missing: variableRows.reduce((sum, row) => sum + row.missing, 0),
      groups,
      options_enabled: optionsEnabled,
    },
    diagnostics: {
      shapiro_p_min: shapiroMin,
      normality_violated:
        shapiroMin === null ? null : shapiroMin < NORMALITY_ALPHA,
    },
  };
}

function summarizeAnova(res: OneWayAnovaResponse) {
  const fisherRow = res.anova_rows.find((row) => row.test_key === "fisher");
  const welchRow = res.anova_rows.find((row) => row.test_key === "welch");
  const kruskalRow = res.anova_rows.find((row) => row.test_key === "kruskal");
  return {
    analysis: {
      test_id: "one_way_anova" as const, dependent_var: res.analysis.dependent_var, grouping_var: res.analysis.grouping_var,
      group_order: [...res.analysis.group_order], n_used: res.analysis.n_used, n_missing: res.analysis.n_missing,
      groups: res.descriptives.map((g) => ({ name: g.name, n: g.n, mean: g.mean, sd: g.sd, median: g.median })),
      options_enabled: enabledOptions(res.analysis.options),
    },
    diagnostics: {
      levene_p: res.diagnostics.levene_p, equal_variance_violated: res.diagnostics.equal_variance_violated,
      shapiro_p_min: res.diagnostics.shapiro_p_min, normality_violated: res.diagnostics.normality_violated,
      recommended_test: res.diagnostics.recommended_test,
    },
    resultsSummary: {
      anova_f: fisherRow?.f ?? null, anova_df1: fisherRow?.df1 ?? null, anova_df2: fisherRow?.df2 ?? null,
      anova_p: fisherRow?.p_value ?? null, welch_anova_f: welchRow?.f ?? null,
      welch_anova_df2: welchRow?.df2 ?? null, welch_anova_p: welchRow?.p_value ?? null,
      kruskal_h: kruskalRow?.h ?? null, kruskal_df: kruskalRow?.df ?? null,
      kruskal_p: kruskalRow?.p_value ?? null, kruskal_epsilon_sq: kruskalRow?.epsilon_sq ?? null,
      eta_sq: fisherRow?.eta_sq ?? null, omega_sq: fisherRow?.omega_sq ?? null,
    },
  };
}

function summarizePaired(res: PairedTTestResponse) {
  const row = res.ttest_rows.find((r) => r.test_key === "student");
  const wx = res.ttest_rows.find((r) => r.test_key === "wilcoxon");
  return {
    analysis: {
      test_id: "paired_ttest" as const, dependent_var: res.analysis.variable_1, grouping_var: res.analysis.variable_2,
      group_order: [], n_used: res.analysis.n_used, n_missing: res.analysis.n_missing,
      groups: res.descriptives.filter((g) => g.n >= MIN_NON_IDENTIFYING_GROUP_N).map((g) => ({ name: g.name, n: g.n, mean: g.mean, sd: g.sd, median: g.median })),
      options_enabled: enabledOptions(res.analysis.options),
    },
    diagnostics: {
      shapiro_p_min: res.diagnostics.shapiro_p,
      normality_violated: res.diagnostics.normality_violated,
      recommended_test: res.diagnostics.recommended_test ?? null,
    },
    resultsSummary: {
      paired_t: row?.statistic ?? null, paired_df: row?.df ?? null, paired_p: row?.p_value ?? null,
      paired_mean_diff: row?.mean_diff ?? null, paired_sd_diff: row?.sd_diff ?? null,
      paired_ci_low: row?.ci_low ?? null, paired_ci_high: row?.ci_high ?? null,
      cohens_d: row?.cohens_d ?? res.cohens_d ?? null,
      wilcoxon_w: wx?.statistic ?? null, wilcoxon_p: wx?.p_value ?? null,
      wilcoxon_hl: wx?.mean_diff ?? null, wilcoxon_ci_low: wx?.ci_low ?? null,
      wilcoxon_ci_high: wx?.ci_high ?? null, rank_biserial_r: wx?.rank_biserial_r ?? null,
    },
  };
}

function summarizeOneSample(res: OneSampleTTestResponse) {
  const row = res.ttest_rows.find((r) => r.test_key === "student");
  const wx = res.ttest_rows.find((r) => r.test_key === "wilcoxon");
  const desc = res.descriptives[0];
  return {
    analysis: {
      test_id: "one_sample_ttest" as const, dependent_var: res.analysis.variable, grouping_var: "",
      group_order: [], n_used: res.analysis.n_used, n_missing: res.analysis.n_missing,
      groups: desc && desc.n >= MIN_NON_IDENTIFYING_GROUP_N ? [{ name: desc.name, n: desc.n, mean: desc.mean, sd: desc.sd, median: desc.median }] : [],
      options_enabled: enabledOptions(res.analysis.options),
    },
    diagnostics: {
      shapiro_p_min: res.diagnostics.shapiro_p,
      normality_violated: res.diagnostics.normality_violated,
      recommended_test: res.diagnostics.recommended_test ?? null,
    },
    resultsSummary: {
      one_sample_t: row?.statistic ?? null, one_sample_df: row?.df ?? null, one_sample_p: row?.p_value ?? null,
      one_sample_mean: row?.mean ?? desc?.mean ?? null, one_sample_sd: row?.sd ?? res.variable_sd,
      one_sample_se: row?.se ?? desc?.se ?? null, one_sample_ci_low: row?.ci_low ?? null,
      one_sample_ci_high: row?.ci_high ?? null, one_sample_d: row ? row.cohens_d : wx ? null : (res.cohens_d ?? null),
      one_sample_test_value: res.analysis.test_value,
      wilcoxon_w: wx?.statistic ?? null, wilcoxon_p: wx?.p_value ?? null,
      wilcoxon_hl: wx?.hl_diff ?? null, wilcoxon_ci_low: wx?.ci_low ?? null,
      wilcoxon_ci_high: wx?.ci_high ?? null, rank_biserial_r: wx?.rank_biserial_r ?? null,
    },
  };
}

function summarizeCorrelation(
  res: CorrelationMatrixResponse,
  targetId: string,
  focusPair: readonly [string, string] | undefined,
): { analysis: ExplainAnalysisSummary; resultsSummary: ExplainResultsSummary } {
  const clickedMethod: CorrelationMethod | null = targetId.includes(".spearman")
    ? "spearman"
    : targetId.includes(".kendall")
      ? "kendall"
      : targetId.includes(".pearson") || targetId === "correlation.results.ci"
        ? "pearson"
        : res.heatmap_metric;
  const pair = focusPair
    ? res.pairs.find((p) => (p.var_x === focusPair[0] && p.var_y === focusPair[1]) || (p.var_x === focusPair[1] && p.var_y === focusPair[0]))
    : undefined;
  const metric = pair && clickedMethod ? pair[clickedMethod] : null;
  const safeMetric = pair && pair.n >= MIN_NON_IDENTIFYING_GROUP_N ? metric : null;
  return {
    analysis: {
      test_id: "correlation_matrix",
      dependent_var: pair ? pair.var_x : res.analysis.variables.join(", "),
      grouping_var: pair ? pair.var_y : "",
      group_order: [...res.analysis.variables],
      n_used: pair ? pair.n : res.diagnostics.max_pair_n,
      n_missing: Math.max(0, res.analysis.n_total - (pair ? pair.n : res.diagnostics.min_pair_n)),
      groups: [],
      options_enabled: enabledOptions(res.analysis.options),
    },
    resultsSummary: {
      corr_method: clickedMethod,
      corr_estimate: safeMetric?.estimate ?? null,
      corr_p: safeMetric?.p_value ?? null,
      corr_ci_low: safeMetric?.ci_low ?? null,
      corr_ci_high: safeMetric?.ci_high ?? null,
      corr_pair_n: pair ? pair.n : null,
      corr_pair_count: res.diagnostics.pair_count,
      corr_sig_count: res.diagnostics.significant_pair_count,
      corr_strongest_pair: res.diagnostics.strongest_pair,
      corr_strongest_r: res.diagnostics.strongest_r,
    },
  };
}

function summarizeChiSquare(
  res: ChiSquareResponse,
  targetId: string,
  focusPair: readonly [string, string] | undefined,
): { analysis: ExplainAnalysisSummary; diagnostics: ExplainDiagnosticsSummary; resultsSummary: ExplainResultsSummary } {
  const parts = targetId.split(".");
  const tk = parts[1] === "tests" && ["pearson", "continuity_correction", "likelihood_ratio", "fisher_exact"].includes(parts[2] ?? "")
    ? (parts[2] as ChiSquareTestKey) : null;
  const activeTest = (tk ? res.tests.find((t) => t.test_key === tk) : undefined) ?? res.tests.find((t) => t.test_key === "pearson") ?? res.tests[0];
  const fisherRow = res.tests.find((t) => t.test_key === "fisher_exact");
  const rowObj = focusPair ? res.contingency_table.rows.find((r) => r.row_level === focusPair[0]) : undefined;
  const colIdx = focusPair ? res.contingency_table.col_levels.indexOf(focusPair[1]) : -1;
  const cell = rowObj && colIdx >= 0 ? rowObj.cells[colIdx] : undefined;
  const safeCell = cell && cell.observed >= MIN_NON_IDENTIFYING_GROUP_N ? cell : null;
  const expected = safeCell && rowObj
    ? (safeCell.expected ?? (res.contingency_table.grand_total > 0 ? (rowObj.total * (res.contingency_table.col_totals[colIdx] ?? 0)) / res.contingency_table.grand_total : null))
    : null;
  return {
    analysis: {
      test_id: "chi_square", dependent_var: res.analysis.row_var, grouping_var: res.analysis.col_var,
      group_order: [...res.contingency_table.row_levels], n_used: res.analysis.n_used, n_missing: res.analysis.n_missing,
      groups: [], options_enabled: enabledOptions(res.analysis.options),
    },
    diagnostics: {
      chi_min_expected: res.diagnostics.min_expected, chi_cells_below_5: res.diagnostics.cells_below_5,
      chi_total_cells: res.diagnostics.total_cells, chi_cochran_violated: res.diagnostics.cochran_violated,
      recommended_test: res.diagnostics.cochran_violated ? (res.diagnostics.is_2x2 ? "fisher_exact" : null) : "pearson_chi2",
    },
    resultsSummary: {
      chi_test_key: activeTest?.test_key ?? null, chi_stat: activeTest?.statistic ?? null, chi_df: activeTest?.df ?? null,
      chi_p: activeTest?.p_value ?? null, chi_fisher_p: fisherRow?.p_value ?? null, chi_phi: res.nominal?.phi ?? null,
      chi_cramers_v: res.nominal?.cramers_v ?? null, chi_contingency_c: res.nominal?.contingency_coefficient ?? null,
      chi_n_rows: res.diagnostics.n_rows, chi_n_cols: res.diagnostics.n_cols,
      chi_cell_row: rowObj && cell ? rowObj.row_level : null, chi_cell_col: cell ? cell.col_level : null,
      chi_cell_observed: safeCell?.observed ?? null, chi_cell_expected: expected,
      chi_cell_row_pct: safeCell?.row_percent ?? null, chi_cell_col_pct: safeCell?.col_percent ?? null,
      chi_cell_total_pct: safeCell?.total_percent ?? null,
      chi_bar_mode: res.analysis.options.bar_plot_mode, chi_bar_layout: res.analysis.options.bar_plot_layout,
    },
  };
}

/**
 * Assemble a strict, privacy-safe ExplainContextPayload from canonical store summaries.
 * NEVER reads previewRows or any raw per-observation dataset rows.
 */
export function assembleExplainPayload(
  target: ExplainTarget,
  snapshot: WorkspaceExplainSnapshot,
  opts: AssembleExplainOptions = {},
): ExplainContextPayload {
  const requestId = opts.requestId ?? createExplainRequestId();
  const mode: ExplainMode = opts.mode ?? "spoken_concise";
  const userLevel: ExplainUserLevel = opts.userLevel ?? "beginner";
  const audioEnabled = opts.audioEnabled ?? false;
  const comprehensionTier: ComprehensionTier =
    opts.comprehensionTier ?? "initial";
  const refinementDirection: RefinementDirection =
    opts.refinementDirection ?? "none";
  const revisionStep = opts.revisionStep ?? 0;
  const res = snapshot.result;
  const datasetLoaded =
    snapshot.activeDatasetId !== undefined
      ? snapshot.activeDatasetId !== null
      : res !== null ||
        (snapshot.descriptivesResult ?? null) !== null ||
        (snapshot.anovaResult ?? null) !== null ||
        (snapshot.pairedResult ?? null) !== null ||
        (snapshot.oneSampleResult ?? null) !== null ||
        (snapshot.correlationResult ?? null) !== null ||
        (snapshot.chiSquareResult ?? null) !== null;

  const payload: ExplainContextPayload = {
    request_id: requestId,
    mode,
    user_level: userLevel,
    language: opts.language ?? "en",
    audio_enabled: audioEnabled,
    comprehension_tier: comprehensionTier,
    refinement_direction: refinementDirection,
    revision_step: revisionStep,
    previous_explanation: opts.previousExplanation ?? null,
    dataset_loaded: datasetLoaded,
    target,
  };

  const apply = (
    summary: { analysis: ExplainAnalysisSummary; diagnostics?: ExplainDiagnosticsSummary; resultsSummary?: ExplainResultsSummary } | null,
  ): ExplainContextPayload => {
    if (summary) {
      payload.analysis = summary.analysis;
      if (summary.diagnostics) payload.diagnostics = summary.diagnostics;
      if (summary.resultsSummary) payload.results_summary = summary.resultsSummary;
    }
    return payload;
  };
  if (snapshot.activeAnalysis === "descriptives") {
    return datasetLoaded && snapshot.descriptivesResult ? apply(summarizeDescriptives(snapshot.descriptivesResult, opts.focusVariable)) : payload;
  }
  if (snapshot.activeAnalysis === "one_way_anova") {
    return datasetLoaded && snapshot.anovaResult ? apply(summarizeAnova(snapshot.anovaResult)) : payload;
  }
  if (snapshot.activeAnalysis === "paired_ttest") {
    return datasetLoaded && snapshot.pairedResult ? apply(summarizePaired(snapshot.pairedResult)) : payload;
  }
  if (snapshot.activeAnalysis === "one_sample_ttest") {
    return datasetLoaded && snapshot.oneSampleResult ? apply(summarizeOneSample(snapshot.oneSampleResult)) : payload;
  }
  if (snapshot.activeAnalysis === "correlation_matrix") {
    return datasetLoaded && snapshot.correlationResult ? apply(summarizeCorrelation(snapshot.correlationResult, target.id, opts.focusPair)) : payload;
  }
  if (snapshot.activeAnalysis === "chi_square") {
    return datasetLoaded && snapshot.chiSquareResult ? apply(summarizeChiSquare(snapshot.chiSquareResult, target.id, opts.focusPair)) : payload;
  }

  if (!datasetLoaded || !res) {
    return payload;
  }

  const optionsEnabled = enabledOptions(snapshot.options);

  const analysis: ExplainAnalysisSummary = {
    test_id: "independent_ttest",
    dependent_var: res.analysis.dependent_var,
    grouping_var: res.analysis.grouping_var,
    group_order: [...res.analysis.group_order],
    n_used: res.analysis.n_used,
    n_missing: res.analysis.n_missing,
    groups: res.descriptives.map((g) => ({
      name: g.name,
      n: g.n,
      mean: g.mean,
      sd: g.sd,
      median: g.median,
    })),
    options_enabled: optionsEnabled,
  };

  const diagnostics: ExplainDiagnosticsSummary = {
    levene_p: res.diagnostics.levene_p,
    equal_variance_violated: res.diagnostics.equal_variance_violated,
    shapiro_p_min: res.diagnostics.shapiro_p_min,
    normality_violated: res.diagnostics.normality_violated,
    recommended_test: res.diagnostics.recommended_test,
  };

  const studentRow = res.ttest_rows.find((row) => row.test_key === "student");
  const welchRow = res.ttest_rows.find((row) => row.test_key === "welch");
  const mwRow = res.ttest_rows.find((row) => row.test_key === "mann_whitney");

  const resultsSummary: ExplainResultsSummary = {
    student_t: studentRow?.statistic ?? null,
    student_df: studentRow?.df ?? null,
    student_p: studentRow?.p_value ?? null,
    welch_t: welchRow?.statistic ?? null,
    welch_df: welchRow?.df ?? null,
    welch_p: welchRow?.p_value ?? null,
    cohens_d: studentRow?.cohens_d ?? welchRow?.cohens_d ?? null,
    mann_whitney_u: mwRow?.statistic ?? null,
    mann_whitney_p: mwRow?.p_value ?? null,
    mann_whitney_hl_diff: mwRow?.mean_diff ?? null,
    mann_whitney_ci_low: mwRow?.ci_low ?? null,
    mann_whitney_ci_high: mwRow?.ci_high ?? null,
    rank_biserial_r: mwRow?.rank_biserial_r ?? null,
  };

  payload.analysis = analysis;
  payload.diagnostics = diagnostics;
  payload.results_summary = resultsSummary;

  return payload;
}
