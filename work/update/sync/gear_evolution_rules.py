#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""1.2.0 GearEvolution / rarity / level rules for ``legacy.showcase`` entries.

Read-only research prototype.  Pure stdlib, no I/O, no third-party packages.
See ``docs/GEARSMITH-1.2.0-GEAR-EVOLUTION-NOTES.md`` for the source evidence
(``scripts/data/gear_evolution.gdc`` / ``forge_build.gdc`` /
``item_catalog.gdc`` token lines) and for the reasoning behind every rule.

What is modelled
----------------
* ``rarity`` is the **forge rarity** axis 0..4 (普通/精良/稀有/史诗/神话), taken
  from ``ItemCatalog.Rarity`` / ``RARITY_KEYS`` / ``RARITY_COLORS``.  It is a
  different axis from the Spire ``grade`` (普通/精良/稀有/史诗/传说).  It is
  **not derived from level**: level-ups never call a rarity promotion, and
  ``GearEvolution.sync_tier`` only normalises (legendary -> ORANGE, clamp to
  RED).  Drops set rarity at creation.
* ``level`` is 0..10 (``ItemCatalog.MAX_LEVEL``).
* ``evo`` is the ``GearEvolution`` record.  Milestone ids are 3/5/7/10
  (``ForgeBuild.EVO_AT`` keys); their unlock levels are 3/5/8/9
  (``ForgeBuild.EVO_AT`` values / ``EVO_LEVELS``).  ``done`` holds the
  milestone ids that were applied, not levels.
* A natural 1.2.0 showcase item has ``set(done) == points_due(level)``.
  The game does not *validate* this, so a mismatch is a **warning** here, not
  a hard error.

Public API
----------
``summarize_showcase_item(item, catalog=None)``
    Compact display view of one showcase item (rarity labels/colors, level,
    evolution milestones, worthiness, issues).
``summarize_showcase_entry(entry, catalog=None)`` / ``summarize_showcase(entries, catalog=None)``
    Same plus the outer showcase entry fields (``id`` / ``run`` / ``where``).
``validate_item(item, catalog=None, with_codes=False)``
    Validate one showcase item as it currently is -> ``{"errors", "warnings"}``.
``validate_showcase_edit(before, after, catalog=None, editable=EDITABLE_FIELDS)``
    Validate a full item replacement; only ``level`` and ``rarity`` may change.
``apply_showcase_edits(edits, lists, catalog=None)``
    Apply a list of ``{"list": "showcase", "id": 1, "level": 10, "rarity": 4}``
    edits to *copies* of the showcase lists and validate them.  Nothing is
    written to disk and the input lists are never mutated.
``validate_showcase_lists(lists, catalog=None)``
    Validate every entry of a ``{"showcase": [...], "showcase_stored": [...]}``
    mapping (used by tests / diagnostics).

