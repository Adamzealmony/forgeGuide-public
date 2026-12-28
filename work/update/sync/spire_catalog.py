"""Build the high-tower catalog from already parsed game data.

The macOS app and the Windows shell call this at runtime so the workshop catalog
tracks the installed game version together with the guide data.
"""
from __future__ import annotations

import re

import qvalue

CREST_IDS = [
    "venom", "flame", "frost", "thunder", "swift", "brutal", "soul", "mark",
    "timing", "ward", "earth", "blood", "gravity", "greed", "haste", "wither",
    "contraption", "dash", "charge", "fury", "clone", "assassin", "reaction",
    "harvest", "orbit", "barrage", "blast", "beam", "curse", "chrono", "hatch",
    "golem", "wolf", "crow", "totem", "drake", "relic", "mimic", "undying",
    "pact", "echo", "holy", "tide", "gale", "meteor", "void",
    "jotun",
]
def block_lines(q: str, header_re: str):
    lines = q.splitlines()
    start = None
    for i, line in enumerate(lines):
        if re.fullmatch(header_re, line.strip()):
            start = i
            break
    if start is None:
        raise RuntimeError("block not found: " + header_re)
    for j in range(start + 1, len(lines)):
        if re.fullmatch(r"\d+ 76", lines[j].strip()):
            return lines[start + 1:j]
    raise RuntimeError("block not closed: " + header_re)


def signed_int(token: str) -> int:
    value = int(token)
    if value > 2**31 - 1:
        value -= 2**32
    return value


def parse_grants(text: str):
    result = []
    for m in re.finditer(r"\d+ '([a-z_]+)' 79 (-?\d+)(?: 79 '(fixed)')?", text):
        item = [m.group(1), signed_int(m.group(2))]
        if m.group(3):
            item.append("fixed")
        result.append(item)
    return result


def parse_affix_block(q: str):
    raw = qvalue.parse_const(q, "AFFIXES")
    result = {}
    for key, spec in raw.items():
        if not isinstance(spec, dict):
            continue
        result[key] = {
            "tier": spec.get("tier"),
            "textKey": spec.get("text") or spec.get("textKey"),
            "min": spec.get("min"),
            "max": spec.get("max"),
            "step": spec.get("step"),
            "slots": spec.get("slots"),
            "only": spec.get("only"),
            "signed": bool(spec.get("signed")),
            "behavior": spec.get("behavior"),
            "effects": spec.get("effects") or {},
            "element": spec.get("element"),
        }
    return result


def parse_line_block(q: str):
    result = []
    for line in block_lines(q, r"\d+ 57 LINES 84 28 75"):
        m = re.match(r"\d+ '([a-z_]+)' 84 75", line)
        if not m:
            continue
        line_id = m.group(1)
        marker = "'grants' 84"
        start = line.find(marker)
        if start < 0:
            continue
        rest = line[start + len(marker):]
        next_key = re.search(r"'\w+' 84", rest)
        grant_text = rest[:next_key.start()] if next_key else rest
        only = re.search(r"'only' 84 '([a-z]+)'", line)
        signed = re.search(r"'signed' 84 (\d+)", line)
        slots = re.search(r"'slots' 84 73 (.*?) 74", line)
        unique = re.search(r"'unique' 84 (\d+)", line)
        weight = re.search(r"'weight' 84 (\S+)", line)
        result.append({
            "id": line_id,
            "grants": parse_grants(grant_text),
            "slots": re.findall(r"'([a-z]+)'", slots.group(1)) if slots else None,
            "only": only.group(1) if only else None,
            "unique": bool(int(unique.group(1))) if unique else False,
            "weight": float(weight.group(1)) if weight and "." in weight.group(1) else 1.0,
        })
    return result


