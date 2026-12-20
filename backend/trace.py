"""Compile a trusted, single-file C++ program and record source-level stops."""
import argparse
import asyncio
import json
import os
import signal
import tempfile
from collections.abc import Iterator
from contextlib import contextmanager
from pathlib import Path

from pygdbmi.gdbmiparser import parse_response

SNAPSHOT = Path(__file__).with_name("snapshot.py").resolve()
MAX_OUTPUT_BYTES = 65536
MAX_TRACE_BYTES = 8 * 1024 * 1024
SNAPSHOT_PREFIX = b"^done,snapshot="


@contextmanager
def capture_output(path: Path) -> Iterator[bytearray]:
    """Drain both target streams, retaining only the prefix and one overflow byte."""
    os.mkfifo(path, mode=0o600)
    # Linux permits opening both ends before GDB launches the target. A read-only
    # descriptor would repeatedly signal EOF until the first writer connected.
    fd = os.open(path, os.O_RDWR | os.O_NONBLOCK)
    loop = asyncio.get_running_loop()
    data = bytearray()

    def drain() -> bool:
        try:
            chunk = os.read(fd, MAX_OUTPUT_BYTES)
        except BlockingIOError:
            return False
        data.extend(chunk[:MAX_OUTPUT_BYTES + 1 - len(data)])
        return bool(chunk)

    try:
        # Read one chunk per callback so a noisy program cannot starve the timeout.
        loop.add_reader(fd, drain)
        yield data
        while len(data) <= MAX_OUTPUT_BYTES and drain():
            pass
    finally:
        loop.remove_reader(fd)
        os.close(fd)


async def command(gdb: asyncio.subprocess.Process, request: str, *, resume: bool = False) -> dict:
    gdb.stdin.write((request + "\n").encode())
    await gdb.stdin.drain()
    expected = b"*stopped" if resume else b"^done"
    while line := await gdb.stdout.readline():
        # Ignore prompts, progress and stream records, including GDB's source echo.
        if not line.startswith((expected, b"^error")):
            continue
        if resume and line.startswith(b'*stopped,reason="end-stepping-range",'):
            # The snapshot command checks the actual source location. Ignore
            # duplicated frame/argument data in ordinary step notifications.
            return {"reason": "end-stepping-range"}
        if line.startswith(SNAPSHOT_PREFIX):
            # Our command returns one MI-quoted ASCII JSON string. Unquote it
            # first, then decode the typed snapshot using the native JSON parser.
            payload = json.loads(line[len(SNAPSHOT_PREFIX):])
            return {**json.loads(payload), "encodedBytes": len(payload)}
        record = parse_response(line.decode(errors="replace"))
        message = record["message"]
        if message == "error":
            raise RuntimeError(record["payload"]["msg"])
        if message == ("stopped" if resume else "done"):
            return record["payload"] or {}
    raise RuntimeError("GDB closed before responding")


async def record(gdb: asyncio.subprocess.Process, limit: int, has_input: bool) -> dict:
    await command(gdb, "-break-insert -t main")
    input_file = "input" if has_input else "/dev/null"
    stop = await command(gdb, f'-interpreter-exec console "run < {input_file} > output 2>&1"',
                         resume=True)
    steps = []
    remaining = MAX_TRACE_BYTES
    while True:
        reason = stop.get("reason", "unknown")
        if reason.startswith("exited") or reason == "signal-received":
            return {"steps": steps, "status": reason, "signal": stop.get("signal-name"),
                    "exitCode": int(stop.get("exit-code", "0"), 8)
                    if reason in ("exited", "exited-normally") else None}
        snapshot = await command(gdb, "-rewind-snapshot")
        if snapshot.get("external"):
            stop = await command(gdb, "-exec-finish", resume=True)
            continue
        remaining -= snapshot.pop("encodedBytes")
        if snapshot.get("limited") or remaining < 0:
            return {"steps": steps, "status": "trace-limit"}
        steps.append(snapshot)
        # A further step could block or cause a side effect outside the trace.
        if len(steps) >= limit:
            return {"steps": steps, "status": "step-limit"}
        stop = await command(gdb, "-exec-step", resume=True)


async def compiler_output(compiler: asyncio.subprocess.Process) -> bytes:
    data = bytearray()
    while chunk := await compiler.stderr.read(MAX_OUTPUT_BYTES):
        data.extend(chunk[:MAX_OUTPUT_BYTES + 1 - len(data)])
    await compiler.wait()
    if len(data) > MAX_OUTPUT_BYTES:
        return data[:MAX_OUTPUT_BYTES] + b"\n[Diagnostics truncated at 64 KiB]\n"
    return data


async def trace(source: str, limit: int = 500, *, stdin: str = "") -> dict:
    with tempfile.TemporaryDirectory(prefix="rewind-") as directory:
        root = Path(directory)
        (root / "main.cpp").write_text(source, encoding="utf-8")
        if stdin:
            (root / "input").write_bytes(stdin.encode("utf-8"))
        compiler = await asyncio.create_subprocess_exec(
            "g++", "-std=c++23", "-O0", "-g", "-fmax-errors=8", "main.cpp", "-o", "program",
            cwd=root, stderr=asyncio.subprocess.PIPE, start_new_session=True)
        try:
            diagnostics = await asyncio.wait_for(compiler_output(compiler), 15)
        finally:
            if compiler.returncode is None:
                try:
                    os.killpg(compiler.pid, signal.SIGKILL)
                except ProcessLookupError:
                    pass
                await compiler.communicate()
        if compiler.returncode:
            return {"status": "compile-error", "diagnostics": diagnostics.decode(errors="replace"),
                    "steps": []}

        with capture_output(root / "output") as data:
            result = await debug(root, limit)
        result["output"] = data[:MAX_OUTPUT_BYTES].decode(errors="replace")
        if len(data) > MAX_OUTPUT_BYTES:
            result["outputTruncated"] = True
        return result


async def debug(root: Path, limit: int) -> dict:
    gdb = await asyncio.create_subprocess_exec(
        "gdb", "-nx", "-q", "--interpreter=mi3", "-iex", "set debuginfod enabled off",
        "-iex", "set auto-load off", "-ex", "set confirm off", "-ex", "skip -gfi /usr/*",
        "-ex", "set print frame-arguments none", "-ex", "catch catch",
        "-ex", "skip -rfu ^(std::|__gnu_cxx::|__cxxabiv1::)",
        "-x", str(SNAPSHOT), "./program", cwd=root, start_new_session=True,
        stdin=asyncio.subprocess.PIPE, stdout=asyncio.subprocess.PIPE, limit=2**22)
    try:
        return await asyncio.wait_for(record(gdb, limit, (root / "input").is_file()), 15)
    finally:
        if gdb.returncode is None:
            try:
                await asyncio.wait_for(gdb.communicate(b"-gdb-exit\n"), 1)
            except (TimeoutError, asyncio.CancelledError) as error:
                if gdb.returncode is None:
                    gdb.kill()
                await gdb.communicate()
                if isinstance(error, asyncio.CancelledError):
                    raise


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("source", type=Path)
    parser.add_argument("--stdin", type=Path, help="Read program input from a UTF-8 file")
    args = parser.parse_args()
    try:
        stdin = args.stdin.read_text() if args.stdin else ""
        print(json.dumps(asyncio.run(trace(args.source.read_text(), stdin=stdin)), indent=2))
    except (RuntimeError, OSError) as error:
        parser.error(str(error) or type(error).__name__)
