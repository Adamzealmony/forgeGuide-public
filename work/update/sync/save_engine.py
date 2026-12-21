#!/usr/bin/python3
"""ForgeGuide high-tower save engine for GEARSMITH.

Reads the Godot ConfigFile save at legacy.cfg, exposes a JSON summary, and
performs conservative edits to the [spire] gear/runes arrays (new items are
appended; an explicit ``uid`` replaces that gear in place; ``loadout`` can
switch or clear worn slots without touching gear items).
The 1.1.4 / 1.2.0 / 1.2.1 schemas are verified; newer versions with the same
save schema can run in compatible mode through compat.py.
No third-party modules are used.
"""
from __future__ import annotations

import argparse
import copy
import math
import datetime
import hashlib
import json
import os
import random
import re
import stat
import subprocess
import sys
import tempfile
from collections import deque
from decimal import Decimal, ROUND_HALF_UP

import compat
import gear_evolution_rules as ger

def default_save_dir(platform=None, environ=None):
    platform = sys.platform if platform is None else platform
    env = os.environ if environ is None else environ
    if platform.startswith("win"):
        appdata = env.get("APPDATA") or os.path.join(
            os.path.expanduser("~"), "AppData", "Roaming"
        )
        return os.path.join(appdata, "Godot", "app_userdata", "GEARSMITH")
    if platform == "darwin":
        return os.path.expanduser(
            "~/Library/Application Support/Godot/app_userdata/GEARSMITH"
        )
    return os.path.expanduser("~/.local/share/Godot/app_userdata/GEARSMITH")


SAVE_DIR = os.environ.get("FORGEGUIDE_SAVE_DIR") or default_save_dir()
DEFAULT_SAVE = os.path.join(SAVE_DIR, "legacy.cfg")
CATALOG_PATH = os.environ.get("FORGEGUIDE_CATALOG") or os.path.join(
    os.path.dirname(os.path.abspath(__file__)), "spire_catalog.json"
)
MAKER = "锻炉手册"

# field -> (section, key, min, max)
SCALAR_FIELDS = {
    "legacy.embers": ("legacy", "embers", 0, None),
    "legacy.runs": ("legacy", "runs", 0, None),
    "legacy.hard_runs": ("legacy", "hard_runs", 0, None),
    "legacy.difficulty": ("legacy", "difficulty", 0, 4),
    "legacy.difficulty_open": ("legacy", "difficulty_open", 0, 4),
    "legacy.tier_pick": ("legacy", "tier_pick", 0, 3),
    "legacy.tier_open": ("legacy", "tier_open", 0, 3),
    "legacy.play_seconds": ("legacy", "play_seconds", 0, None),
    "spire.shards": ("spire", "shards", 0, None),
    "spire.earned": ("spire", "earned", 0, None),
    "spire.best_floor": ("spire", "best_floor", 0, None),
    "spire.best_floor_coop": ("spire", "best_floor_coop", 0, None),
    "codex.best_tier": ("codex", "best_tier", -1, 4),
    "codex.best_clear": ("codex", "best_clear", -1, 3),
}

# 1.2.0 reduced the main game from five difficulty tiers to four and now reads
# the zero-based `tier_*` fields.  The old `difficulty*` and `codex.best_tier`
# fields are kept as five-tier mirrors by the game; write both when the user
# edits a tier so older consumers and the game itself agree.
TIER_TO_FIVE = [0, 1, 3, 4]
TIER_MIRRORS = (
    ("legacy.tier_pick", "legacy.difficulty"),
    ("legacy.tier_open", "legacy.difficulty_open"),
    ("codex.best_clear", "codex.best_tier"),
)

ALL_SECTIONS = (
    "legacy", "spire", "codex", "feats", "moves", "forms", "throne",
    "workshop", "charms", "schools", "luck", "history", "collection",
    "settings",
)

# Complex fields that are edited as structured values.  Populated after the
# validation helpers below; values are functions ``(value, catalog, sections)``
# returning the normalized value or raising ValueError.
EDIT_FIELDS = {}


def _split_field(field):
    section, _, key = str(field).partition(".")
    return section, key


class SN(str):
    """Marks a Godot StringName so it is written back with an & prefix."""


class ParseError(Exception):
    pass


# ---------------------------------------------------------------------------
# Godot ConfigFile subset parser


def _skip_ws(text, i):
    while i < len(text) and text[i].isspace():
        i += 1
    return i


def _parse_quoted(text, i):
    if text[i] != '"':
        raise ParseError("expected string at %d" % i)
    try:
        value, end = json.JSONDecoder().raw_decode(text, i)
    except Exception as exc:  # pragma: no cover - malformed save
        raise ParseError(str(exc))
    return value, end


def parse_value(text, i):
    i = _skip_ws(text, i)
    if i >= len(text):
        raise ParseError("unexpected end")
    c = text[i]
    if c == "&" and i + 1 < len(text) and text[i + 1] == '"':
        value, end = _parse_quoted(text, i + 1)
        return SN(value), end
    if c == '"':
        return _parse_quoted(text, i)
    if c == "[":
        i += 1
        out = []
        while True:
            i = _skip_ws(text, i)
            if i >= len(text):
                raise ParseError("unclosed array")
            if text[i] == "]":
                return out, i + 1
            value, i = parse_value(text, i)
            out.append(value)
            i = _skip_ws(text, i)
            if i < len(text) and text[i] == ",":
                i += 1
                continue
            if i < len(text) and text[i] == "]":
                return out, i + 1
            raise ParseError("expected , or ] at %d" % i)
    if c == "{":
        i += 1
        out = {}
        while True:
            i = _skip_ws(text, i)
            if i >= len(text):
                raise ParseError("unclosed dictionary")
            if text[i] == "}":
                return out, i + 1
            if text[i] == '"' or (text[i] == "&" and i + 1 < len(text) and text[i + 1] == '"'):
                key, i = parse_value(text, i)
            else:
                m = re.match(r"[A-Za-z_][A-Za-z0-9_]*", text[i:])
                if not m:
                    raise ParseError("bad dictionary key at %d" % i)
                key = m.group(0)
                i += len(key)
            key = str(key)
            i = _skip_ws(text, i)
            if i >= len(text) or text[i] != ":":
                raise ParseError("expected : at %d" % i)
            i += 1
            value, i = parse_value(text, i)
            out[key] = value
            i = _skip_ws(text, i)
            if i < len(text) and text[i] == ",":
                i += 1
                continue
            if i < len(text) and text[i] == "}":
                return out, i + 1
            raise ParseError("expected , or } at %d" % i)
    if text.startswith("true", i):
        return True, i + 4
    if text.startswith("false", i):
        return False, i + 5
    if text.startswith("null", i):
        return None, i + 4
    m = re.match(r"-?(?:0|[1-9][0-9]*)(?:\.[0-9]+)?(?:[eE][+-]?[0-9]+)?", text[i:])
    if m:
        raw = m.group(0)
        end = i + len(raw)
        if "." in raw or "e" in raw or "E" in raw:
            return float(raw), end
        return int(raw), end
    raise ParseError("unsupported value at %d: %r" % (i, text[i:i + 30]))


def _find_dict_string_field(text, start, name):
    """Return (value_start, value_end, value) for a top-level dict string key."""
    if start >= len(text) or text[start] != "{":
        return None
    i = start + 1
    while True:
        i = _skip_ws(text, i)
        if i >= len(text):
            return None
        if text[i] == "}":
            return None
        if text[i] == ",":
            i += 1
            continue
        if text[i] == '"' or (text[i] == "&" and i + 1 < len(text) and text[i + 1] == '"'):
            key, i = parse_value(text, i)
        else:
            m = re.match(r"[A-Za-z_][A-Za-z0-9_]*", text[i:])
            if not m:
                return None
            key = m.group(0)
            i += len(key)
        i = _skip_ws(text, i)
        if i >= len(text) or text[i] != ":":
            return None
        i = _skip_ws(text, i + 1)
        value_start = i
        value, i = parse_value(text, i)
        if str(key) == name:
            return value_start, i, value
        i = _skip_ws(text, i)
        if i < len(text) and text[i] == ",":
            i += 1
            continue
        if i < len(text) and text[i] == "}":
            return None


def scan_sections(text, wanted=None):
    """Return {section: {start, end, keys: {key: {start, end, value}}}}."""
    headers = list(re.finditer(r"(?m)^\[([A-Za-z0-9_]+)\]\s*$", text))
    out = {}
    for idx, header in enumerate(headers):
        name = header.group(1)
        if wanted is not None and name not in wanted:
            continue
        start = header.end()
        end = headers[idx + 1].start() if idx + 1 < len(headers) else len(text)
        assigns = {}
        i = start
        while i < end:
            i = _skip_ws(text, i)
            if i >= end:
                break
            if text[i] == ";":
                j = text.find("\n", i)
                i = end if j < 0 or j >= end else j + 1
                continue
            m = re.match(r"([A-Za-z_][A-Za-z0-9_]*)=", text[i:end])
            if not m:
                j = text.find("\n", i)
                i = end if j < 0 or j >= end else j + 1
                continue
            key = m.group(1)
            vstart = i + m.end()
            while vstart < end and text[vstart] in " \t":
                vstart += 1
            try:
                value, vend = parse_value(text, vstart)
            except ParseError:
                j = text.find("\n", vstart)
                i = end if j < 0 or j >= end else j + 1
                continue
            assigns[key] = {"start": vstart, "end": vend, "value": value}
            j = text.find("\n", vend)
            i = end if j < 0 or j >= end else j + 1
        out[name] = {"start": start, "end": end, "keys": assigns}
    return out


def dump_value(value):
    if isinstance(value, SN):
        return "&" + json.dumps(str(value), ensure_ascii=False)
    if isinstance(value, bool):
        return "true" if value else "false"
    if value is None:
        return "null"
    if isinstance(value, int):
        return str(value)
    if isinstance(value, float):
        return repr(value)
    if isinstance(value, str):
        return json.dumps(value, ensure_ascii=False)
    if isinstance(value, list):
        return "[" + ", ".join(dump_value(item) for item in value) + "]"
    if isinstance(value, dict):
        parts = []
        for key, item in value.items():
            parts.append(json.dumps(str(key), ensure_ascii=False) + ": " + dump_value(item))
        return "{" + ", ".join(parts) + "}"
    raise TypeError("unsupported value type: %r" % type(value))


# ---------------------------------------------------------------------------
# Save helpers


def sha256_text(text):
    return hashlib.sha256(text.encode("utf-8")).hexdigest()


def read_text(path):
    with open(path, "r", encoding="utf-8") as handle:
        return handle.read()


def backup_dir_for(save_path):
    return os.path.join(os.path.dirname(os.path.abspath(save_path)), "backups")


def same_path(left, right):
    """Compare paths the way the current platform's filesystem does."""
    try:
        return os.path.samefile(left, right)
    except OSError:
        pass

    def normalize(path):
        return os.path.normcase(os.path.realpath(os.path.abspath(os.fspath(path))))

    return normalize(left) == normalize(right)


def game_running():
    if os.environ.get("FORGEGUIDE_ASSUME_GAME_CLOSED") == "1":
        return False
    try:
        if sys.platform.startswith("win"):
            kwargs = {}
            if hasattr(subprocess, "CREATE_NO_WINDOW"):
                kwargs["creationflags"] = subprocess.CREATE_NO_WINDOW
            configured = os.environ.get("FORGEGUIDE_GAME_PROCESS", "").strip()
            if configured:
                for name in configured.split(";"):
                    name = name.strip()
                    if not name:
                        continue
                    proc = subprocess.run(
                        ["tasklist", "/FI", "IMAGENAME eq " + name, "/NH"],
                        stdout=subprocess.PIPE,
                        stderr=subprocess.DEVNULL,
                        check=False,
                        **kwargs,
                    )
                    if name.lower().encode("ascii", "ignore") in proc.stdout.lower():
                        return True
                return False
            # The real image name may differ from GEARSMITH.exe, so match
            # conservatively: any process whose image name contains GEARSMITH.
            proc = subprocess.run(
                ["tasklist", "/FO", "CSV", "/NH"],
                stdout=subprocess.PIPE,
                stderr=subprocess.DEVNULL,
                check=False,
                **kwargs,
            )
            if b"gearsmith" in proc.stdout.lower():
                return True
            return False
        proc = subprocess.run(
            ["/usr/bin/pgrep", "-x", "GEARSMITH"],
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
            check=False,
        )
        return proc.returncode == 0
    except Exception:
        return False


def backup_list(save_path):
    directory = backup_dir_for(save_path)
    if not os.path.isdir(directory):
        return []
    result = []
    for name in os.listdir(directory):
        if not name.endswith(".cfg"):
            continue
        path = os.path.join(directory, name)
        if not os.path.isfile(path):
            continue
        st = os.stat(path)
        result.append(
            {
                "name": name,
                "mtimeNs": st.st_mtime_ns,
                "size": st.st_size,
                "forgeguide": name.startswith("forgeguide-"),
            }
        )
    result.sort(key=lambda item: item["mtimeNs"], reverse=True)
    return result


def make_backup(save_path, text):
    directory = backup_dir_for(save_path)
    os.makedirs(directory, exist_ok=True)
    stamp = datetime.datetime.now().strftime("%Y%m%d-%H%M%S")
    name = "forgeguide-%s.cfg" % stamp
    path = os.path.join(directory, name)
    suffix = 1
    while os.path.exists(path):
        name = "forgeguide-%s-%d.cfg" % (stamp, suffix)
        path = os.path.join(directory, name)
        suffix += 1
    with open(path, "w", encoding="utf-8", newline="") as handle:
        handle.write(text)
    return name


def backup_current(save_path):
    """Snapshot the current save without changing it or the write gate."""
    text = read_text(save_path)
    name = make_backup(save_path, text)
    st = os.stat(save_path) if os.path.exists(save_path) else None
    return {
        "ok": True,
        "manualBackup": True,
        "savePath": save_path,
        "backup": name,
        "backupDir": backup_dir_for(save_path),
        "backups": backup_list(save_path),
        "gameRunning": game_running(),
        "mtimeNs": st.st_mtime_ns if st else 0,
        "size": st.st_size if st else 0,
        "sha256": sha256_text(text),
    }


def atomic_write(path, text):
    directory = os.path.dirname(path) or "."
    mode = stat.S_IMODE(os.stat(path).st_mode) if os.path.exists(path) else 0o600
    fd, tmp = tempfile.mkstemp(prefix=".forgeguide-", suffix=".tmp", dir=directory)
    try:
        with os.fdopen(fd, "w", encoding="utf-8", newline="") as handle:
            handle.write(text)
            handle.flush()
            os.fsync(handle.fileno())
        os.chmod(tmp, mode)
        os.replace(tmp, path)
    finally:
        if os.path.exists(tmp):
            try:
                os.unlink(tmp)
            except OSError:
                pass


def _value_of(sections, section, key, default=None):
    data = sections.get(section) or {}
    item = data.get("keys", {}).get(key)
    return item.get("value") if item else default


