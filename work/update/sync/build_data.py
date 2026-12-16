#!/usr/bin/env python3
"""Generate local guide and workshop snapshots from the installed game PCK.

The repository intentionally does not contain live game data. Run this once
before building, and again after a game update. The generated files are
ignored by git:

  work/update/fresh.json
  work/update/sync/spire_catalog.json
"""
from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
UPDATE = HERE.parent
sys.path.insert(0, str(HERE))

import sync  # noqa: E402


def main(argv=None):
    parser = argparse.ArgumentParser(description="Build ForgeGuide data from GEARSMITH.pck")
    parser.add_argument("--pck", help="path to GEARSMITH.pck (can also use GEARSMITH_PCK)")
    args = parser.parse_args(argv)
    payload = sync.collect(args.pck)
    if payload.get("catalogError"):
        raise SystemExit("catalog build failed: " + payload["catalogError"])
    catalog = payload.pop("catalog", None)
    if not catalog:
        raise SystemExit("catalog was not produced; check the PCK and sync modules")
    (UPDATE / "fresh.json").write_text(
        json.dumps(payload, ensure_ascii=False, separators=(",", ":")),
        encoding="utf-8",
    )
    (HERE / "spire_catalog.json").write_text(
        json.dumps(catalog, ensure_ascii=False, separators=(",", ":")),
        encoding="utf-8",
    )
    print("wrote", UPDATE / "fresh.json", "and", HERE / "spire_catalog.json")


if __name__ == "__main__":
    main()
