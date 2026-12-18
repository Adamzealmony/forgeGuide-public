#!/usr/bin/env python3
"""Windows-side preflight, build and acceptance helper for ForgeGuide.

Run on 64-bit Windows with Python 3.11+:

    py -3 win\\windows_ready.py

The script never writes the real GEARSMITH save: every selftest uses a
temporary copy. It checks the Windows environment, builds ForgeGuide.exe with
PyInstaller, runs the source and frozen selftests, and optionally launches the
result. It also validates the runtime PCK sync (``--sync-test``) against the
installed game when available. Use ``--check-only`` to inspect the machine
without building.
"""
from __future__ import annotations

import argparse
import csv
import datetime
import hashlib
import importlib.util
import json
import locale
import os
import platform
import re
import shutil
import struct
import subprocess
import sys
import tempfile
import time
import traceback
from pathlib import Path

import game_locate

ROOT = Path(__file__).resolve().parent.parent
WIN = Path(__file__).resolve().parent
IS_WINDOWS = os.name == "nt"
DEFAULT_BUILD = "27377690"
WEBVIEW2_CLIENT = "{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}"

REQUIRED = [
    "outputs/ForgeGuide.html",
    "work/update/fresh.json",
    "work/update/sync/spire_catalog.json",
    "work/update/sync/save_engine.py",
    "work/update/sync/gear_evolution_rules.py",
    "work/update/sync/sync.py",
    "work/update/sync/pck.py",
    "work/update/sync/parse.py",
    "work/update/sync/tr.py",
    "work/update/sync/spire_catalog.py",
    "work/update/sync/spire_rules.py",
    "work/update/sync/compat.py",
    "work/update/sync/read.cjs",
    "win/forgeguide.py",
    "win/game_locate.py",
    "win/game_sync.py",
    "win/requirements.txt",
]
BUILD_INPUTS = [
    "outputs/ForgeGuide.html",
    "work/update/fresh.json",
    "work/update/sync/spire_catalog.json",
]


class StopRun(Exception):
    pass


class Run:
    def __init__(self):
        self.checks = []
        self.errors = []
        self.warnings = []

    def ok(self, name, detail=""):
        self._add("OK", name, detail)

    def warn(self, name, detail=""):
        self._add("WARN", name, detail)
        self.warnings.append("%s: %s" % (name, detail))

    def fail(self, name, detail=""):
        self._add("FAIL", name, detail)
        self.errors.append("%s: %s" % (name, detail))

    def stop(self, name, detail=""):
        self.fail(name, detail)
        raise StopRun()

    def _add(self, level, name, detail):
        self.checks.append({"level": level, "name": name, "detail": detail})
        print("[%s] %s%s" % (level, name, (": " + detail) if detail else ""))


def sha256_file(path):
    digest = hashlib.sha256()
    with open(path, "rb") as handle:
        for block in iter(lambda: handle.read(1024 * 1024), b""):
            digest.update(block)
    return digest.hexdigest()


def run_command(cmd, cwd=None, env=None, capture=False, check=True, timeout=None, echo=False):
    rendered = " ".join(str(item) for item in cmd)
    print("> " + rendered)
    kwargs = {}
    capture_file = None
    if capture:
        # A windowed PyInstaller EXE can deadlock when subprocess.PIPE is
        # attached to its std handles.  Redirect to a real file handle instead;
        # it still returns the same text for source and frozen commands.
        capture_file = tempfile.TemporaryFile()
        kwargs["stdout"] = capture_file
        kwargs["stderr"] = subprocess.STDOUT
    try:
        completed = subprocess.run(
            [str(item) for item in cmd],
            cwd=str(cwd) if cwd else None,
            env=env,
            timeout=timeout,
            **kwargs,
        )
    except subprocess.TimeoutExpired:
        if capture_file:
            capture_file.close()
        if check:
            raise RuntimeError("命令超时: " + rendered)
        return 124, ""
    except OSError as exc:
        if capture_file:
            capture_file.close()
        if check:
            raise RuntimeError("无法执行 %s: %s" % (rendered, exc))
        return 127, str(exc)

    text = ""
    if capture:
        capture_file.seek(0)
        data = capture_file.read()
        capture_file.close()
        encoding = "utf-8"
        if not (env and env.get("PYTHONIOENCODING")):
            encoding = locale.getpreferredencoding(False) or "utf-8"
        text = (data or b"").decode(encoding, errors="replace")
        if echo and text.strip():
            print(text.rstrip())
    if check and completed.returncode != 0:
        raise RuntimeError("命令失败（退出码 %d）: %s" % (completed.returncode, rendered))
    return completed.returncode, text