def summary_from_text(text, save_path, catalog=None, extra=None):
    sections = scan_sections(text, set(ALL_SECTIONS))
    if "spire" not in sections:
        raise ParseError("save has no [spire] section")
    if "legacy" not in sections:
        raise ParseError("save has no [legacy] section")
    legacy_keys = sections["legacy"]["keys"]
    spire_keys = sections["spire"]["keys"]
    codex_keys = sections.get("codex", {}).get("keys", {})
    feats_keys = sections.get("feats", {}).get("keys", {})

    def value(keys, name, default=None):
        item = keys.get(name)
        return item["value"] if item else default

    legacy = {
        "embers": value(legacy_keys, "embers", 0),
        "runs": value(legacy_keys, "runs", 0),
        "hard_runs": value(legacy_keys, "hard_runs", 0),
        "difficulty": value(legacy_keys, "difficulty", 0),
        "difficulty_open": value(legacy_keys, "difficulty_open", 0),
        "tier_pick": value(legacy_keys, "tier_pick", None),
        "tier_open": value(legacy_keys, "tier_open", None),
        "play_seconds": value(legacy_keys, "play_seconds", 0),
        "artifacts": value(legacy_keys, "artifacts", 0),
        "save_version": value(legacy_keys, "save_version", 0),
        "lines_version": value(legacy_keys, "lines_version", 0),
        "embers_version": value(legacy_keys, "embers_version", 0),
        "weapons": value(legacy_keys, "weapons", []),
        "seen_legends": value(legacy_keys, "seen_legends", []),
        "hidden_found": value(legacy_keys, "hidden_found", []),
        "ranks": value(legacy_keys, "ranks", {}),
        # 1.2.1 tower-gate key item (MetaProgress.spire_card).  Real 1.2.1
        # saves always persist the bool; older saves do not have the key and
        # read as false, exactly like MetaProgress.load's default.  Reading
        # never fabricates the key into the file.
        "spire_card": bool(value(legacy_keys, "spire_card", False)),
    }
    for field in ("showcase", "showcase_stored", "showcase_parked"):
        raw = value(legacy_keys, field, [])
        legacy[field + "_count"] = len(raw) if isinstance(raw, list) else 0
        # The evolution (GearEvolution) records live only in these legacy
        # showcase lists.  Expose them read-only-ish for the new editor; the
        # dedicated validator/spec controls what may actually be changed.
        legacy[field] = raw if isinstance(raw, list) else []
    # Character/appearance data lives in [feats] looks in current saves; the
    # legacy fallback keeps older/other snapshots readable.
    looks = value(feats_keys, "looks", None)
    if not isinstance(looks, dict):
        looks = value(legacy_keys, "looks", {})
    if isinstance(looks, dict):
        legacy["character"] = str(looks.get("character") or "")
        characters = looks.get("characters", [])
        legacy["characters"] = characters if isinstance(characters, list) else []
    else:
        legacy["character"] = ""
        legacy["characters"] = []

    spire = {
        "version": value(spire_keys, "version", 0),
        "shards": value(spire_keys, "shards", 0),
        "earned": value(spire_keys, "earned", 0),
        "best_floor": value(spire_keys, "best_floor", 0),
        "best_floor_coop": value(spire_keys, "best_floor_coop", 0),
        "flagged_week": value(spire_keys, "flagged_week", 0),
        "next_crest": value(spire_keys, "next_crest", ""),
        "next_uid": value(spire_keys, "next_uid", 0),
        "auto_melt": value(spire_keys, "auto_melt", False),
        "loadout": value(spire_keys, "loadout", {}),
        "gear": value(spire_keys, "gear", []),
        "runes": value(spire_keys, "runes", []),
        "stones": value(spire_keys, "stones", {}),
        "molds": value(spire_keys, "molds", {}),
        "mats": value(spire_keys, "mats", {}),
        "treasures": value(spire_keys, "treasures", {}),
        "casts": value(spire_keys, "casts", {}),
        "talents": value(spire_keys, "talents", {}),
        "thralls": value(spire_keys, "thralls", []),
        "thrall_runes": value(spire_keys, "thrall_runes", []),
        "thrall_cores": value(spire_keys, "thrall_cores", 0),
        "thrall_gift": value(spire_keys, "thrall_gift", False),
        "thrall_active": value(spire_keys, "thrall_active", 0),
        "thrall_uid": value(spire_keys, "thrall_uid", 1),
        "carry": value(spire_keys, "carry", []),
        "carry_slots": value(spire_keys, "carry_slots", 4),
        # 1.2.1 loadout kits: three slot->uid maps (KIT_COUNT=3).  Older saves
        # do not have the key; expose [] without inventing or writing data.
        "kits": value(spire_keys, "kits", []),
        "auto_melt": value(spire_keys, "auto_melt", False),
        "auto_melt_runes": value(spire_keys, "auto_melt_runes", 0),
    }
    spire["gear_count"] = len(spire["gear"]) if isinstance(spire["gear"], list) else 0
    spire["rune_count"] = len(spire["runes"]) if isinstance(spire["runes"], list) else 0

    codex = {
        "best_tier": value(codex_keys, "best_tier", 0),
        "best_clear": value(codex_keys, "best_clear", None),
        "runes": value(codex_keys, "runes", []),
        "legends": value(codex_keys, "legends", []),
        "bases": value(codex_keys, "bases", []),
        "bosses": value(codex_keys, "bosses", []),
        "boss_kinds": value(codex_keys, "boss_kinds", []),
        "found": value(codex_keys, "found", {}),
        "fresh": value(codex_keys, "fresh", []),
        "met": value(codex_keys, "met", []),
        "combos": value(codex_keys, "combos", {}),
        "stars": value(codex_keys, "stars", []),
    }
    workshop = {
        "start_pick": _value_of(sections, "workshop", "start_pick", ""),
        "folders": _value_of(sections, "workshop", "folders", []),
        "folder_on": _value_of(sections, "workshop", "folder_on", -1),
    }
    schools = {
        "pin_slots": _value_of(sections, "schools", "pin_slots", 2),
        "ban_slots": _value_of(sections, "schools", "ban_slots", 3),
        "pinned": _value_of(sections, "schools", "pinned", []),
        "banned": _value_of(sections, "schools", "banned", []),
        "pinned_parked": _value_of(sections, "schools", "pinned_parked", []),
        "banned_parked": _value_of(sections, "schools", "banned_parked", []),
    }
    charms = {"open": _value_of(sections, "charms", "open", [])}
    throne = {
        "open": _value_of(sections, "throne", "open", 0),
        "on": _value_of(sections, "throne", "on", False),
        "step": _value_of(sections, "throne", "step", 1),
        "best_stars": _value_of(sections, "throne", "best_stars", -1),
        "best_step": _value_of(sections, "throne", "best_step", 0),
        "trophy": _value_of(sections, "throne", "trophy", {}),
    }
    feats = {
        "looks": _value_of(sections, "feats", "looks", {}),
        "progress": _value_of(sections, "feats", "progress", {}),
    }
    collection = {
        "used": _value_of(sections, "collection", "used", {}),
        "start": _value_of(sections, "collection", "start", {}),
    }
    history = {
        "runs": _value_of(sections, "history", "runs", []),
        # 1.2.1 "recent runs": up to 5 end-of-run snapshots (read-only for
        # now).  Older saves do not have the key; expose [] and never write.
        "builds": _value_of(sections, "history", "builds", []),
    }
    luck = {"counts": _value_of(sections, "luck", "counts", {})}
    forms = {"chosen": _value_of(sections, "forms", "chosen", {})}
    moves = {"version": _value_of(sections, "moves", "version", 0)}
    settings = {"hints_done": _value_of(sections, "settings", "hints_done", [])}
    legacy["hell_cleared"] = bool(_value_of(sections, "legacy", "hell_cleared", False))
    legacy["line_legend"] = _value_of(sections, "legacy", "line_legend", {})
    st = os.stat(save_path) if os.path.exists(save_path) else None
    result = {
        "ok": True,
        "savePath": save_path,
        "backupDir": backup_dir_for(save_path),
        "mtimeNs": st.st_mtime_ns if st else 0,
        "size": st.st_size if st else 0,
        "sha256": sha256_text(text),
        "gameRunning": game_running(),
        "legacy": legacy,
        "spire": spire,
        "codex": codex,
        "workshop": workshop,
        "schools": schools,
        "charms": charms,
        "throne": throne,
        "feats": feats,
        "collection": collection,
        "history": history,
        "luck": luck,
        "forms": forms,
        "moves": moves,
        "settings": settings,
        "backups": backup_list(save_path),
    }
    if catalog is not None:
        result["catalogVersion"] = catalog.get("version")
    if extra:
        result.update(extra)
    write_status = compat.write_status(catalog or {}, sections)
    result["writeSupported"] = write_status["supported"]
    result["writeBlockedReason"] = write_status["reason"]
    result["writeMode"] = write_status["mode"]
    result["writeNotice"] = write_status["notice"]
    result["writeBaselineVersion"] = write_status.get("baselineVersion")
    try:
        evo_lists = {name: legacy.get(name, []) for name in ger.SHOWCASE_LISTS}
        evo_summary = ger.summarize_showcase_lists(evo_lists, catalog or {})
        result["gearEvolution"] = {
            name: [
                {
                    "id": entry.get("id"), "run": entry.get("run"),
                    "where": entry.get("where"), "view": entry.get("view"),
                }
                for entry in evo_summary.get(name, [])
                if isinstance(entry, dict)
            ]
            for name in ger.SHOWCASE_LISTS
        }
    except Exception:
        result["gearEvolution"] = None
    return result


def load_catalog():
    with open(CATALOG_PATH, "r", encoding="utf-8") as handle:
        return json.load(handle)


def read_summary(save_path, catalog=None):
    if catalog is None:
        try:
            catalog = load_catalog()
        except Exception:
            catalog = {}
    return summary_from_text(read_text(save_path), save_path, catalog)


def combo_records(save_path):
    """Return the save's combos exploration records as a dict, or {}."""
    try:
        text = read_text(save_path)
        match = re.search(r"(?ms)^combos=(\{(?:[^{}]|\{[^{}]*\})*\})", text)
        if not match:
            return {}
        records = json.loads(match.group(1))
        return records if isinstance(records, dict) else {}
    except Exception:
        return {}


# ---------------------------------------------------------------------------
# Validation and item building


def line_count(catalog, enhance):
    return sum(1 for level in catalog["spire"]["lineLevels"] if level <= enhance)


def socket_count(catalog, enhance):
    return sum(1 for level in catalog["spire"]["socketLevels"] if level <= enhance)


def gear_is_wings(catalog, base):
    if base in (catalog.get("wings") or {}):
        return True
    item = (catalog.get("items") or {}).get(base) or {}
    return item.get("slot") == "wings"


def gear_is_artifact(catalog, base):
    if base in (catalog.get("artifacts") or {}):
        return True
    item = (catalog.get("items") or {}).get(base) or {}
    return bool(item.get("artifact"))


def gear_is_uncapped(catalog, base):
    """SpireGear.uncapped(): ITEMS[base] is hidden OR has a 'legend' entry."""
    if gear_is_artifact(catalog, base):
        return True
    item = (catalog.get("items") or {}).get(base) or {}
    return bool(item.get("hidden") or item.get("legend"))


def gear_item(catalog, base):
    return (
        (catalog.get("items") or {}).get(base)
        or (catalog.get("artifacts") or {}).get(base)
        or (catalog.get("wings") or {}).get(base)
    )


def max_gear_enhance(catalog, grade, base):
    spire = catalog.get("spire") or {}
    caps = spire.get("enhanceCaps") or []
    if gear_is_wings(catalog, base):
        # 1.2.1 makes wings enhanceable.  The game uses the normal quality
        # enhance cap for them (grade 3 / epic -> SPIRE_ENHANCE_CAPS[3] = 20);
        # wings never get random affixes and never use the artifact 999 cap.
        if caps:
            index = max(0, min(int(grade), len(caps) - 1))
            return int(caps[index])
        return int(spire.get("maxEnhance", 10))
    if gear_is_artifact(catalog, base):
        return int(spire.get("enhanceTop", 999))
    if gear_is_uncapped(catalog, base):
        # 1.2.1 SpireGear.uncapped = ITEMS.has(base) and
        # (ItemCatalog.is_hidden(base) or ItemCatalog.is_legendary(base)).
        # Legendary regular gear (e.g. ransom_crown) uses +999, not grade 4's
        # printed +30 cap.  Current saves already contain ransom_crown +31.
        return int(spire.get("enhanceTop", 999))
    if caps:
        index = max(0, min(int(grade), len(caps) - 1))
        return int(caps[index])
    return int(spire.get("maxEnhance", 10))


def max_gear_sockets(catalog, base):
    spire = catalog.get("spire") or {}
    if gear_is_wings(catalog, base):
        return 0
    if gear_is_artifact(catalog, base):
        return int(spire.get("artifactSocketMax", 5))
    return int(spire.get("plainSocketMax", 3))


def max_gear_grade(catalog):
    return max(0, len(catalog["spire"].get("grades") or []) - 1)


def max_rune_grade(catalog):
    return max(0, len(catalog["spire"].get("runeGrades") or []) - 1)


def legend_rune_grade(catalog):
    value = catalog["spire"].get("legendRuneGrade")
    if value is None:
        return max_rune_grade(catalog)
    return int(value)


def roll_range(catalog):
    value = catalog["spire"].get("roll") or [0.5, 1.2]
    return float(value[0]), float(value[1])


GEAR_FIELDS = {
    "uid", "base", "grade", "lines", "enhance", "spent", "sockets",
    "seed", "maker", "look", "apex", "crest10", "forging", "custom",
    "holes", "broken", "set", "burst",
}
LINE_FIELDS = {"id", "roll", "locked", "element"}
RUNE_FIELDS = {"uid", "key", "grade", "crest", "effect", "effect_crest", "locks"}
APEX_FIELDS = {"id", "value"}


def merge_unknown(base, source, known):
    """Keep fields this engine does not understand when cloning a game entry."""
    if not isinstance(source, dict):
        return base
    merged = {key: value for key, value in source.items() if key not in known}
    merged.update(base)
    return merged


