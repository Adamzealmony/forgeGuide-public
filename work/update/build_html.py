#!/usr/bin/python3
"""Regenerate outputs/ForgeGuide.html from the current templates.

Run from work/update/. Unlike the older prep.py this only rebuilds the HTML;
main.m is kept as the checked-in source of truth for the native side.
"""
from pathlib import Path as P
import importlib.util
import json


def _stats_text(stats):
    names = {
        "damage": "伤害", "attack_speed": "攻速", "projectile_speed": "弹速",
        "move_speed": "移速", "dash_cooldown": "闪避冷却", "max_hp": "生命",
        "health": "生命", "armor": "护甲", "crit": "暴击", "luck": "幸运",
        "damage_pct": "伤害", "def_pct": "防御",
    }
    parts = []
    for key, value in (stats or {}).items():
        label = names.get(key, key)
        if isinstance(value, float) and value.is_integer():
            value = int(value)
        parts.append(label + " " + str(value))
    return " · ".join(parts) or "—"


def _extra_guide_groups(catalog):
    """Build the 1.2.0-only reference tabs from the bundled catalog."""
    groups = []
    # 5. Artifacts (19 loadable bases)
    arts = []
    for key, item in (catalog.get("artifacts") or {}).items():
        arts.append({
            "k": key, "n": item.get("n") or key, "g": item.get("kindName") or "神器",
            "type": "神器", "a": [],
            "d": (item.get("trait") or "") + ("；" if item.get("trait") and item.get("legendText") else "") + (item.get("legendText") or ""),
            "c": "神器底材 · 装备工坊勾选「显示神器底材」；高塔神器铸造/黑铁砧",
            "statsText": _stats_text(item.get("baseStats")), "trait": item.get("trait") or "",
            "legendText": item.get("legendText") or "", "section": "artifact",
        })
    groups.append(arts)
    # 6. Wings (43)
    wings = []
    for key, item in (catalog.get("wings") or {}).items():
        wings.append({
            "k": key, "n": item.get("n") or key, "g": "尾翼", "type": item.get("trait") or "尾翼", "a": [],
            "d": item.get("legendText") or item.get("trait") or "",
            "c": "尾翼 · 独立部位（固定史诗 +0、3 孔上限为 0）；装备工坊 → 尾翼",
            "statsText": _stats_text(item.get("baseStats")), "trait": item.get("trait") or "",
            "legendText": item.get("legendText") or "", "crests": item.get("crests") or [], "section": "wing",
        })
    groups.append(wings)
    # 7. Thralls (10 kinds + 26 runes)
    thralls = catalog.get("thralls") or {}
    thrall_rows = []
    for item in thralls.get("kinds") or []:
        thrall_rows.append({
            "k": "pet:" + str(item.get("id")), "n": item.get("name") or item.get("id"),
            "g": "魔仆", "type": item.get("moveName") or "契约魔仆", "a": [],
            "d": (item.get("moveName") or "") + "：" + (item.get("moveDesc") or ""),
            "c": "魔仆 · 灾厄魔仆（Banethralls）；工坊「魔仆」页可编辑等级/强度/秉性/符文",
            "moveName": item.get("moveName") or "", "moveDesc": item.get("moveDesc") or "",
            "section": "pet",
        })
    for item in thralls.get("runes") or []:
        ebg = item.get("effectByGrade") or []
        thrall_rows.append({
            "k": "rune:" + str(item.get("id")), "n": item.get("name") or item.get("id"),
            "g": "魔仆符文", "type": item.get("group") or "魔仆符文", "a": [],
            "d": ebg[-1].get("text", "") if ebg else (item.get("descriptionTemplate") or ""),
            "c": "魔仆符文 · 可镶嵌于魔仆；工坊「魔仆」页查看/编辑",
            "effects": ebg, "section": "rune",
        })
    groups.append(thrall_rows)
    # 8. Etching Board (395 nodes)
    talents = catalog.get("talents") or {}
    branch_names = {b.get("id"): b.get("name") or b.get("id") for b in (talents.get("branches") or [])}
    kind_names = {"origin": "起点", "small": "小节点", "notable": "中节点", "strong": "强化节点", "key": "核心节点", "endless": "无尽节点", "bridge": "桥接节点"}
    talent_rows = []
    for item in talents.get("nodes") or []:
        effects = [str(x) for x in (item.get("effects") or []) if x]
        branch = branch_names.get(item.get("branch"), item.get("branch") or "起点")
        talent_rows.append({
            "k": item.get("id"), "n": item.get("name") or item.get("label") or item.get("id"),
            "g": branch, "type": kind_names.get(item.get("kind"), item.get("kind") or "刻纹"), "a": [],
            "d": "；".join(effects) or "无直接效果",
            "c": "刻纹盘 · 价格 " + str(item.get("price", 0)) + " 碎片 · " + str(item.get("points", 0)) + " 点" + ((" · 门槛 " + str(item.get("gate"))) if item.get("gate") else ""),
            "effects": effects, "price": item.get("price", 0), "points": item.get("points", 0),
            "gate": item.get("gate", 0), "depth": item.get("depth", 0), "ring": item.get("ring", 0),
            "section": "talent",
        })
    groups.append(talent_rows)
    # 9. Faction sets (6)
    set_rows = []
    for key, item in ((catalog.get("gearExtras") or {}).get("sets") or {}).items():
        tiers = item.get("tiers") or {}
        set_rows.append({
            "k": key, "n": item.get("n") or key, "g": "套装", "type": "阵营套装", "a": [],
            "d": "；".join(str(t.get("text", "")) for t in tiers.values() if isinstance(t, dict)),
            "c": "材料：" + str(item.get("mat") or "—") + "（5 个/件）；部位：" + "、".join({"head": "头盔", "body": "护甲", "boots": "靴子", "wings": "尾翼"}.get(s, s) for s in (item.get("slots") or [])),
            "tiers": tiers, "statsText": _stats_text(item.get("stat")), "section": "set",
        })
    groups.append(set_rows)
    return groups


