---
name: skill-studio
description: "Creates or revises a Cursor skill from a request. Classifies the request as deploy, review, test, docs, git/PR, database, or custom business, then writes SKILL.md, scripts, references, assets, and package.json when dependencies are needed. The studio is three panes: files, editor, and agent. Run previews command output and SQL rows. Extra models stay in the page. A Mode dropdown offers Agent, Plan, and Ask. Use when the user says create skill, skill studio, SKILL.md, scripts, references, package.json, deploy, review, test, docs, git, PR, database, SQL, migration, run preview, add skill, plan, ask, or GitHub."
---

# Skill studio

Build a skill the agent can run. Classify the request, reuse commands the repo already has, and write one file at a time.

Leave the new skill available for automatic invocation. The description is third person, names the command to run, says when to use the skill, and stays under 1024 characters.

## Classify

Score the request. The highest score wins. Ties break toward database, then git/PR, then deploy, then review, then test, then docs. If every score is 0, the type is custom business.

Run this from the directory that contains this SKILL.md:

```bash
python3 scripts/classify_request.py "<request>"
```

Signals and the files each type needs are in `references/type-notes.md`.

## Workflow

1. Read the request and the current skill directory when one exists.
2. Classify the type with `scripts/classify_request.py`.
3. Read `package.json` scripts, the `Makefile`, and `pyproject.toml`. If the request names a command, use that exact text. If it asks to reuse the repo, use the scripts that already exist. Do not invent a second deploy or test entrypoint.
4. Write the description. Third person. Name the command. Name the trigger.
5. Write files one at a time, in this order: `SKILL.md`, `scripts/`, `references/`, `assets/`, then `package.json` only when the skill needs Node dependencies or npm scripts. After each file, show the path and the change before starting the next file.
6. Detect Python imports:

```bash
python3 scripts/detect_python_deps.py <skill-directory>
```

When the JSON lists packages, run that `pip install` command if the network works. If pip cannot run, still show the package list and the command.

7. When the skill includes SQL, a migration, or ORM code, state the database operation in the preview before writing that file. Use one of: create table, alter table, create index, seed rows, drop table. Name the table and the columns.
8. On a later turn, edit only the files that message changes. Show each updated file as it is written.
9. When the request names a coordinator and concrete jobs, write a parent skill and nested children. See Nested skills. A later turn may edit one named level and must leave the other levels in place.
10. End with a preview: each level's job, the parent-to-child call order, an expected output sample, the file list, test hints, the database operation when there is one, and a run result (steps, command output, pass or fail). After the write, show the charts in `references/charts.md`.

## Layout

Use three panes on a near-black blue background. Purple is the only accent. White and muted gray text. The editor is monospace. Dragging the splitter on either side of the editor changes that pane's width. Remember the widths in the page only.

- Top bar: purple mark, Skill Studio, a my-skill menu, a search field, and window controls. ⌘K focuses search.
- Left: an icon rail, then EXPLORER. MY-SKILL holds `.skill`, `skills`, `data`, and skill.yaml. README.md and requirements.txt sit beside it. Right-click offers New File, New Folder, Rename, Delete, Open in Terminal, and Copy Path, each with an icon and a shortcut. New names and renames are inline. Delete asks first. OUTLINE, TIMELINE, and BOOKMARKS are tabs. The first view shows the timeline empty state.
- Center: tabs for skill.yaml, main.py, and README.md, and one code column. YAML is colored. Additions are green, deletions are red with strikethrough, and a changed line is yellow. The editor status shows line, column, Spaces: 2, UTF-8, LF, and YAML.
- Right: PROCESS, PREVIEW, and CHART. The flow is Start, Extract, Transform, Summarize, Validate, with a purple bar. The summary shows Last Run, Status, Duration, Tokens Used, and Cost. Logs start empty. The description says “Enter skill description...”. A description plus Run streams the log, highlights the file, paints the inline colors, and moves the flow. `fail` sets Status to Error. The bottom of the window shows branch main, zero errors, zero warnings, the Python interpreter (Python 3.11, with a menu of local environments), Skill Studio 1.3.0, and All systems go. The panes stay put while this runs.

Do not put pane widths, the model list, or a database password in the skill files.

