#!/usr/bin/env python3
"""Extra codex groups for the 1.2.0 guide gaps.

Public API
----------
``extra_codex_groups(catalog, fresh=None)`` returns ``[[label, rows], ...]``.

* ``catalog``: parsed ``work/update/sync/spire_catalog.json``.
* ``fresh``: parsed ``work/update/fresh.json``.  These groups are driven by the
  catalog plus the static 1.2.0 throne/charm reference below, so ``fresh`` is
  accepted for parity with build_html and may be ``None``.

Rows use the same guide-row shape as ``build_html._extra_guide_groups`` and the
rows in ``before.html``: ``k, n, g, type, a, d, c`` plus the optional
``statsText, trait, legendText, crests, effects, tiers, section`` (this module
uses all except ``effects`` / ``tiers``).

The one group that does not come from the catalog is 「王座与护符」:
``spire_catalog.json`` and ``fresh.json`` contain no throne or charm records
(``[charms] open`` is only a save field).  Its field rows are built from the
in-repo 1.2.0 sources instead of pretending to be catalog data: save_engine.py
validation, the workshop 「王座」 page, and the 12-name ``SHOP_CHARMS`` list.
No charm effect text is invented; the rows say explicitly that catalog/fresh
carry no descriptions.  The group is included whenever catalog or fresh
declares a version string, and skipped for an empty/partial catalog.

Callers must keep the returned labels in the same order as the returned
groups.  Labels are unique and do not collide with the existing 10 guide labels.
"""
from __future__ import annotations

from typing import Any, Dict, List, Optional, Tuple

Row = Dict[str, Any]
Group = List[Any]


# ---------------------------------------------------------------------------
# Formatting helpers
# ---------------------------------------------------------------------------


def _dict(value: Any) -> Dict[str, Any]:
    return value if isinstance(value, dict) else {}


def _list(value: Any) -> List[Any]:
    return value if isinstance(value, list) else []


def _text(value: Any) -> str:
    return value.strip() if isinstance(value, str) else ""


def _num(value: Any) -> str:
    """Format a catalog number without trailing ``.0`` / float noise."""
    if value is None:
        return "—"
    if isinstance(value, bool):
        return "是" if value else "否"
    if isinstance(value, int):
        return str(value)
    if isinstance(value, float):
        if value.is_integer():
            return str(int(value))
        return ("%.6f" % value).rstrip("0").rstrip(".")
    return str(value)


def _pct(value: Any) -> str:
    if isinstance(value, (int, float)) and not isinstance(value, bool):
        return _num(round(value * 100, 2)) + "%"
    return "—"


def _span(values: Any) -> str:
    seq = _list(values)
    if not seq:
        return "—"
    if len(seq) == 1:
        return _num(seq[0])
    return _num(seq[0]) + "–" + _num(seq[-1])


def _spread_text(values: Any) -> str:
    """Format the shop spread [0.8, 1.0] as ``0.8–1.0`` (one decimal)."""
    seq = _list(values)
    if not seq:
        return "—"
    if len(seq) == 1:
        return _num(seq[0])
    first, last = seq[0], seq[-1]

    def one(v: Any) -> str:
        return ("%.1f" % v) if isinstance(v, float) else _num(v)

    return one(first) + "–" + one(last)


def _str_list(value: Any) -> List[str]:
    return [str(x) for x in _list(value) if isinstance(x, (str, int, float)) and str(x) != ""]


_STAT_NAMES = {
    "damage": "伤害",
    "attack_speed": "攻速",
    "reach": "攻击距离",
    "projectile_speed": "弹速",
    "crit_chance": "暴击率",
    "crit_damage": "暴击伤害",
    "crit": "暴击",
    "life": "生命",
    "health": "生命",
    "max_hp": "生命",
    "armor": "护甲",
    "move_speed": "移速",
    "dash_cooldown": "闪避冷却",
    "gold_find": "金币获取",
    "damage_taken": "受到伤害",
    "pierce": "穿透",
    "luck": "幸运",
    "damage_pct": "伤害",
    "def_pct": "防御",
}


def _stats_text(stats: Any) -> str:
    parts: List[str] = []
    for key, value in _dict(stats).items():
        label = _STAT_NAMES.get(key, key)
        if isinstance(value, (int, float)) and not isinstance(value, bool):
            parts.append(label + " " + _num(value))
        elif _text(value):
            parts.append(label + " " + _text(value))
    return " · ".join(parts) or "—"


def _row(
    k: str,
    n: str,
    g: str,
    row_type: str,
    d: str,
    c: str,
    section: str,
    **extra: Any,
) -> Row:
    row: Row = {"k": k, "n": n, "g": g, "type": row_type, "a": [], "d": d, "c": c}
    row.update(extra)
    row["section"] = section
    return row


# ---------------------------------------------------------------------------
# 1. gearExtras.molds (legacy slot molds) + gearExtras.casts.grades (1.2.0)
# ---------------------------------------------------------------------------

_MOLD_SLOT_FALLBACK = {"weapon": "武器", "head": "头盔", "body": "护甲", "boots": "靴子"}


def _tier_sort_key(raw: Any) -> int:
    try:
        return int(raw)
    except (TypeError, ValueError):
        return 10 ** 6


