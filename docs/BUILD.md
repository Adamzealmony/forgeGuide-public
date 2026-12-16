# Building ForgeGuide

The repository does not ship game data. You need an installed copy of GEARSMITH and its `GEARSMITH.pck`. On macOS the PCK is normally found automatically under the Steam library; pass `--pck` if it is elsewhere.

## Generate data

```bash
python3 work/update/sync/build_data.py
# or:
python3 work/update/sync/build_data.py --pck "/path/to/GEARSMITH.pck"
```

This writes:

- `work/update/fresh.json` — guide data
- `work/update/sync/spire_catalog.json` — workshop catalog

Both files are gitignored.

## macOS

Requires macOS with the command-line developer tools (Clang) and Python 3.

```bash
python3 work/update/sync/build_data.py
cd work/update
python3 build_html.py
bash -e build.sh
open ../../outputs/ForgeGuide.app
```

`build_html.py` combines `before.html`, `web.js`, `workshop.js` and the generated `fresh.json`. `build.sh` compiles `main.m`, writes the app bundle and ad-hoc signs it.

## Windows

The Windows shell uses Python, pywebview and PyInstaller. On Windows 10/11 x64 with Python 3.11+:

```powershell
py -3 work\update\sync\build_data.py --pck "D:\Steam\steamapps\common\GEARSMITH\GEARSMITH.pck"
py -3 win\windows_ready.py --check-only
py -3 win\windows_ready.py
```

The Windows build writes `win\dist\ForgeGuide.exe` and `win\dist\ForgeGuide-Admin.exe`. The admin variant requests UAC at launch. This repository's `.github` release builds are optional; local builds are the primary documented path.

## Verification

On macOS:

```bash
./outputs/ForgeGuide.app/Contents/MacOS/ForgeGuide --verify
./outputs/ForgeGuide.app/Contents/MacOS/ForgeGuide --verify-shop
```

Never run write verification against the real save. Use a temporary copy and set `FORGEGUIDE_SAVE` to that copy:

```bash
cp "$HOME/Library/Application Support/Godot/app_userdata/GEARSMITH/legacy.cfg" /tmp/forgeguide-test.cfg
FORGEGUIDE_SAVE=/tmp/forgeguide-test.cfg FORGEGUIDE_ASSUME_GAME_CLOSED=1 \
  ./outputs/ForgeGuide.app/Contents/MacOS/ForgeGuide --verify-write
```

## Data and rights

Game data is generated locally from the player's installed game. The MIT license covers only ForgeGuide's original code; it does not grant rights to game content, assets or trademarks. See [NOTICE](../NOTICE).