def read_registry(hive, path, name):
    import winreg

    with winreg.OpenKey(hive, path, 0, winreg.KEY_READ) as key:
        value, _kind = winreg.QueryValueEx(key, name)
    return value


def webview2_version():
    if not IS_WINDOWS:
        return None
    import winreg

    targets = [
        (winreg.HKEY_LOCAL_MACHINE, "SOFTWARE\\WOW6432Node\\Microsoft\\EdgeUpdate\\Clients\\" + WEBVIEW2_CLIENT),
        (winreg.HKEY_LOCAL_MACHINE, "SOFTWARE\\Microsoft\\EdgeUpdate\\Clients\\" + WEBVIEW2_CLIENT),
        (winreg.HKEY_CURRENT_USER, "SOFTWARE\\Microsoft\\EdgeUpdate\\Clients\\" + WEBVIEW2_CLIENT),
    ]
    for hive, path in targets:
        try:
            version = read_registry(hive, path, "pv")
        except OSError:
            continue
        if version:
            return str(version)
    return None


def running_game_processes():
    if not IS_WINDOWS:
        return []
    completed = subprocess.run(
        ["tasklist", "/FO", "CSV", "/NH"],
        stdout=subprocess.PIPE,
        stderr=subprocess.DEVNULL,
        check=False,
    )
    if completed.returncode != 0:
        return []
    text = completed.stdout.decode(locale.getpreferredencoding(False) or "utf-8", errors="replace")
    names = []
    for row in csv.reader(text.splitlines()):
        if row and "gearsmith" in row[0].lower():
            names.append(row[0])
    return sorted(set(names))


def default_save_candidates():
    env_save = os.environ.get("FORGEGUIDE_SAVE")
    if env_save:
        yield Path(env_save).expanduser()
    if IS_WINDOWS:
        for base in (os.environ.get("APPDATA"), os.environ.get("LOCALAPPDATA")):
            if base:
                yield Path(base) / "Godot" / "app_userdata" / "GEARSMITH" / "legacy.cfg"
    else:
        yield Path.home() / "Library" / "Application Support" / "Godot" / "app_userdata" / "GEARSMITH" / "legacy.cfg"


def locate_save(explicit):
    if explicit:
        path = Path(explicit).expanduser()
        return path if path.is_file() else None
    for candidate in default_save_candidates():
        if candidate.is_file():
            return candidate
    return None


def check_required_files(run):
    missing = [name for name in REQUIRED if not (ROOT / name).is_file()]
    if missing:
        run.stop("required-files", "缺少: " + ", ".join(missing))
    run.ok("required-files", "HTML、fresh.json、工坊目录、存档引擎和 Windows 壳均存在")


def check_data_versions(run):
    fresh = json.loads((ROOT / "work/update/fresh.json").read_text(encoding="utf-8"))
    catalog = json.loads((ROOT / "work/update/sync/spire_catalog.json").read_text(encoding="utf-8"))
    html = (ROOT / "outputs/ForgeGuide.html").read_text(encoding="utf-8")
    groups = fresh.get("groups", [])
    if len(groups) != 5:
        run.stop("data", "fresh.json 应为 5 组数据，实际 %d 组" % len(groups))
    version = fresh.get("version")
    if not version or version != catalog.get("version"):
        run.stop("data", "fresh.json 版本 %s 与工坊目录版本 %s 不一致" % (version, catalog.get("version")))
    if "function installWorkshopCatalog" not in html or version not in html:
        run.stop("data", "ForgeGuide.html 缺少工坊/版本标记，请重新构建 HTML")
    run.ok("data", "%s，5 组 %s；HTML 与工坊目录版本一致" % (
        version,
        "/".join(str(len(group)) for group in groups),
    ))