def _mold_and_grade_rows(catalog: Dict[str, Any]) -> List[Row]:
    extras = _dict(catalog.get("gearExtras"))
    molds = _dict(extras.get("molds"))
    tiers = _dict(molds.get("tiers"))
    spire = _dict(catalog.get("spire"))
    slot_names = _dict(spire.get("slotNames"))
    slot_keys = [str(k) for k in _list(molds.get("keys"))]
    slots = [slot_names.get(k) or _MOLD_SLOT_FALLBACK.get(k) or k for k in slot_keys]
    rows: List[Row] = []
    for raw_tier in sorted(tiers, key=_tier_sort_key):
        item = _dict(tiers[raw_tier])
        if not item:
            continue
        tier = item.get("tier", raw_tier)
        scale = item.get("scale")
        cost = item.get("craftCost")
        salvage = item.get("salvage")
        min_floor = item.get("minFloorForDrop")
        fuse_floor = item.get("fuseNeedsBestFloor")
        d_parts: List[str] = []
        s_parts: List[str] = []
        if scale is not None:
            d_parts.append("词条数值倍率 ×" + _num(scale))
            s_parts.append("倍率 ×" + _num(scale))
        if cost is not None:
            d_parts.append("打造费用 " + _num(cost) + " 碎片")
            s_parts.append("打造 " + _num(cost) + " 碎片")
        if salvage is not None:
            d_parts.append("回收 " + _num(salvage) + " 碎片")
            s_parts.append("回收 " + _num(salvage) + " 碎片")
        if min_floor is not None:
            d_parts.append("第 " + _num(min_floor) + " 层起可掉落")
            s_parts.append("掉落层 ≥" + _num(min_floor))
        if fuse_floor is not None:
            d_parts.append("合成需最佳模具达到第 " + _num(fuse_floor) + " 层")
            s_parts.append("合成最佳层 ≥" + _num(fuse_floor))
        if slots:
            d_parts.append("适用槽位：" + " / ".join(slots))
        c = "旧版槽位模具 · gearExtras.molds.tiers（spire.molds 的 <slot>:<tier>，tier≥2）"
        meta: List[str] = []
        if slot_keys:
            meta.append("keys=" + "/".join(slot_keys))
        if molds.get("plain") is not None:
            meta.append("plain=" + _num(molds["plain"]))
        if molds.get("fuseCount") is not None:
            meta.append("fuseCount=" + _num(molds["fuseCount"]))
        if meta:
            c += "；" + "、".join(meta)
        c += "；1.2.0 已停用（SpireMolds.ON=false），仅旧档兼容与「养成」材料编辑"
        rows.append(
            _row(
                k="mold:tier:" + _num(tier),
                n=_text(item.get("n")) or ("模具 " + _num(tier)),
                g="旧版槽位模具",
                row_type="1.1.6 已停用",
                d="；".join(d_parts) + ("。" if d_parts else ""),
                c=c,
                section="mold",
                statsText=" · ".join(s_parts) or "—",
            )
        )

    casts = _dict(extras.get("casts"))
    grades = _dict(casts.get("grades"))
    relics = _dict(casts.get("relics"))
    bits = _dict(casts.get("bits"))
    total_keys = len(grades) + len(relics) + len(bits)
    for gid, raw in grades.items():
        item = _dict(raw)
        if not item:
            continue
        effect = _text(item.get("effect"))
        d = effect or "catalog 未提供品质保底说明。"
        if not d.endswith("。"):
            d += "。"
        c_parts = ["1.2.0 铸材 · gearExtras.casts.grades（" + str(gid) + "）"]
        if item.get("floor") is not None:
            c_parts.append("floor=" + _num(item["floor"]))
        if item.get("slots") is not None:
            c_parts.append("slots=" + str(item["slots"]))
        if total_keys:
            c_parts.append(
                "合法 cast key 共 " + str(total_keys) + " 个（"
                + str(len(grades)) + " 品质 + " + str(len(relics)) + " 宝具模具 + "
                + str(len(bits)) + " 宝具残片）"
            )
        rows.append(
            _row(
                k="cast:grade:" + str(gid),
                n=_text(item.get("n")) or str(gid),
                g="1.2.0 品质模具",
                row_type="品质保底",
                d=d,
                c=" · ".join(c_parts),
                section="castGrade",
            )
        )
    return rows


# ---------------------------------------------------------------------------
# 2. gearExtras.casts.relics / gearExtras.casts.bits (enriched from artifacts)
# ---------------------------------------------------------------------------


def _artifact_cast_rows(catalog: Dict[str, Any], kind: str) -> List[Row]:
    extras = _dict(catalog.get("gearExtras"))
    casts = _dict(extras.get("casts"))
    source = _dict(casts.get("relics" if kind == "relic" else "bits"))
    artifacts = _dict(catalog.get("artifacts"))
    rows: List[Row] = []
    for key, raw in source.items():
        item = _dict(raw)
        if not item:
            continue
        artifact_id = _text(item.get("artifact"))
        artifact = _dict(artifacts.get(artifact_id))
        artifact_name = _text(artifact.get("n")) or artifact_id or "目标神器"
        trait = _text(artifact.get("trait"))
        legend = _text(artifact.get("legendText"))
        base_stats = _dict(artifact.get("baseStats"))
        stats_text = _stats_text(base_stats) if base_stats else "—"
        effect = _text(item.get("effect"))
        trait_note = "（" + trait + "）" if trait else ""
        if kind == "relic":
            n = _text(item.get("n")) or ("神器模具：" + artifact_name)
            d = "；".join(
                x for x in (effect.rstrip("。"), "目标宝具：" + artifact_name + trait_note) if x
            ) + "。"
            c_parts = [
                "1.2.0 宝具模具 · gearExtras.casts.relics（" + str(key) + "）",
                "必出神器 " + artifact_id + "（" + artifact_name + "）",
            ]
            if artifact.get("inMoldArtifactPool") is True:
                c_parts.append("宝具池 inMoldArtifactPool=true")
            rows.append(
                _row(
                    k=str(key),
                    n=n,
                    g="宝具模具",
                    row_type="神器模具",
                    d=d,
                    c=" · ".join(c_parts),
                    section="relic",
                    statsText=("目标神器 " + artifact_name + "：" + stats_text) if base_stats else "—",
                    trait=trait,
                    legendText=legend,
                    crests=_str_list(artifact.get("crests")),
                )
            )
        else:
            n = _text(item.get("n")) or ("神器模具残片：" + artifact_name)
            d = "；".join(
                x for x in (effect.rstrip("。"), "对应宝具：" + artifact_name + trait_note) if x
            ) + "。"
            merge = casts.get("bitMerge")
            c_parts = [
                "1.2.0 宝具残片 · gearExtras.casts.bits（" + str(key) + "）",
                "对应神器 " + artifact_id,
            ]
            if merge is not None:
                c_parts.append(
                    "bitMerge=" + _num(merge) + "（" + _num(merge) + " 个残片合成 1 个对应神器模具）"
                )
            c_parts.append("残片不能直接锻造")
            rows.append(
                _row(
                    k=str(key),
                    n=n,
                    g="宝具残片",
                    row_type="神器模具残片",
                    d=d,
                    c=" · ".join(c_parts),
                    section="bit",
                    statsText=("对应神器 " + artifact_name + "：" + stats_text) if base_stats else "—",
                    trait=trait,
                    legendText=legend,
                    crests=_str_list(artifact.get("crests")),
                )
            )
    return rows


# ---------------------------------------------------------------------------
# 3. characters + looksCatalog (outfits / skins / decor)
# ---------------------------------------------------------------------------

_KIND_LABELS = {
    "official": "官方角色",
    "reward": "奖励角色",
    "shelved": "旧版/隐藏角色",
    "supporter": "支持者权益",
    "code": "兑换码",
}
_SKIN_GROUP_NAMES = {"blade": "长刀", "dagger": "短刀", "staff": "法杖"}