def collect_gear_warnings(old_gear, replacement_gear, new_gear, old_runes, new_runes,
                          final_gear, final_loadout, catalog):
    """Return non-blocking "game plausibility" warnings for edited gear.

    Values the 1.2.0 PCK clearly defines stay hard errors in the validators.
    This list is for known loose ends: combinations the engine accepts but
    that the game may not accept/read, plus fields that high-tower gear does
    not consume.  Showing them in the preview is the product requirement.
    """
    warnings = []
    rune_by_uid = {}
    for rune in list(old_runes or []) + list(new_runes or []):
        if isinstance(rune, dict) and isinstance(rune.get("uid"), int):
            rune_by_uid[rune["uid"]] = rune
    gear_by_uid = {
        entry.get("uid"): entry for entry in (final_gear or [])
        if isinstance(entry, dict) and isinstance(entry.get("uid"), int)
    }
    weapon_entry = gear_by_uid.get((final_loadout or {}).get("weapon"))
    weapon_item = gear_item(catalog, str((weapon_entry or {}).get("base", ""))) or {}
    weapon_class = (catalog.get("spire", {}).get("weaponClasses") or {}).get(weapon_item.get("kind", ""))
    changed = [(old_gear[index], gear) for index, gear in (replacement_gear or {}).items()]
    changed.extend((None, gear) for gear in (new_gear or []))

    for old, gear in changed:
        if not isinstance(gear, dict):
            continue
        label = "#%s %s" % (gear.get("uid", "?"), gear.get("base", "?"))

        # Rune weapon-class fit is part of gem_catalog metadata and used by the
        # game's rune pickers.  The old engine did not validate it at all.
        for uid in gear.get("sockets") or []:
            rune = rune_by_uid.get(uid)
            if not isinstance(rune, dict):
                continue
            meta = (catalog.get("runes") or {}).get(rune.get("key")) or {}
            fits = meta.get("fits") or "all"
            if fits != "all" and weapon_class and fits != weapon_class:
                warnings.append(
                    "%s：符文「%s」标记适配 %s，当前武器类别是 %s（%s）。可能不满足游戏内适配条件。"
                    % (label, meta.get("n") or rune.get("key"), fits, weapon_class,
                       weapon_item.get("kind") or "?")
                )

        unknown = sorted(set(gear.keys()) - GEAR_FIELDS)
        if unknown:
            warnings.append(
                "%s：含高塔装备引擎未定义字段 %s；它们不会被高塔规则读取，游戏是否保留/生效未验证。"
                % (label, "、".join(unknown))
            )
        item = gear_item(catalog, str(gear.get("base", ""))) or {}
        try:
            gear_grade = int(gear.get("grade", 0))
        except (TypeError, ValueError):
            gear_grade = 0
        grade_names = {
            int(entry.get("id")): entry.get("n")
            for entry in (catalog.get("spire", {}).get("grades") or [])
            if isinstance(entry, dict) and entry.get("id") is not None
        }
        if item.get("legend") and gear_grade < 3:
            warnings.append(
                "%s：传说底材「%s」的高塔品质最低为史诗（3），当前是%s（%d）；正常游戏流程不会自然获得，建议改为史诗或传说。"
                % (label, item.get("n") or gear.get("base", "?"), grade_names.get(gear_grade, "品质"), gear_grade)
            )
        if item.get("hidden") and not item.get("legend") and gear_grade != 4:
            warnings.append(
                "%s：神器「%s」固定为传说品质（4），当前是%s（%d）；正常游戏流程不会自然获得，建议改为传说。"
                % (label, item.get("n") or gear.get("base", "?"), grade_names.get(gear_grade, "品质"), gear_grade)
            )
    return warnings


def check_only_value(only, label, weapon, catalog):
    if not only:
        return
    if not weapon or not weapon.get("kind"):
        raise ValueError("%s 需要武器上下文" % label)
    kind = weapon.get("kind", "")
    ranged = kind in catalog["spire"]["rangedKinds"]
    if only == "ranged":
        if not ranged:
            raise ValueError("%s 只适用于远程武器" % label)
    elif only == "melee":
        if ranged:
            raise ValueError("%s 只适用于近战武器" % label)
    elif only == "charge":
        # The game also checks the selected hold move's style. The catalog
        # does not carry per-item move data, so only the weapon context can be
        # checked here; the UI displays this caveat.
        return
    else:
        raise ValueError("%s 的武器限制类型未知" % label)


def check_only(affix, weapon, catalog):
    check_only_value(affix.get("only"), "词条 %s" % affix.get("id", "?"), weapon, catalog)


def validate_rune_spec(spec, catalog, index):
    if not isinstance(spec, dict):
        raise ValueError("第 %d 枚符文格式不正确" % index)
    key = str(spec.get("key", ""))
    if key not in (catalog.get("runes") or {}):
        raise ValueError("第 %d 枚符文的基类不存在: %s" % (index, key))
    try:
        grade = int(spec.get("grade", 0))
    except Exception:
        raise ValueError("第 %d 枚符文的品质不是整数" % index)
    rune_grade_max = max_rune_grade(catalog)
    if grade < 0 or grade > rune_grade_max:
        raise ValueError("第 %d 枚符文的品质必须在 0-%d" % (index, rune_grade_max))
    crest = str(spec.get("crest", "") or "")
    effect = str(spec.get("effect", "") or "")
    effect_crest = str(spec.get("effect_crest", "") or "")
    crest_from = int(catalog["spire"].get("runeCrestMinGrade", 1))
    legend_grade = legend_rune_grade(catalog)
    effects = catalog["spire"].get("runeEffects") or {}
    any_crest_effect = str(catalog["spire"].get("anyCrestEffect", "any_crest"))
    if grade < crest_from:
        if crest:
            raise ValueError("第 %d 枚符文不能带纹章" % index)
    else:
        if not crest or crest not in catalog["crests"]:
            raise ValueError("第 %d 枚符文的纹章无效" % index)
    if grade == legend_grade:
        if effect not in effects:
            raise ValueError("第 %d 枚传说符文的效果无效" % index)
        if effect == any_crest_effect:
            if not effect_crest or effect_crest not in catalog["crests"]:
                raise ValueError("第 %d 枚符文的指定纹章无效" % index)
        elif effect_crest:
            raise ValueError("第 %d 枚符文的附加纹章字段不应有值" % index)
    else:
        if effect or effect_crest:
            raise ValueError("第 %d 枚符文不能带效果" % index)
    source = spec.get("sourceUid")
    source_uid = None
    if source not in (None, "", 0):
        try:
            source_uid = int(source)
        except Exception:
            raise ValueError("第 %d 枚符文的克隆来源不是整数" % index)
    return {
        "key": key,
        "grade": grade,
        "crest": crest,
        "effect": effect,
        "effect_crest": effect_crest,
        "sourceUid": source_uid,
        "locks": [],
    }


def validate_gear_spec(spec, catalog, runes_by_uid, new_rune_count, old_value_name):
    if not isinstance(spec, dict):
        raise ValueError("%s 格式不正确" % old_value_name)
    base = str(spec.get("base", ""))
    item = gear_item(catalog, base)
    if not item:
        raise ValueError("%s 的底材不存在: %s" % (old_value_name, base))
    slot = item["slot"]
    is_wings = gear_is_wings(catalog, base)
    # A weapon's type is fixed by its base. Armor can keep weapon-specific
    # affixes because the game rolled them against whatever weapon was equipped
    # at roll time and keeps them after later weapon swaps; the future loadout
    # is unknown here, so armor is not gated by the current weapon.
    weapon = item if slot == "weapon" else None
    slots = catalog["spire"].get("slots") or []
    if slot not in slots and not is_wings:
        raise ValueError("%s 的底材不是可穿着的四个部位之一" % old_value_name)
    try:
        grade = int(spec.get("grade", 0))
        enhance = int(spec.get("enhance", 0))
    except Exception:
        raise ValueError("%s 的等级或强化不是整数" % old_value_name)
    if is_wings:
        grade = 3
    grade_max = max_gear_grade(catalog)
    if grade < 0 or grade > grade_max:
        raise ValueError("%s 的品质必须在 0-%d" % (old_value_name, grade_max))
    enhance_cap = max_gear_enhance(catalog, grade, base)
    if enhance < 0 or enhance > enhance_cap:
        raise ValueError("%s 的强化必须在 0-%d" % (old_value_name, enhance_cap))

    look = spec.get("look") or ""
    if is_wings and look:
        raise ValueError("%s 是尾翼，不能设置外观" % old_value_name)
    if is_wings and (spec.get("apex") or spec.get("crest10")):
        raise ValueError("%s 是尾翼，不能设置 apex 或 crest10（纹章十）" % old_value_name)
    if look:
        look_info = catalog["looks"].get(str(look))
        if not look_info:
            raise ValueError("%s 的外观不存在: %s" % (old_value_name, look))
        if look_info.get("host") != base:
            raise ValueError("%s 的外观与底材不匹配" % old_value_name)

    lines_in = spec.get("lines") or []
    if not isinstance(lines_in, list):
        raise ValueError("%s 的词条格式不正确" % old_value_name)
    # 1.2.1: wings enhance without gaining random affixes (SpireGear.enhance
    # returns early for wings).  They always carry exactly zero lines, at any
    # enhance level; normal gear still owes line_count(enhance) entries.
    owed = 0 if is_wings else line_count(catalog, enhance)
    if len(lines_in) != owed:
        if is_wings:
            raise ValueError(
                "%s 是尾翼，强化不产生随机词条，收到 %d 条词条"
                % (old_value_name, len(lines_in))
            )
        raise ValueError("%s 需要 %d 条词条（+%d 强化），收到 %d" % (old_value_name, owed, enhance, len(lines_in)))
    lines = []
    seen = set()
    for index, line in enumerate(lines_in):
        if not isinstance(line, dict):
            raise ValueError("%s 第 %d 条词条格式不正确" % (old_value_name, index + 1))
        affix_id = str(line.get("id", ""))
        affix = next((a for a in catalog["affixes"] if a["id"] == affix_id), None)
        if not affix:
            raise ValueError("%s 第 %d 条词条不存在: %s" % (old_value_name, index + 1, affix_id))
        allowed_slots = affix.get("slots")
        if allowed_slots is not None and slot not in allowed_slots:
            raise ValueError("%s 的词条 %s 不能用于 %s" % (old_value_name, affix_id, slot))
        if slot == "weapon":
            check_only(affix, weapon, catalog)
        if affix.get("unique"):
            if affix_id in seen:
                raise ValueError("%s 的独特词条 %s 重复了" % (old_value_name, affix_id))
            seen.add(affix_id)
        roll_min, roll_max = roll_range(catalog)
        try:
            roll = float(line.get("roll", roll_max))
        except Exception:
            raise ValueError("%s 第 %d 条词条 roll 不是数字" % (old_value_name, index + 1))
        if roll < roll_min or roll > roll_max:
            raise ValueError(
                "%s 第 %d 条词条 roll 必须在 %g-%g"
                % (old_value_name, index + 1, roll_min, roll_max)
            )
        out = {"id": affix_id, "roll": roll, "locked": False}
        if affix_id == "sp_element":
            element_count = len(catalog["spire"].get("elements") or []) or 5
            try:
                element = int(line.get("element", 1))
            except Exception:
                raise ValueError(
                    "%s 的 sp_element 需要 element 1-%d" % (old_value_name, element_count)
                )
            if element < 1 or element > element_count:
                raise ValueError(
                    "%s 的 sp_element 元素必须在 1-%d" % (old_value_name, element_count)
                )
            out["element"] = element
        lines.append(out)

    apex = spec.get("apex") or ""
    apex_obj = None
    if apex:
        apex = str(apex)
        info = catalog["apex"].get(apex)
        if not info:
            raise ValueError("%s 的 apex 不存在: %s" % (old_value_name, apex))
        slots = info.get("slots")
        if slots is not None and slot not in slots:
            raise ValueError("%s 的 apex %s 不能用于 %s" % (old_value_name, apex, slot))
        if slot == "weapon":
            check_only_value(info.get("only"), "%s 的 apex %s" % (old_value_name, apex), weapon, catalog)
        apex_min = int(catalog["spire"].get("apexMinEnhance", 4))
        if enhance < apex_min:
            raise ValueError(
                "%s 的 apex 至少需要 +%d 强化" % (old_value_name, apex_min)
            )
        apex_obj = {"id": apex, "value": float(info.get("min", 0))}

    crest10 = spec.get("crest10") or ""
    if crest10:
        if apex_obj is None:
            raise ValueError("%s 的 crest10 需要先设置 apex（1.2.0 读档只保留带 apex 的纹章十）" % old_value_name)
        crest10 = str(crest10)
        if crest10 not in catalog["crests"]:
            raise ValueError("%s 的 crest10 不存在: %s" % (old_value_name, crest10))
        crest_min = int(catalog["spire"].get("crest10MinEnhance", catalog["spire"]["maxEnhance"]))
        # crest10 is unlocked at +10 and, like the game's upgrade flow, stays
        # valid when the same piece is later enhanced above +10.  Only dropping
        # below the unlock threshold removes it.
        if enhance < crest_min:
            raise ValueError(
                "%s 的 crest10 至少需要 +%d 强化" % (old_value_name, crest_min)
            )

    set_id = str(spec.get("set") or "")
    if set_id:
        set_info = (catalog.get("sets") or {}).get(set_id)
        if not set_info:
            raise ValueError("%s 的套装不存在: %s" % (old_value_name, set_id))
        allowed_slots = set_info.get("slots") or []
        if allowed_slots and slot not in allowed_slots:
            raise ValueError("%s 的 %s 套装不能用于 %s" % (old_value_name, set_id, slot))
    if is_wings and (apex or crest10):
        raise ValueError("%s 是尾翼，不能设置 apex 或 crest10（纹章十）" % old_value_name)

    sockets_in = spec.get("sockets") or []
    if not isinstance(sockets_in, list):
        raise ValueError("%s 的符文槽格式不正确" % old_value_name)
    max_places = max_gear_sockets(catalog, base)
    if max_places <= 0:
        if sockets_in:
            raise ValueError("%s 不能镶嵌符文" % old_value_name)
    try:
        broken = int(spec.get("broken", 0) or 0)
    except Exception:
        raise ValueError("%s 的破损孔位不是整数" % old_value_name)
    if broken < 0 or broken > max_places:
        raise ValueError("%s 的破损孔位必须在 0-%d" % (old_value_name, max_places))
    open_places = max(0, max_places - broken)
    try:
        holes = int(spec["holes"]) if spec.get("holes") is not None else len(sockets_in)
    except Exception:
        raise ValueError("%s 的已开孔位不是整数" % old_value_name)
    if holes < 0 or holes > open_places:
        raise ValueError("%s 的已开孔位必须在 0-%d" % (old_value_name, open_places))
    if len(sockets_in) > holes:
        raise ValueError("%s 最多有 %d 个已开孔位，收到 %d 个符文" % (old_value_name, holes, len(sockets_in)))
    sockets_in = list(sockets_in) + [0] * (holes - len(sockets_in))
    socket_sources = []
    for entry in sockets_in:
        if entry in (0, None, ""):
            socket_sources.append(None)
            continue
        if isinstance(entry, dict):
            if set(entry.keys()) != {"new"}:
                raise ValueError("%s 的符文槽引用格式不正确" % old_value_name)
            try:
                index = int(entry["new"])
            except Exception:
                raise ValueError("%s 的符文槽引用编号不是整数" % old_value_name)
            if index < 0 or index >= new_rune_count:
                raise ValueError("%s 的符文槽引用了不存在的新符文 %s" % (old_value_name, index))
            socket_sources.append(("new", index))
            continue
        try:
            uid = int(entry)
        except Exception:
            raise ValueError("%s 的符文槽编号不是整数" % old_value_name)
        if uid not in runes_by_uid:
            raise ValueError("%s 的符文槽引用了不存在的符文 %s" % (old_value_name, uid))
        socket_sources.append(uid)

    custom = spec.get("custom") or ""
    if custom:
        custom = str(custom)
        name_max = int(catalog["spire"].get("nameMax", 24))
        if len(custom) > name_max:
            raise ValueError(
                "%s 的自定义名称最多 %d 个字" % (old_value_name, name_max)
            )

    source = spec.get("sourceUid")
    source_uid = None
    if source not in (None, "", 0):
        try:
            source_uid = int(source)
        except Exception:
            raise ValueError("%s 的克隆来源不是整数" % old_value_name)
    target = spec.get("uid")
    target_uid = None
    if target not in (None, "", 0):
        if isinstance(target, bool):
            raise ValueError("%s 的原地编辑 uid 不是整数" % old_value_name)
        try:
            target_uid = int(target)
        except Exception:
            raise ValueError("%s 的原地编辑 uid 不是整数" % old_value_name)

    spent = None
    spent_raw = spec.get("spent")
    if spent_raw is not None:
        if isinstance(spent_raw, bool):
            raise ValueError("%s 的 spent 不是整数" % old_value_name)
        try:
            spent = int(spent_raw)
        except Exception:
            raise ValueError("%s 的 spent 不是整数" % old_value_name)
        if spent < 0:
            raise ValueError("%s 的 spent 必须是非负整数" % old_value_name)

    return {
        "base": base,
        "slot": slot,
        "grade": grade,
        "enhance": enhance,
        "spent": spent,
        "look": str(look) if look else "",
        "lines": lines,
        "apex": apex_obj,
        "crest10": str(crest10) if crest10 else "",
        "set": set_id,
        "socket_sources": socket_sources,
        "holes": holes,
        "broken": broken,
        "max_places": max_places,
        "custom": str(custom) if custom else "",
        "forging": int(spec.get("forging", 0) or 0),
        "sourceUid": source_uid,
        "targetUid": target_uid,
    }