def check_environment(run, args):
    bits = struct.calcsize("P") * 8
    run.ok("platform", "%s %s (%s), Python %s (%d-bit)" % (
        platform.system(), platform.release(), platform.machine(),
        sys.version.split()[0], bits,
    ))
    if IS_WINDOWS:
        if sys.version_info < (3, 11) or bits != 64:
            run.stop("python", "需要 64 位 Python 3.11 或更高版本")
        else:
            run.ok("python", sys.executable)
        version = webview2_version()
        if version:
            run.ok("webview2", "Edge WebView2 Runtime " + version)
        else:
            run.warn("webview2", "未在注册表找到 WebView2 Runtime；可执行文件能构建，但 GUI 需要它：https://developer.microsoft.com/microsoft-edge/webview2/")
    else:
        run.warn("platform", "当前不是 Windows：跳过 WebView2、tasklist、Steam 和 EXE 检查")


def check_steam(run, args):
    if not IS_WINDOWS:
        return
    root = game_locate.find_steam_root()
    if root is None:
        run.warn("steam", "未找到 Steam；无法核对游戏 Build ID 和安装路径")
        return
    run.ok("steam", str(root))
    manifest = game_locate.find_game_manifest(root)
    if manifest is None:
        run.warn("steam-game", "未在 Steam 库找到 GEARSMITH 的 appmanifest_5467120.acf")
        return
    build = manifest.get("buildid") or "未知"
    if str(args.expected_build) not in ("", "0") and build != "未知" and build != str(args.expected_build):
        detail = "游戏 Build %s 与仓库快照 Build %s 不一致；运行时会用实际 PCK 重读资料，下面会跑同步自测验证" % (
            build, args.expected_build,
        )
        run.warn("steam-game", detail)
    elif build != "未知":
        run.ok("steam-game", "Build " + build)
    else:
        run.warn("steam-game", "无法从 appmanifest 读取 buildid")
    if manifest.get("exes"):
        run.ok("game-exes", ", ".join(manifest["exes"]))
    else:
        run.warn("game-exes", "未列出游戏目录的 EXE（仅提示进程名，可忽略）")


def check_processes(run):
    if not IS_WINDOWS:
        return
    names = running_game_processes()
    if not names:
        run.warn("game-process", "未检测到 GEARSMITH 进程；验证运行检测时请启动游戏后重跑 --check-only")
        return
    run.ok("game-process", "当前运行: " + ", ".join(names))
    sys.path.insert(0, str(ROOT / "work/update/sync"))
    try:
        import save_engine
        detected = save_engine.game_running()
    except Exception as exc:
        run.fail("game-process", "无法导入存档引擎检测进程: %s" % exc)
        return
    if detected:
        run.ok("game-process", "save_engine.game_running()=True，运行中会禁用写入")
    else:
        run.fail("game-process", "进程存在但 save_engine.game_running()=False；请检查是否有权限运行 tasklist")


def check_save(run, args, temp_dir):
    save = locate_save(args.save)
    if args.save and save is None:
        run.stop("save", "指定的存档不存在: %s" % args.save)
    if save is None:
        run.warn("save", "未找到 legacy.cfg；跳过源码/EXE 自测。可用 --save 指定副本路径")
        return None
    original_hash = sha256_file(save)
    run.ok("save", "%s (%d 字节, sha256 %s...)" % (save, save.stat().st_size, original_hash[:12]))
    source_copy = Path(temp_dir) / "source-legacy.cfg"
    shutil.copy2(str(save), str(source_copy))
    run.ok("save-copy", "自测将使用临时副本: " + str(source_copy))
    return {"original": save, "originalHash": original_hash, "sourceCopy": source_copy}