def _look_unlock(item: Dict[str, Any]) -> str:
    if item.get("free"):
        return "默认拥有（免费）"
    if _text(item.get("featName")):
        feat_id = _text(item.get("feat"))
        return "解锁成就：" + _text(item.get("featName")) + ("（" + feat_id + "）" if feat_id else "")
    if _text(item.get("feat")):
        return "解锁成就：" + _text(item.get("feat"))
    if item.get("cost") is not None:
        return "余烬购买：" + _num(item.get("cost")) + " 余烬"
    return "解锁条件未收录"


def _character_rows(catalog: Dict[str, Any]) -> List[Row]:
    characters = _dict(catalog.get("characters"))
    looks = _dict(catalog.get("looksCatalog"))
    # Map character weapon kind ids (bow/staff/...) to the catalog's Chinese
    # kind names so statsText reads "本命武器：弓" instead of "本命武器：bow".
    weapon_labels: Dict[str, str] = {}
    for item in _dict(catalog.get("items")).values():
        entry = _dict(item)
        kind_id = _text(entry.get("kind"))
        kind_name = _text(entry.get("kindName"))
        if kind_id and kind_name and kind_id not in weapon_labels:
            weapon_labels[kind_id] = kind_name
    look_characters = [
        x for x in _list(looks.get("characters")) if isinstance(x, dict) and x.get("id")
    ]
    look_by_id = {str(x["id"]): x for x in look_characters}
    order: List[str] = []
    for cid in _list(catalog.get("characterOrder")):
        if isinstance(cid, str) and cid not in order:
            order.append(cid)
    for cid in look_by_id:
        if cid not in order:
            order.append(cid)
    for cid in characters:
        if isinstance(cid, str) and cid not in order:
            order.append(cid)

    rows: List[Row] = []
    for cid in order:
        info = _dict(characters.get(cid))
        look = _dict(look_by_id.get(cid))
        if not info and not look:
            continue
        name = _text(info.get("n")) or _text(look.get("name")) or cid
        kind = _text(look.get("kind")) or ("official" if info.get("official") else "")
        kind_label = _KIND_LABELS.get(kind, kind or "角色")
        if look.get("open") is True:
            unlock = "默认开放"
        elif kind == "supporter":
            unlock = "支持者权益（Steam 支持者 DLC；存档编辑不能伪造）"
        else:
            unlock = _text(look.get("label")) or kind_label
        if _text(look.get("unlock")):
            unlock += "（unlock=" + _text(look.get("unlock")) + "）"

        passive_text = _text(info.get("passiveText"))
        crest_text = _text(info.get("crestText"))
        native_text = _text(info.get("nativeText"))
        crest = _text(info.get("crest"))
        weapon = _text(info.get("weapon"))

        d_parts: List[str] = []
        if passive_text:
            d_parts.append("被动：" + passive_text.rstrip("。"))
        else:
            raw_passive = _dict(info.get("passive"))
            raw_parts: List[str] = []
            for pk, pv in raw_passive.items():
                if pk in ("crest", "weapon"):
                    continue
                if pv in (None, "", 0, 0.0, False):
                    continue
                raw_parts.append(str(pk) + "=" + _num(pv))
            if raw_parts:
                d_parts.append("被动（catalog 无文本，字段原值）：" + "、".join(raw_parts))
            elif info:
                d_parts.append("被动：catalog 未提供说明")
        if crest_text:
            d_parts.append(crest_text.rstrip("。"))
        if native_text:
            d_parts.append(native_text.rstrip("。"))
        d_parts.append("解锁：" + unlock)
        d = "；".join(d_parts) + "。"

        weapon_display = weapon_labels.get(weapon) or weapon or "无"
        if info.get("nativeDamage") is not None:
            stats = "本命武器：" + weapon_display + " · 本命伤害 ×" + _num(info.get("nativeDamage"))
        else:
            stats = "本命武器：" + weapon_display
        rows.append(
            _row(
                k="char:" + cid,
                n=name,
                g="角色",
                row_type=kind_label,
                d=d,
                c="角色 · " + unlock + " · [feats] looks.characters、catalog.characters（" + cid + "）",
                section="character",
                statsText=stats,
                trait=crest_text,
                legendText=passive_text,
                crests=[crest] if crest else [],
            )
        )
    return rows


def _look_rows(catalog: Dict[str, Any]) -> List[Row]:
    looks = _dict(catalog.get("looksCatalog"))
    items = _dict(catalog.get("items"))
    rows: List[Row] = []
    for raw in _list(looks.get("outfits")):
        item = _dict(raw)
        oid = _text(item.get("id"))
        if not oid:
            continue
        unlock = _look_unlock(item)
        rows.append(
            _row(
                k="outfit:" + oid,
                n=_text(item.get("name")) or oid,
                g="服装",
                row_type="外套",
                d=unlock + "。",
                c="角色服装 · [feats] looks.outfit / owned；looksCatalog.outfits（id=" + oid + "）",
                section="outfit",
                legendText=unlock,
            )
        )
    for raw in _list(looks.get("skins")):
        item = _dict(raw)
        sid = _text(item.get("id"))
        if not sid:
            continue
        group = _text(item.get("group"))
        group_name = _SKIN_GROUP_NAMES.get(group, group or "武器")
        weapon_names: List[str] = []
        for wid in _list(item.get("items")):
            wname = _text(_dict(items.get(str(wid))).get("n")) or str(wid)
            if wname:
                weapon_names.append(wname)
        apply_text = "适用武器：" + "、".join(weapon_names) if weapon_names else ""
        unlock = _look_unlock(item)
        d = "；".join(x for x in (apply_text, unlock) if x) + "。"
        rows.append(
            _row(
                k="skin:" + sid,
                n=_text(item.get("name")) or sid,
                g="武器皮肤",
                row_type=group_name + "皮肤",
                d=d,
                c="武器皮肤 · 分组 " + (group or "—") + "（" + group_name + "）· [feats] looks.skins；looksCatalog.skins（id=" + sid + "）",
                section="skin",
                trait=apply_text,
                legendText=unlock,
            )
        )
    for raw in _list(looks.get("decor")):
        item = _dict(raw)
        did = _text(item.get("id"))
        if not did:
            continue
        unlock = _look_unlock(item)
        rows.append(
            _row(
                k="decor:" + did,
                n=_text(item.get("name")) or did,
                g="据点装饰",
                row_type="装饰",
                d=unlock + "；可同时摆放多个。",
                c="据点装饰 · [feats] looks.decor / owned；looksCatalog.decor（id=" + did + "）",
                section="decor",
                legendText=unlock,
            )
        )
    return rows


