#!/usr/bin/env python3
"""ForgeGuide cross-platform shell (Windows target: pywebview + WebView2).

Reuses the existing ForgeGuide.html UI, save_engine.py and sync pipeline. The
Windows backend handles the same catalog/read/apply/restore bridge as the macOS
app, injects the bundled 1.1.4 manual data, and refreshes it from the installed
game PCK in the background when that file exists or changes.
"""
from __future__ import annotations

import argparse
import json
import os
import sys
import threading
from pathlib import Path

WIN_DIR = Path(__file__).resolve().parent
if str(WIN_DIR) not in sys.path:
    sys.path.insert(0, str(WIN_DIR))

import game_locate
import game_sync

try:
    import forgeguide_ext
except Exception:
    forgeguide_ext = None


APP_TITLE = "锻炉手册 · GEARSMITH"


def find_file(candidates):
    for candidate in candidates:
        if candidate and Path(candidate).is_file():
            return Path(candidate)
    return None


def find_dir(candidates):
    for candidate in candidates:
        if candidate and Path(candidate).is_dir():
            return Path(candidate)
    return None


def resource_paths():
    root = Path(__file__).resolve().parent.parent
    bundled = Path(getattr(sys, "_MEIPASS", "")) if getattr(sys, "_MEIPASS", "") else None
    html = find_file([
        bundled / "ForgeGuide.html" if bundled else None,
        root / "outputs" / "ForgeGuide.html",
        root.parent / "outputs" / "ForgeGuide.html",
    ])
    catalog = find_file([
        bundled / "spire_catalog.json" if bundled else None,
        root / "work" / "update" / "sync" / "spire_catalog.json",
        root / "spire_catalog.json",
    ])
    fresh = find_file([
        bundled / "fresh.json" if bundled else None,
        root / "work" / "update" / "fresh.json",
        root / "fresh.json",
    ])
    sync_dir = find_dir([
        root / "work" / "update" / "sync",
        root / "sync",
    ])
    if sync_dir:
        sys.path.insert(0, str(sync_dir))
    else:
        save_engine_dir = find_file([
            root / "work" / "update" / "sync" / "save_engine.py",
            root / "save_engine.py",
        ])
        if save_engine_dir:
            sys.path.insert(0, str(save_engine_dir.parent))
    import save_engine as engine
    return root, html, catalog, fresh, engine


def load_json(path, label):
    if not path:
        raise SystemExit("找不到 %s" % label)
    with open(path, "r", encoding="utf-8") as handle:
        return json.load(handle)


def load_catalog(path):
    return load_json(path, "spire_catalog.json")


class Api:
    """JS bridge. Methods are exposed as window.pywebview.api.*."""

    def __init__(self, save_path, catalog, engine):
        self.save_path = save_path
        self.catalog = catalog
        self.engine = engine
        self._lock = threading.Lock()

    def set_catalog(self, catalog):
        if not isinstance(catalog, dict):
            return
        with self._lock:
            self.catalog = catalog

    def save(self, message):
        action = message.get("action") if isinstance(message, dict) else None
        try:
            if forgeguide_ext is not None:
                extra = forgeguide_ext.handle(self, action, message)
                if extra is not NotImplemented:
                    return extra
            if action == "catalog":
                with self._lock:
                    return self.catalog
            if action == "read":
                return self._read()
            if action == "apply":
                return self._apply(message.get("spec"))
            if action == "restore":
                return self._restore(message.get("name"))
            if action == "liveBackup":
                return self._live_backup(message.get("spec"))
            if action == "backup":
                return self._backup()
            return {"ok": False, "error": "未知操作"}
        except Exception as exc:  # keep the JS bridge alive on every failure
            return {"ok": False, "error": str(exc)}

    def _read(self):
        with self._lock:
            summary = self.engine.read_summary(self.save_path, self.catalog)
        summary["comboRecords"] = self.engine.combo_records(self.save_path)
        return summary

    def _apply(self, spec):
        if not isinstance(spec, dict):
            raise ValueError("spec 必须是对象")
        with self._lock:
            result = self.engine.apply_spec(self.save_path, spec, self.catalog)
        result["comboRecords"] = self.engine.combo_records(self.save_path)
        return result

    def _restore(self, name):
        with self._lock:
            result = self.engine.restore_backup(self.save_path, str(name or ""), self.catalog)
        result["catalogVersion"] = result.get("catalogVersion", self.catalog.get("version"))
        result["comboRecords"] = self.engine.combo_records(self.save_path)
        return result

    def _backup(self):
        with self._lock:
            return self.engine.backup_current(self.save_path)

    def _live_backup(self, spec):
        if not isinstance(spec, dict):
            raise ValueError("spec 必须是对象")
        with self._lock:
            return self.engine.apply_live_backup(self.save_path, spec, self.catalog)

