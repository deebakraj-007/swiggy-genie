"""Application settings loaded from environment variables."""

from functools import lru_cache
from pathlib import Path
from typing import List

from pydantic_settings import BaseSettings, SettingsConfigDict


PROJECT_ROOT = Path(__file__).resolve().parents[2]
DATA_DIR = PROJECT_ROOT / "data"


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=str(PROJECT_ROOT / ".env"),
        env_file_encoding="utf-8",
        extra="ignore",
    )

    app_env: str = "development"
    app_name: str = "Twiggy Genie"
    app_version: str = "1.0.0"

    jwt_secret_key: str = "dev-only-change-me-in-production-twiggy-genie-secret-key"
    jwt_algorithm: str = "HS256"
    jwt_expire_minutes: int = 10080

    database_url: str = f"sqlite:///{(DATA_DIR / 'twiggy_genie.db').as_posix()}"

    supabase_url: str = ""
    supabase_anon_key: str = ""
    supabase_service_role_key: str = ""

    gemini_api_key: str = ""
    gemini_model: str = "gemini-2.5-flash"
    genie_local_fallback: bool = False

    order_confirmation_ttl_seconds: int = 600
    high_value_confirmation_threshold: float = 2000.0
    default_tax_rate: float = 0.05

    cors_origins: str = "http://localhost:5173,http://127.0.0.1:5173"

    host: str = "0.0.0.0"
    port: int = 8000
    mcp_path: str = "/mcp"
    mcp_public_url: str = "http://localhost:8000/mcp"

    @property
    def cors_origin_list(self) -> List[str]:
        origins = [o.strip() for o in self.cors_origins.split(",") if o.strip()]
        return origins or ["*"]

    @property
    def normalized_database_url(self) -> str:
        url = (self.database_url or "").strip()
        if not url:
            DATA_DIR.mkdir(parents=True, exist_ok=True)
            return f"sqlite:///{(DATA_DIR / 'twiggy_genie.db').as_posix()}"
        # Support Heroku/Render style postgres:// URLs
        if url.startswith("postgres://"):
            return "postgresql://" + url[len("postgres://"):]
        return url

    @property
    def is_sqlite(self) -> bool:
        return self.normalized_database_url.startswith("sqlite")


@lru_cache
def get_settings() -> Settings:
    return Settings()