def _is_int(value):
    return isinstance(value, int) and not isinstance(value, bool)


def _int_value(value, label, low, high=None):
    if not _is_int(value):
        raise ValueError("%s 必须是整数" % label)
    if value < low or (high is not None and value > high):
        raise ValueError("%s 超出允许范围" % label)
    return value


def _talent_points_total(best_floor, catalog=None):
    constants = _talent_constants(catalog) if catalog is not None else {}
    base = _positive_int(constants.get("BASE_POINTS"), 3)
    cap = constants.get("POINT_CAP") if isinstance(constants.get("POINT_CAP"), dict) else {}
    first = _positive_int(cap.get("first"), 100)
    first_div = _positive_int(cap.get("firstDiv"), 2)
    later_div = _positive_int(cap.get("laterDiv"), 10)
    best = max(0, int(best_floor or 0))
    return base + min(best, first) // first_div + max(0, best - first) // later_div


DEFAULT_TALENT_ENDLESS_MAX = 40
DEFAULT_TALENT_ENDLESS_FULL = 20


def _talent_constants(catalog):
    doc = catalog.get("talents") if isinstance(catalog, dict) else {}
    constants = (doc or {}).get("constants") if isinstance(doc, dict) else {}
    return constants if isinstance(constants, dict) else {}


def _positive_int(value, default):
    return int(value) if _is_int(value) and value > 0 else int(default)


def _talent_endless_max(catalog=None, node=None):
    """1.2.1 ENDLESS_MAX (40, fallback for older catalogs); a node's own
    ``maxLevel`` may only lower the cap, never raise it to the old 9999."""
    limit = _positive_int(
        _talent_constants(catalog).get("ENDLESS_MAX"), DEFAULT_TALENT_ENDLESS_MAX
    )
    if isinstance(node, dict):
        node_max = node.get("maxLevel")
        if _is_int(node_max) and node_max > 0:
            limit = min(limit, int(node_max))
    return limit


def _talent_endless_full(catalog=None):
    """1.2.1 ENDLESS_FULL (20): ranks 1-20 pay full value, 21-40 pay half."""
    return _positive_int(
        _talent_constants(catalog).get("ENDLESS_FULL"), DEFAULT_TALENT_ENDLESS_FULL
    )


def _talent_endless_times(level, catalog=None):
    """1.2.1 ``SpireTalentData.endless_times``: effective value-levels.

    ``min(l, ENDLESS_FULL) + max(0, l - ENDLESS_FULL) * 0.5`` with ``l``
    clamped to ``0..ENDLESS_MAX``.  Ranks above 20 only pay half value, so
    any read-only benefit preview must scale the per-rank gain by this.
    """
    try:
        level = int(level)
    except (TypeError, ValueError):
        level = 0
    capped = max(0, min(level, _talent_endless_max(catalog)))
    full = _talent_endless_full(catalog)
    return float(min(capped, full)) + float(max(0, capped - full)) * 0.5


def _talent_endless_owned_total(rank, node, max_level=None, catalog=None):
    """Cumulative shard cost for owning endless ranks 1..rank.

    1.2.1 caps an endless node at ENDLESS_MAX (40).  ``rank`` is clamped to
    that real cap (or an explicit ``max_level``) so cost extrapolation never
    prices a level the game refuses to store.  The stored
    ``endlessOwnedTotals`` table is used when it covers the rank; otherwise
    the game's ``round(ENDLESS_PRICE * ENDLESS_STEP ** (level - 1))`` price
    series is continued with the same per-step rounding.  Pass the catalog
    so 1.2.2's ENDLESS_PRICE=400 / ENDLESS_STEP=1.08 are used; without it the
    legacy 1.2.1 values are only a last-resort fallback.
    """
    node = node if isinstance(node, dict) else {}
    if isinstance(rank, bool):
        return 0
    try:
        rank = int(rank)
    except (TypeError, ValueError):
        return 0
    if rank < 1:
        return 0
    if max_level is None:
        node_max = node.get("maxLevel")
        if _is_int(node_max) and 1 <= node_max <= DEFAULT_TALENT_ENDLESS_MAX:
            limit = int(node_max)
        else:
            # Old 1.2.0 snapshots stored maxLevel=9999; the 1.2.1 rule is 40.
            limit = DEFAULT_TALENT_ENDLESS_MAX
    else:
        limit = _positive_int(max_level, DEFAULT_TALENT_ENDLESS_MAX)
    rank = min(rank, limit)
    totals = node.get("endlessOwnedTotals") or []
    if 1 <= rank <= len(totals):
        return int(totals[rank - 1])
    constants = ((catalog or {}).get("talents") or {}).get("constants") or {}
    step = Decimal(str(constants.get("ENDLESS_STEP", "1.15")))
    base_price = int(node.get("price") or constants.get("ENDLESS_PRICE") or 2000)
    total = Decimal(0)
    price = Decimal(base_price)
    start = 1
    if totals:
        start = len(totals) + 1
        total = Decimal(int(totals[-1]))
        price = Decimal(base_price) * (step ** len(totals))
    for _level in range(start, rank + 1):
        total += price.quantize(Decimal("1"), rounding=ROUND_HALF_UP)
        price *= step
    return int(total)


def _validate_talents(value, catalog, sections):
    doc = catalog.get("talents") or {}
    constants = _talent_constants(catalog)
    plans_count = _positive_int(constants.get("PLANS"), 3)
    keys_limit = _positive_int(constants.get("KEYS_LIT"), 2)
    point_rules = constants.get("POINT_RULES") if isinstance(constants.get("POINT_RULES"), dict) else {}
    point_origin = int(point_rules.get("origin", 0))
    point_key = int(point_rules.get("key", 3))
    point_other = int(point_rules.get("other", 1))
    point_endless_min = int(point_rules.get("endlessMin", 1))
    endless_per_point = int(constants.get("ENDLESS_POINTS_PER_RANK", point_rules.get("endlessStep", 5)) or 5)
    nodes = {str(n.get("id")): n for n in (doc.get("nodes") or []) if n.get("id")}
    if not nodes:
        raise ValueError("工坊目录缺少刻纹盘节点数据")
    required = {"owned", "plan", "plans", "repeat"}
    # 1.2.2 adds SpireTalents.PRICE_V=2 and stores the same marker in the
    # save next to the four classic fields.  The game uses it to run its
    # one-off talent-price cut (PRICE / ENDLESS_PRICE / ENDLESS_STEP changed
    # in 1.2.2); drop it and the game would treat the save as an old price
    # version again.  Preserve it verbatim on every talent edit.
    if not isinstance(value, dict) or not required.issubset(value.keys()) or not set(value.keys()).issubset(required | {"price_v"}):
        raise ValueError("刻纹盘必须完整包含 owned / plan / plans / repeat 四个字段（可带新版 price_v）")
    owned_raw = value.get("owned")
    repeat_raw = value.get("repeat")
    if not isinstance(owned_raw, dict) or not isinstance(repeat_raw, dict):
        raise ValueError("刻纹盘的 owned / repeat 必须是对象")
    owned = {}
    for node_id, paid in owned_raw.items():
        nid = str(node_id)
        if nid == "origin" or nid not in nodes:
            raise ValueError("刻纹盘节点不存在: %s" % nid)
        if not _is_int(paid) or paid < 0:
            raise ValueError("刻纹盘节点 %s 的已付碎片必须是非负整数" % nid)
        owned[nid] = int(paid)
    repeat = {}
    for node_id, level in repeat_raw.items():
        nid = str(node_id)
        if nid not in owned:
            raise ValueError("刻纹盘 repeat 只能包含已解锁的无尽节点: %s" % nid)
        if nodes[nid].get("kind") != "endless":
            raise ValueError("刻纹盘 repeat 只能包含无尽节点: %s" % nid)
        max_level = _talent_endless_max(catalog, nodes[nid])
        if not _is_int(level) or level < 1 or level > max_level:
            raise ValueError("刻纹盘无尽节点 %s 的等级必须在 1-%d" % (nid, max_level))
        repeat[nid] = int(level)
    # ``owned`` values are the shard accounting used for refunds/anti-cheat.
    # The game does not re-derive them on load and older saves may have ring
    # prices that differ from the extracted catalogue; accept any non-negative
    # integer here and only canonicalize new nodes in the UI.
    for nid in list(owned):
        if nodes[nid].get("kind") == "endless":
            repeat.setdefault(nid, 1)
    plan = value.get("plan")
    if not _is_int(plan) or not (0 <= plan < plans_count):
        raise ValueError("刻纹盘当前方案必须是 0-%d" % (plans_count - 1))
    plans_raw = value.get("plans")
    if not isinstance(plans_raw, list) or len(plans_raw) != plans_count:
        raise ValueError("刻纹盘 plans 必须是 %d 个数组" % plans_count)
    best_floor = int(_value_of(sections, "spire", "best_floor", 0) or 0)
    total_points = _talent_points_total(best_floor, catalog)
    plans = []
    for plan_index, raw_plan in enumerate(plans_raw):
        if not isinstance(raw_plan, list) or any(not isinstance(x, str) for x in raw_plan):
            raise ValueError("刻纹盘方案 %d 必须是节点 id 数组" % (plan_index + 1))
        if len(set(raw_plan)) != len(raw_plan):
            raise ValueError("刻纹盘方案 %d 有重复节点" % (plan_index + 1))
        for nid in raw_plan:
            if nid == "origin" or nid not in nodes:
                raise ValueError("刻纹盘方案 %d 节点不存在: %s" % (plan_index + 1, nid))
            if nid not in owned:
                raise ValueError("刻纹盘方案 %d 包含未解锁节点: %s" % (plan_index + 1, nid))
            if int(nodes[nid].get("gate") or 0) > best_floor:
                raise ValueError("刻纹盘方案 %d 的节点 %s 需要最高层 %d" % (plan_index + 1, nid, int(nodes[nid].get("gate") or 0)))
        keys_lit = sum(1 for nid in raw_plan if nodes[nid].get("kind") == "key")
        if keys_lit > keys_limit:
            raise ValueError("刻纹盘方案 %d 最多点亮 %d 个誓约节点" % (plan_index + 1, keys_limit))
        allowed = set(raw_plan)
        seen = {"origin"}
        queue = deque(["origin"])
        while queue:
            at = queue.popleft()
            for nxt in (nodes.get(at, {}).get("links") or []):
                if nxt in allowed and nxt not in seen:
                    seen.add(nxt)
                    queue.append(nxt)
        unreachable = [nid for nid in raw_plan if nid not in seen]
        if unreachable:
            raise ValueError("刻纹盘方案 %d 不连通，需要补上前置节点: %s" % (plan_index + 1, "、".join(unreachable[:4])))
        used = 0
        for nid in raw_plan:
            kind = nodes[nid].get("kind")
            if kind == "key":
                used += point_key
            elif kind == "endless":
                # SpireTalentData.points(): max(1, ceil(level / 5)) — one
                # point per 5 ranks, not 5 points per rank (the old code had
                # the division backwards; 2020-floor plan 1 is 245/245).
                used += max(point_endless_min, math.ceil(repeat.get(nid, 1) / endless_per_point))
            else:
                used += point_other
        if used > total_points:
            raise ValueError("刻纹盘方案 %d 需要 %d 点，超过当前上限 %d" % (plan_index + 1, used, total_points))
        plans.append(list(raw_plan))
    result = {"owned": owned, "plan": int(plan), "plans": plans, "repeat": repeat}
    if "price_v" in value:
        price_v = value.get("price_v")
        if not _is_int(price_v) or price_v < 0:
            raise ValueError("刻纹盘 price_v 必须是非负整数")
        result["price_v"] = int(price_v)
    return result


def _simple_list(value, label):
    if not isinstance(value, list) or any(not isinstance(x, str) for x in value):
        raise ValueError("%s 必须是字符串数组" % label)
    return list(value)


def _validate_talent_field(value, catalog, sections):
    return _validate_talents(value, catalog, sections)


def _start_rune_keys(catalog):
    choices = catalog.get("startRunes")
    if isinstance(choices, list) and choices:
        return {str(item.get("k")) for item in choices if isinstance(item, dict) and item.get("k")}
    return {
        key for key, info in (catalog.get("runes") or {}).items()
        if info.get("type") not in ("class", "rule")
    }


def _all_rune_keys(catalog):
    keys = set(catalog.get("allRuneKeys") or [])
    keys.update((catalog.get("runes") or {}).keys())
    return keys


def _validate_start_pick(value, catalog, sections):
    if not isinstance(value, str):
        raise ValueError("起始选择必须是字符串")
    ranks = _value_of(sections, "legacy", "ranks", {}) or {}
    if value == "":
        return value
    if value == "gold":
        if int(ranks.get("start_gold", 0) or 0) < 1:
            raise ValueError("还没有在 Legacy 中解锁金币起始选择")
        return value
    if value == "socket":
        if int(ranks.get("start_socket", 0) or 0) < 1:
            raise ValueError("还没有在 Legacy 中解锁开孔起始选择")
        return value
    if value.startswith("rune:"):
        key = value[5:]
        if int(ranks.get("start_rune", 0) or 0) < 1:
            raise ValueError("还没有在 Legacy 中解锁符文起始选择")
        if key and key in _start_rune_keys(catalog):
            return value
        raise ValueError("起始符文不存在或不能作为起始选择: %s" % key)
    raise ValueError("无效的起始选择: %s" % value)


def _validate_folders(value, catalog, sections):
    if not isinstance(value, list):
        raise ValueError("符文文件夹必须是数组")
    if len(value) > 12:
        raise ValueError("符文文件夹最多 12 个")
    out = []
    rune_keys = _all_rune_keys(catalog)
    for index, folder in enumerate(value):
        if not isinstance(folder, dict):
            raise ValueError("第 %d 个符文文件夹格式不正确" % (index + 1))
        name = str(folder.get("name") or "").strip()[:16]
        raw_runes = folder.get("runes") or []
        if not isinstance(raw_runes, list) or any(not isinstance(key, str) for key in raw_runes):
            raise ValueError("第 %d 个符文文件夹的符文必须是字符串数组" % (index + 1))
        if len(raw_runes) > 120:
            raise ValueError("第 %d 个符文文件夹最多 120 枚符文" % (index + 1))
        if len(set(raw_runes)) != len(raw_runes):
            raise ValueError("第 %d 个符文文件夹内有重复符文" % (index + 1))
        for key in raw_runes:
            if key not in rune_keys:
                raise ValueError("第 %d 个符文文件夹包含不存在的符文: %s" % (index + 1, key))
        out.append({"name": name, "runes": list(raw_runes)})
    return out


