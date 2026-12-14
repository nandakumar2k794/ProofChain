import os
from pydantic_settings import BaseSettings


class Settings(BaseSettings):
    APP_NAME: str = "PROOFCHAIN — Secure Product Identity & Supply-Chain Custody Verification"
    DATABASE_URL: str = os.getenv("DATABASE_URL", "sqlite:///./proofchain.db")
    JWT_SECRET_KEY: str = os.getenv(
        "JWT_SECRET_KEY",
        "proofchain-hackathon-2026-super-secret-jwt-key-change-in-prod",
    )
    JWT_ALGORITHM: str = "HS256"
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 720
    CORS_ORIGINS: list[str] = [
        "http://localhost:5173",
        "http://127.0.0.1:5173",
        "http://localhost:3000",
        "http://127.0.0.1:3000",
    ]
    DUPLICATE_SCAN_WINDOW_SECONDS: int = 300  # 5 minutes
    IMPOSSIBLE_TRAVEL_SPEED_KMH: float = 800.0  # km/h threshold


settings = Settings()
