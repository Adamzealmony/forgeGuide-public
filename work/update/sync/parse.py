import struct
import sys


def parse_bytes(d):
    """Parse Godot tokenized GDScript data (``*.gdc``) into sync's text form."""
    p = 0

    def n():
        nonlocal p
        p += 4
        return struct.unpack_from("<I", d, p - 4)[0]

    a, b, l, t = n(), n(), n(), n()
    ids = [
        "".join(chr(n() ^ 0xB6B6B6B6) for _ in range(n()))
        for _ in range(a)
    ]
    cs = []
    for _j in range(b):
        k = n()
        if k in (4, 21):
            z = n()
            v = repr(d[p:p + z].decode())
            p += (z + 3) // 4 * 4
        elif k in (1, 2, 3):
            v = str(n())
        elif k == 0:
            v = "null"
        elif k in (65539, 65538):
            v = str(struct.unpack_from("<d", d, p)[0])
            p += 8
        else:
            raise ValueError("unknown token kind %d at offset %d" % (k, p))
        cs.append(v)
    p += l * 16
    from collections import defaultdict

    r = defaultdict(list)
    for _ in range(t):
        x = d[p]
        if x & 128:
            x = n()
        else:
            p += 1
        line = n()
        u = x & 127
        idx = x >> 8
        r[line].append(ids[idx] if u == 2 else cs[idx] if u == 3 else str(u))
    return "".join("%d %s\n" % (i, " ".join(s)) for i, s in r.items())


def parse_file(path):
    with open(path, "rb") as handle:
        return parse_bytes(handle.read())


if __name__ == "__main__":
    sys.stdout.write(parse_file(sys.argv[1]))
