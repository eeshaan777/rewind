# Rewind

**Record C++23 locally. Step backward through the values, calls and pointers that got you here.**

[![Verify Rewind](https://github.com/eeshaan777/rewind/actions/workflows/check.yml/badge.svg)](https://github.com/eeshaan777/rewind/actions/workflows/check.yml)

Run ordinary C++ once, then scrub backward through a binary search, follow a pointer into a caller’s array, or revisit a recursive call after it leaves the stack. GCC and GDB capture the values. Playback needs no live debugger, network service or model key.

[Watch the walkthrough](docs/media/rewind.mp4) · [How recording works](docs/recorder.md) · [Tests and measurements](docs/verification.md)

![Rewind at the first binary search comparison, with low, mid and high marked on the array](docs/media/search.png)

## Run locally

Use Linux with GCC supporting C++23, GDB with embedded Python and MI3, Python 3.14, uv, Node 22 and npm. GDB must be allowed to trace its own child processes.

**Run trusted code only.** Programs execute with your user permissions. Keep the server on loopback. Replaying a stop cannot undo a program’s side effects.

Clone and start Rewind from a terminal.

```sh
git clone https://github.com/eeshaan777/rewind.git
cd rewind
./rewind
```

The launcher prepares a local virtual environment, installs dependencies, builds the UI and serves [Rewind on port 8000](http://127.0.0.1:8000/). The first build needs package registry access. Set `PYTHON` to your Python executable if needed. Press Ctrl+C in the terminal to stop.

## Themes

Use the palette beside the keyboard button to switch themes during replay. **Graphite** is the default. **System** follows your OS light or dark preference. The browser remembers your theme locally, and switching keeps your edits and playhead intact.

| Paper | Lagoon |
| --- | --- |
| [![Paper with warm white editor and violet guides](docs/media/paper.png)](docs/media/paper.png) | [![Lagoon with dark teal panels and mint accents](docs/media/lagoon.png)](docs/media/lagoon.png) |

## Try a search

1. Open **Binary search**. The initial view is a bundled recording. No C++ runs on page load.
2. Click **Run** or press Ctrl+Enter. Click line number **9** to reach the first comparison. The middle index is 3 and the value is 12.
3. Click **9** again. The middle index moves to 5, where the value is 23. Select **mid** to revisit either observation.
4. Change the target and run again. Use **Index guides** to choose which integer values to display as indices. Editing removes the example’s preset guides.

Amber marks the current debugger location. Mint identifies new or changed values relative to the preceding recorded stop, even when seeking backward. **Step notes** describes those observations. **Program output** covers the entire run.

| Example | What to try |
| --- | --- |
| Binary search | Click an array cell to follow its recorded values. |
| Fibonacci | Select an active call to inspect its frame. Select a dashed earlier node to visit its first stop. |
| Pointers & references | Open Memory and follow `item` to the matching cell of `prices` in `main`. |
| Vector sort | Step backward from the sorted vector, then forward to see which cells changed. |
| Prefix sums | Open Input, enter `10 20 30 40 50` and run. At the last step, the final sum is 150. |

![Fibonacci with the active stack highlighted in the recorded call tree](docs/media/calls.png)

## Follow a pointer across frames

In **Pointers & references**, select the destination of `item`. Rewind moves to the caller and highlights the cell whose address and type match. A null pointer stays visibly separate from an address without a known target.

![Reference and pointer matches across the active stack](docs/media/memory.png)

## Under the hood

GCC builds the submitted source with debug symbols. Python drives GDB over MI3 and collects snapshots at source stops. FastAPI sends one compressed recording to the React workspace. A shared Zustand playhead updates Monaco, arrays, call frames and variable histories without further requests.

On the [documented benchmark](docs/verification.md), binary search took 198 ms to compile, record and serialize. Scrubbing a 121-variable trace took 1.65 ms median from slider input through layout, excluding paint. Full snapshots make seeking simple at the cost of memory on deep traces.

## Controls

| Action | Control |
| --- | --- |
| Record or cancel | Ctrl+Enter or Escape |
| Step or play | Left, Right or Space outside the editor and interactive controls |
| Jump to either end | Focus the timeline and press Home or End |
| Set a playback marker | Click the gutter or press F9 in the editor |
| Next or previous marker | F8 or Shift+F8 |
| Step over or out | F10 or Shift+F10 |
| Resize | Drag the divider, or focus it and use Left and Right |
| Help | Press ? outside the editor |

The folder and download buttons open and save local source files. Drafts stay in memory until reload. Editing source or input invalidates its recording. Markers pause replay only.

## Scope

Rewind targets trusted, single-file, single-threaded programs with scalars, built-in arrays, pointers, references and selected libstdc++ containers. It records debugger stops, which can repeat or skip lines. It cannot prove initialization, object lifetime or pointer validity. See [recording limits and the API](docs/recorder.md) before interpreting a trace.

For development, run `./rewind build` once. Start `.venv/bin/python -m uvicorn backend.main:app --host 127.0.0.1 --port 8000` in one terminal and `cd frontend && npm run dev` in another. Open [the Vite workspace](http://127.0.0.1:5173/).
