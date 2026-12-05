import { ArrowRight, BookOpen, Cpu, Settings, Sparkles } from "lucide-react";
import { useEffect, useState } from "react";

interface LandingPageProps {
  onTry: () => void;
  onOpenSettings: () => void;
}

type DemoHotspotId = "welch_p" | "levene" | "cohens_d";
type DemoLevel = "standard" | "eli5";

interface DemoHotspot {
  id: DemoHotspotId;
  label: string;
  chipText: string;
  standardText: string;
  eli5Text: string;
}

const DEMO_HOTSPOTS: DemoHotspot[] = [
  {
    id: "welch_p",
    label: "Welch's t p-value",
    chipText: "p = 0.031",
    standardText:
      "Welch's t reports p = 0.031 with adjusted df = 33.83, confirming a reliable score gap after accounting for unequal spreads.",
    eli5Text:
      "Imagine two teams playing basketball—one wild, one steady. A fair referee still sees a real score gap that coin-flip luck rarely makes!",
  },
  {
    id: "levene",
    label: "Levene's Test",
    chipText: "Levene's Test",
    standardText:
      "Levene's homogeneity test (p = 0.008) flags unequal group variances, guiding you to read Welch's row instead of Student's pooled row.",
    eli5Text:
      "Picture tossing beanbags: one team's bags land everywhere while the other lands in a tight pile, so we trust the fairer second check!",
  },
  {
    id: "cohens_d",
    label: "Cohen's d Effect Size",
    chipText: "Cohen's d = -0.65",
    standardText:
      "Cohen's d of -0.65 shows a medium-to-large standardized mean difference between the Spaced and Crammed study groups.",
    eli5Text:
      "Think of a ruler measuring two block towers: this medium-sized gap means you can actually notice the difference in real life.",
  },
];