def run_selftest(run, temp_dir, label, command, env, timeout):
    report_path = Path(temp_dir) / ("%s-report.json" % label)
    command = list(command) + ["--report", str(report_path)]
    code, text = run_command(command, cwd=ROOT, env=env, capture=True, check=False, timeout=timeout, echo=True)
    report = None
    if report_path.is_file():
        try:
            report = json.loads(report_path.read_text(encoding="utf-8"))
        except Exception as exc:
            run.fail(label, "自测报告无法解析: %s" % exc)
            return
    if code != 0 or not report or not report.get("ok"):
        error = (report or {}).get("error") or text.strip() or (
            "退出码 %d，但没有生成自测报告" % code
        )
        run.fail(label, str(error))
        return
    run.ok(label, "catalog %s，读 %s/%s，组合记录 %s，新增符文 %s，恢复 %s/%s" % (
        report.get("catalogVersion"),
        report.get("gearCount"), report.get("runeCount"),
        report.get("comboRecords"),
        report.get("addedRunes"),
        report.get("restoredGearCount"), report.get("restoredRuneCount"),
    ))


def check_source_selftest(run, save_info, temp_dir):
    if not save_info:
        run.warn("source-selftest", "无存档副本，跳过")
        return
    env = os.environ.copy()
    env["PYTHONIOENCODING"] = "utf-8"
    env["TEMP"] = str(temp_dir)
    env["TMP"] = str(temp_dir)
    run_selftest(
        run, temp_dir, "source-selftest",
        [sys.executable, str(WIN / "forgeguide.py"), "--selftest", "--save", str(save_info["sourceCopy"])],
        env, 180,
    )
    if save_info["original"].is_file() and sha256_file(save_info["original"]) != save_info["originalHash"]:
        run.stop("save-unchanged", "正式存档哈希发生变化，脚本已中止")