## Run preview

Run, in the editor, runs the skill that owns the open file. The result stays behind the Run row until that row is opened: steps, command output, and pass or fail. Prefer `python3 scripts/<script>.py --dry-run` when the script has that flag. Name the target database. SQLite runs in the browser and shows the result rows. Do not open a server database from the preview itself.

For a database skill, show the SQL result rows, not only the statement. A create shows the column names and types, then `SELECT *` from that table. A seed shows the inserted rows.

## Models

Keep Auto, Composer, GPT, Claude, and Grok. A Models control adds a model with a display name and a provider: OpenAI, Anthropic, Google, xAI, Mistral, Cohere, Groq, or Custom. Added models appear in the selector and keep the Mode dropdown. Store that list in the page only (localStorage). Do not write the model config into `SKILL.md` or `package.json`. The skill text stays in the language of the user's description.

## Text upload

The description box can read a local `.txt`, `.md`, `.sql`, `.json`, `.csv`, `.yaml`, `.yml`, `.toml`, `.xml`, `.py`, `.js`, `.ts`, `.sh`, or `.env` file in the browser. If the box is empty, the file text becomes the description. If the box already has text, append the file after a blank line. Show the file name. If the file is binary, say so and do not put it in the description. Do not send the file anywhere.

## Database types

Support PostgreSQL, MySQL, SQLite, SQL Server, and MongoDB. The selected type changes the SQL or migration, the ORM snippet, and the run preview names that database. SQLite uses a file path and runs in the browser. The others use host, port, database, user, password, or a connection URL.

The password and the connection URL stay in the page. Never write them into `SKILL.md`, `package.json`, a script, a reference, an asset, or the transcript. A local dev endpoint may test a server connection. If the driver is missing or the host is unreachable, show that error and keep editing. Do not invent credentials.

Next to those types, a Vector section offers Pinecone, Milvus, Qdrant, Weaviate, Chroma, and pgvector. Each store has the fields it needs: host or URL, API key or token, and a collection or index name. Choosing one updates the skill text so the database operation names that store. Keys stay on the page. Never write them into `SKILL.md`, `package.json`, a script, or the transcript. Test reports reachable, or the error when no server is running, and the studio stays usable.

## Nested skills

A request such as "an order service that coordinates payment and shipping" is a parent plus children. Three levels when a child coordinates its own jobs, for example "Payment coordinates authorize and capture." A Chinese request nests the same way. Treat 协调, 调用, 负责, 父, and 子 as the hierarchy signals. “一个订单服务，协调支付和物流” is a parent plus payment and shipping, in that call order.

- Put the parent in `<parent>/` and each child in `<parent>/<child>/`. Grandchildren nest the same way. Directory folders nest.
- The parent `SKILL.md` lists the children it calls, in order, with each child's command.
- Each level has its own `SKILL.md`, `scripts/`, `references/`, and `assets/` when that level needs them.
- Create or update `package.json` only for a level that needs Node. A Python import becomes a `pip install` line in the run log. Do not invent a package the script does not import.
- A follow-up that names one level edits that level only.

## Studio controls

After a follow-up edit, the editor switches among the file, a side-by-side diff, and an inline diff against the previous text. Show additions and removals.

The preview keeps the success path and a failure case: the failing step, the rollback, and the expected error output.

A Test control runs the current skill’s dry-run and appends the result under the live run. Pass or fail is visible. Each write is a version. History lists those versions. Opening one shows that text. Restore writes it back and records a new version.

Templates are Deploy, Review, Test, Docs, and Database. Picking one fills the description and generates that skill.

A description that names several skills, or says 批量, writes each skill as its own tree root in one pass. Import reads a pasted `SKILL.md` into the current project and opens it. Do not require a disk path. Export downloads the current tree as one zip.

The Dependencies chart draws arrows for parent-to-child calls. Delete, a production deploy command, and a database write ask for a second confirm before the log records them. Cancel leaves files unchanged.

A dev / staging / prod switch changes the preview host and command flags. Do not rewrite `SKILL.md` until the user confirms. Details are in `references/studio-controls.md`.

## Charts

