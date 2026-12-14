from contextlib import asynccontextmanager
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy import inspect

from app.config import settings
from app.database import Base, SessionLocal, engine
from app.routers import auth, dashboard, products, security, transfers
from app.security.rate_limit import RateLimitMiddleware
from app.simulator import router as simulator_router
from seed import seed_database


@asynccontextmanager
async def lifespan(_: FastAPI):
    inspector = inspect(engine)
    existing_tables = set(inspector.get_table_names())
    needs_reset = False
    if existing_tables:
        if "signing_keys" not in existing_tables or "audit_logs" not in existing_tables:
            needs_reset = True
        elif "simulator_results" in existing_tables:
            sim_cols = {c["name"] for c in inspector.get_columns("simulator_results")}
            if "stages_json" not in sim_cols:
                needs_reset = True
    if needs_reset:
        Base.metadata.drop_all(bind=engine)
    Base.metadata.create_all(bind=engine)
    db = SessionLocal()
    try:
        seed_database(db, force_reset=False)
    finally:
        db.close()
    yield


app = FastAPI(
    title=settings.APP_NAME,
    version="1.0.0",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins_list,
    allow_origin_regex=settings.CORS_ORIGIN_REGEX or None,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)
app.add_middleware(RateLimitMiddleware, max_requests=240, window_seconds=60)

app.include_router(auth.router)
app.include_router(products.router)
app.include_router(transfers.router)
app.include_router(security.router)
app.include_router(dashboard.router)
app.include_router(simulator_router.router)


@app.get("/api/health")
def health_check():
    return {"status": "healthy", "service": "PROOFCHAIN"}