Issue messages are Chinese strings (matching ``save_engine.py`` style so they
can be shown verbatim in the preview); pass ``with_codes=True`` to get
``{"code", "message"}`` dicts instead.  Errors are meant to block a write;
warnings are "game would not normally produce this / may auto-correct" notes.
"""
from __future__ import annotations

import copy

# ---------------------------------------------------------------------------
# Constants pulled from the 1.2.0 PCK token dumps
# ---------------------------------------------------------------------------

# ItemCatalog.Rarity {WHITE, BLUE, PURPLE, ORANGE, RED} = 0..4
RARITY_KEYS = (
    "RARITY_WHITE",
    "RARITY_BLUE",
    "RARITY_PURPLE",
    "RARITY_ORANGE",
    "RARITY_RED",
)
# strings.zh.translation: RARITY_WHITE/BLUE/PURPLE/ORANGE/RED
RARITY_NAMES = ("普通", "精良", "稀有", "史诗", "神话")
# ItemCatalog.RARITY_COLORS (order = Rarity 0..4)
RARITY_COLORS = ("#d8d4cc", "#5aa0ff", "#b46cff", "#ff9a3c", "#ff4a4a")
# ItemCatalog.RARITY_SPECIAL / RARITY_LEGEND (used by rarity_key())
RARITY_SPECIAL = "特殊神器"
RARITY_LEGEND = "传说"
RARITY_SPECIAL_KEY = "RARITY_SPECIAL"
RARITY_LEGEND_KEY = "RARITY_LEGEND"
# ItemCatalog.LEGENDARY_COLOR / ARTIFACT_COLOR / empty fallback
LEGENDARY_COLOR = "#ffd84a"
ARTIFACT_COLOR = "#ff4a4a"
EMPTY_COLOR = "#4a4650"

# ItemCatalog.MAX_LEVEL
MAX_LEVEL = 10

# ForgeBuild.EVO_AT = {3: 3, 5: 5, 7: 8, 10: 9}; ForgeBuild.EVO_LEVELS = [3, 5, 8, 9].
# Milestone ids are the keys; the values are the item level needed for that
# milestone to become available (GearEvolution.due: level >= evo_level(point)).
EVO_POINTS = (3, 5, 7, 10)
EVO_POINT_LEVEL = {3: 3, 5: 5, 7: 8, 10: 9}
EVO_POINT_KIND = {3: "inscription", 5: "trait", 7: "epic", 10: "apex"}
EVO_KIND_LABELS = {
    "inscription": "铭文",
    "trait": "特性",
    "epic": "史诗强化",
    "apex": "巅峰",
}
# ForgeBuild.PICK_AT: levels 3/5/8/9 are the 'evo' steps (1 base, 2 rune, ...).
EVO_LEVELS = (3, 5, 8, 9)
# ForgeBuild.PICK_AT (all step kinds, for reference only)
PICK_AT = {
    1: "base", 2: "rune", 3: "evo", 4: "rune", 5: "evo",
    6: "rune", 7: "base", 8: "evo", 9: "evo", 10: "rune",
}

# GearEvolution constants (scripts/data/gear_evolution.gdc)
INSCRIPTIONS = ("sharp", "light", "precise", "sturdy", "fierce", "guard", "nimble")
INSCRIPTION_ORDER = INSCRIPTIONS
EPICS = (
    "boost_trait",
    "boost_inscription",
    "double_crest",
    "boost_affixes",
    # 1.2.2 removes rune_element from GearEvolution.EPICS, but RUNE_EPICS
    # still offers it (now action_cooldown 40) and rune_cooldown remains.
    # Keep the union for evo.epic validation; the actual effect tables are
    # outside ForgeGuide's editor.
    "rune_element",
    "rune_cooldown",
)
BOOSTS = ("boost_trait", "boost_inscription", "double_crest", "boost_affixes")
TRAIT_BOOST = 1.6
AFFIX_BOOST = 1.3

# ForgeBuild.QUALITY_AFFIXES = [0, 1, 2, 3, 4] (initial plain affixes per rarity)
QUALITY_AFFIXES = (0, 1, 2, 3, 4)
# ForgeBuild.TITLE_COLORS (level -> title colour) is derived from level only.
TITLE_COLOR_LEVELS = (1, 3, 5, 7, 9, 10)
TITLE_COLORS = {
    1: "#7ee06a", 3: "#5aa0ff", 5: "#b46cff",
    7: "#ff9a3c", 9: "#ff4a4a", 10: "#ffd84a",
}

# Showcase storage (MetaProgress / ShowcaseWall)
SHOWCASE_BASE = 6            # ShowcaseWall.BASE
GALLERY_VALUE = 2            # MetaProgress.UPGRADES.gallery.value
GALLERY_RANKS = 2            # cost [2, 3] -> rank 0..2
SHOWCASE_STORE = 60          # MetaProgress.SHOWCASE_STORE
SHOWCASE_LISTS = ("showcase", "showcase_stored", "showcase_parked")

# The only top-level item fields this prototype allows an edit to change.
EDITABLE_FIELDS = ("level", "rarity")

# Fields the game / 1.2.0 saves are known to put on a forge item (showcase
# snapshots).  Unknown fields are preserved and only produce a gentle warning.
KNOWN_ITEM_FIELDS = frozenset({
    "uid", "key", "rarity", "level", "affixes", "crests", "sockets",
    "engraved", "evo", "forge_log", "moves", "found_level", "paid_from",
    "peak", "shattered", "named", "bag", "bought", "pic", "gr",
    "mod_slot", "mod_wing_base", "custom", "words", "spire", "look",
    "set", "core", "socket5", "bonus_sockets", "charm_lv", "start_forges",
    "loose", "signed", "artifacts", "shrine", "locked", "favorite",
})

# Every evo.* key the 1.2.1 code reads or writes (real save + token dumps).
# 1.2.1 adds "strong": the +8 "stronger trait" pick keeps evo.trait and stores
# the second target here; GearEvolution.worn_traits() returns both (trait at
# trait_scale, strong at 1.0), so it must be recognised and kept, not warned.
KNOWN_EVO_FIELDS = frozenset({
    "seed", "done", "base", "picks", "gifts", "inscription", "ins_level",
    "ins_mix", "trait", "strong", "trait_scale", "epic", "mods", "apex", "crest10",
    "base_picks", "words", "smith", "forging", "custom", "free", "lean",
    "bonus_rune",
})

# Errors that block a write are prefixed E_; warnings are W_.  The full
# catalogue is also listed in docs/GEARSMITH-1.2.0-GEAR-EVOLUTION-NOTES.md.
ISSUE_CODES = {
    "E_ITEM_NOT_DICT": "item 不是对象",
    "E_KEY": "item.key 缺失/非字符串",
    "E_UID": "item.uid 缺失/非整数",
    "E_LEVEL_TYPE": "level 非整数",
    "E_LEVEL_RANGE": "level 超出 0..10",
    "E_RARITY_TYPE": "rarity 非整数",
    "E_RARITY_RANGE": "rarity 超出 0..4",
    "E_ITEM_FIELD_TYPE": "affixes/crests/sockets/engraved/forge_log 类型不对",
    "E_EVO_TYPE": "evo 存在但不是对象",
    "E_EVO_DONE_TYPE": "evo.done 不是数组",
    "E_EVO_DONE_ITEM": "evo.done 含非 3/5/7/10 的值",
    "E_EVO_PICKS_TYPE": "evo.picks 不是对象",
    "E_EVO_PICKS_KEY": "evo.picks 的键不是 3/5/7",
    "E_EVO_PICK_VALUE": "evo.picks 的 value 不是对象",
    "E_EVO_BASE_TYPE": "evo.base 结构不对",
    "E_EVO_APEX_TYPE": "evo.apex 结构不对",
    "E_EVO_FIELD_TYPE": "evo 标量/数组字段类型不对",
    "E_READONLY_FIELD": "修改了只允许 level / rarity 之外字段",
    "E_EDIT_SHAPE": "showcase_edits 条目格式/字段不合法",
    "E_EDIT_LIST": "showcase 列表名不合法",
    "E_EDIT_ENTRY": "找不到要编辑的 showcase 条目",
    "E_EDIT_DUP": "重复编辑同一 showcase 条目或 id 不唯一",
    "E_ENTRY_SHAPE": "showcase 外层条目字段不规范",
    "E_EDIT": "showcase 条目校验失败（validate_showcase_edit 包装）",
    "W_ENTRY": "showcase 外层条目警告（包装）",
    "W_EDIT": "showcase 条目警告（包装）",
    "W_EDIT_CHANGE": "本次编辑的变更摘要",
    "W_EVO_DONE_DUP": "done 重复值",
    "W_EVO_DONE_WITHOUT_PICK": "done 有点但缺 picks 记录（旧迁移可如此）",
    "W_EVO_PICK_NOT_DONE": "picks 有未完成记录",
    "W_EVO_PICK_KIND": "picks 的 evo 种类与里程碑不符",
    "W_EVO_BASE_MISSING": "有 3/5/7 的 done 但没有 base",
    "W_EVO_DONE10_NO_APEX": "done 含 10 但没有 apex",
    "W_EVO_DONE10_NO_CREST10": "done 含 10 但没有 crest10",
    "W_EVO_APEX_NOT_DONE": "有 apex 但 done 不含 10",
    "W_EVO_DONE_MISSING_DATA": "done 点缺少对应的 inscription/trait/epic",
    "W_EVO_FIELD_WITHOUT_DONE": "evo 派生字段有值但 done 不含对应点",
    "W_EVO_UNKNOWN_FIELD": "evo 有未知字段（原样保留）",
    "W_ITEM_UNKNOWN_FIELD": "item 有未知字段（原样保留）",
    "W_LEVEL_BELOW_DONE": "等级低于 done 点所需等级",
    "W_EVO_DUE_NOT_DONE": "等级已达门槛但 done 缺该点",
    "W_LEGENDARY_RARITY": "传说/神器/尾翼的 rarity 被固定为 ORANGE(3)",
    "W_ARTIFACT_RARITY": "神器 rarity_key/color 不读 rarity 数值",
    "W_RARITY_RED_SOURCE": "rarity=4 在 1.2.0 的普通掉落里不可复现",
    "W_SHOWCASE_NOT_WORTHY": "不满足 showcase_worthy",
    "W_FORGE_LOG_LEVEL": "forge_log 的 lv 高于当前 level",
    "W_INS_UNKNOWN": "未知铭文 id",
    "W_INS_MIX_UNKNOWN": "未知 ins_mix 铭文 id",
    "W_INS_LEVEL": "ins_level 不在 1/2",
    "W_TRAIT_SCALE": "trait_scale 不在 1.0/1.6",
    "W_EPIC_UNKNOWN": "未知 epic id",
    "W_APEX_UNKNOWN": "catalog 无此 apex id",
    "W_APEX_VALUE": "apex.value 超出 catalog 的 min/max",
    "W_CREST10_UNKNOWN": "catalog 无此 crest id",
    "W_CATALOG_UNKNOWN_KEY": "catalog 查不到 key（模组/命名变体）",
    "W_ENTRY_SHAPE": "showcase 外层条目字段不规范",
    "E_ENTRY_SHAPE": "showcase 外层条目结构错误",
    "E_ENTRY": "showcase 列表内单条校验失败（包装）",
}


# ---------------------------------------------------------------------------
# Small helpers
# ---------------------------------------------------------------------------

_MISSING = object()


def _exact_int(value):
    """Return int for int / integer-valued float; ``None`` otherwise.

    bool is rejected explicitly (it is an int subclass in Python).  Godot's
    ``int(item.level)`` also accepts integral floats, so we accept them.
    """
    if isinstance(value, bool):
        return None
    if isinstance(value, int):
        return value
    if isinstance(value, float) and value.is_integer():
        return int(value)
    return None


def _is_number(value):
    return isinstance(value, (int, float)) and not isinstance(value, bool)


def _close(a, b, eps=1e-6):
    try:
        return abs(float(a) - float(b)) <= eps
    except (TypeError, ValueError):
        return False


def _catalog_index(catalog):
    """Flatten ``items`` / ``artifacts`` / ``wings`` from spire_catalog.json."""
    index = {}
    if not isinstance(catalog, dict):
        return index
    for group in ("items", "artifacts", "wings"):
        part = catalog.get(group)
        if isinstance(part, dict):
            for key, spec in part.items():
                if isinstance(spec, dict) and key not in index:
                    index[key] = spec
    # Some callers pass only the "spire" sub-object; nothing to index then.
    return index


def item_spec(item, catalog=None):
    """Catalog entry for ``item.key`` (items / artifacts / wings), or None."""
    if not isinstance(item, dict) or not isinstance(catalog, dict):
        return None
    key = item.get("key")
    if not isinstance(key, str):
        return None
    return _catalog_index(catalog).get(key)


def _flag(spec, name):
    return bool(isinstance(spec, dict) and spec.get(name))


def is_legendary(key_or_item, catalog=None):
    """``ItemCatalog.is_legendary(key)`` = ITEMS[key].has('legend').

    wreath/artifact catalog rows carry ``legendKey`` instead of a ``legend``
    bool (the raw BASE_ITEMS row has both, the catalog builder splits them),
    so treat either as legendary.
    """
    if isinstance(key_or_item, dict):
        item = key_or_item
        spec = item_spec(item, catalog)
    else:
        item = {"key": key_or_item}
        spec = _catalog_index(catalog).get(key_or_item)
    if not isinstance(spec, dict):
        return False
    if spec.get("legend") is True:
        return True
    if spec.get("legendKey"):
        return True
    # Wings / artifacts in the flattened catalog keep only legendKey, but be
    # defensive if a slim catalog omits it: wings and artifact rows are legend.
    if spec.get("artifactFlag") or spec.get("slot") == "wings":
        return True
    return False


def is_artifact(key_or_item, catalog=None):
    if isinstance(key_or_item, dict):
        spec = item_spec(key_or_item, catalog)
    else:
        spec = _catalog_index(catalog).get(key_or_item)
    return _flag(spec, "artifactFlag")


def is_wings(key_or_item, catalog=None):
    if isinstance(key_or_item, dict):
        spec = item_spec(key_or_item, catalog)
    else:
        spec = _catalog_index(catalog).get(key_or_item)
    return bool(isinstance(spec, dict) and spec.get("slot") == "wings")


def name_of(item, catalog=None):
    """Best-effort display name from the catalog; never raises."""
    if not isinstance(item, dict):
        return ""
    spec = item_spec(item, catalog)
    if isinstance(spec, dict):
        name = spec.get("n")
        if isinstance(name, str) and name:
            return name
    key = item.get("key")
    return key if isinstance(key, str) else ""


def level_for_point(point):
    """Item level needed for a milestone id (ForgeBuild.evo_level)."""
    return EVO_POINT_LEVEL.get(point)


def points_due(level):
    """Milestone ids the game would treat as available at *level* (due()).

    EVO_POINT_LEVEL = {3:3, 5:5, 7:8, 10:9}.  This is the value set the real
    save exhibits: level 7 -> done [3,5]; level 9 -> done [3,5,7,10].
    """
    lv = _exact_int(level)
    if lv is None:
        return []
    return [p for p in EVO_POINTS if lv >= EVO_POINT_LEVEL[p]]


def _done_list(raw_evo):
    if not isinstance(raw_evo, dict):
        return []
    done = raw_evo.get("done")
    if not isinstance(done, list):
        return []
    out = []
    for value in done:
        iv = _exact_int(value)
        if iv is not None and iv in EVO_POINTS and iv not in out:
            out.append(iv)
    return out


# ---------------------------------------------------------------------------
# Rarity / tier / colour mirrors (ItemCatalog)
# ---------------------------------------------------------------------------

def rarity_color(rarity):
    r = _exact_int(rarity)
    if r is None or not (0 <= r < len(RARITY_COLORS)):
        return None
    return RARITY_COLORS[r]


def display_color(item, catalog=None):
    """Mirror of ``ItemCatalog.color_of`` (legendary/artifact precedence)."""
    if not isinstance(item, dict) or not item:
        return EMPTY_COLOR
    spec = item_spec(item, catalog)
    if _flag(spec, "hidden"):
        return ARTIFACT_COLOR
    if is_legendary(item, catalog):
        return LEGENDARY_COLOR
    return rarity_color(item.get("rarity")) or EMPTY_COLOR


def display_rarity_key(item, catalog=None):
    """Mirror of ``ItemCatalog.rarity_key`` -> translation key (or None)."""
    if not isinstance(item, dict):
        return None
    rarity = _exact_int(item.get("rarity"))
    if is_artifact(item, catalog):
        return RARITY_SPECIAL_KEY
    if is_legendary(item, catalog) and rarity == 3:
        return RARITY_LEGEND_KEY
    if rarity is not None and 0 <= rarity < len(RARITY_KEYS):
        return RARITY_KEYS[rarity]
    return None


def display_rarity_label(item, catalog=None):
    key = display_rarity_key(item, catalog)
    if key == RARITY_SPECIAL_KEY:
        return RARITY_SPECIAL
    if key == RARITY_LEGEND_KEY:
        return RARITY_LEGEND
    if key in RARITY_KEYS:
        return RARITY_NAMES[RARITY_KEYS.index(key)]
    return None


def rarity_name(rarity):
    r = _exact_int(rarity)
    if r is None or not (0 <= r < len(RARITY_NAMES)):
        return None
    return RARITY_NAMES[r]


def tier_of(item, catalog=None):
    """Mirror of ``ItemCatalog.tier_of`` (salvage / shop tier, not grade)."""
    if not isinstance(item, dict) or not item:
        return 0
    rarity = _exact_int(item.get("rarity"))
    if rarity is None:
        return 0
    if rarity == 4 or _flag(item_spec(item, catalog), "hidden"):
        return 5
    if is_legendary(item, catalog):
        return 4
    return rarity


def showcase_worthy(item, catalog=None):
    """Mirror of ``ItemCatalog.showcase_worthy``.

    level >= 7 OR legendary (includes artifacts / wings) OR rarity == RED(4).
    """
    if not isinstance(item, dict):
        return False
    level = _exact_int(item.get("level"))
    rarity = _exact_int(item.get("rarity"))
    if level is not None and level >= 7:
        return True
    if is_legendary(item, catalog):
        return True
    return rarity == 4


def forge_log_max_level(item):
    """Highest ``lv`` in ``item.forge_log`` (or None)."""
    if not isinstance(item, dict):
        return None
    log = item.get("forge_log")
    if not isinstance(log, list) or not log:
        return None
    best = None
    for entry in log:
        if not isinstance(entry, dict):
            continue
        lv = _exact_int(entry.get("lv"))
        if lv is not None and (best is None or lv > best):
            best = lv
    return best


# ---------------------------------------------------------------------------
# Validation of one item / one edit
# ---------------------------------------------------------------------------

def _check_item(item, catalog=None):
    """Return a list of ``{"severity", "code", "message"}`` dicts."""
    out = []

    def err(code, message):
        out.append({"severity": "error", "code": code, "message": message})

    def warn(code, message):
        out.append({"severity": "warning", "code": code, "message": message})

    if not isinstance(item, dict):
        err("E_ITEM_NOT_DICT", "showcase 条目的 item 必须是对象。")
        return out

    key = item.get("key")
    if not isinstance(key, str) or not key:
        err("E_KEY", "item.key 缺失或不是字符串（游戏用它在 ITEMS 中查底材）。")
    uid = item.get("uid")
    if _exact_int(uid) is None:
        err("E_UID", "item.uid 必须是整数（展示柜去重/装备 id 都以它为准）。")

    level = _exact_int(item.get("level"))
    if "level" not in item:
        err("E_LEVEL_TYPE", "缺少 item.level（合法范围 0..%d）。" % MAX_LEVEL)
    elif level is None:
        err("E_LEVEL_TYPE", "item.level 必须是 0..%d 的整数，当前为 %r。" % (MAX_LEVEL, item.get("level")))
    elif not (0 <= level <= MAX_LEVEL):
        err("E_LEVEL_RANGE", "item.level=%r 超出合法范围 0..%d（ItemCatalog.MAX_LEVEL）。" % (level, MAX_LEVEL))

    rarity = _exact_int(item.get("rarity"))
    if "rarity" not in item:
        err("E_RARITY_TYPE", "缺少 item.rarity（合法范围 0..4）。")
    elif rarity is None:
        err("E_RARITY_TYPE", "item.rarity 必须是 0..4 的整数，当前为 %r。" % (item.get("rarity"),))
    elif not (0 <= rarity <= 4):
        err("E_RARITY_RANGE", "item.rarity=%r 超出合法范围 0..4（RARITY_WHITE..RARITY_RED）。" % (rarity,))

    # container types that the game iterates directly
    for field in ("affixes", "crests", "sockets", "engraved", "forge_log"):
        if field in item and not isinstance(item[field], list):
            err("E_ITEM_FIELD_TYPE", "item.%s 必须是数组（当前 %s）。" % (field, type(item[field]).__name__))
    if "moves" in item and not isinstance(item["moves"], dict):
        err("E_ITEM_FIELD_TYPE", "item.moves 必须是对象。")

    spec = item_spec(item, catalog) if isinstance(catalog, dict) else None
    catalog_given = isinstance(catalog, dict) and bool(catalog)
    catalog_known = spec is not None
    legendary = is_legendary(item, catalog)
    artifact = is_artifact(item, catalog)
    hidden = _flag(spec, "hidden")
    wings = is_wings(item, catalog)

    # ---- evo ------------------------------------------------------------
    raw_evo = item.get("evo", _MISSING)
    done_points = []
    if raw_evo is not _MISSING:
        if not isinstance(raw_evo, dict):
            err("E_EVO_TYPE", "item.evo 必须是对象（没有进化时省略 evo，或 {seed, done: []}）。")
            raw_evo = None
        else:
            unknown = sorted(set(raw_evo) - KNOWN_EVO_FIELDS)
            if unknown:
                warn(
                    "W_EVO_UNKNOWN_FIELD",
                    "evo 含 1.2.0 规则未读取的字段 %s；会原样保留，但游戏是否使用未验证。"
                    % ", ".join(unknown),
                )
            if "seed" in raw_evo and _exact_int(raw_evo.get("seed")) is None:
                err("E_EVO_FIELD_TYPE", "evo.seed 必须是整数。")

            if "done" in raw_evo and not isinstance(raw_evo["done"], list):
                err("E_EVO_DONE_TYPE", "evo.done 必须是数组（元素为里程碑 id 3/5/7/10）。")
            elif "done" in raw_evo:
                seen = set()
                for value in raw_evo["done"]:
                    point = _exact_int(value)
                    if point is None or point not in EVO_POINTS:
                        err(
                            "E_EVO_DONE_ITEM",
                            "evo.done 只能含里程碑 id %s，发现 %r（不是等级、也不是 4/6/8）。"
                            % ("/".join(str(p) for p in EVO_POINTS), value),
                        )
                        continue
                    if point in seen:
                        warn("W_EVO_DONE_DUP", "evo.done 中 %d 重复出现；游戏按成员判断，不影响运行。" % point)
                    seen.add(point)
                done_points = [p for p in EVO_POINTS if p in seen]

            done_set = set(done_points)

            picks = raw_evo.get("picks", _MISSING)
            picks_keys = set()
            if picks is not _MISSING:
                if not isinstance(picks, dict):
                    err("E_EVO_PICKS_TYPE", "evo.picks 必须是 {点: offer} 对象。")
                    picks = None
                else:
                    for pkey, offer in picks.items():
                        skey = str(pkey)
                        if skey not in ("3", "5", "7"):
                            err(
                                "E_EVO_PICKS_KEY",
                                "evo.picks 的键只能是 '3'/'5'/'7'（apex 存在 evo.apex，不在 picks），发现 %r。" % pkey,
                            )
                            continue
                        picks_keys.add(skey)
                        point = int(skey)
                        if not isinstance(offer, dict):
                            err("E_EVO_PICK_VALUE", "evo.picks[%r] 必须是 offer 对象。" % skey)
                            continue
                        offer_evo = offer.get("evo")
                        want = EVO_POINT_KIND[point]
                        if offer_evo is not None and offer_evo != want:
                            warn(
                                "W_EVO_PICK_KIND",
                                "evo.picks[%r].evo=%r 与里程碑种类 %r 不一致；展示仍可读，重选/rebuild 时行为可疑。"
                                % (skey, offer_evo, want),
                            )
                        if point not in done_set:
                            warn(
                                "W_EVO_PICK_NOT_DONE",
                                "evo.picks 有 %d 点的记录但 done 未包含该点（重选/重建会忽略或重放它）。" % point,
                            )

            for point in (3, 5, 7):
                if point in done_set and str(point) not in picks_keys:
                    warn(
                        "W_EVO_DONE_WITHOUT_PICK",
                        "evo.done 含 %d（%s）但 picks 没有 '%d' 记录；旧版 migrate 的 _migrate_point 不写 picks，"
                        "此项仅提示，重选/rebuild 会走 auto()。"
                        % (point, EVO_KIND_LABELS[EVO_POINT_KIND[point]], point),
                    )
            if 10 in done_set and "picks" in raw_evo and picks is not None and "10" in picks:
                # Not possible in 1.2.0: point 10's offer is stored in evo.apex.
                err("E_EVO_PICKS_KEY", "evo.picks 不应包含 '10'：巅峰 offer 存在 evo.apex。")

            # base snapshot
            base = raw_evo.get("base", _MISSING)
            if base is not _MISSING:
                if not isinstance(base, dict):
                    err("E_EVO_BASE_TYPE", "evo.base 必须是 {affixes: [...], crests: [...]} 对象。")
                else:
                    if not isinstance(base.get("affixes"), list):
                        err("E_EVO_BASE_TYPE", "evo.base.affixes 必须是数组。")
                    if not isinstance(base.get("crests"), list):
                        err("E_EVO_BASE_TYPE", "evo.base.crests 必须是数组。")
            elif done_set & {3, 5, 7}:
                warn(
                    "W_EVO_BASE_MISSING",
                    "evo.done 含 3/5/7 但没有 evo.base 快照；重选（rebuild）会直接 return，reforge 会失效。",
                )

            # apex
            apex = raw_evo.get("apex", _MISSING)
            if apex is not _MISSING:
                if not isinstance(apex, dict):
                    err("E_EVO_APEX_TYPE", "evo.apex 必须是 {id, value} 对象。")
                else:
                    apex_id = apex.get("id")
                    apex_value = apex.get("value")
                    if not isinstance(apex_id, str) or not apex_id:
                        err("E_EVO_APEX_TYPE", "evo.apex.id 必须是非空字符串。")
                    if not _is_number(apex_value):
                        err("E_EVO_APEX_TYPE", "evo.apex.value 必须是数值。")
                    apex_defs = catalog.get("apex") if isinstance(catalog, dict) else None
                    if isinstance(apex_defs, dict) and isinstance(apex_id, str):
                        adef = apex_defs.get(apex_id)
                        if adef is None:
                            warn("W_APEX_UNKNOWN", "catalog 的 apex 表里没有 %r；不影响读档，但可能不是 1.2.0 的 apex id。" % apex_id)
                        elif _is_number(apex_value):
                            lo = adef.get("min")
                            hi = adef.get("max")
                            if _is_number(lo) and _is_number(hi) and not (float(lo) <= float(apex_value) <= float(hi)):
                                warn(
                                    "W_APEX_VALUE",
                                    "evo.apex.value=%r 不在 apex %s 的 catalog 范围 [%r, %r] 内。"
                                    % (apex_value, apex_id, lo, hi),
                                )
                    if 10 not in done_set:
                        warn("W_EVO_APEX_NOT_DONE", "evo.apex 存在但 done 不含 10；正常流程在选完 apex 后把 10 加入 done。")

            if 10 in done_set and apex is _MISSING:
                warn("W_EVO_DONE10_NO_APEX", "evo.done 含 10 但没有 evo.apex（选完 apex 后才会 append 10）。")
            crest10 = raw_evo.get("crest10", _MISSING)
            if 10 in done_set and (crest10 is _MISSING or crest10 == ""):
                warn(
                    "W_EVO_DONE10_NO_CREST10",
                    "evo.done 含 10 但没有 evo.crest10；选 apex 后会立刻进入 'crest' 选择并把结果写进 crest10。",
                )
            if crest10 is not _MISSING:
                if not isinstance(crest10, str):
                    err("E_EVO_FIELD_TYPE", "evo.crest10 必须是字符串（crest id）。")
                else:
                    crests = catalog.get("crests") if isinstance(catalog, dict) else None
                    if isinstance(crests, dict) and crest10 and crest10 not in crests:
                        warn("W_CREST10_UNKNOWN", "catalog 的 crests 表里没有 crest10=%r。" % crest10)

            # scalar / container field types
            for field in ("inscription", "trait", "strong", "epic", "smith", "custom", "lean"):
                if field in raw_evo and not isinstance(raw_evo[field], str):
                    err("E_EVO_FIELD_TYPE", "evo.%s 必须是字符串。" % field)
            for field in ("ins_level", "forging", "free", "bonus_rune"):
                if field in raw_evo and _exact_int(raw_evo[field]) is None:
                    err("E_EVO_FIELD_TYPE", "evo.%s 必须是整数。" % field)
            if "trait_scale" in raw_evo and not _is_number(raw_evo["trait_scale"]):
                err("E_EVO_FIELD_TYPE", "evo.trait_scale 必须是数值。")
            for field in ("mods",):
                if field in raw_evo and (
                    not isinstance(raw_evo[field], list)
                    or any(not isinstance(x, str) for x in raw_evo[field])
                ):
                    err("E_EVO_FIELD_TYPE", "evo.mods 必须是字符串数组。")
            if "base_picks" in raw_evo and not isinstance(raw_evo["base_picks"], list):
                err("E_EVO_FIELD_TYPE", "evo.base_picks 必须是数组。")
            if "words" in raw_evo and not isinstance(raw_evo["words"], dict):
                err("E_EVO_FIELD_TYPE", "evo.words 必须是对象。")
            if "gifts" in raw_evo:
                gifts = raw_evo["gifts"]
                if not isinstance(gifts, dict):
                    err("E_EVO_FIELD_TYPE", "evo.gifts 必须是 {点: [affix...]} 对象。")
                else:
                    for gkey, glist in gifts.items():
                        if str(gkey) not in ("3", "5", "7", "10"):
                            warn("W_EVO_UNKNOWN_FIELD", "evo.gifts 的键 %r 不是 3/5/7/10；旧存档有 3/5 的 gift，原样保留。" % gkey)
                        if not isinstance(glist, list) or any(not isinstance(x, dict) for x in glist):
                            err("E_EVO_FIELD_TYPE", "evo.gifts[%r] 必须是 affix 对象数组。" % gkey)

            # value-domain hints
            ins = raw_evo.get("inscription")
            if isinstance(ins, str) and ins and ins not in INSCRIPTIONS:
                warn("W_INS_UNKNOWN", "evo.inscription=%r 不在 GearEvolution.INSCRIPTIONS 7 个铭文 id 里。" % ins)
            ins_mix = raw_evo.get("ins_mix")
            if isinstance(ins_mix, str) and ins_mix and ins_mix not in INSCRIPTIONS:
                warn("W_INS_MIX_UNKNOWN", "evo.ins_mix=%r 不是已知铭文 id。" % ins_mix)
            ins_level = _exact_int(raw_evo.get("ins_level"))
            if ins_level is not None and ins_level not in (1, 2):
                warn("W_INS_LEVEL", "evo.ins_level=%r 不是 1/2（1=基础，2=boost_inscription 后）。" % ins_level)
            scale = raw_evo.get("trait_scale")
            if _is_number(scale) and not (_close(scale, 1.0) or _close(scale, TRAIT_BOOST)):
                warn("W_TRAIT_SCALE", "evo.trait_scale=%r 不是 1.0 或 TRAIT_BOOST=1.6；展示会照数值缩放。" % (scale,))
            epic = raw_evo.get("epic")
            if isinstance(epic, str) and epic:
                if epic not in BOOSTS and epic not in EPICS and not epic.startswith("strong_"):
                    warn("W_EPIC_UNKNOWN", "evo.epic=%r 不在 BOOSTS/EPICS/strong_* 里（epic_offers 还会给 strong_<crest> 特性）。" % epic)
            # done point <-> derived fields
            for point, field in ((3, "inscription"), (5, "trait"), (7, "epic")):
                has_value = bool(raw_evo.get(field))
                if point == 5 and not has_value and raw_evo.get("strong"):
                    # 1.2.1 strong-trait pick: evo.trait normally stays, but a
                    # save where only evo.strong carries the trait is valid.
                    has_value = True
                if point in done_set and not has_value:
                    warn(
                        "W_EVO_DONE_MISSING_DATA",
                        "evo.done 含 %d 但 evo.%s 为空；正常 apply() 会写入该字段，缺它时详情面板不会显示这一行。"
                        % (point, field),
                    )
                elif raw_evo.get(field) and point not in done_set:
                    warn(
                        "W_EVO_FIELD_WITHOUT_DONE",
                        "evo.%s 有值但 done 不含 %d；派生字段与 done 记录不一致（展示可能显示多重进化，重选/rebuild 会抹掉它）。"
                        % (field, point),
                    )
            if raw_evo.get("strong") and 5 not in done_set:
                warn(
                    "W_EVO_FIELD_WITHOUT_DONE",
                    "evo.strong 有值但 done 不含 5；派生字段与 done 记录不一致（展示可能显示多重进化，重选/rebuild 会抹掉它）。",
                )

    # ---- top-level unknown fields / catalog mismatch ---------------------
    unknown_item = sorted(set(item) - KNOWN_ITEM_FIELDS)
    if unknown_item:
        warn("W_ITEM_UNKNOWN_FIELD", "item 含规则清单外的字段 %s；会原样保留。" % ", ".join(unknown_item))
    if catalog_given and not catalog_known and isinstance(key, str) and key:
        warn(
            "W_CATALOG_UNKNOWN_KEY",
            "catalog 的 items/artifacts/wings 都查不到 key=%r（可能是模组/命名变体）；名称与类型只按原始 key 显示，跳过按底材的检查。" % key,
        )

    # ---- level / rarity consistency warnings -----------------------------
    if level is not None and 0 <= level <= MAX_LEVEL:
        done_set = set(done_points)
        for point in done_points:
            need = EVO_POINT_LEVEL[point]
            if level < need:
                warn(
                    "W_LEVEL_BELOW_DONE",
                    "等级 %d 低于 done 里程碑 %d（%s）的门槛 Lv.%d：进化保留，但 item.level 已回到门槛之前，"
                    "不是正常升级流程能得到的组合。" % (level, point, EVO_KIND_LABELS[EVO_POINT_KIND[point]], need),
                )
        for point in EVO_POINTS:
            need = EVO_POINT_LEVEL[point]
            if level >= need and point not in done_set:
                warn(
                    "W_EVO_DUE_NOT_DONE",
                    "等级 %d 已达里程碑 %d（%s）的门槛 Lv.%d，但 evo.done 未包含：GearEvolution.due() 会把它视为待选，"
                    "下次 upgrade()/apply()/lift() 的 catch_up 会自动补上。" % (level, point, EVO_KIND_LABELS[EVO_POINT_KIND[point]], need),
                )
        if forge_log_max_level(item) is not None and forge_log_max_level(item) > level:
            warn(
                "W_FORGE_LOG_LEVEL",
                "forge_log 记录到 lv %d，高于当前 level %d（等级被调低；日志与等级不一致）。"
                % (forge_log_max_level(item), level),
            )

    if rarity is not None and 0 <= rarity <= 4:
        if legendary and rarity != 3:
            warn(
                "W_LEGENDARY_RARITY",
                "传说/神器/尾翼的 rarity 在 ItemCatalog.make 与 GearEvolution.sync_tier 里被固定为 ORANGE(3)；"
                "当前 rarity=%r（%s）会在下一次 sync_tier 被改回 3，显示上 color_of 仍给传说金/神器红。"
                % (rarity, RARITY_NAMES[rarity]),
            )
        if artifact and rarity != 3:
            warn(
                "W_ARTIFACT_RARITY",
                "神器（hidden/artifact）的 rarity_key() 恒为 RARITY_SPECIAL、color_of() 恒为 ARTIFACT_COLOR；"
                "rarity 数值只影响 tier_of/salvage 等，不会把标签变“神话”。",
            )
        if rarity == 4:
            warn(
                "W_RARITY_RED_SOURCE",
                "rarity=4（神话/RARITY_RED）是合法枚举值；但 1.2.0 的 warm_level 掉落表最高只会映射到 ORANGE(3)"
                "（Tiers.warm_levels 最大 7），RED 只在 CODE_GIFT 钳制与旧存档迁移（_sign_old_artifacts）/旧神器展示里出现，"
                "普通掉落无法复现——该项为不确定提示，不阻止写入。",
            )
        if not showcase_worthy(item, catalog):
            warn(
                "W_SHOWCASE_NOT_WORTHY",
                "该物品不满足 ItemCatalog.showcase_worthy（level>=7 或 传说/神器 或 rarity==4）："
                "游戏不会把新物品放进展示柜（已存在的条目仍会显示）。",
            )

    return out


def _format_issues(issues, with_codes=False):
    if with_codes:
        return [{"code": x["code"], "message": x["message"]} for x in issues]
    return [x["message"] for x in issues]


def _split(issues):
    return (
        [x for x in issues if x["severity"] == "error"],
        [x for x in issues if x["severity"] == "warning"],
    )


def validate_item(item, catalog=None, with_codes=False):
    """Validate one showcase ``item`` as it currently is.

    Returns ``{"errors": [...], "warnings": [...]}``.  Errors block a write;
    warnings are "legal shape but the game would not normally produce this".
    """
    issues = _check_item(item, catalog)
    errors, warnings = _split(issues)
    return {
        "errors": _format_issues(errors, with_codes),
        "warnings": _format_issues(warnings, with_codes),
    }


def validate_showcase_edit(before, after, catalog=None, editable=EDITABLE_FIELDS, with_codes=False):
    """Validate a full item replacement (``before`` -> ``after``).

    Only ``level`` and ``rarity`` may differ; every other top-level field
    (``key``/``uid``/``evo``/``affixes``/...) is read-only and a change is a
    blocking ``E_READONLY_FIELD``.  Everything else is re-checked on
    ``after``; warnings that already existed on ``before`` are not repeated.
    Returns ``{"errors", "warnings", "changes"}``.
    """
    issues = []
    changes = []

    def err(code, message):
        issues.append({"severity": "error", "code": code, "message": message})

    def warn(code, message):
        issues.append({"severity": "warning", "code": code, "message": message})

    if not isinstance(before, dict) or not isinstance(after, dict):
        err("E_ITEM_NOT_DICT", "showcase 编辑的 before/after 都必须是 item 对象。")
        return {
            "errors": _format_issues([x for x in issues if x["severity"] == "error"], with_codes),
            "warnings": [],
            "changes": [],
        }

    allowed = set(editable or ())
    for field in sorted(set(before) | set(after)):
        if field in allowed:
            continue
        old = before.get(field, _MISSING)
        new = after.get(field, _MISSING)
        if old != new:
            if old is _MISSING:
                err("E_READONLY_FIELD", "字段 %r 是只读的，不允许本次新增。" % field)
            elif new is _MISSING:
                err("E_READONLY_FIELD", "字段 %r 是只读的，不允许本次删除。" % field)
            else:
                err(
                    "E_READONLY_FIELD",
                    "字段 %r 是只读的；本次只允许编辑 %s。修改 evo/affixes 等需要重放游戏逻辑，请勿直接改。"
                    % (field, " / ".join(sorted(allowed))),
                )

    for field in sorted(allowed):
        old = before.get(field, _MISSING)
        new = after.get(field, _MISSING)
        if old == new:
            continue
        if new is _MISSING:
            err("E_READONLY_FIELD", "不允许删除字段 %r（只能改值）。" % field)
            continue
        if old is _MISSING:
            err("E_READONLY_FIELD", "不允许新增字段 %r（只能改已有值）。" % field)
            continue
        changes.append({"field": field, "before": old, "after": new})

    after_issues = _check_item(after, catalog)
    before_issues = _check_item(before, catalog)
    before_warn_msgs = {x["message"] for x in before_issues if x["severity"] == "warning"}

    for issue in after_issues:
        if issue["severity"] == "error":
            err(issue["code"], issue["message"])
        elif issue["message"] not in before_warn_msgs:
            warn(issue["code"], issue["message"])

    for change in changes:
        field = change["field"]
        if field == "rarity":
            old_name = rarity_name(change["before"])
            new_name = rarity_name(change["after"])
            warn(
                "W_EDIT_CHANGE",
                "rarity 改动：%r（%s） → %r（%s）。"
                % (change["before"], old_name or "?", change["after"], new_name or "?"),
            )
        elif field == "level":
            warn(
                "W_EDIT_CHANGE",
                "level 改动：%r → %r（上限 Lv.%d）。"
                % (change["before"], change["after"], MAX_LEVEL),
            )

    return {
        "errors": _format_issues([x for x in issues if x["severity"] == "error"], with_codes),
        "warnings": _format_issues([x for x in issues if x["severity"] == "warning"], with_codes),
        "changes": changes,
    }


# ---------------------------------------------------------------------------
# Showcase entry / list level helpers
# ---------------------------------------------------------------------------

def _check_entry_shape(entry):
    """Shape checks for the outer ``{id, item, run, where}`` showcase entry."""
    out = []
    if not isinstance(entry, dict):
        return [{"severity": "error", "code": "E_ENTRY_SHAPE", "message": "showcase 条目必须是对象。"}]
    if not isinstance(entry.get("item"), dict):
        out.append({"severity": "error", "code": "E_ENTRY_SHAPE", "message": "showcase 条目的 item 必须是对象。"})
    if _exact_int(entry.get("id")) is None:
        out.append({"severity": "error", "code": "E_ENTRY_SHAPE", "message": "showcase 条目的 id 必须是整数。"})
    if "run" in entry and _exact_int(entry.get("run")) is None:
        out.append({"severity": "warning", "code": "W_ENTRY_SHAPE", "message": "showcase 条目的 run 不是整数（游戏 _clean_showcase 会转成 int）。"})
    if "where" in entry and not isinstance(entry.get("where"), str):
        out.append({"severity": "warning", "code": "W_ENTRY_SHAPE", "message": "showcase 条目的 where 不是字符串（游戏会转成 str）。"})
    return out


def validate_showcase_entry(entry, catalog=None, with_codes=False):
    """Validate one outer showcase entry (shape + its ``item``)."""
    issues = _check_entry_shape(entry)
    if isinstance(entry, dict) and isinstance(entry.get("item"), dict):
        issues.extend(_check_item(entry["item"], catalog))
    errors, warnings = _split(issues)
    return {
        "errors": _format_issues(errors, with_codes),
        "warnings": _format_issues(warnings, with_codes),
    }


def validate_showcase_lists(lists, catalog=None, with_codes=False):
    """Validate all entries of a ``{"showcase": [...], ...}`` mapping.

    Also flags duplicate ``id`` values inside one list (``by id`` lookups
    become ambiguous).  Returns ``{"errors", "warnings", "entries": [...]}``,
    where each entry is ``{"list", "index", "id", "errors", "warnings"}``.
    """
    errors = []
    warnings = []
    entries = []
    if not isinstance(lists, dict):
        return {
            "errors": (["showcase 列表集合必须是对象。"] if not with_codes else [{"code": "E_EDIT_LIST", "message": "showcase 列表集合必须是对象。"}]),
            "warnings": [],
            "entries": [],
        }

    def add(sev, code, message):
        target = errors if sev == "error" else warnings
        target.append({"code": code, "message": message} if with_codes else message)

    for name in SHOWCASE_LISTS:
        if name not in lists:
            continue
        seq = lists[name]
        if not isinstance(seq, list):
            add("error", "E_EDIT_LIST", "%s 必须是数组。" % name)
            continue
        seen = {}
        for index, entry in enumerate(seq):
            eid = entry.get("id") if isinstance(entry, dict) else None
            e = validate_showcase_entry(entry, catalog)
            for message in e["errors"]:
                add("error", "E_ENTRY", "%s[%d]（id=%r）：%s" % (name, index, eid, message))
            for message in e["warnings"]:
                add("warning", "W_ENTRY", "%s[%d]（id=%r）：%s" % (name, index, eid, message))
            entries.append({"list": name, "index": index, "id": eid, "errors": e["errors"], "warnings": e["warnings"]})
            if _exact_int(eid) is not None:
                if eid in seen:
                    add(
                        "error",
                        "E_EDIT_DUP",
                        "%s 中 id=%r 不唯一（index %d 与 %d）；按 id 编辑会有歧义。" % (name, eid, seen[eid], index),
                    )
                else:
                    seen[eid] = index
    return {"errors": errors, "warnings": warnings, "entries": entries}


def apply_showcase_edits(edits, lists, catalog=None, with_codes=False):
    """Apply ``showcase_edits`` to **copies** of the showcase lists.

    ``edits`` is a list of objects::

        {"list": "showcase", "id": 1, "level": 10, "rarity": 4}

    * ``list`` defaults to ``"showcase"`` and must be one of
      ``showcase`` / ``showcase_stored`` / ``showcase_parked``.
    * ``id`` matches the outer showcase entry id (the number shown on the
      wall), not the item uid.  Editing by item uid is ambiguous (real save
      has two entries with uid 5 and two with uid 8).
    * only ``level`` and ``rarity`` may be present besides list/id; any other
      key is rejected.  The edited item must already have both fields.

    Returns ``{"ok": bool, "lists": {...copies...}, "errors": [...],
    "warnings": [...], "changes": [...]}``.  ``lists`` keeps the edited copies
    even when ``ok`` is False (for previewing), but callers MUST NOT write
    when ``ok`` is False.  The input ``lists`` are never mutated.
    """
    issues = []

    def err(code, message):
        issues.append({"severity": "error", "code": code, "message": message})

    def warn(code, message):
        issues.append({"severity": "warning", "code": code, "message": message})

    if not isinstance(edits, list):
        err("E_EDIT_SHAPE", "showcase_edits 必须是数组。")
        edits = []
    if not isinstance(lists, dict):
        err("E_EDIT_LIST", "showcase 列表集合必须是对象。")
        lists = {}
    new_lists = {}
    for name in SHOWCASE_LISTS:
        value = lists.get(name, [])
        new_lists[name] = copy.deepcopy(value) if isinstance(value, list) else []

    seen = set()
    changes = []
    for index, edit in enumerate(edits):
        label = "showcase_edits[%d]" % index
        if not isinstance(edit, dict):
            err("E_EDIT_SHAPE", "%s 必须是对象。" % label)
            continue
        allowed = {"list", "id", "level", "rarity"}
        extra = sorted(set(edit) - allowed)
        if extra:
            err("E_EDIT_SHAPE", "%s 含不允许的字段 %s（只支持 list/id/level/rarity）。" % (label, ", ".join(extra)))
            continue
        name = edit.get("list", "showcase")
        if name not in SHOWCASE_LISTS:
            err("E_EDIT_LIST", "%s 的 list=%r 不合法（只能是 %s）。" % (label, name, "/".join(SHOWCASE_LISTS)))
            continue
        if name not in lists:
            err("E_EDIT_LIST", "存档里没有 legacy.%s 列表，无法编辑。" % name)
            continue
        eid = _exact_int(edit.get("id"))
        if eid is None:
            err("E_EDIT_SHAPE", "%s 缺少整数 id（showcase 条目 id，不是 item.uid）。" % label)
            continue
        if "level" not in edit and "rarity" not in edit:
            err("E_EDIT_SHAPE", "%s 没有可写字段（至少给 level 或 rarity）。" % label)
            continue
        key = (name, eid)
        if key in seen:
            err("E_EDIT_DUP", "%s 重复编辑 %s 的 id=%d。" % (label, name, eid))
            continue
        seen.add(key)
        seq = new_lists[name]
        matches = [i for i, entry in enumerate(seq) if isinstance(entry, dict) and _exact_int(entry.get("id")) == eid]
        if not matches:
            err("E_EDIT_ENTRY", "%s 在 %s 中找不到 id=%d 的展示柜条目。" % (label, name, eid))
            continue
        if len(matches) > 1:
            err("E_EDIT_DUP", "%s 在 %s 中 id=%d 不唯一（index %s），无法安全按 id 编辑。" % (label, name, eid, matches))
            continue
        entry = seq[matches[0]]
        before = entry.get("item")
        if not isinstance(before, dict):
            err("E_EDIT_ENTRY", "%s 的条目（%s id=%d）没有可编辑的 item 对象。" % (label, name, eid))
            continue
        after = copy.deepcopy(before)
        for field in ("level", "rarity"):
            if field in edit:
                value = edit[field]
                if _exact_int(value) is None:
                    err("E_EDIT_SHAPE", "%s.%s 必须是整数，当前 %r。" % (label, field, value))
                else:
                    after[field] = _exact_int(value)
        if after == before:
            continue
        result = validate_showcase_edit(before, after, catalog, with_codes=False)
        prefix = "%s id=%d（%s）" % (name, eid, before.get("key", "?"))
        for message in result["errors"]:
            err("E_EDIT", "[%s] %s" % (prefix, message))
        for message in result["warnings"]:
            warn("W_EDIT", "[%s] %s" % (prefix, message))
        if not result["errors"]:
            entry["item"] = after
            for change in result["changes"]:
                rec = {"list": name, "id": eid, "field": change["field"],
                       "before": change["before"], "after": change["after"]}
                changes.append(rec)

    errors, warnings = _split(issues)
    return {
        "ok": not errors,
        "lists": new_lists,
        "errors": _format_issues(errors, with_codes),
        "warnings": _format_issues(warnings, with_codes),
        "changes": changes,
    }


# ---------------------------------------------------------------------------
# Summary helpers
# ---------------------------------------------------------------------------

def summarize_showcase_item(item, catalog=None):
    """Compact, UI-friendly view of one showcase ``item`` (never raises)."""
    if not isinstance(item, dict):
        return {
            "error": "item is not a dict",
            "issues": validate_item(item, catalog),
        }
    level = _exact_int(item.get("level"))
    rarity = _exact_int(item.get("rarity"))
    spec = item_spec(item, catalog)
    catalog_known = spec is not None
    legendary = is_legendary(item, catalog)
    artifact = is_artifact(item, catalog)
    wings = is_wings(item, catalog)
    raw_evo = item.get("evo") if isinstance(item.get("evo"), dict) else None
    done = _done_list(raw_evo)
    due = points_due(level) if level is not None else []
    missing = [p for p in due if p not in done]
    above = [p for p in done if level is not None and level < EVO_POINT_LEVEL[p]]
    picked = [p for p in done if p != 10]
    points = []
    for point in EVO_POINTS:
        points.append({
            "point": point,
            "requiredLevel": EVO_POINT_LEVEL[point],
            "kind": EVO_POINT_KIND[point],
            "kindLabel": EVO_KIND_LABELS[EVO_POINT_KIND[point]],
            "done": point in done,
            "due": point in due,
        })
    evo_view = {
        "present": raw_evo is not None,
        "done": list(done),
        "due": list(due),
        "missing": list(missing),
        "doneAboveLevel": list(above),
        "picked": list(picked),
        "hasBase": isinstance(raw_evo, dict) and isinstance(raw_evo.get("base"), dict),
        "apex": (raw_evo.get("apex") or {}).get("id") if isinstance(raw_evo, dict) and isinstance(raw_evo.get("apex"), dict) else None,
        "crest10": raw_evo.get("crest10") if isinstance(raw_evo, dict) else None,
        "inscription": raw_evo.get("inscription") if isinstance(raw_evo, dict) else None,
        "insLevel": raw_evo.get("ins_level") if isinstance(raw_evo, dict) else None,
        "trait": raw_evo.get("trait") if isinstance(raw_evo, dict) else None,
        # 1.2.1: the +8 "stronger trait" target.  Both trait and strong are
        # worn at once (strong always at scale 1.0); expose it separately so
        # the frontend can list/score both instead of losing one.
        "strong": raw_evo.get("strong") if isinstance(raw_evo, dict) else None,
        "traitScale": raw_evo.get("trait_scale") if isinstance(raw_evo, dict) else None,
        "epic": raw_evo.get("epic") if isinstance(raw_evo, dict) else None,
        "mods": list(raw_evo.get("mods") or []) if isinstance(raw_evo, dict) and isinstance(raw_evo.get("mods"), list) else [],
        "points": points,
    }
    if done:
        parts = []
        for point in done:
            kind = EVO_POINT_KIND[point]
            if kind == "inscription" and evo_view["inscription"]:
                parts.append("铭文 " + str(evo_view["inscription"]))
            elif kind == "trait" and (evo_view["trait"] or evo_view["strong"]):
                # 1.2.1: trait and strong are both active; list both.  Saves
                # without strong keep the original single "特性 X" wording.
                trait = evo_view["trait"]
                strong = evo_view["strong"]
                if trait and strong:
                    parts.append("特性 " + str(trait) + " + 强化特性 " + str(strong))
                elif trait:
                    parts.append("特性 " + str(trait))
                else:
                    parts.append("强化特性 " + str(strong))
            elif kind == "epic" and evo_view["epic"]:
                parts.append("史诗 " + str(evo_view["epic"]))
            elif kind == "apex" and evo_view["apex"]:
                parts.append("巅峰 " + str(evo_view["apex"]))
            else:
                parts.append(EVO_KIND_LABELS[kind])
        evo_view["summary"] = "进化 %d/%d：%s" % (len(done), len(EVO_POINTS), " · ".join(parts))
    else:
        evo_view["summary"] = "未进化"
    if missing:
        evo_view["next"] = missing[0]

    issues = validate_item(item, catalog)
    name = name_of(item, catalog)
    label_rarity = display_rarity_label(item, catalog)
    level_label = "Lv.%s" % (level if level is not None else "?")
    return {
        "key": item.get("key"),
        "uid": _exact_int(item.get("uid")),
        "name": name,
        "label": ("%s %s %s" % (level_label, label_rarity or "?", name or item.get("key", "?"))).strip(),
        "level": level,
        "levelLabel": level_label,
        "maxLevel": MAX_LEVEL,
        "rarity": rarity,
        "rarityName": rarity_name(rarity),
        "rarityKey": display_rarity_key(item, catalog),
        "rarityLabel": label_rarity,
        "rarityColor": rarity_color(rarity),
        "color": display_color(item, catalog),
        "tier": tier_of(item, catalog),
        "isLegendary": legendary,
        "isArtifact": artifact,
        "isWings": wings,
        "catalogKnown": catalog_known,
        "showcaseWorthy": showcase_worthy(item, catalog),
        "evo": evo_view,
        "issues": issues,
        # read-only raw item, for the editor's "unchanged fields are preserved" flow
        "item": copy.deepcopy(item),
    }


def summarize_showcase_entry(entry, catalog=None):
    """Summary of one outer ``{id, item, run, where}`` showcase entry."""
    if not isinstance(entry, dict):
        return {"id": None, "run": None, "where": "", "item": None,
                "view": summarize_showcase_item(entry, catalog)}
    item = entry.get("item")
    view = summarize_showcase_item(item, catalog)
    return {
        "id": _exact_int(entry.get("id")),
        "run": _exact_int(entry.get("run")),
        "where": entry.get("where") if isinstance(entry.get("where"), str) else "",
        "item": item,
        "view": view,
    }


def summarize_showcase(entries, catalog=None):
    """``[summarize_showcase_entry(e) for e in entries]`` (tolerant of junk)."""
    if not isinstance(entries, list):
        return []
    return [summarize_showcase_entry(entry, catalog) for entry in entries]


def summarize_showcase_lists(lists, catalog=None):
    """Summary bundle for all showcase lists.

    ``lists`` is the raw ``{"showcase": [...], "showcase_stored": [...],
    "showcase_parked": [...]}`` mapping (missing lists become []).  Intended
    for ``summary["gearEvolution"]``:

        {"showcase": [...], "showcase_stored": [...], "showcase_parked": [...]}

    Each element is ``summarize_showcase_entry(...)``.  The raw lists are not
    modified.
    """
    bundle = {}
    for name in SHOWCASE_LISTS:
        seq = lists.get(name, []) if isinstance(lists, dict) else []
        bundle[name] = summarize_showcase(seq, catalog)
    return bundle


# ---------------------------------------------------------------------------
# Self-test (run ``python3 gear_evolution_rules.py``)
# ---------------------------------------------------------------------------

def _selftest():
    ok = 0
    assert RARITY_NAMES == ("普通", "精良", "稀有", "史诗", "神话")
    ok += 1
    assert EVO_POINT_LEVEL == {3: 3, 5: 5, 7: 8, 10: 9}
    assert points_due(0) == [] and points_due(2) == [] and points_due(3) == [3]
    assert points_due(4) == [3] and points_due(5) == [3, 5] and points_due(7) == [3, 5]
    assert points_due(8) == [3, 5, 7] and points_due(9) == [3, 5, 7, 10]
    assert points_due(10) == [3, 5, 7, 10]
    ok += 1

    def item(**kw):
        base = {
            "uid": 1, "key": "iron_blade", "rarity": 0, "level": 0,
            "affixes": [], "sockets": [], "crests": [],
            "evo": {"seed": 1, "done": []},
        }
        base.update(kw)
        return base

    # level 7 + done [3,5] is the real-save shape -> no level warnings
    got = validate_item(item(level=7, evo={"seed": 1, "done": [3, 5], "picks": {
        "3": {"evo": "inscription", "id": "sharp", "lines": [["damage_pct", 6.0]]},
        "5": {"evo": "trait", "id": "blood_rage"},
    }, "base": {"affixes": [], "crests": []}, "inscription": "sharp", "trait": "blood_rage"}))
    assert not got["errors"], got
    # level 7 + done [3,5] matches points_due(7) -> no "due / below" warning
    assert not any("低于 done 里程碑" in m or "待选" in m for m in got["warnings"]), got["warnings"]
    ok += 1

    # lowering level below the done thresholds -> warning, not error
    low = item(level=4, evo={"seed": 1, "done": [3, 5], "picks": {
        "3": {"evo": "inscription", "id": "sharp", "lines": [["damage_pct", 6.0]]},
        "5": {"evo": "trait", "id": "blood_rage"},
    }, "base": {"affixes": [], "crests": []}, "inscription": "sharp", "trait": "blood_rage"})
    got = validate_item(low)
    assert not got["errors"], got
    assert any("低于 done 里程碑" in m for m in got["warnings"]), got["warnings"]
    ok += 1

    # out of range -> errors
    assert validate_item(item(level=11))["errors"]
    assert validate_item(item(rarity=5))["errors"]
    assert validate_item(item(rarity="4"))["errors"]
    assert validate_item(item(level=True))["errors"]
    ok += 1

    # bad done id -> error
    bad = validate_item(item(level=10, evo={"seed": 1, "done": [4]}))
    assert any("只能含里程碑 id" in m for m in bad["errors"]), bad["errors"]
    ok += 1

    # level 8 with only done [3,5] -> due-not-done warning
    got = validate_item(item(level=8, evo={"seed": 1, "done": [3, 5]}))
    assert any("里程碑 7" in m for m in got["warnings"]), got["warnings"]
    ok += 1

    # edit: only level/rarity may change; evo change is blocked
    before = item(level=7, evo={"seed": 1, "done": [3, 5]})
    after = item(level=8, evo={"seed": 1, "done": [3, 5]})
    res = validate_showcase_edit(before, after, {"items": {"iron_blade": {"n": "铁刃", "slot": "weapon"}}})
    assert not res["errors"], res["errors"]
    assert any("里程碑 7" in m for m in res["warnings"]), res["warnings"]
    after_evo = item(level=8, evo={"seed": 1, "done": [3, 5, 7]})
    res = validate_showcase_edit(before, after_evo)
    assert any("只读" in m for m in res["errors"]), res["errors"]
    ok += 1

    # apply_showcase_edits: edit by entry id, never mutates inputs
    lists = {"showcase": [{"id": 1, "run": 1, "where": "stage:1", "item": before}], "showcase_stored": [], "showcase_parked": []}
    snapshot = copy.deepcopy(lists)
    out = apply_showcase_edits([{"id": 1, "level": 8}], lists)
    assert out["ok"] is True, out
    assert out["lists"]["showcase"][0]["item"]["level"] == 8
    assert lists == snapshot, "input lists were mutated"
    assert out["lists"]["showcase"][0]["item"]["evo"] == snapshot["showcase"][0]["item"]["evo"]
    badout = apply_showcase_edits([{"id": 1, "level": 8, "evo": {}}], lists)
    assert badout["ok"] is False and badout["errors"]
    missing = apply_showcase_edits([{"id": 99, "level": 8}], lists)
    assert missing["ok"] is False and missing["errors"]
    ok += 1

    # legendary rarity normalisation warning
    catalog = {"items": {"iron_blade": {"n": "铁刃", "slot": "weapon", "legend": False}},
               "artifacts": {"crescent_bow": {"n": "新月弓", "slot": "weapon", "legendKey": "LEGEND_CRESCENT_BOW", "hidden": True, "artifactFlag": True}},
               "wings": {"blaze_wings": {"n": "炽焰之翼", "slot": "wings", "legendKey": "LEGEND_BLAZE_WINGS"}}}
    art = item(key="crescent_bow", rarity=3, level=9)
    assert is_legendary(art, catalog) and is_artifact(art, catalog)
    assert display_rarity_label(art, catalog) == RARITY_SPECIAL
    assert display_color(art, catalog) == ARTIFACT_COLOR
    wing = item(key="blaze_wings", rarity=4, level=0)
    warns = validate_item(wing, catalog)["warnings"]
    assert any("固定为 ORANGE" in m for m in warns), warns
    assert showcase_worthy(wing, catalog), "a legendary item is always showcase-worthy"
    plain = item(key="iron_blade", rarity=0, level=6)
    assert not showcase_worthy(plain, catalog)
    assert any("showcase_worthy" in m for m in validate_item(plain, catalog)["warnings"])
    ok += 1

    # summary shape
    view = summarize_showcase_item(item(level=9, evo={"seed": 1, "done": [3, 5, 7, 10], "inscription": "light",
                                                       "trait": "swift_rush", "epic": "boost_inscription",
                                                       "apex": {"id": "apex_fury", "value": 60.0}}), catalog)
    assert view["evo"]["done"] == [3, 5, 7, 10] and view["evo"]["missing"] == []
    assert "apex_fury" in view["evo"]["summary"]
    assert view["levelLabel"] == "Lv.9"
    ok += 1

    bundle = summarize_showcase_lists({
        "showcase": [{"id": 3, "run": 2, "where": "stage:23", "item": item(level=7, evo={"seed": 1, "done": [3, 5]})}],
        "showcase_stored": [],
    }, catalog)
    assert set(bundle) == {"showcase", "showcase_stored", "showcase_parked"}
    assert bundle["showcase"][0]["id"] == 3
    assert bundle["showcase"][0]["view"]["evo"]["missing"] == []
    assert bundle["showcase_stored"] == [] and bundle["showcase_parked"] == []
    ok += 1

    print("gear_evolution_rules selftest: %d checks passed" % ok)


if __name__ == "__main__":
    _selftest()
