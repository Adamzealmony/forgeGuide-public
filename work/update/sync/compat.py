"""Write compatibility for the high-tower save.

Reading is automatic for every game version. Writes are intentionally more
careful, but the game-version string is not the only useful compatibility
signal. The save itself declares the schema versions it uses. A newer game
version that still uses a tested schema and supplies all catalog fields the
engine needs can run in "compatible" mode without a separate whitelist entry.
If the save schema changes, the version is older than the last tested version,
or the catalog is incomplete, writes stay disabled until the new schema is
reviewed and added to ``SAVE_SCHEMAS``.

This probe trusts the save's own schema counters and the completeness of the
runtime catalog. Semantic rules that are not extractable from the scripts (for
example the apex/crest thresholds kept in ``spire_rules.SEMANTIC_RULES``) still
need a manual review when a game update changes them, even if the save schema
did not change. The UI labels this state as "compatible" so it is never
presented as a separately verified version.
"""
from __future__ import annotations

import re

SAVE_SCHEMAS = {
    "1.1.4": {
        "legacy": {"save_version": 1, "lines_version": 3, "embers_version": 2},
        "spire": {"version": 1},
    },
    "1.2.0": {
        "legacy": {"save_version": 1, "lines_version": 3, "embers_version": 2},
        "spire": {"version": 1},
    },
    # 1.2.1 only adds keys (spire.kits, history.builds, legacy.ranks
    # ws_spire_bag, evo.strong) and changes rule values; the save schema
    # counters stay identical to 1.2.0.  Verified only together with a
    # complete 1.2.1 catalog (see _SPIRE_FIELDS / _catalog_problem).
    "1.2.1": {
        "legacy": {"save_version": 1, "lines_version": 3, "embers_version": 2},
        "spire": {"version": 1},
    },
    # 1.2.2 keeps the same four schema counters and only adds [spire]
    # daily / idle / market keys (unknown keys are preserved by apply_spec
    # and checked by verify_new_text).  Register after the round-trip check
    # in verify_121_backend.py; the full 1.2.2 catalog is required too.
    "1.2.2": {
        "legacy": {"save_version": 1, "lines_version": 3, "embers_version": 2},
        "spire": {"version": 1},
    },
    # 1.3.0 keeps the same four schema counters.  It adds [spire] curve /
    # imprints / stall / start_cap and [charms] out; unknown keys are kept
    # verbatim by apply_spec and checked by verify_new_text.  Register after
    # the round-trip check in verify_121_backend.py; the 1.3.0 catalog
    # (4 new weapon lines, 60 new items, 415 talent nodes) is required too.
    "1.3.0": {
        "legacy": {"save_version": 1, "lines_version": 3, "embers_version": 2},
        "spire": {"version": 1},
    },
    # 1.3.1 keeps the same four schema counters and adds no new save fields.
    # The catalog refresh adds four artifacts and changes some artifact
    # numbers, but the save-side schema is unchanged.
    "1.3.1": {
        "legacy": {"save_version": 1, "lines_version": 3, "embers_version": 2},
        "spire": {"version": 1},
    },
}

_TOP_FIELDS = (
    ("version", str),
    ("items", dict),
    ("looks", dict),
    ("affixes", list),
    ("apex", dict),
    ("crests", dict),
    ("crestOrder", list),
    ("runes", dict),
    ("spire", dict),
)
_SPIRE_FIELDS = (
    ("slots", list),
    ("slotNames", dict),
    ("lineLevels", list),
    ("socketLevels", list),
    ("maxLines", int),
    ("maxEnhance", int),
    ("roll", list),
    ("gradeScale", list),
    ("moldScale", (int, float)),
    ("grades", list),
    ("runeGrades", list),
    ("runeEffects", dict),
    ("rangedKinds", list),
    ("runeLevels", list),
    ("legendRuneGrade", int),
    ("elements", list),
    ("elementIds", list),
    ("nameMax", int),
    ("apexMinEnhance", int),
    # GameState combat constants.  They are semantic rules, not extractable
    # from every older script, so a catalog missing them must not be treated
    # as complete for writing (the old Apex-threshold problem).
    ("baseCritChance", (int, float)),
    ("baseCritDamage", (int, float)),
    ("maxDamageReduction", (int, float)),
    ("crest10MinEnhance", int),
    ("runeCrestMinGrade", int),
    ("anyCrestEffect", str),
    ("echoCrestEffect", str),
    ("ownCrestEffect", str),
    ("defaultRuneEffect", str),
)

# 1.2.0 added forging / socketing rules and 1.2.1 made wings enhanceable.
# The validators fall back to old values when these are missing, so a
# "complete" catalog check must include them for the versions that ship them.
_SPIRE_FIELDS_120 = (
    ("enhanceCaps", list),
    ("enhanceTop", int),
    ("plainSocketMax", int),
    ("artifactSocketMax", int),
    ("weaponClasses", dict),
    ("enhancePastGrowth", (int, float)),
    ("enhancePastCost", int),
    ("enhancePastCostStep", (int, float)),
    ("enhancePoints", int),
    ("socketCosts", list),
    ("socketOdds", list),
    ("socketGradeScale", list),
)
_SPIRE_FIELDS_121 = (
    ("wingRules", dict),
)


def _parse_version(version):
    match = re.match(r"^\s*[vV]?(\d+(?:\.\d+)*)", str(version or ""))
    if not match:
        return None
    return tuple(int(part) for part in match.group(1).split("."))


