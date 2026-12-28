#!/usr/bin/python3
"""Build the guide's JSON data from a local GEARSMITH PCK.

``collect()`` is importable so the Windows shell can refresh data at runtime.
The command line form still prints the same compact JSON used by the macOS app.
"""
from __future__ import annotations

import argparse
import json
import os
import re
import struct
import sys
import tempfile
from pathlib import Path

import parse as gdc_parse
import pck
import spire_catalog
import spire_rules
import tr as guide_tr
import weapon_book

MAC_PCK = (
    Path.home()
    / "Library/Application Support/Steam/steamapps/common/GEARSMITH"
    / "GEARSMITH.app/Contents/Resources/GEARSMITH.pck"
)
KNOWN_COUNTS = {
    "1.1.4": [1248, 131, 24, 85, 46],
    "1.1.6": [1248, 131, 24, 85, 46],
    "1.2.0": [1261, 132, 24, 85, 47],
    "1.2.1": [1265, 132, 24, 85, 47],
    "1.2.2": [1265, 132, 24, 85, 47],
    "1.3.0": [1265, 136, 28, 85, 47],
    "1.3.1": [1265, 140, 28, 85, 47],
}

# Machine-generated catalogs for systems whose parser lives outside the
# compact core sync.  They are merged from the bundled snapshot so a runtime
# PCK refresh does not drop the ui's talent/thrall/extra data.
STATIC_CATALOG_KEYS = ("talents", "thralls", "gearExtras", "artifacts", "wings", "looksCatalog")


def _merge_static_catalog_extras(catalog):
    if not isinstance(catalog, dict):
        return
    candidates = []
    meipass = getattr(sys, "_MEIPASS", None)
    if meipass:
        candidates.append(Path(meipass) / "spire_catalog.json")
    candidates.append(Path(__file__).resolve().with_name("spire_catalog.json"))
    for candidate in candidates:
        if not candidate.is_file():
            continue
        try:
            base = json.loads(candidate.read_text(encoding="utf-8"))
        except Exception:
            continue
        for key in STATIC_CATALOG_KEYS:
            if key not in catalog and key in base:
                catalog[key] = base[key]
        return


def _attach_rune_choices(catalog, fresh_runes):
    """Keep the full GemCatalog pool that the workshop start picker uses.

    ``catalog.runes`` now includes all 1261 runes (the old 548-multiplier-rune
    product filter was removed for 1.2.0).  The game's ``Workshop.rune_choices``
    still excludes class/rule runes, and folders only require a GemCatalog key.
    Preserve both full key lists so save validation and the start-pick dropdown
    match the game instead of rejecting legitimate multiplier runes.
    """
    if not isinstance(catalog, dict):
        return
    runes = catalog.get("runes") or {}
    all_keys = []
    choices = []
    for entry in (fresh_runes or []):
        if not isinstance(entry, dict):
            continue
        key = entry.get("k")
        if not isinstance(key, str) or not key:
            continue
        all_keys.append(key)
        info = runes.get(key)
        if info is not None and info.get("type") in ("class", "rule"):
            continue
        choices.append({"k": key, "n": entry.get("n") or key, "g": entry.get("g") or ""})
    catalog["allRuneKeys"] = all_keys
    catalog["startRunes"] = choices


def _attach_rune_branches(catalog, fresh_runes):
    """Mirror GemCatalog.branch() into the five-group guide payload.

    The handbook renders ``fresh.groups[0]`` directly, while the workshop uses
    ``catalog.runes``.  Keeping the same branch id/name on both lets every
    single-rune card explain which crest branch the rune contributes to.
    """
    runes = (catalog or {}).get("runes") or {}
    names = (catalog or {}).get("branchNames") or {}
    crests = (catalog or {}).get("branchCrests") or {}
    for row in fresh_runes or []:
        meta = runes.get(row.get("k")) or {}
        branch = str(meta.get("branch") or "")
        row["branch"] = branch
        row["branchName"] = meta.get("branchName") or names.get(branch, "")
        row["branchCrest"] = meta.get("branchCrest") or crests.get(branch, "")