BRIDGE_JS = r"""
(function(){
  if (window.webkit && window.webkit.messageHandlers && window.webkit.messageHandlers.save) return;
  window.webkit = { messageHandlers: { save: { postMessage: function(message) {
    var tries = 0;
    function dispatch() {
      if (!window.pywebview || !window.pywebview.api || !window.pywebview.api.save) {
        if (tries++ < 100) { setTimeout(dispatch, 100); return; }
        if (window.fgNativeSaveResponse && window.fgNativeSaveResponse(message, {ok:false,error:'无法连接存档服务'})) return;
        if (message.action === 'backup' && typeof refreshBackup === 'function') refreshBackup({ok:false,error:'无法连接存档服务'});
        else if (message.action === 'liveBackup' && typeof refreshLiveBackup === 'function') refreshLiveBackup({ok:false,error:'无法连接存档服务'});
        else if (typeof refreshSave === 'function') refreshSave({ok:false,error:'无法连接存档服务'});
        return;
      }
      window.pywebview.api.save(message).then(function(result){
        if (window.fgNativeSaveResponse && window.fgNativeSaveResponse(message, result)) return;
        if (message.action === 'catalog') {
          if (typeof installWorkshopCatalog === 'function') installWorkshopCatalog(result);
          return;
        }
        if (message.action === 'backup' && typeof refreshBackup === 'function') { refreshBackup(result); return; }
        if (message.action === 'liveBackup' && typeof refreshLiveBackup === 'function') { refreshLiveBackup(result); return; }
        if (result && result.comboRecords && typeof refreshCombos === 'function') refreshCombos(result.comboRecords);
        if (typeof refreshSave === 'function') refreshSave(result);
      }).catch(function(error){
        if (window.fgNativeSaveResponse && window.fgNativeSaveResponse(message, {ok:false,error:String(error)})) return;
        if (message.action === 'backup' && typeof refreshBackup === 'function') refreshBackup({ok:false,error:String(error)});
        else if (message.action === 'liveBackup' && typeof refreshLiveBackup === 'function') refreshLiveBackup({ok:false,error:String(error)});
        else if (typeof refreshSave === 'function') refreshSave({ok:false,error:String(error)});
      });
    }
    dispatch();
  }}}};
})();
"""


def js_json(value):
    return json.dumps(value, ensure_ascii=False, separators=(",", ":"))


def startup_js(catalog, fresh, records):
    scripts = [BRIDGE_JS]
    if fresh is not None:
        scripts.append("installData(%s)" % js_json(fresh))
    if catalog is not None:
        scripts.append("installWorkshopCatalog(%s)" % js_json(catalog))
    scripts.append("refreshCombos(%s)" % js_json(records))
    scripts.append("q.focus();q.select();true")
    # The page's own shopInit() runs before the bridge exists, so its first
    # catalog/read requests are dropped. Ask for the save again now that the
    # bridge is in place, matching the macOS shell's initial state.
    scripts.append("if(typeof shopRequestRead==='function')shopRequestRead();")
    return "\n".join(scripts)


