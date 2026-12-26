"""Standalone launcher for the Twiggy Genie MCP Server.

Usage:
    python -m backend.app.mcp_standalone
"""

import uvicorn

from backend.app.config import get_settings
from backend.app.database import init_db
from backend.app.mcp_server import build_mcp_asgi_app


def create_standalone_mcp_app():
    init_db()
    settings = get_settings()
    return build_mcp_asgi_app(streamable_http_path=settings.mcp_path)


app = create_standalone_mcp_app()

if __name__ == "__main__":
    settings = get_settings()
    uvicorn.run(
        "backend.app.mcp_standalone:app",
        host=settings.host,
        port=settings.port,
        reload=False,
    )
