"""Serve only the built workspace and the API on the same loopback origin."""
from pathlib import Path

from starlette.datastructures import Headers
from starlette.responses import Response
from starlette.staticfiles import StaticFiles
from starlette.types import Scope

from backend.main import app

DIST = Path(__file__).resolve().parents[1] / "frontend" / "dist"


class Workspace(StaticFiles):
    async def get_response(self, path: str, scope: Scope) -> Response:
        headers = Headers(scope=scope)
        asset = path.startswith("assets/")
        # Vite's build step packs immutable assets once. Avoid compressing the
        # editor again on every cold browser request.
        packed = (asset and path.endswith((".js", ".css")) and "range" not in headers
                  and "gzip" in (s.strip() for s in headers.get("accept-encoding", "").split(",")))
        response = await super().get_response(path + ".gz" if packed else path, scope)
        response.headers["cache-control"] = "public, max-age=31536000, immutable" if asset else "no-cache"
        if asset:
            response.headers.add_vary_header("Accept-Encoding")
        if packed:
            response.headers["content-encoding"] = "gzip"
            response.headers["content-type"] = "text/javascript" if path.endswith(".js") else "text/css"
        response.headers["x-frame-options"] = "DENY"
        response.headers["referrer-policy"] = "no-referrer"
        response.headers["content-security-policy"] = (
            "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; "
            "worker-src 'self' blob:; frame-ancestors 'none'; base-uri 'none'; object-src 'none'"
        )
        return response


app.mount("/", Workspace(directory=DIST, html=True), name="workspace")
