import json
import os
from typing import List
from pydantic_settings import BaseSettings


def _normalize_database_url(url: str) -> str:
    if url.startswith("postgres://"):
        return url.replace("postgres://", "postgresql+psycopg://", 1)
    if url.startswith("postgresql://") and "+psycopg" not in url:
        return url.replace("postgresql://", "postgresql+psycopg://", 1)
    return url


class Settings(BaseSettings):
    APP_NAME: str = "PROOFCHAIN — Secure Product Identity & Supply-Chain Custody Verification"
    DATABASE_URL: str = _normalize_database_url(os.getenv("DATABASE_URL", "sqlite:///./proofchain.db"))
    JWT_SECRET_KEY: str = os.getenv(
        "JWT_SECRET_KEY",
        "proofchain-hackathon-2026-super-secret-jwt-key-change-in-prod",
    )
    JWT_ALGORITHM: str = "HS256"
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 720
    # Store as plain str so pydantic-settings never fails JSON-parsing comma-separated origins
    CORS_ORIGINS: str = ""
    FRONTEND_URL: str = ""
    CORS_ORIGIN_REGEX: str = r"https://.*\.vercel\.app"
    DUPLICATE_SCAN_WINDOW_SECONDS: int = 300
    IMPOSSIBLE_TRAVEL_SPEED_KMH: float = 800.0

    @property
    def cors_origins_list(self) -> List[str]:
        origins = [
            "http://localhost:5173",
            "http://127.0.0.1:5173",
            "http://localhost:3000",
            "http://127.0.0.1:3000",
        ]
        if self.FRONTEND_URL.strip():
            url = self.FRONTEND_URL.strip().rstrip("/")
            if url not in origins:
                origins.append(url)
        raw = self.CORS_ORIGINS.strip()
        if raw:
            items: List[str] = []
            if raw.startswith("["):
                try:
                    parsed = json.loads(raw)
                    if isinstance(parsed, list):
                        items = [str(x) for x in parsed]
                except json.JSONDecodeError:
                    items = raw.split(",")
            else:
                items = raw.split(",")
            for item in items:
                clean = item.strip().rstrip("/")
                if clean and clean not in origins:
                    origins.append(clean)
        return origins


settings = Settings()
