"""Loopback API for recording trusted C++23 programs."""
import asyncio

from fastapi import FastAPI, HTTPException, Request
from pydantic import BaseModel, ConfigDict, Field, field_validator
from starlette.middleware.gzip import GZipMiddleware
from starlette.middleware.trustedhost import TrustedHostMiddleware

from backend.trace import trace

app = FastAPI(title="Rewind", docs_url=None, redoc_url=None)
app.add_middleware(GZipMiddleware, minimum_size=1024, compresslevel=7)
app.add_middleware(TrustedHostMiddleware, allowed_hosts=["127.0.0.1", "localhost"])

MAX_SOURCE_BYTES = 64 * 1024
LOCAL_ORIGINS = {
    f"http://{host}:{port}"
    for host in ("127.0.0.1", "localhost")
    for port in (8000, 5173)
}


class TraceRequest(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)

    source: str
    stdin: str = ""
    limit: int = Field(default=500, ge=1, le=500)

    @field_validator("stdin")
    @classmethod
    def validate_input(cls, stdin: str) -> str:
        if len(stdin.encode("utf-8")) > MAX_SOURCE_BYTES:
            raise ValueError("Program input exceeds 64 KiB of UTF-8.")
        return stdin

    @field_validator("source")
    @classmethod
    def validate_source(cls, source: str) -> str:
        if not source.strip():
            raise ValueError("Provide nonblank C++ source.")
        if len(source.encode("utf-8")) > MAX_SOURCE_BYTES:
            raise ValueError("Source exceeds 64 KiB of UTF-8.")
        return source  # Leading blank lines count toward debugger locations.


async def wait_for_disconnect(request: Request) -> None:
    # FastAPI has consumed the validated JSON body before calling the route.
    while (await request.receive())["type"] != "http.disconnect":
        continue


@app.post("/api/trace")
async def run_trace(request: Request, body: TraceRequest) -> dict:
    # Browser requests must come from the local API or the Vite proxy.
    origin = request.headers.get("origin")
    if origin is not None and origin not in LOCAL_ORIGINS:
        raise HTTPException(403, "Browser origin is not allowed.")
    recording = asyncio.create_task(trace(body.source, body.limit, stdin=body.stdin))
    disconnect = asyncio.create_task(wait_for_disconnect(request))
    try:
        done, _ = await asyncio.wait((recording, disconnect), return_when=asyncio.FIRST_COMPLETED)
        if recording in done:
            return recording.result()
        raise HTTPException(499, "Client disconnected.")
    except TimeoutError as error:
        raise HTTPException(504, "Compilation or recording timed out.") from error
    except FileNotFoundError as error:
        if error.filename in ("g++", "gdb"):
            raise HTTPException(503, f"Install {error.filename} and check PATH.") from error
        raise HTTPException(500, "Recorder file missing.") from error
    except (RuntimeError, ValueError, ConnectionError) as error:
        raise HTTPException(500, f"GDB recording failed. {error}") from error
    except OSError as error:
        raise HTTPException(500, f"Recorder I/O failed. {error.strerror}") from error
    finally:
        # Await the recorder's subprocess cleanup even when the browser leaves.
        recording.cancel()
        disconnect.cancel()
        await asyncio.gather(recording, disconnect, return_exceptions=True)
