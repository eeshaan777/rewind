# Verifying Rewind

## Local checks

Run from a fresh checkout with ports 8000 and 5173 available. The test harness starts and stops its own servers. Use a Linux session where GDB can trace its child processes.

```sh
./rewind build
(cd frontend && npx playwright install --only-shell chromium)
./rewind check
```

The check builds the production bundle, runs native Python and HTTP tests, drives Chromium against Vite and FastAPI, then checks the single-server launch. The production suite verifies asset compression, delayed editor loading and automated accessibility checks across eight views. It cannot assess whether someone new to the app understands the controls.

To verify a change manually, run Binary search and find the two comparisons on line 9. Expect (low, mid, high) to move from (0, 3, 6) to (4, 5, 6) and output to show `Found at index 5`. Edit the return statement to reference a missing identifier and run again. Expect a clickable diagnostic and a disabled timeline. Restore the example to recover the matching recording.

If a recording fails, try the command-line recorder first. Check the Python support in GDB with `gdb -nx -batch -ex 'python print(gdb.MICommand)'`. A ptrace permission failure means the environment cannot perform the native test. Do not turn off system protections to run it.

## Measurements

These samples were collected on Linux with an Intel Core 5 210H, GCC 16.2.1, GDB 18.1, Python 3.14.8 and Node 22.23.4. They describe one machine. The [API samples](measurements/api.json) include compilation, GDB, ASGI serialization and HTTPX decoding in process, excluding network I/O. Each case ran once to warm up and three times for timing.

| Workload | Stops | Median ms | Gzip bytes |
| --- | ---: | ---: | ---: |
| Binary search | 15 | 197.65 | 416 |
| Fibonacci | 39 | 217.59 | 687 |
| References | 17 | 192.36 | 619 |
| Vector sort | 10 | 495.75 | 508 |
| Prefix sums | 32 | 732.17 | 548 |
| Scalar loop | 500 | 295.92 | 1,756 |
| 64-element array loop | 500 | 380.92 | 3,724 |
| Recursive count(40) | 124 | 297.77 | 3,683 |

The measurements include the Linux peak resident set for the benchmark process and the largest individual child. These peaks cannot be added to infer simultaneous RAM usage. The digest normalizes relocated addresses while preserving address relationships.

The [browser samples](measurements/browser.ndjson) use three fresh Chromium contexts and the production server. Controls appeared in 53–77 ms. The first highlighted source line appeared in 434–459 ms. Both timings measure DOM availability since navigation.

Each scrub test discards ten warm-up seeks, then measures 100 slider inputs through state commit and synchronous layout, excluding paint. The table uses the median of the three run summaries.

| Workload | Median ms | p95 ms |
| --- | ---: | ---: |
| Binary search | 1.15 | 2.90 |
| 121 scalar locals and 64 cells | 1.65 | 2.10 |

To repeat the measurements with a new output directory, run

```sh
results=$(mktemp -d)
.venv/bin/python -m benchmarks.trace_api --runs 3 --json "$results/api.json"
(cd frontend && REWIND_BENCH_RESULTS="$results/browser.ndjson" npm run bench)
echo "$results"
```

## Refresh the release

Regenerate the five native recordings after changing the examples or trace contract. The showcase command uses Chromium and FFmpeg with libx264 to record the working app. It adds a visible mouse pointer to the video. The ZIP exporter selects public project files independently of Git.

```sh
.venv/bin/python -m frontend.record_example
./rewind check
(cd frontend && npm run showcase)
.venv/bin/python scripts/release.py
(cd release && sha256sum -c rewind-1.0.0.zip.sha256)
```
