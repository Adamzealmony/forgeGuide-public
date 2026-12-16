#!/usr/bin/python3
"""ForgeGuide high-tower save engine for GEARSMITH.

Reads the Godot ConfigFile save at legacy.cfg, exposes a JSON summary, and
performs conservative, append-only edits to the [spire] gear/runes arrays.
The 1.1.4 schema is verified; newer versions with the same save schema can
run in compatible mode through compat.py.
No third-party modules are used.
"""
from __future__ import annotations

import argparse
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

import compat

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
    "legacy.play_seconds": ("legacy", "play_seconds", 0, None),
    "spire.shards": ("spire", "shards", 0, None),
    "spire.earned": ("spire", "earned", 0, None),
    "spire.best_floor": ("spire", "best_floor", 0, None),
    "spire.best_floor_coop": ("spire", "best_floor_coop", 0, None),
    "codex.best_tier": ("codex", "best_tier", 0, 4),
}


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


def summary_from_text(text, save_path, catalog=None, extra=None):
    sections = scan_sections(text, {"legacy", "spire", "codex", "feats"})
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
        "play_seconds": value(legacy_keys, "play_seconds", 0),
        "artifacts": value(legacy_keys, "artifacts", 0),
        "save_version": value(legacy_keys, "save_version", 0),
        "lines_version": value(legacy_keys, "lines_version", 0),
        "embers_version": value(legacy_keys, "embers_version", 0),
        "weapons": value(legacy_keys, "weapons", []),
        "seen_legends": value(legacy_keys, "seen_legends", []),
        "hidden_found": value(legacy_keys, "hidden_found", []),
        "ranks": value(legacy_keys, "ranks", {}),
    }
    for field in ("showcase", "showcase_stored", "showcase_parked"):
        raw = value(legacy_keys, field, [])
        legacy[field + "_count"] = len(raw) if isinstance(raw, list) else 0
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
        "next_crest": value(spire_keys, "next_crest", ""),
        "next_uid": value(spire_keys, "next_uid", 0),
        "auto_melt": value(spire_keys, "auto_melt", False),
        "loadout": value(spire_keys, "loadout", {}),
        "gear": value(spire_keys, "gear", []),
        "runes": value(spire_keys, "runes", []),
    }
    spire["gear_count"] = len(spire["gear"]) if isinstance(spire["gear"], list) else 0
    spire["rune_count"] = len(spire["runes"]) if isinstance(spire["runes"], list) else 0

    codex = {"best_tier": value(codex_keys, "best_tier", 0)}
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
    item = catalog["items"].get(base)
    if not item:
        raise ValueError("%s 的底材不存在: %s" % (old_value_name, base))
    slot = item["slot"]
    # A weapon's type is fixed by its base. Armor can keep weapon-specific
    # affixes because the game rolled them against whatever weapon was equipped
    # at roll time and keeps them after later weapon swaps; the future loadout
    # is unknown here, so armor is not gated by the current weapon.
    weapon = item if slot == "weapon" else None
    slots = catalog["spire"].get("slots") or []
    if slot not in slots:
        raise ValueError("%s 的底材不是可穿着的四个部位之一" % old_value_name)
    try:
        grade = int(spec.get("grade", 0))
        enhance = int(spec.get("enhance", 0))
    except Exception:
        raise ValueError("%s 的等级或强化不是整数" % old_value_name)
    grade_max = max_gear_grade(catalog)
    if grade < 0 or grade > grade_max:
        raise ValueError("%s 的品质必须在 0-%d" % (old_value_name, grade_max))
    if enhance < 0 or enhance > catalog["spire"]["maxEnhance"]:
        raise ValueError("%s 的强化必须在 0-%d" % (old_value_name, catalog["spire"]["maxEnhance"]))

    look = spec.get("look") or ""
    if look:
        look_info = catalog["looks"].get(str(look))
        if not look_info:
            raise ValueError("%s 的外观不存在: %s" % (old_value_name, look))
        if look_info.get("host") != base:
            raise ValueError("%s 的外观与底材不匹配" % old_value_name)

    lines_in = spec.get("lines") or []
    if not isinstance(lines_in, list):
        raise ValueError("%s 的词条格式不正确" % old_value_name)
    owed = line_count(catalog, enhance)
    if len(lines_in) != owed:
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
        crest10 = str(crest10)
        if crest10 not in catalog["crests"]:
            raise ValueError("%s 的 crest10 不存在: %s" % (old_value_name, crest10))
        crest_min = int(catalog["spire"].get("crest10MinEnhance", catalog["spire"]["maxEnhance"]))
        if enhance != crest_min:
            raise ValueError(
                "%s 的 crest10 需要 +%d 强化" % (old_value_name, crest_min)
            )

    sockets_in = spec.get("sockets") or []
    if not isinstance(sockets_in, list):
        raise ValueError("%s 的符文槽格式不正确" % old_value_name)
    owed_sockets = socket_count(catalog, enhance)
    if len(sockets_in) > owed_sockets:
        raise ValueError("%s 最多有 %d 个符文槽，收到 %d" % (old_value_name, owed_sockets, len(sockets_in)))
    sockets_in = list(sockets_in) + [0] * (owed_sockets - len(sockets_in))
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

    return {
        "base": base,
        "slot": slot,
        "grade": grade,
        "enhance": enhance,
        "look": str(look) if look else "",
        "lines": lines,
        "apex": apex_obj,
        "crest10": str(crest10) if crest10 else "",
        "socket_sources": socket_sources,
        "custom": str(custom) if custom else "",
        "forging": int(spec.get("forging", 0) or 0),
        "sourceUid": source_uid,
    }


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
    gear_by_uid = {
        entry.get("uid"): entry
        for entry in old_gear
        if isinstance(entry, dict) and isinstance(entry.get("uid"), int)
    }
    for index, item in enumerate(prepared):
        source_uid = item.get("sourceUid")
        if source_uid is not None and source_uid not in gear_by_uid:
            raise ValueError("第 %d 件装备的克隆来源不存在: %s" % (index + 1, source_uid))
    for index, item in enumerate(prepared_runes):
        source_uid = item.get("sourceUid")
        if source_uid is not None and source_uid not in runes_by_uid:
            raise ValueError("第 %d 枚符文的克隆来源不存在: %s" % (index + 1, source_uid))

    equip = bool(spec.get("equip", False))
    if equip:
        by_slot = {}
        for item in prepared:
            by_slot.setdefault(item["slot"], []).append(item)
        if set(by_slot) != set(catalog["spire"]["slots"]) or any(len(v) != 1 for v in by_slot.values()):
            raise ValueError("自动装备需要恰好包含武器、头盔、护甲、靴子各一件")

    set_values = spec.get("set") or {}
    if not isinstance(set_values, dict):
        raise ValueError("set 必须是对象")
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
        gear_uid = next_uid
        next_uid += 1
        sockets = []
        for source_uid in item["socket_sources"]:
            if source_uid is None:
                sockets.append(0)
                continue
            if isinstance(source_uid, tuple) and source_uid[0] == "new":
                sockets.append(direct_runes[source_uid[1]]["uid"])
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
            "spent": int(spec.get("spent", 0) or 0),
            "sockets": sockets,
            "seed": random.SystemRandom().randrange(1, 2**31 - 1),
            "maker": MAKER,
        }
        source_gear = gear_by_uid.get(item.get("sourceUid"))
        if source_gear is not None:
            source_lines = source_gear.get("lines") or []
            merged_lines = []
            for index, line in enumerate(item["lines"]):
                source_line = source_lines[index] if index < len(source_lines) else None
                if isinstance(source_line, dict) and source_line.get("id") == line.get("id"):
                    line = merge_unknown(line, source_line, LINE_FIELDS)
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
        if item["forging"]:
            gear["forging"] = item["forging"]
        if item["custom"]:
            gear["custom"] = item["custom"]
        if source_gear is not None:
            gear = merge_unknown(gear, source_gear, GEAR_FIELDS)
        new_gear.append(gear)

    if equip:
        loadout = {item["slot"]: gear["uid"] for item, gear in zip(prepared, new_gear)}
    else:
        loadout = None

    return {
        "new_gear": new_gear,
        "new_runes": new_runes,
        "next_uid": next_uid,
        "loadout": loadout,
        "set": set_values,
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
    for key, items, old_value in (
        ("gear", plan["new_gear"], plan["old_gear"]),
        ("runes", plan["new_runes"], plan["old_runes"]),
    ):
        if not items:
            continue
        assign = spire[key]
        if assign["value"] != old_value:
            raise ValueError("存档结构在准备期间发生了变化")
        insert_at = assign["end"] - 1
        if text[insert_at] != "]":
            raise ValueError("无法定位 %s 数组结尾" % key)
        payload = ", ".join(dump_value(item) for item in items)
        if old_value:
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
    if plan["equip"]:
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
    if plan.get("character") and plan.get("character_span"):
        ops.append((plan["character_span"][0], plan["character_span"][1], dump_value(plan["character"])))
    return ops


def apply_operations(text, ops):
    result = text
    for start, end, replacement in sorted(ops, key=lambda item: item[0], reverse=True):
        result = result[:start] + replacement + result[end:]
    return result


def verify_new_text(old_sections, new_text, plan, catalog, save_path):
    new_sections = scan_sections(new_text, {"legacy", "spire", "codex", "feats"})
    if set(new_sections) != set(old_sections):
        raise ValueError("写入后区段发生变化")
    changed = {
        ("spire", "gear"),
        ("spire", "runes"),
        ("spire", "next_uid"),
        ("spire", "loadout"),
    }
    changed.update((SCALAR_FIELDS[field][0], SCALAR_FIELDS[field][1]) for field in plan["set"])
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
    if plan["new_gear"]:
        new_gear = new_sections["spire"]["keys"]["gear"]["value"]
        if new_gear[:len(plan["old_gear"])] != plan["old_gear"]:
            raise ValueError("写入后原有装备内容发生变化")
        if new_gear[len(plan["old_gear"]):] != plan["new_gear"]:
            raise ValueError("写入后新增装备内容不符合预期")
    if plan["new_runes"]:
        new_runes = new_sections["spire"]["keys"]["runes"]["value"]
        if new_runes[:len(plan["old_runes"])] != plan["old_runes"]:
            raise ValueError("写入后原有符文内容发生变化")
        if new_runes[len(plan["old_runes"]):] != plan["new_runes"]:
            raise ValueError("写入后新增符文内容不符合预期")
    if plan["new_gear"] or plan["new_runes"]:
        if new_sections["spire"]["keys"]["next_uid"]["value"] != plan["next_uid"]:
            raise ValueError("写入后 next_uid 不符合预期")
    if plan["equip"]:
        if new_sections["spire"]["keys"]["loadout"]["value"] != plan["loadout"]:
            raise ValueError("写入后 loadout 不符合预期")
    for field, value in plan["set"].items():
        section, key, _, _ = SCALAR_FIELDS[field]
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
    sections = scan_sections(text, {"legacy", "spire", "codex", "feats"})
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
        return summary
    backup = make_backup(save_path, text)
    atomic_write(save_path, new_text)
    after = read_summary(save_path, catalog)
    after["addedGear"] = [item["uid"] for item in plan["new_gear"]]
    after["addedRunes"] = [item["uid"] for item in plan["new_runes"]]
    after["backup"] = backup
    return after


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


def emit(payload, code=0):
    json.dump(payload, sys.stdout, ensure_ascii=False, separators=(",", ":"))
    sys.stdout.write("\n")
    sys.stdout.flush()
    raise SystemExit(code)


def main(argv=None):
    global CATALOG_PATH
    parser = argparse.ArgumentParser()
    parser.add_argument("--read", action="store_true")
    parser.add_argument("--apply", action="store_true")
    parser.add_argument("--dry-run", action="store_true")
    parser.add_argument("--restore")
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
        if args.apply:
            spec = json.loads(sys.stdin.read() or "{}")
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
