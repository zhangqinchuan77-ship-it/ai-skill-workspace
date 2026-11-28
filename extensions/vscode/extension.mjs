import fs from "node:fs";
import * as vscode from "vscode";
import path from "node:path";
import { startStudioServer, STUDIO_HOST, STUDIO_PORT, BUILTIN_DESKTOP_CLIENT_ID } from "./server.mjs";

let studioPort = STUDIO_PORT;
const viewIdPattern = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,120}$/;
const commandPattern = /^[\w./:-]{1,160}$/;
const extensionIdPattern = /^[A-Za-z0-9][A-Za-z0-9-]{0,50}\.[A-Za-z0-9][A-Za-z0-9._-]{0,80}$/;
const pluginContainerId = "skillStudioPlugins";
let studioContext = null;
let studioPanel = null;
let studioView = null;

function postStudio(message) {
  if (studioPanel) studioPanel.webview.postMessage(message);
  if (studioView) studioView.webview.postMessage(message);
}
let embeddedViewId = "";
let openingStudio = false;

function nlsTable(extensionPath) {
  if (!extensionPath) return {};
  const locale = String(vscode.env.language || "en");
  const names = [`package.nls.${locale}.json`, `package.nls.${locale.split("-")[0]}.json`, "package.nls.json"];
  for (const name of names) {
    try {
      const loaded = JSON.parse(fs.readFileSync(path.join(extensionPath, name), "utf8"));
      if (loaded && typeof loaded === "object") return loaded;
    } catch {
      // The extension has no string table for this locale.
    }
  }
  return {};
}

function plain(value, table) {
  const text = String(value || "");
  const match = text.match(/^%([^%]+)%$/);
  if (!match) return text;
  return String(table[match[1]] || match[1].split(".").pop());
}

function editorCatalog() {
  const views = [];
  const extensions = [];
  const languages = [];
  const editors = [];
  const commands = new Set();
  for (const extension of vscode.extensions.all) {
    const extensionId = String(extension.id || "");
    if (!extensionId || extensionId.startsWith("vscode.") || extensionId === "wealthguide.skill-studio") continue;
    const pack = extension.packageJSON || {};
    const table = nlsTable("");
    const extensionName = plain(pack.displayName || extensionId, table).slice(0, 80);
    const contributed = pack.contributes?.views || {};
    const containers = pack.contributes?.viewsContainers || {};
    const welcomes = [];
    for (const item of pack.contributes?.viewsWelcome || []) {
      const welcomeView = String(item?.view || "");
      if (!viewIdPattern.test(welcomeView) || welcomes.length >= 12) continue;
      welcomes.push({ view: welcomeView, text: plain(item.contents || "", table).slice(0, 600) });
    }
    const names = new Map();
    for (const place of ["activitybar", "panel", "secondarySidebar"]) {
      for (const container of containers[place] || []) {
        if (container?.id) names.set(container.id, plain(container.title || container.id, table));
      }
    }
    for (const [containerId, items] of Object.entries(contributed)) {
      for (const view of items || []) {
        if (!viewIdPattern.test(String(view?.id || "")) || views.length >= 80) continue;
        views.push({
          extensionId,
          extensionName,
          id: view.id,
          name: plain(view.name || view.id, table).slice(0, 80),
          container: plain(names.get(containerId) || containerId, table).slice(0, 80),
          kind: String(view.type || "") === "webview" ? "webview" : "tree",
          welcome: welcomes.filter((item) => item.view === view.id).map((item) => item.text).slice(0, 4),
        });
      }
    }
    const declared = [];
    for (const command of pack.contributes?.commands || []) {
      const id = String(command?.command || "");
      if (!commandPattern.test(id) || id.includes("..") || declared.length >= 4) continue;
      declared.push({ id, title: plain(command.title || id, table).slice(0, 40) });
      commands.add(id);
    }
    for (const editor of pack.contributes?.customEditors || []) {
      if (editors.length >= 24) break;
      const patterns = [];
      for (const selector of editor.selector || []) {
        const pattern = String(selector?.filenamePattern || "");
        if (!pattern || pattern.length > 80 || pattern.includes("..") || /[\r\n]/.test(pattern)) continue;
        patterns.push(pattern);
        if (patterns.length >= 4) break;
      }
      const viewType = String(editor.viewType || "");
      if (!patterns.length || !/^[\w./:-]{1,80}$/.test(viewType)) continue;
      editors.push({
        extensionId,
        extensionName,
        viewType,
        name: plain(editor.displayName || extensionName, table).slice(0, 80),
        patterns,
      });
    }
    for (const language of (pack.contributes?.languages || []).slice(0, 3)) {
      const suffixes = (language?.extensions || []).map((item) => String(item || "")).filter((item) => /^\.[A-Za-z0-9]+$/.test(item)).slice(0, 6);
      if (language?.id && suffixes.length && languages.length < 48) languages.push({ owner: extensionName, id: String(language.id).slice(0, 40), extensions: suffixes });
    }
    if (extensions.length < 400) {
      extensions.push({
        id: extensionId,
        name: extensionName,
        version: String(pack.version || "").slice(0, 20),
        detail: plain(pack.description || "", table).slice(0, 120),
        commands: declared,
        enabled: true,
        icon: "",
      });
    }
  }
  extensions.sort((left, right) => left.name.localeCompare(right.name));
  views.sort((left, right) => left.name.localeCompare(right.name));
  return { views, extensions, languages, editors, commands };
}