export function LandingPage({ onTry, onOpenSettings }: LandingPageProps) {
  const [activeIndex, setActiveIndex] = useState(0);
  const [demoLevel, setDemoLevel] = useState<DemoLevel>("standard");
  const [isPaused, setIsPaused] = useState(false);

  useEffect(() => {
    if (isPaused) {
      return;
    }
    const timer = window.setInterval(() => {
      setActiveIndex((prev) => (prev + 1) % DEMO_HOTSPOTS.length);
    }, 4500);
    return () => window.clearInterval(timer);
  }, [isPaused]);

  const activeSpot = DEMO_HOTSPOTS[activeIndex] ?? DEMO_HOTSPOTS[0]!;

  const handleSelectHotspot = (index: number) => {
    setIsPaused(true);
    setActiveIndex(index);
  };

  const handleSelectLevel = (level: DemoLevel) => {
    setIsPaused(true);
    setDemoLevel(level);
  };

  return (
    <div
      data-testid="landing-page"
      style={{
        backgroundColor: "var(--bg-document)",
        color: "var(--ink-primary)",
      }}
      className="min-h-screen"
    >
      {/* Top Citrus Brand Accent Strip */}
      <div
        aria-hidden="true"
        className="h-[4px] w-full"
        style={{
          background:
            "linear-gradient(90deg, #2B3378 0%, #0278C2 60%, #F0FEA6 86%, #FFED03 100%)",
        }}
      />

      {/* Editorial Navigation Bar */}
      <header
        style={{
          backgroundColor: "var(--bg-surface)",
          borderColor: "var(--border-hairline)",
        }}
        className="sticky top-0 z-20 border-b backdrop-blur-md"
      >
        <div className="mx-auto flex h-14 max-w-6xl items-center justify-between px-5">
          <div className="flex items-center gap-2.5">
            <div
              style={{
                backgroundColor: "var(--accent-indigo)",
                color: "var(--accent-fg)",
              }}
              className="flex h-8 w-8 items-center justify-center rounded-lg text-xs font-bold tracking-tight"
            >
              J
            </div>
            <div>
              <div className="flex items-center gap-1.5">
                <span className="text-sm font-semibold tracking-tight">JamovAI</span>
                <span
                  style={{
                    backgroundColor: "var(--accent-soft)",
                    color: "var(--accent-soft-ink)",
                  }}
                  className="rounded-full px-1.5 py-0.5 text-[10px] font-semibold tracking-wide uppercase"
                >
                  Pilot
                </span>
              </div>
              <p style={{ color: "var(--ink-muted)" }} className="text-[11px] leading-none">
                Click-to-Explain Statistical Workspace
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={onOpenSettings}
              aria-label="Settings"
              style={{
                backgroundColor: "var(--bg-surface)",
                borderColor: "var(--border-hairline)",
                color: "var(--ink-primary)",
              }}
              className="inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-medium transition hover:opacity-80"
            >
              <Settings style={{ color: "var(--accent-indigo)" }} className="h-3.5 w-3.5" />
              <span>Display</span>
            </button>

            <button
              type="button"
              onClick={onTry}
              style={{
                backgroundColor: "var(--accent-indigo)",
                color: "var(--accent-fg)",
              }}
              className="inline-flex items-center gap-1.5 rounded-xl px-4 py-1.5 text-xs font-semibold transition hover:opacity-90"
            >
              <span>Try</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </header>

      {/* Hero Section with Citrus Gradient Backdrop */}
      <section
        style={{
          background:
            "radial-gradient(circle at 82% 20%, rgba(2, 120, 194, 0.14), transparent 44%), radial-gradient(circle at 18% 85%, rgba(240, 254, 166, 0.24), transparent 42%), linear-gradient(180deg, rgba(43, 51, 120, 0.05) 0%, transparent 100%)",
          borderColor: "var(--border-hairline)",
        }}
        className="border-b"
      >
        <div className="mx-auto grid max-w-6xl grid-cols-1 items-center gap-10 px-5 py-12 lg:grid-cols-[1.05fr_1.15fr] lg:py-16">
          {/* Hero Editorial Copy + Primary "Try" Gate */}
          <div className="space-y-6">
            <div
              style={{
                backgroundColor: "var(--accent-soft)",
                color: "var(--accent-soft-ink)",
              }}
              className="inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold"
            >
              <Sparkles className="h-3.5 w-3.5" />
              <span>Private Local AI Statistics Tutor</span>
            </div>

            <h1 className="text-3xl font-bold tracking-tight sm:text-4xl lg:text-[2.6rem] lg:leading-[1.12]">
              Click any statistic.{" "}
              <span style={{ color: "var(--accent)" }}>Understand it</span> from ELI5 to APA rigor.
            </h1>

            <p
              style={{ color: "var(--ink-secondary)" }}
              className="max-w-xl text-sm leading-relaxed sm:text-base"
            >
              JamovAI pairs a Jamovi-style split workspace—shaded analysis controls on the left,
              clinical white APA results on the right—with an on-device tutor that explains every
              number, assumption check, and chart in plain words or spoken audio.
            </p>

            <div className="flex flex-wrap items-center gap-4 pt-1">
              <button
                type="button"
                data-testid="landing-try-button"
                onClick={onTry}
                style={{
                  background: "linear-gradient(135deg, #2B3378 0%, #0278C2 100%)",
                  color: "#ffffff",
                  boxShadow: "0 10px 24px rgba(43, 51, 120, 0.24)",
                }}
                className="inline-flex items-center gap-2 rounded-xl px-7 py-3 text-sm font-semibold transition hover:opacity-95"
              >
                <span>Try</span>
                <ArrowRight className="h-4 w-4" />
              </button>

              <p style={{ color: "var(--ink-muted)" }} className="text-xs">
                Ctrl / ⌘ + Click any text · Raw data rows stay 100% local
              </p>
            </div>
          </div>

          {/* Interactive Animated Robot + Miniature APA Document Scene */}
          <div
            data-testid="landing-hero-scene"
            style={{
              backgroundColor: "var(--bg-surface)",
              borderColor: "var(--border-hairline)",
              boxShadow: "var(--bubble-shadow)",
            }}
            className="relative overflow-hidden rounded-2xl border p-5 sm:p-6"
          >
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
              <span
                style={{ color: "var(--accent-indigo)" }}
                className="text-[11px] font-semibold tracking-wider uppercase"
              >
                Interactive Preview · Click a highlighted metric
              </span>
              <span
                style={{ color: "var(--ink-muted)" }}
                className="text-[11px]"
              >
                {isPaused ? "Manual selection" : "Auto-previewing"}
              </span>
            </div>

            <div className="grid grid-cols-1 items-center gap-5 sm:grid-cols-[148px_minmax(0,1fr)]">
              {/* Animated Inline SVG JamovAI Tutor Robot */}
              <div className="flex flex-col items-center">
                <svg
                  role="img"
                  aria-label="Animated JamovAI tutor robot reading a statistical document"
                  viewBox="0 0 160 170"
                  className="landing-robot-float h-36 w-36 select-none"
                >
                  <defs>
                    <linearGradient id="jamovai-robot-body" x1="0" y1="0" x2="1" y2="1">
                      <stop offset="0%" stopColor="#2B3378" />
                      <stop offset="100%" stopColor="#0278C2" />
                    </linearGradient>
                    <linearGradient id="jamovai-scan-grad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#FFED03" stopOpacity="0.65" />
                      <stop offset="100%" stopColor="#F0FEA6" stopOpacity="0.05" />
                    </linearGradient>
                  </defs>

                  {/* Soft floor shadow */}
                  <ellipse cx="80" cy="158" rx="40" ry="6" fill="rgba(43, 51, 120, 0.16)" />

                  {/* Antenna */}
                  <line x1="80" y1="22" x2="80" y2="38" stroke="#2B3378" strokeWidth="4" strokeLinecap="round" />
                  <circle cx="80" cy="18" r="7" fill="#FFED03" stroke="#2B3378" strokeWidth="2.5" />

                  {/* Robot Head */}
                  <rect x="34" y="38" width="92" height="62" rx="18" fill="url(#jamovai-robot-body)" />
                  {/* Visor screen */}
                  <rect x="44" y="50" width="72" height="36" rx="10" fill="#111827" />
                  {/* Glowing Citrus Eyes */}
                  <circle cx="66" cy="68" r="6" fill="#F0FEA6" />
                  <circle cx="94" cy="68" r="6" fill="#F0FEA6" />
                  <circle cx="67.5" cy="66.5" r="2.2" fill="#2B3378" />
                  <circle cx="95.5" cy="66.5" r="2.2" fill="#2B3378" />

                  {/* Audio Wave Bars beside head */}
                  <g fill="#0278C2">
                    <rect x="132" y="58" width="4" height="20" rx="2" className="landing-pulse-wave" />
                    <rect
                      x="140"
                      y="52"
                      width="4"
                      height="32"
                      rx="2"
                      className="landing-pulse-wave"
                      style={{ animationDelay: "220ms" }}
                    />
                    <rect
                      x="148"
                      y="60"
                      width="4"
                      height="16"
                      rx="2"
                      className="landing-pulse-wave"
                      style={{ animationDelay: "420ms" }}
                    />
                  </g>

                  {/* Robot Torso */}
                  <rect x="48" y="104" width="64" height="42" rx="14" fill="#2B3378" />
                  <rect x="64" y="116" width="32" height="16" rx="6" fill="#0278C2" />
                  <circle cx="74" cy="124" r="3" fill="#FFED03" />
                  <circle cx="86" cy="124" r="3" fill="#F0FEA6" />

                  {/* Reading beam projected forward */}
                  <polygon
                    points="116,74 156,56 156,112 116,84"
                    fill="url(#jamovai-scan-grad)"
                  />
                </svg>

                <span
                  style={{
                    backgroundColor: "var(--accent-soft)",
                    color: "var(--accent-soft-ink)",
                  }}
                  className="mt-1 rounded-full px-2.5 py-0.5 text-[10px] font-semibold"
                >
                  Reading APA Output
                </span>
              </div>

              {/* Miniature Pure-White APA Statistical Document with Interactive Hotspots */}
              <div className="space-y-3">
                <div
                  style={{
                    backgroundColor: "#ffffff",
                    borderColor: "#d4dceb",
                    color: "#111827",
                  }}
                  className="relative overflow-hidden rounded-xl border p-3.5 shadow-2xs"
                >
                  {/* Animated Citrus Scan Beam */}
                  <div
                    aria-hidden="true"
                    className="landing-scan-beam pointer-events-none absolute inset-x-0 top-6 h-5"
                    style={{
                      background:
                        "linear-gradient(180deg, rgba(255, 237, 3, 0.26) 0%, rgba(240, 254, 166, 0.04) 100%)",
                    }}
                  />

                  <div className="mb-2 flex items-center justify-between border-b border-slate-200 pb-1.5">
                    <span className="text-[11px] font-semibold tracking-tight text-slate-900">
                      Independent Samples T-Test
                    </span>
                    <span className="text-[10px] text-slate-500">exam_score · N = 48</span>
                  </div>

                  {/* Clickable Interactive Hotspots */}
                  <div className="relative z-10 flex flex-wrap gap-1.5">
                    {DEMO_HOTSPOTS.map((spot, idx) => {
                      const selected = idx === activeIndex;
                      return (
                        <button
                          key={spot.id}
                          type="button"
                          onClick={() => handleSelectHotspot(idx)}
                          aria-pressed={selected}
                          style={
                            selected
                              ? {
                                  backgroundColor: "#F0FEA6",
                                  color: "#111827",
                                  boxShadow: "0 0 12px rgba(255, 237, 3, 0.65)",
                                }
                              : {
                                  backgroundColor: "#f3f5f9",
                                  color: "#374151",
                                }
                          }
                          className="rounded-md px-2.5 py-1 text-[11px] font-semibold tabular-nums transition hover:opacity-90"
                        >
                          {spot.chipText}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Live Animated Speech Bubble with Standard / ELI5 Switcher */}
                <div
                  key={`${activeSpot.id}-${demoLevel}`}
                  data-testid="landing-demo-bubble"
                  style={{
                    backgroundColor: "var(--bubble-bg)",
                    borderColor: "var(--accent)",
                    color: "var(--ink-primary)",
                  }}
                  className="landing-bubble-fade rounded-2xl border p-3.5"
                >
                  <div className="mb-2 flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold">{activeSpot.label}</span>
                    <div
                      role="group"
                      aria-label="Preview explanation level"
                      style={{
                        backgroundColor: "var(--bg-subtle)",
                        borderColor: "var(--border-hairline)",
                      }}
                      className="inline-flex rounded-full border p-0.5"
                    >
                      <button
                        type="button"
                        aria-pressed={demoLevel === "standard"}
                        onClick={() => handleSelectLevel("standard")}
                        style={
                          demoLevel === "standard"
                            ? {
                                backgroundColor: "var(--accent-indigo)",
                                color: "#ffffff",
                              }
                            : { color: "var(--ink-muted)" }
                        }
                        className="rounded-full px-2 py-0.5 text-[10px] font-semibold transition"
                      >
                        Standard
                      </button>
                      <button
                        type="button"
                        aria-pressed={demoLevel === "eli5"}
                        onClick={() => handleSelectLevel("eli5")}
                        style={
                          demoLevel === "eli5"
                            ? {
                                backgroundColor: "var(--accent-soft)",
                                color: "var(--accent-soft-ink)",
                              }
                            : { color: "var(--ink-muted)" }
                        }
                        className="rounded-full px-2 py-0.5 text-[10px] font-semibold transition"
                      >
                        ELI5
                      </button>
                    </div>
                  </div>

                  <p
                    data-testid="landing-demo-bubble-text"
                    style={{ color: "var(--ink-secondary)" }}
                    className="text-xs leading-relaxed"
                  >
                    {demoLevel === "eli5" ? activeSpot.eli5Text : activeSpot.standardText}
                  </p>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 3 Core Feature Pillars */}
      <section className="mx-auto max-w-6xl px-5 py-12">
        <div className="grid grid-cols-1 gap-5 md:grid-cols-3">
          <div
            style={{
              backgroundColor: "var(--bg-surface)",
              borderColor: "var(--border-hairline)",
              borderTopColor: "var(--accent-indigo)",
            }}
            className="rounded-xl border border-t-4 p-5"
          >
            <BookOpen style={{ color: "var(--accent-indigo)" }} className="mb-3 h-5 w-5" />
            <h2 className="text-sm font-semibold">Click Any Result -&gt; Speech Bubble</h2>
            <p style={{ color: "var(--ink-muted)" }} className="mt-1.5 text-xs leading-relaxed">
              Hold Ctrl or ⌘ and click any option, p-value, diagnostic badge, or boxplot region
              for a soft citrus glow and an anchored chat bubble with optional voice playback.
            </p>
          </div>

          <div
            style={{
              backgroundColor: "var(--bg-surface)",
              borderColor: "var(--border-hairline)",
              borderTopColor: "var(--accent)",
            }}
            className="rounded-xl border border-t-4 p-5"
          >
            <Sparkles style={{ color: "var(--accent)" }} className="mb-3 h-5 w-5" />
            <h2 className="text-sm font-semibold">ELI5 to Technical On Demand</h2>
            <p style={{ color: "var(--ink-muted)" }} className="mt-1.5 text-xs leading-relaxed">
              Step down to true zero-jargon ELI5 analogies whenever a term feels dense—and JamovAI
              remembers your simplified level as you explore the rest of your results.
            </p>
          </div>

          <div
            style={{
              backgroundColor: "var(--bg-surface)",
              borderColor: "var(--border-hairline)",
              borderTopColor: "var(--accent-citrus-bright)",
            }}
            className="rounded-xl border border-t-4 p-5"
          >
            <Cpu style={{ color: "var(--accent-indigo)" }} className="mb-3 h-5 w-5" />
            <h2 className="text-sm font-semibold">Private Local LLM &amp; Split Sheet</h2>
            <p style={{ color: "var(--ink-muted)" }} className="mt-1.5 text-xs leading-relaxed">
              Distinct Indigo analysis controls scroll independently beside a clean white APA
              document sheet, powered by your local LLM and reproducible SciPy code.
            </p>
          </div>
        </div>
      </section>
    </div>
  );
}
