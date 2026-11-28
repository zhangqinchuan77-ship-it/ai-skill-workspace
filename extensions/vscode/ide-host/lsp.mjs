import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createTextLanguages } from "./textLanguages.mjs";

function newestMatch(fileName, nameIncludes) {
  const roots = [path.join(os.homedir(), ".cursor/extensions"), path.join(os.homedir(), ".vscode/extensions")];
  const hits = [];
  roots.forEach((root) => {
    if (!fs.existsSync(root)) return;
    fs.readdirSync(root).forEach((name) => {
      if (!nameIncludes.some((part) => name.includes(part))) return;
      const file = path.join(root, name, fileName);
      if (fs.existsSync(file)) hits.push(file);
    });
  });
  return hits.sort().at(-1) || "";
}

function commandOnPath(name) {
  const dirs = [path.join(os.homedir(), ".cargo/bin"), "/opt/homebrew/bin", "/usr/local/bin", "/usr/bin", "/bin", ...String(process.env.PATH || "").split(path.delimiter)];
  for (const dir of dirs) {
    if (!dir) continue;
    const file = path.join(dir, name);
    try {
      if (fs.statSync(file).isFile()) return file;
    } catch {
      /* This directory does not have the tool. */
    }
  }
  return "";
}

function firstFile(files) {
  return files.find((file) => file && fs.existsSync(file)) || "";
}

const TS_SERVER = firstFile([
  "/Applications/Cursor.app/Contents/Resources/app/extensions/node_modules/typescript/lib/tsserver.js",
  "/Applications/Visual Studio Code.app/Contents/Resources/app/extensions/node_modules/typescript/lib/tsserver.js",
]);
const PYRIGHT = newestMatch("dist/server.js", ["pyright", "pylance"]);
const RUST_ANALYZER = newestMatch("server/rust-analyzer", ["rust-analyzer"]) || commandOnPath("rust-analyzer");

export function languageServerInventory() {
  return {
    python: PYRIGHT,
    typescript: TS_SERVER,
    rust: RUST_ANALYZER,
  };
}

const SERVERS = {
  python: PYRIGHT ? { command: process.execPath, args: [PYRIGHT, "--stdio"] } : null,
  rust: RUST_ANALYZER ? { command: RUST_ANALYZER, args: [] } : null,
  typescript: fs.existsSync(TS_SERVER) ? { command: process.execPath, args: [TS_SERVER] } : null,
};

function pathToUri(file) {
  return `file://${path.resolve(file).split(path.sep).join("/")}`;
}