def parse_items(q: str, slots):
    result = {}
    pattern = re.compile(
        r"^\d+ '([a-z0-9_]+)' 84 75 'slot' 84 '([a-z]+)' 79 'kind' 84 '([a-z_]+)'"
    )
    for line in q.splitlines():
        m = pattern.match(line)
        if not m:
            continue
        key, slot, kind = m.groups()
        if slot not in slots or ":" in key:
            continue
        # Parse the item dictionary from the same token line so the base
        # stats and the legend/hidden flags come from the game data.
        try:
            tokens = qvalue._TOKENS.findall(line.partition(" ")[2])
            parsed_key, pos = qvalue.parse_value(tokens, 0)
            if parsed_key != key or tokens[pos] != "84":
                continue
            item = qvalue.parse_value(tokens, pos + 1)[0]
        except Exception:
            continue
        if not isinstance(item, dict) or item.get("hidden") or item.get("shelved"):
            continue
        result[key] = {
            "slot": slot,
            "kind": kind,
            "of": str(item.get("of") or ""),
            "material": str(item.get("material") or ""),
            "traitKey": str(item.get("trait") or ""),
            "baseStats": item.get("base") if isinstance(item.get("base"), dict) else {},
            "legend": bool(item.get("legend")),
            "legendKey": str(item.get("legend") or ""),
        }
    return result


def parse_gem_meta(q: str):
    result = {}
    pattern = re.compile(
        r"^\d+ '([a-z0-9_]+)' 84 75 'type' 84 '([a-z_]+)'"
    )
    for line in q.splitlines():
        m = pattern.match(line)
        if not m:
            continue
        branch = re.search(r"'branch' 84 '([a-z0-9_]+)'", line)
        fits = re.search(r"'fits' 84 '([a-z_]+)'", line)
        form = re.search(r"'form' 84 '([a-z_]+)'", line)
        theme = re.search(r"'theme' 84 '([a-z_]+)'", line)
        role = re.search(r"'role' 84 '([a-z_]+)'", line)
        def string_array(field):
            found = re.search(r"'" + field + r"' 84 73 (.*?)74", line)
            return re.findall(r"'([a-z0-9_]+)'", found.group(1)) if found else []
        def number_array(field):
            tokens = qvalue._TOKENS.findall(line)
            marker = "'" + field + "'"
            for index, token in enumerate(tokens):
                if token != marker:
                    continue
                if index + 2 >= len(tokens) or tokens[index + 1] != "84":
                    continue
                try:
                    values, _ = qvalue.parse_value(tokens, index + 2)
                    return values if isinstance(values, list) else []
                except Exception:
                    return []
            return []
        result[m.group(1)] = {
            "type": m.group(2),
            "branch": branch.group(1) if branch else "",
            "fits": fits.group(1) if fits else "all",
            "form": form.group(1) if form else "",
            "theme": theme.group(1) if theme else "",
            "role": role.group(1) if role else "",
            "values": number_array("values"),
            "crests": string_array("crests"),
            "needs": string_array("needs"),
            "provides": string_array("provides"),
            "on": string_array("on"),
        }
    return result


def parse_crest_branches(q: str):
    if not q:
        return {}
    try:
        raw = qvalue.parse_const(q, "BRANCHES")
    except Exception:
        return {}
    if not isinstance(raw, dict):
        return {}
    return {
        str(crest): [str(tag) for tag in (tags or [])]
        for crest, tags in raw.items()
        if isinstance(tags, list)
    }


def parse_sets(q: str, translate):
    """Parse the six faction sets (ids, slots and translated names)."""
    if not q:
        return {}
    ids = qvalue.try_parse_const(q, "IDS", []) or []
    slots = qvalue.try_parse_const(q, "SLOTS", []) or []
    tiers = qvalue.try_parse_const(q, "TIERS", []) or []
    result = {}
    for set_id in ids:
        set_id = str(set_id)
        name = (translate("SPIRE_SET_" + set_id.upper()) or "").rstrip("\0") or set_id
        mat = (translate("SPIRE_MAT_" + set_id.upper()) or "").rstrip("\0")
        result[set_id] = {
            "id": set_id,
            "n": name,
            "mat": mat,
            "slots": slots,
            "tiers": tiers,
        }
    return result


