import { PanelLeftClose } from "lucide-react";
import {
  type CSSProperties,
  type MouseEvent,
  useEffect,
  useRef,
  useState,
} from "react";
import { AnalysisRibbon } from "./components/AnalysisRibbon";
import { AnovaOptionsPanel } from "./components/AnovaOptionsPanel";
import { AnovaPane } from "./components/AnovaPane";
import { CorrelationMatrixPane } from "./components/CorrelationMatrixPane";
import { ChiSquareOptionsPanel } from "./components/ChiSquareOptionsPanel";
import { ChiSquarePane } from "./components/ChiSquarePane";
import { CorrelationOptionsPanel } from "./components/CorrelationOptionsPanel";
import { DatasetPanel } from "./components/DatasetPanel";
import { DescriptivesOptionsPanel } from "./components/DescriptivesOptionsPanel";
import { DescriptivesPane } from "./components/DescriptivesPane";
import { DeveloperSettingsModal } from "./components/DeveloperSettingsModal";
import { ExplainBubble } from "./components/ExplainBubble";
import { LandingPage } from "./components/LandingPage";
import { PairedTTestOptionsPanel } from "./components/PairedTTestOptionsPanel";
import { PairedTTestPane } from "./components/PairedTTestPane";
import { OneSampleTTestOptionsPanel } from "./components/OneSampleTTestOptionsPanel";
import { OneSampleTTestPane } from "./components/OneSampleTTestPane";
import { ResultsPane } from "./components/ResultsPane";
import { SettingsModal } from "./components/SettingsModal";
import { SplitPaneDivider } from "./components/SplitPaneDivider";
import { TTestOptionsPanel } from "./components/TTestOptionsPanel";
import { TopBar } from "./components/TopBar";
import {
  assembleExplainPayload,
  resolveExplainTargetFromOrigin,
} from "./explain/contextAssembler";
import { useExplainStore } from "./store/explainStore";
import { useT } from "./i18n";
import {
  MAX_SIDEBAR_WIDTH,
  MIN_SIDEBAR_WIDTH,
  useLayoutStore,
} from "./store/layoutStore";
import { useUiPrefsStore } from "./store/uiPrefsStore";
import { useWorkspaceStore } from "./store/workspaceStore";

export interface AppProps {
  initialEntered?: boolean;
}

