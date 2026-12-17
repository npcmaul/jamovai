import { act, fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { App } from "../src/App";
import { DeveloperSettingsModal } from "../src/components/DeveloperSettingsModal";
import { SettingsModal } from "../src/components/SettingsModal";
import { UI_PREFS_STORAGE_KEY, useUiPrefsStore } from "../src/store/uiPrefsStore";
import { useWorkspaceStore } from "../src/store/workspaceStore";
import type { DevSettingsResponse, DevStatusResponse } from "../src/types/api";

const DEV_STATUS_ENABLED: DevStatusResponse = {
  dev_settings_enabled: true,
  llm_mode: "remote",
  llm_configured: true,
  tts_provider: "kokoro",
};

const DEV_STATUS_DISABLED: DevStatusResponse = {
  dev_settings_enabled: false,
  llm_mode: "fallback",
  llm_configured: false,
  tts_provider: "kokoro",
};

const DEV_SETTINGS_MASKED: DevSettingsResponse = {
  dev_settings_enabled: true,
  local_llm: {
    enabled: false,
    base_url: "http://127.0.0.1:11434/v1",
    model: "llama3.2:3b",
    has_api_key: false,
    api_key_preview: "",
  },
  llm: {
    base_url: "https://api.openai.com/v1",
    model: "gpt-4o-mini",
    has_api_key: true,
    api_key_preview: "sk-...4321",
  },
  tts: {
    provider: "kokoro",
    voice: "af_heart",
    speed: 1.0,
    cloud_ws_url: "",
    has_cloud_api_key: false,
    cloud_api_key_preview: "",
  },
};

describe("Clean User Display Settings & Hidden Developer Settings", () => {
  beforeEach(() => {
    useWorkspaceStore.getState().resetForTests();
    useUiPrefsStore.getState().resetForTests();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("renders pure user display settings with zero API/model/TTS inputs and persists theme, font size, and contrast", async () => {
    const user = userEvent.setup();
    useWorkspaceStore.setState({ isSettingsOpen: true });

    render(<SettingsModal />);

    expect(screen.getByRole("heading", { name: "Display Settings" })).toBeInTheDocument();
    expect(screen.queryByLabelText(/API Key/i)).not.toBeInTheDocument();
    expect(screen.queryByLabelText(/Base URL/i)).not.toBeInTheDocument();
    expect(screen.queryByLabelText(/Model/i)).not.toBeInTheDocument();
    expect(screen.queryByLabelText(/TTS/i)).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Dark" }));
    await user.click(screen.getByRole("button", { name: "Large" }));
    await user.click(screen.getByRole("button", { name: "High" }));

    expect(document.documentElement.getAttribute("data-theme")).toBe("dark");
    expect(document.documentElement.getAttribute("data-font-size")).toBe("lg");
    expect(document.documentElement.getAttribute("data-contrast")).toBe("high");

    const stored = JSON.parse(window.localStorage.getItem(UI_PREFS_STORAGE_KEY) ?? "{}");
    expect(stored).toEqual({ theme: "dark", fontSize: "lg", contrast: "high", language: "en" });

    await user.click(screen.getByRole("button", { name: /Reset defaults/i }));
    expect(document.documentElement.getAttribute("data-theme")).toBe("light");
    expect(document.documentElement.getAttribute("data-font-size")).toBe("md");
    expect(document.documentElement.getAttribute("data-contrast")).toBe("standard");
    expect(document.documentElement.lang).toBe("en");
  });

  it("keeps DeveloperSettingsModal hidden until Ctrl+Shift+D and shows locked notice when dev_settings_enabled is false", async () => {
    vi.spyOn(useWorkspaceStore.getState(), "initialize").mockResolvedValue();
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify(DEV_STATUS_DISABLED), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
    );
    vi.stubGlobal("fetch", fetchMock);

    render(<App initialEntered />);
    expect(screen.queryByRole("heading", { name: "Developer Configuration" })).not.toBeInTheDocument();

    await act(async () => {
      fireEvent.keyDown(window, { key: "D", ctrlKey: true, shiftKey: true });
    });

    expect(
      await screen.findByRole("heading", { name: "Developer Configuration" }),
    ).toBeInTheDocument();
    expect(screen.getByText(/Developer settings are locked/i)).toBeInTheDocument();
    expect(screen.getByText(/JAMOVAI_DEV_SETTINGS_ENABLED=true/i)).toBeInTheDocument();
    expect(screen.queryByLabelText("API Key")).not.toBeInTheDocument();
  });

  it("allows editing and saving masked Local LLM, Remote LLM, and Cloud TTS overrides via /api/dev/settings when enabled", async () => {
    const user = userEvent.setup();
    useWorkspaceStore.setState({
      isDevSettingsOpen: true,
      devStatus: DEV_STATUS_ENABLED,
      devSettings: DEV_SETTINGS_MASKED,
    });

    const fetchMock = vi.fn().mockImplementation((url: string, init?: RequestInit) => {
      if (url === "/api/dev/settings" && init?.method === "PUT") {
        return Promise.resolve(
          new Response(
            JSON.stringify({
              ...DEV_SETTINGS_MASKED,
              local_llm: { ...DEV_SETTINGS_MASKED.local_llm, enabled: true },
              llm: { ...DEV_SETTINGS_MASKED.llm, model: "gpt-4.1-mini" },
            }),
            { status: 200, headers: { "Content-Type": "application/json" } },
          ),
        );
      }
      return Promise.resolve(
        new Response(JSON.stringify(DEV_STATUS_ENABLED), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        }),
      );
    });
    vi.stubGlobal("fetch", fetchMock);

    render(<DeveloperSettingsModal />);

    const apiKeyInput = screen.getByLabelText("API Key") as HTMLInputElement;
    expect(apiKeyInput.type).toBe("password");
    expect(apiKeyInput.value).toBe("");
    expect(apiKeyInput.placeholder).toContain("sk-...4321");

    await user.click(screen.getByLabelText(/Enable Local LLM/i));
    const modelInput = screen.getByLabelText("Model");
    await user.clear(modelInput);
    await user.type(modelInput, "gpt-4.1-mini");
    await user.selectOptions(screen.getByLabelText("Provider"), "cloud_ws");
    await user.type(screen.getByLabelText("Cloud WebSocket URL"), "wss://tts.example.test/ws");
    await user.type(screen.getByLabelText("Cloud TTS API Key"), "cld-secret-key-9999");

    await user.click(screen.getByRole("button", { name: "Save Overrides" }));

    const putCall = fetchMock.mock.calls.find(
      (call) => call[0] === "/api/dev/settings" && (call[1] as RequestInit)?.method === "PUT",
    );
    expect(putCall).toBeDefined();
    const sent = JSON.parse(String((putCall![1] as RequestInit).body));
    expect(sent.local_llm.enabled).toBe(true);
    expect(sent.llm.model).toBe("gpt-4.1-mini");
    expect("api_key" in sent.llm).toBe(false);
    expect(sent.tts.provider).toBe("cloud_ws");
    expect(sent.tts.cloud_ws_url).toBe("wss://tts.example.test/ws");
    expect(sent.tts.cloud_api_key).toBe("cld-secret-key-9999");
  });
});
