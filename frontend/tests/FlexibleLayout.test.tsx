import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { App } from "../src/App";
import type { ExplainTransport } from "../src/api/explainSocket";
import { setExplainTransportForTests, useExplainStore } from "../src/store/explainStore";
import {
  DEFAULT_SIDEBAR_WIDTH,
  LAYOUT_STORAGE_KEY,
  MAX_SIDEBAR_WIDTH,
  MIN_SIDEBAR_WIDTH,
  clampSidebarWidth,
  useLayoutStore,
} from "../src/store/layoutStore";
import { UI_PREFS_STORAGE_KEY, useUiPrefsStore } from "../src/store/uiPrefsStore";
import { DEFAULT_DESCRIPTIVES_OPTIONS, useWorkspaceStore } from "../src/store/workspaceStore";
import type { ColumnInfo, DescriptivesResponse, PreviewRow } from "../src/types/api";
import type { ExplainContextPayload } from "../src/types/explain";

const SAMPLE_COLUMNS: ColumnInfo[] = [
  {
    name: "study_method",
    kind: "categorical",
    measure_type: "nominal",
    label: null,
    value_labels: {},
    unique_count: 2,
    missing_count: 0,
  },
  {
    name: "exam_score",
    kind: "numeric",
    measure_type: "continuous",
    label: null,
    value_labels: {},
    unique_count: 4,
    missing_count: 0,
  },
];

const SAMPLE_ROWS: PreviewRow[] = [
  { study_method: "Spaced", exam_score: 82 },
  { study_method: "Spaced", exam_score: 86 },
  { study_method: "Crammed", exam_score: 70 },
  { study_method: "Crammed", exam_score: 74 },
];

function makeDescriptives(mean = 78): DescriptivesResponse {
  return {
    analysis: {
      dataset_id: "study_scores",
      dataset_name: "study_scores.csv",
      variables: ["exam_score"],
      split_by: "study_method",
      group_order: ["Crammed", "Spaced"],
      n_total: 4,
      n_ungrouped: 0,
      options: { ...DEFAULT_DESCRIPTIVES_OPTIONS },
    },
    rows: [
      {
        variable: "exam_score",
        group: "Crammed",
        n: 2,
        missing: 0,
        mean: 72,
        median: 72,
        sd: 2.83,
        se: 2,
        minimum: 70,
        maximum: 74,
        q1: 71,
        q3: 73,
        iqr: 2,
        shapiro_w: null,
        shapiro_p: null,
        shapiro_violated: null,
      },
      {
        variable: "exam_score",
        group: "Spaced",
        n: 2,
        missing: 0,
        mean,
        median: mean - 0.5,
        sd: 2.83,
        se: 2,
        minimum: mean - 2,
        maximum: mean + 2,
        q1: mean - 1,
        q3: mean + 1,
        iqr: 2,
        shapiro_w: null,
        shapiro_p: null,
        shapiro_violated: null,
      },
    ],
    boxplots: null,
    python_syntax: "# syntax\n",
    compute_ms: 1.0,
  };
}

function seedAppState(): void {
  useWorkspaceStore.setState({
    datasets: [
      {
        id: "study_scores",
        name: "study_scores.csv",
        row_count: SAMPLE_ROWS.length,
        columns: SAMPLE_COLUMNS,
      },
    ],
    activeDatasetId: "study_scores",
    columns: SAMPLE_COLUMNS,
    previewRows: SAMPLE_ROWS,
    activeAnalysis: "descriptives",
    dependentVar: "exam_score",
    groupingVar: "study_method",
    descriptivesVariables: ["exam_score"],
    descriptivesSplitBy: "study_method",
    descriptivesResult: makeDescriptives(84),
  });
}

function dispatchWindowPointer(type: "pointermove" | "pointerup", clientX: number): void {
  const evt = new MouseEvent(type, { clientX, bubbles: true, cancelable: true });
  window.dispatchEvent(evt);
}

function dispatchPointerDown(
  target: HTMLElement,
  clientX: number,
  options: { button?: number; ctrlKey?: boolean } = {},
): void {
  const evt = new MouseEvent("pointerdown", {
    button: options.button ?? 0,
    clientX,
    ctrlKey: options.ctrlKey ?? false,
    bubbles: true,
    cancelable: true,
  });
  act(() => {
    target.dispatchEvent(evt);
  });
}