After the files are written, the chart area shows a parent-child flow, an architecture diagram, one data chart, a sequence diagram, a dependency graph, and an execution stats chart. The flow draws an arrow from the parent to each child, in call order, and labels the arrow with that call step. The data chart is a bar, line, or pie when the request says which. The reader can switch charts, zoom the visible chart, and export it as SVG. Choosing a flow node opens that level's `SKILL.md` and marks the matching log step. Details are in `references/charts.md`.

## Add a skill

Adding a skill does not replace the open project. Write a new folder `cursor/skills/<skill-name>/` with its own `SKILL.md`, `scripts/`, `references/`, and `assets/`. Use `.cursor/skills/<skill-name>/` when that directory can be created. Select the new `SKILL.md`. Leave every other skill's files as they are. Update the repo `package.json` only to merge a script the new skill needs.

## Modes

Each model has a Mode dropdown to the left of the model dropdown. The options are Agent, Plan, and Ask. The active model and mode appear on every reply.

- Agent writes files, one file at a time.
- Plan writes the plan into the preview (the paths and the flow) and does not change files until the user confirms.
- Ask answers in the transcript and does not change files.

Switching models keeps that model's mode.

## Projects

A studio can hold more than one project. Each project keeps its own files, transcript, model, and mode. Creating a project does not erase the others. Switching projects updates the code pane and the preview.

## GitHub

A connect step takes `owner/name` and an optional token. The token stays in the page session. Never write it into `SKILL.md`, a script, a reference, an asset, or `package.json`.

From the GitHub API, show branches and the file tree. Map the repo onto the current project by listing skills under `.cursor/skills/` and `cursor/skills/`. Opening one copies that skill into the code pane. If the network or auth fails, keep editing the current project and show the error in the preview.

## File layout

```
.cursor/skills/<skill-name>/
  SKILL.md
  scripts/
  references/
  assets/
```

Keep each script, reference, and asset one level below the skill directory. Put long templates in `references/`, not in `SKILL.md`. A repo-root `package.json` is written only when Node dependencies or npm scripts are required.

`assets/file-layout.txt` is the same tree. `references/skill-template.md` is the long template.

## Example

Request: "Create a skill that deploys the web app with the existing npm run build and npm run deploy."

- Type: deploy. The commands are the ones in the request, not new names.
- Description: "Deploys the web app by running npm run build and then npm run deploy. Use when the user asks to deploy, ship, or roll back the web app."
- Write `SKILL.md` with those two commands in the workflow.
- Write `scripts/deploy_check.py`. It prints the commands and, unless `--dry-run` is set, runs them in order and returns the first non-zero exit code. Standard library only.
- Write `references/deploy-checklist.md` from `references/skill-template.md`.
- Skip `package.json` when those npm scripts already exist and the skill adds no Node dependency.
- Python: `scripts/detect_python_deps.py` reports no packages. Say so. Do not run pip.
- Preview the flow, the expected dry-run output, the file list, and a test hint to run `python3 scripts/deploy_check.py --dry-run`.

## Database

State the operation in the preview, then write it.

```
Database operation: CREATE TABLE users (id, email, created_at) and add unique constraint users_email_key. Does not change existing tables.
```

Put the SQL in `references/001_<table>.sql`. The first line repeats the operation. Add `scripts/orm_snippet.py` only when the repo already uses an ORM or the user asks for one. Then run dependency detection and install the mapped packages (for example `sqlalchemy`) when the network works.

## Multi-turn edits

Keep the skill directory. Apply the new wording to `SKILL.md` and to the script or reference it names. If imports changed, run `scripts/detect_python_deps.py` again. Show the updated files as they are written. Leave unrelated files as they are.

## Commands to prefer

- Test: `npm test` when `package.json` has a test script, otherwise `pytest -q` when the repo is Python.
- Review: the repo lint script. If there is none and the repo is TypeScript, `npx tsc --noEmit`.
- Deploy: the repo deploy script. Run the build script first only when it already exists.
- Git/PR: `git status`, `git diff`, and `gh pr create` only when the user asks to open the PR.
- Database: `alembic upgrade head` when Alembic is configured. Otherwise `psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f references/001_<table>.sql` after a dry run of the skill script.

Details: `references/type-notes.md`, `references/skill-template.md`, `references/python-deps.md`.
