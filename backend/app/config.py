import os
from typing import List
from pydantic_settings import BaseSettings


def _normalize_database_url(url: str) -> str:
    if url.startswith("postgres://"):
        return url.replace("postgres://", "postgresql+psycopg://", 1)
    if url.startswith("postgresql://") and "+psycopg" not in url:
        return url.replace("postgresql://", "postgresql+psycopg://", 1)
    return url


def _parse_cors_origins() -> List[str]:
    raw = os.getenv("CORS_ORIGINS", "")
    defaults = [
        "http://localhost:5173",
        "http://127.0.0.1:5173",
        "http://localhost:3000",
        "http://127.0.0.1:3000",
    ]
    frontend_url = os.getenv("FRONTEND_URL", "").strip().rstrip("/")
    if frontend_url and frontend_url not in defaults:
        defaults.append(frontend_url)
    if raw.strip():
        for item in raw.split(","):
            origin = item.strip().rstrip("/")
            if origin and origin not in defaults:
                defaults.append(origin)
    return defaults


class Settings(BaseSettings):
    APP_NAME: str = "PROOFCHAIN — Secure Product Identity & Supply-Chain Custody Verification"
    DATABASE_URL: str = _normalize_database_url(os.getenv("DATABASE_URL", "sqlite:///./proofchain.db"))
    JWT_SECRET_KEY: str = os.getenv(
        "JWT_SECRET_KEY",
        "proofchain-hackathon-2026-super-secret-jwt-key-change-in-prod",
    )
    JWT_ALGORITHM: str = "HS256"
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 720
    CORS_ORIGINS: List[str] = _parse_cors_origins()
    CORS_ORIGIN_REGEX: str = os.getenv("CORS_ORIGIN_REGEX", r"https://.*\.vercel\.app")
    DUPLICATE_SCAN_WINDOW_SECONDS: int = 300
    IMPOSSIBLE_TRAVEL_SPEED_KMH: float = 800.0


settings = Settings()
