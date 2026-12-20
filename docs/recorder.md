# How recording works

A run produces one ordered set of full snapshots. The editor, timeline, inspector and call tree share a client-side playhead. Choosing a step changes an index in memory without recompiling or asking the server for more data. The trade-off is larger traces, especially for deep recursion.

1. [FastAPI](../backend/main.py) validates the request and watches for disconnects. The [launcher](../rewind) serves the built UI and API on one loopback origin.
2. [The recorder](../backend/trace.py) writes a temporary main.cpp and compiles with GCC using C++23, debug symbols and no optimization. It drives GDB through MI3, beginning with a temporary breakpoint at main.
3. [The embedded GDB command](../backend/snapshot.py) walks user frames and lexical scopes. Internal finish breakpoints distinguish invocations that reuse the same stack position. Standard-library internals are skipped where possible.
4. [Value readers](../backend/gdb_values.py) capture bounded values. [Address matching](../backend/gdb_memory.py) links only a unique observed target of compatible type at the same stop.
5. [The player](../frontend/src/player.ts) keeps the recording tied to the submitted source and input. A new edit cancels pending work and clears the old recording.

![Memory view connecting parameters in add to storage in main](media/memory.png)

## What the observations mean

- A highlighted line is the current source location. A preceding line may have caused the observed change. The recorder hides non-argument locals declared on or after the current line to reduce misleading stack garbage. This heuristic can also hide valid values.
- Frame IDs are scoped to one run. The tree contains invocations observed up to the playhead. The stack contains frames present at that stop. Skipped calls, inline frames and exceptional unwinding can limit attribution. No missing frame is treated as proof of a return value.
- A pointer’s own address and its stored pointer value are different. A reference reports the referent address. Unknown pointers remain unmatched, including pointers outside the captured prefix. Raw pointer values are never followed to discover targets. Storage reuse can produce coincident addresses.
- History groups equal consecutive displayed values for the same invocation, name, type and declaration line. Gaps indicate missing observations. Even identical values across two stops cannot prove continuity of object lifetime.
- Built-in arrays, libstdc++ std::array and std::vector capture up to 64 scalar elements. Vectors use the implementation’s start, finish and capacity fields. std::string reads up to 256 bytes using its known buffer layout, with UTF-8 replacement for invalid bytes. Packed vector<bool>, nested containers and unknown layouts can appear unavailable. Container reads depend on valid objects and compatible debug information.

## HTTP and CLI

With the local server running, submit a program from the repository root.

```sh
.venv/bin/python -c 'import json, pathlib; print(json.dumps({"source": pathlib.Path("examples/prefix.cpp").read_text(), "stdin": "1 2 3 4 5"}))' |
  curl --fail-with-body --json @- http://127.0.0.1:8000/api/trace

.venv/bin/python backend/trace.py examples/prefix.cpp --stdin examples/prefix.txt
```

POST /api/trace accepts a JSON object with nonblank `source`, optional `stdin` and an integer `limit` from 1 through 500. Source and input each allow 64 KiB of UTF-8. Input defaults to EOF. Hosts and browser origins are restricted to the local workspace. Responses of at least 1 KiB support gzip.

Each step has `frames`, innermost first. A frame carries `function`, one-based `line`, `callId` and `locals`. Each local has a name, type and declaration line, with optional argument and storage information. The value is a display string, an array of displayed elements with a length, or an unavailable status. A link records kind and address. An optional target specifies a callId, zero-based local position and optional element index. See [the TypeScript contract](../frontend/src/trace.ts).

| Result | Meaning |
| --- | --- |
| exited-normally, exited | Normal or nonzero exit with exitCode |
| signal-received, exited-signalled | The signal may follow the final recorded location |
| compile-error | Diagnostics and empty steps, without program output |
| step-limit | Recording stopped immediately at the requested count |
| trace-limit | Complete steps retained before the depth or size bound |

These results use HTTP 200. Validation failures use 422, blocked origins 403, timeouts 504, missing tools 503 and recorder errors 500.

## Operational limits

Compilation and recording each have 15 seconds. The default is 500 stops. Capture is limited to 128 visible frames, 1 MiB per serialized snapshot and 8 MiB of serialized snapshots in total. These limits do not bound process memory. A Linux FIFO drains stdout and stderr together, retaining the first 65,536 bytes. Excess output sets outputTruncated. Buffered writes may be absent on a partial run. Compiler diagnostics are also bounded.

There is no sandbox. Disk writes, arbitrary descendants and other system effects are not contained. Never expose the native runner through a public listener or tunnel.
