"""Read the high-tower rule constants from parsed game scripts.

The game stores most caps and tables in GDScript constants. Reading them at
runtime keeps the catalog and the save validator aligned with the installed
version instead of duplicating numbers in Python and JavaScript.

A few values express game logic rather than data (for example the minimum
enhance for an apex pick). Those stay in an explicit, version-keyed table so a
new game version can be reviewed and enabled deliberately.
"""
from __future__ import annotations

import re
import struct

import qvalue

SEMANTIC_RULES = {
    "1.1.4": {
        "apexMinEnhance": 4,
        "crest10MinEnhance": 10,
        "runeCrestMinGrade": 1,
        "anyCrestEffect": "any_crest",
        "echoCrestEffect": "echo_crest",
        "ownCrestEffect": "own_crest",
        "defaultRuneEffect": "level_up",
        # GameState constants.  These are small scalar rules rather than
        # catalog data; keep them version-keyed with the other tower rules.
        "baseCritChance": 5.0,
        "baseCritDamage": 150.0,
        "maxDamageReduction": 40.0,
    }
}
SEMANTIC_RULES["1.2.0"] = dict(SEMANTIC_RULES["1.1.4"])
# 1.2.0's forge flow only offers apex / crest choices at +10.  Keep the old
# +4 threshold for 1.1.x snapshots, but validate new 1.2.0 gear accordingly.
SEMANTIC_RULES["1.2.0"]["apexMinEnhance"] = 10
# 1.2.1 keeps the 1.2.0 Apex / crest thresholds and base combat constants.
# Register it explicitly so a new version never falls back to the 1.1.x
# defaults (which would silently accept Apex at +4 and drop the crit/damage
# reduction rules from the generated catalog).
SEMANTIC_RULES["1.2.1"] = dict(SEMANTIC_RULES["1.2.0"])
LEGACY_SLOT_NAMES = {
    "weapon": "武器",
    "head": "头盔",
    "body": "护甲",
    "boots": "靴子",
}


def _const(text, name):
    match = re.search(r"(?m)^\d+ 57 " + re.escape(name) + r" 84 28 (.*)$", text)
    if not match:
        raise ValueError("missing game constant: " + name)
    return match.group(1).strip()


def _number(token):
    if "." in token or "e" in token.lower():
        return float(token)
    value = int(token)
    if value > 1_000_000:
        return struct.unpack("<f", struct.pack("<I", value))[0]
    return value


def _int(text, name):
    return int(_const(text, name))


def _float(text, name):
    return float(_number(_const(text, name)))


def _string_array(text, name):
    body = _const(text, name)
    return re.findall(r"'([^']*)'", body)


def _split(tokens):
    parts = []
    current = []
    for token in tokens:
        if token == "79":
            parts.append(current)
            current = []
        else:
            current.append(token)
    if current:
        parts.append(current)
    return parts


def _array(text, name):
    body = _const(text, name)
    tokens = body.split()
    if len(tokens) < 2 or tokens[0] != "73" or tokens[-1] != "74":
        raise ValueError("unsupported array constant: " + name)
    parts = _split(tokens[1:-1])
    if any(len(part) != 1 for part in parts):
        raise ValueError("unsupported array element in: " + name)
    return [_number(part[0]) for part in parts]


def _vector2(text, name):
    body = _const(text, name)
    tokens = body.split()
    if len(tokens) < 4 or tokens[0] != "Vector2" or tokens[1] != "77" or tokens[-1] != "78":
        raise ValueError("unsupported Vector2 constant: " + name)
    parts = _split(tokens[2:-1])
    if len(parts) != 2 or any(len(part) != 1 for part in parts):
        raise ValueError("unsupported Vector2 constant: " + name)
    return [_number(parts[0][0]), _number(parts[1][0])]


def _element_names(items_q, translate):
    body = _const(items_q, "ELEMENT_NAMES")
    return {name: key for name, key in re.findall(r"'([a-z_]+)' 84 '([A-Z0-9_]+)'", body)}