describe("Slice 3.1 Flexible Split-Pane Workspace Layout", () => {
  let sentExplains: ExplainContextPayload[];

  beforeEach(() => {
    useWorkspaceStore.getState().resetForTests();
    useExplainStore.getState().resetForTests();
    useUiPrefsStore.getState().resetForTests();
    useLayoutStore.getState().resetForTests();

    sentExplains = [];
    const mockTransport: ExplainTransport = {
      sendExplain: (payload) => sentExplains.push(payload),
      sendCancel: vi.fn(),
      disconnect: vi.fn(),
    };
    setExplainTransportForTests(mockTransport);
    vi.spyOn(useWorkspaceStore.getState(), "initialize").mockResolvedValue();
    vi.spyOn(useWorkspaceStore.getState(), "runAnalysis").mockResolvedValue();
    vi.spyOn(useWorkspaceStore.getState(), "runDescriptivesAnalysis").mockResolvedValue();
    seedAppState();
  });

  afterEach(() => {
    setExplainTransportForTests(null);
    vi.restoreAllMocks();
  });

  it("resizes via divider drag and keyboard, clamps to min/max and narrow viewports, and resets on double-click or Enter", () => {
    expect(clampSidebarWidth(180)).toBe(MIN_SIDEBAR_WIDTH);
    expect(clampSidebarWidth(900)).toBe(MAX_SIDEBAR_WIDTH);
    expect(clampSidebarWidth(650, 800)).toBe(432);
    expect(clampSidebarWidth(680, 1024)).toBe(656);
    expect(clampSidebarWidth(500, 580)).toBe(MIN_SIDEBAR_WIDTH);
    expect(clampSidebarWidth(Number.NaN)).toBe(DEFAULT_SIDEBAR_WIDTH);

    const setItemSpy = vi.spyOn(Storage.prototype, "setItem");

    const { unmount } = render(<App initialEntered />);

    const mainEl = document.querySelector("main")!;
    const sidebarEl = screen.getByTestId("control-sidebar");
    const divider = screen.getByTestId("workspace-divider");

    vi.spyOn(mainEl, "getBoundingClientRect").mockReturnValue({
      width: 1200,
      height: 800,
      top: 0,
      left: 0,
      right: 1200,
      bottom: 800,
      x: 0,
      y: 0,
      toJSON: () => ({}),
    });
    vi.spyOn(sidebarEl, "getBoundingClientRect").mockReturnValue({
      width: 410,
      height: 800,
      top: 0,
      left: 0,
      right: 410,
      bottom: 800,
      x: 0,
      y: 0,
      toJSON: () => ({}),
    });

    dispatchPointerDown(divider, 410, { ctrlKey: true });
    expect(divider.getAttribute("data-dragging")).toBe("false");

    dispatchPointerDown(divider, 410);
    expect(divider.getAttribute("data-dragging")).toBe("true");
    expect(document.body.style.cursor).toBe("col-resize");

    act(() => {
      dispatchWindowPointer("pointermove", 550);
    });
    expect(useLayoutStore.getState().sidebarWidth).toBe(550);
    expect(divider.getAttribute("aria-valuenow")).toBe("550");
    expect(mainEl.style.getPropertyValue("--sidebar-width")).toBe("550px");

    act(() => {
      dispatchWindowPointer("pointermove", 950);
    });
    expect(useLayoutStore.getState().sidebarWidth).toBe(MAX_SIDEBAR_WIDTH);
    const writesAtMax = setItemSpy.mock.calls.length;
    act(() => {
      dispatchWindowPointer("pointermove", 980);
    });
    expect(setItemSpy).toHaveBeenCalledTimes(writesAtMax);

    act(() => {
      dispatchWindowPointer("pointermove", 50);
    });
    expect(useLayoutStore.getState().sidebarWidth).toBe(MIN_SIDEBAR_WIDTH);
    const writesAtMin = setItemSpy.mock.calls.length;
    act(() => {
      dispatchWindowPointer("pointermove", 20);
    });
    expect(setItemSpy).toHaveBeenCalledTimes(writesAtMin);

    act(() => {
      dispatchWindowPointer("pointerup", 50);
    });
    expect(divider.getAttribute("data-dragging")).toBe("false");
    expect(document.body.style.cursor).toBe("");

    fireEvent.keyDown(divider, { key: "ArrowRight" });
    expect(useLayoutStore.getState().sidebarWidth).toBe(316);
    fireEvent.keyDown(divider, { key: "ArrowRight", shiftKey: true });
    expect(useLayoutStore.getState().sidebarWidth).toBe(364);
    fireEvent.keyDown(divider, { key: "End" });
    expect(useLayoutStore.getState().sidebarWidth).toBe(MAX_SIDEBAR_WIDTH);
    fireEvent.keyDown(divider, { key: "Home" });
    expect(useLayoutStore.getState().sidebarWidth).toBe(MIN_SIDEBAR_WIDTH);
    fireEvent.keyDown(divider, { key: "Enter" });
    expect(useLayoutStore.getState().sidebarWidth).toBe(DEFAULT_SIDEBAR_WIDTH);

    fireEvent.keyDown(divider, { key: "ArrowRight", shiftKey: true });
    expect(useLayoutStore.getState().sidebarWidth).toBe(458);
    fireEvent.doubleClick(divider);
    expect(useLayoutStore.getState().sidebarWidth).toBe(DEFAULT_SIDEBAR_WIDTH);

    dispatchPointerDown(divider, 410);
    unmount();
    expect(document.body.style.cursor).toBe("");
    expect(document.body.style.userSelect).toBe("");
  });

  it("collapses and expands controls while preserving results space and cleaning only sidebar-anchored explain bubbles", () => {
    useLayoutStore.getState().setSidebarWidth(540);
    render(<App initialEntered />);

    const resultsDoc = screen.getByTestId("results-document");
    const collapseBtn = screen.getByTestId("sidebar-collapse-button");
    const toggleBtn = screen.getByTestId("sidebar-toggle-button");

    fireEvent.click(collapseBtn, { ctrlKey: true });
    expect(useLayoutStore.getState().sidebarCollapsed).toBe(false);
    expect(sentExplains).toHaveLength(1);
    expect(sentExplains[0]?.target.id).toBe("workspace.controls.collapse");

    fireEvent.click(toggleBtn, { metaKey: true });
    expect(useLayoutStore.getState().sidebarCollapsed).toBe(false);
    expect(sentExplains).toHaveLength(2);
    expect(sentExplains[1]?.target.id).toBe("ui.text.hide_controls");

    const datasetLabel = screen.getByText("Dataset");
    fireEvent.click(datasetLabel, { ctrlKey: true });
    expect(useExplainStore.getState().isOpen).toBe(true);

    fireEvent.click(collapseBtn);
    expect(screen.queryByTestId("control-sidebar")).toBeNull();
    expect(screen.queryByTestId("workspace-divider")).toBeNull();
    expect(useExplainStore.getState().isOpen).toBe(false);
    expect(screen.getByTestId("sidebar-toggle-button")).toHaveTextContent("Show Controls");
    expect(resultsDoc.firstElementChild?.className).toContain("max-w-[1200px]");

    fireEvent.click(screen.getByTestId("sidebar-toggle-button"), { ctrlKey: true });
    expect(useLayoutStore.getState().sidebarCollapsed).toBe(true);
    expect(sentExplains).toHaveLength(4);
    expect(sentExplains[3]?.target.id).toBe("ui.text.show_controls");

    const table = screen.getByTestId("descriptives-table");
    const statCell = within(table).getByText("84.00");
    fireEvent.click(statCell, { ctrlKey: true });
    expect(useExplainStore.getState().isOpen).toBe(true);

    fireEvent.click(screen.getByTestId("sidebar-toggle-button"));
    expect(screen.getByTestId("control-sidebar")).toBeInTheDocument();
    expect(screen.getByTestId("workspace-divider")).toBeInTheDocument();
    expect(useLayoutStore.getState().sidebarWidth).toBe(540);
    expect(useExplainStore.getState().isOpen).toBe(true);
    expect(resultsDoc.firstElementChild?.className).toContain("max-w-[920px]");
  });

  it("persists width and collapse state across simulated reload cleanly and tolerates corrupt storage", () => {
    const firstRender = render(<App initialEntered />);
    act(() => {
      useLayoutStore.getState().setSidebarWidth(520);
      useLayoutStore.getState().setSidebarCollapsed(true);
    });

    const saved = JSON.parse(window.localStorage.getItem(LAYOUT_STORAGE_KEY) ?? "{}");
    expect(saved).toEqual({ sidebarWidth: 520, sidebarCollapsed: true });
    expect(window.localStorage.getItem(UI_PREFS_STORAGE_KEY)).toBeNull();

    firstRender.unmount();
    act(() => {
      useLayoutStore.setState({ sidebarWidth: 999, sidebarCollapsed: false });
      useLayoutStore.getState().hydrateFromStorage();
    });

    const reloaded = render(<App initialEntered />);
    expect(useLayoutStore.getState().sidebarWidth).toBe(520);
    expect(useLayoutStore.getState().sidebarCollapsed).toBe(true);
    expect(screen.queryByTestId("control-sidebar")).toBeNull();
    expect(screen.getByTestId("sidebar-toggle-button")).toHaveTextContent("Show Controls");

    fireEvent.click(screen.getByTestId("sidebar-toggle-button"));
    expect(screen.getByTestId("workspace-divider").getAttribute("aria-valuenow")).toBe("520");
    reloaded.unmount();

    window.localStorage.setItem(LAYOUT_STORAGE_KEY, "{not-valid-json");
    act(() => {
      useLayoutStore.getState().hydrateFromStorage();
    });
    expect(useLayoutStore.getState().sidebarWidth).toBe(DEFAULT_SIDEBAR_WIDTH);
    expect(useLayoutStore.getState().sidebarCollapsed).toBe(false);
  });

  it("keeps Ctrl+Click explain, spreadsheet cell editing, and VariableEditor working across narrow and wide widths", async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = typeof input === "string" ? input : input instanceof Request ? input.url : "";
      if (url.includes("/cells")) {
        return new Response(
          JSON.stringify({
            dataset: {
              id: "study_scores",
              name: "study_scores.csv",
              row_count: 4,
              columns: SAMPLE_COLUMNS,
            },
            updated_rows: { "0": { study_method: "Spaced", exam_score: 91 } },
            compute_ms: 0.4,
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      return new Response(JSON.stringify(makeDescriptives(91)), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    });

    useLayoutStore.getState().setSidebarWidth(MIN_SIDEBAR_WIDTH);
    render(<App initialEntered />);

    fireEvent.click(screen.getByTestId("cell-0-exam_score"));
    const input = screen.getByTestId("cell-input-0-exam_score");
    fireEvent.change(input, { target: { value: "91" } });
    fireEvent.keyDown(input, { key: "Enter" });
    await waitFor(() => expect(screen.getByTestId("cell-0-exam_score")).toHaveTextContent("91"));

    act(() => {
      useLayoutStore.getState().setSidebarWidth(MAX_SIDEBAR_WIDTH);
    });
    fireEvent.click(screen.getByTestId("column-header-exam_score"));
    expect(screen.getByTestId("variable-editor")).toBeInTheDocument();
    fireEvent.click(screen.getByTestId("variable-cancel-btn"));
    expect(screen.queryByTestId("variable-editor")).toBeNull();

    const statCell = within(screen.getByTestId("descriptives-table")).getByText("84.00");
    fireEvent.click(statCell, { ctrlKey: true });
    expect(sentExplains).toHaveLength(1);
    expect(sentExplains[0]?.target.id).toBe("descriptives.stat.mean");

    fireEvent.click(screen.getByTestId("sidebar-toggle-button"));
    expect(screen.queryByTestId("control-sidebar")).toBeNull();
    const minCell = within(screen.getByTestId("descriptives-table")).getByText("70.00");
    fireEvent.click(minCell, { metaKey: true });
    expect(sentExplains).toHaveLength(2);
    expect(sentExplains[1]?.target.id).toBe("descriptives.stat.min");
  });
});