function shell(url, port) {
  let frameOrigin = "";
  try {
    const parsed = new URL(url);
    frameOrigin = `${parsed.protocol}//${parsed.host}`;
  } catch { frameOrigin = ""; }
  const sources = [`http://127.0.0.1:${port}`, `http://localhost:${port}`];
  if (frameOrigin && !sources.includes(frameOrigin)) sources.push(frameOrigin);
  const frameSrc = sources.join(" ");
  const src = String(url).replace(/"/g, "%22");
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; frame-src ${frameSrc}; style-src 'unsafe-inline'; script-src 'unsafe-inline';">
<style>html,body{margin:0!important;padding:0!important;width:100%;height:100%;overflow:hidden;background:#010409;color-scheme:dark}body{position:fixed;inset:0}iframe{position:absolute;inset:0;width:100%;height:100%;border:0;background:#010409;color-scheme:dark}</style>
</head>
<body>
<iframe id="studio" src="${src}" title="WealthGuide Skill Workspace"></iframe>
<script>
const vscode = acquireVsCodeApi();
const frame = document.getElementById("studio");
window.addEventListener("message", (event) => {
  const data = event.data || {};
  if (data.type === "skill-studio-catalog" || data.type === "skill-studio-views" || data.type === "skill-studio-install-result" || data.type === "skill-studio-embed-result" || data.type === "skill-studio-plugin-document" || data.type === "skill-studio-plugin-view" || data.type === "skill-studio-plugin-reply") {
    frame.contentWindow?.postMessage(data, "*");
    return;
  }
  if (event.source !== frame.contentWindow) return;
  if (data.type === "skill-studio-views-ready") vscode.postMessage({ type: "ready" });
  if (data.type === "skill-studio-focus-view") vscode.postMessage({ type: "focus-view", id: data.id });
  if (data.type === "skill-studio-embed-view") vscode.postMessage({ type: "embed-view", id: data.id });
  if (data.type === "skill-studio-release-view") vscode.postMessage({ type: "release-view", id: data.id });
  if (data.type === "skill-studio-run-command") vscode.postMessage({ type: "run-command", id: data.id, root: data.root, path: data.path });
  if (data.type === "skill-studio-install-extension") vscode.postMessage({ type: "install-extension", id: data.id });
  if (data.type === "skill-studio-open-external") vscode.postMessage({ type: "open-external", url: data.url });
  if (data.type === "skill-studio-plugin-message") vscode.postMessage({ type: "plugin-message", id: String(data.id || ""), message: data.message });
});
</script>
</body>
</html>`;
}

async function focusView(id) {
  if (!viewIdPattern.test(String(id || ""))) return;
  if (!editorCatalog().views.some((view) => view.id === id)) return;
  await vscode.commands.executeCommand(`${id}.focus`);
}

function commandTarget(root, rel) {
  const base = String(root || "");
  const file = String(rel || "");
  if (!base || !file || file.includes("..") || !path.isAbsolute(base)) return null;
  const abs = path.resolve(base, file);
  if (abs !== base && !abs.startsWith(base + path.sep)) return null;
  const allowed = ["/Users/chuan", "/tmp", "/private/tmp", "/Volumes", "/opt", "/usr/local"];
  if (!allowed.some((prefix) => abs === prefix || abs.startsWith(prefix + path.sep))) return null;
  return vscode.Uri.file(abs);
}

function captureDocument() {
  const editor = vscode.window.activeTextEditor;
  if (!editor || editor.document.uri.scheme === "vscode-webview") return null;
  const text = editor.document.getText().slice(0, 200000);
  if (!text) return null;
  return {
    title: path.basename(editor.document.fileName || editor.document.uri.path || "plugin").slice(0, 120),
    language: String(editor.document.languageId || "").slice(0, 40),
    text,
  };
}

async function publishPluginDocument() {
  if (!studioPanel && !studioView) return;
  await new Promise((resolve) => setTimeout(resolve, 250));
  const captured = captureDocument();
  if (captured) postStudio({ type: "skill-studio-plugin-document", ...captured });
  try { studioPanel?.reveal(studioPanel.viewColumn, true); } catch { /* The panel may already be closed. */ }
}

async function runCommand(id, root, rel) {
  const command = String(id || "");
  if (!editorCatalog().commands.has(command)) return;
  const target = commandTarget(root, rel);
  try {
    if (target) await vscode.commands.executeCommand(command, target);
    else await vscode.commands.executeCommand(command);
  } catch {
    // The plugin reports its own failure.
  }
  await publishPluginDocument();
  if (embeddedViewId) await publishPluginSurface(embeddedViewId);
}

async function rememberEmbedded(id) {
  embeddedViewId = id || "";
  if (studioContext) await studioContext.globalState.update("skillStudio.movedView", embeddedViewId || undefined);
}

function surfaceLabel(value) {
  return String(value || "").replace(/\s+/g, " ").trim().slice(0, 180);
}

function relativeInsideWorkspace(file) {
  const target = String(file || "").replace(/\\/g, "/");
  if (!target || target.includes("..") || target.includes("\0")) return "";
  for (const folder of vscode.workspace.workspaceFolders || []) {
    const root = folder.uri.fsPath.replace(/\\/g, "/");
    if (target === root) return "";
    if (target.startsWith(`${root}/`)) return target.slice(root.length + 1);
  }
  return path.isAbsolute(target) ? "" : target;
}

function pushSurfaceNodes(nodes, value, depth) {
  if (!value || nodes.length >= 80 || depth > 5) return;
  if (typeof value === "string") {
    const label = surfaceLabel(value);
    if (label) nodes.push({ label, depth });
    return;
  }
  if (Array.isArray(value)) {
    value.slice(0, 80).forEach((item) => pushSurfaceNodes(nodes, item, depth));
    return;
  }
  if (typeof value !== "object") return;
  const label = surfaceLabel(value.label || value.name || value.title || value.preview);
  const file = relativeInsideWorkspace(value.path || value.resource || "");
  if (label) nodes.push({ label, path: file, line: Math.max(0, Number(value.line) || 0), depth });
  if (Array.isArray(value.children)) pushSurfaceNodes(nodes, value.children, depth + 1);
}

function welcomeNodes(lines, commands) {
  const nodes = [];
  for (const text of lines || []) {
    for (const line of String(text || "").split("\n")) {
      const commandMatch = line.match(/\(command:([\w./:-]{1,160})\)/);
      const command = commandMatch && commands.has(commandMatch[1]) ? commandMatch[1] : "";
      const label = surfaceLabel(line.replace(/\[([^\]]+)\]\([^)]+\)/g, "$1"));
      if (!label || nodes.length >= 24) continue;
      nodes.push(command ? { label, command, depth: 0 } : { label, depth: 0 });
    }
  }
  return nodes;
}

function bookmarkNodes() {
  const nodes = [];
  for (const folder of vscode.workspace.workspaceFolders || []) {
    const file = path.join(folder.uri.fsPath, ".vscode", "bookmarks.json");
    const root = path.resolve(folder.uri.fsPath);
    const abs = path.resolve(file);
    if (abs !== root && !abs.startsWith(`${root}${path.sep}`)) continue;
    let data = null;
    try {
      const raw = fs.readFileSync(abs, "utf8");
      if (raw.length > 200000) continue;
      data = JSON.parse(raw);
    } catch {
      data = null;
    }
    const files = Array.isArray(data?.files) ? data.files : Array.isArray(data?.bookmarks) ? data.bookmarks : [];
    for (const item of files) {
      const raw = String(item?.path || "").replace(/^\$ROOTPATH\$[/\\]?/, "");
      const rel = relativeInsideWorkspace(path.isAbsolute(raw) ? raw : path.resolve(root, raw));
      if (!rel) continue;
      nodes.push({ label: rel, path: rel, depth: 0 });
      for (const mark of (Array.isArray(item?.bookmarks) ? item.bookmarks : []).slice(0, 20)) {
        const line = Math.max(0, Number(mark?.line || mark?.lineNumber) || 0);
        const preview = surfaceLabel(mark?.preview || mark?.label || "");
        nodes.push({ label: surfaceLabel(`${line || ""} ${preview}`) || rel, path: rel, line, depth: 1 });
        if (nodes.length >= 80) return nodes;
      }
    }
  }
  return nodes;
}

function diagnosticNodes(extensionId, extensionName) {
  const nodes = [];
  const id = String(extensionId || "").toLowerCase();
  const name = String(extensionName || "").toLowerCase();
  for (const [uri, items] of vscode.languages.getDiagnostics()) {
    for (const item of items || []) {
      const source = String(item?.source || "").toLowerCase();
      if (source.length < 3 || (!id.includes(source) && !name.includes(source))) continue;
      const rel = relativeInsideWorkspace(uri.fsPath);
      const line = (item.range?.start?.line || 0) + 1;
      const label = surfaceLabel(`${rel || path.basename(uri.fsPath)}:${line} ${item.message || ""}`);
      if (!label) continue;
      nodes.push({ label, path: rel, line, depth: 0 });
      if (nodes.length >= 40) return nodes;
    }
  }
  return nodes;
}

async function publishPluginSurface(viewId) {
  const catalog = editorCatalog();
  const view = catalog.views.find((item) => item.id === viewId);
  if ((!studioPanel && !studioView) || !view) return;
  const commands = new Set((catalog.extensions.find((item) => item.id === view.extensionId)?.commands || []).map((item) => item.id));
  const nodes = [];
  if (view.id === "bookmarksExplorer") bookmarkNodes().forEach((item) => nodes.push(item));
  diagnosticNodes(view.extensionId, view.extensionName).forEach((item) => nodes.push(item));
  const extension = vscode.extensions.getExtension(view.extensionId);
  try {
    if (extension && !extension.isActive) {
      await Promise.race([extension.activate(), new Promise((resolve) => setTimeout(resolve, 1500))]);
    }
  } catch {
    // The plugin reports its own activation failure.
  }
  const api = extension?.exports;
  if (api && typeof api === "object") {
    for (const name of ["getChildren", "getItems", "getBookmarks", "getTree"]) {
      if (typeof api[name] !== "function" || api[name].length > 0) continue;
      try {
        pushSurfaceNodes(nodes, await Promise.resolve(api[name]()), 0);
      } catch {
        // The export did not return a tree.
      }
      break;
    }
  }
  if (!nodes.length) {
    const blocks = view.welcome || [];
    const chosen = vscode.window.activeTextEditor ? blocks[blocks.length - 1]
      : (vscode.workspace.workspaceFolders || []).length ? blocks[Math.min(1, blocks.length - 1)]
        : blocks[0];
    welcomeNodes(chosen ? [chosen] : [], commands).forEach((item) => nodes.push(item));
  }
  postStudio({
    type: "skill-studio-plugin-view",
    id: view.id,
    name: view.name,
    extensionName: view.extensionName,
    kind: "tree",
    nodes: nodes.slice(0, 80),
    html: "",
    page: "",
  });
}

async function embedView(id) {
  const viewId = String(id || "");
  if (!viewIdPattern.test(viewId) || !editorCatalog().views.some((view) => view.id === viewId)) {
    return { ok: false, message: "That view is not available in this window." };
  }
  if (embeddedViewId && embeddedViewId !== viewId) await releaseView(embeddedViewId);
  try {
    await vscode.commands.executeCommand("vscode.moveViews", { viewIds: [viewId], destinationId: pluginContainerId });
    try {
      await vscode.commands.executeCommand(`${viewId}.focus`, { preserveFocus: true });
    } catch {
      // The view is already in the Skill Studio panel.
    }
    await rememberEmbedded(viewId);
    await publishPluginDocument();
    await publishPluginSurface(viewId);
    return { ok: true };
  } catch (error) {
    return { ok: false, message: String(error?.message || "VS Code could not embed that view.").slice(0, 180) };
  }
}

async function releaseView(id) {
  const viewId = String(id || embeddedViewId || "");
  if (!viewIdPattern.test(viewId)) return { ok: false, message: "That view id is not valid." };
  try {
    await vscode.commands.executeCommand(`${viewId}.resetViewLocation`);
    await vscode.commands.executeCommand("workbench.action.focusActiveEditorGroup");
  } catch (error) {
    return { ok: false, message: String(error?.message || "VS Code could not restore that view.").slice(0, 180) };
  }
  if (embeddedViewId === viewId) await rememberEmbedded("");
  return { ok: true };
}

async function installExtension(id) {
  const extensionId = String(id || "");
  if (!extensionIdPattern.test(extensionId) || extensionId.startsWith("vscode.")) {
    return { ok: false, message: "That extension id is not valid." };
  }
  try {
    await vscode.commands.executeCommand("workbench.extensions.installExtension", extensionId, { enable: true });
    return { ok: true };
  } catch (error) {
    return { ok: false, message: String(error?.message || "VS Code could not install that extension.").slice(0, 180) };
  }
}

function postCatalog() {
  const catalog = editorCatalog();
  postStudio({ type: "skill-studio-catalog", views: catalog.views, extensions: catalog.extensions, languages: catalog.languages, editors: catalog.editors });
}

function handleStudioMessage(message) {
  if (message?.type === "ready") postCatalog();
  if (message?.type === "focus-view") void focusView(message.id);
  if (message?.type === "run-command") void runCommand(message.id, message.root, message.path);
  if (message?.type === "install-extension") {
    void installExtension(message.id).then((result) => {
      postStudio({ type: "skill-studio-install-result", id: String(message.id || ""), ok: result.ok, message: result.message || "" });
      if (result.ok) postCatalog();
    });
  }
  if (message?.type === "embed-view") {
    void embedView(message.id).then((result) => {
      postStudio({ type: "skill-studio-embed-result", id: String(message.id || ""), ok: result.ok, message: result.message || "" });
    });
  }
  if (message?.type === "release-view") {
    void releaseView(message.id).then((result) => {
      postStudio({ type: "skill-studio-embed-result", id: String(message.id || ""), ok: result.ok, released: true, message: result.message || "" });
    });
  }
  if (message?.type === "open-external") {
    let target = "";
    try {
      const parsed = new URL(String(message.url || ""));
      if (parsed.protocol === "http:" || parsed.protocol === "https:") target = parsed.toString();
    } catch {
      target = "";
    }
    if (target) void vscode.env.openExternal(vscode.Uri.parse(target));
  }
}

async function fillEditor(panel) {
  try { await vscode.commands.executeCommand("workbench.action.closeSidebar"); } catch { /* The sidebar is already closed. */ }
  try { panel.reveal(vscode.ViewColumn.One, false); } catch { /* The panel may already be closed. */ }
  try { await vscode.commands.executeCommand("workbench.action.joinAllGroups"); } catch { /* One editor group is already enough. */ }
  try { await vscode.commands.executeCommand("workbench.action.focusActiveEditorGroup"); } catch { /* The editor group is already focused. */ }
}

async function openGoogle(url) {
  const parsed = new URL(String(url));
  if (parsed.protocol !== "https:" || parsed.hostname !== "accounts.google.com") throw new Error("browser-unavailable");
  const opened = await vscode.env.openExternal(vscode.Uri.parse(parsed.href));
  if (!opened) throw new Error("browser-unavailable");
}

async function openStudio(context, newProject = false) {
  if (studioPanel && !newProject) {
    await fillEditor(studioPanel);
    return;
  }
  if (openingStudio && !newProject) return;
  openingStudio = true;
  try {
  const appDir = path.join(__dirname, "..", "media", "app");
  const clientId = String(vscode.workspace.getConfiguration("skillStudio").get("googleDesktopClientId") || process.env.GOOGLE_DESKTOP_CLIENT_ID || BUILTIN_DESKTOP_CLIENT_ID).trim();
  const port = await startStudioServer(appDir, {
    googleClientId: clientId,
    oauthModulePath: path.join(__dirname, "..", "auth", "google-oauth.cjs"),
    ideHostEntry: path.join(__dirname, "..", "ide-host", "server.mjs"),
    openExternal: openGoogle,
  });
  studioPort = Number(port) || studioPort;
  const external = await vscode.env.asExternalUri(vscode.Uri.parse(`http://${STUDIO_HOST}:${studioPort}/`));
  const framed = newProject ? external.with({ query: external.query ? `${external.query}&new=1` : "new=1" }) : external;
  const panel = vscode.window.createWebviewPanel("skillStudio", "WealthGuide Skill Workspace", vscode.ViewColumn.Active, {
    enableScripts: true,
    retainContextWhenHidden: true,
  });
  studioPanel = panel;
  panel.webview.html = shell(framed.toString(), studioPort);
  const subscription = panel.webview.onDidReceiveMessage((message) => handleStudioMessage(message));
  const changes = vscode.extensions.onDidChange(() => postCatalog());
  panel.onDidDispose(() => {
    subscription.dispose();
    changes.dispose();
    if (studioPanel === panel) studioPanel = null;
    if (embeddedViewId) void releaseView(embeddedViewId);
  });
  context.subscriptions.push(panel);
  await fillEditor(panel);
  } finally {
    openingStudio = false;
  }
}

export async function activate(context) {
  studioContext = context;
  const moved = context.globalState.get("skillStudio.movedView");
  if (typeof moved === "string" && viewIdPattern.test(moved)) {
    try {
      await vscode.commands.executeCommand(`${moved}.resetViewLocation`);
    } catch {
      // The saved view is no longer installed.
    }
    await context.globalState.update("skillStudio.movedView", undefined);
    embeddedViewId = "";
  }
  context.subscriptions.push(
    vscode.commands.registerCommand("skillStudio.open", () => openStudio(context, false)),
    vscode.commands.registerCommand("skillStudio.newSkill", () => openStudio(context, true)),
    vscode.window.registerWebviewViewProvider("skillStudio.launcher", {
      resolveWebviewView(webviewView) {
        webviewView.webview.options = { enableScripts: true };
        webviewView.webview.html = `<!DOCTYPE html><html><body style="margin:0;padding:16px;color:#e6edf3;background:#010409;color-scheme:dark;font:13px/1.5 Inter,'PingFang SC',system-ui,sans-serif"><strong>WealthGuide Skill Workspace</strong><p style="color:#8b949e">The editor opens in the main area.</p><button id="open" type="button" style="background:#21262d;color:#e6edf3;border:1px solid #30363d;border-radius:6px;padding:6px 10px;font:600 13px Inter,'PingFang SC',system-ui,sans-serif">Open</button><script>const vscode=acquireVsCodeApi();document.getElementById("open").addEventListener("click",()=>vscode.postMessage({type:"open"}));</script></body></html>`;
        webviewView.webview.onDidReceiveMessage((message) => {
          if (message?.type === "open") void openStudio(context, false);
        });
      },
    }, { webviewOptions: { retainContextWhenHidden: true } })
  );
  if (context.extensionMode === vscode.ExtensionMode.Development) {
    void openStudio(context, false);
  }
}

export function deactivate() {}
