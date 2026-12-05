"""Application configuration, root .env consolidation, and secure local settings persistence."""

from __future__ import annotations

import json
import os
import secrets
import threading
from pathlib import Path
from urllib.parse import urlparse

from pydantic import BaseModel, ConfigDict, Field, SecretStr
from pydantic_settings import BaseSettings, SettingsConfigDict

from app.schemas.settings import (
    DevSettingsResponse,
    DevStatusResponse,
    LLMModeName,
    LLMSettingsPublic,
    LocalLLMSettingsPublic,
    SettingsResponse,
    SettingsUpdateRequest,
    TTSProviderName,
    TTSSettingsPublic,
)

BACKEND_DIR = Path(__file__).resolve().parent.parent
REPO_ROOT = BACKEND_DIR.parent
DATA_DIR = BACKEND_DIR / "data"
DEFAULT_ENV_FILE = REPO_ROOT / ".env"
DEFAULT_SETTINGS_PATH = BACKEND_DIR / ".local" / "settings.json"
DEFAULT_CACHE_PATH = BACKEND_DIR / ".local" / "explain_cache.db"
DEFAULT_MODELS_DIR = BACKEND_DIR / ".local" / "models"
MAX_UPLOAD_BYTES = 5 * 1024 * 1024  # 5 MiB

_LOCAL_HOSTNAMES = frozenset({"localhost", "127.0.0.1", "::1"})


class EnvSettings(BaseSettings):
    """Typed single-source environment configuration loaded from repo-root .env."""

    model_config = SettingsConfigDict(
        env_prefix="JAMOVAI_",
        env_file_encoding="utf-8",
        extra="ignore",
    )

    dev_settings_enabled: bool = False

    local_llm_enabled: bool = False
    local_llm_base_url: str = "http://127.0.0.1:11434/v1"
    local_llm_model: str = "local-model-placeholder"
    local_llm_api_key: SecretStr = SecretStr("")

    llm_base_url: str = "https://api.openai.com/v1"
    llm_model: str = "gpt-4o-mini"
    llm_api_key: SecretStr = SecretStr("")

    tts_provider: TTSProviderName = "kokoro"
    tts_voice: str = "af_heart"
    tts_speed: float = Field(default=1.0, ge=0.5, le=2.0)
    tts_cloud_ws_url: str = ""
    tts_cloud_api_key: SecretStr = SecretStr("")


class _StoredLocalLLMSettings(BaseModel):
    model_config = ConfigDict(extra="ignore")

    enabled: bool = False
    base_url: str = "http://127.0.0.1:11434/v1"
    model: str = "local-model-placeholder"
    api_key: str = ""


class _StoredLLMSettings(BaseModel):
    model_config = ConfigDict(extra="ignore")

    base_url: str = "https://api.openai.com/v1"
    model: str = "gpt-4o-mini"
    api_key: str = ""


class _StoredTTSSettings(BaseModel):
    model_config = ConfigDict(extra="ignore")

    provider: TTSProviderName = "kokoro"
    voice: str = "af_heart"
    speed: float = Field(default=1.0, ge=0.5, le=2.0)
    cloud_ws_url: str = ""
    cloud_api_key: str = ""


class StoredSettings(BaseModel):
    model_config = ConfigDict(extra="ignore")

    local_llm: _StoredLocalLLMSettings = Field(default_factory=_StoredLocalLLMSettings)
    llm: _StoredLLMSettings = Field(default_factory=_StoredLLMSettings)
    tts: _StoredTTSSettings = Field(default_factory=_StoredTTSSettings)


def get_env_file_path() -> Path:
    """Resolve root .env file path, honoring JAMOVAI_ENV_FILE for isolated tests."""
    override = os.environ.get("JAMOVAI_ENV_FILE", "").strip()
    if override:
        return Path(override)
    return DEFAULT_ENV_FILE


def load_env_settings(env_file: Path | None = None) -> EnvSettings:
    """Load typed settings from process env + consolidated root .env file."""
    target = env_file if env_file is not None else get_env_file_path()
    return EnvSettings(_env_file=str(target))  # type: ignore[call-arg]


def get_settings_path() -> Path:
    """Resolve settings path, honoring JAMOVAI_SETTINGS_PATH for isolated tests."""
    override = os.environ.get("JAMOVAI_SETTINGS_PATH", "").strip()
    if override:
        return Path(override)
    return DEFAULT_SETTINGS_PATH