def latest_verified_version():
    versions = [version for version in SAVE_SCHEMAS if _parse_version(version)]
    if not versions:
        return None
    return max(versions, key=_parse_version)


def supported_game_versions():
    return sorted(
        SAVE_SCHEMAS,
        key=lambda version: (_parse_version(version) is None, _parse_version(version) or (), version),
    )


def _value(sections, section, key):
    data = sections.get(section)
    if not data:
        return None
    item = data.get("keys", {}).get(key)
    if not item:
        return None
    return item.get("value")


def _type_ok(value, expected):
    if isinstance(value, bool) and expected in (int, (int, float)):
        return False
    return isinstance(value, expected)


def _catalog_problem(catalog):
    if not isinstance(catalog, dict):
        return "工坊目录缺失"
    for key, expected in _TOP_FIELDS:
        if key not in catalog:
            return "工坊目录缺少字段 %s" % key
        if not _type_ok(catalog.get(key), expected):
            return "工坊目录字段 %s 类型不正确" % key
    spire = catalog.get("spire")
    for key, expected in _SPIRE_FIELDS:
        if key not in spire:
            return "工坊目录缺少字段 spire.%s" % key
        if not _type_ok(spire.get(key), expected):
            return "工坊目录字段 spire.%s 类型不正确" % key
    version = _parse_version(catalog.get("version"))
    if version is not None and version >= (1, 2, 0):
        for key, expected in _SPIRE_FIELDS_120:
            if key not in spire:
                return "工坊目录缺少字段 spire.%s" % key
            if not _type_ok(spire.get(key), expected):
                return "工坊目录字段 spire.%s 类型不正确" % key
    if version is not None and version >= (1, 2, 1):
        for key, expected in _SPIRE_FIELDS_121:
            if key not in spire:
                return "工坊目录缺少字段 spire.%s" % key
            if not _type_ok(spire.get(key), expected):
                return "工坊目录字段 spire.%s 类型不正确" % key
    if not catalog.get("items"):
        return "工坊目录没有可用物品"
    if not catalog.get("affixes"):
        return "工坊目录没有可用词条"
    if not catalog.get("runes"):
        return "工坊目录没有可用符文"
    if not catalog.get("crests"):
        return "工坊目录没有可用纹章"
    if not spire.get("slots"):
        return "工坊目录没有可用槽位"
    if not spire.get("grades") or not spire.get("runeGrades"):
        return "工坊目录没有可用品质"
    if not spire.get("runeEffects"):
        return "工坊目录没有符文效果"
    if not spire.get("elements"):
        return "工坊目录没有可用元素"
    if len(spire.get("roll") or []) != 2:
        return "工坊目录 roll 范围不完整"
    return ""


def _blocked(reason, baseline=None):
    return {
        "supported": False,
        "mode": "blocked",
        "reason": reason,
        "notice": "",
        "baselineVersion": baseline,
    }


def write_status(catalog, sections):
    """Return a write-compatibility result for the loaded catalog and save.

    ``mode`` is ``verified`` (game version has a tested entry), ``compatible``
    (newer version, same tested save schema and complete catalog), or
    ``blocked`` (reason explains why).
    """
    version = str((catalog or {}).get("version") or "")
    latest = latest_verified_version()
    schema = SAVE_SCHEMAS.get(version)
    mode = "verified"
    baseline = version
    if schema is None:
        if not version:
            return _blocked("游戏版本未知", latest)
        if latest is None:
            return _blocked("没有已验证的存档结构", None)
        candidate_key = _parse_version(version)
        latest_key = _parse_version(latest)
        if candidate_key is None or latest_key is None:
            return _blocked("游戏版本 %s 无法比较，未自动启用写入" % version, latest)
        if candidate_key <= latest_key:
            return _blocked(
                "游戏版本 %s 早于或等于已验证版本 %s，未自动启用写入" % (version, latest),
                latest,
            )
        mode = "compatible"
        baseline = latest
        schema = SAVE_SCHEMAS.get(latest)
        if schema is None:
            return _blocked("已验证版本 %s 没有存档结构" % latest, latest)

    problem = _catalog_problem(catalog)
    if problem:
        return _blocked(problem, baseline)

    for section, fields in schema.items():
        for key, expected in fields.items():
            actual = _value(sections, section, key)
            if actual is None:
                return _blocked("存档缺少版本字段 %s.%s" % (section, key), baseline)
            if actual != expected:
                if mode == "compatible":
                    reason = (
                        "游戏版本 %s 未单独验证，且存档 %s.%s=%s 与已验证值 %s 不一致"
                        % (version, section, key, actual, expected)
                    )
                else:
                    reason = "存档 %s.%s=%s，已验证值为 %s" % (section, key, actual, expected)
                return _blocked(reason, baseline)

    notice = ""
    if mode == "compatible":
        notice = (
            "游戏 %s 未单独验证，但存档版本与已验证的 %s 一致，已按兼容模式允许写入"
            % (version, baseline)
        )
    return {
        "supported": True,
        "mode": mode,
        "reason": "",
        "notice": notice,
        "baselineVersion": baseline,
    }


def write_support(catalog, sections):
    """Return ``(allowed, reason)`` for callers that only need the boolean."""
    status = write_status(catalog, sections)
    return status["supported"], status["reason"]
