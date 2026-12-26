"""Main FastAPI application assembling REST API and mounted MCP server (/mcp)."""

from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy import func

from backend.app.config import get_settings
from backend.app.database import SessionLocal, init_db
from backend.app.mcp_server import build_mcp_asgi_app, mcp_server
from backend.app.models import Dish, Restaurant
from backend.app.routers import auth, cart, catalog, chat, eval_api, orders

settings = get_settings()

# Build the official MCP Streamable HTTP app once so session_manager initializes cleanly.
mcp_asgi_app = build_mcp_asgi_app(streamable_http_path="/")


@asynccontextmanager
async def lifespan(_app: FastAPI):
    init_db()
    async with mcp_server.session_manager.run():
        yield


app = FastAPI(
    title=settings.app_name,
    version=settings.app_version,
    description=(
        "Twiggy Genie — AI-powered food ordering platform with FastAPI REST API, "
        "Gemini function-calling agent, backend safety guardrails, and an official "
        "Python MCP Server mounted at /mcp."
    ),
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origin_list,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.get("/api/health", tags=["Health"])
def health_check():
    db = SessionLocal()
    try:
        rest_count = db.query(func.count(Restaurant.id)).scalar() or 0
        dish_count = db.query(func.count(Dish.id)).scalar() or 0
    finally:
        db.close()
    return {
        "status": "ok",
        "app": settings.app_name,
        "version": settings.app_version,
        "environment": settings.app_env,
        "gemini_configured": bool((settings.gemini_api_key or "").strip()),
        "genie_local_fallback": bool(settings.genie_local_fallback),
        "mcp_path": settings.mcp_path,
        "restaurants": rest_count,
        "dishes": dish_count,
        "dataset_loaded": rest_count > 0 and dish_count > 0,
    }


# Register REST routers
app.include_router(auth.router)
app.include_router(catalog.router)
app.include_router(cart.router)
app.include_router(orders.router)
app.include_router(chat.router)
app.include_router(eval_api.router)

# Mount official Python MCP Server (Streamable HTTP + Bearer JWT auth) at /mcp
app.mount(settings.mcp_path, mcp_asgi_app)


class _MCPTrailingSlashRewrite:
    """Allow POST/GET/DELETE to /mcp (without trailing slash) with zero 307 redirect."""

    def __init__(self, asgi_app, mcp_path: str):
        self.asgi_app = asgi_app
        self.mcp_path = mcp_path.rstrip("/")

    async def __call__(self, scope, receive, send):
        if scope["type"] == "http" and scope.get("path") == self.mcp_path:
            scope = dict(scope)
            scope["path"] = f"{self.mcp_path}/"
            if "raw_path" in scope and scope["raw_path"] == self.mcp_path.encode("ascii"):
                scope["raw_path"] = f"{self.mcp_path}/".encode("ascii")
        await self.asgi_app(scope, receive, send)


# Wrap FastAPI app so both /mcp and /mcp/ hit the mounted MCP server directly.
app.add_middleware(_MCPTrailingSlashRewrite, mcp_path=settings.mcp_path)
