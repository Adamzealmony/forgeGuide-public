# ForgeGuide

Unofficial offline guide, high-tower workshop and save workbench for **GEARSMITH** on macOS and Windows. The current release, **v1.11.4**, targets **GEARSMITH 1.2.0**.

The app includes 19 guide pages (runes, legendary gear, weapon unlocks, combo resonances, crests, artifacts, wings, thralls, spire talents, sets, normal equipment, material variants and extra 1.2.0 reference pages) and a 13-tab high-tower workshop. It reads your local save, shows the complete loadout including the fifth wing slot, and prepares validated save edits with preview, automatic backup and a read-back check. Worksite features include the Current Build editor, gear/rune forges, Evolution equipment, one-click target builds, Perfect Build templates and the live-backup restore flow.

> The old 200-floor workshop gate has been removed. The workshop is available whenever a save can be read. This is an unofficial fan project: GEARSMITH and its game content belong to their respective rights holders. See [NOTICE](NOTICE). The repository contains tool source code, not the game PCK, extracted game files or player save data.

## Download

See the [Releases](https://github.com/Adamzealmony/forgeGuide-public/releases) page for ready-to-use macOS and Windows builds and the feature guide. Release builds may include a generated offline guide snapshot; see the release notes and [NOTICE](NOTICE).

## What changed in v1.11.4

- **Rune descriptions now reflect actual quality**: the shared rune drawer used by Gear Workshop / Current Build and Rune Workshop scales the effect text to the rune's real grade (owned rune's grade, the rune workshop's selected quality, or the new rune's chosen quality). The Perfect Build rune drawer shows the same grade-scaled effect text for the current slot.
- **Rune needs are matched across the whole build**: a rune's `needs` can be supplied by runes on other equipped pieces. The Terminal Hour build now shows 「需要 voidrot（已满足）」 instead of a false missing warning; removing all providers still reports missing.
- **Unified rune rows across all three drawers**: Gear Workshop, Rune Workshop and Perfect Build now present the same order — name + key → category · 品质 (quality) · 纹章 (full Chinese crest names) → effect description → needs/provides. The Perfect drawer now shows quality and full crest names (e.g. 纹章 虚空纹章) instead of short `虚空`.
- **Much clearer new-rune path**: in Gear Workshop / Current Build the rune source is now two prominent tabs — 我的符文 (clone owned) and ＋ 新建符文 (from the rune catalog) — with a top CTA 「＋ 从符文目录新建自定义符文」, a 新建模式 explanation, and a new-rune button in empty results. Switching to new-rune mode shows all 1261 catalog runes and the custom quality/crest/effect fields.
- **Perfect Build picker layout**: search and filters use a roomy 2×2 grid (category / crest, sort / reset), with full-width selects that no longer truncate 全部分类 or 全部纹章.
- **Codex opens on the first tab**: the initial view is now the 符文 (runes) list instead of 组合共鸣.
- Includes all v1.11.3 changes below.

## What changed in v1.11.3

- **New ninth Perfect Build preset — 终焉之刻 (Terminal Hour)**: a dedicated Umbral Dagger artifact build (5 sockets) with 8× Corrode Touch and 6× Corrode End (270% max-life corrosion burst per detonation), Bloodmoon 4-piece, 12 attack-speed / 9 life / 3 life% lines, and the Masked Assassin recommendation. A separate **Terminal Hour burst estimate** card models rune grade, Amplify Apex, and real HasteTempo/HasteChain hit rate; it is separate from the existing general DPS estimate and does not claim to model all weapon/proc damage.
- **All faction-set selectors are now searchable drawers**: Perfect Build main gear and wings, Gear Workshop create/edit, and the one-click target set selector all show the full 2/3/4-piece effects in the drawer (searchable by name, id or effect text). The chosen target set is echoed with its effects on the one-click summary card.
- **Crest10 rule corrected to a minimum of +10**: crest10 now requires `enhance >= 10` (and an Apex), not exactly +10. Enhancing a piece from +10 to +15/+30 (or higher on artifacts) keeps crest10; dropping below +10 or removing Apex clears it. The save validator, Perfect Build validation/UI, Gear Workshop, and one-click planner were all updated; the one-click planner no longer downgrades crest10 gear to +10.
- **Wing crests are shown where wings are chosen**: wing base rows in Perfect Build, one-click build, Gear Workshop and Current Build now show associated crest names (e.g. 血契纹章、迅捷纹章) and can be searched by crest. Codex wing/character details map crest ids to Chinese names and include the Chinese names in search.
- **Artifact enhancement can be selected across the full 0–+999 range** (previously the drawer stopped at +30), and the beyond-+10 growth formula is applied. Rune cards now stack extra-crest / effect fields vertically so long labels are not clipped.
- Includes all v1.11.2 fixes below, including runtime sync preserving generated base stats.