def windows_storage_dir():
    base = os.environ.get("LOCALAPPDATA") or os.environ.get("APPDATA")
    if not base:
        return None
    return Path(base) / "ForgeGuide" / "WebView2"


def run_gui(api, html_path, catalog, fresh, save_path, engine, pck_path=None):
    import webview

    window = webview.create_window(
        APP_TITLE,
        url=str(html_path),
        js_api=api,
        width=1280,
        height=900,
        min_size=(960, 640),
    )

    stop_event = threading.Event()
    sync_started = {"done": False}
    window.events.closed += lambda: stop_event.set()

    def on_loaded():
        records = engine.combo_records(save_path)
        try:
            window.evaluate_js(startup_js(catalog, fresh, records))
        except Exception as exc:
            print("startup injection failed: %s" % exc, file=sys.stderr)
        if sys.platform.startswith("win") and not sync_started["done"]:
            sync_started["done"] = True
            game_sync.start_watcher(window, stop_event, pck_path=pck_path, on_catalog=api.set_catalog)

    window.events.loaded += on_loaded
    start_args = {"debug": False}
    if sys.platform.startswith("win"):
        start_args["gui"] = "edgechromium"
        # Keep localStorage (favorites) and the WebView profile between runs.
        # private_mode=True is pywebview's default and would discard them.
        start_args["private_mode"] = False
        storage = windows_storage_dir()
        if storage is not None:
            try:
                storage.mkdir(parents=True, exist_ok=True)
            except OSError as exc:
                print("cannot create WebView storage dir: %s" % exc, file=sys.stderr)
            else:
                start_args["storage_path"] = str(storage)
    webview.start(**start_args)


def selftest(api, save_path, catalog, fresh, engine):
    if engine.same_path(save_path, engine.DEFAULT_SAVE):
        raise SystemExit("selftest 拒绝写入正式存档，请用 --save 指向副本")
    default_win32 = engine.default_save_dir("win32", {"APPDATA": r"C:\Users\Test\AppData\Roaming"})
    print("default_save_dir win32:", default_win32)
    cat = api.save({"action": "catalog"})
    if not isinstance(cat, dict) or not cat.get("version"):
        raise SystemExit("selftest catalog failed")
    try:
        engine.check_only_value("ranged", "selftest", {"kind": "blade"}, cat)
        raise SystemExit("selftest accepted a melee weapon in the ranged-only pool")
    except ValueError:
        pass
    try:
        engine.check_only_value("ranged", "selftest", None, cat)
        raise SystemExit("selftest accepted an only-affix without a weapon context")
    except ValueError:
        pass
    engine.check_only_value("ranged", "selftest", {"kind": "bow"}, cat)
    head_base = next(
        key for key, item in cat.get("items", {}).items()
        if item.get("slot") == "head" and not item.get("material")
    )
    max_enhance = int(cat["spire"]["maxEnhance"])
    line_owed = sum(1 for level in cat["spire"]["lineLevels"] if int(level) <= max_enhance)
    armor_lines = [{"id": "sp_damage", "roll": 1} for _ in range(max(0, line_owed - 1))]
    armor_lines.append({"id": "sp_far", "roll": 1})
    armor_spec = {
        "base": head_base,
        "grade": len(cat["spire"]["grades"]) - 1,
        "enhance": max_enhance,
        "look": "",
        "lines": armor_lines,
        "sockets": [],
        "apex": "",
        "crest10": "",
        "custom": "",
    }
    engine.validate_gear_spec(armor_spec, cat, {}, 0, "selftest")
    summary = api.save({"action": "read"})
    if not summary.get("ok"):
        raise SystemExit("selftest read failed: %s" % summary.get("error"))
    print("read:", "%s/%s" % (summary["spire"]["gear_count"], summary["spire"]["rune_count"]),
          "combos", len(summary.get("comboRecords") or {}))
    manual = api.save({"action": "backup"})
    manual_names = [item.get("name") for item in manual.get("backups", [])]
    if not manual.get("ok") or not manual.get("backup") or manual.get("backup") not in manual_names:
        raise SystemExit("selftest manual backup failed: %s" % manual.get("error"))
    print("backup:", manual["backup"])
    if fresh is not None:
        if len(fresh.get("groups", [])) != 5:
            raise SystemExit("selftest fresh groups != 5")
    rune = {
        "key": "meteor_star_shower",
        "grade": 2,
        "crest": (cat.get("crestOrder") or [""])[0],
        "effect": "level_up",
        "effect_crest": "",
    }
    spec = {"runes": [rune], "baseSha256": summary["sha256"], "gameVersion": cat["version"]}
    result = api.save({"action": "apply", "spec": spec})
    if not result.get("ok") or not result.get("addedRunes"):
        raise SystemExit("selftest apply failed: %s" % result.get("error"))
    print("apply:", result["addedRunes"], result.get("backup"))
    restored = api.save({"action": "restore", "name": result.get("backup", "")})
    if not restored.get("ok"):
        raise SystemExit("selftest restore failed: %s" % restored.get("error"))
    print("restore:", restored["spire"]["gear_count"], restored["spire"]["rune_count"])
    print("Selftest ok")
    return {
        "ok": True,
        "savePath": save_path,
        "defaultSaveDirWin32": default_win32,
        "catalogVersion": cat.get("version"),
        "gearCount": summary["spire"]["gear_count"],
        "runeCount": summary["spire"]["rune_count"],
        "comboRecords": len(summary.get("comboRecords") or {}),
        "freshGroups": len(fresh.get("groups", [])) if fresh is not None else None,
        "manualBackup": manual.get("backup"),
        "addedRunes": result.get("addedRunes"),
        "backup": result.get("backup"),
        "restoredGearCount": restored["spire"]["gear_count"],
        "restoredRuneCount": restored["spire"]["rune_count"],
    }


