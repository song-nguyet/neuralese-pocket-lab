#!/usr/bin/env python3
"""Mirror the canonical Neuralese Academy directory into the Pocket Lab assets.

Usage:
    python3 scripts/sync_academy_assets.py \
        --source /path/to/song-nguyet.github.io \
        --destination app/src/main/assets/academy

Only the canonical <source>/academy directory is copied. Relative paths are
preserved verbatim so academy/lab.html can keep loading ../index.html.
"""

from __future__ import annotations

import argparse
import hashlib
import json
import shutil
import subprocess
import sys
from pathlib import Path

REQUIRED_FILES = (
    "index.html",
    "app.mjs",
    "content.mjs",
    "runtime.mjs",
    "experiments.mjs",
    "styles.css",
    "lab.html",
)
MANIFEST_NAME = "ACADEMY_BUILD.json"


def sha256(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as handle:
        for chunk in iter(lambda: handle.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


def git_head(source_root: Path, academy_dir: Path) -> str | None:
    for candidate in (source_root, academy_dir):
        try:
            result = subprocess.run(
                ["git", "-C", str(candidate), "rev-parse", "HEAD"],
                check=True,
                capture_output=True,
                text=True,
            )
        except (OSError, subprocess.CalledProcessError):
            continue
        commit = result.stdout.strip()
        if commit:
            return commit
    return None


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--source", required=True, help="canonical repository root containing academy/")
    parser.add_argument("--destination", required=True, help="target asset directory for the mirror")
    args = parser.parse_args(argv)

    source_root = Path(args.source).expanduser().resolve()
    academy_dir = source_root / "academy"
    destination = Path(args.destination).expanduser().resolve()

    if not academy_dir.is_dir():
        print(f"error: canonical academy directory not found: {academy_dir}", file=sys.stderr)
        return 1

    missing = [name for name in REQUIRED_FILES if not (academy_dir / name).is_file() or (academy_dir / name).stat().st_size == 0]
    if missing:
        print(f"error: canonical academy is missing required files: {', '.join(missing)}", file=sys.stderr)
        return 1

    if destination == academy_dir or academy_dir in destination.parents:
        print("error: destination must not be inside the canonical academy directory", file=sys.stderr)
        return 1

    if destination.exists():
        shutil.rmtree(destination)
    destination.mkdir(parents=True, exist_ok=True)

    entries: list[dict[str, object]] = []
    for source_file in sorted(academy_dir.rglob("*")):
        if not source_file.is_file():
            continue
        relative = source_file.relative_to(academy_dir)
        if relative.name == MANIFEST_NAME:
            continue
        target = destination / relative
        target.parent.mkdir(parents=True, exist_ok=True)
        shutil.copy2(source_file, target)
        entries.append(
            {
                "path": relative.as_posix(),
                "size": target.stat().st_size,
                "sha256": sha256(target),
            }
        )

    manifest = {
        "sourceCommit": git_head(source_root, academy_dir),
        "source": "academy/",
        "files": entries,
    }
    manifest_path = destination / MANIFEST_NAME
    manifest_path.write_text(json.dumps(manifest, indent=2, ensure_ascii=True) + "\n", encoding="utf-8")
    print(f"synced {len(entries)} files from {academy_dir} to {destination} (source commit {manifest['sourceCommit']})")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
