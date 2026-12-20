"""Refresh the source, optional stdin and matching native result of each example."""
import asyncio
import json
from pathlib import Path

from backend.trace import trace

EXAMPLES = ("search", "fibonacci", "references", "vector", "prefix")
DEST = Path("frontend/src/recordings")


async def record(name: str) -> None:
    source = Path(f"examples/{name}.cpp").read_text(encoding="utf-8")
    path = Path(f"examples/{name}.txt")
    stdin = path.read_text(encoding="utf-8") if path.exists() else ""
    result = await trace(source, stdin=stdin)
    if result["status"] != "exited-normally":
        raise RuntimeError(f"{name} failed: {result['status']}")
    bundle = {"source": source, "stdin": stdin, "result": result}
    (DEST / f"{name}.json").write_text(json.dumps(bundle, separators=(",", ":")) + "\n")
    print(f"{name}: {len(result['steps'])} steps, {result['output'].strip()}")


async def main() -> None:
    DEST.mkdir(exist_ok=True)
    for name in EXAMPLES:
        await record(name)


if __name__ == "__main__":
    asyncio.run(main())