def _validate_folder_on(value, catalog, sections):
    return _int_value(value, "当前符文文件夹", -1, 11)


def _validate_school_list(value, label, allowed):
    out = _simple_list(value, label)
    if len(set(out)) != len(out):
        raise ValueError("%s 有重复的学派" % label)
    for name in out:
        if name not in allowed:
            raise ValueError("%s 包含不存在的学派: %s" % (label, name))
    return out


def _crest_ids(catalog):
    order = catalog.get("crestOrder") or list((catalog.get("crests") or {}).keys())
    return list(order)


def _material_dict(value, label, allowed):
    if not isinstance(value, dict):
        raise ValueError("%s 必须是对象" % label)
    out = {}
    for key, amount in value.items():
        if key not in allowed:
            raise ValueError("%s 包含未知条目: %s" % (label, key))
        if not _is_int(amount) or amount < 0:
            raise ValueError("%s 的 %s 数量必须是非负整数" % (label, key))
        if amount:
            out[key] = int(amount)
    return out


def _mold_keys(catalog):
    extras = catalog.get("gearExtras") or {}
    slots = (extras.get("molds") or {}).get("keys") or ["weapon", "head", "body", "boots"]
    tiers = (extras.get("molds") or {}).get("tiers") or {"2": "II", "3": "III", "4": "IV", "5": "V", "6": "VI"}
    return {str(slot) + ":" + str(tier) for slot in slots for tier in tiers}


def _validate_molds(value, catalog, sections):
    if not isinstance(value, dict):
        raise ValueError("模具 必须是对象")
    out = {}
    for key, amount in value.items():
        match = re.match(r"^(weapon|head|body|boots):(\d+)$", str(key))
        if not match or int(match.group(2)) < 2:
            raise ValueError("模具 包含未知条目: %s" % key)
        if not _is_int(amount) or amount < 0:
            raise ValueError("模具 的 %s 数量必须是非负整数" % key)
        if amount:
            out[key] = int(amount)
    return out


def _cast_keys(catalog):
    casts = (catalog.get("gearExtras") or {}).get("casts") or {}
    out = set((casts.get("grades") or {}).keys()) | set((casts.get("relics") or {}).keys()) | set((casts.get("bits") or {}).keys())
    return out


def _validate_thrall_list_basic(value, catalog, sections):
    if not isinstance(value, list):
        raise ValueError("魔仆列表必须是数组")
    if len(value) > 100:
        raise ValueError("魔仆数量过多")
    return value


def _validate_thrall_runes_basic(value, catalog, sections):
    if not isinstance(value, list):
        raise ValueError("魔仆符文列表必须是数组")
    return value


def _validate_bool_field(value, label):
    if not isinstance(value, bool):
        raise ValueError("%s 必须是 true/false" % label)
    return value


def _validate_core_field(value, label):
    return _int_value(value, label, 0, 999999)


def _validate_auto_melt_runes(value, catalog, sections):
    return _int_value(value, "自动分解符文等级", 0, 2)


def _validate_carry_slots(value, catalog, sections):
    return _int_value(value, "携带栏位", 4, 20) if value in (4, 6, 8, 10, 12, 14, 16, 18, 20) else _invalid_carry_slots()


def _invalid_carry_slots():
    raise ValueError("携带栏位只能是 4/6/8/10/12/14/16/18/20")


def _validate_carry(value, catalog, sections):
    if not isinstance(value, list) or any(not _is_int(x) for x in value):
        raise ValueError("已携带装备必须是装备 uid 数组")
    gear = _value_of(sections, "spire", "gear", [])
    uids = {g.get("uid") for g in gear if isinstance(g, dict)}
    loadout = _value_of(sections, "spire", "loadout", {}) or {}
    equipped = {uid for uid in loadout.values() if isinstance(uid, int)}
    if len(set(value)) != len(value):
        raise ValueError("已携带装备有重复 uid")
    for uid in value:
        if uid not in uids:
            raise ValueError("已携带装备 uid 不存在: %s" % uid)
        if uid in equipped:
            raise ValueError("已携带装备不能同时在当前配装中: %s" % uid)
    return list(value)


def _validate_charms_open(value, catalog, sections):
    out = _simple_list(value, "已发现护符")
    if len(set(out)) != len(out):
        raise ValueError("已发现护符列表有重复项")
    allowed = {"candle", "bounty", "ledger", "watchdrum", "sheath", "writ", "aegis", "pocketwatch", "anvil", "gale", "coin", "luckycurse"}
    for name in out:
        if name not in allowed:
            raise ValueError("未知护符: %s" % name)
    return out


def _validate_looks(value, catalog, sections):
    doc = catalog.get("looksCatalog")
    if not isinstance(doc, dict) or not doc.get("outfits"):
        raise ValueError("工坊目录缺少外观/角色数据")
    if not isinstance(value, dict):
        raise ValueError("feats.looks 必须是对象")
    old = _value_of(sections, "feats", "looks", {}) or {}
    if not isinstance(old, dict):
        old = {}

    def pick(key, default):
        return value[key] if key in value else old.get(key, default)

    rows = {row.get("id"): row for row in (doc.get("characters") or []) if isinstance(row, dict) and row.get("id")}
    official = set(doc.get("officialOpen") or [])
    default_character = str(doc.get("defaultCharacter") or "wanderer")
    character = str(pick("character", default_character) or default_character)
    if character not in rows:
        raise ValueError("角色不存在: %s" % character)
    characters = _simple_list(pick("characters", []), "已解锁角色")
    if len(set(characters)) != len(characters):
        raise ValueError("已解锁角色有重复项")
    for cid in characters:
        if cid not in rows:
            raise ValueError("已解锁角色不存在: %s" % cid)
    if character not in official and character != default_character and character not in characters:
        raise ValueError("角色尚未解锁: %s（请先勾选解锁）" % character)

    outfits = {row.get("id"): row for row in (doc.get("outfits") or []) if isinstance(row, dict) and row.get("id")}
    skin_rows = [row for row in (doc.get("skins") or []) if isinstance(row, dict) and row.get("id")]
    skins_by_id = {row["id"]: row for row in skin_rows}
    decor = {row.get("id"): row for row in (doc.get("decor") or []) if isinstance(row, dict) and row.get("id")}
    all_looks = set(outfits) | set(skins_by_id) | set(decor)
    free_looks = set(doc.get("freeLooks") or [])
    owned = _simple_list(pick("owned", []), "已拥有外观")
    if len(set(owned)) != len(owned):
        raise ValueError("已拥有外观有重复项")
    for lid in owned:
        if lid not in all_looks:
            raise ValueError("外观不存在: %s" % lid)
    outfit = str(pick("outfit", doc.get("defaultOutfit") or "wanderer") or "")
    if outfit not in outfits:
        raise ValueError("服装不存在: %s" % outfit)
    if outfit not in owned and outfit not in free_looks:
        raise ValueError("服装尚未拥有: %s（请先获得/勾选拥有）" % outfit)
    raw_skins = pick("skins", {}) or {}
    if not isinstance(raw_skins, dict):
        raise ValueError("武器皮肤必须是对象")
    skin_groups = set(doc.get("skinGroups") or [])
    clean_skins = {}
    for group, sid in raw_skins.items():
        if group not in skin_groups:
            raise ValueError("武器皮肤分组不存在: %s" % group)
        if sid in (None, ""):
            continue
        sid = str(sid)
        info = skins_by_id.get(sid)
        if not info or info.get("group") != group:
            raise ValueError("皮肤 %s 不属于 %s 组" % (sid, group))
        if sid not in owned:
            raise ValueError("皮肤尚未拥有: %s（请先获得/勾选拥有）" % sid)
        clean_skins[group] = sid
    raw_decor = _simple_list(pick("decor", []), "已摆放装饰")
    if len(set(raw_decor)) != len(raw_decor):
        raise ValueError("已摆放装饰有重复项")
    for did in raw_decor:
        if did not in decor:
            raise ValueError("装饰不存在: %s" % did)
        if did not in owned:
            raise ValueError("装饰尚未拥有: %s（请先获得/勾选拥有）" % did)
    show_gear = pick("show_gear", True)
    if not isinstance(show_gear, bool):
        raise ValueError("展示当前装备必须是 true/false")
    return {
        "character": character,
        "characters": characters,
        "decor": raw_decor,
        "outfit": outfit,
        "owned": owned,
        "show_gear": show_gear,
        "skins": clean_skins,
    }


def _validate_throne_group(edits, catalog, sections):
    related = ("throne.open", "throne.on", "throne.step", "throne.best_stars", "throne.best_step", "legacy.hell_cleared")
    if not any(field in edits for field in related):
        return
    def get(field):
        if field in edits:
            return edits[field]
        return _value_of(sections, *_split_field(field), None)
    opened = int(get("throne.open") or 0)
    on = bool(get("throne.on"))
    step = int(get("throne.step") or 1)
    hell = bool(get("legacy.hell_cleared"))
    top = max(opened, 1 if hell else 0)
    if on:
        if top <= 0:
            raise ValueError("灰烬王座尚未开启：需要通关地狱或提高王座已开放阶数")
        if step > top:
            raise ValueError("灰烬王座当前已开放到第 %d 阶，不能设为第 %d 阶出战" % (top, step))


def _validate_ranks(value, catalog, sections):
    if not isinstance(value, dict):
        raise ValueError("Legacy 升级表必须是对象")
    old = _value_of(sections, "legacy", "ranks", {}) or {}
    out = {}
    fixed_limits = {
        "vigor": 10, "purse": 3, "craft": 5, "insight": 3, "satchel": 4, "gallery": 2,
        "ws_guard": 2, "ws_transfer": 2, "ws_salvage": 2, "ws_reroll": 4, "ws_shelf": 1,
        "ws_bell": 2, "ws_relic": 2, "ws_spire_gear": 999, "ws_spire_runes": 999,
        # 1.2.1 in-tower battle bag (SPIRE_BAG_START 30 + rank * 4).  Bought
        # with shards like ws_spire_gear/runes, so the same practical 999 cap.
        "ws_spire_bag": 999,
        "start_gold": 1, "start_rune": 1, "start_socket": 1,
    }
    # Keys a pre-1.2.1 save may not contain yet but the editor may add.
    addable = {"bag", "ws_spire_bag"}
    def limit_for(key):
        if key in fixed_limits:
            return fixed_limits[key]
        if key == "bag":
            return 999
        if key.endswith(".level"):
            return 3
        if key.endswith((".advanced", ".legend", ".unlock")):
            return 1
        return 999 if key in old else None
    for key, amount in value.items():
        if key not in old and key not in addable:
            raise ValueError("Legacy 升级键不存在: %s" % key)
        max_level = limit_for(key)
        if max_level is None:
            raise ValueError("Legacy 升级键不存在: %s" % key)
        if not _is_int(amount) or amount < 0 or amount > max_level:
            raise ValueError("Legacy 升级 %s 的等级必须是 0-%d 的整数" % (key, max_level))
        out[key] = int(amount)
    return out


def _validate_thrall_group(edits, catalog, sections):
    doc = catalog.get("thralls") or {}
    grades = {g.get("id"): g for g in (doc.get("grades") or [])}
    kinds = {
        k.get("id"): k for k in (doc.get("kinds") or [])
        if isinstance(k, dict) and k.get("id")
    }
    # 1.2.1 boss thralls (lich / bonedragon / lavalord / demonlord) live
    # beside the normal kinds as BOSS_KINDS / BOSS_ORDER.  They are not a
    # 27th rune and keep the same save entry shape; the only extra rule is
    # that natural appraisal starts at rules.bossGrade (3), so a lower-grade
    # boss is not something the game can ever generate.
    boss_kinds = {}
    for entry in (doc.get("bossKinds") or []):
        if isinstance(entry, dict) and entry.get("id"):
            boss_kinds[entry["id"]] = entry
    for entry in (doc.get("bossOrder") or []):
        kid = entry.get("id") if isinstance(entry, dict) else entry
        if isinstance(kid, str) and kid and kid not in boss_kinds:
            boss_kinds[kid] = {"id": kid, "boss": True}
    kinds.update(boss_kinds)
    tempers = {t.get("id"): t for t in (doc.get("tempers") or [])}
    rules = doc.get("rules") or {}
    boss_grade = rules.get("bossGrade", 3)
    if not _is_int(boss_grade):
        boss_grade = 3
    rune_ids = {r.get("id"): r for r in (doc.get("runes") or [])}
    if not grades or not kinds or not tempers or not rune_ids:
        raise ValueError("工坊目录缺少魔仆数据")
    def get(field, default):
        if field in edits:
            return edits[field]
        return _value_of(sections, *_split_field(field), default)
    thralls_raw = get("spire.thralls", [])
    runes_raw = get("spire.thrall_runes", [])
    if not isinstance(thralls_raw, list) or not isinstance(runes_raw, list):
        raise ValueError("魔仆与魔仆符文必须是数组")
    runes = []
    rune_by_uid = {}
    for index, raw in enumerate(runes_raw):
        if not isinstance(raw, dict):
            raise ValueError("第 %d 枚魔仆符文格式不正确" % (index + 1))
        uid = raw.get("uid")
        rid = raw.get("id")
        grade = raw.get("grade")
        if not _is_int(uid) or uid < 1:
            raise ValueError("第 %d 枚魔仆符文的 uid 无效" % (index + 1))
        if rid not in rune_ids:
            raise ValueError("第 %d 枚魔仆符文的 id 不存在: %s" % (index + 1, rid))
        if not _is_int(grade) or grade < 0 or grade > 2:
            raise ValueError("第 %d 枚魔仆符文的等级必须在 0-2" % (index + 1))
        if rune_ids[rid].get("legendOnly") and grade != 2:
            raise ValueError("魔仆符文 %s 只能为传说等级" % rid)
        if uid in rune_by_uid:
            raise ValueError("魔仆符文 uid 重复: %d" % uid)
        entry = {"uid": int(uid), "id": rid, "grade": int(grade)}
        runes.append(entry)
        rune_by_uid[uid] = entry
    thralls = []
    used_uids = set(rune_by_uid)
    all_uids = []
    equipped_runes = set()
    level_cap = int(rules.get("cap") or 20)
    for index, raw in enumerate(thralls_raw):
        if not isinstance(raw, dict):
            raise ValueError("第 %d 只魔仆格式不正确" % (index + 1))
        uid = raw.get("uid")
        if not _is_int(uid) or uid < 1:
            raise ValueError("第 %d 只魔仆的 uid 无效" % (index + 1))
        if uid in used_uids:
            raise ValueError("魔仆/魔仆符文 uid 全局重复: %d" % uid)
        used_uids.add(uid)
        kind_id = raw.get("kind")
        if kind_id not in kinds:
            raise ValueError("第 %d 只魔仆的动物不存在: %s" % (index + 1, kind_id))
        grade = raw.get("grade")
        if not _is_int(grade) or grade < 0 or grade >= len(grades):
            raise ValueError("第 %d 只魔仆的阶数无效" % (index + 1))
        if kind_id in boss_kinds and grade < boss_grade:
            boss_name = boss_kinds[kind_id].get("name") or boss_kinds[kind_id].get("n") or kind_id
            raise ValueError(
                "第 %d 只魔仆是首领「%s」，只能自然生成于 %d 阶及以上，当前 %d 阶"
                % (index + 1, boss_name, boss_grade, grade)
            )
        g = grades[grade]
        temper = raw.get("temper")
        if temper not in tempers:
            raise ValueError("第 %d 只魔仆的秉性不存在: %s" % (index + 1, temper))
        atk = raw.get("atk")
        speed = raw.get("speed")
        growth = raw.get("growth")
        for label, val, bounds in (("攻击", atk, g.get("atk") or [0, 0]), ("速度", speed, g.get("speed") or [0, 0]), ("成长", growth, g.get("growth") or [0, 0])):
            if isinstance(val, bool) or not isinstance(val, (int, float)):
                raise ValueError("第 %d 只魔仆的%s不是数字" % (index + 1, label))
            if val < float(bounds[0]) - 1e-9 or val > float(bounds[1]) + 1e-9:
                raise ValueError("第 %d 只魔仆的%s必须在 %.2f-%.2f" % (index + 1, label, float(bounds[0]), float(bounds[1])))
        level = raw.get("level")
        if not _is_int(level) or level < 0 or level > level_cap:
            raise ValueError("第 %d 只魔仆的等级必须在 0-%d" % (index + 1, level_cap))
        socket_count = int(g.get("sockets") or 0)
        sockets_raw = raw.get("sockets")
        if not isinstance(sockets_raw, list) or len(sockets_raw) != socket_count:
            raise ValueError("第 %d 只魔仆需要 %d 个符文槽" % (index + 1, socket_count))
        sockets = []
        seen_runes = set()
        seen_rune_ids = set()
        for value in sockets_raw:
            if not _is_int(value):
                raise ValueError("第 %d 只魔仆的符文槽必须是 uid" % (index + 1))
            if value == 0:
                sockets.append(0)
                continue
            if value not in rune_by_uid:
                raise ValueError("第 %d 只魔仆引用了不存在的魔仆符文 uid %s" % (index + 1, value))
            if value in equipped_runes:
                raise ValueError("魔仆符文 uid %s 被多只魔仆重复镶嵌" % value)
            equipped_runes.add(value)
            if value in seen_runes:
                raise ValueError("第 %d 只魔仆重复镶嵌同一枚魔仆符文" % (index + 1))
            seen_runes.add(value)
            rune_id = rune_by_uid[value]["id"]
            if rune_id in seen_rune_ids:
                raise ValueError("第 %d 只魔仆重复镶嵌了同 id 的魔仆符文: %s" % (index + 1, rune_id))
            seen_rune_ids.add(rune_id)
            sockets.append(value)
        thralls.append({
            "uid": int(uid), "kind": kind_id, "grade": int(grade),
            "atk": float(atk), "speed": float(speed), "growth": float(growth),
            "temper": temper, "level": int(level), "sockets": sockets,
        })
        all_uids.append(uid)
    allocated = {r["uid"] for r in runes} | set(all_uids)
    active = get("spire.thrall_active", 0)
    if not _is_int(active) or active < 0:
        raise ValueError("当前出战的魔仆 uid 无效")
    if thralls:
        if active not in all_uids:
            active = thralls[0]["uid"]
    else:
        active = 0
    next_uid = get("spire.thrall_uid", 1)
    if not _is_int(next_uid) or next_uid < 1:
        raise ValueError("魔仆 next_uid 必须是正整数")
    next_uid = max(next_uid, max(allocated) + 1 if allocated else 1)
    cores = get("spire.thrall_cores", 0)
    gift = get("spire.thrall_gift", False)
    if not _is_int(cores) or cores < 0:
        raise ValueError("灾厄魔核数量必须是非负整数")
    if not isinstance(gift, bool):
        raise ValueError("魔仆赠礼标记必须是 true/false")
    edits["spire.thralls"] = thralls
    edits["spire.thrall_runes"] = runes
    edits["spire.thrall_active"] = int(active)
    edits["spire.thrall_uid"] = int(next_uid)
    edits["spire.thrall_cores"] = int(cores)
    edits["spire.thrall_gift"] = gift