# ---------------------------------------------------------------------------
# 4. 王座与护符 — catalog/fresh carry NO such records; see module docstring.
# ---------------------------------------------------------------------------

# 12 ids from save_engine.py::_validate_charms_open (and [charms] open in the
# 1.2.0 save).  Chinese names from work/update/workshop-extras.js SHOP_CHARMS.
# catalog/fresh contain no charm descriptions or numeric values, so the rows
# below deliberately do not invent any.
_CHARM_NAMES: Tuple[Tuple[str, str], ...] = (
    ("candle", "倒悬烛台"),
    ("bounty", "黑榜悬赏"),
    ("ledger", "绯红账簿"),
    ("watchdrum", "长夜更鼓"),
    ("sheath", "行刑剑鞘"),
    ("writ", "暗印借据"),
    ("aegis", "银鳞护符"),
    ("pocketwatch", "齿轮怀表"),
    ("anvil", "学徒锤坠"),
    ("gale", "逐风羽饰"),
    ("coin", "双面金币"),
    ("luckycurse", "幸运儿诅咒"),
)

_CHARM_DESC = (
    "1.2.0 所有护符 unlock=0：仅记录已发现状态（[charms] open），当前不改变战斗效果；"
    "现有 catalog/fresh 未收录护符效果说明与数值。"
)

# Fields/ranges mirror save_engine.py's throne validation and the workshop
# 「王座」 page; docs/GEARSMITH-1.2.0-Handoff.md §3.7 describes the same rules.
_THRONE_FIELDS: Tuple[Tuple[str, str, str, str], ...] = (
    (
        "open",
        "灰烬王座 · 已开放阶数（throne.open）",
        "取值范围 0–5。实际可出战阶数 throne_top = max(open, 1 if legacy.hell_cleared else 0)；1.2.0 共 5 阶。",
        "0–5 · 最多 5 阶 · throne_top = max(open, 地狱通关 ? 1 : 0)",
    ),
    (
        "on",
        "灰烬王座 · 出战开关（throne.on）",
        "bool，出战开关。开启时要求 throne_top > 0 且 throne.step ≤ throne_top；游戏会要求当前难度为地狱，工坊保存 on=true 时会同步把当前难度切到地狱（需已开放地狱）。",
        "bool · 出战需 step ≤ throne_top · 开启时切到地狱难度",
    ),
    (
        "step",
        "灰烬王座 · 当前阶数（throne.step）",
        "取值范围 1–5。出战阶数不能超过 throne_top = max(open, 1 if legacy.hell_cleared else 0)。",
        "1–5 · 不可超过 throne_top",
    ),
    (
        "best_stars",
        "灰烬王座 · 最高星数（throne.best_stars）",
        "取值范围 -1–99；-1 表示尚未通关。",
        "-1 未通关 · 0–99",
    ),
    (
        "best_step",
        "灰烬王座 · 最高通关阶数（throne.best_step）",
        "取值范围 0–5；最高通关阶数。",
        "0–5",
    ),
    (
        "trophy",
        "灰烬王座 · 奖杯（throne.trophy）",
        "奖杯字段，只读保留原值；工坊不修改、不校验其内容。",
        "只读保留原值，不编辑",
    ),
)


def _throne_and_charm_rows() -> List[Row]:
    rows: List[Row] = []
    for fid, name, desc, stats in _THRONE_FIELDS:
        rows.append(
            _row(
                k="throne:" + fid,
                n=name,
                g="灰烬王座",
                row_type="存档字段",
                d=desc,
                c=(
                    "灰烬王座 · [throne] " + fid
                    + " · 范围/校验来自 save_engine.py；机制见 docs/GEARSMITH-1.2.0-Handoff.md 与工坊「王座」页；"
                    + "catalog/fresh 未收录王座数据"
                ),
                section="throne",
                statsText=stats,
            )
        )
    for cid, name in _CHARM_NAMES:
        rows.append(
            _row(
                k="charm:" + cid,
                n=name,
                g="护符",
                row_type="仅记录",
                d=_CHARM_DESC,
                c=(
                    "护符 · [charms] open（12 个 id 之一：" + cid
                    + "）· 仅记录已发现；名称来自 workshop-extras.js SHOP_CHARMS / save_engine.py 白名单；"
                    + "catalog/fresh 未收录说明字段"
                ),
                section="charm",
            )
        )
    return rows


# ---------------------------------------------------------------------------
# 5. 魔仆 rules: tempers, grades, 20 enhance levels, and rule summaries
# ---------------------------------------------------------------------------


def _temper_rows(catalog: Dict[str, Any]) -> List[Row]:
    thralls = _dict(catalog.get("thralls"))
    tempers = [x for x in _list(thralls.get("tempers")) if isinstance(x, dict)]
    rows: List[Row] = []
    for item in tempers:
        tid = _text(item.get("id"))
        if not tid:
            continue
        desc = _text(item.get("desc"))
        stat_parts: List[str] = []
        if item.get("speedMult") is not None:
            stat_parts.append("攻速 ×" + _num(item.get("speedMult")))
        if item.get("attackMult") is not None:
            stat_parts.append("攻击 ×" + _num(item.get("attackMult")))
        stats = " · ".join(stat_parts)
        d = (desc.rstrip("。") + "。" if desc else "") + (stats if stats else "")
        if d and not d.endswith("。"):
            d += "。"
        c = (
            "魔仆秉性 · thralls[].temper（" + tid + "）· catalog.thralls.tempers（"
            + str(len(tempers)) + " 种，temperOrder）"
        )
        if _text(item.get("officialEnglish")):
            c += " · officialEnglish=" + _text(item.get("officialEnglish"))
        rows.append(
            _row(
                k="temper:" + tid,
                n=_text(item.get("name")) or tid,
                g="秉性",
                row_type="战斗倾向",
                d=d,
                c=c,
                section="temper",
                statsText=stats or "—",
            )
        )
    return rows


