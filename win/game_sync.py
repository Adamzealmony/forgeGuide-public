"""Runtime guide-data refresh for the Windows shell.

The macOS app re-runs ``sync/sync.py`` when the game PCK changes. The Windows
shell now does the same in a background thread: read the installed PCK, build
the five data groups, and inject them via ``installData()``. If anything fails,
the bundled snapshot stays in use.
"""
from __future__ import annotations

import datetime
import json
import os
import threading
from pathlib import Path

import game_locate

SYNC_OK = "已同步本机游戏"
SYNC_PARTIAL = "手册已更新，工坊目录未更新"
SYNC_FAILED = "同步失败 · 沿用内置资料"
SYNC_MISSING = "未找到游戏数据 · 使用内置资料"
LOG_LIMIT = 256 * 1024


def log_sync(message):
    base = os.environ.get("LOCALAPPDATA") or os.environ.get("APPDATA")
    if not base:
        return
    try:
        folder = Path(base) / "ForgeGuide"
        folder.mkdir(parents=True, exist_ok=True)
        path = folder / "sync.log"
        if path.is_file() and path.stat().st_size > LOG_LIMIT:
            path.write_text("", encoding="utf-8")
        stamp = datetime.datetime.now().strftime("%Y-%m-%d %H:%M:%S")
        with open(path, "a", encoding="utf-8") as handle:
            handle.write("%s %s\n" % (stamp, message.replace("\n", " ")[:2000]))
    except OSError:
        pass


def collect(pck_path):
    import sync as guide_sync

    return guide_sync.collect(pck_path=str(pck_path))


def js_payload(payload):
    return json.dumps(payload, ensure_ascii=False, separators=(",", ":"))


def _note(window, message):
    try:
        window.evaluate_js("syncNote(%s)" % json.dumps(message, ensure_ascii=False))
    except Exception:
        pass


def _block(window, reason):
    try:
        window.evaluate_js("setShopExternalWriteBlock(%s)" % json.dumps(reason, ensure_ascii=False))
    except Exception:
        pass


def _watch(window, stop_event, pck_path, interval, on_catalog):
    pck = Path(pck_path) if pck_path else None
    last_stamp = None
    last_error = None
    last_note = None
    tried = False

    def note(message):
        nonlocal last_note
        if message != last_note:
            last_note = message
            _note(window, message)

    while not stop_event.is_set():
        if not tried:
            note("正在检查游戏数据…")
            tried = True
        try:
            if pck is None or not pck.is_file():
                pck = game_locate.find_game_pck()
            if pck is None:
                raise FileNotFoundError("未找到 GEARSMITH.pck")
            stat = pck.stat()
            stamp = (stat.st_mtime_ns, stat.st_size)
            if stamp != last_stamp:
                payload = collect(pck)
                if payload.get("catalog") and on_catalog is not None:
                    on_catalog(payload["catalog"])
                window.evaluate_js("applySyncPayload(%s);" % js_payload(payload))
                last_stamp = stamp
                last_note = SYNC_OK if payload.get("catalog") else SYNC_PARTIAL
                log_sync("synced version %s groups %s catalog %s" % (
                    payload.get("version"),
                    [len(group) for group in payload.get("groups", [])],
                    "ok" if payload.get("catalog") else "missing",
                ))
                if last_error is not None:
                    log_sync("recovered from: " + last_error)
                    last_error = None
        except FileNotFoundError as exc:
            message = str(exc) or "未找到 GEARSMITH.pck"
            if message != last_error:
                log_sync("sync unavailable: " + message)
                last_error = message
            note(SYNC_MISSING)
            _block(window, "未找到游戏数据，写入已禁用")
            pck = None
        except Exception as exc:
            message = "%s: %s" % (type(exc).__name__, exc)
            if message != last_error:
                log_sync("sync failed: " + message)
                last_error = message
            note(SYNC_FAILED)
            _block(window, "游戏资料同步失败，写入已禁用")
            pck = None
        stop_event.wait(interval)


def start_watcher(window, stop_event, pck_path=None, interval=15, on_catalog=None):
    thread = threading.Thread(
        target=_watch,
        args=(window, stop_event, pck_path, interval, on_catalog),
        name="forgeguide-sync",
        daemon=True,
    )
    thread.start()
    return thread