def extract_rules(
    spire_gear_q,
    spire_runes_q,
    balance_q,
    items_q,
    weapon_lines_q,
    translate,
    version=None,
    forge_build_q=None,
    gem_engine_q=None,
):
    gear_grade_keys = _string_array(spire_gear_q, "GRADE_KEYS")
    rune_grade_keys = _string_array(spire_runes_q, "GRADE_KEYS")
    rune_effects = _string_array(spire_runes_q, "EFFECTS")
    element_ids = _string_array(items_q, "WEAPON_ELEMENTS")
    element_keys = _element_names(items_q, translate)
    slots = _string_array(items_q, "SLOTS")
    max_enhance = _int(spire_gear_q, "MAX_ENHANCE")
    legend_grade = _int(spire_runes_q, "LEGEND")
    semantic = dict(SEMANTIC_RULES.get(version, {}))
    semantic.setdefault("apexMinEnhance", 4)
    semantic.setdefault("crest10MinEnhance", max_enhance)
    semantic.setdefault("runeCrestMinGrade", 1)
    semantic.setdefault("anyCrestEffect", "any_crest")
    semantic.setdefault("echoCrestEffect", "echo_crest")
    semantic.setdefault("ownCrestEffect", "own_crest")
    semantic.setdefault(
        "defaultRuneEffect",
        "level_up" if "level_up" in rune_effects else (rune_effects[0] if rune_effects else ""),
    )

    kinds = {}
    weapon_bases = {}
    for line in weapon_lines_q.splitlines():
        kind = re.search(r"'kind' 84 '([a-z_]+)'", line)
        klass = re.search(r"'class' 84 '([a-z]+)'", line)
        base = re.search(r"'base' 84 '([a-z_]+)'", line)
        if kind and klass:
            kinds[kind.group(1)] = klass.group(1)
            if base:
                weapon_bases[kind.group(1)] = base.group(1)
    if not kinds:
        raise ValueError("weapon lines contain no kind/class entries")
    ranged_kinds = [kind for kind, klass in kinds.items() if klass != "melee"]
    weapon_classes = dict(kinds)

    def label(key):
        return translate(key) or key

    def display(key):
        return translate(key) or ""

    slot_names = {}
    for slot in slots:
        slot_names[slot] = LEGACY_SLOT_NAMES.get(slot) or display("slot_" + slot) or slot

    results = {
        "maxEnhance": max_enhance,
        "maxLines": _int(spire_gear_q, "MAX_LINES"),
        "lineLevels": [int(x) for x in _array(spire_gear_q, "LINE_LEVELS")],
        "socketLevels": [int(x) for x in _array(spire_gear_q, "SOCKET_LEVELS")],
        "roll": _vector2(balance_q, "SPIRE_LINE_ROLL"),
        "gradeScale": [float(x) for x in _array(balance_q, "SPIRE_LINE_GRADE_SCALE")],
        "moldScale": _float(balance_q, "SPIRE_MOLD_SCALE"),
        "grades": [{"id": index, "n": label(key)} for index, key in enumerate(gear_grade_keys)],
        "runeGrades": [label(key) for key in rune_grade_keys],
        # any_crest has no static translation (the game names the chosen crest);
        # keep the old empty value and let the UI use its contextual label.
        "runeEffects": {key: display("spire_rune_effect_" + key) for key in rune_effects},
        "runeLevels": [int(x) for x in _array(spire_runes_q, "LEVELS")],
        "legendRuneGrade": legend_grade,
        "elements": [translate(element_keys.get(element) or ("gem_" + element)) or element for element in element_ids],
        "elementIds": element_ids,
        "slots": slots,
        "slotNames": slot_names,
        "rangedKinds": ranged_kinds,
        "weaponClasses": weapon_classes,
        "nameMax": _int(spire_gear_q, "NAME_MAX"),
    }

    # Base build-data tables used by the preview.  They are read from the
    # same token dumps as the rest of the catalog so a future game version
    # can refresh them without editing the JS.  Older snapshots without
    # these files simply omit the fields and the preview disables itself.
    def value(q, name, default=None):
        return qvalue.try_parse_const(q, name, default) if q else default

    line_damage = value(balance_q, "LINE_DAMAGE", {})
    line_speed = value(balance_q, "LINE_SPEED", {})
    enhance_damage = value(balance_q, "SPIRE_ENHANCE_DAMAGE", [])
    enhance_life = value(balance_q, "SPIRE_ENHANCE_LIFE", [])
    if line_damage:
        results["lineDamage"] = line_damage
    if line_speed:
        results["lineSpeed"] = line_speed
    if enhance_damage:
        results["enhanceDamage"] = [float(x) for x in enhance_damage]
    if enhance_life:
        results["enhanceLife"] = [float(x) for x in enhance_life]
    armour_life_scale = value(balance_q, "ARMOUR_LIFE_SCALE")
    if armour_life_scale is not None:
        results["armourLifeScale"] = float(armour_life_scale)
    hero_base_life = value(balance_q, "HERO_BASE_LIFE")
    if hero_base_life is not None:
        results["heroBaseLife"] = float(hero_base_life)
    melee_damage_taken = value(balance_q, "MELEE_DAMAGE_TAKEN")
    if melee_damage_taken is not None:
        results["meleeDamageTaken"] = float(melee_damage_taken)
    if gem_engine_q:
        action_timing = value(gem_engine_q, "TIMING", {})
        if action_timing:
            results["actionTiming"] = action_timing
        action_base_cooldown = value(gem_engine_q, "BASE_COOLDOWN", {})
        if action_base_cooldown:
            results["actionBaseCooldown"] = action_base_cooldown
        reaction_cooldown = value(gem_engine_q, "REACTION_COOLDOWN")
        if reaction_cooldown is not None:
            results["reactionCooldown"] = float(reaction_cooldown)
    plain_rate = value(balance_q, "PLAIN_RATE", {})
    if plain_rate:
        results["plainRate"] = {str(key): float(rate) for key, rate in plain_rate.items()}
    legend_effects = value(balance_q, "LEGEND_EFFECTS", {})
    if legend_effects:
        results["legendEffects"] = legend_effects
    for field, name in (
        ("PLAIN_DAMAGE", "plainDamage"),
        ("STRIKE_SHARE", "strikeShare"),
        ("COMBO_HITS", "comboHits"),
        ("BASE_TRAITS", "baseTraits"),
    ):
        table = value(balance_q, field, {})
        if table:
            results[name] = table
    if weapon_bases:
        results["weaponBase"] = weapon_bases
    if forge_build_q:
        quality_scale = value(forge_build_q, "QUALITY_SCALE")
        legend_quality = value(forge_build_q, "LEGEND_QUALITY")
        if quality_scale:
            results["qualityScale"] = [float(x) for x in quality_scale]
        if legend_quality is not None:
            results["legendQuality"] = int(legend_quality)

    # 1.2.0 socketing / enhancement breakthrough rules.  Older 1.1.x snapshots
    # do not have these constants; the catalog omits them and the editors keep
    # their legacy behaviour through explicit fallbacks.
    enhance_caps = value(balance_q, "SPIRE_ENHANCE_CAPS", [])
    if enhance_caps:
        results["enhanceCaps"] = [int(x) for x in enhance_caps]
    enhance_top = value(balance_q, "SPIRE_ENHANCE_TOP")
    if enhance_top is not None:
        results["enhanceTop"] = int(enhance_top)
    for field, name, kind in (
        ("enhancePastCost", "SPIRE_ENHANCE_PAST_COST", int),
        ("enhancePastCostStep", "SPIRE_ENHANCE_PAST_COST_STEP", float),
        ("enhancePastGrowth", "SPIRE_ENHANCE_PAST_GROWTH", float),
        ("enhancePoints", "SPIRE_ENHANCE_POINTS", int),
        ("plainSocketMax", "PLAIN_MAX", int),
        ("artifactSocketMax", "ARTIFACT_MAX", int),
        ("socketArtifactScale", "PUNCH_ARTIFACT_RATE", float),
    ):
        source = spire_gear_q if name in ("PLAIN_MAX", "ARTIFACT_MAX", "PUNCH_ARTIFACT_RATE") else balance_q
        found = value(source, name)
        if found is not None:
            results[field] = kind(found)
    for field, name in (
        ("socketCosts", "PUNCH_COST"),
        ("socketOdds", "PUNCH_ODDS"),
        ("socketGradeScale", "PUNCH_GRADE_RATE"),
    ):
        found = value(spire_gear_q, name)
        if found is not None:
            results[field] = found

    # 1.2.1 makes wings an enhanceable tower slot.  The thresholds and values
    # live in Balance.SPIRE_WINGS (and the cap comes from the normal grade
    # enhance cap, +20 for epic wings).  Keep a small normalized rule block so
    # the editor can explain/validate the new mechanics without hard-coding
    # them in JS.
    wing_rules = value(balance_q, "SPIRE_WINGS", {})
    if isinstance(wing_rules, dict) and wing_rules:
        results["wingRules"] = {
            "reachAt": int(wing_rules.get("reach_at", 3)),
            "reach": float(wing_rules.get("reach", 1.2)),
            "twiceAt": int(wing_rules.get("twice_at", 7)),
            "echoAt": int(wing_rules.get("echo_at", 10)),
            "echoDelay": float(wing_rules.get("echo_delay", 0.3)),
            "echoPower": float(wing_rules.get("echo_power", 0.5)),
        }

    results.update(semantic)
    return results