def write_report(path, report):
    output = Path(path)
    output.parent.mkdir(parents=True, exist_ok=True)
    output.write_text(
        json.dumps(report, ensure_ascii=False, indent=2) + "\n",
        encoding="utf-8",
    )


def sync_test(pck_arg=None, save_arg=None, engine=None):
    pck = Path(pck_arg) if pck_arg else game_locate.find_game_pck()
    if not pck:
        raise SystemExit("未找到 GEARSMITH.pck；请用 --pck 指定")
    if not pck.is_file():
        raise SystemExit("游戏数据包不存在: %s" % pck)
    payload = game_sync.collect(pck)
    groups = payload.get("groups", [])
    catalog = payload.get("catalog")
    try:
        import compat
        supported_versions = compat.supported_game_versions()
    except Exception:
        supported_versions = []
    write = {
        "writeSupported": False,
        "writeMode": "blocked",
        "writeBlockedReason": "工坊目录未生成",
        "writeNotice": "",
        "writeSavePath": None,
    }
    if catalog:
        if engine is None:
            try:
                import save_engine as engine
            except Exception as exc:
                engine = None
                write["writeBlockedReason"] = "无法加载存档引擎: %s" % exc
        if engine is not None:
            try:
                save_path = os.path.abspath(os.path.expanduser(
                    save_arg or os.environ.get("FORGEGUIDE_SAVE") or engine.DEFAULT_SAVE
                ))
            except Exception as exc:
                save_path = None
                write["writeBlockedReason"] = "无法确定存档路径: %s" % exc
            if save_path:
                write["writeSavePath"] = save_path
                if not os.path.isfile(save_path):
                    write["writeMode"] = "unknown"
                    write["writeBlockedReason"] = "找不到存档，无法检查写入兼容性: %s" % save_path
                else:
                    try:
                        summary = engine.read_summary(save_path, catalog)
                        write = {
                            "writeSupported": summary.get("writeSupported"),
                            "writeMode": summary.get("writeMode"),
                            "writeBlockedReason": summary.get("writeBlockedReason") or "",
                            "writeNotice": summary.get("writeNotice") or "",
                            "writeSavePath": save_path,
                        }
                    except Exception as exc:
                        write["writeMode"] = "blocked"
                        write["writeBlockedReason"] = "读取存档检查写入兼容性失败: %s" % exc
    return {
        "ok": bool(catalog) and catalog.get("version") == payload.get("version"),
        "pck": str(pck),
        "version": payload.get("version"),
        "groups": [len(group) for group in groups],
        "catalogVersion": catalog.get("version") if catalog else None,
        "catalogItems": len(catalog.get("items", {})) if catalog else 0,
        "catalogAffixes": len(catalog.get("affixes", [])) if catalog else 0,
        "catalogRunes": len(catalog.get("runes", {})) if catalog else 0,
        "catalogError": payload.get("catalogError"),
        "supportedGameVersions": supported_versions,
        **write,
    }