def _grade_rows(catalog: Dict[str, Any]) -> List[Row]:
    thralls = _dict(catalog.get("thralls"))
    grades = [x for x in _list(thralls.get("grades")) if isinstance(x, dict)]
    weight_text = "/".join(_num(x.get("odds")) for x in grades if x.get("odds") is not None)
    rows: List[Row] = []
    for item in grades:
        if item.get("id") is None:
            continue
        gid = item.get("id")
        atk = _span(item.get("atk"))
        speed = _span(item.get("speed"))
        growth = _span(item.get("growth"))
        d_parts: List[str] = []
        s_parts: List[str] = []
        if item.get("odds") is not None:
            d_parts.append("鉴定概率 " + _num(item.get("odds")) + "%")
            s_parts.append("鉴定 " + _num(item.get("odds")) + "%")
        if atk != "—":
            d_parts.append("攻击 " + atk)
            s_parts.append("攻击 " + atk)
        if speed != "—":
            d_parts.append("攻速 " + speed)
            s_parts.append("攻速 " + speed)
        if growth != "—":
            d_parts.append("成长 " + growth)
            s_parts.append("成长 " + growth)
        if item.get("sockets") is not None:
            d_parts.append("符文孔 " + _num(item.get("sockets")))
            s_parts.append("符文孔 " + _num(item.get("sockets")))
        if item.get("salvageShards") is not None:
            d_parts.append("回收 " + _num(item.get("salvageShards")) + " 碎片")
            s_parts.append("回收 " + _num(item.get("salvageShards")) + " 碎片")
        rows.append(
            _row(
                k="thrall-grade:" + _num(gid),
                n=_text(item.get("name")) or ("阶位 " + _num(gid)),
                g="阶位",
                row_type="鉴定阶位",
                d="；".join(d_parts) + "。",
                c=(
                    "魔仆阶位 · grade " + _num(gid) + "（0–4，一阶…五阶）· 鉴定权重 "
                    + (weight_text or "—") + " · catalog.thralls.grades"
                ),
                section="thrallGrade",
                statsText=" · ".join(s_parts) or "—",
            )
        )
    return rows


def _enhance_levels(catalog: Dict[str, Any]) -> List[Dict[str, Any]]:
    """Return enhance.levels; fall back to enhance.costs + rules if needed."""
    thralls = _dict(catalog.get("thralls"))
    enhance = _dict(thralls.get("enhance"))
    levels = [x for x in _list(enhance.get("levels")) if isinstance(x, dict)]
    if levels:
        return levels
    costs = _list(enhance.get("costs"))
    if not costs:
        return []
    rules = _dict(thralls.get("rules"))
    sure_level = rules.get("sureLevel")
    blaze_step = rules.get("blazeStep")
    base_odds = _list(enhance.get("baseOdds"))
    out: List[Dict[str, Any]] = []
    for idx, cost in enumerate(costs):
        to = idx + 1
        sure = None
        if isinstance(sure_level, (int, float)):
            sure = to <= int(sure_level)
        odds = None
        blaze = None
        if sure is False:
            if isinstance(sure_level, (int, float)):
                off = idx - int(sure_level)
                if 0 <= off < len(base_odds):
                    odds = base_odds[off]
                if isinstance(blaze_step, (int, float)):
                    blaze = blaze_step * (to - sure_level)
        out.append(
            {
                "from": idx,
                "to": to,
                "cost": cost,
                "baseOdds": odds,
                "sure": sure,
                "blazeNeed": blaze,
            }
        )
    return out


def _enhance_rows(catalog: Dict[str, Any]) -> List[Row]:
    thralls = _dict(catalog.get("thralls"))
    enhance = _dict(thralls.get("enhance"))
    levels = _enhance_levels(catalog)
    if not levels:
        return []
    costs = [x.get("cost") for x in levels if isinstance(x.get("cost"), (int, float))]
    total = enhance.get("totalCostToCap")
    if total is None and costs:
        total = sum(costs)
    first_from = levels[0].get("from", 0)
    last_to = levels[-1].get("to", len(levels))
    rows: List[Row] = []
    for idx, item in enumerate(levels):
        frm = item.get("from", idx)
        to = item.get("to", idx + 1)
        cost = item.get("cost")
        odds = item.get("baseOdds")
        sure = item.get("sure")
        blaze = item.get("blazeNeed")
        is_sure = bool(sure) if sure is not None else (odds == 1.0)
        head = "强化 +" + _num(frm) + " → +" + _num(to)
        if is_sure:
            d = head + "：花费 " + _num(cost) + " 碎片，必定成功。"
            stats = "花费 " + _num(cost) + " 碎片 · 成功率 100% · 炎石需求 0"
            row_type = "必定成功"
        else:
            mid = "花费 " + _num(cost) + " 碎片"
            if odds is not None:
                mid += "，基础成功率 " + _pct(odds)
            if blaze is not None:
                mid += "，炎石需求 " + _num(blaze) + " 点"
            d = head + "：" + mid + "；失败不降级，但每次尝试都消耗碎片与炎石。"
            stat_parts = ["花费 " + _num(cost) + " 碎片"]
            if odds is not None:
                stat_parts.append("基础成功率 " + _pct(odds))
            if blaze is not None:
                stat_parts.append("炎石需求 " + _num(blaze))
            stats = " · ".join(stat_parts)
            row_type = "概率强化"
        c = (
            "魔仆强化 · catalog.thralls.enhance.levels（第 " + str(idx + 1) + " / "
            + str(len(levels)) + " 档；+" + _num(first_from) + "→+" + _num(last_to)
            + "，共 " + str(len(levels)) + " 档；满级累计 " + _num(total) + " 碎片）"
        )
        rows.append(
            _row(
                k="thrall-enhance:" + _num(frm) + "-" + _num(to),
                n=head,
                g="强化费用",
                row_type=row_type,
                d=d,
                c=c,
                section="thrallEnhance",
                statsText=stats,
            )
        )
    return rows


