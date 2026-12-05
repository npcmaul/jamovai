import { Lock, ShieldCheck, Wrench, X } from "lucide-react";
import { type FormEvent, useEffect, useState } from "react";
import { useWorkspaceStore } from "../store/workspaceStore";
import type { SettingsUpdateRequest, TTSProviderName } from "../types/api";

export function DeveloperSettingsModal() {
  const isOpen = useWorkspaceStore((s) => s.isDevSettingsOpen);
  const devStatus = useWorkspaceStore((s) => s.devStatus);
  const devSettings = useWorkspaceStore((s) => s.devSettings);
  const isLoading = useWorkspaceStore((s) => s.isLoadingDevSettings);
  const isSaving = useWorkspaceStore((s) => s.isSavingDevSettings);
  const devError = useWorkspaceStore((s) => s.devSettingsError);
  const closeDevSettings = useWorkspaceStore((s) => s.closeDevSettings);
  const saveDevSettings = useWorkspaceStore((s) => s.saveDevSettings);

  const [localEnabled, setLocalEnabled] = useState(false);
  const [localBaseUrl, setLocalBaseUrl] = useState("http://127.0.0.1:11434/v1");
  const [localModel, setLocalModel] = useState("llama3.2:3b");
  const [localApiKeyInput, setLocalApiKeyInput] = useState("");
  const [clearLocalApiKey, setClearLocalApiKey] = useState(false);

  const [baseUrl, setBaseUrl] = useState("https://api.openai.com/v1");
  const [model, setModel] = useState("gpt-4o-mini");
  const [apiKeyInput, setApiKeyInput] = useState("");
  const [clearApiKey, setClearApiKey] = useState(false);

  const [provider, setProvider] = useState<TTSProviderName>("kokoro");
  const [voice, setVoice] = useState("af_heart");
  const [speed, setSpeed] = useState("1.0");
  const [cloudWsUrl, setCloudWsUrl] = useState("");
  const [cloudApiKeyInput, setCloudApiKeyInput] = useState("");
  const [clearCloudApiKey, setClearCloudApiKey] = useState(false);

  useEffect(() => {
    if (!isOpen || !devSettings) return;
    setLocalEnabled(devSettings.local_llm.enabled);
    setLocalBaseUrl(devSettings.local_llm.base_url);
    setLocalModel(devSettings.local_llm.model);
    setLocalApiKeyInput("");
    setClearLocalApiKey(false);

    setBaseUrl(devSettings.llm.base_url);
    setModel(devSettings.llm.model);
    setApiKeyInput("");
    setClearApiKey(false);

    setProvider(devSettings.tts.provider);
    setVoice(devSettings.tts.voice);
    setSpeed(String(devSettings.tts.speed));
    setCloudWsUrl(devSettings.tts.cloud_ws_url);
    setCloudApiKeyInput("");
    setClearCloudApiKey(false);
  }, [isOpen, devSettings]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        closeDevSettings();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isOpen, closeDevSettings]);

  if (!isOpen) {
    return null;
  }

  const devEnabled = devStatus?.dev_settings_enabled === true && devSettings !== null;

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const parsedSpeed = Number(speed);
    const payload: SettingsUpdateRequest = {
      local_llm: {
        enabled: localEnabled,
        base_url: localBaseUrl.trim(),
        model: localModel.trim(),
        ...(clearLocalApiKey
          ? { clear_api_key: true }
          : localApiKeyInput.trim().length > 0
            ? { api_key: localApiKeyInput.trim() }
            : {}),
      },
      llm: {
        base_url: baseUrl.trim(),
        model: model.trim(),
        ...(clearApiKey
          ? { clear_api_key: true }
          : apiKeyInput.trim().length > 0
            ? { api_key: apiKeyInput.trim() }
            : {}),
      },
      tts: {
        provider,
        voice: voice.trim(),
        speed: Number.isFinite(parsedSpeed) ? parsedSpeed : 1.0,
        cloud_ws_url: cloudWsUrl.trim(),
        ...(clearCloudApiKey
          ? { clear_cloud_api_key: true }
          : cloudApiKeyInput.trim().length > 0
            ? { cloud_api_key: cloudApiKeyInput.trim() }
            : {}),
      },
    };

    const ok = await saveDevSettings(payload);
    if (ok) {
      closeDevSettings();
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-[2px]"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) {
          closeDevSettings();
        }
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="dev-settings-title"
        style={{
          backgroundColor: "var(--bg-surface)",
          borderColor: "var(--border-hairline)",
          color: "var(--ink-primary)",
          boxShadow: "var(--bubble-shadow)",
        }}
        className="max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-2xl border"
      >
        <div
          style={{ borderColor: "var(--border-hairline)" }}
          className="flex items-center justify-between border-b px-5 py-4"
        >
          <div className="flex items-center gap-2">
            <Wrench style={{ color: "var(--ink-muted)" }} className="h-4 w-4" />
            <div>
              <h2 id="dev-settings-title" className="text-sm font-semibold">
                Developer Configuration
              </h2>
              <p style={{ color: "var(--ink-muted)" }} className="text-xs">
                Hidden runtime overrides (defaults loaded from root .env)
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={closeDevSettings}
            aria-label="Close developer settings"
            style={{ color: "var(--ink-muted)" }}
            className="rounded-full p-1.5 transition hover:opacity-75"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="p-5">
          {isLoading ? (
            <p style={{ color: "var(--ink-muted)" }} className="text-xs">
              Loading developer configuration...
            </p>
          ) : !devEnabled ? (
            <div className="space-y-4">
              <div
                style={{
                  backgroundColor: "var(--bg-subtle)",
                  borderColor: "var(--border-hairline)",
                }}
                className="flex items-start gap-3 rounded-xl border p-4"
              >
                <Lock style={{ color: "var(--ink-muted)" }} className="mt-0.5 h-4 w-4 shrink-0" />
                <div className="space-y-1.5 text-xs">
                  <p className="font-semibold">Developer settings are locked</p>
                  <p style={{ color: "var(--ink-secondary)" }}>
                    Set <code>JAMOVAI_DEV_SETTINGS_ENABLED=true</code> in the repository root{" "}
                    <code>.env</code> file and restart the backend to edit LLM and TTS runtime
                    overrides here.
                  </p>
                  {devStatus && (
                    <p style={{ color: "var(--ink-muted)" }} className="pt-1 text-[11px]">
                      Active runtime: LLM mode = <code>{devStatus.llm_mode}</code> · TTS provider ={" "}
                      <code>{devStatus.tts_provider}</code>
                    </p>
                  )}
                </div>
              </div>

              {devError && (
                <div
                  role="alert"
                  style={{
                    backgroundColor: "var(--err-bg)",
                    borderColor: "var(--err-border)",
                    color: "var(--err-ink)",
                  }}
                  className="rounded-xl border px-3 py-2 text-xs"
                >
                  {devError}
                </div>
              )}

              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={closeDevSettings}
                  style={{
                    backgroundColor: "var(--btn-primary-bg)",
                    color: "var(--btn-primary-fg)",
                  }}
                  className="rounded-xl px-4 py-1.5 text-xs font-medium"
                >
                  Close
                </button>
              </div>
            </div>
          ) : (
            <form onSubmit={(e) => void handleSubmit(e)} className="space-y-5">
              {devError && (
                <div
                  role="alert"
                  style={{
                    backgroundColor: "var(--err-bg)",
                    borderColor: "var(--err-border)",
                    color: "var(--err-ink)",
                  }}
                  className="rounded-xl border px-3 py-2 text-xs"
                >
                  {devError}
                </div>
              )}

              {/* Local LLM Provider Section */}
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <h3
                    style={{ color: "var(--ink-secondary)" }}
                    className="text-xs font-semibold tracking-wide uppercase"
                  >
                    Local LLM (Ollama / LM Studio / llama.cpp)
                  </h3>
                  <label className="inline-flex items-center gap-2 text-xs font-medium">
                    <input
                      id="dev-local-llm-enabled"
                      type="checkbox"
                      checked={localEnabled}
                      onChange={(e) => setLocalEnabled(e.target.checked)}
                      style={{ accentColor: "var(--accent)" }}
                      className="h-3.5 w-3.5 rounded"
                    />
                    <span>Enable Local LLM</span>
                  </label>
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label
                      htmlFor="dev-local-llm-base-url"
                      style={{ color: "var(--ink-secondary)" }}
                      className="mb-1 block text-xs font-medium"
                    >
                      Local Base URL
                    </label>
                    <input
                      id="dev-local-llm-base-url"
                      type="url"
                      value={localBaseUrl}
                      onChange={(e) => setLocalBaseUrl(e.target.value)}
                      style={{
                        backgroundColor: "var(--bg-surface)",
                        borderColor: "var(--border-hairline)",
                        color: "var(--ink-primary)",
                      }}
                      className="w-full rounded-xl border px-3 py-1.5 text-xs focus:outline-none"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="dev-local-llm-model"
                      style={{ color: "var(--ink-secondary)" }}
                      className="mb-1 block text-xs font-medium"
                    >
                      Local Model
                    </label>
                    <input
                      id="dev-local-llm-model"
                      type="text"
                      value={localModel}
                      onChange={(e) => setLocalModel(e.target.value)}
                      style={{
                        backgroundColor: "var(--bg-surface)",
                        borderColor: "var(--border-hairline)",
                        color: "var(--ink-primary)",
                      }}
                      className="w-full rounded-xl border px-3 py-1.5 text-xs focus:outline-none"
                    />
                  </div>
                </div>

                <div>
                  <div className="mb-1 flex items-center justify-between">
                    <label
                      htmlFor="dev-local-llm-key"
                      style={{ color: "var(--ink-secondary)" }}
                      className="text-xs font-medium"
                    >
                      Local API Key (optional)
                    </label>
                    {devSettings.local_llm.has_api_key && (
                      <button
                        type="button"
                        onClick={() => {
                          setClearLocalApiKey((prev) => !prev);
                          setLocalApiKeyInput("");
                        }}
                        style={{ color: "var(--ink-muted)" }}
                        className="text-[11px] font-medium underline"
                      >
                        {clearLocalApiKey ? "Will clear saved key" : "Clear Local Key"}
                      </button>
                    )}
                  </div>
                  <input
                    id="dev-local-llm-key"
                    type="password"
                    autoComplete="off"
                    value={localApiKeyInput}
                    disabled={clearLocalApiKey}
                    onChange={(e) => setLocalApiKeyInput(e.target.value)}
                    placeholder={
                      clearLocalApiKey
                        ? "Saved key will be removed on Save"
                        : devSettings.local_llm.has_api_key
                          ? `Saved (${devSettings.local_llm.api_key_preview}) — leave blank to keep`
                          : "Optional bearer token"
                    }
                    style={{
                      backgroundColor: "var(--bg-surface)",
                      borderColor: "var(--border-hairline)",
                      color: "var(--ink-primary)",
                    }}
                    className="w-full rounded-xl border px-3 py-1.5 text-xs focus:outline-none disabled:opacity-50"
                  />
                </div>
              </div>

              <hr style={{ borderColor: "var(--border-hairline)" }} />

              {/* Remote LLM Section */}
              <div className="space-y-3">
                <h3
                  style={{ color: "var(--ink-secondary)" }}
                  className="text-xs font-semibold tracking-wide uppercase"
                >
                  Remote OpenAI-Compatible LLM
                </h3>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label
                      htmlFor="dev-llm-base-url"
                      style={{ color: "var(--ink-secondary)" }}
                      className="mb-1 block text-xs font-medium"
                    >
                      Base URL
                    </label>
                    <input
                      id="dev-llm-base-url"
                      type="url"
                      value={baseUrl}
                      onChange={(e) => setBaseUrl(e.target.value)}
                      required
                      style={{
                        backgroundColor: "var(--bg-surface)",
                        borderColor: "var(--border-hairline)",
                        color: "var(--ink-primary)",
                      }}
                      className="w-full rounded-xl border px-3 py-1.5 text-xs focus:outline-none"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="dev-llm-model"
                      style={{ color: "var(--ink-secondary)" }}
                      className="mb-1 block text-xs font-medium"
                    >
                      Model
                    </label>
                    <input
                      id="dev-llm-model"
                      type="text"
                      value={model}
                      onChange={(e) => setModel(e.target.value)}
                      required
                      style={{
                        backgroundColor: "var(--bg-surface)",
                        borderColor: "var(--border-hairline)",
                        color: "var(--ink-primary)",
                      }}
                      className="w-full rounded-xl border px-3 py-1.5 text-xs focus:outline-none"
                    />
                  </div>
                </div>

                <div>
                  <div className="mb-1 flex items-center justify-between">
                    <label
                      htmlFor="dev-llm-api-key"
                      style={{ color: "var(--ink-secondary)" }}
                      className="text-xs font-medium"
                    >
                      API Key
                    </label>
                    {devSettings.llm.has_api_key && (
                      <button
                        type="button"
                        onClick={() => {
                          setClearApiKey((prev) => !prev);
                          setApiKeyInput("");
                        }}
                        style={{ color: "var(--ink-muted)" }}
                        className="text-[11px] font-medium underline"
                      >
                        {clearApiKey ? "Will clear saved key" : "Clear Key"}
                      </button>
                    )}
                  </div>
                  <input
                    id="dev-llm-api-key"
                    type="password"
                    autoComplete="off"
                    value={apiKeyInput}
                    disabled={clearApiKey}
                    onChange={(e) => setApiKeyInput(e.target.value)}
                    placeholder={
                      clearApiKey
                        ? "Saved key will be removed on Save"
                        : devSettings.llm.has_api_key
                          ? `Saved (${devSettings.llm.api_key_preview}) — leave blank to keep`
                          : "Enter API key (e.g. sk-...)"
                    }
                    style={{
                      backgroundColor: "var(--bg-surface)",
                      borderColor: "var(--border-hairline)",
                      color: "var(--ink-primary)",
                    }}
                    className="w-full rounded-xl border px-3 py-1.5 text-xs focus:outline-none disabled:opacity-50"
                  />
                </div>
              </div>

              <hr style={{ borderColor: "var(--border-hairline)" }} />

              {/* TTS Engine Section */}
              <div className="space-y-3">
                <h3
                  style={{ color: "var(--ink-secondary)" }}
                  className="text-xs font-semibold tracking-wide uppercase"
                >
                  TTS Engine
                </h3>

                <div>
                  <label
                    htmlFor="dev-tts-provider"
                    style={{ color: "var(--ink-secondary)" }}
                    className="mb-1 block text-xs font-medium"
                  >
                    Provider
                  </label>
                  <select
                    id="dev-tts-provider"
                    value={provider}
                    onChange={(e) => setProvider(e.target.value as TTSProviderName)}
                    style={{
                      backgroundColor: "var(--bg-surface)",
                      borderColor: "var(--border-hairline)",
                      color: "var(--ink-primary)",
                    }}
                    className="w-full rounded-xl border px-3 py-1.5 text-xs focus:outline-none"
                  >
                    <option value="kokoro">kokoro — Default Local ONNX (~330 MB)</option>
                    <option value="piper">piper — Fast Local ONNX Fallback</option>
                    <option value="cloud_ws">cloud_ws — Optional Cloud WebSocket</option>
                  </select>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label
                      htmlFor="dev-tts-voice"
                      style={{ color: "var(--ink-secondary)" }}
                      className="mb-1 block text-xs font-medium"
                    >
                      Voice
                    </label>
                    <input
                      id="dev-tts-voice"
                      type="text"
                      value={voice}
                      onChange={(e) => setVoice(e.target.value)}
                      style={{
                        backgroundColor: "var(--bg-surface)",
                        borderColor: "var(--border-hairline)",
                        color: "var(--ink-primary)",
                      }}
                      className="w-full rounded-xl border px-3 py-1.5 text-xs focus:outline-none"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="dev-tts-speed"
                      style={{ color: "var(--ink-secondary)" }}
                      className="mb-1 block text-xs font-medium"
                    >
                      Speed (0.5 – 2.0)
                    </label>
                    <input
                      id="dev-tts-speed"
                      type="number"
                      min={0.5}
                      max={2.0}
                      step={0.05}
                      value={speed}
                      onChange={(e) => setSpeed(e.target.value)}
                      style={{
                        backgroundColor: "var(--bg-surface)",
                        borderColor: "var(--border-hairline)",
                        color: "var(--ink-primary)",
                      }}
                      className="w-full rounded-xl border px-3 py-1.5 text-xs tabular-nums focus:outline-none"
                    />
                  </div>
                </div>

                {provider === "cloud_ws" && (
                  <div
                    style={{
                      backgroundColor: "var(--bg-subtle)",
                      borderColor: "var(--border-hairline)",
                    }}
                    className="space-y-3 rounded-xl border p-3"
                  >
                    <div>
                      <label
                        htmlFor="dev-tts-cloud-url"
                        style={{ color: "var(--ink-secondary)" }}
                        className="mb-1 block text-xs font-medium"
                      >
                        Cloud WebSocket URL
                      </label>
                      <input
                        id="dev-tts-cloud-url"
                        type="text"
                        value={cloudWsUrl}
                        onChange={(e) => setCloudWsUrl(e.target.value)}
                        placeholder="wss://api.example.com/tts/ws"
                        style={{
                          backgroundColor: "var(--bg-surface)",
                          borderColor: "var(--border-hairline)",
                          color: "var(--ink-primary)",
                        }}
                        className="w-full rounded-xl border px-3 py-1.5 text-xs focus:outline-none"
                      />
                    </div>
                    <div>
                      <div className="mb-1 flex items-center justify-between">
                        <label
                          htmlFor="dev-tts-cloud-key"
                          style={{ color: "var(--ink-secondary)" }}
                          className="text-xs font-medium"
                        >
                          Cloud TTS API Key
                        </label>
                        {devSettings.tts.has_cloud_api_key && (
                          <button
                            type="button"
                            onClick={() => {
                              setClearCloudApiKey((prev) => !prev);
                              setCloudApiKeyInput("");
                            }}
                            style={{ color: "var(--ink-muted)" }}
                            className="text-[11px] font-medium underline"
                          >
                            {clearCloudApiKey ? "Will clear saved key" : "Clear Cloud Key"}
                          </button>
                        )}
                      </div>
                      <input
                        id="dev-tts-cloud-key"
                        type="password"
                        autoComplete="off"
                        value={cloudApiKeyInput}
                        disabled={clearCloudApiKey}
                        onChange={(e) => setCloudApiKeyInput(e.target.value)}
                        placeholder={
                          clearCloudApiKey
                            ? "Saved cloud key will be removed on Save"
                            : devSettings.tts.has_cloud_api_key
                              ? `Saved (${devSettings.tts.cloud_api_key_preview}) — leave blank to keep`
                              : "Enter Cloud TTS API key"
                        }
                        style={{
                          backgroundColor: "var(--bg-surface)",
                          borderColor: "var(--border-hairline)",
                          color: "var(--ink-primary)",
                        }}
                        className="w-full rounded-xl border px-3 py-1.5 text-xs focus:outline-none disabled:opacity-50"
                      />
                    </div>
                  </div>
                )}
              </div>

              <div
                style={{
                  backgroundColor: "var(--bg-subtle)",
                  borderColor: "var(--border-hairline)",
                  color: "var(--ink-secondary)",
                }}
                className="flex items-start gap-2 rounded-xl border px-3 py-2.5 text-[11px]"
              >
                <ShieldCheck
                  style={{ color: "var(--ok-border)" }}
                  className="mt-0.5 h-4 w-4 shrink-0"
                />
                <p>
                  Defaults load from root <code>.env</code> (gitignored); runtime overrides save to{" "}
                  <code>backend/.local/settings.json</code>. Raw dataset rows never leave this
                  machine.
                </p>
              </div>

              <div className="flex items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={closeDevSettings}
                  style={{
                    backgroundColor: "var(--bg-surface)",
                    borderColor: "var(--border-hairline)",
                    color: "var(--ink-secondary)",
                  }}
                  className="rounded-xl border px-3.5 py-1.5 text-xs font-medium transition hover:opacity-80"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSaving}
                  style={{
                    backgroundColor: "var(--btn-primary-bg)",
                    color: "var(--btn-primary-fg)",
                  }}
                  className="rounded-xl px-4 py-1.5 text-xs font-medium transition hover:opacity-90 disabled:opacity-50"
                >
                  {isSaving ? "Saving..." : "Save Overrides"}
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
