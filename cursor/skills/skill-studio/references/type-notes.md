# Type notes

Use `scripts/classify_request.py` as the scorer. This note says which files to write and which commands to reuse. Do not invent a second entrypoint when the repo already has one.

## deploy

Signals: 部署, 发布, 上线, 回滚, deploy, rollback.

Files:

- `SKILL.md`
- `scripts/deploy_check.py` — print the reused commands; run them unless `--dry-run`
- `references/deploy-checklist.md`
- `assets/commands.txt` — one command per line

Commands: the ones named in the request. Else the repo `build` and `deploy` scripts that already exist. If only `build` exists, do not invent `npm run deploy`.

Test hint: `python3 scripts/deploy_check.py --dry-run` exits 0 and prints those commands.

`package.json`: only when a new npm script or dependency is required. A `skill:check` script that calls the dry run is enough when the repo scripts stay as they are.

## review

Signals: 审查, 代码审查, review, lint.

Files: `SKILL.md`, `scripts/review_diff.py`, `references/review-checklist.md`, `assets/commands.txt`.

Commands: the repo lint script. If the repo is TypeScript and has no lint script, `npx tsc --noEmit`.

Test hint: dry run prints the lint command and does not edit files.

## test

Signals: 测试, pytest, vitest, e2e, 覆盖率.

Files: `SKILL.md`, `scripts/run_tests.py`, `references/test-matrix.md`, `assets/commands.txt`.

Commands: `npm test` when that script exists, otherwise `pytest -q` for a Python repo. A coverage follow-up uses the same command plus the repo's coverage flag, not a new runner name.

Test hint: dry run prints the test command and exits 0.

## docs

Signals: 文档, README, docs, changelog, 说明书.

Files: `SKILL.md`, `scripts/list_docs.py`, `references/docs-template.md`, `assets/commands.txt`.

Commands: none new. `scripts/list_docs.py` only lists markdown paths.

Test hint: the script prints paths and exits 0. It does not rewrite docs.

## git/PR

Signals: git, pull request, 合并请求, PR, 分支.

Files: `SKILL.md`, `scripts/pr_prep.py`, `references/pr-body.md`, `assets/commands.txt`.

Commands: `git status`, `git diff`. Add `gh pr create` only when the user asks to open the PR.

Test hint: `--dry-run` prints the commands and does not push or create a PR.

## database

Signals: 数据库, 迁移, SQL, ORM, SQLAlchemy, Alembic, 建表, 改表.

Files:

- `SKILL.md`
- `references/001_<table>.sql` — first line is the database operation
- `references/migration-checklist.md`
- `scripts/apply_migration.py`
- `scripts/orm_snippet.py` when the user asks for an ORM or the repo already has one
- `assets/db-operation.txt` — the same operation sentence

Preview, before the SQL is written:

- create table — name the table, columns, and constraints; say that existing tables are not changed
- alter table — name the column; say that existing columns are not dropped
- create index — name the index and the column
- seed rows — say that the table is not created and rows are not deleted
- drop table — say that the table and its rows are removed

Command: `python3 scripts/apply_migration.py --dry-run` prints the operation and does not connect. The real apply uses `alembic upgrade head` when Alembic is configured, otherwise `psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f references/001_<table>.sql`.

Then run `scripts/detect_python_deps.py`. An ORM snippet that imports `sqlalchemy` maps to `pip install sqlalchemy`.

## custom business

Use this when no score is above 0.

Files: `SKILL.md`, `scripts/run_task.py`, `references/workflow.md`, `assets/notes.txt`.

Commands: only commands the request names. If it names none, the script prints the goal and exits 0. Do not invent a product CLI.

Test hint: `--dry-run` exits 0 and prints the goal.