def _thrall_rule_rows(catalog: Dict[str, Any]) -> List[Row]:
    thralls = _dict(catalog.get("thralls"))
    if not thralls:
        return []
    rules = _dict(thralls.get("rules"))
    enhance = _dict(thralls.get("enhance"))
    acquisition = _dict(thralls.get("acquisition"))
    socket = _dict(thralls.get("socket"))
    salvage = _dict(thralls.get("salvage"))
    formulas = _dict(thralls.get("formulas"))
    save = _dict(thralls.get("save"))
    runes = [x for x in _list(thralls.get("runes")) if isinstance(x, dict)]
    tempers = [x for x in _list(thralls.get("tempers")) if isinstance(x, dict)]
    kinds = [x for x in _list(thralls.get("kinds")) if isinstance(x, dict)]
    boss_kinds = [x for x in _list(thralls.get("bossKinds")) if isinstance(x, dict)]
    grades = [x for x in _list(thralls.get("grades")) if isinstance(x, dict)]
    levels = _enhance_levels(catalog)
    sockets_by_grade = [g.get("sockets") for g in grades if g.get("sockets") is not None]
    rows: List[Row] = []

    def add(rule_id: str, name: str, row_type: str, d: str, stats: str, c: str) -> None:
        rows.append(
            _row(
                k="thrall-rule:" + rule_id,
                n=name,
                g="规则",
                row_type=row_type,
                d=d,
                c=c,
                section="thrallRule",
                statsText=stats,
            )
        )

    # Shared values for the enhance rules.
    cap = rules.get("cap")
    if cap is None and levels:
        cap = levels[-1].get("to")
    sure = rules.get("sureLevel")
    if sure is None and levels:
        sure_vals = [x.get("to") for x in levels if x.get("sure")]
        if sure_vals:
            sure = max(sure_vals)
    total = enhance.get("totalCostToCap")
    if total is None and levels:
        total = sum(x.get("cost", 0) for x in levels if isinstance(x.get("cost"), (int, float)))
    odds_list = [
        x.get("baseOdds")
        for x in levels
        if isinstance(x.get("baseOdds"), (int, float)) and not x.get("sure")
    ]

    if enhance or rules:
        parts: List[str] = []
        st_parts: List[str] = []
        if cap is not None:
            parts.append("强化等级上限 +" + _num(cap))
            st_parts.append("上限 +" + _num(cap))
        if sure is not None:
            parts.append("+0→+" + _num(sure) + " 必定成功")
            st_parts.append("必成线 +" + _num(sure))
        if odds_list:
            parts.append(
                "+" + _num(sure if sure is not None else 10) + "→+" + _num(cap)
                + " 基础成功率 " + _pct(odds_list[0]) + "→" + _pct(odds_list[-1])
                + " 递减，可投入炽焰石（blaze）提升"
            )
        if total is not None:
            parts.append(
                "+" + _num(levels[0].get("from", 0) if levels else 0)
                + "→+" + _num(cap if cap is not None else 20)
                + " 满级累计花费 " + _num(total) + " 碎片"
            )
            st_parts.append("满级总花费 " + _num(total) + " 碎片")
        parts.append("失败不降级，但每次尝试都消耗碎片与投入的炽焰石；强化只加等级，不重掷 atk / speed / growth")
        add(
            "enhance",
            "魔仆强化总览（+0 → +" + _num(cap if cap is not None else 20) + "）",
            "强化",
            "；".join(parts) + "。",
            " · ".join(st_parts) or "—",
            "魔仆规则 · catalog.thralls.enhance（cap、sureLevel、totalCostToCap）、rules；每次尝试都消耗碎片与投入的炽焰石",
        )

        step = rules.get("blazeStep")
        bps = _list(rules.get("blazePoints"))
        tier_names = [str(x) for x in _list(rules.get("stoneTierNames"))]
        d_parts: List[str] = []
        if sure is not None:
            d_parts.append("下一级 ≤" + _num(sure) + " 时必定成功")
        else:
            d_parts.append("下一级 ≤10 时必定成功")
        d_parts.append(
            "下一级 >" + _num(sure if sure is not None else 10)
            + " 时：成功率 = clamp(基础成功率 + 炽焰石点数 / 炽焰石需求 × (1 − 基础成功率), 0, 1)"
        )
        if step is not None:
            d_parts.append(
                "炽焰石需求 = " + _num(step) + " × (下一级 − "
                + _num(sure if sure is not None else 10) + ")"
            )
        if bps:
            d_parts.append(
                "炽焰石点数档位 " + " / ".join(_num(x) for x in bps)
                + (("（" + " / ".join(tier_names) + "）") if tier_names else "")
            )
        d_parts.append("失败不降级，费用与炽焰石每次尝试都消耗")
        st2: List[str] = []
        if sure is not None:
            st2.append("必成线 +" + _num(sure))
        if step is not None:
            st2.append("炽焰石需求 = " + _num(step) + " × (下一级 − " + _num(sure if sure is not None else 10) + ")")
        if bps:
            st2.append("点数档位 " + " / ".join(_num(x) for x in bps))
        add(
            "enhance-odds",
            "强化成功率与炽焰石",
            "强化",
            "；".join(d_parts) + "。",
            " · ".join(st2) or "—",
            "魔仆规则 · catalog.thralls.enhance.formula / costFormula、rules.blazeStep、rules.blazePoints",
        )

    appraise = _dict(acquisition.get("appraise"))
    if appraise or rules.get("appraiseCost") is not None:
        shards = appraise.get("shards", rules.get("appraiseCost"))
        cores = appraise.get("cores")
        weights = _list(appraise.get("gradeOdds")) or [
            g.get("odds") for g in grades if g.get("odds") is not None
        ]
        level = appraise.get("level")
        parts = []
        if shards is not None and cores is not None:
            parts.append("鉴定消耗 " + _num(shards) + " 碎片 + " + _num(cores) + " 魔核")
        elif shards is not None:
            parts.append("鉴定消耗 " + _num(shards) + " 碎片")
        if kinds:
            parts.append("动物在 " + str(len(kinds)) + " 种中均匀抽取")
        if tempers:
            parts.append("秉性在 " + str(len(tempers)) + " 种中均匀抽取")
        if weights:
            parts.append("阶位按 " + "/".join(_num(x) for x in weights) + " 权重抽取")
        parts.append(
            "atk / speed / growth 在对应阶位区间内随机；初始等级 " + _num(level)
            + "、符文孔位为空；第一只魔仆自动出战"
        )
        st = ""
        if shards is not None and cores is not None:
            st = _num(shards) + " 碎片 + " + _num(cores) + " 魔核"
        if weights:
            st += (" · " if st else "") + "阶位权重 " + "/".join(_num(x) for x in weights)
        add(
            "appraise",
            "魔仆鉴定（" + _num(shards) + " 碎片 + " + _num(cores) + " 魔核）",
            "鉴定",
            "；".join(parts) + "。",
            st or "—",
            "魔仆规则 · catalog.thralls.acquisition.appraise、save.thrall_cores（鉴定消耗 1 魔核 + 60 碎片）",
        )

    core_drop = _dict(acquisition.get("coreDrop"))
    rune_drop = _dict(acquisition.get("runeDrop"))
    if core_drop or rune_drop:
        parts = []
        st_parts = []
        if core_drop:
            if core_drop.get("chance") is not None:
                parts.append("魔核：守门人宝箱 " + _pct(core_drop.get("chance")) + " 掉落")
                st_parts.append("魔核 " + _pct(core_drop.get("chance")))
            if core_drop.get("giftFloor") is not None:
                parts.append(
                    "第 " + _num(core_drop.get("giftFloor"))
                    + " 层起首次守门人宝箱必得（由 thrall_gift 记录是否已领）"
                )
                st_parts.append(str(_num(core_drop.get("giftFloor"))) + " 层首箱保底")
            extra = _list(core_drop.get("extraRuneRollsWhenCore"))
            if extra:
                parts.append(
                    "掉魔核时额外进行 " + " / ".join(_pct(x) for x in extra) + " 两次符文掉落"
                )
        if rune_drop:
            kp = rune_drop.get("keeperChance")
            mp = rune_drop.get("miniBossChance")
            if kp is not None or mp is not None:
                s = "魔仆符文：每个宝箱的守门人分支后判定"
                if kp is not None and mp is not None:
                    s += "，守门人 " + _pct(kp) + "、小首领 " + _pct(mp)
                    st_parts.append("符文 " + _pct(kp) + " / " + _pct(mp))
                elif kp is not None:
                    s += "，守门人 " + _pct(kp)
                elif mp is not None:
                    s += "，小首领 " + _pct(mp)
                parts.append(s)
        add(
            "drops",
            "魔核与魔仆符文掉落",
            "获取",
            "；".join(parts) + "。",
            " · ".join(st_parts) or "—",
            "魔仆规则 · catalog.thralls.acquisition.coreDrop / runeDrop（chance、giftFloor、extraRuneRollsWhenCore、keeperChance、miniBossChance）",
        )

    shop = _dict(acquisition.get("shop"))
    if shop:
        weights = _dict(shop.get("weights"))
        parts = []
        st_parts = []
        if shop.get("slots") is not None:
            parts.append("高塔商店有 " + _num(shop.get("slots")) + " 格")
            st_parts.append(_num(shop.get("slots")) + " 格")
        total_weight = shop.get("totalWeight")
        if total_weight is None and weights:
            try:
                total_weight = sum(v for v in weights.values() if isinstance(v, (int, float)))
            except TypeError:
                total_weight = None
        if weights.get("thrall") is not None:
            parts.append(
                "魔仆符文出现权重 " + _num(weights.get("thrall")) + "/" + _num(total_weight)
            )
            st_parts.append("权重 " + _num(weights.get("thrall")) + "/" + _num(total_weight))
        price_base = _list(shop.get("priceBase"))
        spread = _list(shop.get("spread"))
        if price_base:
            parts.append(
                "价格为对应品质基准价 " + " / ".join(_num(x) for x in price_base)
                + " × 浮动 " + (_spread_text(spread) if spread else "—")
                + " 再乘商店价格系数（SpireMarks.price_scale）"
            )
            st_parts.append("基准价 " + "/".join(_num(x) for x in price_base))
            if spread:
                st_parts.append("浮动 " + _spread_text(spread))
        if _text(shop.get("currency")):
            parts.append("用本局金币（run 内 state.gold）购买")
        if _text(shop.get("gradeRoll")):
            parts.append("品质按与掉落相同的 rune_grade(floor, dice) 规则")
        add(
            "shop",
            "高塔商店的魔仆符文",
            "获取",
            "；".join(parts) + "。",
            " · ".join(st_parts) or "—",
            "魔仆规则 · catalog.thralls.acquisition.shop（slots、weights.thrall、totalWeight、priceBase、spread、currency）",
        )

    if socket:
        base_odds = _list(socket.get("baseOdds"))
        stone_power = _dict(rules.get("stonePower"))
        tier_names = [str(x) for x in _list(rules.get("stoneTierNames"))]
        fang = _list(stone_power.get("fang"))
        scale = _list(stone_power.get("scale"))
        parts = []
        if sockets_by_grade:
            parts.append("符文孔位随阶位为 " + "/".join(_num(x) for x in sockets_by_grade) + " 个")
        if base_odds:
            parts.append("按孔位顺序基础成功率 " + " / ".join(_pct(x) for x in base_odds))
        tier_note = ("，" + "/".join(tier_names)) if tier_names else ""
        if fang:
            parts.append(
                "龙牙石（fang" + tier_note + "）分别 +" + " / +".join(_pct(x) for x in fang) + " 成功率"
            )
        if scale:
            parts.append(
                "龙鳞石（scale" + tier_note + "）失败时以 " + " / ".join(_pct(x) for x in scale)
                + " 保留符文，否则失败即摧毁"
            )
        parts.append(
            "仅未镶嵌的符文可镶嵌；每只魔仆不能带两个同 id 的符文；不限制符文/孔位类型；"
            "工坊直接写入最终镶嵌状态，不掷概率"
        )
        st_parts = []
        if base_odds:
            st_parts.append("孔位成功率 " + " / ".join(_pct(x) for x in base_odds))
        if fang:
            st_parts.append("龙牙石 +" + " / +".join(_pct(x) for x in fang))
        if scale:
            st_parts.append("龙鳞石保留 " + " / ".join(_pct(x) for x in scale))
        add(
            "sockets",
            "魔仆符文镶嵌",
            "镶嵌",
            "；".join(parts) + "。",
            " · ".join(st_parts) or "—",
            "魔仆规则 · catalog.thralls.socket（baseOdds、successFormula、keepOnFailFormula）、rules.stonePower、rules.stoneTierNames",
        )

    if salvage:
        base = _list(salvage.get("thrallBase"))
        rune_by_grade = _list(salvage.get("runeByGrade"))
        parts = []
        if base:
            parts.append(
                "魔仆分解 = 阶位基础碎片（" + "/".join(_num(x) for x in base) + "）+ 等级 × 3"
            )
        parts.append("只移除魔仆，已镶的符文保留并回到符文袋")
        if rune_by_grade:
            parts.append(
                "符文分解仅限未镶嵌时，按品质返还 " + "/".join(_num(x) for x in rune_by_grade)
                + " 碎片；已镶嵌的符文分解返回 0"
            )
        st_parts = []
        if base:
            st_parts.append("魔仆基础 " + "/".join(_num(x) for x in base) + " + 等级×3")
        if rune_by_grade:
            st_parts.append("符文 " + "/".join(_num(x) for x in rune_by_grade))
        add(
            "salvage",
            "魔仆与符文回收（分解）",
            "回收",
            "；".join(parts) + "。",
            " · ".join(st_parts) or "—",
            "魔仆规则 · catalog.thralls.salvage（thrallFormula、thrallBase、runeByGrade、rules）",
        )

    rune_grade = _dict(acquisition.get("runeGrade"))
    if rune_grade or rules.get("runeGrades") is not None or runes:
        tier_names = [str(x) for x in _list(thralls.get("runeGradeNames"))]
        legend = [x for x in runes if x.get("legendOnly")]
        nonlegend = [x for x in runes if not x.get("legendOnly")]
        parts = []
        if tier_names:
            parts.append("魔仆符文分 " + " / ".join(tier_names) + " " + str(len(tier_names)) + " 档")
        elif rules.get("runeGrades") is not None:
            parts.append("魔仆符文分 " + _num(rules.get("runeGrades")) + " 档品质")
        if runes:
            parts.append(
                "普通/稀有阶只从 " + str(len(nonlegend)) + " 枚非传说符文中抽取，传说阶从全部 "
                + str(len(runes)) + " 枚中抽取"
            )
        if legend:
            parts.append(
                "传说限定符文（"
                + "、".join(_text(x.get("name")) or str(x.get("id")) for x in legend)
                + "）读档时强制 grade=" + _num(rules.get("runeLegendGrade", 2))
            )
        if _text(rune_grade.get("formula")):
            parts.append(
                "品质随楼层提升：lift = clamp(floor/300, 0, 0.5)，先以 6% + 20%×lift 判定传说，"
                "否则再以 36% + 50%×lift 判定稀有，其余普通"
            )
        st_parts = []
        if tier_names:
            st_parts.append(str(len(tier_names)) + " 档品质")
        if runes:
            st_parts.append(str(len(nonlegend)) + " 枚非传说 / " + str(len(runes)) + " 枚全部")
        if legend:
            st_parts.append("传说限定 " + str(len(legend)) + " 枚")
        add(
            "rune-grades",
            "魔仆符文品质与传说限定",
            "符文",
            "；".join(parts) + "。",
            " · ".join(st_parts) or "—",
            "魔仆规则 · catalog.thralls.rules.runeGrades / runeLegendGrade、acquisition.runeGrade、runes[].legendOnly",
        )

    if boss_kinds:
        boss_grade = int(rules.get("bossGrade", 3) or 3)
        grade_name = next(
            (str(g.get("name")) for g in grades if g.get("id") == boss_grade),
            "四阶",
        )
        boss_share = rules.get("bossShare", 0.1)
        boss_every = rules.get("bossEverySeconds", 10.0)
        names = "、".join(str(x.get("name") or x.get("id") or "?") for x in boss_kinds)
        moves = "；".join(
            str(x.get("name") or x.get("id") or "?") + " → " + str(x.get("moveName") or "") +
            "（" + str(x.get("moveDesc") or "") + "）"
            for x in boss_kinds
        )
        add(
            "boss-familiars",
            "首领魔仆（" + str(len(boss_kinds)) + " 种）",
            "首领",
            grade_name + "起鉴定时，先以 " + _pct(boss_share) + " 概率落入首领池，再从 " + names +
            " 中抽取；首领魔仆出生至少为" + grade_name + "，不占魔仆符文孔。普通魔仆到五阶才每 9 秒放自带招；"
            "首领魔仆从" + grade_name + "起每 " + _num(boss_every) + " 秒自动施放自己的首领绝招。" + moves + "。",
            "首领池 " + str(len(boss_kinds)) + " 种 · " + grade_name + "起 " + _pct(boss_share) +
            " · 每 " + _num(boss_every) + " 秒",
            "魔仆规则 · catalog.thralls.bossKinds / bossOrder / rules.bossGrade、bossShare、bossEverySeconds",
        )

    if formulas:
        d = (
            "成长值 = growth × (等级 + 等级 × (等级 + 1) / 20)；"
            "攻击 = (atk + 成长值) × 秉性攻击倍率；"
            "每秒出手 = speed × 秉性攻速倍率；"
            "普攻伤害 = 武器伤害 × 攻击% / 100 × (1 + 盛宴%)。"
            "属性在鉴定时确定，强化只加等级，不重掷 atk / speed / growth。"
        )
        add(
            "stats",
            "魔仆属性与成长公式",
            "属性",
            d,
            "成长 = growth × (L + L(L+1)/20) · 每秒出手 = speed × 秉性倍率",
            "魔仆规则 · catalog.thralls.formulas（gain、attackPct、blowsPerSecond、normalHit、note）",
        )

    if save:
        sockets_note = ("（" + "/".join(_num(x) for x in sockets_by_grade) + "）") if sockets_by_grade else ""
        d = (
            "每只魔仆 9 个字段：uid / kind / grade / atk / speed / growth / temper / level / sockets；"
            "魔仆符文 3 个字段：uid / id / grade（0–2）；"
            "uid 在魔仆与魔仆符文之间全局唯一；"
            "sockets 长度必须等于阶位孔数" + sockets_note + "，元素为 0 或 thrall_runes 里的 uid；"
            "thrall_active 必须指向已有魔仆，无效或 0 时回退到第一只；"
            "同一只魔仆不能出现两个同 id 的符文；thrall_uid 与 spire.next_uid 是两套独立计数器。"
        )
        add(
            "save",
            "魔仆存档与携带规则",
            "存档",
            d,
            "魔仆 9 字段 · 符文 3 字段 · uid 全局唯一 · sockets 长度 = 阶位孔数",
            "魔仆规则 · catalog.thralls.save.thrallEntry / runeEntry；save_engine.py 校验",
        )
    return rows


