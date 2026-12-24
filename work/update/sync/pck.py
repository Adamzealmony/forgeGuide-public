"""Extract the files ForgeGuide needs from GEARSMITH's Godot PCK.

Two backends are available:

* ``python`` uses the ``zstandard`` package (bundled in the Windows EXE);
* ``node`` keeps the original ``read.cjs`` path used by the macOS app, where
  Node.js is an existing dependency and ``zstandard`` is not installed.

The PCK layout follows the game build's Godot export (same offsets as
``read.cjs``), so both backends must produce identical bytes.
"""
from __future__ import annotations

import os
import re
import shutil
import struct
import subprocess
import sys
from pathlib import Path

RUNTIME_PATTERN = re.compile(
    r"^(?:i18n/strings\.zh\.translation|project\.binary|"
    r"scripts/(?:data|meta)/(?:crest_catalog|gem_catalog|hidden_weapons|"
    r"item_catalog|weapon_lines|meta_progress|forge_build|character_passives|weapon_book)\.gdc|"
    r"scripts/hero/characters/characters\.gdc|"
    r"scripts/spire/(?:spire_affixes|spire_bases|spire_gear|spire_runes|spire_molds|spire_sets|spire_stones)\.gdc|"
    r"scripts/combat/gem_engine\.gdc|"
    r"scripts/data/balance\.gdc)$"
)
MAX_ENTRY_SIZE = 5_000_000
MAX_DECOMPRESSED_SIZE = 24_000_000


def find_node(node_path=None):
    candidates = [node_path, os.environ.get("FORGEGUIDE_NODE"), shutil.which("node")]
    candidates.extend([
        Path.home() / ".local/share/mise/installs/node/lts/bin/node",
        Path("/opt/homebrew/bin/node"),
        Path("/usr/local/bin/node"),
        Path(r"C:\Program Files\nodejs\node.exe"),
        Path(r"C:\Program Files (x86)\nodejs\node.exe"),
    ])
    for candidate in candidates:
        if candidate and Path(candidate).is_file():
            return Path(candidate)
    return None


def _extract_python(pck_path, out_dir):
    import zstandard

    out_dir = Path(out_dir)
    out_dir.mkdir(parents=True, exist_ok=True)
    size_total = os.path.getsize(pck_path)
    selected = []
    with open(pck_path, "rb") as handle:
        handle.seek(32)
        raw = handle.read(4)
        if len(raw) != 4:
            raise ValueError("PCK 文件头不完整")
        index = struct.unpack("<I", raw)[0]
        handle.seek(index)
        raw = handle.read(4)
        if len(raw) != 4:
            raise ValueError("PCK 文件索引不完整")
        count = struct.unpack("<I", raw)[0]
        for _ in range(count):
            raw = handle.read(4)
            if len(raw) != 4:
                raise ValueError("PCK 条目被截断")
            name_len = struct.unpack("<I", raw)[0]
            raw = handle.read(name_len)
            if len(raw) != name_len:
                raise ValueError("PCK 文件名被截断")
            name = raw.decode("utf-8", errors="replace").replace("\0", "")
            entry = handle.read(36)
            if len(entry) != 36:
                raise ValueError("PCK 条目被截断")
            offset = struct.unpack_from("<I", entry, 0)[0] + 112
            length = struct.unpack_from("<I", entry, 8)[0]
            if not RUNTIME_PATTERN.match(name):
                continue
            if length > MAX_ENTRY_SIZE or offset + length > size_total:
                raise ValueError("PCK 条目大小异常: %s" % name)
            selected.append((name, offset, length))

        decompressor = zstandard.ZstdDecompressor()
        for name, offset, length in selected:
            handle.seek(offset)
            chunk = handle.read(length)
            if len(chunk) != length:
                raise ValueError("PCK 条目数据被截断: %s" % name)
            if name.endswith(".gdc"):
                if len(chunk) < 12:
                    raise ValueError("PCK 脚本头不完整: %s" % name)
                compressed = struct.unpack_from("<I", chunk, 8)[0]
                if compressed:
                    payload = decompressor.decompress(
                        chunk[12:], max_output_size=MAX_DECOMPRESSED_SIZE
                    )
                else:
                    payload = chunk[12:]
            else:
                payload = chunk
            (out_dir / Path(name).name).write_bytes(payload)
    return len(selected)


def _extract_node(pck_path, out_dir, node_path=None):
    node = find_node(node_path)
    if node is None:
        raise RuntimeError("找不到 Node.js，且 zstandard 不可用")
    scripts = [Path(__file__).resolve().with_name("read.cjs")]
    meipass = getattr(sys, "_MEIPASS", None)
    if meipass:
        scripts.extend([Path(meipass) / "read.cjs", Path(meipass) / "sync" / "read.cjs"])
    script = next((path for path in scripts if path.is_file()), None)
    if script is None:
        raise RuntimeError("找不到 read.cjs")
    out_dir = Path(out_dir)
    out_dir.mkdir(parents=True, exist_ok=True)
    result = subprocess.run(
        [str(node), str(script), str(pck_path)],
        cwd=str(out_dir),
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
        timeout=60,
        check=False,
    )
    if result.returncode != 0:
        detail = result.stderr.decode("utf-8", errors="replace").strip()
        raise RuntimeError("Node PCK 解包失败: %s" % (detail or result.returncode))
    return None


def extract_runtime(pck_path, out_dir, backend="auto", node_path=None):
    """Write the guide's source files into *out_dir*; return the used backend."""
    if backend not in ("auto", "python", "node"):
        raise ValueError("unknown PCK backend: %s" % backend)
    if backend in ("auto", "python"):
        try:
            _extract_python(pck_path, out_dir)
            return "python"
        except ImportError:
            if backend == "python":
                raise RuntimeError("Python PCK 后端需要 zstandard 包")
    _extract_node(pck_path, out_dir, node_path=node_path)
    return "node"