def get_cache_path() -> Path:
    """Resolve Tier-1 SQLite concept cache path, honoring JAMOVAI_CACHE_PATH."""
    override = os.environ.get("JAMOVAI_CACHE_PATH", "").strip()
    if override:
        return Path(override)
    return DEFAULT_CACHE_PATH


def get_models_dir() -> Path:
    """Resolve local gitignored ML/TTS models directory, honoring JAMOVAI_MODELS_DIR."""
    override = os.environ.get("JAMOVAI_MODELS_DIR", "").strip()
    if override:
        return Path(override)
    return DEFAULT_MODELS_DIR


def mask_secret(secret: str) -> str:
    """Return a non-reversible masked preview of a secret key."""
    if not secret:
        return ""
    if len(secret) < 10:
        return "****"
    return f"{secret[:3]}...{secret[-4:]}"


def _is_localhost_url(url: str) -> bool:
    host = (urlparse(url.strip()).hostname or "").lower()
    return host in _LOCAL_HOSTNAMES


class SettingsStore:
    """Env-first, 0600-protected JSON persistence for developer-overridden settings."""

    def __init__(self, path: Path | None = None, env_file: Path | None = None) -> None:
        self._explicit_path = path
        self._explicit_env_file = env_file
        self._lock = threading.Lock()

    @property
    def path(self) -> Path:
        return self._explicit_path if self._explicit_path is not None else get_settings_path()

    def load_env(self) -> EnvSettings:
        return load_env_settings(self._explicit_env_file)

    def is_dev_settings_enabled(self) -> bool:
        return bool(self.load_env().dev_settings_enabled)

    def _from_env(self, env: EnvSettings) -> StoredSettings:
        return StoredSettings(
            local_llm=_StoredLocalLLMSettings(
                enabled=env.local_llm_enabled,
                base_url=env.local_llm_base_url.strip(),
                model=env.local_llm_model.strip(),
                api_key=env.local_llm_api_key.get_secret_value().strip(),
            ),
            llm=_StoredLLMSettings(
                base_url=env.llm_base_url.strip(),
                model=env.llm_model.strip(),
                api_key=env.llm_api_key.get_secret_value().strip(),
            ),
            tts=_StoredTTSSettings(
                provider=env.tts_provider,
                voice=env.tts_voice.strip(),
                speed=float(env.tts_speed),
                cloud_ws_url=env.tts_cloud_ws_url.strip(),
                cloud_api_key=env.tts_cloud_api_key.get_secret_value().strip(),
            ),
        )

    def load_raw(self) -> StoredSettings:
        """Load effective settings: root .env defaults overlaid with optional local JSON."""
        base = self._from_env(self.load_env())
        target = self.path
        if not target.exists():
            return base
        try:
            raw_text = target.read_text(encoding="utf-8")
            data = json.loads(raw_text)
            if not isinstance(data, dict):
                return base
            merged = base.model_dump()
            for section in ("local_llm", "llm", "tts"):
                override_section = data.get(section)
                if isinstance(override_section, dict):
                    merged[section].update(override_section)
            return StoredSettings.model_validate(merged)
        except (OSError, json.JSONDecodeError, ValueError):
            return base

    def get_public(self) -> SettingsResponse:
        with self._lock:
            stored = self.load_raw()
        return self._to_public(stored)

    def get_dev_public(self) -> DevSettingsResponse:
        with self._lock:
            env = self.load_env()
            stored = self.load_raw()
        return self._to_dev_public(stored, dev_settings_enabled=env.dev_settings_enabled)

    def get_dev_status(self) -> DevStatusResponse:
        with self._lock:
            env = self.load_env()
            stored = self.load_raw()

        if stored.local_llm.enabled and stored.local_llm.base_url.strip():
            llm_mode: LLMModeName = "local"
            llm_configured = True
        elif stored.llm.base_url.strip() and (
            bool(stored.llm.api_key.strip()) or _is_localhost_url(stored.llm.base_url)
        ):
            llm_mode = "remote"
            llm_configured = True
        else:
            llm_mode = "fallback"
            llm_configured = False

        return DevStatusResponse(
            dev_settings_enabled=env.dev_settings_enabled,
            llm_mode=llm_mode,
            llm_configured=llm_configured,
            tts_provider=stored.tts.provider,
        )

    def _apply_patch(self, stored: StoredSettings, patch: SettingsUpdateRequest) -> StoredSettings:
        if patch.local_llm is not None:
            if patch.local_llm.enabled is not None:
                stored.local_llm.enabled = bool(patch.local_llm.enabled)
            if patch.local_llm.base_url is not None:
                stored.local_llm.base_url = patch.local_llm.base_url.strip()
            if patch.local_llm.model is not None:
                stored.local_llm.model = patch.local_llm.model.strip()
            if patch.local_llm.clear_api_key:
                stored.local_llm.api_key = ""
            elif patch.local_llm.api_key is not None:
                stored.local_llm.api_key = patch.local_llm.api_key.strip()

        if patch.llm is not None:
            if patch.llm.base_url is not None:
                stored.llm.base_url = patch.llm.base_url.strip()
            if patch.llm.model is not None:
                stored.llm.model = patch.llm.model.strip()
            if patch.llm.clear_api_key:
                stored.llm.api_key = ""
            elif patch.llm.api_key is not None:
                stored.llm.api_key = patch.llm.api_key.strip()

        if patch.tts is not None:
            if patch.tts.provider is not None:
                stored.tts.provider = patch.tts.provider
            if patch.tts.voice is not None:
                stored.tts.voice = patch.tts.voice.strip()
            if patch.tts.speed is not None:
                stored.tts.speed = float(patch.tts.speed)
            if patch.tts.cloud_ws_url is not None:
                stored.tts.cloud_ws_url = patch.tts.cloud_ws_url.strip()
            if patch.tts.clear_cloud_api_key:
                stored.tts.cloud_api_key = ""
            elif patch.tts.cloud_api_key is not None:
                stored.tts.cloud_api_key = patch.tts.cloud_api_key.strip()

        return stored

    def update(self, patch: SettingsUpdateRequest) -> SettingsResponse:
        with self._lock:
            stored = self._apply_patch(self.load_raw(), patch)
            self._write_atomic(stored)
            return self._to_public(stored)

    def update_dev(self, patch: SettingsUpdateRequest) -> DevSettingsResponse:
        with self._lock:
            env = self.load_env()
            stored = self._apply_patch(self.load_raw(), patch)
            self._write_atomic(stored)
            return self._to_dev_public(stored, dev_settings_enabled=env.dev_settings_enabled)

    def _write_atomic(self, stored: StoredSettings) -> None:
        target = self.path
        parent = target.parent
        parent.mkdir(parents=True, exist_ok=True)
        os.chmod(parent, 0o700)

        payload = json.dumps(stored.model_dump(), indent=2) + "\n"
        tmp_path = parent / f".{target.name}.{secrets.token_hex(6)}.tmp"
        fd = os.open(tmp_path, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
        try:
            with os.fdopen(fd, "w", encoding="utf-8") as handle:
                handle.write(payload)
                handle.flush()
                os.fsync(handle.fileno())
            os.chmod(tmp_path, 0o600)
            os.replace(tmp_path, target)
            os.chmod(target, 0o600)
        except Exception:
            if tmp_path.exists():
                tmp_path.unlink(missing_ok=True)
            raise

    @staticmethod
    def _to_public(stored: StoredSettings) -> SettingsResponse:
        return SettingsResponse(
            llm=LLMSettingsPublic(
                base_url=stored.llm.base_url,
                model=stored.llm.model,
                has_api_key=bool(stored.llm.api_key),
                api_key_preview=mask_secret(stored.llm.api_key),
            ),
            tts=TTSSettingsPublic(
                provider=stored.tts.provider,
                voice=stored.tts.voice,
                speed=stored.tts.speed,
                cloud_ws_url=stored.tts.cloud_ws_url,
                has_cloud_api_key=bool(stored.tts.cloud_api_key),
                cloud_api_key_preview=mask_secret(stored.tts.cloud_api_key),
            ),
        )

    @classmethod
    def _to_dev_public(
        cls,
        stored: StoredSettings,
        *,
        dev_settings_enabled: bool,
    ) -> DevSettingsResponse:
        pub = cls._to_public(stored)
        return DevSettingsResponse(
            dev_settings_enabled=dev_settings_enabled,
            local_llm=LocalLLMSettingsPublic(
                enabled=stored.local_llm.enabled,
                base_url=stored.local_llm.base_url,
                model=stored.local_llm.model,
                has_api_key=bool(stored.local_llm.api_key),
                api_key_preview=mask_secret(stored.local_llm.api_key),
            ),
            llm=pub.llm,
            tts=pub.tts,
        )
