"""Locate the installed GEARSMITH game and its PCK on Windows.

Kept dependency-free so both the pywebview shell and the build/verification
helper can use it. ``GEARSMITH_PCK`` and ``GEARSMITH_GAME_DIR`` override the
Steam lookup for unusual installs and for tests.
"""
from __future__ import annotations

import os
import re
from pathlib import Path

APP_ID = "5467120"


def _read_registry(hive, path, name):
    import winreg

    with winreg.OpenKey(hive, path, 0, winreg.KEY_READ) as key:
        value, _kind = winreg.QueryValueEx(key, name)
    return value


def find_steam_root(environ=None):
    environ = os.environ if environ is None else environ
    candidates = []
    if os.name == "nt":
        import winreg

        for hive, path, value in [
            (winreg.HKEY_CURRENT_USER, "Software\\Valve\\Steam", "SteamPath"),
            (winreg.HKEY_LOCAL_MACHINE, "SOFTWARE\\WOW6432Node\\Valve\\Steam", "InstallPath"),
            (winreg.HKEY_LOCAL_MACHINE, "SOFTWARE\\Valve\\Steam", "InstallPath"),
        ]:
            try:
                candidates.append(_read_registry(hive, path, value))
            except OSError:
                pass
    for env_name in ("ProgramFiles(x86)", "ProgramFiles"):
        base = environ.get(env_name)
        if base:
            candidates.append(os.path.join(base, "Steam"))
    for raw in candidates:
        if not raw:
            continue
        path = Path(str(raw).replace("/", os.sep))
        if (path / "steamapps").is_dir():
            return path
    return None


def steam_libraries(root):
    if root is None:
        return []
    found = []
    steamapps = root / "steamapps"
    if steamapps.is_dir():
        found.append(steamapps)
    vdf = steamapps / "libraryfolders.vdf"
    if vdf.is_file():
        text = vdf.read_text(encoding="utf-8", errors="replace")
        for match in re.finditer(r'"path"\s+"([^"]+)"', text):
            raw = match.group(1).replace("\\\\", "\\")
            library = Path(raw) / "steamapps"
            if library.is_dir():
                found.append(library)
    unique = []
    seen = set()
    for library in found:
        key = os.path.normcase(str(library))
        if key not in seen:
            seen.add(key)
            unique.append(library)
    return unique


def find_game_manifest(root):
    for steamapps in steam_libraries(root):
        manifest = steamapps / ("appmanifest_%s.acf" % APP_ID)
        if not manifest.is_file():
            continue
        text = manifest.read_text(encoding="utf-8", errors="replace")
        build = re.search(r'"buildid"\s+"(\d+)"', text)
        install = re.search(r'"installdir"\s+"([^"]+)"', text)
        install_name = install.group(1) if install else ""
        install_dir = steamapps / "common" / install_name if install_name else None
        exes = []
        if install_dir and install_dir.is_dir():
            exes = sorted(path.name for path in install_dir.glob("*.exe"))
        return {
            "manifest": str(manifest),
            "buildid": build.group(1) if build else "",
            "installDir": str(install_dir) if install_dir else "",
            "exes": exes,
        }
    return None


def find_game_pck(environ=None, steam_root=None):
    environ = os.environ if environ is None else environ
    override = environ.get("GEARSMITH_PCK")
    if override:
        path = Path(override).expanduser()
        if path.is_file():
            return path
    game_dir = environ.get("GEARSMITH_GAME_DIR")
    if game_dir and Path(game_dir).expanduser().is_dir():
        found = _pick_pck(Path(game_dir).expanduser())
        if found:
            return found
    root = Path(steam_root) if steam_root else find_steam_root(environ)
    if root is None:
        return None
    manifest = find_game_manifest(root)
    install_dir = Path(manifest["installDir"]) if manifest and manifest.get("installDir") else None
    if install_dir is None or not install_dir.is_dir():
        install_dir = root / "steamapps" / "common" / "GEARSMITH"
    if not install_dir.is_dir():
        return None
    return _pick_pck(install_dir)


def _pick_pck(game_dir):
    candidates = []
    for base, _dirs, files in os.walk(str(game_dir)):
        for filename in files:
            if filename.lower().endswith(".pck"):
                path = Path(base) / filename
                try:
                    size = path.stat().st_size
                except OSError:
                    continue
                candidates.append((path, size))
    if not candidates:
        return None

    def score(item):
        path, size = item
        name = path.name.lower()
        priority = 0 if name == "gearsmith.pck" else 1 if name.startswith("gearsmith") else 2
        return (priority, -size, len(str(path)))

    candidates.sort(key=score)
    return candidates[0][0]
