from __future__ import annotations

import logging

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from sqlalchemy import text
from starlette.exceptions import HTTPException as StarletteHTTPException

from app.config import get_settings
from app.db import engine
from app.routers import auth, runs, scenarios, templates
from app.security import CSRF_HEADER

log = logging.getLogger("aftertrace")
settings = get_settings()

app = FastAPI(
    title="AFTERTRACE API",
    version="1.0.0",
    description="Consequence simulation API. All simulation results are deterministic calculations from user-defined rules.",
    docs_url="/api/docs" if settings.environment != "production" else None,
    redoc_url=None,
    openapi_url="/api/openapi.json" if settings.environment != "production" else None,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origin_list,
    allow_credentials=True,
    allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE"],
    allow_headers=["Content-Type", "X-AfterTrace-Client"],
)

UNSAFE = {"POST", "PUT", "PATCH", "DELETE"}


@app.middleware("http")
async def csrf_and_headers(request: Request, call_next):
    # Cookie-authenticated state changes must carry a custom header. Browsers only send
    # custom headers cross-origin after a CORS preflight, which our CORS policy denies
    # for unknown origins, so forged cross-site form posts are rejected here.
    if request.method in UNSAFE and request.url.path.startswith("/api/") and request.headers.get(CSRF_HEADER) != "web":
        return JSONResponse({"detail": "Missing or invalid client header."}, status_code=403)
    response = await call_next(request)
    response.headers.setdefault("X-Content-Type-Options", "nosniff")
    response.headers.setdefault("Referrer-Policy", "strict-origin-when-cross-origin")
    response.headers.setdefault("X-Frame-Options", "DENY")
    if request.url.path.startswith("/api/") and "cache-control" not in response.headers:
        response.headers["Cache-Control"] = "no-store"
    return response


@app.exception_handler(RequestValidationError)
async def validation_handler(request: Request, exc: RequestValidationError):
    errors = []
    for e in exc.errors():
        loc = [str(p) for p in e.get("loc", []) if p not in ("body",)]
        errors.append({"path": ".".join(loc), "message": e.get("msg", "Invalid value").removeprefix("Value error, ")})
    return JSONResponse(status_code=422, content={"detail": {"message": "Some fields are invalid.", "fields": errors}})


@app.exception_handler(StarletteHTTPException)
async def http_handler(request: Request, exc: StarletteHTTPException):
    return JSONResponse(status_code=exc.status_code, content={"detail": exc.detail}, headers=getattr(exc, "headers", None))


@app.exception_handler(Exception)
async def unhandled(request: Request, exc: Exception):  # pragma: no cover
    log.exception("Unhandled error on %s %s", request.method, request.url.path)
    return JSONResponse(status_code=500, content={"detail": "Something went wrong on the server. Please try again."})


@app.get("/api/health", tags=["meta"])
def health():
    try:
        with engine.connect() as conn:
            conn.execute(text("SELECT 1"))
        db_ok = True
    except Exception:  # pragma: no cover
        db_ok = False
    return JSONResponse({"status": "ok" if db_ok else "degraded", "database": db_ok}, status_code=200 if db_ok else 503)


app.include_router(auth.router)
app.include_router(templates.router)
app.include_router(scenarios.router)
app.include_router(runs.router)