def default_pck_path():
    override = os.environ.get("GEARSMITH_PCK")
    if override:
        return Path(override)
    if sys.platform == "darwin":
        return MAC_PCK
    raise RuntimeError("无法确定游戏 PCK 路径；请用 --pck 或环境变量 GEARSMITH_PCK 指定")


def collect(pck_path=None, backend="auto", node_path=None, include_catalog=True):
    src = Path(pck_path) if pck_path else default_pck_path()
    if not src.is_file():
        raise FileNotFoundError("游戏数据包不存在: %s" % src)
    stamp = src.stat().st_mtime_ns
    with tempfile.TemporaryDirectory() as tempdir:
        work = Path(tempdir)
        pck.extract_runtime(src, work, backend=backend, node_path=node_path)
        version = re.match(
            rb"\d+\.\d+\.\d+",
            (work / "project.binary").read_bytes().split(b"application/config/version")[1][12:],
        )[0].decode()
        parsed = {}
        for name in (
            "crest_catalog",
            "character_passives",
            "characters",
            "gem_catalog",
            "forge_build",
            "hidden_weapons",
            "item_catalog",
            "weapon_lines",
            "meta_progress",
            "gem_engine",
            "weapon_book",
        ):
            parsed[name] = gdc_parse.parse_bytes((work / (name + ".gdc")).read_bytes())

        translate = guide_tr.make_translator(str(work / "strings.zh.translation"))

        def t(k):
            s = translate(k.upper()).rstrip("\0")
            return s if s != "[compressed]" else ""

        def num(x):
            n = float(x)
            if n > 1000000:
                n = struct.unpack("<f", struct.pack("<I", int(n)))[0]
            return "%g" % round(n, 2)

        def name(k):
            return t("item_" + k) or k

        def kind(k):
            return t("kind_" + k) or k

        def field(s, k):
            m = re.search("'" + k + "' 84 '([^']+)'", s)
            return m[1] if m else ""

        def cond(s):
            m = re.search("'codex' 84 75 '(\\w+)' 84 (\\d+|'.+?')", s)
            if not m:
                return ""
            a, v = m.groups()
            if a == "start":
                return "初始掉落池"
            if a == "tier":
                return "通关「" + ["学徒", "熟手", "老手", "噩梦", "地狱"][int(v)] + "」或更高难度"
            if a == "achievement":
                return "达成击杀 25 名精英的成就"
            return "击败" + t("biome_" + ["CELLAR", "FOREST", "PIT", "DESERT", "ARENA"][int(v)]) + "首领，或任意难度通关一次"

        def tags(s):
            m = re.search("'crests' 84 73 (.*?) 74", s)
            return (
                [t("crest_" + v).replace("纹章", "") or v for v in re.findall("'(\\w+)'", m[1])]
                if m
                else []
            )

        gems = parsed["gem_catalog"].splitlines()
        meta = parsed["meta_progress"]
        lines = parsed["weapon_lines"].splitlines()
        hidden = parsed["hidden_weapons"]
        items = parsed["item_catalog"].splitlines()
        crest_text = parsed["crest_catalog"]

        D = [[], [], []]
        for s in gems:
            m = re.match(
                r"\d+ '(\w+)' 84 75 'type' 84 '(\w+)'.*?'values' 84 73 (.*?) 74", s
            )
            if not m:
                continue
            k, typ, v = m.groups()
            D[0].append(
                dict(
                    k=k,
                    n=t("gem_" + k),
                    g=t("gem_type_" + typ),
                    v=[num(x) for x in v.split(" 79 ")],
                    d=t("gem_" + k + "_desc"),
                    c=cond(s),
                    a=tags(s),
                )
            )
        req = {
            k: (a, int(v))
            for k, a, v in re.findall("'(\\w+)' 84 75 '(runs|hard_runs)' 84 (\\d+)", meta)
        }
        L = {}
        for s in lines:
            if "'kind' 84 '" in s and "'advanced' 84 " in s:
                k = field(s, "kind")
                base = field(s, "base")
                adv = field(s, "advanced")
            elif re.match(r"\d+ 'legends' 84 73", s):
                if k == "horn":
                    continue
                a, v = req.get(k, ("runs", 0))
                c = (
                    "初始开放"
                    if not v
                    else ("熟手及以上难度累计出征 " if a == "hard_runs" else "累计出征 ")
                    + str(v)
                    + " 局"
                )
                ids = re.findall("'(\\w+)'", s)[1:]
                L.update({i: k for i in ids})
                D[2].append(
                    dict(
                        k=k,
                        n=kind(k),
                        g="初始开放" if not v else "熟手及以上" if a == "hard_runs" else "累计出征",
                        c=c,
                        d=name(base) + " → " + name(adv),
                        ids=ids,
                        a=[name(i) for i in ids],
                        extra=base + " " + adv,
                    )
                )
        for s in items:
            if "'legend' 84 '" not in s:
                continue
            k = s.split("'")[1]
            line = field(s, "kind")
            slot = field(s, "slot")
            if line == "horn":
                continue
            c = cond(s)
            if not c:
                part = hidden.split("'" + k + "' 84 75\n", 1)[-1].split("\n", 19)[:18]
                part = "\n".join(part).split("76 79\n")[0]
                c = "隐藏装备 · 地穴石棺"
                if "'artifact' 84 1" in part:
                    c = "隐藏神器 · 不计入传说开局"
                if "'vault' 84 1" in part:
                    c = "剑室隐藏装备 · 不计入传说开局"
                if "'supporter' 84 1" in part:
                    c = "支持者专属 · 不计入传说开局"
            typ = {"weapon": "武器", "head": "头盔", "body": "护甲", "boots": "靴子", "wings": "羽翼"}[slot]
            D[1].append(
                dict(
                    k=k,
                    n=name(k),
                    g=typ,
                    d=t(field(s, "legend")),
                    c=c,
                    a=tags(s),
                    line=line if slot == "weapon" else "",
                    type=kind(line) if slot == "weapon" else "",
                    trait=t(field(s, "trait")),
                    ok=k in L,
                )
            )
        for o in D[1]:
            if o["k"] == "laoju_danmaku":
                o["c"] = "兑换码关联隐藏装备 · 不计入传说开局"

        D.append([])
        for s in crest_text.split("57 COMBOS 84 28 75\n")[1].splitlines():
            if re.fullmatch(r"\d+ 76", s):
                break
            pairs = re.findall(r"'(\w+)' 84 (\d+)", s)
            assert len(pairs) >= 3
            k = pairs[0][0]
            a = [t("crest_" + x).replace("纹章", "") for x, _n in pairs[1:]]
            D[3].append(
                dict(
                    k=k,
                    n=t("combo_" + k),
                    g="未探索",
                    a=a,
                    c=" + ".join(x + " ×" + v[1] for x, v in zip(a, pairs[1:])),
                    d=t("combo_" + k + "_desc"),
                )
            )
        stat_part = crest_text.split("57 STAT 84 28 73")[1].split("57 PLAY 84 28 73")[0]
        play_part = crest_text.split("57 PLAY 84 28 73")[1].split("57 OFFICIAL_ORDER")[0]
        stat = re.findall(r"'(\w+)'", stat_part)
        play = re.findall(r"'(\w+)'", play_part)
        branches = {}
        br_part = crest_text.split("57 BRANCHES 84 28 75")[1].split("57 BRANCH_TIERS")[0]
        for line in br_part.splitlines():
            m = re.match(r"\d+ '(\w+)' 84 73 (.*?) 74 79?", line)
            if m:
                branches[m.group(1)] = re.findall(r"'(\w+)'", m.group(2))
        crest_group = []
        for cid in stat + play:
            full = t("crest_" + cid)
            br = branches.get(cid, [])
            tiers = []
            for tier in [2, 4, 6]:
                if br and tier in [4, 6]:
                    bs = []
                    for i, b in enumerate(br):
                        key = "crest_" + cid + "_" + str(tier) + ("" if i == 0 else "_" + b)
                        text = t(key)
                        if text:
                            bs.append(dict(n=t("branch_" + b), t=text, default=(i == 0)))
                    if bs:
                        tiers.append(dict(tier=tier, branches=bs))
                else:
                    text = t("crest_" + cid + "_" + str(tier))
                    if text:
                        tiers.append(dict(tier=tier, text=text))
            parts = []
            for tier in tiers:
                if "branches" in tier:
                    for b in tier["branches"]:
                        parts.append(str(tier["tier"]) + " " + b["n"] + " " + b["t"])
                else:
                    parts.append(str(tier["tier"]) + " " + tier["text"])
            crest_group.append(
                dict(
                    k=cid,
                    n=full,
                    g=("属性纹章" if cid in stat else "机制纹章"),
                    c="2/4/6 件",
                    d="；".join(parts),
                    a=[t("branch_" + b) for b in br],
                    short=full.replace("纹章", ""),
                    tiers=tiers,
                )
            )
        D.append(crest_group)
        assert src.stat().st_mtime_ns == stamp
        expected_counts = KNOWN_COUNTS.get(version)
        for gi, group in enumerate(D):
            n = expected_counts[gi] if expected_counts else 1
            assert len(group) >= n and len(group) == len({o["k"] for o in group}), len(group)
            for o in group:
                assert (
                    all(o[x] for x in "kngcd")
                    and isinstance(o.get("a"), list)
                    and re.fullmatch("[a-zA-Z0-9_]+", o["k"])
                    and "<" not in str(o)
                ), o
        assert all(len(x["v"]) == 3 for x in D[0])
        result = dict(version=version, groups=D)
        if include_catalog:
            try:
                affix_q = gdc_parse.parse_bytes((work / "spire_affixes.gdc").read_bytes())
                bases_q = gdc_parse.parse_bytes((work / "spire_bases.gdc").read_bytes())
                gear_q = gdc_parse.parse_bytes((work / "spire_gear.gdc").read_bytes())
                runes_q = gdc_parse.parse_bytes((work / "spire_runes.gdc").read_bytes())
                balance_q = gdc_parse.parse_bytes((work / "balance.gdc").read_bytes())
                forge_q = gdc_parse.parse_bytes((work / "forge_build.gdc").read_bytes())
                sets_q = gdc_parse.parse_bytes((work / "spire_sets.gdc").read_bytes())
                characters_q = parsed["characters"]
                character_passives_q = parsed["character_passives"]
                tr_fn = lambda key: translate(key.upper()).rstrip("\0")
                rules = spire_rules.extract_rules(
                    gear_q, runes_q, balance_q, parsed["item_catalog"],
                    parsed["weapon_lines"], tr_fn, version=version,
                    forge_build_q=forge_q, gem_engine_q=parsed["gem_engine"],
                )
                result["catalog"] = spire_catalog.build_catalog(
                    items_q=parsed["item_catalog"],
                    gem_q=parsed["gem_catalog"],
                    fresh=result,
                    affix_q=affix_q,
                    bases_q=bases_q,
                    translate=tr_fn,
                    rules=rules,
                    version=version,
                    crest_q=parsed["crest_catalog"],
                    characters_q=characters_q,
                    character_passives_q=character_passives_q,
                    spire_sets_q=sets_q,
                )
                _merge_static_catalog_extras(result["catalog"])
                _attach_rune_choices(result["catalog"], D[0])
                _attach_rune_branches(result["catalog"], D[0])
                book = weapon_book.build_weapon_book(
                    parsed["weapon_book"], parsed["weapon_lines"], balance_q, tr_fn
                )
                result["catalog"]["weaponBook"] = book
                for group in (result["groups"][1], result["groups"][2]):
                    for row in group:
                        line = row.get("line") if group is result["groups"][1] else row.get("k")
                        info = book.get(line) if line else None
                        if info:
                            row["weaponBook"] = info
            except Exception as exc:
                result["catalogError"] = "%s: %s" % (type(exc).__name__, exc)
        return result


def main(argv=None):
    parser = argparse.ArgumentParser(description="Build ForgeGuide data from GEARSMITH.pck")
    parser.add_argument("--pck", help="path to GEARSMITH.pck")
    parser.add_argument("--backend", choices=["auto", "python", "node"], default="auto")
    parser.add_argument("--no-catalog", action="store_true", help="build only the guide payload")
    args = parser.parse_args(argv)
    data = collect(args.pck, backend=args.backend, include_catalog=not args.no_catalog)
    print(json.dumps(data, ensure_ascii=False, separators=(",", ":")))


if __name__ == "__main__":
    main()