## What changed in v1.11.2

The v1.11.2 release fixes base stats disappearing after the app refreshes the codex from the live GEARSMITH PCK at startup: runtime sync now keeps the generated `statsText` for matching items and includes it in the search index. All v1.11.1 changes below are included.


- **Searchable selection drawers**: equipment base, clone, wing, crest and enhancement dropdowns are now searchable drawers; rows are clearly marked 普通 / 传说 / 神器 / 材质变体 / 下架. Legendary bases are visible by default in the gear workshop; picking a legendary base or material variant in Perfect Build turns on the matching allow toggle.
- **Base stats everywhere**: damage, attack speed, reach, projectile speed, crit chance, crit damage, life, move speed, dash cooldown, damage taken, gold find and pierce are shown in the codex, warehouse list/detail, Current Build, Perfect Build, one-click build, base drawers and Evolution cards.
- **Codex expanded to 19 pages**: added 85 normal equipment entries and 510 material-variant entries (with slot filters, stats, traits and high-tower availability notes); weapon-unlock pages now list legendary weapon stats and base/advanced base stats; the 10 thralls show their per-grade attack/speed/growth/socket ranges.
- **Legendary effects and unnatural-grade hints**: legendary/artifact/wing effect text is shown across the workshop; legendary bases below epic (3) and artifacts below legendary (4) get non-blocking warnings.
- **Evolution page**: fixed the rarity dropdown text being clipped to an arrow-only control (now wide enough to show 普通/精良/稀有/史诗/神话).
- **Runtime sync**: the app reads the live PCK at startup and refreshes the five original codex groups; generated base stats are now merged back so legendary equipment stats and weapon-unlock stats stay visible after “已同步本机游戏”.

## What changed in v1.11.0 (GEARSMITH 1.2.0)

- **1.2.0 data and rules**: 1261 runes (including 548 multiplier runes), 19 artifacts, 43 wings, 10 thralls + 26 thrall runes, 395 spire talent nodes and 6 sets; 17 guide pages and 13 workshop tabs.
- **Current Build**: five-slot overview, warehouse swap, in-place editing of equipped gear, live crest/combo/set checks and loadout-only writes.
- **Fifth wing slot**: wings are read, counted for their two built-in crests and set pieces, and can be chosen in the Perfect Build page (defaults to the currently equipped wing; 43 bases, six sets).
- **Perfect Build**: static set bonuses are included (2-piece stats, Crystal 4-piece crit damage, Minotaur 2-piece life, Bloodmoon 4-piece low-life attack speed); artifact base search is included. Multiplier-rune effects and triggered 3/4-piece set effects are explicitly listed as not modeled rather than guessed.
- **One-click target build**: target set + 2/3/4 pieces auto-allocation, current-wing set edit or generating a new target-set wing, weapon-class `fits` filtering, and multiplier-rune preference in auto recommendations.
- **Live apply**: while the game is running, confirming a write produces a validated `backups/legacy-YYYYMMDD-HHMMSS.cfg` instead of rewriting the live save. Restore it from the game's main menu → Save Backups → select it → Restore, then click Refresh in ForgeGuide. (The restore UI flow has not been manually confirmed in the game yet; the resume/refresh button still requires the game to be closed.)
- **Save safety**: 1.2.0 fields are validated, 1.1.6 saves are read-only, invalid candidates are rejected before any backup is produced.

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