def check_build(run, args, temp_dir):
    exe = WIN / "dist" / "ForgeGuide.exe"
    if args.check_only:
        run.warn("build", "按 --check-only 跳过")
        return exe if exe.is_file() else None
    if args.skip_build:
        run.warn("build", "按 --skip-build 跳过")
        return exe if exe.is_file() else None
    if not IS_WINDOWS:
        run.warn("build", "非 Windows 不能生成 .exe；请在有 Windows 的机器上运行本脚本")
        return None
    if not args.skip_install:
        pip = [sys.executable, "-m", "pip", "install", "--upgrade"]
        if sys.prefix == sys.base_prefix:
            pip.append("--user")
        pip.extend(["-r", str(WIN / "requirements.txt")])
        code, _ = run_command(pip, check=False)
        if code != 0:
            run.stop("dependencies", "pip 安装失败，见上方输出")
        run.ok("dependencies", "pywebview / pyinstaller 已安装或更新")
    else:
        run.warn("dependencies", "按 --skip-install 跳过安装")
    env = os.environ.copy()
    env["PYTHONIOENCODING"] = "utf-8"
    env["TEMP"] = str(temp_dir)
    env["TMP"] = str(temp_dir)
    code, output = run_command(
        [sys.executable, "-c",
         "import webview, PyInstaller\n"
         "from importlib.metadata import version\n"
         "print('pywebview', version('pywebview'), 'PyInstaller', version('pyinstaller'))"],
        env=env, capture=True, check=False,
    )
    if code != 0:
        run.stop("dependencies", output.strip() or "无法导入 webview / PyInstaller")
    run.ok("dependencies", output.strip())
    def pyinstaller_command(name, admin=False):
        command = [
            sys.executable, "-m", "PyInstaller",
            "--noconfirm", "--clean", "--onefile", "--windowed", "--name", name,
        ]
        if admin:
            command.append("--uac-admin")
        command.extend([
            "--paths", str(ROOT / "work/update/sync"),
            "--add-data", str(ROOT / "outputs/ForgeGuide.html") + ";.",
            "--add-data", str(ROOT / "work/update/sync/spire_catalog.json") + ";.",
            "--add-data", str(ROOT / "work/update/fresh.json") + ";.",
            "--add-data", str(ROOT / "work/update/sync/read.cjs") + ";.",
            "--hidden-import", "save_engine",
            "--hidden-import", "gear_evolution_rules",
            "--hidden-import", "sync",
            "--hidden-import", "pck",
            "--hidden-import", "parse",
            "--hidden-import", "tr",
            "--hidden-import", "spire_catalog",
            "--hidden-import", "spire_rules",
            "--hidden-import", "compat",
            "--hidden-import", "game_locate",
            "--hidden-import", "game_sync",
            "--hidden-import", "zstandard",
            "--collect-all", "webview",
            "--collect-all", "clr_loader",
            "--collect-all", "pythonnet",
            "--collect-all", "zstandard",
            "--distpath", str(WIN / "dist"),
            "--workpath", str(WIN / "build"),
            "--specpath", str(WIN),
            str(WIN / "forgeguide.py"),
        ])
        return command

    code, _ = run_command(pyinstaller_command("ForgeGuide"), cwd=WIN, check=False)
    if code != 0 or not exe.is_file():
        run.stop("build", "PyInstaller 失败或未生成 dist\\ForgeGuide.exe")
    run.ok("build", "%s (%.1f MB)" % (exe, exe.stat().st_size / 1048576.0))
    digest = sha256_file(exe)
    (Path(str(exe) + ".sha256")).write_text("%s *%s\n" % (digest, exe.name), encoding="utf-8")
    run.ok("exe-sha256", digest)
    admin_exe = WIN / "dist" / "ForgeGuide-Admin.exe"
    if args.no_admin:
        run.warn("admin-build", "按 --no-admin 跳过管理员版构建")
    else:
        code, _ = run_command(
            pyinstaller_command("ForgeGuide-Admin", admin=True),
            cwd=WIN,
            check=False,
        )
        if code != 0 or not admin_exe.is_file():
            run.stop("admin-build", "PyInstaller 失败或未生成 dist\\ForgeGuide-Admin.exe")
        run.ok("admin-build", "%s (%.1f MB, UAC requireAdministrator)" % (
            admin_exe, admin_exe.stat().st_size / 1048576.0,
        ))
        admin_digest = sha256_file(admin_exe)
        (Path(str(admin_exe) + ".sha256")).write_text(
            "%s *%s\n" % (admin_digest, admin_exe.name), encoding="utf-8",
        )
        run.ok("admin-exe-sha256", admin_digest)
    return exe


def check_frozen_selftest(run, exe, save_info, temp_dir, args):
    if not IS_WINDOWS:
        return
    if not exe or not exe.is_file():
        run.warn("frozen-selftest", "没有 dist\\ForgeGuide.exe，跳过")
        return
    if args.check_only:
        run.warn("frozen-selftest", "按 --check-only 跳过")
        return
    if not save_info:
        run.warn("frozen-selftest", "无存档副本，跳过")
        return
    frozen_copy = Path(temp_dir) / "frozen-legacy.cfg"
    shutil.copy2(str(save_info["original"]), str(frozen_copy))
    env = os.environ.copy()
    env["PYTHONIOENCODING"] = "utf-8"
    env["TEMP"] = str(temp_dir)
    env["TMP"] = str(temp_dir)
    # Windowed EXE has no console; --report is the reliable result channel.
    run_selftest(
        run, temp_dir, "frozen-selftest",
        [str(exe), "--selftest", "--save", str(frozen_copy)],
        env, 300,
    )
    if save_info["original"].is_file() and sha256_file(save_info["original"]) != save_info["originalHash"]:
        run.stop("save-unchanged", "正式存档哈希发生变化，脚本已中止")


