"""Schemas for local BYOK, Local LLM, TTS, and developer-gated settings."""

from typing import Literal

from pydantic import BaseModel, ConfigDict, Field

TTSProviderName = Literal["kokoro", "piper", "cloud_ws"]
LLMModeName = Literal["local", "remote", "fallback"]


class LocalLLMSettingsPublic(BaseModel):
    model_config = ConfigDict(extra="forbid")

    enabled: bool
    base_url: str
    model: str
    has_api_key: bool
    api_key_preview: str


class LLMSettingsPublic(BaseModel):
    model_config = ConfigDict(extra="forbid")

    base_url: str
    model: str
    has_api_key: bool
    api_key_preview: str


class TTSSettingsPublic(BaseModel):
    model_config = ConfigDict(extra="forbid")

    provider: TTSProviderName
    voice: str
    speed: float
    cloud_ws_url: str
    has_cloud_api_key: bool
    cloud_api_key_preview: str


class SettingsResponse(BaseModel):
    model_config = ConfigDict(extra="forbid")

    llm: LLMSettingsPublic
    tts: TTSSettingsPublic


class DevSettingsResponse(BaseModel):
    model_config = ConfigDict(extra="forbid")

    dev_settings_enabled: bool
    local_llm: LocalLLMSettingsPublic
    llm: LLMSettingsPublic
    tts: TTSSettingsPublic


class DevStatusResponse(BaseModel):
    model_config = ConfigDict(extra="forbid")

    dev_settings_enabled: bool
    llm_mode: LLMModeName
    llm_configured: bool
    tts_provider: TTSProviderName


class LocalLLMSettingsUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    enabled: bool | None = None
    base_url: str | None = None
    model: str | None = None
    api_key: str | None = None
    clear_api_key: bool = False


class LLMSettingsUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    base_url: str | None = None
    model: str | None = None
    api_key: str | None = None
    clear_api_key: bool = False


class TTSSettingsUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    provider: TTSProviderName | None = None
    voice: str | None = None
    speed: float | None = Field(default=None, ge=0.5, le=2.0)
    cloud_ws_url: str | None = None
    cloud_api_key: str | None = None
    clear_cloud_api_key: bool = False


class SettingsUpdateRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    local_llm: LocalLLMSettingsUpdate | None = None
    llm: LLMSettingsUpdate | None = None
    tts: TTSSettingsUpdate | None = None
