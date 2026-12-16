"""Build the high-tower catalog from already parsed game data.

The macOS app and the Windows shell call this at runtime so the workshop catalog
tracks the installed game version together with the guide data.
"""
from __future__ import annotations

import re

CREST_IDS = [
    "venom", "flame", "frost", "thunder", "swift", "brutal", "soul", "mark",
    "timing", "ward", "earth", "blood", "gravity", "greed", "haste", "wither",
    "contraption", "dash", "charge", "fury", "clone", "assassin", "reaction",
    "harvest", "orbit", "barrage", "blast", "beam", "curse", "chrono", "hatch",
    "golem", "wolf", "crow", "totem", "drake", "relic", "mimic", "undying",
    "pact", "echo", "holy", "tide", "gale", "meteor", "void",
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
    result = {}
    for line in block_lines(q, r"\d+ 57 AFFIXES 84 28 75"):
        m = re.match(r"\d+ '([a-z0-9_]+)' 84 75 'tier' 84 '([a-z]+)'", line)
        if not m:
            continue
        key, tier = m.groups()
        text = re.search(r"'text' 84 '([A-Z0-9_]+)'", line)
        minimum = re.search(r"'min' 84 (\S+)", line)
        maximum = re.search(r"'max' 84 (\S+)", line)
        step = re.search(r"'step' 84 (\S+)", line)
        slots = re.search(r"'slots' 84 73 (.*?) 74", line)
        only = re.search(r"'only' 84 '([a-z]+)'", line)
        signed = re.search(r"'signed' 84 (\d+)", line)

        def num(match):
            if not match:
                return None
            raw = match.group(1)
            if "." in raw or "e" in raw or "E" in raw:
                return float(raw)
            return signed_int(raw)

        result[key] = {
            "tier": tier,
            "textKey": text.group(1) if text else None,
            "min": num(minimum),
            "max": num(maximum),
            "step": num(step),
            "slots": re.findall(r"'([a-z]+)'", slots.group(1)) if slots else None,
            "only": only.group(1) if only else None,
            "signed": bool(int(signed.group(1))) if signed else False,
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
        if slot not in slots or "'legend' 84" in line or "'hidden' 84" in line:
            continue
        if "'shelved' 84" in line or ":" in key:
            continue
        of = re.search(r"'of' 84 '([a-z0-9_]+)'", line)
        material = re.search(r"'material' 84 '([a-z_]+)'", line)
        trait = re.search(r"'trait' 84 '([A-Z0-9_]+)'", line)
        result[key] = {
            "slot": slot,
            "kind": kind,
            "of": of.group(1) if of else "",
            "material": material.group(1) if material else "",
            "traitKey": trait.group(1) if trait else "",
        }
    return result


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


def build_catalog(items_q, gem_q, fresh, affix_q, bases_q, translate, rules, version=None):
    if version is None:
        version = str(fresh.get("version") or "1.1.4")
    removed = set(parse_removed(gem_q))
    runes = {}
    for rune in fresh["groups"][0]:
        if rune.get("g") == "倍率符文" or rune.get("k") in removed:
            continue
        runes[rune["k"]] = {
            "k": rune["k"],
            "n": rune["n"],
            "g": rune["g"],
            "a": rune.get("a", []),
        }
    affix_defs = parse_affix_block(items_q)
    lines = parse_line_block(affix_q)
    raw_items = parse_items(items_q, rules["slots"])
    looks = parse_looks(bases_q)

    # Item display names. Material variants have no singular translation
    # entry, so compose the host base name with the material name.
    items = {}
    for key, item in raw_items.items():
        name = translate("item_" + key)
        if not name and item["of"] and item["material"]:
            host = translate("item_" + item["of"])
            material = translate("material_" + item["material"])
            name = (host + " · " + material) if host and material else key
        items[key] = {
            "n": name or key,
            "slot": item["slot"],
            "kind": item["kind"],
            "kindName": translate("kind_" + item["kind"]) or item["kind"],
            "slotName": rules["slotNames"].get(item["slot"], item["slot"]),
            "trait": translate(item["traitKey"]) if item["traitKey"] else "",
            "of": item["of"],
            "material": item["material"],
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
        "runes": runes,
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

    return catalog
