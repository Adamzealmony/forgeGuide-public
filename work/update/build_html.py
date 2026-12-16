#!/usr/bin/python3
"""Regenerate outputs/ForgeGuide.html from the current templates.

Run from work/update/. Unlike the older prep.py this only rebuilds the HTML;
main.m is kept as the checked-in source of truth for the native side.
"""
from pathlib import Path as P
import json

s = P("before.html").read_text(encoding="utf-8")
raw = s.split("const data=")[1].split(",labels=")[0]
old = json.loads(raw)
with open("fresh.json", encoding="utf-8") as handle:
    fresh = json.load(handle)
for i, group in enumerate(fresh["groups"]):
    for o, prev in zip(group, old[i]):
        assert o["k"] == prev["k"]
        if "vol" in prev:
            o["vol"] = prev["vol"]
        if i == 3:
            o["g"] = prev["g"]
version = fresh["version"]
s = s.replace(raw, json.dumps(fresh["groups"], ensure_ascii=False, separators=(",", ":")))
s = s.replace("1.1.2", version)
s = s.replace("依据 " + version + " 正式版", "依据 '+gameVersion+' 正式版")
s = s.replace("let tab=0", "let gameVersion='" + version + "';let tab=0")
s = s.replace(
    "function refreshCombos",
    P("web.js").read_text(encoding="utf-8") + "\n" +
    P("perfect-core.js").read_text(encoding="utf-8") + "\n" +
    P("perfect-presets.js").read_text(encoding="utf-8") + "\n" +
    P("perfect-ui.js").read_text(encoding="utf-8") + "\n" +
    P("workshop.js").read_text(encoding="utf-8") + "\nfunction refreshCombos",
)
s = s.replace("source='2026-12-14", "source='2026-12-15")
import sys
out = P(sys.argv[1]) if len(sys.argv) > 1 else P("../../outputs/ForgeGuide.html")
out.parent.mkdir(parents=True, exist_ok=True)
with out.open("w", encoding="utf-8", newline="\n") as handle:
    handle.write(s)
print("wrote", out, len(s))
