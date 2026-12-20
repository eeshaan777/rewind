"""Loaded inside GDB, where Python can inspect lexical scopes and types."""
import json
import os
import sys

import gdb

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from gdb_memory import resolve_links, variables

# Stay below the MI reader's 4 MiB line limit even after quoting the JSON.
MAX_STEP_BYTES = 1024 * 1024
MAX_FRAMES = 128
TOO_LARGE = {"snapshot": '{"limited":true}'}


class CallEnd(gdb.FinishBreakpoint):
    """Expire this invocation without inserting an extra playback stop."""
    ended = False

    def stop(self) -> bool:
        self.ended = True
        return False

    def out_of_scope(self) -> None:
        self.ended = True


class Snapshot(gdb.MICommand):
    def __init__(self) -> None:
        super().__init__("-rewind-snapshot")
        self.next_id = 1
        self.active: list[tuple[str, int, CallEnd | None]] = []

    def identify(self, frames: list[dict], native: list[gdb.Frame]) -> None:
        # Walk from main outward so replacing a caller also retires its children.
        # Siblings can reuse the same stack slot, function and even return PC.
        for depth, (item, frame) in enumerate(zip(reversed(frames), reversed(native))):
            if depth < len(self.active):
                name, _, end = self.active[depth]
                if name != item["function"] or (end is not None and (end.ended or not end.is_valid())):
                    del self.active[depth:]
            if depth == len(self.active):
                can_watch = depth and frame.type() != gdb.INLINE_FRAME
                end = CallEnd(frame, internal=True) if can_watch else None
                self.active.append((item["function"], self.next_id, end))
                self.next_id += 1
            item["callId"] = self.active[depth][1]
        del self.active[len(frames):]

    def invoke(self, argv: list[str]) -> dict:
        frames = []
        native = []
        types = []
        frame = gdb.newest_frame()
        while frame:
            location = frame.find_sal()
            user_frame = location.line and location.symtab and location.symtab.filename == "main.cpp"
            if not frames and not user_frame:
                # A C++ catchpoint can be the only stop between an unwound
                # invocation and its sibling at the same call site.
                depth = 0
                caller = frame.older()
                while caller:
                    sal = caller.find_sal()
                    if sal.symtab and sal.symtab.filename == "main.cpp":
                        depth += 1
                    caller = caller.older()
                del self.active[depth:]
                return {"snapshot": '{"external":true}'}
            if user_frame:
                if len(frames) >= MAX_FRAMES:
                    return TOO_LARGE
                native.append(frame)
                items, item_types = variables(frame, location.line)
                types.append(item_types)
                frames.append({
                    "function": frame.name() or "?",
                    "line": location.line,
                    "locals": items,
                })
            frame = frame.older()
        self.identify(frames, native)
        resolve_links(frames, types)
        # Keep numbers typed and avoid encoding every local as nested MI records.
        # Printable ASCII also keeps MI's outer quoting compatible with JSON.
        payload = json.dumps({"frames": frames}, ensure_ascii=True, separators=(",", ":"))
        return {"snapshot": payload} if len(payload) <= MAX_STEP_BYTES else TOO_LARGE


Snapshot()
