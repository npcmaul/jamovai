import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { App } from "../src/App";
import { useExplainStore } from "../src/store/explainStore";
import { useUiPrefsStore } from "../src/store/uiPrefsStore";
import { useWorkspaceStore } from "../src/store/workspaceStore";

describe("Citrus Interactive Landing Page & 'Try' Gate", () => {
  beforeEach(() => {
    useWorkspaceStore.getState().resetForTests();
    useExplainStore.getState().resetForTests();
    useUiPrefsStore.getState().resetForTests();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("gates the workspace behind 'Try', defers initialize(), and lets users preview animated robot hotspots & Standard/ELI5 toggle", async () => {
    const user = userEvent.setup();
    const initSpy = vi.spyOn(useWorkspaceStore.getState(), "initialize").mockResolvedValue();

    render(<App />);

    // 1. Bare <App /> shows Landing Page and locks out workspace panes + initialize()
    expect(screen.getByTestId("landing-page")).toBeInTheDocument();
    expect(screen.queryByTestId("control-sidebar")).not.toBeInTheDocument();
    expect(screen.queryByTestId("results-document")).not.toBeInTheDocument();
    expect(initSpy).not.toHaveBeenCalled();

    // 2. Interactive hero scene renders animated robot SVG + hotspots + live speech bubble
    const heroScene = screen.getByTestId("landing-hero-scene");
    expect(heroScene).toBeInTheDocument();
    expect(
      screen.getByRole("img", {
        name: /Animated JamovAI tutor robot reading a statistical document/i,
      }),
    ).toBeInTheDocument();

    const bubbleText = screen.getByTestId("landing-demo-bubble-text");
    expect(bubbleText).toHaveTextContent(/Welch's t reports p = 0.031/i);

    // Switch Standard -> ELI5 right on landing page
    await user.click(screen.getByRole("button", { name: "ELI5" }));
    expect(screen.getByTestId("landing-demo-bubble-text")).toHaveTextContent(
      /basketball/i,
    );

    // Click another interactive hotspot ("Levene's Test") -> updates ELI5 speech bubble
    await user.click(screen.getByRole("button", { name: "Levene's Test" }));
    expect(screen.getByTestId("landing-demo-bubble-text")).toHaveTextContent(
      /beanbags/i,
    );

    // Switch back to Standard -> updates text to statistical explanation
    await user.click(screen.getByRole("button", { name: "Standard" }));
    expect(screen.getByTestId("landing-demo-bubble-text")).toHaveTextContent(
      /Levene's homogeneity test/i,
    );

    // 3. Clicking primary "Try" button enters workspace, mounts panes, and runs initialize()
    const tryBtn = screen.getByTestId("landing-try-button");
    expect(tryBtn).toHaveAccessibleName("Try");
    fireEvent.click(tryBtn);

    expect(screen.queryByTestId("landing-page")).not.toBeInTheDocument();
    expect(screen.getByTestId("control-sidebar")).toBeInTheDocument();
    expect(screen.getByTestId("results-document")).toBeInTheDocument();
    expect(initSpy).toHaveBeenCalledTimes(1);

    // 4. Clicking Home in TopBar returns to Landing Page cleanly
    fireEvent.click(screen.getByRole("button", { name: "Home" }));
    expect(screen.getByTestId("landing-page")).toBeInTheDocument();
    expect(screen.queryByTestId("control-sidebar")).not.toBeInTheDocument();
  });
});