def run_sync_test(run, temp_dir, label, command, env, timeout):
    report_path = Path(temp_dir) / ("%s-report.json" % label)
    command = list(command) + ["--report", str(report_path)]
    code, text = run_command(command, cwd=ROOT, env=env, capture=True, check=False, timeout=timeout, echo=True)
    report = None
    if report_path.is_file():
        try:
            report = json.loads(report_path.read_text(encoding="utf-8"))
        except Exception as exc:
            run.fail(label, "同步报告无法解析: %s" % exc)
            return
    if code != 0 or not report or not report.get("ok"):
        error = (report or {}).get("error") or text.strip() or "退出码 %d" % code
        run.fail(label, str(error))
        return
    run.ok(label, "PCK %s，version %s，groups %s，catalog %s" % (
        report.get("pck"), report.get("version"), report.get("groups"),
        report.get("catalogVersion"),
    ))
    if report.get("writeSupported"):
        mode = report.get("writeMode") or "verified"
        if mode == "compatible":
            run.warn(
                label + "-write",
                "游戏 %s 未单独验证；%s" % (
                    report.get("version"),
                    report.get("writeNotice") or "存档与目录兼容，按兼容模式允许写入",
                ),
            )
        else:
            run.ok(label + "-write", "写入兼容性检查通过（%s）" % mode)
    else:
        reason = report.get("writeBlockedReason") or "写入兼容性未确认"
        supported = report.get("supportedGameVersions")
        if supported:
            reason += "（已验证版本: %s）" % supported
        run.warn(label + "-write", reason)


def check_sync(run, exe, temp_dir, args, save_info):
    if not IS_WINDOWS:
        return
    if args.pck:
        pck = Path(args.pck).expanduser()
        if not pck.is_file():
            run.fail("game-pck", "指定的 PCK 不存在: %s" % pck)
            return
    else:
        pck = game_locate.find_game_pck()
        if not pck or not Path(pck).is_file():
            run.warn("game-pck", "未找到 GEARSMITH.pck；跳过数据同步自测（可用 --pck 指定）")
            return
    pck = Path(pck)
    run.ok("game-pck", str(pck))
    env = os.environ.copy()
    env["PYTHONIOENCODING"] = "utf-8"
    env["TEMP"] = str(temp_dir)
    env["TMP"] = str(temp_dir)
    save_args = []
    if save_info and save_info.get("sourceCopy"):
        save_args = ["--save", str(save_info["sourceCopy"])]
    backend_available = importlib.util.find_spec("zstandard") is not None or shutil.which("node") is not None
    if backend_available:
        run_sync_test(
            run, temp_dir, "source-sync",
            [sys.executable, str(WIN / "forgeguide.py"), "--sync-test", "--pck", str(pck)] + save_args,
            env, 300,
        )
    else:
        run.warn("source-sync", "缺少 zstandard 和 Node，跳过源码同步自测；完整打包会先安装 requirements")
    if args.check_only:
        run.warn("frozen-sync", "按 --check-only 跳过")
    elif exe and exe.is_file():
        run_sync_test(
            run, temp_dir, "frozen-sync",
            [str(exe), "--sync-test", "--pck", str(pck)] + save_args,
            env, 300,
        )
    else:
        run.warn("frozen-sync", "没有 dist\\ForgeGuide.exe，跳过")


def launch_exe(run, exe):
    if not IS_WINDOWS:
        return
    if not exe or not exe.is_file():
        run.fail("launch", "没有可启动的 dist\\ForgeGuide.exe")
        return
    try:
        proc = subprocess.Popen([str(exe)], cwd=str(WIN))
    except OSError as exc:
        run.fail("launch", str(exc))
        return
    time.sleep(3)
    if proc.poll() is not None:
        run.fail("launch", "进程立即退出，退出码 %s" % proc.returncode)
    else:
        run.ok("launch", "已启动，PID %d；请手动检查界面、工坊和收藏" % proc.pid)


