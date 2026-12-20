"""Measure native recordings through the ASGI API on Linux, excluding network I/O."""
import argparse
import asyncio
import hashlib
import json
import resource
import statistics
import subprocess
import sys
import time
from pathlib import Path

import httpx

from backend.main import app

CASES = {
    name: (Path(f"examples/{name}.cpp").read_text(), "exited-normally")
    for name in ("search", "fibonacci", "references", "vector", "prefix")
}
CASES.update({
    "loop": ("""int main() {
    int i = 0;
    while (i < 600)
        ++i;
    return 0;
}""", "step-limit"),
    "array": ("""int main() {
    int a[64] = {1, 2, 3};
    int i = 0;
    while (i < 600) {
        a[i % 64] = i;
        ++i;
    }
    return 0;
}""", "step-limit"),
    "recursion": ("""int count(int n) {
    if (n == 0) return 0;
    return count(n - 1);
}
int main() {
    return count(40);
}""", "exited-normally"),
})


def fingerprint(result: dict) -> str:
    # ASLR can move objects between processes. Compare the address relationships
    # and all observed values while replacing addresses with run-local labels.
    addresses = {"0x0": "null"}

    def mapped(obj, key):
        if key in obj:
            obj[key] = addresses.setdefault(obj[key], str(len(addresses)))

    for step in result["steps"]:
        for frame in step["frames"]:
            for item in frame["locals"]:
                mapped(item, "address")
                mapped(item, "dataAddress")
                if "link" in item:
                    mapped(item["link"], "address")
                    mapped(item, "value")
    normalized = json.dumps(result, sort_keys=True, separators=(",", ":")).encode()
    return hashlib.sha256(normalized).hexdigest()[:12]


async def measure(name: str, runs: int) -> dict:
    source, status = CASES[name]
    body = {"source": source}
    if name == "prefix":
        body["stdin"] = Path("examples/prefix.txt").read_text()
    async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app),
                                 base_url="http://127.0.0.1:8000",
                                 headers={"Accept-Encoding": "gzip"}) as client:
        times, expected = [], None
        for _ in range(runs + 1):
            start = time.perf_counter()
            response = await client.post("/api/trace", json=body)
            times.append(round((time.perf_counter() - start) * 1000, 2))
            response.raise_for_status()
            result = response.json()
            assert result["status"] == status, result["status"]
            digest = fingerprint(result)
            assert expected in (None, digest), f"Unstable recording for {name}"
            expected = digest
    return {
        "case": name, "steps": len(result["steps"]), "samplesMs": times[1:],
        "medianMs": statistics.median(times[1:]), "jsonBytes": len(response.content),
        "gzipBytes": int(response.headers["content-length"]), "normalizedSha256": digest,
        "peakApiKiB": resource.getrusage(resource.RUSAGE_SELF).ru_maxrss,
        "peakChildKiB": resource.getrusage(resource.RUSAGE_CHILDREN).ru_maxrss,
    }


def benchmark(runs: int, output: Path | None) -> None:
    results = []
    for name in CASES:
        # Linux ru_maxrss is a high-water mark, so isolate workloads in fresh
        # processes. The child peak is the largest individual child, not a sum.
        raw = subprocess.check_output([sys.executable, "-m", "benchmarks.trace_api",
                                       "--case", name, "--runs", str(runs)])
        r = json.loads(raw)
        results.append(r)
        print(f"{name:10} median {r['medianMs']:7.1f} ms  {r['steps']:3} stops  "
              f"{r['jsonBytes']:7} JSON bytes  {r['gzipBytes']:5} gzip bytes  "
              f"RSS API/child {r['peakApiKiB']}/{r['peakChildKiB']} KiB  {r['normalizedSha256']}",
              flush=True)
    if output:
        output.write_text(json.dumps(results, indent=2) + "\n")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--runs", type=int, default=9)
    parser.add_argument("--case", choices=list(CASES))
    parser.add_argument("--json", type=Path, help="Write individual samples for every workload")
    args = parser.parse_args()
    if args.runs < 1:
        parser.error("--runs must be positive")
    if args.case:
        print(json.dumps(asyncio.run(measure(args.case, args.runs))))
    else:
        benchmark(args.runs, args.json)
