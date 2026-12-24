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
        "damage_pct": "伤害", "def_pct": "防御", "reach": "攻击距离",
        "crit_chance": "暴击率", "crit_damage": "暴击伤害", "life": "生命",
        "damage_taken": "受到伤害", "gold_find": "金币掉落", "pierce": "穿透",
    }
    percent = {"crit_chance", "crit_damage", "move_speed", "damage_taken", "dash_cooldown", "gold_find"}
    parts = []
    for key, value in (stats or {}).items():
        label = names.get(key, key)
        try:
            number = float(value)
        except (TypeError, ValueError):
            parts.append(label + " " + str(value))
            continue
        text = str(int(number)) if number.is_integer() else str(round(number, 2))
        if key in percent:
            text = ("+" if number > 0 else "") + text + "%"
        parts.append(label + " " + text)
    return " · ".join(parts) or "—"


def _extra_guide_groups(catalog):
    """Build the 1.2.x-only reference tabs from the bundled catalog."""
    groups = []
    # 5. Artifacts (19 loadable bases)
    arts = []
    for key, item in (catalog.get("artifacts") or {}).items():
        row = {
            "k": key, "n": item.get("n") or key, "g": item.get("kindName") or "神器",
            "type": "神器", "a": [],
            "d": (item.get("trait") or "") + ("；" if item.get("trait") and item.get("legendText") else "") + (item.get("legendText") or ""),
            "c": "神器底材 · 装备工坊勾选「显示神器底材」；高塔神器铸造/黑铁砧",
            "statsText": _stats_text(item.get("baseStats")), "trait": item.get("trait") or "",
            "legendText": item.get("legendText") or "", "section": "artifact",
        }
        book = (catalog.get("weaponBook") or {}).get(item.get("kind") or "")
        if book:
            row["weaponBook"] = book
        arts.append(row)
    groups.append(arts)
    # 6. Wings (43)
    wings = []
    for key, item in (catalog.get("wings") or {}).items():
        wings.append({
            "k": key, "n": item.get("n") or key, "g": "尾翼", "type": item.get("trait") or "尾翼", "a": [],
            "d": item.get("legendText") or item.get("trait") or "",
            "c": "尾翼 · 独立部位（固定史诗；1.2.1 起可强化至 +20、不产生随机词条、0 个符文孔）；装备工坊 → 尾翼",
            "statsText": _stats_text(item.get("baseStats")), "trait": item.get("trait") or "",
            "legendText": item.get("legendText") or "", "crests": item.get("crests") or [], "section": "wing",
        })
    groups.append(wings)
    # 7. Thralls (10 ordinary kinds + 1.2.1 boss kinds + 26 runes)
    thralls = catalog.get("thralls") or {}
    def _range_text(pair, suffix=""):
        pair = pair or [0, 0]
        def one(v):
            v = float(v)
            return str(int(v)) if v.is_integer() else ("%.2f" % v).rstrip("0").rstrip(".")
        return one(pair[0]) + "–" + one(pair[-1]) + suffix
    thrall_grades = thralls.get("grades") or []
    thrall_grade_stats = []
    for grade in thrall_grades:
        thrall_grade_stats.append(
            (grade.get("name") or str(grade.get("id"))) + "：攻击 " + _range_text(grade.get("atk"), "%") +
            " · 攻速 " + _range_text(grade.get("speed")) + " · 成长 " + _range_text(grade.get("growth")) +
            " · 孔位 " + str(grade.get("sockets", "—"))
        )
    if thrall_grades:
        thrall_atk = [x for g in thrall_grades for x in (g.get("atk") or [])]
        thrall_speed = [x for g in thrall_grades for x in (g.get("speed") or [])]
        thrall_growth = [x for g in thrall_grades for x in (g.get("growth") or [])]
        thrall_sockets = [g.get("sockets") for g in thrall_grades if g.get("sockets") is not None]
        thrall_stats = ("基础属性随阶位随机（" + str(thrall_grades[0].get("name", "一阶")) + "–" +
                        str(thrall_grades[-1].get("name", "五阶")) + "）：攻击 " + _range_text([min(thrall_atk), max(thrall_atk)], "%") +
                        " · 攻速 " + _range_text([min(thrall_speed), max(thrall_speed)]) +
                        " · 成长 " + _range_text([min(thrall_growth), max(thrall_growth)]) +
                        " · 孔位 " + (str(min(thrall_sockets)) + "–" + str(max(thrall_sockets)) if thrall_sockets else "—"))
    else:
        thrall_stats = "—"
    thrall_rows = []
    for item in thralls.get("kinds") or []:
        thrall_rows.append({
            "k": "pet:" + str(item.get("id")), "n": item.get("name") or item.get("id"),
            "g": "魔仆", "type": item.get("moveName") or "契约魔仆", "a": [],
            "d": (item.get("moveName") or "") + "：" + (item.get("moveDesc") or ""),
            "c": "魔仆 · 灾厄魔仆；工坊「魔仆」页可编辑等级/强度/秉性/符文",
            "moveName": item.get("moveName") or "", "moveDesc": item.get("moveDesc") or "",
            "statsText": thrall_stats, "gradeStats": list(thrall_grade_stats),
            "section": "pet",
        })
    thrall_rules = thralls.get("rules") or {}
    boss_grade = int(thrall_rules.get("bossGrade", 3) or 3)
    boss_grade_name = next(
        (g.get("name") for g in thrall_grades if int(g.get("id", -1)) == boss_grade), "四阶"
    )
    boss_every = thrall_rules.get("bossEverySeconds", 10.0)
    for item in thralls.get("bossKinds") or []:
        thrall_rows.append({
            "k": "pet:" + str(item.get("id")), "n": item.get("name") or item.get("id"),
            "g": "首领魔仆", "type": item.get("moveName") or "首领绝招", "a": [],
            "d": "首领魔仆 · 天生绝招「" + (item.get("moveName") or "") + "」：" + (item.get("moveDesc") or ""),
            "c": "首领魔仆 · " + boss_grade_name + "起可鉴定（10% 概率落入首领池）；" + boss_grade_name + "起每 " +
                 ("%g" % float(boss_every)) + " 秒自动施放，不占魔仆符文孔。",
            "moveName": item.get("moveName") or "", "moveDesc": item.get("moveDesc") or "",
            "statsText": thrall_stats, "gradeStats": list(thrall_grade_stats),
            "section": "pet", "isBoss": True,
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
    # 8. Etching Board (415 nodes)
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
            "c": "刻纹盘 · 价格 " + str(item.get("price", 0)) + " 碎片 · " + str(item.get("points", 0)) + " 点" +
                 ((" · 门槛 " + str(item.get("gate"))) if item.get("gate") else "") +
                 (" · 最高 40 级；20 级后每级半收益" if item.get("kind") == "endless" else ""),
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
    # 10. Normal base equipment (85) and 11. material variants (510)
    slot_label = {"weapon": "武器", "head": "头盔", "body": "护甲", "boots": "靴子"}
    material_label = {"bronze": "青铜", "blackiron": "黑铁", "bone": "兽骨",
                      "obsidian": "黑曜石", "meteor": "陨铁", "gilded": "鎏金"}
    normal_rows, variant_rows = [], []
    for key, item in (catalog.get("items") or {}).items():
        if item.get("legend"):
            continue
        is_variant = bool(item.get("material"))
        mat = material_label.get(item.get("material"), item.get("material") or "")
        row = {
            "k": key, "n": item.get("n") or key,
            "g": item.get("slotName") or slot_label.get(item.get("slot"), item.get("slot") or ""),
            "type": ("材质变体 · " + mat) if is_variant else "普通底材",
            "a": [item.get("kindName") or ""] if item.get("kindName") else [],
            "statsText": _stats_text(item.get("baseStats")),
            "trait": item.get("trait") or "",
            "section": "variant" if is_variant else "normal",
        }
        book = (catalog.get("weaponBook") or {}).get(item.get("kind") or "")
        if book:
            row["weaponBook"] = book
        if is_variant:
            base_key = item.get("of") or key
            base_name = ((catalog.get("items") or {}).get(base_key) or {}).get("n") or base_key
            row["d"] = "材质变体：高塔 base_ok 排除；高塔转换时按 base_of 还原为「" + base_name + "」"
            row["c"] = "材质变体 · 不是高塔自然底材 · catalog.items.of=" + base_key
            variant_rows.append(row)
        else:
            row["d"] = "高塔普通随机 / 掉落池底材"
            row["c"] = "普通装备 · 高塔普通随机 / 掉落池 · 装备工坊"
            normal_rows.append(row)
    slot_order = {"武器": 0, "头盔": 1, "护甲": 2, "靴子": 3}
    normal_rows.sort(key=lambda r: (slot_order.get(r["g"], 9), r["n"]))
    variant_rows.sort(key=lambda r: (slot_order.get(r["g"], 9), r["n"]))
    groups.append(normal_rows)
    groups.append(variant_rows)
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
branch_names = catalog.get("branchNames") or {}
branch_crests = catalog.get("branchCrests") or {}
for row in fresh["groups"][0]:
    meta = (catalog.get("runes") or {}).get(row.get("k")) or {}
    branch = str(meta.get("branch") or "")
    row["branch"] = branch
    row["branchName"] = meta.get("branchName") or branch_names.get(branch, "")
    row["branchCrest"] = meta.get("branchCrest") or branch_crests.get(branch, "")
gear_by_key = {}
for bucket in ("items", "artifacts", "wings"):
    for key, item in (catalog.get(bucket) or {}).items():
        gear_by_key[key] = item
for row in fresh["groups"][1]:
    stat_item = gear_by_key.get(row.get("k")) or {}
    row["statsText"] = _stats_text(stat_item.get("baseStats"))
codex_extra = _load_codex_extra_groups()
guide_groups = fresh["groups"] + _extra_guide_groups(catalog) + [rows for _label, rows in codex_extra]
s = s.replace(raw, json.dumps(guide_groups, ensure_ascii=False, separators=(",", ":")))
if codex_extra:
    base_labels = ['符文', '传说装备', '武器解锁', '组合共鸣', '纹章', '神器', '尾翼', '魔仆', '刻纹盘', '套装', '普通装备', '材质变体']
    labels = base_labels + [label for label, _rows in codex_extra]
    label_start = s.index("labels=[")
    label_end = s.index("]", label_start) + 1
    s = s[:label_start] + "labels=" + json.dumps(labels, ensure_ascii=False) + s[label_end:]
s = s.replace("1.1.2", version)
s = s.replace("依据 " + version + " 正式版", "依据 '+gameVersion+' 正式版")
s = s.replace("let tab=0", "let gameVersion='" + version + "';let tab=0")
ext_js = ""
if P("workbench-ext.js").is_file():
    # Optional local extension. Public source sync does not copy this file and
    # the public release workflow deletes it before building, so public builds
    # simply have no fgAfterShop*/fgNativeSaveResponse target.
    ext_js = P("workbench-ext.js").read_text(encoding="utf-8") + "\n"
s = s.replace(
    "function refreshCombos",
    P("web.js").read_text(encoding="utf-8") + "\n" +
    P("perfect-core.js").read_text(encoding="utf-8") + "\n" +
    P("perfect-presets.js").read_text(encoding="utf-8") + "\n" +
    P("perfect-ui.js").read_text(encoding="utf-8") + "\n" +
    ext_js +
    P("workshop.js").read_text(encoding="utf-8") + "\n" +
    P("workshop-extras.js").read_text(encoding="utf-8") + "\n" +
    P("bd-editor.js").read_text(encoding="utf-8") + "\n" +
    P("bd-extra-status.js").read_text(encoding="utf-8") + "\n" +
    P("save-extra.js").read_text(encoding="utf-8") + "\n" +
    P("evolution-editor.js").read_text(encoding="utf-8") + "\nfunction refreshCombos",
)
s = s.replace("source='2026-12-14 存档快照'", "source='" + version + " 存档快照'")
import sys
out = P(sys.argv[1]) if len(sys.argv) > 1 else P("../../outputs/ForgeGuide.html")
out.parent.mkdir(parents=True, exist_ok=True)
with out.open("w", encoding="utf-8", newline="\n") as handle:
    handle.write(s)
print("wrote", out, len(s))
