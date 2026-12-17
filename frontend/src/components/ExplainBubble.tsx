import {
  FloatingArrow,
  FloatingPortal,
  arrow,
  autoUpdate,
  flip,
  offset,
  shift,
  useDismiss,
  useFloating,
  useInteractions,
} from "@floating-ui/react";
import { Loader2, Volume2, VolumeX, X } from "lucide-react";
import { useEffect, useRef } from "react";
import { type TranslationKey, useT } from "../i18n";
import { useExplainStore } from "../store/explainStore";
import type { ComprehensionTier, RefinementDirection } from "../types/explain";

const COMPREHENSION_OPTIONS: {
  tier: Exclude<ComprehensionTier, "initial">;
  labelKey: TranslationKey;
}[] = [
  { tier: "understand", labelKey: "explain.understand" },
  { tier: "partial", labelKey: "explain.partial" },
  { tier: "confused", labelKey: "explain.confused" },
];

const EXPLAIN_AGAIN_OPTIONS: {
  direction: Exclude<RefinementDirection, "none">;
  labelKey: TranslationKey;
}[] = [
  { direction: "simpler", labelKey: "explain.simpler" },
  { direction: "technical", labelKey: "explain.technical" },
];

function resolveLevelBadge(
  tier: ComprehensionTier,
  direction: RefinementDirection,
  revisionStep: number,
): { labelKey: TranslationKey; isSimple: boolean } | null {
  if (tier === "initial" && direction === "none" && revisionStep === 0) {
    return null;
  }
  if (tier === "confused" && (direction === "simpler" || revisionStep >= 2)) {
    return { labelKey: "explain.badge.eli5", isSimple: true };
  }
  if (tier === "confused" || (tier === "partial" && direction === "simpler")) {
    return { labelKey: "explain.badge.plain", isSimple: true };
  }
  if (tier === "partial" && direction !== "technical") {
    return { labelKey: "explain.badge.guided", isSimple: false };
  }
  return { labelKey: "explain.badge.technical", isSimple: false };
}

