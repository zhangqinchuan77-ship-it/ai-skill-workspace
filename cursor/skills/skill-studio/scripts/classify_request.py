#!/usr/bin/env python3
"""Score a skill request and print the winning type as JSON.

Weights match src/lib/generate.js. Highest score wins. Ties break in the
order of RULES: database, git/PR, deploy, review, test, docs.
"""

from __future__ import annotations

import json
import re
import sys

# ASCII lookarounds so a Latin keyword still matches beside Chinese text.
B = r"(?<![A-Za-z0-9_])"
E = r"(?![A-Za-z0-9_])"

RULES: list[tuple[str, list[tuple[str, int]]]] = [
    (
        "database",
        [
            (r"数据库", 5),
            (r"迁移", 4),
            (r"建表", 4),
            (r"改表", 4),
            (r"唯一索引", 3),
            (B + r"migrations?" + E, 4),
            (B + r"alembic" + E, 4),
            (B + r"sqlalchemy" + E, 4),
            (B + r"orm" + E, 3),
            (B + r"sql" + E, 3),
            (r"postgres|mysql|sqlite", 2),
            (r"create table", 4),
            (r"alter table", 4),
        ],
    ),
    (
        "git",
        [
            (r"pull request", 4),
            (r"合并请求", 4),
            (B + r"pr" + E, 3),
            (B + r"git" + E, 3),
            (r"分支", 2),
            (B + r"commit" + E, 2),
        ],
    ),
    (
        "deploy",
        [
            (r"部署", 4),
            (r"发布", 3),
            (r"上线", 3),
            (r"回滚", 3),
            (B + r"deploy(?:ment|ing|s)?" + E, 4),
            (r"rollback", 3),
            (r"kubernetes|docker", 2),
        ],
    ),
    (
        "review",
        [
            (r"代码审查", 6),
            (r"审查", 5),
            (B + r"review" + E, 4),
            (B + r"lint" + E, 2),
        ],
    ),
    (
        "test",
        [
            (r"测试", 3),
            (B + r"pytest" + E, 4),
            (B + r"vitest" + E, 4),
            (B + r"e2e" + E, 3),
            (r"覆盖率", 2),
            (B + r"tests?" + E, 2),
        ],
    ),
    (
        "docs",
        [
            (r"文档", 4),
            (r"说明书", 3),
            (B + r"readme" + E, 3),
            (B + r"docs?" + E, 3),
            (r"changelog", 3),
        ],
    ),
]

LABELS = {
    "database": "database",
    "git": "git/PR",
    "deploy": "deploy",
    "review": "review",
    "test": "test",
    "docs": "docs",
    "custom": "custom business",
}


def score(text: str, rules: list[tuple[str, int]]) -> int:
    total = 0
    for pattern, weight in rules:
        total += len(re.findall(pattern, text, flags=re.IGNORECASE)) * weight
    return total


def classify(text: str) -> dict:
    scores: dict[str, int] = {}
    best: str | None = None
    for type_id, rules in RULES:
        scores[type_id] = score(text, rules)
        if best is None or scores[type_id] > scores[best]:
            best = type_id
    if not best or scores[best] == 0:
        best = "custom"
        scores["custom"] = 0
    return {"type": best, "label": LABELS[best], "scores": scores}


def main() -> int:
    text = " ".join(sys.argv[1:]) if len(sys.argv) > 1 else sys.stdin.read()
    json.dump(classify(text), sys.stdout, ensure_ascii=False)
    sys.stdout.write("\n")
    return 0


if __name__ == "__main__":
    sys.exit(main())