def write_report(run, report_path, args, started, temp_dir):
    payload = {
        "ok": len(run.errors) == 0,
        "generatedAt": datetime.datetime.now().isoformat(timespec="seconds"),
        "platform": sys.platform,
        "python": sys.version,
        "options": {
            "check_only": args.check_only,
            "skip_build": args.skip_build,
            "skip_install": args.skip_install,
            "launch": args.launch,
            "no_admin": args.no_admin,
            "expected_build": args.expected_build,
        },
        "checks": run.checks,
        "errors": run.errors,
        "warnings": run.warnings,
        "tempDir": str(temp_dir) if args.keep_temp else "",
        "elapsedSeconds": round(time.time() - started, 1),
    }
    report_path.parent.mkdir(parents=True, exist_ok=True)
    report_path.write_text(json.dumps(payload, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


def main(argv=None):
    parser = argparse.ArgumentParser(description="ForgeGuide Windows preflight/build/verify")
    parser.add_argument("--check-only", action="store_true", help="check and source-selftest only; do not install/build")
    parser.add_argument("--skip-build", action="store_true", help="skip PyInstaller; still test an existing EXE if present")
    parser.add_argument("--skip-install", action="store_true", help="skip pip install")
    parser.add_argument("--launch", action="store_true", help="launch dist\\ForgeGuide.exe after successful checks")
    parser.add_argument("--no-admin", action="store_true", help="skip the separate UAC-admin EXE build")
    parser.add_argument("--save", help="path to a legacy.cfg copy; defaults to the Windows game save")
    parser.add_argument("--pck", help="path to GEARSMITH.pck; defaults to the installed game")
    parser.add_argument("--expected-build", default=DEFAULT_BUILD, help="expected Steam buildid; 0 disables the check")
    parser.add_argument("--report", help="report JSON path (default: win\\dist\\windows-report.json)")
    parser.add_argument("--keep-temp", action="store_true", help="keep temporary save copies")
    args = parser.parse_args(argv)

    started = time.time()
    run = Run()
    report_path = Path(args.report) if args.report else WIN / "dist" / "windows-report.json"
    # Keep the frozen one-file self-tests' extraction directory on the repo
    # drive.  Some managed Windows environments block a packaged bootloader
    # from creating its _MEI folder under the normal user TEMP, which shows up
    # as "Could not create temporary directory!" even though the EXE itself is
    # fine when launched normally.
    temp_parent = WIN / ".tmp"
    temp_parent.mkdir(parents=True, exist_ok=True)
    temp_dir = Path(tempfile.mkdtemp(prefix="forgeguide-windows-", dir=str(temp_parent)))
    print("ForgeGuide Windows helper")
    print("repo:", ROOT)
    print("temp:", temp_dir)
    try:
        check_environment(run, args)
        check_required_files(run)
        check_data_versions(run)
        check_steam(run, args)
        check_processes(run)
        save_info = check_save(run, args, temp_dir)
        check_source_selftest(run, save_info, temp_dir)
        if run.errors:
            raise StopRun()
        exe = check_build(run, args, temp_dir)
        check_sync(run, exe, temp_dir, args, save_info)
        check_frozen_selftest(run, exe, save_info, temp_dir, args)
        if args.launch and not run.errors:
            launch_exe(run, exe)
    except StopRun:
        pass
    except KeyboardInterrupt:
        run.fail("interrupted", "用户中断")
    except Exception as exc:
        run.fail("unexpected", "%s: %s" % (type(exc).__name__, exc))
        traceback.print_exc()
    finally:
        write_report(run, report_path, args, started, temp_dir)
        print("\n报告:", report_path)
        print("结果:", "通过" if not run.errors else "失败（%d 项）" % len(run.errors))
        if run.warnings:
            print("警告:", len(run.warnings), "项")
        if args.keep_temp:
            print("临时目录保留:", temp_dir)
        else:
            shutil.rmtree(str(temp_dir), ignore_errors=True)
            try:
                temp_parent.rmdir()
            except OSError:
                pass
    return 0 if not run.errors else 1


if __name__ == "__main__":
    sys.exit(main())