function uriToPath(uri) {
  const raw = String(uri || "").replace(/^file:\/\//, "");
  return decodeURIComponent(raw);
}

function encode(message) {
  const json = JSON.stringify(message);
  return `Content-Length: ${Buffer.byteLength(json)}\r\n\r\n${json}`;
}

const COMPLETION_KINDS = {
  2: "method",
  3: "function",
  4: "function",
  5: "variable",
  6: "variable",
  7: "class",
  8: "class",
  9: "module",
  10: "variable",
  12: "variable",
  13: "class",
  14: "keyword",
  method: "method",
  function: "function",
  var: "variable",
  let: "variable",
  const: "variable",
  class: "class",
  interface: "class",
  keyword: "keyword",
  module: "module",
  property: "variable",
  alias: "variable",
  script: "module",
};

function completionItems(result, prefix) {
  const list = Array.isArray(result) ? result : result?.items || [];
  const folded = String(prefix || "").toLowerCase();
  const seen = new Set();
  const items = [];
  for (const item of list) {
    const name = String(item?.label || item?.name || item?.insertText || "").split("(")[0].trim();
    if (!/^[A-Za-z_$][\w$]*$/.test(name)) continue;
    if (folded && !name.toLowerCase().startsWith(folded)) continue;
    if (name === prefix || seen.has(name)) continue;
    seen.add(name);
    const detail = String(item?.detail || item?.documentation?.value || item?.documentation || "").replace(/\s+/g, " ").slice(0, 120);
    items.push({ name, kind: COMPLETION_KINDS[item?.kind] || "variable", detail });
    if (items.length >= 12) break;
  }
  return items;
}

function hoverText(result) {
  const contents = result?.contents;
  if (!contents) return "";
  const parts = Array.isArray(contents) ? contents : [contents];
  return parts.map((item) => (typeof item === "string" ? item : item?.value || "")).join("\n").replace(/```[\w]*\n?/g, "").replace(/\n+/g, " ").trim().slice(0, 500);
}

export function createLsp({ allowed, inside }) {
  const textLanguages = createTextLanguages();
  const sessions = new Map();

  function stop(language) {
    const session = sessions.get(language);
    if (!session) return;
    session.shutdown?.();
    session.child.kill("SIGTERM");
    sessions.delete(language);
  }

  function shadowFor(root) {
    const dir = path.join("/tmp/skill-studio-lsp", Buffer.from(root).toString("hex").slice(0, 32));
    fs.mkdirSync(dir, { recursive: true });
    return dir;
  }

  function sessionFor(language, root) {
    const current = sessions.get(language);
    if (current && current.sourceRoot === root && current.child.exitCode == null) return current;
    if (current) {
      current.shutdown?.();
      current.child.kill("SIGTERM");
    }
    const spec = SERVERS[language];
    if (!spec || !fs.existsSync(spec.command === process.execPath ? spec.args[0] : spec.command)) return null;
    const shadow = shadowFor(root);
    const session = language === "typescript" ? new TsSession(shadow, spec) : new LspSession(language, shadow, spec);
    session.sourceRoot = root;
    session.shadow = shadow;
    sessions.set(language, session);
    return session;
  }

  function shadowFile(session, root, rel) {
    const source = inside(root, rel);
    if (!source) return "";
    const target = path.resolve(session.shadow, path.relative(root, source));
    if (target !== session.shadow && !target.startsWith(session.shadow + path.sep)) return "";
    return target;
  }

  async function handle(body) {
    const installed = body.language === "rust" || body.language === "python" || body.language === "typescript";
    if (installed) {
      const root = allowed(body.root);
      if (root && !sessionFor(body.language, root) && textLanguages.owns(body.language)) {
        return { ...(await textLanguages.handle(body, { allowed, inside })), engine: "text" };
      }
    } else if (textLanguages.owns(body.language)) return { ...(await textLanguages.handle(body, { allowed, inside })), engine: "text" };
    const language = body.language === "rust" ? "rust" : body.language === "python" ? "python" : body.language === "typescript" ? "typescript" : "";
    const action = String(body.action || "");
    if (!language) return { ok: false, message: "Use python, rust, typescript, or another supported language." };
    if (action === "stop") {
      stop(language);
      return { ok: true };
    }
    const root = allowed(body.root);
    if (!root) return { ok: false, message: "Open a folder before using the language server." };
    const session = sessionFor(language, root);
    const engine = language === "python" ? "pyright" : language === "rust" ? "rust-analyzer" : "tsserver";
    if (!session) return textLanguages.owns(language) ? { ...(await textLanguages.handle(body, { allowed, inside })), engine: "text" } : { ok: false, message: "That language server is not installed." };
    try {
      await session.ready;
    } catch (error) {
      stop(language);
      if (textLanguages.owns(language)) return { ...(await textLanguages.handle(body, { allowed, inside })), engine: "text" };
      return { ok: false, message: String(error?.message || "Language server did not start").slice(0, 180) };
    }
    if (action === "sync") {
      const files = body.files && typeof body.files === "object" ? body.files : {};
      const entries = Object.entries(files).filter(([file, text]) => inside(root, file) && ownedFile(language, file) && typeof text === "string" && text.length <= 200000).slice(0, 30);
      const keep = new Set();
      for (const [file, text] of entries) {
        const target = shadowFile(session, root, file);
        if (!target) continue;
        fs.mkdirSync(path.dirname(target), { recursive: true });
        fs.writeFileSync(target, text);
        session.open(target, text);
        keep.add(pathToUri(target));
      }
      session.closeExcept(keep);
      await session.settle();
      return { ok: true, engine, diagnostics: session.problems(session.shadow) };
    }
    const file = shadowFile(session, root, body.path);
    if (!file) return { ok: false, message: "That file is outside the open folder." };
    if (action === "hover") {
      const line = Math.max(1, Number(body.line) || 1);
      const character = Math.max(1, Number(body.character) || 1);
      if (session instanceof TsSession) {
        const text = await session.hover(file, line, character);
        return { ok: true, engine, text, line };
      }
      const result = await session.request("textDocument/hover", {
        textDocument: { uri: pathToUri(file) },
        position: { line: line - 1, character: character - 1 },
      });
      return { ok: true, engine, text: hoverText(result), line };
    }
    if (action === "completion") {
      const prefix = String(body.prefix || "");
      if (typeof body.text === "string" && body.text.length <= 200000) {
        fs.mkdirSync(path.dirname(file), { recursive: true });
        fs.writeFileSync(file, body.text);
        session.open(file, body.text);
        if (session.opening) await session.opening;
      }
      try {
        const items = await session.completions(file, Math.max(1, Number(body.line) || 1), Math.max(1, Number(body.character) || 1), prefix);
        return { ok: true, engine, items, prefix };
      } catch (error) {
        return { ok: false, message: String(error?.message || "Completion failed").slice(0, 180) };
      }
    }
    if (action === "definition") {
      if (typeof body.text === "string" && body.text.length <= 200000) {
        fs.mkdirSync(path.dirname(file), { recursive: true });
        fs.writeFileSync(file, body.text);
        session.open(file, body.text);
        await session.settle();
      }
      const line = Math.max(1, Number(body.line) || 1);
      const character = Math.max(1, Number(body.character) || 1);
      const loc = await session.locate(file, line, character);
      return loc ? { ok: true, engine, ...loc } : { ok: true, engine };
    }
    if (action === "rename") {
      const next = String(body.newName || "");
      if (!/^[A-Za-z_$][\w$]*$/.test(next)) return { ok: false, message: "Use a different name." };
      if (session instanceof TsSession) {
        const incoming = body.files && typeof body.files === "object" ? body.files : {};
        for (const [rel, text] of Object.entries(incoming).slice(0, 30)) {
          const abs = inside(root, rel);
          if (!abs || typeof text !== "string" || text.length > 200000) continue;
          fs.mkdirSync(path.dirname(abs), { recursive: true });
          fs.writeFileSync(abs, text);
          session.open(abs, text);
        }
        if (typeof body.text === "string" && body.text.length <= 200000) {
          fs.mkdirSync(path.dirname(file), { recursive: true });
          fs.writeFileSync(file, body.text);
          session.open(file, body.text);
        }
        if (session.opening) await session.opening;
        const edits = await session.rename(file, Math.max(1, Number(body.line) || 1), Math.max(1, Number(body.character) || 1), next);
        return edits.length ? { ok: true, engine, edits } : { ok: false, engine, message: "No uses of that name." };
      }
      const result = await session.request("textDocument/rename", {
        textDocument: { uri: pathToUri(file) },
        position: { line: Math.max(0, Number(body.line) - 1 || 0), character: Math.max(0, Number(body.character) - 1 || 0) },
        newName: next,
      });
      return { ok: true, engine, edits: session.edits(result, session.shadow) };
    }
    if (action === "diagnostics") {
      await session.settle();
      return { ok: true, engine, diagnostics: session.problems(session.shadow) };
    }
    return { ok: false, message: "Unknown language server action." };
  }

  return { handle, stopAll() { for (const language of [...sessions.keys()]) stop(language); } };
}

function ownedFile(language, file) {
  const name = String(file || "").toLowerCase();
  if (language === "python") return name.endsWith(".py");
  if (language === "rust") return name.endsWith(".rs");
  return /\.(ts|tsx|js|jsx|mjs|cjs)$/.test(name);
}

class LspSession {
  constructor(language, root, spec) {
    this.language = language;
    this.root = root;
    this.buffer = Buffer.alloc(0);
    this.nextId = 1;
    this.pending = new Map();
    this.diagnostics = new Map();
    this.opened = new Map();
    this.child = spawn(spec.command, spec.args, { cwd: root, stdio: ["pipe", "pipe", "pipe"] });
    this.child.stdout.on("data", (chunk) => this.push(chunk));
    this.child.on("exit", () => {
      for (const [, wait] of this.pending) wait.reject(new Error("Language server stopped"));
      this.pending.clear();
    });
    this.ready = this.request("initialize", {
      processId: process.pid,
      rootUri: pathToUri(root),
      capabilities: {
        textDocument: {
          hover: { contentFormat: ["plaintext", "markdown"] },
          completion: { completionItem: { snippetSupport: false } },
          publishDiagnostics: {},
          rename: {},
          synchronization: {},
        },
      },
      workspaceFolders: [{ uri: pathToUri(root), name: path.basename(root) }],
      initializationOptions: this.language === "python" ? {
        basedpyright: { analysis: { typeCheckingMode: "basic", diagnosticMode: "openFilesOnly" } },
      } : {},
    }, 20000).then(() => {
      this.notify("initialized", {});
    });
  }

  push(chunk) {
    this.buffer = Buffer.concat([this.buffer, chunk]);
    while (this.buffer.length) {
      const headerEnd = this.buffer.indexOf("\r\n\r\n");
      if (headerEnd < 0) return;
      const header = this.buffer.slice(0, headerEnd).toString("utf8");
      const match = header.match(/Content-Length: (\d+)/i);
      if (!match) {
        this.buffer = this.buffer.slice(headerEnd + 4);
        continue;
      }
      const length = Number(match[1]);
      const start = headerEnd + 4;
      if (this.buffer.length < start + length) return;
      const body = this.buffer.slice(start, start + length).toString("utf8");
      this.buffer = this.buffer.slice(start + length);
      this.dispatch(body);
    }
  }

  dispatch(body) {
    let message = null;
    try {
      message = JSON.parse(body);
    } catch {
      return;
    }
    if (message.method === "textDocument/publishDiagnostics") {
      this.diagnostics.set(message.params?.uri || "", message.params?.diagnostics || []);
      return;
    }
    if (message.id != null && this.pending.has(message.id)) {
      const wait = this.pending.get(message.id);
      this.pending.delete(message.id);
      if (message.error) wait.reject(new Error(String(message.error.message || "Language server error").slice(0, 180)));
      else wait.resolve(message.result ?? null);
    }
  }

  notify(method, params) {
    if (this.child.exitCode != null) return;
    this.child.stdin.write(encode({ jsonrpc: "2.0", method, params }));
  }

  request(method, params, timeout = 8000) {
    const id = this.nextId;
    this.nextId += 1;
    const promise = new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error("Language server timed out"));
      }, timeout);
      this.pending.set(id, {
        resolve: (value) => { clearTimeout(timer); resolve(value); },
        reject: (error) => { clearTimeout(timer); reject(error); },
      });
    });
    this.child.stdin.write(encode({ jsonrpc: "2.0", id, method, params }));
    return promise;
  }

  closeExcept(keep) {
    for (const uri of [...this.opened.keys()]) {
      if (keep.has(uri)) continue;
      this.notify("textDocument/didClose", { textDocument: { uri } });
      this.opened.delete(uri);
      this.diagnostics.delete(uri);
    }
  }

  open(file, text) {
    const uri = pathToUri(file);
    const version = (this.opened.get(uri) || 0) + 1;
    this.opened.set(uri, version);
    const languageId = this.language === "rust" ? "rust" : "python";
    if (version === 1) this.notify("textDocument/didOpen", { textDocument: { uri, languageId, version, text: String(text) } });
    else this.notify("textDocument/didChange", { textDocument: { uri, version }, contentChanges: [{ text: String(text) }] });
  }

  settle() {
    return new Promise((resolve) => setTimeout(resolve, 350));
  }

  problems(root) {
    const found = [];
    for (const [uri, items] of this.diagnostics) {
      const file = uriToPath(uri);
      const rel = path.relative(root, file);
      if (!rel || rel.startsWith("..")) continue;
      const itemPath = rel.split(path.sep).join("/");
      for (const item of items || []) {
        const message = String(item.message || "").split("\n")[0].slice(0, 180);
        const code = String(item.code?.value || item.code || "");
        if (!message || /reportUnknown|reportMissingParameterType|reportMissingTypeArgument|reportUnused/i.test(code)) continue;
        if (/未知|缺少类型注解|未使用|unknown type|missing a type annotation|is not accessed/i.test(message)) continue;
        found.push({ path: itemPath, line: Number(item.range?.start?.line || 0) + 1, message });
        if (found.length >= 30) return found;
      }
    }
    return found;
  }

  async completions(file, line, character, prefix) {
    const result = await this.request("textDocument/completion", {
      textDocument: { uri: pathToUri(file) },
      position: { line: Math.max(0, line - 1), character: Math.max(0, character - 1) },
      context: { triggerKind: 1 },
    });
    return completionItems(result, prefix);
  }

  async locate(file, line, character) {
    const result = await this.request("textDocument/definition", {
      textDocument: { uri: pathToUri(file) },
      position: { line: Math.max(0, line - 1), character: Math.max(0, character - 1) },
    });
    const item = Array.isArray(result) ? result[0] : result;
    if (!item) return null;
    const uri = item.targetUri || item.uri;
    const range = item.targetSelectionRange || item.targetRange || item.range;
    if (!uri || !range?.start) return null;
    const rel = path.relative(this.root, uriToPath(uri));
    if (!rel || rel.startsWith("..")) return null;
    return { path: rel.split(path.sep).join("/"), line: Number(range.start.line || 0) + 1, col: Number(range.start.character || 0) + 1 };
  }

  edits(result, root) {
    const lists = [];
    if (result?.changes) {
      for (const [uri, edits] of Object.entries(result.changes)) lists.push([uri, edits]);
    }
    for (const change of result?.documentChanges || []) {
      if (change?.textDocument?.uri && Array.isArray(change.edits)) lists.push([change.textDocument.uri, change.edits]);
    }
    const found = [];
    for (const [uri, edits] of lists) {
      const rel = path.relative(root, uriToPath(uri));
      if (!rel || rel.startsWith("..")) continue;
      const itemPath = rel.split(path.sep).join("/");
      for (const edit of edits || []) {
        if (!edit?.range) continue;
        found.push({ path: itemPath, start: edit.range.start, end: edit.range.end, text: String(edit.newText ?? "") });
      }
    }
    return found.slice(0, 80);
  }
}

class TsSession {
  constructor(root, spec) {
    this.root = root;
    this.buffer = Buffer.alloc(0);
    this.nextId = 1;
    this.pending = new Map();
    this.diagnostics = new Map();
    this.syntax = new Map();
    this.semanticDiags = new Map();
    this.semantic = new Set();
    this.opened = new Set();
    this.child = spawn(spec.command, spec.args, { cwd: root, stdio: ["pipe", "pipe", "pipe"] });
    this.child.stdout.on("data", (chunk) => this.push(chunk));
    this.child.on("exit", () => {
      for (const [, wait] of this.pending) wait.reject(new Error("TypeScript server stopped"));
      this.pending.clear();
    });
    this.ready = this.request("configure", { preferences: { includePackageJsonAutoImports: "off", disableAutomaticTypingAcquisition: true } }).then(() => undefined);
  }

  push(chunk) {
    this.buffer = Buffer.concat([this.buffer, chunk]);
    while (this.buffer.length) {
      const headerEnd = this.buffer.indexOf("\r\n\r\n");
      if (headerEnd < 0) return;
      const header = this.buffer.slice(0, headerEnd).toString("utf8");
      const match = header.match(/Content-Length: (\d+)/i);
      if (!match) {
        this.buffer = this.buffer.slice(headerEnd + 4);
        continue;
      }
      const length = Number(match[1]);
      const start = headerEnd + 4;
      if (this.buffer.length < start + length) return;
      const body = this.buffer.slice(start, start + length).toString("utf8");
      this.buffer = this.buffer.slice(start + length);
      this.dispatch(body);
    }
  }

  dispatch(body) {
    let message = null;
    try {
      message = JSON.parse(body);
    } catch {
      return;
    }
    if (message.type === "event" && message.event === "typingsInstallerPid") {
      this.installer = Number(message.body?.pid) || 0;
      return;
    }
    if (message.type === "event" && (message.event === "semanticDiag" || message.event === "syntaxDiag" || message.event === "syntacticDiag")) {
      const file = message.body?.file || "";
      if (file && message.event === "semanticDiag") {
        this.semanticDiags.set(file, message.body?.diagnostics || []);
        this.semantic.add(file);
      } else if (file) {
        this.syntax.set(file, message.body?.diagnostics || []);
      }
      if (file) this.diagnostics.set(file, [...(this.syntax.get(file) || []), ...(this.semanticDiags.get(file) || [])]);
      this.onDiag?.();
      return;
    }
    if (message.type === "response" && this.pending.has(message.request_seq)) {
      const wait = this.pending.get(message.request_seq);
      this.pending.delete(message.request_seq);
      if (!message.success) wait.reject(new Error(String(message.message || "TypeScript server error").slice(0, 180)));
      else wait.resolve(message.body ?? null);
    }
  }

  request(command, args, timeout = 8000) {
    const id = this.nextId;
    this.nextId += 1;
    const promise = new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error("TypeScript server timed out"));
      }, timeout);
      this.pending.set(id, {
        resolve: (value) => { clearTimeout(timer); resolve(value); },
        reject: (error) => { clearTimeout(timer); reject(error); },
      });
    });
    if (this.child.exitCode == null) this.child.stdin.write(`${JSON.stringify({ seq: id, type: "request", command, arguments: args })}\n`);
    return promise;
  }

  scriptKind(file) {
    if (/\.tsx$/i.test(file)) return "TSX";
    if (/\.ts$/i.test(file)) return "TS";
    if (/\.jsx$/i.test(file)) return "JSX";
    return "JS";
  }

  open(file, text) {
    const first = !this.opened.has(file);
    this.opened.add(file);
    const args = { file, fileContent: String(text), scriptKindName: this.scriptKind(file) };
    this.semantic.delete(file);
    const closed = first ? Promise.resolve() : this.request("close", { file }).catch(() => null);
    const pending = closed.then(() => this.request("open", args)).catch(() => null);
    this.opening = (this.opening || Promise.resolve()).then(() => pending);
  }

  closeExcept(keep) {
    for (const file of [...this.opened]) {
      if (keep.has(pathToUri(file))) continue;
      this.request("close", { file }).catch(() => null);
      this.opened.delete(file);
      this.diagnostics.delete(file);
      this.syntax.delete(file);
      this.semanticDiags.delete(file);
      this.semantic.delete(file);
    }
  }

  async settle() {
    if (this.opening) await this.opening;
    const files = [...this.opened];
    if (!files.length) return;
    this.semantic.clear();
    this.request("geterr", { delay: 0, files }).catch(() => null);
    await new Promise((resolve) => {
      let timer = null;
      const done = () => { clearTimeout(timer); this.onDiag = null; resolve(); };
      timer = setTimeout(done, 1500);
      this.onDiag = () => { if (files.every((file) => this.semantic.has(file))) done(); };
    });
  }

  problems(root) {
    const found = [];
    for (const [file, items] of this.diagnostics) {
      const rel = path.relative(root, file);
      if (!rel || rel.startsWith("..")) continue;
      const itemPath = rel.split(path.sep).join("/");
      for (const item of items || []) {
        const message = String(item.text || "").split("\n")[0].slice(0, 180);
        if (!message || item.category === "suggestion") continue;
        found.push({ path: itemPath, line: Number(item.start?.line || 1), message });
        if (found.length >= 30) return found;
      }
    }
    return found;
  }

  shutdown() {
    if (!this.installer) return;
    try { process.kill(this.installer, "SIGTERM"); } catch { /* already gone */ }
    this.installer = 0;
  }

  async completions(file, line, character, prefix) {
    const body = await this.request("completionInfo", {
      file,
      line,
      offset: character,
      includeExternalModuleExports: false,
      includeInsertTextCompletions: true,
    });
    return completionItems(body?.entries || [], prefix);
  }

  async hover(file, line, character) {
    const body = await this.request("quickinfo", { file, line, offset: character });
    return [body?.displayString, body?.documentation].filter(Boolean).join(" — ").replace(/\s+/g, " ").trim().slice(0, 500);
  }

  async locate(file, line, character) {
    const body = await this.request("definition", { file, line, offset: character });
    const item = Array.isArray(body) ? body[0] : body;
    if (!item?.file || !item.start) return null;
    const rel = path.relative(this.root, item.file);
    if (!rel || rel.startsWith("..")) return null;
    return { path: rel.split(path.sep).join("/"), line: Number(item.start.line) || 1, col: Number(item.start.offset) || 1 };
  }

  async rename(file, line, character, newName) {
    const body = await this.request("rename", { file, line, offset: character });
    if (!body?.info || body.info.canRename === false) return [];
    const edits = [];
    for (const group of body.locs || []) {
      const rel = path.relative(this.root, group.file || file);
      if (!rel || rel.startsWith("..")) continue;
      const itemPath = rel.split(path.sep).join("/");
      for (const span of group.locs || []) {
        if (!span?.start || !span?.end) continue;
        edits.push({
          path: itemPath,
          start: { line: Math.max(0, Number(span.start.line) - 1), character: Math.max(0, Number(span.start.offset) - 1) },
          end: { line: Math.max(0, Number(span.end.line) - 1), character: Math.max(0, Number(span.end.offset) - 1) },
          text: newName,
        });
        if (edits.length >= 80) return edits;
      }
    }
    return edits;
  }
}
