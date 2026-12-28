# ForgeGuide

Unofficial offline guide, high-tower workshop and save workbench for **GEARSMITH** on macOS and Windows. The current release, **v1.15.1**, targets **GEARSMITH 1.3.1** (Build 27672411).

The app includes 19 guide pages (runes, legendary gear, weapon unlocks, combo resonances, crests, artifacts, wings, thralls, spire talents, sets, normal equipment, material variants and extra reference pages) and a 13-tab high-tower workshop. It reads your local save, shows the complete loadout including the fifth wing slot, and prepares validated save edits with preview, automatic backup and a read-back check. Worksite features include the Current Build editor, gear/rune forges, Evolution equipment, one-click target builds, Perfect Build templates and the live-backup restore flow.

> The old 200-floor workshop gate has been removed. The workshop is available whenever a save can be read. This is an unofficial fan project: GEARSMITH and its game content belong to their respective rights holders. See [NOTICE](NOTICE). The repository contains tool source code, not the game PCK, extracted game files or player save data.

## Download

See the [Releases](https://github.com/Adamzealmony/forgeGuide-public/releases) page for ready-to-use macOS and Windows builds and the feature guide. Release builds may include a generated offline guide snapshot; see the release notes and [NOTICE](NOTICE).

## What changed in v1.15.1

- **魂仓镰刀 main weapon changed to 音爆长鞭 (`soundbreaker`)** — a 5-socket artifact with no reload. It replaces `twin_roar` in the preset. The weapon lines follow the current live build: **4 attack speed + 2 attack reach**.
- The scythe arc follows weapon damage, so the estimate is unchanged in percent terms (18%/layer, 4.95%/layer, 10.9× at 200 layers, 42,891.5% / 1,998× weapon damage at 200 / 1000 layers). Per-hit weapon damage is 128.0 vs 137.1 for Twin Roar (about 6.6% less). The ordinary-attack DPS model is much lower (287.38 vs 1661.8 for the earlier line setup) because the whip's plainRate/combat sequence differs from the furnace gun; that number is not the Harvest arc.
- The preset keeps the same 14 runes, 4 bloodmoon pieces + wing, all four `apex_amplify` and the 7 Hunt / 6 Swarm vote split.

## What changed in v1.15.0 (GEARSMITH 1.3.1)

- **GEARSMITH 1.3.1 support**: refreshed the guide and workshop snapshot to 1.3.1: five guide groups **1265 / 140 / 28 / 85 / 47**. Four new artifacts join the loadable pool: **蚀日双刃 (eclipse_twins), 擎山之握 (mountain_grip), 曲率粒子枪 (sevensworn), 极光天轴 (worldaxis)** — artifacts 19 → **23** (gearExtras items 20 → 24; cast bits and relics 19 → 23).
- **1.3.1 data**: the Crescent Bow rework and phase_cannon / mach_wheel numeric changes; the sniper WeaponBook text update; Harvest crest tier text now says elite / miniboss / boss enemies give at least one layer. The 415-node talent board, 43 wings and 6 sets are unchanged. Save schema counters are unchanged; 1.3.1 is added to the verified write table.
- **New Perfect Build preset — 魂仓镰刀 (Soul Granary Scythe)**: `twin_roar` + 4× `soul_granary`, 1× `scythe_sweep`, 1× `reaper`, 4× `blood_tithe`, `reap_crown`, `quick_harvest`, `boss_trophy`, `soul_reap`; 4 bloodmoon pieces + wing; all four main pieces `apex_amplify`; 7 Hunt / 6 Swarm votes locks the Hunt branch. The included Harvest-layer estimate card separates the **uncapped** Soul Granary arc from the 200-layer global damage-scale cap: 4.95%/layer and 10.9× at 200 layers; 42,891% / 1,998× weapon damage at 200 / 1000 layers.
- The four 1.3.1 artifacts were evaluated on the same 14-rune / gear layout; their plain-hit DPS is lower than Twin Roar (730.6 / 756.3 / 381.9 / 383.5 vs 1661.8 for the default `bladegirl` setup), so Twin Roar remains the recommended weapon.
- **Fixes**: the qvalue parser had dropped numeric values for 13 runes (including 75 in `reaper`'s `[50,75,100]`); the catalog now falls back to fresh translated values. The Harvest estimate therefore uses 225% Reaper, not zero. 1.3.1 adds four artifact entries and the codex counts / version copy now reflect 23 artifacts.
- **Checks**: `verify_130_sync.py` 55 passed · `verify_121_backend.py` 164 passed / 1 skipped · `verify_all_extras.py` 45/0 · `verify_codex_extra_groups.py` 68 · `verify_harvest_soulgranary.mjs` 17 · `verify_perfect_rune_filter.mjs` 111 · `verify_121_wings.mjs` 33 · `verify_rune_branches.mjs` 29.

## What changed in v1.14.3

- **Fix: 神器 (artifact) guide detail now shows its WeaponBook 武器特性**. v1.14.2 added the data to the artifact rows but the artifact tab uses its own detail branch and was not rendering it. 神器 → 幻灵法器 (e.g. 冥王权杖) now shows 点名 (+40% damage; when it dies charge and skill cooldown −1.5 s).
- 普通装备 / 材质变体 detail paths were verified in a headless-browser regression (29 checks in `verify_rune_branches.mjs`).

## What changed in v1.14.2

- **Weapon-line 武器特性 across all guide weapon tabs**: 普通装备 (64 weapon rows), 材质变体 (384) and 神器 (18) now show the same WeaponBook 武器特性 section that was added for 武器解锁 and 传说装备 in v1.14.1.
- Fixes the detail renderer for the extra guide tabs so WeaponBook rows appear there too; searching 点名/冷却 already worked from the shared index.

## What changed in v1.14.1

- **Weapon-line 武器特性 (WeaponBook)**: the guide and workshop now show the game's per-weapon-line mechanics in addition to each item's own trait. Example: 幻灵法器's **点名** — a marked enemy takes +40% damage, and when it dies both charge and skill cooldown drop by 1.5 seconds.
- The 26 active weapon lines with a WeaponBook entry are generated from the 1.3.0 `scripts/meta/weapon_book.gdc`, Balance tables and the zh translation table (no hard-coded prose). They appear in 图鉴 → 武器解锁 / 传说装备 details, gear cards, Current Build, the base drawer and Perfect Build, and the text is included in search (`点名`, `冷却`…).
- Data pipeline fix: the PCK reader now extracts `weapon_book.gdc`, and `catalog.weaponBook` + `fresh` rows carry the new data (fan / furnace have no WeaponBook entry in the game; horn is retired).

## What changed in v1.14.0 (GEARSMITH 1.3.0)

- **GEARSMITH 1.3.0 support**: refreshed the bundled guide and workshop snapshot to 1.3.0: 1,265 runes, 136 legendary items, 28 weapon unlocks, 85 combo resonances, 47 crests, 19 artifacts, 43 wings, 10 thralls + 4 boss thralls + 26 thrall runes, **415 talent nodes** and 6 sets. 14 old legendary descriptions were rewritten.
- **Four new weapon lines**: gauntlet (拳套), quarterstaff (长棍), dual_blades (双刀) and sniper (狙击枪), with 4 new legendary weapons (远雷, 冠军拳套, 千钧棍, 旋锋双刃), **60 new equipment items** (normal/advanced bases, six material variants each and the legend) and 8 new weapon looks. Normal equipment rises to 93 entries, material variants to 558.
- **Workshop rules**: the new weapon classes, ranged/melee classification, plain damage/rate, strike share and combo-hit tables are filled from the 1.3.0 catalog; line damage changed for tome (1.34), chakram (1.5) and poker (1.32). All of them feed Perfect Build and the one-click planner automatically.
- **Talent board**: 395 → 415 nodes (gate/1/2/A/B for each of the four new lines). The weapon ring goes from 24 to 28 branches, so every weapon node's position, ring neighbours, main-branch links, depth and parents were recomputed. Prices and the endless table are unchanged. The 1.3.0 NOTABLES table has no A/B entries for the new lines, so those 8 nodes correctly stay at empty names and effects (no invented text).
- **Save compatibility**: 1.3.0 keeps the same schema counters and is now in the verified write table. The new `spire.curve`, `spire.imprints`, `spire.stall`, `spire.start_cap` and `charms.out` fields are preserved as-is but do not have dedicated editors yet. Existing 1.2.2 systems remain read-only-safe.
- **Checks**: a new 1.3.0 data/rule regression test, updated 415-node/compat expectations and a self-contained debug-spire fixture (no external evidence directory needed) are included.

## What changed in v1.13.2

- **Talent board operations**: lit endless nodes now have **降 1 级** (in addition to 升 1 级 / 已满级 / 熄灭). Lowering a level sets `repeat` and `owned` back to the corresponding cumulative price; with shard settlement checked, the difference is refunded to character shards. Every operation preserves the list scroll position instead of jumping to the top.
- **Visible node relationships**: each row now states what lighting it will automatically add (the exact `origin`-connected path), what extinguishing it will remove (including disconnect chains), and its directly linked neighbours in the tooltip. Auto-added/dropped names include node id suffixes so duplicates such as 弹幕 s7 / 弹幕 s8 are unambiguous.
- **Better notices**: 点亮 / 熄灭 / 降级 notices name the affected nodes and their point cost; the table hint and shard-settlement checkbox explain downgrade accounting.

## What changed in v1.13.1

- **Talent board clarity**: at the 40-level cap an endless node now shows a visibly disabled **已满级** button instead of the normal-looking 升 1 级 button. Its tooltip separately shows `解锁条件：高塔最高层 ≥ 60` and `等级上限：40 级`, so the floor gate is no longer confused with the level cap.

## What changed in v1.13.0 (GEARSMITH 1.2.2)

- **GEARSMITH 1.2.2 support**: refreshed the bundled guide snapshot to 1.2.2 (1,265 runes including 548 multiplier runes, 132 legendary items, 24 weapon unlocks, 85 combo resonances, 47 crests, 19 artifacts, 43 wings, 10 thralls + 26 thrall runes, 395 talent nodes and 6 sets). 1,189 rune descriptions and 61 legendary descriptions changed in the game data and are updated here.
- **Talent board prices and caps**: 1.2.2 prices are `40/40/160/400/1600`, endless nodes pay `400` with `1.08×` growth and `price_v=2`; the 394 non-origin prices were re-derived. The 574-point cap shown for `best_floor=5310` is still `3 + min(best,100)//2 + max(0,best-100)//10`; the cap was not removed.
- **1.2.2 Apex changes**: `apex_element` (element rune +2) and `element_level` have empty slot lists and are no longer offered by the 1.2.2 apex roll; legacy entries are migrated by the game's `LEVEL_AFFIX_STANDINS`. The Apex UI rank cap now follows data (40), and all stale 1.2.1 values (brutal 4-piece crit damage 50, unlock-all price, multiplier-rune count, etc.) are corrected.
- **Save compatibility**: 1.2.2 save schema is verified for writes; new `spire.daily`, `spire.idle` and `spire.market` sections are preserved read-only. `price_v=2` is preserved, and full save data remains round-trip safe even though the new systems do not have dedicated editors yet.
- **Rune and crest branch display**: the codex, crest 2/4/6-tier details, combo resonance, Current Build, Gear Workshop, Perfect Build, one-click planner and plan text now show the currently active branch, branch counts and the next branch threshold, using the game's own `branch_info` rules. 98 branch names and 98 crest-to-branch mappings come from the PCK; 764 runes carry branch metadata.
- **Legendary regular gear enhancement cap**: legendary normal equipment (items with `legend`) and artifacts both allow enhancement up to **+999**; only ordinary / fine / rare / epic gear use the +10/+10/+15/+20/+30 caps. Existing high-enhancement legendary pieces are kept instead of being clamped to +30.
- **Hard-code hardening**: talent point rules (`POINT_RULES`, `POINT_CAP`, plans, keys, endless cost) are parsed from game data and no longer duplicated as literals; rule completeness checks are version-gated and fail closed for unknown/new versions; extra catalog completeness checks cover all required 1.2.0+/1.2.1+ fields.
- Includes all v1.12.0 changes below.

## What changed in v1.12.0 (GEARSMITH 1.2.1)

- **1.2.1 data and rules**: 4 new runes (拖步弹, 抵近震退, 退身冰圈, 钉地连射); Apex remains +10 minimum; 1.2.1 save compatibility verified with a real migration save; Windows CLI uses UTF-8.
- **Boss thralls**: Lich King, Spiritflame Bone Dragon, Magma Lord and Clocktower Demon enter the codex, validation and editors; four-star and above get a 10% identification chance, a native skill every 10 seconds, and do not occupy rune sockets.
- **Wing enhancement**: wings can be enhanced to +20 at epic quality without random affixes; Gear Workshop, Perfect Build and one-click builds keep the current wing's enhancement instead of resetting it to +0.
- **Talent board**: endless nodes cap at level 40, full value at levels 1-20 and half value at 21-40; catalog, validation and price tables updated.
- **New save content**: 3 socket-bench loadouts (`[spire] kits`, switchable in Current Build drafts), read-only last-5-runs history (`history.builds`), spire portal key (`legacy.spire_card`), spire bag upgrade (`ws_spire_bag`), and dual evolution traits (`evo.strong`, original and upgraded trait both active).
- **Thrall UI rework**: Thralls (party) / Rune Library tabs, card list plus detail, stat preview, quality colours, group search, create/replace/remove in empty sockets, boss-thrall badges and a creation wizard.
- **Fixes**: writes to thralls/talent board/character/howling throne while the game was running now put the complete draft into the restore backup instead of creating an empty-change backup; all previous fixes remain included.

## Earlier versions

- **v1.11.4**: rune descriptions follow actual quality; rune needs match across the whole build; unified rune rows; clearer new-rune path; 2×2 Perfect Build rune-picker layout.
- **v1.11.3**: ninth Perfect Build preset 终焉之刻 (Terminal Hour); searchable set drawers; crest10 minimum +10; wing crest names shown in pickers; artifact enhancement 0–+999.
- **v1.11.2**: base stats remain visible after runtime PCK sync; equipment/crest/enhancement drawers are searchable; codex expanded to 19 pages (normal equipment 85, material variants 510); Evolution rarity text fixed.
- **v1.11.0 / 1.2.0**: 1.2.0 data and rules, Current Build, fifth wing slot, Perfect Build set bonuses, one-click target builds, live apply and 1.2.0 save validation.
- See the release notes on GitHub for the complete history.

## Source layout

- `work/update/` — macOS shell, HTML/JS UI, save engine and data-sync parser
- `work/update/sync/` — PCK parsing, guide/catalog generation and save compatibility
- `win/` — Windows pywebview/WebView2 shell and PyInstaller build scripts
- `docs/BUILD.md` — build and verification instructions

## Build from source

The repository intentionally excludes game data. Generate local snapshots from an installed GEARSMITH PCK before building:

```bash
python3 work/update/sync/build_data.py --pck "/path/to/GEARSMITH.pck"
cd work/update
python3 build_html.py
bash build.sh
```

The generated `work/update/fresh.json` and `work/update/sync/spire_catalog.json` are ignored by git. See [docs/BUILD.md](docs/BUILD.md) for Windows and test details.

## Model limits

Perfect Build's damage preview is a partial estimate intended for relative comparison. Multiplier-rune effects (548 runes / 545 distinct effects), triggered 3/4-piece set effects, some actions, marks, summons and legendary/trait effects are not modeled; the app lists the covered and uncovered categories in its collapsible panels. The in-game restore step for live apply is implemented but requires a manual real-game confirmation.

## License

Original ForgeGuide code is released under the [MIT License](LICENSE). Game content and trademarks are excluded; see [NOTICE](NOTICE).
