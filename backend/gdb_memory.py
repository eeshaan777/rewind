"""Capture local storage and match addresses within a single debugger stop."""
import gdb

from gdb_values import REFERENCES, plain, read_value


def variables(frame: gdb.Frame, line: int) -> tuple[list[dict], list[gdb.Type]]:
    items, types = [], []
    block = frame.block()
    while block and not block.is_static and not block.is_global:
        for symbol in block:
            if not (symbol.is_argument or symbol.is_variable) or getattr(symbol, "is_artificial", False):
                continue
            # Stack slots can exist before their initializer executes.
            if not symbol.is_argument and symbol.line >= line:
                continue
            item = {"name": symbol.name, "type": str(symbol.type), "declaration": symbol.line}
            if symbol.is_argument:
                item["argument"] = True
            t = plain(symbol.type)
            try:
                value = frame.read_var(symbol)
                # A reference's GDB address is the referent, not separate storage.
                if t.code not in REFERENCES and value.address is not None:
                    item.update(address=hex(int(value.address)), size=t.sizeof)
                item.update(read_value(value, t))
            except (gdb.error, ValueError, TypeError, OverflowError):
                item["status"] = "unavailable"
            items.append(item)
            types.append(t)
        block = block.superblock
    return items, types


def resolve_links(frames: list[dict], types: list[list[gdb.Type]]) -> None:
    # No persistent object identities. Type and address must both match exactly
    # one observed object or captured element, including across caller frames.
    links = {}
    for frame, frame_types in zip(frames, types):
        for item, t in zip(frame["locals"], frame_types):
            if (link := item.get("link")) and link["address"] != "0x0":
                links.setdefault(int(link["address"], 16), []).append((link, plain(t.target())))
    if not links:
        return

    candidates = {address: [] for address in links}
    for frame, frame_types in zip(frames, types):
        for pos, (item, t) in enumerate(zip(frame["locals"], frame_types)):
            if "address" not in item:
                continue
            addr = int(item["address"], 16)
            target = {"callId": frame["callId"], "local": pos}
            if addr in links:
                candidates[addr].append((t, target))
            if not item.get("elements"):
                continue
            base, stride = int(item["dataAddress"], 16), item["stride"]
            element = plain(t.target() if t.code == gdb.TYPE_CODE_ARRAY else t.template_argument(0))
            for address in links:
                index, remainder = divmod(address - base, stride)
                if remainder == 0 and 0 <= index < len(item["elements"]):
                    candidates[address].append((element, {**target, "index": index}))

    for addr, requests in links.items():
        for link, expected in requests:
            matches = [target for t, target in candidates[addr] if expected == t]
            if len(matches) == 1:
                link["target"] = matches[0]