export function ExplainBubble() {
  const { language, t } = useT();
  const isOpen = useExplainStore((s) => s.isOpen);
  const status = useExplainStore((s) => s.status);
  const source = useExplainStore((s) => s.source);
  const activeTarget = useExplainStore((s) => s.activeTarget);
  const anchorElement = useExplainStore((s) => s.anchorElement);
  const anchorRect = useExplainStore((s) => s.anchorRect);
  const comprehensionTier = useExplainStore((s) => s.comprehensionTier);
  const hasSelectedComprehension = useExplainStore((s) => s.hasSelectedComprehension);
  const refinementDirection = useExplainStore((s) => s.refinementDirection);
  const revisionStep = useExplainStore((s) => s.revisionStep);
  const streamText = useExplainStore((s) => s.streamText);
  const errorMessage = useExplainStore((s) => s.errorMessage);
  const bubbleVoiceEnabled = useExplainStore((s) => s.bubbleVoiceEnabled);
  const isSpeaking = useExplainStore((s) => s.isSpeaking);
  const audioNotice = useExplainStore((s) => s.audioNotice);
  const toggleBubbleVoice = useExplainStore((s) => s.toggleBubbleVoice);
  const refineExplanation = useExplainStore((s) => s.refineExplanation);
  const explainAgain = useExplainStore((s) => s.explainAgain);
  const closeBubble = useExplainStore((s) => s.closeBubble);

  const arrowRef = useRef<SVGSVGElement | null>(null);

  const { refs, floatingStyles, context } = useFloating({
    open: isOpen,
    onOpenChange: (nextOpen) => {
      if (!nextOpen) {
        closeBubble();
      }
    },
    placement: "bottom-start",
    middleware: [
      offset(12),
      flip({ padding: 12 }),
      shift({ padding: 12 }),
      arrow({ element: arrowRef, padding: 14 }),
    ],
    whileElementsMounted: autoUpdate,
  });

  useEffect(() => {
    if (!isOpen) {
      refs.setReference(null);
      return;
    }
    if (anchorElement && anchorElement.isConnected) {
      refs.setReference(anchorElement);
      return;
    }
    if (anchorRect) {
      refs.setReference({
        getBoundingClientRect: () => anchorRect,
      });
    }
  }, [isOpen, anchorElement, anchorRect, refs]);

  const dismiss = useDismiss(context, {
    escapeKey: true,
    outsidePress: (event) =>
      !(event.ctrlKey || event.metaKey) &&
      !(
        event.target instanceof Element &&
        event.target.closest('[data-testid="language-toggle"]')
      ),
  });
  const { getFloatingProps } = useInteractions([dismiss]);

  if (!isOpen) {
    return null;
  }

  const isStreaming = status === "streaming";
  const hasText = streamText.trim().length > 0;
  const levelBadge =
    hasSelectedComprehension || comprehensionTier !== "initial"
      ? resolveLevelBadge(comprehensionTier, refinementDirection, revisionStep)
      : null;

  return (
    <FloatingPortal id="explain-bubble-root">
      <div
        ref={refs.setFloating}
        style={{
          ...floatingStyles,
          backgroundColor: "var(--bubble-bg)",
          borderColor: "var(--bubble-border)",
          boxShadow: "var(--bubble-shadow)",
          color: "var(--ink-primary)",
        }}
        {...getFloatingProps()}
        role="dialog"
        aria-modal="false"
        aria-label={activeTarget ? `${t("explain.forPrefix")}${activeTarget.label}` : t("explain.title")}
        data-testid="explain-bubble"
        className="z-50 w-[min(24rem,calc(100vw-24px))] rounded-2xl border backdrop-blur-md"
      >
        <FloatingArrow
          ref={arrowRef}
          context={context}
          width={14}
          height={7}
          tipRadius={2}
          fill="var(--bubble-bg)"
          stroke="var(--bubble-border)"
          strokeWidth={1}
        />

        {/* Compact Bubble Header */}
        <div
          style={{ borderColor: "var(--border-hairline)" }}
          className="flex items-start justify-between gap-2 border-b px-3.5 py-2.5"
        >
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <p className="truncate text-xs font-semibold tracking-tight">
                {activeTarget?.label ?? t("explain.title")}
              </p>
              {levelBadge && (
                <span
                  data-testid="explain-level-badge"
                  style={
                    levelBadge.isSimple
                      ? {
                          backgroundColor: "var(--accent-soft)",
                          color: "var(--accent-soft-ink)",
                        }
                      : {
                          backgroundColor: "var(--bg-subtle)",
                          color: "var(--ink-secondary)",
                        }
                  }
                  className="shrink-0 rounded-full px-1.5 py-0.5 text-[10px] font-semibold tracking-wide"
                >
                  {t(levelBadge.labelKey)}
                </span>
              )}
            </div>
            {activeTarget?.parent_component && (
              <p style={{ color: "var(--ink-muted)" }} className="truncate text-[11px]">
                {activeTarget.parent_component}
              </p>
            )}
          </div>

          <div className="flex shrink-0 items-center gap-1">
            <button
              type="button"
              onClick={toggleBubbleVoice}
              aria-pressed={bubbleVoiceEnabled}
              aria-label={bubbleVoiceEnabled ? t("explain.voiceStop") : t("explain.voiceStart")}
              title={
                bubbleVoiceEnabled
                  ? t("explain.voiceStopTitle")
                  : t("explain.voiceStartTitle")
              }
              style={
                bubbleVoiceEnabled
                  ? {
                      backgroundColor: "var(--accent)",
                      color: "var(--accent-fg)",
                    }
                  : {
                      backgroundColor: "var(--bg-subtle)",
                      color: "var(--ink-secondary)",
                    }
              }
              className="inline-flex h-7 w-7 items-center justify-center rounded-full transition hover:opacity-90"
            >
              {bubbleVoiceEnabled ? (
                <Volume2 className={`h-3.5 w-3.5 ${isSpeaking ? "animate-pulse" : ""}`} />
              ) : (
                <VolumeX className="h-3.5 w-3.5" />
              )}
            </button>

            <button
              type="button"
              onClick={closeBubble}
              aria-label={t("explain.close")}
              style={{ color: "var(--ink-muted)" }}
              className="inline-flex h-7 w-7 items-center justify-center rounded-full transition hover:opacity-75"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>

        {/* Explanation Body */}
        <div className="px-3.5 py-3">
          {status === "error" && errorMessage ? (
            <p style={{ color: "var(--err-ink)" }} className="text-xs leading-relaxed">
              {errorMessage}
            </p>
          ) : !hasText && isStreaming ? (
            <div
              style={{ color: "var(--ink-muted)" }}
              className="flex items-center gap-2 text-xs"
            >
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
              <span>{t("explain.loading")}</span>
            </div>
          ) : (
            <p
              data-testid="explain-bubble-text"
              className="text-[13px] leading-relaxed whitespace-pre-wrap"
            >
              {streamText}
              {isStreaming && (
                <span
                  style={{ backgroundColor: "var(--accent)" }}
                  className="ml-1 inline-block h-3 w-1.5 animate-pulse align-middle rounded-xs"
                  aria-hidden="true"
                />
              )}
            </p>
          )}

          {language === "id" && source === "local_context_fallback" && hasText && (
            <p
              data-testid="explain-offline-lang-note"
              style={{ color: "var(--ink-muted)" }}
              className="mt-2 text-[11px] italic"
            >
              {t("explain.offlineIdNote")}
            </p>
          )}

          {audioNotice && bubbleVoiceEnabled && (
            <p style={{ color: "var(--ink-muted)" }} className="mt-2 text-[11px]">
              {audioNotice}
            </p>
          )}
        </div>

        {/* Adaptive Footer: Initial Comprehension Check -> Post-Selection "Explain again?" Loop */}
        {(hasText || hasSelectedComprehension) && (
          <div
            style={{ borderColor: "var(--border-hairline)" }}
            className="space-y-2 border-t px-3.5 py-2.5"
          >
            {!hasSelectedComprehension ? (
              <>
                <p
                  data-testid="explain-footer-prompt"
                  style={{ color: "var(--ink-muted)" }}
                  className="text-[11px] font-medium"
                >
                  {t("explain.didMakeSense")}
                </p>
                <div
                  role="group"
                  aria-label={t("explain.didMakeSense")}
                  className="flex flex-wrap items-center gap-1.5"
                >
                  {COMPREHENSION_OPTIONS.map((option) => {
                    const isSelected = comprehensionTier === option.tier;
                    return (
                      <button
                        key={option.tier}
                        type="button"
                        disabled={isStreaming}
                        aria-pressed={isSelected}
                        onClick={() => refineExplanation(option.tier)}
                        style={
                          isSelected
                            ? {
                                backgroundColor: "var(--accent-soft)",
                                color: "var(--accent-soft-ink)",
                                borderColor: "var(--accent)",
                              }
                            : {
                                backgroundColor: "var(--bg-subtle)",
                                color: "var(--ink-secondary)",
                                borderColor: "var(--border-hairline)",
                              }
                        }
                        className="rounded-full border px-2.5 py-1 text-[11px] font-medium transition hover:opacity-85 disabled:opacity-50"
                      >
                        {t(option.labelKey)}
                      </button>
                    );
                  })}
                </div>
              </>
            ) : (
              <>
                <p
                  data-testid="explain-footer-prompt"
                  style={{ color: "var(--ink-muted)" }}
                  className="text-[11px] font-medium"
                >
                  {t("explain.explainAgain")}
                </p>
                <div
                  role="group"
                  aria-label={t("explain.explainAgain")}
                  className="flex flex-wrap items-center gap-1.5"
                >
                  {EXPLAIN_AGAIN_OPTIONS.map((option) => {
                    const isSelected = refinementDirection === option.direction;
                    return (
                      <button
                        key={option.direction}
                        type="button"
                        disabled={isStreaming}
                        aria-pressed={isSelected}
                        onClick={() => explainAgain(option.direction)}
                        style={
                          isSelected
                            ? {
                                backgroundColor: "var(--accent)",
                                color: "var(--accent-fg)",
                                borderColor: "var(--accent)",
                              }
                            : {
                                backgroundColor: "var(--bg-subtle)",
                                color: "var(--ink-primary)",
                                borderColor: "var(--border-hairline)",
                              }
                        }
                        className="rounded-full border px-3 py-1 text-[11px] font-medium transition hover:opacity-85 disabled:opacity-50"
                      >
                        {t(option.labelKey)}
                      </button>
                    );
                  })}
                </div>
              </>
            )}
          </div>
        )}
      </div>
    </FloatingPortal>
  );
}
