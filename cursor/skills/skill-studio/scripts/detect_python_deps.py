#!/usr/bin/env python3
"""Print third-party imports under a skill directory and the pip command.

Stdlib modules are ignored via sys.stdlib_module_names. Known import names
that do not match the pip distribution are mapped below. If pip cannot run,
the printed packages and command are still the install step.
"""

from __future__ import annotations

import ast
import json
import sys
from pathlib import Path

PIP_NAMES = {
    "yaml": "pyyaml",
    "dotenv": "python-dotenv",
    "cv2": "opencv-python",
    "sklearn": "scikit-learn",
    "PIL": "pillow",
    "bs4": "beautifulsoup4",
    "psycopg2": "psycopg2-binary",
    "psycopg": "psycopg[binary]",
    "sqlalchemy": "sqlalchemy",
    "alembic": "alembic",
    "requests": "requests",
    "httpx": "httpx",
    "rich": "rich",
    "click": "click",
    "jinja2": "Jinja2",
    "pytest": "pytest",
}

SKIP_DIRS = {"node_modules", ".git", "__pycache__", "dist", "build", ".venv", "venv"}


def imported_modules(path: Path) -> set[str]:
    try:
        tree = ast.parse(path.read_text(encoding="utf-8"))
    except (OSError, SyntaxError, UnicodeError):
        return set()
    found: set[str] = set()
    for node in ast.walk(tree):
        if isinstance(node, ast.Import):
            for alias in node.names:
                found.add(alias.name.split(".")[0])
        elif isinstance(node, ast.ImportFrom) and node.module and node.level == 0:
            found.add(node.module.split(".")[0])
    return found


def detect(root: Path) -> dict:
    local: set[str] = set()
    files: list[Path] = []
    for path in root.rglob("*.py"):
        if any(part in SKIP_DIRS for part in path.parts):
            continue
        local.add(path.stem)
        files.append(path)
    packages: set[str] = set()
    for path in files:
        for name in imported_modules(path):
            if name in sys.stdlib_module_names or name in sys.builtin_module_names or name in local:
                continue
            packages.add(PIP_NAMES.get(name, name))
    ordered = sorted(packages)
    command = ("pip install " + " ".join(ordered)) if ordered else ""
    note = (
        "no third-party imports"
        if not ordered
        else "install when the network allows; if pip cannot run, keep this command"
    )
    return {"packages": ordered, "command": command, "note": note}


def main() -> int:
    root = Path(sys.argv[1] if len(sys.argv) > 1 else ".")
    if not root.is_dir():
        print(f"not a directory: {root}", file=sys.stderr)
        return 2
    json.dump(detect(root), sys.stdout, ensure_ascii=False)
    sys.stdout.write("\n")
    return 0


if __name__ == "__main__":
    sys.exit(main())