def _n(value):
    v = round(float(value), 1)
    return str(int(v)) if abs(v - round(v)) < 0.000001 else str(v)


def character_passive_text(character_id, passive, translate):
    key = "PASSIVE_DEVELOPER" if character_id == "qitian" else "PASSIVE_" + character_id.upper()
    args = []
    if character_id == "wayfarer":
        args = [int(passive.get("gold", 0)),
                _n((1.0 - float(passive.get("shop_scale", 1.0))) * 100)]
    elif character_id in ("mage", "grenadier"):
        args = [int(passive.get("pierce", 0))]
    elif character_id in ("knight", "fandancer"):
        args = [_n(-float(passive.get("dash_cooldown", 0)))]
    elif character_id in ("assassin", "harlequin"):
        args = [int(passive.get("dodges", 0))]
    elif character_id == "bladegirl":
        args = [_n(passive.get("crit_chance", 0))]
    elif character_id == "whipgirl":
        args = [_n(passive.get("evade_time", 0)),
                _n(passive.get("evade_haste", 0))]
    elif character_id in ("hammerman", "greathelm"):
        args = [_n(-float(passive.get("damage_taken", 0)))]
    elif character_id == "ramskull":
        args = [_n((float(passive.get("life_scale", 1.0)) - 1.0) * 100)]
    elif character_id == "crowskull":
        args = [_n(float(passive.get("low_life", 0)) * 100),
                _n((float(passive.get("low_life_damage", 1.0)) - 1.0) * 100)]
    elif character_id in ("developer", "qitian"):
        args = [int(passive.get("satchel", 0))]
    text = translate(key)
    if not text:
        return ""
    try:
        return text.format(*args)
    except Exception:
        return text


def build_characters(characters_q, passives_q, translate, crests, native_damage):
    passives = qvalue.try_parse_const(passives_q, "PASSIVES", {}) if passives_q else {}
    if not isinstance(passives, dict):
        passives = {}
    order = []
    official_order = []
    if characters_q:
        parsed = qvalue.try_parse_const(characters_q, "OFFICIAL_ORDER", [])
        if isinstance(parsed, list):
            official_order = [str(x) for x in parsed]
            order = [token for token in official_order if token in passives]
    for character_id in passives:
        if character_id not in order:
            order.append(character_id)
    try:
        native = float(native_damage)
    except Exception:
        native = 1.1
    official = set(official_order)
    result = {}
    for character_id in order:
        passive = passives.get(character_id)
        if not isinstance(passive, dict):
            continue
        crest = str(passive.get("crest") or "")
        weapon = str(passive.get("weapon") or "")
        name = translate("CHAR_" + character_id.upper()) or character_id
        passive_text = character_passive_text(character_id, passive, translate)
        if crest:
            crest_name = crests.get(crest) or translate("crest_" + crest) or crest
            crest_text = translate("PASSIVE_CREST").format(crest_name)
        else:
            crest_text = translate("PASSIVE_NO_CREST")
        native_text = ""
        if weapon:
            kind_name = (translate("KIND_" + weapon.upper()) or
                         translate("kind_" + weapon) or weapon)
            native_text = translate("PASSIVE_NATIVE").format(
                kind_name, _n((native - 1.0) * 100)
            )
        result[character_id] = {
            "id": character_id,
            "n": name,
            "crest": crest,
            "crestText": crest_text,
            "weapon": weapon,
            "nativeText": native_text,
            "nativeDamage": native,
            "passive": passive,
            "passiveText": passive_text,
            "official": character_id in official,
        }
    return result, [character_id for character_id in order if character_id in result]


def parse_looks(q: str):
    result = {}
    for line in q.splitlines():
        m = re.match(r"\d+ '(spire_[a-z0-9_]+)' 84 '([a-z0-9_]+)' 79", line)
        if m:
            result[m.group(1)] = m.group(2)
    return result