export function App({ initialEntered = false }: AppProps) {
  const { t } = useT();
  const initialize = useWorkspaceStore((s) => s.initialize);
  const openSettings = useWorkspaceStore((s) => s.openSettings);
  const openDevSettings = useWorkspaceStore((s) => s.openDevSettings);
  const activeAnalysis = useWorkspaceStore((s) => s.activeAnalysis);
  const applyUiPrefs = useUiPrefsStore((s) => s.applyToDocument);
  const sidebarWidth = useLayoutStore((s) => s.sidebarWidth);
  const sidebarCollapsed = useLayoutStore((s) => s.sidebarCollapsed);
  const setSidebarWidth = useLayoutStore((s) => s.setSidebarWidth);
  const setSidebarCollapsed = useLayoutStore((s) => s.setSidebarCollapsed);
  const resetSidebarWidth = useLayoutStore((s) => s.resetSidebarWidth);
  const [hasEnteredApp, setHasEnteredApp] = useState(initialEntered);
  const [modifierHeld, setModifierHeld] = useState(false);
  const mainRef = useRef<HTMLElement | null>(null);
  const sidebarRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    applyUiPrefs();
  }, [applyUiPrefs]);

  useEffect(() => {
    if (!hasEnteredApp) {
      return;
    }
    void initialize();
  }, [hasEnteredApp, initialize]);

  useEffect(() => {
    const syncDevHash = () => {
      if (window.location.hash.toLowerCase() === "#dev") {
        void openDevSettings();
      }
    };
    syncDevHash();

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Control" || event.key === "Meta") {
        setModifierHeld(true);
      }
      if (
        (event.ctrlKey || event.metaKey) &&
        event.shiftKey &&
        event.key.toLowerCase() === "d"
      ) {
        event.preventDefault();
        void openDevSettings();
      }
    };

    const handleKeyUp = (event: KeyboardEvent) => {
      if (event.key === "Control" || event.key === "Meta") {
        setModifierHeld(event.ctrlKey || event.metaKey);
      }
    };

    const handleBlur = () => setModifierHeld(false);

    window.addEventListener("keydown", handleKeyDown);
    window.addEventListener("keyup", handleKeyUp);
    window.addEventListener("blur", handleBlur);
    window.addEventListener("hashchange", syncDevHash);

    return () => {
      window.removeEventListener("keydown", handleKeyDown);
      window.removeEventListener("keyup", handleKeyUp);
      window.removeEventListener("blur", handleBlur);
      window.removeEventListener("hashchange", syncDevHash);
    };
  }, [openDevSettings]);

  const handleExplainClickCapture = (event: MouseEvent<HTMLElement>) => {
    if (!(event.ctrlKey || event.metaKey)) {
      return;
    }

    const origin = event.target instanceof Element ? event.target : null;
    if (!origin) {
      return;
    }

    const resolved = resolveExplainTargetFromOrigin(origin);
    if (!resolved) {
      return;
    }

    event.preventDefault();
    event.stopPropagation();

    const wsState = useWorkspaceStore.getState();
    const payload = assembleExplainPayload(
      resolved.target,
      {
        activeDatasetId: wsState.activeDatasetId,
        result: wsState.result,
        options: wsState.options,
        activeAnalysis: wsState.activeAnalysis,
        descriptivesResult: wsState.descriptivesResult,
        anovaResult: wsState.anovaResult,
        pairedResult: wsState.pairedResult,
        oneSampleResult: wsState.oneSampleResult,
        correlationResult: wsState.correlationResult,
        chiSquareResult: wsState.chiSquareResult,
      },
      {
        language: useUiPrefsStore.getState().language,
        audioEnabled: false,
        comprehensionTier: "initial",
        refinementDirection: "none",
        revisionStep: 0,
        focusVariable: resolved.variable,
        focusPair: resolved.focusPair,
      },
    );
    useExplainStore.getState().openAndExplain(payload, resolved.anchor);
  };

  const handleToggleSidebar = () => {
    if (!sidebarCollapsed) {
      const anchor = useExplainStore.getState().anchorElement;
      if (anchor?.closest('[data-testid="control-sidebar"]')) {
        useExplainStore.getState().closeBubble();
      }
    }
    setSidebarCollapsed(!sidebarCollapsed);
  };

  if (!hasEnteredApp) {
    return (
      <>
        <LandingPage
          onTry={() => setHasEnteredApp(true)}
          onOpenSettings={openSettings}
        />
        <SettingsModal />
        <DeveloperSettingsModal />
      </>
    );
  }

  return (
    <div
      data-explain-modifier={modifierHeld ? "true" : "false"}
      onClickCapture={handleExplainClickCapture}
      style={{
        backgroundColor: "var(--bg-canvas)",
        color: "var(--ink-primary)",
      }}
      className="min-h-screen transition-colors duration-150 lg:flex lg:h-screen lg:flex-col lg:overflow-hidden"
    >
      <TopBar
        onGoHome={() => {
          useExplainStore.getState().closeBubble();
          setHasEnteredApp(false);
        }}
      />

      <AnalysisRibbon
        sidebarCollapsed={sidebarCollapsed}
        onToggleSidebar={handleToggleSidebar}
      />

      <main
        ref={mainRef}
        style={{ "--sidebar-width": `${sidebarWidth}px` } as CSSProperties}
        className="flex min-h-0 flex-1 flex-col lg:flex-row lg:overflow-hidden"
      >
        {!sidebarCollapsed && (
          <aside
            id="workspace-control-sidebar"
            ref={sidebarRef}
            data-testid="control-sidebar"
            data-scroll-pane="controls"
            aria-label={t("ws.controlsAria")}
            style={{
              background: "var(--bg-sidebar-gradient)",
              borderColor: "var(--accent-indigo)",
            }}
            className="sidebar-scroll w-full space-y-4 border-b p-4 lg:h-full lg:w-[clamp(300px,var(--sidebar-width,410px),calc(100%_-_368px))] lg:shrink-0 lg:overflow-y-auto lg:overscroll-contain lg:border-b-0 lg:p-5"
          >
            <div
              style={{
                backgroundColor: "var(--accent-indigo)",
                color: "var(--accent-fg)",
              }}
              className="flex items-center justify-between gap-2 rounded-lg px-3 py-2"
            >
              <span className="truncate text-[11px] font-semibold tracking-wider uppercase">
                {t("ws.controlsTitle")}
              </span>
              <div className="flex shrink-0 items-center gap-1.5">
                <span
                  style={{
                    backgroundColor: "var(--accent-soft)",
                    color: "var(--accent-soft-ink)",
                  }}
                  className="rounded-full px-2 py-0.5 text-[10px] font-semibold"
                >
                  {t("ws.workspace")}
                </span>
                <button
                  type="button"
                  data-testid="sidebar-collapse-button"
                  data-explain-id="workspace.controls.collapse"
                  data-explain-kind="option_control"
                  data-explain-label={t("ws.collapseControls")}
                  data-explain-parent={t("ws.workspaceControls")}
                  aria-label={t("ws.collapseControls")}
                  title={t("ws.collapseControls")}
                  onClick={(event) => {
                    if (!event.ctrlKey && !event.metaKey) {
                      handleToggleSidebar();
                    }
                  }}
                  className="inline-flex h-6 w-6 items-center justify-center rounded-md opacity-90 transition hover:bg-white/15 hover:opacity-100"
                >
                  <PanelLeftClose className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>

            <DatasetPanel />
            {activeAnalysis === "descriptives" ? (
              <DescriptivesOptionsPanel />
            ) : activeAnalysis === "one_way_anova" ? (
              <AnovaOptionsPanel />
            ) : activeAnalysis === "paired_ttest" ? (
              <PairedTTestOptionsPanel />
            ) : activeAnalysis === "one_sample_ttest" ? (
              <OneSampleTTestOptionsPanel />
            ) : activeAnalysis === "correlation_matrix" ? (
              <CorrelationOptionsPanel />
            ) : activeAnalysis === "chi_square" ? (
              <ChiSquareOptionsPanel />
            ) : (
              <TTestOptionsPanel />
            )}
          </aside>
        )}

        {!sidebarCollapsed && (
          <SplitPaneDivider
            width={sidebarWidth}
            minWidth={MIN_SIDEBAR_WIDTH}
            maxWidth={MAX_SIDEBAR_WIDTH}
            getContainerWidth={() =>
              mainRef.current?.getBoundingClientRect().width
            }
            getRenderedSidebarWidth={() =>
              sidebarRef.current?.getBoundingClientRect().width
            }
            onResize={setSidebarWidth}
            onReset={resetSidebarWidth}
          />
        )}

        <section
          data-testid="results-document"
          data-scroll-pane="document"
          aria-label={t("ws.resultsAria")}
          style={{
            backgroundColor: "var(--bg-document)",
          }}
          className="document-scroll min-w-0 flex-1 px-6 py-6 sm:px-10 sm:py-8 lg:h-full lg:overflow-y-auto lg:overscroll-contain"
        >
          <div
            className={
              sidebarCollapsed
                ? "mx-auto w-full max-w-[1200px]"
                : "mx-auto w-full max-w-[920px]"
            }
          >
            {activeAnalysis === "descriptives" ? (
              <DescriptivesPane />
            ) : activeAnalysis === "one_way_anova" ? (
              <AnovaPane />
            ) : activeAnalysis === "paired_ttest" ? (
              <PairedTTestPane />
            ) : activeAnalysis === "one_sample_ttest" ? (
              <OneSampleTTestPane />
            ) : activeAnalysis === "correlation_matrix" ? (
              <CorrelationMatrixPane />
            ) : activeAnalysis === "chi_square" ? (
              <ChiSquarePane />
            ) : (
              <ResultsPane />
            )}
          </div>
        </section>
      </main>

      <ExplainBubble />
      <SettingsModal />
      <DeveloperSettingsModal />
    </div>
  );
}

export default App;