def _load_codex_extra_groups():
    """Load the hyphen-named 1.2.0 codex group generator."""
    path = P("codex-extra-groups.py")
    if not path.is_file():
        return []
    spec = importlib.util.spec_from_file_location("fg_codex_extra_groups", str(path))
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod.extra_codex_groups(catalog, fresh)


s = P("before.html").read_text(encoding="utf-8")
raw = s.split("const data=")[1].split(",labels=")[0]
old = json.loads(raw)
with open("fresh.json", encoding="utf-8") as handle:
    fresh = json.load(handle)
for i, group in enumerate(fresh["groups"]):
    previous = {o["k"]: o for o in old[i]}
    for o in group:
        prev = previous.get(o["k"])
        if not prev:
            continue
        if "vol" in prev:
            o["vol"] = prev["vol"]
        if i == 3:
            o["g"] = prev["g"]
version = fresh["version"]
catalog = json.loads(P("sync/spire_catalog.json").read_text(encoding="utf-8"))
codex_extra = _load_codex_extra_groups()
guide_groups = fresh["groups"] + _extra_guide_groups(catalog) + [rows for _label, rows in codex_extra]
s = s.replace(raw, json.dumps(guide_groups, ensure_ascii=False, separators=(",", ":")))
if codex_extra:
    base_labels = ['符文', '传说装备', '武器解锁', '组合共鸣', '纹章', '神器', '尾翼', '魔仆', '刻纹盘', '套装']
    labels = base_labels + [label for label, _rows in codex_extra]
    label_start = s.index("labels=[")
    label_end = s.index("]", label_start) + 1
    s = s[:label_start] + "labels=" + json.dumps(labels, ensure_ascii=False) + s[label_end:]
s = s.replace("1.1.2", version)
s = s.replace("依据 " + version + " 正式版", "依据 '+gameVersion+' 正式版")
s = s.replace("let tab=0", "let gameVersion='" + version + "';let tab=0")
s = s.replace(
    "function refreshCombos",
    P("web.js").read_text(encoding="utf-8") + "\n" +
    P("perfect-core.js").read_text(encoding="utf-8") + "\n" +
    P("perfect-presets.js").read_text(encoding="utf-8") + "\n" +
    P("perfect-ui.js").read_text(encoding="utf-8") + "\n" +
    P("workshop.js").read_text(encoding="utf-8") + "\n" +
    P("workshop-extras.js").read_text(encoding="utf-8") + "\n" +
    P("bd-editor.js").read_text(encoding="utf-8") + "\n" +
    P("bd-extra-status.js").read_text(encoding="utf-8") + "\n" +
    P("save-extra.js").read_text(encoding="utf-8") + "\n" +
    P("evolution-editor.js").read_text(encoding="utf-8") + "\nfunction refreshCombos",
)
s = s.replace("source='2026-12-14", "source='2026-12-15")
import sys
out = P(sys.argv[1]) if len(sys.argv) > 1 else P("../../outputs/ForgeGuide.html")
out.parent.mkdir(parents=True, exist_ok=True)
with out.open("w", encoding="utf-8", newline="\n") as handle:
    handle.write(s)
print("wrote", out, len(s))