def _validate_workshop_group(edits, catalog, sections):
    folders = edits["workshop.folders"] if "workshop.folders" in edits else _value_of(sections, "workshop", "folders", [])
    index = edits["workshop.folder_on"] if "workshop.folder_on" in edits else _value_of(sections, "workshop", "folder_on", -1)
    if not isinstance(folders, list) or not _is_int(index):
        raise ValueError("符文文件夹状态格式不正确")
    if index < -1 or index >= len(folders):
        raise ValueError("当前符文文件夹下标超出范围")
    edits["workshop.folders"] = folders
    edits["workshop.folder_on"] = int(index)


def _validate_school_group(edits, catalog, sections):
    allowed = set(_crest_ids(catalog))
    def get(field, default):
        if field in edits:
            return edits[field]
        return _value_of(sections, *_split_field(field), default)
    pin_slots = _int_value(get("schools.pin_slots", 0), "置顶学派槽位", 0, 2)
    ban_slots = _int_value(get("schools.ban_slots", 0), "禁用学派槽位", 0, 3)
    pinned = _validate_school_list(get("schools.pinned", []), "置顶学派", allowed)
    banned = _validate_school_list(get("schools.banned", []), "禁用学派", allowed)
    if len(pinned) > pin_slots:
        raise ValueError("置顶学派数量 %d 超过槽位 %d" % (len(pinned), pin_slots))
    if len(banned) > ban_slots:
        raise ValueError("禁用学派数量 %d 超过槽位 %d" % (len(banned), ban_slots))
    overlap = sorted(set(pinned) & set(banned))
    if overlap:
        raise ValueError("学派不能同时置顶和禁用: %s" % "、".join(overlap))
    edits["schools.pin_slots"] = pin_slots
    edits["schools.ban_slots"] = ban_slots
    edits["schools.pinned"] = pinned
    edits["schools.banned"] = banned


def _validate_carry_group(edits, catalog, sections):
    carry = edits["spire.carry"] if "spire.carry" in edits else _value_of(sections, "spire", "carry", [])
    slots = edits["spire.carry_slots"] if "spire.carry_slots" in edits else _value_of(sections, "spire", "carry_slots", 4)
    if not isinstance(carry, list) or any(not _is_int(x) for x in carry):
        raise ValueError("已携带装备必须是 uid 数组")
    slots = _int_value(slots, "携带栏位", 1, 32)
    if len(carry) > slots:
        raise ValueError("已携带装备数量超过携带栏位 %d" % slots)
    edits["spire.carry"] = carry
    edits["spire.carry_slots"] = slots


EDIT_FIELDS.update({
    "spire.talents": _validate_talent_field,
    "spire.thralls": _validate_thrall_list_basic,
    "spire.thrall_runes": _validate_thrall_runes_basic,
    "spire.thrall_cores": lambda value, catalog, sections: _validate_core_field(value, "灾厄魔核"),
    "spire.thrall_gift": lambda value, catalog, sections: _validate_bool_field(value, "魔仆赠礼标记"),
    "spire.thrall_active": lambda value, catalog, sections: _validate_core_field(value, "当前出战魔仆 uid"),
    "spire.thrall_uid": lambda value, catalog, sections: _int_value(value, "魔仆 next_uid", 1, 2147483647),
    "workshop.start_pick": _validate_start_pick,
    "workshop.folders": _validate_folders,
    "workshop.folder_on": _validate_folder_on,
    "schools.pin_slots": lambda value, catalog, sections: _int_value(value, "置顶学派槽位", 0, 2),
    "schools.ban_slots": lambda value, catalog, sections: _int_value(value, "禁用学派槽位", 0, 3),
    "schools.pinned": lambda value, catalog, sections: _validate_school_list(value, "置顶学派", set(_crest_ids(catalog))),
    "schools.banned": lambda value, catalog, sections: _validate_school_list(value, "禁用学派", set(_crest_ids(catalog))),
    "spire.stones": lambda value, catalog, sections: _material_dict(value, "高塔石头", {"%s_%d" % (k, t) for k in ("blaze", "fang", "scale") for t in range(3)}),
    "spire.molds": _validate_molds,
    "spire.mats": lambda value, catalog, sections: _material_dict(value, "套装材料", set((catalog.get("sets") or {}).keys())),
    "spire.treasures": lambda value, catalog, sections: _material_dict(value, "高塔宝物", {"grade_up", "free_enhance", "free_reroll", "rune_legend", "full_salvage", "crest_pick"}),
    "spire.casts": lambda value, catalog, sections: _material_dict(value, "高塔铸模/残片", _cast_keys(catalog)),
    "spire.auto_melt": lambda value, catalog, sections: _validate_bool_field(value, "自动分解装备"),
    "spire.auto_melt_runes": _validate_auto_melt_runes,
    "spire.carry": _validate_carry,
    "spire.carry_slots": _validate_carry_slots,
    "legacy.ranks": _validate_ranks,
    # 1.2.1 tower-gate key: a plain bool, editable only when the save already
    # carries the key (real 1.2.1 saves do; pre-1.2.1 saves keep it absent and
    # the edit is rejected instead of inventing a new legacy key).
    "legacy.spire_card": lambda value, catalog, sections: _validate_bool_field(value, "塔门钥石"),
    "charms.open": _validate_charms_open,
    "feats.looks": _validate_looks,
    "throne.open": lambda value, catalog, sections: _int_value(value, "灰烬王座已开放阶数", 0, 5),
    "throne.on": lambda value, catalog, sections: _validate_bool_field(value, "灰烬王座出战开关"),
    "throne.step": lambda value, catalog, sections: _int_value(value, "灰烬王座当前阶数", 1, 5),
    "throne.best_stars": lambda value, catalog, sections: _int_value(value, "灰烬王座最高星数", -1, 99),
    "throne.best_step": lambda value, catalog, sections: _int_value(value, "灰烬王座最高通关阶数", 0, 5),
    "legacy.hell_cleared": lambda value, catalog, sections: _validate_bool_field(value, "地狱通关标记"),
})


POST_EDIT_VALIDATORS = (
    _validate_thrall_group,
    _validate_workshop_group,
    _validate_school_group,
    _validate_carry_group,
    _validate_throne_group,
)


