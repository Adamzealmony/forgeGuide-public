import os
import struct

_CACHE = {}


def _load(path):
    """Load a Godot compiled translation table, caching by path and mtime."""
    absolute = os.path.abspath(path)
    stat = os.stat(absolute)
    key = (absolute, stat.st_mtime_ns, stat.st_size)
    cached = _CACHE.get(key)
    if cached is not None:
        return cached
    with open(absolute, "rb") as handle:
        d = handle.read()

    def ary(p):
        n = struct.unpack_from("<I", d, p)[0]
        return struct.unpack_from("<%dI" % n, d, p + 4), p + 4 + n * 4

    h, p = ary(0x177)
    b, p = ary(p + 8)
    strings = d[p + 12:]
    table = (h, b, strings)
    _CACHE[key] = table
    return table


def _fnv(s, k):
    k = k or 16777619
    for c in s.encode():
        k = (k * 16777619 & 0xFFFFFFFF) ^ c
    return k


def _lookup(table, s):
    h, b, strings = table
    i = h[_fnv(s, 0) % len(h)]
    if i == 0xFFFFFFFF:
        return ""
    n, k = b[i:i + 2]
    for j in range(i + 2, i + 2 + n * 4, 4):
        a, o, l, z = b[j:j + 4]
        if a == _fnv(s, k):
            return strings[o:o + l].decode(errors="replace") if l == z else "[compressed]"
    return ""


def make_translator(path="strings.zh.translation"):
    """Return ``translate(s)`` for one translation file.

    Loading the table once avoids the previous import-time cwd dependency and
    lets a long-running Windows process switch to newly extracted datafiles.
    """
    table = _load(path)

    def translate(s):
        return _lookup(table, s)

    return translate


def tr(s):
    return _lookup(_load("strings.zh.translation"), s)


if __name__ == "__main__":
    for x in ["UI_TITLE_SUBTITLE", "UI_LEGACY", "GEM_FIRE_DESC", "GEM_POISON_DESC", "UI_LEGACY_UNFOUND"]:
        print(x, tr(x))