def main(argv=None):
    parser = argparse.ArgumentParser(description=APP_TITLE)
    parser.add_argument("--selftest", action="store_true")
    parser.add_argument("--sync-test", action="store_true", help="read the installed game PCK and report the data version")
    parser.add_argument("--save", default=os.environ.get("FORGEGUIDE_SAVE"))
    parser.add_argument("--pck", help="path to GEARSMITH.pck (GUI sync or --sync-test)")
    parser.add_argument("--html")
    parser.add_argument("--catalog")
    parser.add_argument("--fresh")
    parser.add_argument("--report", help="write --selftest/--sync-test result as JSON")
    args = parser.parse_args(argv)

    root, html_path, catalog_path, fresh_path, engine = resource_paths()
    if args.html:
        html_path = Path(args.html)
    if args.catalog:
        catalog_path = Path(args.catalog)
    if args.fresh:
        fresh_path = Path(args.fresh)
    if args.sync_test:
        try:
            report = sync_test(args.pck, args.save, engine)
        except SystemExit as exc:
            if args.report:
                write_report(args.report, {"ok": False, "error": str(exc)})
            raise
        except Exception as exc:
            if args.report:
                write_report(
                    args.report,
                    {"ok": False, "error": "%s: %s" % (type(exc).__name__, exc)},
                )
            raise
        if args.report:
            write_report(args.report, report)
        print("sync %s: %s %s catalog %s" % (
            "ok" if report["ok"] else "incomplete",
            report["version"], report["groups"], report["catalogVersion"],
        ))
        if not report["ok"]:
            raise SystemExit(1)
        return
    catalog = load_catalog(catalog_path)
    if catalog_path:
        engine.CATALOG_PATH = str(catalog_path)
    fresh = load_json(fresh_path, "fresh.json") if fresh_path else None
    save_path = os.path.abspath(os.path.expanduser(args.save or engine.DEFAULT_SAVE))
    api = Api(save_path, catalog, engine)

    if args.selftest:
        try:
            report = selftest(api, save_path, catalog, fresh, engine)
        except SystemExit as exc:
            if args.report:
                write_report(args.report, {"ok": False, "error": str(exc), "savePath": save_path})
            raise
        except Exception as exc:
            if args.report:
                write_report(
                    args.report,
                    {"ok": False, "error": "%s: %s" % (type(exc).__name__, exc), "savePath": save_path},
                )
            raise
        if args.report:
            write_report(args.report, report)
        return
    if not html_path or not html_path.is_file():
        raise SystemExit("找不到 ForgeGuide.html，请先构建 outputs/ForgeGuide.html")
    run_gui(api, html_path, catalog, fresh, save_path, engine, pck_path=args.pck)


if __name__ == "__main__":
    main()
