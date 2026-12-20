"""Bounded value readers for GDB's embedded Python. Never call the inferior."""
import json
import struct

import gdb

MAX_ELEMENTS = 64
MAX_TEXT_BYTES = 256
SCALARS = (gdb.TYPE_CODE_INT, gdb.TYPE_CODE_FLT, gdb.TYPE_CODE_BOOL, gdb.TYPE_CODE_ENUM,
           gdb.TYPE_CODE_CHAR, gdb.TYPE_CODE_PTR)
REFERENCES = (gdb.TYPE_CODE_REF, gdb.TYPE_CODE_RVALUE_REF)


def plain(t: gdb.Type) -> gdb.Type:
    return t.strip_typedefs().unqualified()


def scalar(value: gdb.Value, kind: int) -> str:
    # GDB's normal char* formatter can read a string through an arbitrary pointer.
    if kind == gdb.TYPE_CODE_PTR:
        return hex(int(value))
    return value.format_string(raw=True, max_elements=MAX_ELEMENTS)


def sequence(data: gdb.Value, element: gdb.Type, length: int, address: int) -> dict:
    element = plain(element)
    if element.code not in SCALARS or not element.sizeof or length < 0:
        return {"status": "unavailable"}
    count = min(length, MAX_ELEMENTS)
    if (count and element.name in ("int", "unsigned int") and element.sizeof == 4
            and data.type.code == gdb.TYPE_CODE_ARRAY and data.type.sizeof == count * 4
            and hasattr(gdb.Value, "bytes")):
        # GDB exposes Value.bytes in little-endian order. Never bulk-read past the cap.
        code = "i" if element.name == "int" else "I"
        items = list(map(str, struct.unpack(f"<{count}{code}", data.bytes)))
    else:
        items = [scalar(data[i], element.code) for i in range(count)]
    return {"length": length, "elements": items, "stride": element.sizeof,
            "dataAddress": hex(address)}


def vector(value: gdb.Value, t: gdb.Type) -> dict:
    element = plain(t.template_argument(0))
    # vector<bool> has packed bits. Do not interpret its iterators as T*.
    if element.code not in SCALARS or element.code == gdb.TYPE_CODE_BOOL or not element.sizeof:
        return {"status": "unavailable"}
    impl = value["_M_impl"]
    data = impl["_M_start"]
    start, end, bound = int(data), int(impl["_M_finish"]), int(impl["_M_end_of_storage"])
    size = element.sizeof
    if (not start <= end <= bound or (not start and bound) or (end - start) % size
            or (bound - start) % size or start % element.alignof
            or plain(data.type).code != gdb.TYPE_CODE_PTR or plain(plain(data.type).target()) != element):
        return {"status": "unavailable"}
    return {"container": "std::vector", "capacity": (bound - start) // size,
            **sequence(data, element, (end - start) // size, start)}


def string(value: gdb.Value) -> dict:
    start = int(value["_M_dataplus"]["_M_p"])
    length = int(value["_M_string_length"])
    local = value["_M_local_buf"]
    capacity = (local.type.sizeof - 1 if start == int(local.address)
                else int(value["_M_allocated_capacity"]))
    if not start or not 0 <= length <= capacity:
        return {"status": "unavailable"}
    size = min(length, MAX_TEXT_BYTES)
    raw = bytes(gdb.selected_inferior().read_memory(start, size)) if size else b""
    result = {"container": "std::string", "length": length, "dataAddress": hex(start),
              "value": json.dumps(raw.decode("utf-8", errors="replace"), ensure_ascii=False)}
    if length > size:
        result["truncated"] = True
    return result


def read_value(value: gdb.Value, t: gdb.Type) -> dict:
    if value.is_optimized_out or getattr(value, "is_unavailable", False):
        return {"status": "unavailable"}
    if t.code in REFERENCES:
        if value.address is None:
            return {"status": "unavailable"}
        address = hex(int(value.address))
        return {"value": address, "link": {"kind": "reference", "address": address}}
    if t.code == gdb.TYPE_CODE_PTR:
        address = hex(int(value))
        return {"value": address, "link": {"kind": "pointer", "address": address}}
    if t.code == gdb.TYPE_CODE_ARRAY:
        first, last = t.range()
        if first == 0 and value.address is not None:
            return sequence(value, t.target(), last + 1, int(value.address))
    if t.code == gdb.TYPE_CODE_STRUCT:
        tag = t.tag or ""
        if tag.startswith("std::vector<"):
            return vector(value, t)
        if tag.startswith("std::array<"):
            length = int(t.template_argument(1))
            if not length:
                return {"container": "std::array", "length": 0, "elements": []}
            data = value["_M_elems"]
            return {"container": "std::array",
                    **sequence(data, t.template_argument(0), length, int(data.address))}
        if tag.startswith("std::__cxx11::basic_string<char,"):
            return string(value)
    if t.code in SCALARS:
        return {"value": scalar(value, t.code)}
    return {"status": "unavailable"}
