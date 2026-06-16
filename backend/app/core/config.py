"""Konfiguracja z env/.env (pydantic-settings). Singleton `settings` używany w całej apce."""

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )

    app_name: str = "Modul Rentownosci API"
    app_version: str = "0.1.0"
    database_url: str = "postgresql+psycopg2://user:password123@localhost:8000/app_database"
    cors_origins: str = "http://localhost:8080,http://127.0.0.1:8080,http://localhost:5500,http://127.0.0.1:5500"

    @property
    def parsed_cors_origins(self) -> list[str]:
        return [origin.strip() for origin in self.cors_origins.split(",") if origin.strip()]


settings = Settings()
