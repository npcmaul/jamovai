import { type MouseEvent, useEffect, useState } from "react";
import { AnalysisRibbon } from "./components/AnalysisRibbon";
import { DatasetPanel } from "./components/DatasetPanel";
import { DescriptivesOptionsPanel } from "./components/DescriptivesOptionsPanel";
import { DescriptivesPane } from "./components/DescriptivesPane";
import { DeveloperSettingsModal } from "./components/DeveloperSettingsModal";
import { ExplainBubble } from "./components/ExplainBubble";
import { LandingPage } from "./components/LandingPage";
import { ResultsPane } from "./components/ResultsPane";
import { SettingsModal } from "./components/SettingsModal";
import { TTestOptionsPanel } from "./components/TTestOptionsPanel";
import { TopBar } from "./components/TopBar";
import {
  assembleExplainPayload,
  resolveExplainTargetFromOrigin,
} from "./explain/contextAssembler";
import { useExplainStore } from "./store/explainStore";
import { useUiPrefsStore } from "./store/uiPrefsStore";
import { useWorkspaceStore } from "./store/workspaceStore";

export interface AppProps {
  initialEntered?: boolean;
}

export function App({ initialEntered = false }: AppProps) {
  const initialize = useWorkspaceStore((s) => s.initialize);
  const openSettings = useWorkspaceStore((s) => s.openSettings);
  const openDevSettings = useWorkspaceStore((s) => s.openDevSettings);
  const activeAnalysis = useWorkspaceStore((s) => s.activeAnalysis);
  const applyUiPrefs = useUiPrefsStore((s) => s.applyToDocument);
  const [hasEnteredApp, setHasEnteredApp] = useState(initialEntered);
  const [modifierHeld, setModifierHeld] = useState(false);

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
      if ((event.ctrlKey || event.metaKey) && event.shiftKey && event.key.toLowerCase() === "d") {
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
      },
      {
        audioEnabled: false,
        comprehensionTier: "initial",
        refinementDirection: "none",
        revisionStep: 0,
        focusVariable: resolved.variable,
      },
    );
    useExplainStore.getState().openAndExplain(payload, resolved.anchor);
  };

  if (!hasEnteredApp) {
    return (
      <>
        <LandingPage onTry={() => setHasEnteredApp(true)} onOpenSettings={openSettings} />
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

      <AnalysisRibbon />

      {/* Explicit Jamovi Two-Zone Split with Independent Left/Right Scroll */}
      <main className="grid min-h-0 flex-1 grid-cols-1 lg:grid-cols-[410px_minmax(0,1fr)] lg:overflow-hidden">
        <aside
          data-testid="control-sidebar"
          data-scroll-pane="controls"
          aria-label="Dataset and analysis controls"
          style={{
            background: "var(--bg-sidebar-gradient)",
            borderColor: "var(--accent-indigo)",
          }}
          className="sidebar-scroll space-y-4 border-b p-4 lg:h-full lg:overflow-y-auto lg:overscroll-contain lg:border-r-2 lg:border-b-0 lg:p-5"
        >
          <div
            style={{
              backgroundColor: "var(--accent-indigo)",
              color: "var(--accent-fg)",
            }}
            className="flex items-center justify-between rounded-lg px-3 py-2"
          >
            <span className="text-[11px] font-semibold tracking-wider uppercase">
              Data &amp; Analysis Controls
            </span>
            <span
              style={{
                backgroundColor: "var(--accent-soft)",
                color: "var(--accent-soft-ink)",
              }}
              className="rounded-full px-2 py-0.5 text-[10px] font-semibold"
            >
              Workspace
            </span>
          </div>

          <DatasetPanel />
          {activeAnalysis === "descriptives" ? (
            <DescriptivesOptionsPanel />
          ) : (
            <TTestOptionsPanel />
          )}
        </aside>

        <section
          data-testid="results-document"
          data-scroll-pane="document"
          aria-label="Statistical results"
          style={{
            backgroundColor: "var(--bg-document)",
          }}
          className="document-scroll min-w-0 px-6 py-6 sm:px-10 sm:py-8 lg:h-full lg:overflow-y-auto lg:overscroll-contain"
        >
          <div className="mx-auto max-w-[920px]">
            {activeAnalysis === "descriptives" ? <DescriptivesPane /> : <ResultsPane />}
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