# ---------------------------------------------------------------------------
# Public API
# ---------------------------------------------------------------------------


def extra_codex_groups(catalog: Any, fresh: Any = None) -> List[List[Any]]:
    """Return the extra 1.2.0 codex groups as ``[[label, rows], ...]``."""
    catalog = _dict(catalog)
    fresh = _dict(fresh)
    groups: List[List[Any]] = []

    def add(label: str, rows: List[Row]) -> None:
        if rows:
            groups.append([label, rows])

    add("铸模与铸材", _mold_and_grade_rows(catalog))
    add("宝具模具", _artifact_cast_rows(catalog, "relic"))
    add("宝具残片", _artifact_cast_rows(catalog, "bits"))
    add("角色与外观", _character_rows(catalog) + _look_rows(catalog))

    # The static throne/charm group only makes sense for a versioned 1.2.x
    # catalog/fresh; an empty or partial input should not grow this group.
    version = _text(catalog.get("version")) or _text(fresh.get("version"))
    if version:
        add("王座与护符", _throne_and_charm_rows())

    add("魔仆秉性与阶位", _temper_rows(catalog) + _grade_rows(catalog))
    add("魔仆强化与规则", _enhance_rows(catalog) + _thrall_rule_rows(catalog))
    return groups


if __name__ == "__main__":
    import json
    from pathlib import Path

    root = Path(__file__).resolve().parent
    with (root / "sync" / "spire_catalog.json").open(encoding="utf-8") as handle:
        cat = json.load(handle)
    with (root / "fresh.json").open(encoding="utf-8") as handle:
        fr = json.load(handle)
    total = 0
    for label, rows in extra_codex_groups(cat, fr):
        total += len(rows)
        print(label, len(rows))
    print("total", total)