def validate_and_prepare(spec, catalog, sections, text):
    if not isinstance(spec, dict):
        raise ValueError("spec 必须是对象")
    if spec.get("gameVersion") and str(spec["gameVersion"]) != str(catalog.get("version")):
        raise ValueError("工坊数据版本与游戏版本不一致，请先更新工坊目录")
    current_sha = sha256_text(text)
    expected_sha = spec.get("baseSha256")
    if expected_sha is not None and expected_sha != current_sha:
        raise ValueError("存档在读取后发生了变化，请刷新后重试")
    spire = sections["spire"]["keys"]
    old_gear = spire.get("gear", {}).get("value", [])
    old_runes = spire.get("runes", {}).get("value", [])
    old_loadout = spire.get("loadout", {}).get("value", {})
    if not isinstance(old_loadout, dict):
        raise ValueError("存档的 [spire] loadout 结构异常")
    if not isinstance(old_gear, list) or not isinstance(old_runes, list):
        raise ValueError("存档的 [spire] gear/runes 结构异常")
    runes_by_uid = {int(r.get("uid", 0)): r for r in old_runes if isinstance(r, dict)}

    character = None
    character_span = None
    looks_expected = None
    desired_character = spec.get("character")
    if desired_character not in (None, ""):
        desired_character = str(desired_character)
        characters = catalog.get("characters") or {}
        if desired_character not in characters:
            raise ValueError("角色不存在: %s" % desired_character)
        feats = sections.get("feats", {}).get("keys", {})
        looks_assign = feats.get("looks")
        if not looks_assign or not isinstance(looks_assign.get("value"), dict):
            raise ValueError("当前存档没有可写的角色数据（[feats] looks）")
        looks = looks_assign["value"]
        current_character = str(looks.get("character") or "")
        unlocked = looks.get("characters") if isinstance(looks.get("characters"), list) else []
        if desired_character != current_character and desired_character != "wanderer" and desired_character not in unlocked:
            raise ValueError("角色尚未解锁: %s" % desired_character)
        if desired_character != current_character:
            found = _find_dict_string_field(text, looks_assign["start"], "character")
            if not found:
                raise ValueError("无法定位 [feats] looks.character")
            character_span = (found[0], found[1])
            looks_expected = dict(looks)
            looks_expected["character"] = desired_character
            character = desired_character

    rune_specs = spec.get("runes") or []
    if not isinstance(rune_specs, list):
        raise ValueError("runes 必须是数组")
    prepared_runes = [
        validate_rune_spec(item, catalog, i + 1) for i, item in enumerate(rune_specs)
    ]

    gear_specs = spec.get("gear") or []
    if not isinstance(gear_specs, list):
        raise ValueError("gear 必须是数组")
    prepared = [
        validate_gear_spec(item, catalog, runes_by_uid, len(prepared_runes), "第 %d 件装备" % (i + 1))
        for i, item in enumerate(gear_specs)
    ]
    for raw, item in zip(gear_specs, prepared):
        item["specFields"] = set(raw.keys()) if isinstance(raw, dict) else set()
    gear_by_uid = {
        entry.get("uid"): entry
        for entry in old_gear
        if isinstance(entry, dict) and isinstance(entry.get("uid"), int)
    }
    edited_uids = set()
    for index, item in enumerate(prepared):
        source_uid = item.get("sourceUid")
        if source_uid is not None and source_uid not in gear_by_uid:
            raise ValueError("第 %d 件装备的克隆来源不存在: %s" % (index + 1, source_uid))
        target_uid = item.get("targetUid")
        if target_uid is not None:
            if source_uid is not None:
                raise ValueError("第 %d 件装备不能同时指定克隆来源和原地编辑 uid" % (index + 1))
            if target_uid not in gear_by_uid:
                raise ValueError("第 %d 件装备要编辑的 uid 不存在: %s" % (index + 1, target_uid))
            if target_uid in edited_uids:
                raise ValueError("同一件装备不能在一次写入中重复编辑: %s" % target_uid)
            edited_uids.add(target_uid)
            old_item = gear_by_uid[target_uid]
            old_slot = (gear_item(catalog, str(old_item.get("base", ""))) or {}).get("slot")
            if old_slot != item["slot"]:
                raise ValueError(
                    "第 %d 件装备原地编辑不能改变部位（%s → %s）"
                    % (index + 1, old_slot or "?", item["slot"])
                )
    for index, item in enumerate(prepared_runes):
        source_uid = item.get("sourceUid")
        if source_uid is not None and source_uid not in runes_by_uid:
            raise ValueError("第 %d 枚符文的克隆来源不存在: %s" % (index + 1, source_uid))

    equip = bool(spec.get("equip", False))
    if equip:
        by_slot = {}
        for item in prepared:
            by_slot.setdefault(item["slot"], []).append(item)
        required_slots = set(catalog["spire"]["slots"])
        optional_slots = {"wings"}
        if (not required_slots.issubset(by_slot)
                or (set(by_slot) - required_slots - optional_slots)
                or any(len(v) != 1 for v in by_slot.values())):
            raise ValueError("自动装备需要恰好包含武器、头盔、护甲、靴子各一件，可选一件尾翼")

    # A ``loadout`` spec changes only [spire] loadout and leaves every gear
    # item untouched.  ``null`` removes a slot (the game itself does
    # ``loadout.erase(slot)`` when unequipping).  A provided uid must belong to
    # an existing gear item of the matching slot.
    raw_loadout = spec.get("loadout")
    loadout_only = None
    if raw_loadout is not None:
        if equip:
            raise ValueError("equip 和 loadout 不能同时指定")
        if not isinstance(raw_loadout, dict):
            raise ValueError("loadout 必须是对象")
        loadout_only = dict(old_loadout)
        for slot, value in raw_loadout.items():
            if not isinstance(slot, str) or slot not in ("weapon", "head", "body", "boots", "wings"):
                raise ValueError("loadout 槽位无效: %s" % slot)
            if value is None:
                loadout_only.pop(slot, None)
                continue
            if isinstance(value, bool):
                raise ValueError("loadout.%s 必须是 uid 或 null" % slot)
            try:
                uid = int(value)
            except Exception:
                raise ValueError("loadout.%s 必须是 uid 或 null" % slot)
            if uid <= 0 or uid not in gear_by_uid:
                raise ValueError("loadout.%s 引用了不存在的装备 uid: %s" % (slot, value))
            entry = gear_by_uid[uid]
            entry_slot = (gear_item(catalog, str(entry.get("base", ""))) or {}).get("slot")
            if entry_slot != slot:
                raise ValueError(
                    "loadout.%s 的装备 uid %s 属于 %s 部位" % (slot, uid, entry_slot or "未知")
                )
            loadout_only[slot] = uid
        active_uids = [v for v in loadout_only.values() if isinstance(v, int) and not isinstance(v, bool)]
        if len(active_uids) != len(set(active_uids)):
            raise ValueError("loadout 不能把同一件装备同时穿在两个槽位")

    raw_set = spec.get("set") or {}
    if not isinstance(raw_set, dict):
        raise ValueError("set 必须是对象")
    set_values = dict(raw_set)
    for field, value in set_values.items():
        if field not in SCALAR_FIELDS:
            raise ValueError("不允许修改字段: %s" % field)
        if isinstance(value, bool) or not isinstance(value, int):
            raise ValueError("%s 必须是整数" % field)
        section, key, minimum, maximum = SCALAR_FIELDS[field]
        if section not in sections or key not in sections[section]["keys"]:
            raise ValueError("存档中找不到字段: %s" % field)
        if value < minimum or (maximum is not None and value > maximum):
            raise ValueError("%s 超出允许范围" % field)
    # Keep the 1.2.0 zero-based tiers and the legacy five-tier mirrors in sync.
    # Only add a mirror when the user did not supply it explicitly, and only
    # when that field exists in this save.
    for source, mirror in TIER_MIRRORS:
        if source not in set_values or mirror in set_values:
            continue
        _section, _key, _, _ = SCALAR_FIELDS[mirror]
        if _section not in sections or _key not in sections[_section]["keys"]:
            continue
        tier = set_values[source]
        set_values[mirror] = TIER_TO_FIVE[tier] if 0 <= tier < len(TIER_TO_FIVE) else tier
    for source, mirror in TIER_MIRRORS:
        if source in set_values and mirror in set_values:
            tier = set_values[source]
            expected = TIER_TO_FIVE[tier] if 0 <= tier < len(TIER_TO_FIVE) else tier
            if set_values[mirror] != expected:
                raise ValueError("难度字段 %s 与旧镜像 %s 不一致" % (source, mirror))
    for source, mirror in TIER_MIRRORS:
        if mirror in set_values and source not in set_values:
            source_section, source_key = _split_field(source)
            if _value_of(sections, source_section, source_key, None) is not None:
                raise ValueError(
                    "1.2.0 读取 %s；请修改新字段，而不是只改旧镜像 %s" % (source, mirror)
                )
    tier_pick = set_values.get("legacy.tier_pick", _value_of(sections, "legacy", "tier_pick", None))
    tier_open = set_values.get("legacy.tier_open", _value_of(sections, "legacy", "tier_open", None))
    if tier_pick is not None and tier_open is not None and tier_pick > tier_open:
        raise ValueError("当前难度（tier_pick）不能高于已开放难度（tier_open）")

    raw_edits = spec.get("edits") or {}
    if not isinstance(raw_edits, dict):
        raise ValueError("edits 必须是对象")
    # Validators that depend on another value being changed in the same spec
    # must see the effective state, not only the file on disk.  This matters
    # for lowering best_floor together with talents, and for editing
    # legacy.ranks together with start_pick in the meta page.
    effective_sections = copy.deepcopy(sections)
    if "spire.best_floor" in set_values and "spire" in effective_sections:
        effective_sections["spire"].setdefault("keys", {})["best_floor"] = {
            "value": set_values["spire.best_floor"]
        }
    if isinstance(raw_edits.get("legacy.ranks"), dict) and "legacy" in effective_sections:
        effective_sections["legacy"].setdefault("keys", {})["ranks"] = {
            "value": copy.deepcopy(raw_edits["legacy.ranks"])
        }
    prepared_edits = {}
    for field, value in raw_edits.items():
        validator = EDIT_FIELDS.get(field)
        if validator is None:
            raise ValueError("不允许修改字段: %s" % field)
        section, key = _split_field(field)
        if section not in sections or key not in sections[section]["keys"]:
            raise ValueError("存档中找不到字段: %s" % field)
        use_sections = effective_sections if field in ("spire.talents", "workshop.start_pick", "workshop.folders") else sections
        prepared_edits[field] = validator(value, catalog, use_sections)
    showcase_edits = spec.get("showcase_edits")
    showcase_warnings = []
    if showcase_edits is not None:
        showcase_lists = {
            name: _value_of(sections, "legacy", name, [])
            for name in ger.SHOWCASE_LISTS
        }
        showcase_result = ger.apply_showcase_edits(showcase_edits, showcase_lists, catalog)
        if not showcase_result.get("ok"):
            raise ValueError(
                "展示柜进化装备编辑未通过校验：" + "；".join(showcase_result.get("errors") or [])
            )
        showcase_warnings = list(showcase_result.get("warnings") or [])
        for name in ger.SHOWCASE_LISTS:
            after_list = showcase_result["lists"][name]
            if after_list != showcase_lists[name]:
                field = "legacy." + name
                if field in prepared_edits:
                    raise ValueError("同一份写入不能同时通过 edits 和 showcase_edits 修改 %s" % field)
                prepared_edits[field] = after_list
    if "spire.best_floor" in set_values and "spire.talents" not in raw_edits:
        old_talents = _value_of(sections, "spire", "talents", None)
        if old_talents is not None:
            try:
                _validate_talents(old_talents, catalog, effective_sections)
            except ValueError as exc:
                raise ValueError("修改高塔最高层后，现有刻纹盘方案会失效；请先在刻纹盘调整方案: %s" % exc)
    for hook in POST_EDIT_VALIDATORS:
        hook(prepared_edits, catalog, sections)

    # Allocate new UIDs from the global spire UID counter.
    used = set()
    for entry in old_gear:
        if isinstance(entry, dict) and isinstance(entry.get("uid"), int):
            used.add(entry["uid"])
    for entry in old_runes:
        if isinstance(entry, dict) and isinstance(entry.get("uid"), int):
            used.add(entry["uid"])
    next_uid = spire.get("next_uid", {}).get("value", 0)
    if not isinstance(next_uid, int):
        next_uid = 0
    next_uid = max([next_uid] + [u + 1 for u in used])

    new_gear = []
    new_runes = []
    direct_runes = []
    replacement_gear = {}
    built_gear = []
    old_gear_index = {
        entry.get("uid"): index
        for index, entry in enumerate(old_gear)
        if isinstance(entry, dict)
    }
    for item in prepared_runes:
        rune = dict(item)
        source_uid = rune.pop("sourceUid", None)
        rune["uid"] = next_uid
        next_uid += 1
        if source_uid is not None:
            rune = merge_unknown(rune, runes_by_uid[source_uid], RUNE_FIELDS)
        direct_runes.append(rune)
        new_runes.append(rune)
    for item in prepared:
        target_uid = item.get("targetUid")
        if target_uid is not None:
            gear_uid = target_uid
        else:
            gear_uid = next_uid
            next_uid += 1
        sockets = []
        old_sockets = None
        if target_uid is not None:
            old_sockets = (gear_by_uid.get(target_uid) or {}).get("sockets") or []
        for socket_index, source_uid in enumerate(item["socket_sources"]):
            if source_uid is None:
                sockets.append(0)
                continue
            if isinstance(source_uid, tuple) and source_uid[0] == "new":
                sockets.append(direct_runes[source_uid[1]]["uid"])
                continue
            if old_sockets is not None and socket_index < len(old_sockets) and old_sockets[socket_index] == source_uid:
                # An in-place edit keeps the same rune object (same uid) when
                # the slot was not changed.  Choosing a different owned rune
                # still goes through the clone path below, matching the
                # "from owned rune" semantics of the create workshop.
                sockets.append(source_uid)
                continue
            source = runes_by_uid[source_uid]
            rune = {
                "uid": next_uid,
                "key": source.get("key", ""),
                "grade": source.get("grade", 0),
                "crest": source.get("crest", ""),
                "effect": source.get("effect", ""),
                "effect_crest": source.get("effect_crest", ""),
                "locks": [],
            }
            rune = merge_unknown(rune, source, RUNE_FIELDS)
            new_runes.append(rune)
            sockets.append(rune["uid"])
            next_uid += 1
        gear = {
            "uid": gear_uid,
            "base": item["base"],
            "grade": item["grade"],
            "lines": item["lines"],
            "enhance": item["enhance"],
            # Per-gear ``spent`` (sent by the wing plan) wins over the legacy
            # top-level fallback.  When neither supplies it, the in-place /
            # wing-clone preservation below keeps the existing value.
            "spent": item["spent"] if item.get("spent") is not None else int(spec.get("spent", 0) or 0),
            "sockets": sockets,
            "seed": random.SystemRandom().randrange(1, 2**31 - 1),
            "maker": MAKER,
        }
        # 1.2.0 socketing: ``holes`` is the number of opened sockets and is
        # independent of the enhancement level.  ``broken`` is only persisted
        # when a burst actually destroyed a place.
        gear["holes"] = item["holes"]
        if item.get("broken"):
            gear["broken"] = item["broken"]
        source_gear = gear_by_uid.get(target_uid if target_uid is not None else item.get("sourceUid"))
        fields = item.get("specFields") or set()
        source_is_wings = (
            isinstance(source_gear, dict)
            and gear_is_wings(catalog, str(source_gear.get("base", "")))
            and gear_is_wings(catalog, item["base"])
        )
        # 1.2.1: a wings edit/clone must not silently drop the existing +N.
        # The current edit form and the one-click wing plan do not always
        # resend enhance/spent; when the spec omits ``enhance`` keep the old
        # value (still validated against the real 0..20 cap).  Explicit
        # ``enhance`` values, including 0, always win.
        if source_is_wings and "enhance" not in fields:
            old_enhance = source_gear.get("enhance", 0)
            if isinstance(old_enhance, bool):
                old_enhance = None
            else:
                try:
                    old_enhance = int(old_enhance)
                except (TypeError, ValueError):
                    old_enhance = None
            wing_cap = max_gear_enhance(catalog, item["grade"], item["base"])
            if old_enhance is None or old_enhance < 0 or old_enhance > wing_cap:
                raise ValueError(
                    "尾翼 #%s 的原有强化 %r 超出 0-%d；请显式指定 enhance 修正"
                    % (source_gear.get("uid", "?"), source_gear.get("enhance"), wing_cap)
                )
            item["enhance"] = old_enhance
            gear["enhance"] = old_enhance
        if target_uid is not None and isinstance(source_gear, dict):
            # Fields the current forms do not send (seed / maker / spent /
            # forging, or any form field removed on purpose) must survive an
            # in-place edit.  Explicit fields such as apex:"", set:"" still
            # clear the value.
            if "look" not in fields:
                item["look"] = source_gear.get("look", "") or ""
            if "apex" not in fields:
                old_apex = source_gear.get("apex")
                item["apex"] = copy.deepcopy(old_apex) if isinstance(old_apex, dict) else None
            if "crest10" not in fields:
                item["crest10"] = source_gear.get("crest10", "") or ""
            if "set" not in fields:
                item["set"] = source_gear.get("set", "") or ""
            if "forging" not in fields:
                item["forging"] = int(source_gear.get("forging", 0) or 0)
            if "custom" not in fields:
                item["custom"] = source_gear.get("custom", "") or ""
            if "broken" not in fields:
                item["broken"] = int(source_gear.get("broken", 0) or 0)
                if item["broken"]:
                    gear["broken"] = item["broken"]
            if "spent" not in fields:
                gear["spent"] = int(source_gear.get("spent", 0) or 0)
            if "seed" not in fields:
                gear["seed"] = source_gear.get("seed", gear["seed"])
            if "maker" not in fields:
                gear["maker"] = source_gear.get("maker", MAKER)
        if target_uid is None and source_is_wings:
            # Cloning an existing wing (workshop "clone"/target plan): keep the
            # fields the spec does not cover so the new piece is not reset to
            # +0 / spent=0 / no set.
            if "spent" not in fields:
                gear["spent"] = int(source_gear.get("spent", 0) or 0)
            if "set" not in fields and not item.get("set"):
                old_set = str(source_gear.get("set", "") or "")
                set_info = (catalog.get("sets") or {}).get(old_set)
                if old_set and isinstance(set_info, dict):
                    allowed_slots = set_info.get("slots") or []
                    if not allowed_slots or "wings" in allowed_slots:
                        item["set"] = old_set
            if "forging" not in fields:
                item["forging"] = int(source_gear.get("forging", 0) or 0)
            if "custom" not in fields:
                item["custom"] = str(source_gear.get("custom", "") or "")
        if source_gear is not None:
            source_lines = source_gear.get("lines") or []
            merged_lines = []
            for index, line in enumerate(item["lines"]):
                source_line = source_lines[index] if index < len(source_lines) else None
                if isinstance(source_line, dict) and source_line.get("id") == line.get("id"):
                    line = merge_unknown(line, source_line, LINE_FIELDS)
                    if target_uid is not None:
                        # The workshop form does not expose the line lock;
                        # editing another field must not silently unlock it.
                        line["locked"] = bool(source_line.get("locked", False))
                merged_lines.append(line)
            item["lines"] = merged_lines
            gear["lines"] = merged_lines
            source_apex = source_gear.get("apex")
            if (
                isinstance(source_apex, dict)
                and item["apex"]
                and source_apex.get("id") == item["apex"].get("id")
            ):
                item["apex"] = merge_unknown(item["apex"], source_apex, APEX_FIELDS)
        if item["look"]:
            gear["look"] = item["look"]
        if item["apex"]:
            gear["apex"] = item["apex"]
        if item["crest10"]:
            gear["crest10"] = item["crest10"]
        if item.get("set"):
            gear["set"] = item["set"]
        if item["forging"]:
            gear["forging"] = item["forging"]
        if item["custom"]:
            gear["custom"] = item["custom"]
        if source_gear is not None:
            gear = merge_unknown(gear, source_gear, GEAR_FIELDS)
        built_gear.append(gear)
        if target_uid is not None:
            replacement_gear[old_gear_index[target_uid]] = gear
        else:
            new_gear.append(gear)

    final_gear = list(old_gear)
    for index, gear in replacement_gear.items():
        final_gear[index] = gear
    final_gear.extend(new_gear)

    if equip:
        # Keep independent slots (wings in particular) that ``equip`` does
        # not generate.  Older code rebuilt the whole dict from the 4 tower
        # slots and silently dropped a worn wings uid.
        loadout = dict(old_loadout)
        loadout.update({item["slot"]: gear["uid"] for item, gear in zip(prepared, built_gear)})
    else:
        loadout = loadout_only

    final_loadout = loadout if loadout is not None else old_loadout
    warnings = showcase_warnings + collect_gear_warnings(
        old_gear, replacement_gear, new_gear, old_runes, new_runes,
        final_gear, final_loadout, catalog,
    )

    return {
        "new_gear": new_gear,
        "final_gear": final_gear,
        "replacement_gear": replacement_gear,
        "edited_uids": sorted(edited_uids),
        "new_runes": new_runes,
        "next_uid": next_uid,
        "loadout": loadout,
        "warnings": warnings,
        "set": set_values,
        "edits": prepared_edits,
        "equip": equip,
        "old_gear": old_gear,
        "old_runes": old_runes,
        "character": character,
        "character_span": character_span,
        "looks_expected": looks_expected,
    }


