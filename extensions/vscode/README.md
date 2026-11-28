# WealthGuide Skill Workspace

WealthGuide Skill Workspace is the local IDE for Agent Skills. It opens inside VS Code and Cursor. The folder you open is edited on this computer. Account, catalog, plan, and signed-in model requests are forwarded to https://www.invest-pro.ai. Closing the extension does not upload the folder.

Skill Details stay in the column beside the editor.

## Open

- Command Palette: **WealthGuide Skill Workspace: Open**
- Mac: `Cmd+Shift+Alt+S`
- Windows and Linux: `Ctrl+Shift+Alt+S`
- Activity Bar: **WealthGuide Skill Workspace**, then **Open**

**WealthGuide Skill Workspace: New Skill** starts a new skill.

## Where each part runs

| Work | Where it runs |
| --- | --- |
| Sign-in, catalog, plan, and a model edit that uses models already saved on the account | https://www.invest-pro.ai |
| Files, editor, terminal, debugger, and Git | This computer |
| Python, TypeScript, JavaScript, and Rust language service | This computer, when that program is installed |
| SSH file list and file read | The host you name, then the text opens in the local editor |
| This folder's dev container | Docker on this computer, and only for the folder you attached |

The page does not call a local account server for sign-in, catalog, plan, or account model requests.

## The workspace

The window is a full editor, not a single web view beside VS Code.

- **Menu bar:** File, Edit, View, Run, Tools, Help. The same commands are in the Command Palette (`Cmd+Shift+P` on Mac, `Ctrl+Shift+P` on Windows and Linux).
- **Activity bar:** Explorer, Search, Source Control, Extensions, and GitHub.
- **Editor:** tabs, breadcrumb, find and replace, split view, breakpoints, and completions.
- **Skill Details:** the right column. It has Process, Preview, and Chart. It stays beside the editor.
- **Bottom panel:** Output, Problems, Terminal, Debug, and Tasks.

View commands open or hide those surfaces: Explorer (`Cmd+Shift+E`), Terminal (`` Ctrl+` ``), Problems (`Cmd+Shift+M`), sidebar (`Cmd+B`), and the bottom panel (`Cmd+J`). Zoom is `Cmd++`, `Cmd+-`, and `Cmd+0`.

## Files

File menu:

- **New Project** and **Open Project** choose a folder on this computer.
- **Open Recent** reopens a folder you already used.
- **Load from GitHub** reads a repository into the workspace.
- **Save** (`Cmd+S`) and **Save All** (`Cmd+Shift+S`) write the open files to that folder.
- **Close Project** leaves the folder. It does not delete it.

In the explorer you can create a file or folder, rename, duplicate, delete, copy a path, and open a file. Search covers paths and file text. Find in the editor is `Cmd+F`. Replace is `Cmd+H`. Find in files is `Cmd+Shift+F`.

## Editor

Open files are tabs. A dot on a tab means the file is unsaved. The breadcrumb shows the path. You can edit, read, and compare a change inline or side by side.

Edit menu: Undo, Redo, Cut, Copy, Paste, **Rename Symbol** (`Shift+F2`), and **Extract Function**. Rename and extract use the language service for the open file when that service is available.

Completion and hover use the same service. A gutter click sets a breakpoint. A condition on that line stops only when the condition is true. Leave the condition empty to stop every time.

Markdown and other previewable files can switch between source and preview.

## Language service

When the program is installed on this computer, the open folder uses it:

| Language | Service |
| --- | --- |
| Python | Pyright |
| TypeScript and JavaScript | TypeScript server |
| Rust | rust-analyzer |

Completion, diagnostics, rename, and extract for those languages use that service. Every other language stays on text analysis. This package does not add a language server for those other languages. Problems lists the diagnostics for the open folder.

## Skill Details

The right column has three tabs.

- **Process** shows the agent trace: files read, the draft, and the proposed edits. Each batch waits here.
- **Preview** shows the skill result for the open skill.
- **Chart** shows the skill flow.

**Accept** writes the batch. **Reject** and **Skip** leave the files unchanged. Nothing is written before that confirmation.

### How an agent edit is produced

The page tries models in this order:

1. A saved model whose endpoint is an `https://` URL and whose key is already stored in the page.
2. A model already listening on this computer, including `http://127.0.0.1:11434` and `http://127.0.0.1:1234`.
3. The models saved on the signed-in invest-pro.ai account. That call does not include a new key.

If no model answers, the page prepares a rule edit and says so in the trace. A rule edit can replace a quoted string, rename an identifier, add or delete a function, change a return value, or add an import. The trace is the record that a model did not produce the change. Confirmation is still required.

## Run

- **Run Skill** (`Cmd+Enter`) runs the open skill on this computer.
- **Run with Debug** starts the local debugger on the open Python, JavaScript, or HTML entry.
- **Stop** (`Cmd+.`) stops the current run.
- **Select Environment** and **Add Conda Environment** choose the Python used for that run.
- **Tools > Python Environment Manager** lists environments. **Database Connections** is the local connection list.

Run output, logs, and the last result stay in the workspace. Debugging is not sent to invest-pro.ai.

## Terminal

The terminal runs in the open folder on this computer. You can open more than one terminal, paste into the terminal, and copy a selection. A command the agent wants to run waits for Run or Skip. The policy for that command is chosen in Process.

## Debug

Start from **Run with Debug** or the Debug panel. Breakpoints, including a condition, are set in the editor gutter. Step and continue use the debugger on this computer. The debug session is not moved to invest-pro.ai.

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

**Run in page** attaches the open folder to the local IDE, including SSH and this folder's dev container.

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

## Sign in

A signed-in session is what lets catalog, plan, and account model requests reach invest-pro.ai. The extension forwards the session. It does not send a new model key.

## Requirements

- VS Code 1.85.0 or newer, or Cursor
- Pyright, the TypeScript server, and rust-analyzer, when you want those language services
- Docker, when you want this folder's dev container started
- An SSH client, when you want a remote host

License: see the `LICENSE` file in this package.
