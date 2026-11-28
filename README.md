# AI Skill Workspace

AI Skill Workspace is the local IDE for Agent Skills. It edits the folder you open on this computer. Account, catalog, plan, and signed-in model requests go to [https://www.invest-pro.ai](https://www.invest-pro.ai). Closing the app does not upload that folder.

Project home:

![Skill Workspace project home](docs/project-home.jpg)

This project is released under the [MIT License](LICENSE). You may use, copy, modify, and distribute it free of charge, including the plan prices and the sign-in flow. React, Vite, and sql.js remain under their own licenses.

## Plans

Yearly billing is priced as 10 months. Checkout sends the plan id and the billing period. The server decides the charge.

| Plan | Monthly | Yearly | Projects | Skill runs / month | Debug | Agent | Audit |
| --- | ---: | ---: | ---: | ---: | --- | --- | --- |
| Free | $0 | $0 | 1 | 30 | No | No | No |
| Basic | $6 | $60 | 3 | 300 | Yes | Yes | No |
| Pro | $15 | $150 | Unlimited | 3,000 | Yes | Yes | No |
| Max | $29 | $290 | Unlimited | 10,000 | Yes | Yes | Yes |

Free includes basic editing, one project, limited Skill runs, and community support. Basic adds full editing, debugging, and Agent mode. Pro adds unlimited projects and a higher quota. Max adds audit logs.

## Where each part runs

| Work | Where it runs |
| --- | --- |
| Sign-in, catalog, plan, and a model edit that uses models already saved on the account | https://www.invest-pro.ai |
| Files, editor, terminal, debugger, and Git | This computer |
| Python, TypeScript, JavaScript, and Rust language service | This computer, when that program is installed |
| SSH file list and file read | The host you name, then the text opens in the local editor |
| This folder's dev container | Docker on this computer, and only for the folder you attached |
| SQLite preview | In the browser |

The page does not call a local account server for sign-in, catalog, plan, or account model requests.

## Workspace

The window is a full editor.

- **Menu bar:** File, Edit, View, Run, Tools, Help. The same commands are in the Command Palette (`Cmd+Shift+P` on Mac, `Ctrl+Shift+P` on Windows and Linux).
- **Activity bar:** Project, Search, Source Control, Extensions, and GitHub.
- **Left:** the project tree. Outline, Timeline, and Bookmarks sit under it.
- **Center:** the open file, or the Skill Workspace home with New Project, Open Project, and the plan cards.
- **Skill Details:** the right column. Process, Preview, and Chart stay beside the editor.
- **Bottom panel:** Problems, Output, Debug, Tasks, and Terminal.

View commands open or hide those surfaces: Explorer (`Cmd+Shift+E`), Terminal (`` Ctrl+` ``), Problems (`Cmd+Shift+M`), sidebar (`Cmd+B`), and the bottom panel (`Cmd+J`). Zoom is `Cmd++`, `Cmd+-`, and `Cmd+0`. Dragging a splitter changes that pane's width. The widths stay in the page.

The interface language can be switched. The skill text stays in the language of the description you write.

## Files

- **New Project** and **Open Project** choose a folder on this computer.
- **Open Recent** reopens a folder you already used.
- **Load from GitHub** reads a repository into the workspace.
- **Save** (`Cmd+S`) and **Save All** (`Cmd+Shift+S`) write the open files to that folder.
- **Close Project** leaves the folder. It does not delete it.

In the explorer you can create a file or folder, rename, duplicate, delete, copy a path, and open a file. Search covers paths and file text. Find in the editor is `Cmd+F`. Replace is `Cmd+H`. Find in files is `Cmd+Shift+F`.

Right-click offers New File, New Folder, Rename, Delete, Open in Terminal, and Copy Path. New names and renames are inline. Delete asks first.

## Editor

Open files are tabs. A dot on a tab means the file is unsaved. The breadcrumb shows the path. You can edit, read, and compare a change inline or side by side. Additions are green. Deletions are red. A changed line is marked.

Edit menu: Undo, Redo, Cut, Copy, Paste, **Rename Symbol** (`Shift+F2`), and **Extract Function**. Rename and extract use the language service for the open file when that service is available.

A gutter click sets a breakpoint. A condition on that line stops only when the condition is true. Leave the condition empty to stop every time.

Markdown and other previewable files can switch between source and preview. The status line shows line, column, spaces, encoding, and line endings.

History lists each write. Opening a version shows that text and does not change the file. Restore writes it back and records a new version.

## Language service

When the program is installed on this computer, the open folder uses it:

| Language | Service |
| --- | --- |
| Python | Pyright |
| TypeScript and JavaScript | TypeScript server |
| Rust | rust-analyzer |

Completion, hover, diagnostics, rename, and extract for those languages use that service. Every other language stays on text analysis. Problems lists the diagnostics for the open folder.

## Skill Details

The right column has three tabs.

- **Process** shows the agent trace: files read, the draft, and the proposed edits. Each batch waits here.
- **Preview** shows the skill result for the open skill: the job, the success path, a failure case, the file list, and the run result.
- **Chart** shows the skill flow. Charts include a parent-child flow, an architecture diagram, a data chart, a sequence diagram, a dependency graph, and execution stats. You can switch charts, zoom, and export SVG. Choosing a flow node opens that level's `SKILL.md`.

**Accept** writes the batch. **Reject** and **Skip** leave the files unchanged. Nothing is written before that confirmation.

Delete, a production deploy command, and a database write ask a second time before the log records them. Cancel leaves the files unchanged.

### Modes

The Mode menu sits beside the model menu.

- **Agent** reads and writes files, runs commands, and uses tools. Each file is written one at a time. Agent mode follows the signed-in plan.
- **Plan** shows the paths and the flow in the preview. It does not change files until you confirm.
- **Ask** answers in the transcript. It does not change files or run commands.

Switching models keeps that model's mode.

### How an edit is produced

The page tries models in this order:

1. A saved model whose endpoint is an `https://` URL and whose key is already stored in the page.
2. A model already listening on this computer, including `http://127.0.0.1:11434` and `http://127.0.0.1:1234`.
3. The models saved on the signed-in invest-pro.ai account. That call does not include a new key.

If no model answers, the page prepares a rule edit and says so in the trace. A rule edit can replace a quoted string, rename an identifier, add or delete a function, change a return value, or add an import. Confirmation is still required.

### What a skill contains

A request is classified as deploy, review, test, docs, git/PR, database, or custom business. The studio writes `SKILL.md`, then `scripts/`, `references/`, `assets/`, and `package.json` only when that skill needs Node dependencies or npm scripts.

Templates are Deploy, Review, Test, Docs, and Database. Picking one fills the description and generates that skill. A description that names several skills writes each skill as its own tree root in one pass.

A coordinator request writes a parent skill and nested children. The parent lists the children it calls, in order. A later edit that names one level leaves the other levels in place. Adding a skill does not replace the open project.

Import reads a pasted `SKILL.md` into the current project and opens it. Export downloads the current tree as one zip. A text upload can read a local `.txt`, `.md`, `.sql`, `.json`, `.csv`, `.yaml`, `.yml`, `.toml`, `.xml`, `.py`, `.js`, `.ts`, `.sh`, or `.env` file in the browser. A binary file is refused and is not placed in the description.

A dev, staging, or prod switch changes the preview host and command flags. It does not rewrite `SKILL.md` until you confirm.

## Models

Built-in choices include Auto, Composer, GPT, Claude, and Grok. More Models adds a display name and a provider: OpenAI, Anthropic, Google, xAI, Mistral, Cohere, Groq, or Custom. The list stays in the page. Keys stay on this device. Model settings are not written into `SKILL.md` or `package.json`.

## Run

- **Run Skill** (`Cmd+Enter`) runs the open skill on this computer.
- **Run with Debug** starts the local debugger on the open Python, JavaScript, or HTML entry.
- **Stop** (`Cmd+.`) stops the current run.
- **Select Environment** and **Add Conda Environment** choose the Python used for that run.
- **Tools > Python Environments** lists environments.

Run output, logs, and the last result stay in the workspace. The result stays behind the Run row until that row is opened: steps, command output, and pass or fail. A dry-run is preferred when the script has that flag. Debugging is not sent to invest-pro.ai.

The terminal runs in the open folder on this computer. You can open more than one terminal. A command the agent wants to run waits for Run or Skip.

## Databases

Database connections are a local list. Supported types are PostgreSQL, MySQL, SQLite, SQL Server, and MongoDB. The selected type changes the SQL or migration, the ORM snippet, and the preview name. SQLite uses a file path and runs in the browser, including result rows. The others use host, port, database, user, password, or a connection URL.

Passwords and connection URLs stay in the page. They are not written into `SKILL.md`, `package.json`, a script, a reference, an asset, or the transcript. If the driver is missing or the host is unreachable, the page shows that error and stays editable.

Vector stores are Pinecone, Milvus, Qdrant, Weaviate, Chroma, and pgvector. Each store keeps the fields it needs. Keys stay on the page.

## Git

Source Control shows the changes in the open folder.

- Write a commit message, then commit. The commit uses the Skill Studio identity for that command only. It does not change your Git config.
- Set a GitHub remote, or a folder on this computer, in the remote field, then pull or push.
- If the remote field is empty, pull and push create a local bare repository for this folder under `/tmp/skill-studio-remotes/` and use it as `origin`. The first pull needs a push before that remote has a branch.
- You can stash and restore a stash, rebase onto another local branch, and stage one hunk without staging the rest of the file.

The GitHub activity opens a repository view. A token typed there stays in the page for that session.

## Extensions

The extensions panel lists plugins installed in Cursor and VS Code. Search filters that list, or searches the marketplace. Hide only changes what this page shows.

**Open** puts the extension view in the editor.

- If the extension contains `webview/index.html`, `media/index.html`, or `gui/index.html`, this page hosts that file.
- A view without one of those pages shows its own text and the files in the open folder. Choosing a file opens it in the editor.

Inside a VS Code or Cursor window, **Open** can also ask the editor to place that view in the Skill Workspace panel. Marketplace install from inside the editor asks VS Code or Cursor to install and enable the extension. Marketplace install from the standalone page downloads the package and runs an entry in the page sandbox when the package has one.

### SSH

Type a host in the extensions panel, or set it in `.studio/remote.json`:

```json
{
  "host": "lab-user@dev.local",
  "path": "/workspace/app"
}
```

`host` is a hostname or `user@host`. `github.com` is not accepted. The page connects with SSH in batch mode. When `path` exists on that machine, its files are listed and a listed file can be read into the editor. The language service and the debugger stay on this computer. If the host does not connect, the folder stays local and the page says so.

### Dev container

**Run in page** starts this folder's dev container when `.devcontainer/devcontainer.json` exists and the container is not already running. A container whose name or configuration contains `investpro` is not started. The page does not start other folders' containers.

If the `devcontainer` command is not installed, only a compose file named by `dockerComposeFile` inside `.devcontainer` is started with Docker Compose. If the container does not start, the folder stays on this computer and the page says so.

## Sign-in

Sign-in, registration, password reset, activation, Google sign-in, and single sign-on use the WealthGuide account service at https://www.invest-pro.ai. The SSO client id is `skill-studio`. Desktop Google sign-in exchanges at `https://www.invest-pro.ai/api/auth/google-login/desktop`.

A signed-in session is what lets catalog, plan, and account model requests reach invest-pro.ai. The extension forwards the session. It does not send a new model key.

## Open the editor extension

The VS Code and Cursor extension is **WealthGuide Skill Workspace**.

- Command Palette: **WealthGuide Skill Workspace: Open**
- Mac: `Cmd+Shift+Alt+S`
- Windows and Linux: `Ctrl+Shift+Alt+S`
- **WealthGuide Skill Workspace: New Skill** starts a new skill

Requirements: VS Code 1.85.0 or newer, or Cursor. Pyright, the TypeScript server, and rust-analyzer are used when you want those language services. Docker is used when you want this folder's dev container. An SSH client is used when you want a remote host.

## Run this repository

```bash
npm install
npm run dev
```

The dev server listens on `http://127.0.0.1:5175`. `npm test` runs the library tests. `npm run build` builds the web app. `npm run build:extension` builds the extension webview.

## License

[MIT License](LICENSE). Copyright (c) 2026 WealthGuide.