def build_operations(sections, plan, text):
    ops = []
    spire = sections["spire"]["keys"]
    if plan["new_gear"] or plan.get("replacement_gear"):
        assign = spire["gear"]
        if assign["value"] != plan["old_gear"]:
            raise ValueError("存档结构在准备期间发生了变化")
        # Replacing the array handles both in-place edits (same uid) and
        # appended gear in one deterministic operation.
        ops.append((assign["start"], assign["end"], dump_value(plan["final_gear"])))
    if plan["new_runes"]:
        assign = spire["runes"]
        if assign["value"] != plan["old_runes"]:
            raise ValueError("存档结构在准备期间发生了变化")
        insert_at = assign["end"] - 1
        if text[insert_at] != "]":
            raise ValueError("无法定位 runes 数组结尾")
        payload = ", ".join(dump_value(item) for item in plan["new_runes"])
        if plan["old_runes"]:
            payload = ", " + payload
        ops.append((insert_at, insert_at, payload))

    if plan["new_gear"] or plan["new_runes"]:
        ops.append(
            (
                spire["next_uid"]["start"],
                spire["next_uid"]["end"],
                dump_value(plan["next_uid"]),
            )
        )
    if plan.get("loadout") is not None:
        ops.append(
            (
                spire["loadout"]["start"],
                spire["loadout"]["end"],
                dump_value(plan["loadout"]),
            )
        )
    for field, value in plan["set"].items():
        section, key, _, _ = SCALAR_FIELDS[field]
        assign = sections[section]["keys"][key]
        ops.append((assign["start"], assign["end"], dump_value(value)))
    for field, value in (plan.get("edits") or {}).items():
        section, key = _split_field(field)
        assign = sections[section]["keys"][key]
        ops.append((assign["start"], assign["end"], dump_value(value)))
    if plan.get("character") and plan.get("character_span"):
        ops.append((plan["character_span"][0], plan["character_span"][1], dump_value(plan["character"])))
    return ops


def apply_operations(text, ops):
    result = text
    for start, end, replacement in sorted(ops, key=lambda item: item[0], reverse=True):
        result = result[:start] + replacement + result[end:]
    return result


def verify_new_text(old_sections, new_text, plan, catalog, save_path):
    new_sections = scan_sections(new_text, set(ALL_SECTIONS))
    if set(new_sections) != set(old_sections):
        raise ValueError("写入后区段发生变化")
    changed = {
        ("spire", "gear"),
        ("spire", "runes"),
        ("spire", "next_uid"),
        ("spire", "loadout"),
    }
    changed.update((SCALAR_FIELDS[field][0], SCALAR_FIELDS[field][1]) for field in plan["set"])
    changed.update(_split_field(field) for field in (plan.get("edits") or {}))
    if plan.get("character"):
        changed.add(("feats", "looks"))
    for section, data in old_sections.items():
        new_data = new_sections[section]
        old_keys = data["keys"]
        new_keys = new_data["keys"]
        if set(old_keys) != set(new_keys):
            raise ValueError("写入后 %s 的字段集合发生变化" % section)
        for key, old_assign in old_keys.items():
            if (section, key) in changed:
                continue
            if old_assign["value"] != new_keys[key]["value"]:
                raise ValueError("写入后无关字段 %s.%s 发生了变化" % (section, key))
    if plan["new_gear"] or plan.get("replacement_gear"):
        new_gear = new_sections["spire"]["keys"]["gear"]["value"]
        if new_gear != plan["final_gear"]:
            raise ValueError("写入后装备列表不符合预期")
    if plan["new_runes"]:
        new_runes = new_sections["spire"]["keys"]["runes"]["value"]
        if new_runes[:len(plan["old_runes"])] != plan["old_runes"]:
            raise ValueError("写入后原有符文内容发生变化")
        if new_runes[len(plan["old_runes"]):] != plan["new_runes"]:
            raise ValueError("写入后新增符文内容不符合预期")
    if plan["new_gear"] or plan["new_runes"]:
        if new_sections["spire"]["keys"]["next_uid"]["value"] != plan["next_uid"]:
            raise ValueError("写入后 next_uid 不符合预期")
    if plan.get("loadout") is not None:
        if new_sections["spire"]["keys"]["loadout"]["value"] != plan["loadout"]:
            raise ValueError("写入后 loadout 不符合预期")
    for field, value in plan["set"].items():
        section, key, _, _ = SCALAR_FIELDS[field]
        if new_sections[section]["keys"][key]["value"] != value:
            raise ValueError("写入后 %s 不符合预期" % field)
    for field, value in (plan.get("edits") or {}).items():
        section, key = _split_field(field)
        if new_sections[section]["keys"][key]["value"] != value:
            raise ValueError("写入后 %s 不符合预期" % field)
    if plan.get("character"):
        new_looks = new_sections.get("feats", {}).get("keys", {}).get("looks", {}).get("value")
        if new_looks != plan.get("looks_expected"):
            raise ValueError("写入后角色字段不符合预期")
    return new_sections


def apply_spec(save_path, spec, catalog):
    if same_path(save_path, DEFAULT_SAVE) and game_running():
        raise ValueError("游戏正在运行，请先完全退出游戏")
    text = read_text(save_path)
    sections = scan_sections(text, set(ALL_SECTIONS))
    if not spec.get("dryRun"):
        status = compat.write_status(catalog, sections)
        if not status["supported"]:
            raise ValueError("写入已禁用：" + status["reason"])
    plan = validate_and_prepare(spec, catalog, sections, text)
    ops = build_operations(sections, plan, text)
    new_text = apply_operations(text, ops)
    verify_new_text(sections, new_text, plan, catalog, save_path)
    if spec.get("dryRun"):
        summary = summary_from_text(new_text, save_path, catalog, {"dryRun": True})
        summary["addedGear"] = [item["uid"] for item in plan["new_gear"]]
        summary["addedRunes"] = [item["uid"] for item in plan["new_runes"]]
        if plan.get("warnings"):
            summary["warnings"] = plan["warnings"]
        if plan.get("edited_uids"):
            summary["editedGear"] = plan["edited_uids"]
        return summary
    backup = make_backup(save_path, text)
    atomic_write(save_path, new_text)
    after = read_summary(save_path, catalog)
    after["addedGear"] = [item["uid"] for item in plan["new_gear"]]
    after["addedRunes"] = [item["uid"] for item in plan["new_runes"]]
    if plan.get("warnings"):
        after["warnings"] = plan["warnings"]
    if plan.get("edited_uids"):
        after["editedGear"] = plan["edited_uids"]
    after["backup"] = backup
    return after


def apply_live_backup(save_path, spec, catalog):
    """Write a validated candidate into the game's own backup folder.

    The live legacy.cfg is never touched.  The game's 「存档备份」 panel lists
    ``user://backups/legacy-YYYYMMDD-HHMMSS.cfg`` and restoring one calls
    MetaProgress.reload(), so the game can pick up this candidate without a
    restart.  The candidate is produced by the normal apply_spec validation /
    verification path against a private copy of the current save.
    """
    if not isinstance(spec, dict):
        raise ValueError("spec 必须是对象")
    live_text = read_text(save_path)
    live_sha = sha256_text(live_text)
    expected = spec.get("baseSha256")
    if expected is not None and expected != live_sha:
        raise ValueError("存档在读取后发生了变化，请刷新后重试")
    spec2 = copy.deepcopy(spec)
    spec2.pop("dryRun", None)
    spec2["baseSha256"] = live_sha
    spec2["savePath"] = save_path
    directory = backup_dir_for(save_path)
    os.makedirs(directory, exist_ok=True)
    with tempfile.TemporaryDirectory(prefix="forgeguide-live-") as tmpdir:
        temp_save = os.path.join(tmpdir, "legacy.cfg")
        with open(temp_save, "w", encoding="utf-8", newline="") as handle:
            handle.write(live_text)
        candidate = apply_spec(temp_save, spec2, catalog)
        candidate_text = read_text(temp_save)
    now = datetime.datetime.now()
    name = None
    path = None
    # The game's SaveBackup.stamp_of() requires the exact
    # legacy-YYYYMMDD-HHMMSS.cfg shape (no suffix), so advance the timestamp
    # instead of appending "-1" on a collision.
    for offset in range(0, 300):
        stamp = (now + datetime.timedelta(seconds=offset)).strftime("%Y%m%d-%H%M%S")
        trial = "legacy-%s.cfg" % stamp
        trial_path = os.path.join(directory, trial)
        if not os.path.exists(trial_path):
            name = trial
            path = trial_path
            break
    if name is None:
        raise ValueError("无法生成不冲突的游戏备份文件名")
    atomic_write(path, candidate_text)
    return {
        "ok": True,
        "liveBackup": name,
        "liveBackupDir": directory,
        "backup": name,
        "gameRunning": game_running(),
        "warnings": candidate.get("warnings") or [],
        "addedGear": candidate.get("addedGear") or [],
        "addedRunes": candidate.get("addedRunes") or [],
        "editedGear": candidate.get("editedGear") or [],
        "backups": backup_list(save_path),
    }


def restore_backup(save_path, name, catalog=None):
    name = os.path.basename(name)
    directory = backup_dir_for(save_path)
    backup = os.path.join(directory, name)
    if not os.path.isfile(backup):
        raise ValueError("找不到备份: %s" % name)
    if same_path(save_path, DEFAULT_SAVE) and game_running():
        raise ValueError("游戏正在运行，请先完全退出游戏")
    restored = read_text(backup)
    check = scan_sections(restored, {"legacy", "spire"})
    if "legacy" not in check or "spire" not in check:
        raise ValueError("备份文件结构不完整")
    current = read_text(save_path)
    current_sections = scan_sections(current, {"legacy", "spire"})
    if catalog is None:
        try:
            catalog = load_catalog()
        except Exception:
            catalog = {}
    for label, sections in (("当前存档", current_sections), ("备份", check)):
        status = compat.write_status(catalog, sections)
        if not status["supported"]:
            raise ValueError("恢复已禁用（%s）：%s" % (label, status["reason"]))
    backup_name = make_backup(save_path, current)
    atomic_write(save_path, restored)
    after = read_summary(save_path, catalog)
    after["restoredFrom"] = name
    after["backup"] = backup_name
    return after


# ---------------------------------------------------------------------------
# CLI


def _configure_stdio():
    """Force UTF-8 on the CLI streams on Windows.

    ``python save_engine.py --read`` used to write ``json.dump(..., sys.stdout)``
    with the ANSI codepage (cp936 here).  A real save whose maker mark is
    ``✪`` (U+272A) then raised UnicodeEncodeError mid-JSON and exited 1 with
    half a document.  Node callers read the pipe as UTF-8, so the CLI must
    emit UTF-8 regardless of the Windows console codepage.
    """
    for name in ("stdout", "stderr", "stdin"):
        stream = getattr(sys, name, None)
        reconfigure = getattr(stream, "reconfigure", None)
        if reconfigure is None:
            continue
        try:
            reconfigure(encoding="utf-8", errors="replace")
        except Exception:
            pass


def _read_stdin_text():
    """Read all of stdin as UTF-8 even under the Windows ANSI codepage."""
    buffer = getattr(sys.stdin, "buffer", None)
    if buffer is not None:
        raw = buffer.read()
    else:
        raw = sys.stdin.read()
    if isinstance(raw, bytes):
        try:
            return raw.decode("utf-8")
        except UnicodeDecodeError:
            return raw.decode(getattr(sys.stdin, "encoding", None) or "utf-8", "replace")
    return raw


def _read_stdin_json():
    text = _read_stdin_text().strip()
    if not text:
        return {}
    return json.loads(text)


def emit(payload, code=0):
    """Write exactly one JSON line as UTF-8 bytes (never the ANSI codepage)."""
    text = json.dumps(payload, ensure_ascii=False, separators=(",", ":")) + "\n"
    data = text.encode("utf-8")
    try:
        sys.stdout.flush()
    except Exception:
        pass
    buffer = getattr(sys.stdout, "buffer", None)
    if buffer is not None:
        buffer.write(data)
        buffer.flush()
    else:
        sys.stdout.write(text)
        sys.stdout.flush()
    raise SystemExit(code)


def main(argv=None):
    global CATALOG_PATH
    _configure_stdio()
    parser = argparse.ArgumentParser()
    parser.add_argument("--read", action="store_true")
    parser.add_argument("--apply", action="store_true")
    parser.add_argument("--dry-run", action="store_true")
    parser.add_argument("--restore")
    parser.add_argument("--live-backup", action="store_true")
    parser.add_argument("--backups", action="store_true")
    parser.add_argument("--backup", action="store_true")
    parser.add_argument("--catalog", default=None)
    parser.add_argument("--save", default=os.environ.get("FORGEGUIDE_SAVE", DEFAULT_SAVE))
    args = parser.parse_args(argv)

    if args.catalog:
        CATALOG_PATH = os.path.abspath(os.path.expanduser(args.catalog))
    save_path = os.path.abspath(os.path.expanduser(args.save))
    if not os.path.exists(save_path):
        emit({"ok": False, "error": "存档不存在: %s" % save_path}, 1)

    try:
        if args.read:
            emit(read_summary(save_path))
        if args.backups:
            emit({"ok": True, "savePath": save_path, "backups": backup_list(save_path)})
        if args.backup:
            emit(backup_current(save_path))
        if args.restore:
            emit(restore_backup(save_path, args.restore))
        if args.live_backup:
            spec = _read_stdin_json()
            if not isinstance(spec, dict):
                raise ValueError("spec 必须是对象")
            emit(apply_live_backup(save_path, spec, load_catalog()))
        if args.apply:
            spec = _read_stdin_json()
            if not isinstance(spec, dict):
                raise ValueError("spec 必须是对象")
            if args.dry_run:
                spec = dict(spec)
                spec["dryRun"] = True
            spec.setdefault("savePath", save_path)
            emit(apply_spec(save_path, spec, load_catalog()))
        parser.print_help()
        raise SystemExit(2)
    except ValueError as exc:
        emit({"ok": False, "error": str(exc)}, 1)
    except ParseError as exc:
        emit({"ok": False, "error": "存档解析失败: %s" % exc}, 1)
    except Exception as exc:  # pragma: no cover
        emit({"ok": False, "error": "%s: %s" % (type(exc).__name__, exc)}, 1)


if __name__ == "__main__":
    main()