def parse_removed(q: str):
    for line in q.splitlines():
        if "57 REMOVED 84 28 73" in line:
            return re.findall(r"'([a-z0-9_]+)'", line)
    return []


def format_affix(affix_def, value):
    template = affix_def.get("text", "")
    if not template:
        return str(value)
    if affix_def.get("element"):
        return template.format(str(value))
    if value < 0:
        size = abs(value)
        plain = str(int(size)) if abs(size - round(size)) < 0.00001 else str(size)
        if "+{0}" in template:
            return template.replace("+{0}", "-{0}").format(plain)
        if "-{0}" in template:
            return template.replace("-{0}", "+{0}").format(plain)
        return template.format(value)
    shown = str(int(value)) if abs(value - round(value)) < 0.00001 else str(value)
    if affix_def.get("signed") and "+{0}" not in template:
        return template.format("+" + shown)
    return template.format(shown)


def build_catalog(
    items_q,
    gem_q,
    fresh,
    affix_q,
    bases_q,
    translate,
    rules,
    version=None,
    crest_q=None,
    characters_q=None,
    character_passives_q=None,
    spire_sets_q=None,
):
    if version is None:
        version = str(fresh.get("version") or "1.1.4")
    removed = set(parse_removed(gem_q))
    gem_meta = parse_gem_meta(gem_q)
    runes = {}
    for rune in fresh["groups"][0]:
        # 1.2.0 removed the old product-side filter: multiplier runes are a
        # regular rune group in-game and must be selectable everywhere the
        # catalog is used (rune workshop, gear workshop, perfect build, ...).
        if rune.get("k") in removed:
            continue
        meta = gem_meta.get(rune["k"], {})
        # qvalue cannot distinguish a numeric 75 from the start of a map
        # token inside a values array, so several runes parse as values=[].
        # The guide's fresh payload already carries the translated numeric
        # values; use them as the fallback instead of dropping the levels.
        values = meta.get("values", [])
        if not values and rune.get("v"):
            try:
                values = [float(value) for value in rune.get("v", [])]
            except (TypeError, ValueError):
                values = []
        runes[rune["k"]] = {
            "k": rune["k"],
            "n": rune["n"],
            "g": rune["g"],
            "a": rune.get("a", []),
            "type": meta.get("type", ""),
            "branch": meta.get("branch", ""),
            "fits": meta.get("fits", "all"),
            "form": meta.get("form", ""),
            "theme": meta.get("theme", ""),
            "role": meta.get("role", ""),
            "values": values,
            "crests": meta.get("crests", []),
            "needs": meta.get("needs", []),
            "provides": meta.get("provides", []),
            "on": meta.get("on", []),
        }
    affix_defs = parse_affix_block(items_q)
    lines = parse_line_block(affix_q)
    raw_items = parse_items(items_q, rules["slots"])
    looks = parse_looks(bases_q)
    legend_info = {}
    try:
        legend_info = {item["k"]: item for item in fresh.get("groups", [])[1]}
    except Exception:
        legend_info = {}

    # Item display names. Material variants have no singular translation
    # entry, so compose the host base name with the material name.
    items = {}
    for key, item in raw_items.items():
        legend = legend_info.get(key) if item["legend"] else None
        name = (legend or {}).get("n") or translate("item_" + key)
        if not name and item["of"] and item["material"]:
            host = translate("item_" + item["of"])
            material = translate("material_" + item["material"])
            name = (host + " · " + material) if host and material else key
        plain_rates = rules.get("plainRate") or {}
        weapon_base = rules.get("weaponBase") or {}
        plain_rate = plain_rates.get(key)
        if plain_rate is None:
            plain_rate = plain_rates.get(weapon_base.get(item["kind"]))
        items[key] = {
            "n": name or key,
            "slot": item["slot"],
            "kind": item["kind"],
            "kindName": translate("kind_" + item["kind"]) or item["kind"],
            "slotName": rules["slotNames"].get(item["slot"], item["slot"]),
            "trait": translate(item["traitKey"]) if item["traitKey"] else "",
            "of": item["of"],
            "material": item["material"],
            "baseStats": item.get("baseStats") or {},
            "legend": bool(item.get("legend")),
            "legendText": (legend or {}).get("d", ""),
            "plainRate": float(plain_rate) if plain_rate is not None else 1.0,
        }

    looks_out = {}
    for look, host in looks.items():
        name = translate("spire_base_" + look[len("spire_"):])
        looks_out[look] = {"n": name or look, "host": host}

    # Translate affix templates and build line text.
    for affix in affix_defs.values():
        affix["text"] = translate(affix["textKey"]) if affix["textKey"] else ""

    for line in lines:
        parts = []
        for grant in line["grants"]:
            affix_id, base = grant[0], grant[1]
            spec = affix_defs.get(affix_id, {})
            if spec.get("text"):
                parts.append(format_affix(spec, base))
            else:
                parts.append("%s %s" % (affix_id, base))
        if line["id"] == "sp_element":
            line["name"] = "赋予武器元素"
        else:
            line["name"] = "，".join(parts)
        line["text"] = line["name"]

    # Apex affixes. apex_socket and weapon_element are special and are not
    # offered by the high-tower apex pool.
    apex = {}
    for key, affix in affix_defs.items():
        if affix["tier"] != "apex" or key in ("apex_socket", "weapon_element"):
            continue
        apex[key] = {
            "n": translate(affix["textKey"]) if affix["textKey"] else key,
            "text": translate(affix["textKey"]) if affix["textKey"] else key,
            "min": affix["min"],
            "max": affix["max"],
            "step": affix["step"],
            "slots": affix["slots"],
            "only": affix["only"],
        }

    crest_entries = fresh.get("groups", [])
    crest_entries = crest_entries[4] if len(crest_entries) >= 5 else []
    if crest_entries:
        crest_order = [entry["k"] for entry in crest_entries]
        crests = {
            entry["k"]: entry.get("n") or translate("crest_" + entry["k"])
            for entry in crest_entries
        }
    else:
        crest_order = CREST_IDS
        crests = {cid: translate("crest_" + cid) for cid in CREST_IDS}
    crest_branches = parse_crest_branches(crest_q or "")
    # Rune branch names and the crest each branch belongs to.  The game's
    # CrestCatalog.branch_key() uses BRANCH_<id> and crest_of_branch() walks
    # BRANCHES in order (the first matching crest wins).  Prefer the names
    # already merged into the translated guide snapshot so the handbook,
    # workshop and game use exactly the same wording.
    branch_names = {}
    branch_crests = {}
    crest_by_key = {
        entry.get("k"): entry for entry in crest_entries
        if isinstance(entry, dict) and entry.get("k")
    }
    for crest, tags in crest_branches.items():
        for tag in tags:
            branch_crests.setdefault(tag, crest)
    for crest, tags in crest_branches.items():
        entry = crest_by_key.get(crest) or {}
        for tier in entry.get("tiers") or []:
            branches = tier.get("branches") if isinstance(tier, dict) else None
            if not isinstance(branches, list):
                continue
            for index, branch in enumerate(branches):
                if index < len(tags) and isinstance(branch, dict) and branch.get("n"):
                    branch_names.setdefault(tags[index], branch["n"])
    for crest, tags in crest_branches.items():
        for tag in tags:
            if tag in branch_names:
                continue
            translated = translate("branch_" + tag)
            if translated:
                branch_names[tag] = str(translated).rstrip("\0")
    for rune in runes.values():
        branch = str(rune.get("branch") or "")
        rune["branchName"] = branch_names.get(branch, "")
        rune["branchCrest"] = branch_crests.get(branch, "")
    native_damage = qvalue.try_parse_const(character_passives_q, "NATIVE_DAMAGE", 1.1) if character_passives_q else 1.1
    characters, character_order = build_characters(
        characters_q, character_passives_q, translate, crests, native_damage
    )


    catalog = {
        "version": version,
        "generatedFrom": "GEARSMITH %s scripts" % version,
        "items": items,
        "looks": looks_out,
        "affixes": lines,
        "affixDefs": affix_defs,
        "apex": apex,
        "crests": crests,
        "crestOrder": crest_order,
        "crestBranches": crest_branches,
        "branchNames": branch_names,
        "branchCrests": branch_crests,
        "runes": runes,
        "characters": characters,
        "characterOrder": character_order,
        "sets": parse_sets(spire_sets_q or "", translate),
        "spire": {
            "slots": rules["slots"],
            "slotNames": rules["slotNames"],
            "lineLevels": rules["lineLevels"],
            "socketLevels": rules["socketLevels"],
            "maxLines": rules["maxLines"],
            "maxEnhance": rules["maxEnhance"],
            "roll": rules["roll"],
            "gradeScale": rules["gradeScale"],
            "moldScale": rules["moldScale"],
            "grades": rules["grades"],
            "runeGrades": rules["runeGrades"],
            "runeEffects": rules["runeEffects"],
            "rangedKinds": rules["rangedKinds"],
            "weaponClasses": rules.get("weaponClasses") or {},
            "runeLevels": rules["runeLevels"],
            "legendRuneGrade": rules["legendRuneGrade"],
            "elements": rules["elements"],
            "elementIds": rules["elementIds"],
            "nameMax": rules["nameMax"],
            "apexMinEnhance": rules["apexMinEnhance"],
            "crest10MinEnhance": rules["crest10MinEnhance"],
            "runeCrestMinGrade": rules["runeCrestMinGrade"],
            "anyCrestEffect": rules["anyCrestEffect"],
            "echoCrestEffect": rules["echoCrestEffect"],
            "ownCrestEffect": rules["ownCrestEffect"],
            "defaultRuneEffect": rules["defaultRuneEffect"],
        },
    }

    # The 1.2.0 forge gear uses two independent scales: ``grade`` (品质,
    # 0-4) and ``rarity`` (稀有度, 0-4, the last one is 神话).  ``level``
    # (0-10) and the optional GearEvolution ``evo`` block belong to the same
    # forge gear.  The high-tower gear (spire.gear) keeps grade/enhance and
    # has none of rarity/level/evo, but preserving unknown fields matters if
    # either kind is edited.  Keep the labels/cap in the catalog so the UI
    # does not hard-code game data.
    rarity_labels = [
        translate("RARITY_" + key) for key in ("WHITE", "BLUE", "PURPLE", "ORANGE", "RED")
    ]
    if all(rarity_labels):
        catalog["spire"]["rarityNames"] = rarity_labels
    max_level = re.search(r"\b57 MAX_LEVEL 84 28 (\d+)", items_q or "")
    if max_level:
        catalog["spire"]["maxForgeLevel"] = int(max_level.group(1))

    for field in (
        "lineDamage", "lineSpeed", "enhanceDamage", "enhanceLife",
        "armourLifeScale", "heroBaseLife", "enhanceLifeShare", "meleeDamageTaken",
        "qualityScale", "legendQuality", "baseCritChance", "baseCritDamage",
        "maxDamageReduction", "plainRate", "weaponBase", "legendEffects",
        "plainDamage", "strikeShare", "comboHits", "baseTraits",
        "actionTiming", "actionBaseCooldown", "reactionCooldown",
        "enhanceCaps", "enhanceTop", "enhancePastCost", "enhancePastCostStep",
        "enhancePastGrowth", "enhancePoints", "plainSocketMax", "artifactSocketMax",
        "socketCosts", "socketOdds", "socketGradeScale", "socketArtifactScale",
        "wingRules",
    ):
        if field in rules:
            catalog["spire"][field] = rules[field]

    return catalog
