# ForgeGuide

Unofficial offline guide, high-tower workshop and save workbench for **GEARSMITH** on macOS and Windows.

The tool shows the game's runes, legendary gear, weapon unlocks, combo resonances and crest effects, and provides a local high-tower workshop for reading the game save, browsing the warehouse, previewing new gear/runes and planning a target-driven loadout. The high-tower workshop entry requires the current save's `spire.best_floor` to be at least **200**.

> This is an unofficial fan project. GEARSMITH and its game content belong to their respective rights holders. See [NOTICE](NOTICE). The repository contains tool source code, not the game PCK, extracted game files or player save data.

## Download

See the [Releases](https://github.com/Adamzealmony/forgeGuide-public/releases) page for ready-to-use macOS and Windows builds and the illustrated feature guide. Release builds may include a generated offline guide snapshot; see the release notes and [NOTICE](NOTICE).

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

## License

Original ForgeGuide code is released under the [MIT License](LICENSE). Game content and trademarks are excluded; see [NOTICE](NOTICE).
