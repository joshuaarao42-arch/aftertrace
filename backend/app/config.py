from functools import lru_cache
from typing import Literal

from pydantic import field_validator, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

INSECURE_DEFAULT_SECRET = "dev-only-insecure-secret-change-me"


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", env_file_encoding="utf-8", extra="ignore")

    environment: Literal["development", "test", "production"] = "development"
    database_url: str = "sqlite:///./aftertrace.db"
    session_secret: str = INSECURE_DEFAULT_SECRET
    session_ttl_days: int = 14
    cors_origins: str = "http://localhost:3000,http://127.0.0.1:3000"
    cookie_secure: bool | None = None
    cookie_domain: str | None = None
    cookie_samesite: Literal["lax", "strict", "none"] = "lax"
    login_rate_limit: int = 10  # failed attempts per 15 minutes per IP+email
    db_pool_size: int = 5
    db_max_overflow: int = 5

    @field_validator("database_url")
    @classmethod
    def normalise_db_url(cls, v: str) -> str:
        v = v.strip()
        # Neon / Heroku style URLs -> explicit psycopg 3 driver
        if v.startswith("postgres://"):
            v = "postgresql+psycopg://" + v[len("postgres://"):]
        elif v.startswith("postgresql://"):
            v = "postgresql+psycopg://" + v[len("postgresql://"):]
        return v

    @model_validator(mode="after")
    def check_production(self):
        if self.environment == "production":
            weak = self.session_secret == INSECURE_DEFAULT_SECRET or "change-me" in self.session_secret.lower()
            if weak or len(self.session_secret) < 32:
                raise ValueError("SESSION_SECRET must be set to a random value of at least 32 characters in production")
            if self.database_url.startswith("sqlite"):
                raise ValueError("DATABASE_URL must point to PostgreSQL in production")
        return self

    @property
    def secure_cookies(self) -> bool:
        if self.cookie_secure is not None:
            return self.cookie_secure
        return self.environment == "production"

    @property
    def cors_origin_list(self) -> list[str]:
        return [o.strip().rstrip("/") for o in self.cors_origins.split(",") if o.strip()]


@lru_cache
def get_settings() -> Settings:
    return Settings()
