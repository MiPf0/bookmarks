"""Application configuration loaded from environment variables."""

from __future__ import annotations

from dataclasses import dataclass
from pathlib import Path

from pydantic_settings import BaseSettings, SettingsConfigDict


@dataclass(frozen=True)
class ProviderSpec:
    name: str
    base_url: str
    api_key: str
    free: bool


DEFAULT_MODEL_CHAIN: tuple[str, ...] = (
    "groq:llama-3.3-70b-versatile",
    "groq:openai/gpt-oss-20b",
    "google:gemini-2.5-flash-lite",
    "google:gemini-2.5-flash",
    "nvidia:nvidia/nemotron-3-super-120b-a12b",
    "openrouter:nvidia/nemotron-3-super-120b-a12b:free",
    "openrouter:google/gemini-2.5-flash-lite",
)


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )

    host: str = "0.0.0.0"
    port: int = 8033
    data_dir: Path = Path("./data")
    static_dir: Path = Path("./frontend/dist")
    extension_dir: Path = Path("./chrome-extension")
    log_level: str = "INFO"

    # LLM configuration (reuses the same env var names as socialmedia-hub)
    llm_mode: str = "prefer-free"  # free-only | prefer-free | any
    groq_api_key: str = ""
    gemini_api_key: str = ""
    nvidia_api_key: str = ""
    openrouter_api_key: str = ""
    llm_models: str = ""  # Optional comma-separated "provider:model" overrides
    enrichment_concurrency: int = 3
    fetch_timeout_seconds: float = 12.0

    @property
    def db_path(self) -> Path:
        return self.data_dir / "bookmarks.db"

    def provider_specs(self) -> dict[str, ProviderSpec]:
        return {
            "groq": ProviderSpec(
                name="groq",
                base_url="https://api.groq.com/openai/v1",
                api_key=self.groq_api_key.strip(),
                free=True,
            ),
            "google": ProviderSpec(
                name="google",
                base_url="https://generativelanguage.googleapis.com/v1beta/openai",
                api_key=self.gemini_api_key.strip(),
                free=True,
            ),
            "nvidia": ProviderSpec(
                name="nvidia",
                base_url="https://integrate.api.nvidia.com/v1",
                api_key=self.nvidia_api_key.strip(),
                free=True,
            ),
            "openrouter": ProviderSpec(
                name="openrouter",
                base_url="https://openrouter.ai/api/v1",
                api_key=self.openrouter_api_key.strip(),
                free=False,
            ),
        }

    def model_chain(self) -> list[tuple[str, str]]:
        raw = (
            [item.strip() for item in self.llm_models.split(",") if item.strip()]
            if self.llm_models.strip()
            else list(DEFAULT_MODEL_CHAIN)
        )
        pairs: list[tuple[str, str]] = []
        for entry in raw:
            if ":" not in entry:
                continue
            provider, model = entry.split(":", 1)
            pairs.append((provider.strip().lower(), model.strip()))
        return pairs

    def active_providers(self) -> list[str]:
        return [name for name, spec in self.provider_specs().items() if spec.api_key]
