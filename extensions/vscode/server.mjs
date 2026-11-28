import http from "node:http";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFile, spawn } from "node:child_process";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { createLsp } from "./ide-host/lsp.mjs";

export const STUDIO_HOST = "localhost";
export const STUDIO_PORT = 5197;
const TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript",
  ".css": "text/css",
  ".svg": "image/svg+xml",
  ".json": "application/json",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".gif": "image/gif",
  ".woff2": "font/woff2",
  ".wasm": "application/wasm",
  ".map": "application/json",
  ".txt": "text/plain",
  ".ico": "image/x-icon",
};

const NEW_PROJECT = `<script>
if (new URLSearchParams(location.search).get("new") === "1") {
  const started = Date.now();
  const timer = setInterval(function () {
    const button = Array.prototype.find.call(document.querySelectorAll("button"), function (item) {
      const label = item.textContent.trim();
      return label === "New Project" || label === "新建项目";
    });
    if (button) {
      clearInterval(timer);
      button.click();
    } else if (Date.now() - started > 8000) {
      clearInterval(timer);
    }
  }, 200);
}
</script>`;

const PUBLIC_API = "https://www.invest-pro.ai";
const DESKTOP_CLIENT_PATTERN = /^[0-9]+-[a-z0-9]+\.apps\.googleusercontent\.com$/;
export const BUILTIN_DESKTOP_CLIENT_ID = "863198523325-fd4ocgke8kkr1uvgl0rjq25l8al9d29o.apps.googleusercontent.com";
const LOGIN_ORIGINS = new Set(["http://127.0.0.1:5175", "http://localhost:5175", "http://127.0.0.1:5197", "http://localhost:5197"]);
let listening = null;
let boundPort = STUDIO_PORT;
const pluginRoots = new Map();
const pluginIdPattern = /^[A-Za-z0-9][A-Za-z0-9-]{0,50}\.[A-Za-z0-9][A-Za-z0-9._-]{0,80}$/;
const pluginEntryPattern = /^(?:gui|media|webview)\/index\.html$|^index\.html$/;

export function setPluginRoots(next) {
  pluginRoots.clear();
  for (const [id, dir] of Object.entries(next || {})) rememberPluginRoot(id, dir);
}

export function rememberPluginRoot(id, dir) {
  if (!pluginIdPattern.test(id) || !dir) return false;
  const root = path.resolve(String(dir));
  if (!fs.existsSync(root) || /investpro/i.test(root)) return false;
  pluginRoots.set(id, root);
  return true;
}

function pluginRoot(id) {
  if (!pluginIdPattern.test(String(id || ""))) return "";
  return pluginRoots.get(id) || "";
}

function pluginFile(id, rel) {
  const root = pluginRoot(id);
  const clean = String(rel || "").replace(/\\/g, "/");
  if (!root || !clean || clean.includes("..") || clean.startsWith("/") || clean.includes("\0")) return "";
  const abs = path.resolve(root, clean);
  if (abs !== root && !abs.startsWith(`${root}${path.sep}`)) return "";
  try {
    const stat = fs.statSync(abs);
    if (!stat.isFile() || stat.size <= 0 || stat.size > 8000000) return "";
  } catch {
    return "";
  }
  return abs;
}

function rewritePluginHtml(html, id, entry) {
  const base = path.posix.dirname(entry);
  const shim = "<script>var __studioPluginApi;var __studioMemory={};var __studioSession={};function __studioStore(box){return{getItem:function(key){return Object.prototype.hasOwnProperty.call(box,key)?box[key]:null;},setItem:function(key,value){box[String(key)]=String(value);},removeItem:function(key){delete box[key];},clear:function(){Object.keys(box).forEach(function(key){delete box[key];});},key:function(index){return Object.keys(box)[index]||null;},get length(){return Object.keys(box).length;}};}try{Object.defineProperty(window,\"localStorage\",{configurable:true,get:function(){return __studioStore(__studioMemory);}});}catch(e){}try{Object.defineProperty(window,\"sessionStorage\",{configurable:true,get:function(){return __studioStore(__studioSession);}});}catch(e){}window.acquireVsCodeApi=function(){if(__studioPluginApi)return __studioPluginApi;var state;__studioPluginApi={postMessage:function(message){parent.postMessage({source:\"skill-studio-plugin\",message:message},\"*\");},getState:function(){return state;},setState:function(next){state=next;return next;}};return __studioPluginApi;};var vscode=window.acquireVsCodeApi();window.addEventListener(\"error\",function(event){parent.postMessage({source:\"skill-studio-plugin\",message:{messageType:\"skill-studio-page-error\",data:String(event.message||\"error\").slice(0,300)}},\"*\");});window.addEventListener(\"unhandledrejection\",function(event){var reason=event.reason;parent.postMessage({source:\"skill-studio-plugin\",message:{messageType:\"skill-studio-page-error\",data:String(reason&&reason.message||reason||\"rejection\").slice(0,300)}},\"*\");});</script>";
  const rewritten = String(html || "").replace(/(src|href)=("|')([^"']+)\2/g, (all, attr, quote, value) => {
    if (/^(?:https?:|data:|blob:|vscode-webview:|javascript:)/i.test(value)) return `${attr}=${quote}${quote}`;
    const raw = value.startsWith("/") ? `${base}/${value.slice(1)}` : `${base}/${value}`;
    const normalized = path.posix.normalize(raw).replace(/^\/+/, "");
    if (!normalized || normalized.startsWith("..") || normalized.includes("\0")) return `${attr}=${quote}${quote}`;
    return `${attr}=${quote}/plugin-ext/${encodeURIComponent(id)}/${normalized.split("/").map(encodeURIComponent).join("/")}${quote}`;
  });
  return rewritten.includes("<head>") ? rewritten.replace("<head>", `<head>${shim}`) : `${shim}${rewritten}`;
}

function sendPlugin(response, id, rel) {
  const clean = String(rel || "").replace(/\\/g, "/");
  if (!pluginIdPattern.test(id) || !clean || clean.includes("..") || (clean.endsWith(".html") && !pluginEntryPattern.test(clean))) {
    response.writeHead(404, { "content-type": "text/plain" });
    response.end("Missing plugin file");
    return;
  }
  const file = pluginFile(id, clean);
  if (!file) {
    response.writeHead(404, { "content-type": "text/plain", "access-control-allow-origin": "*" });
    response.end("Missing plugin file");
    return;
  }
  const ext = path.extname(file).toLowerCase();
  const headers = {
    "content-type": TYPES[ext] || "application/octet-stream",
    "cache-control": "no-store",
    "access-control-allow-origin": "*",
  };
  if (ext === ".html") {
    const localOrigin = `http://127.0.0.1:${boundPort} http://localhost:${boundPort}`;
    headers["content-security-policy"] = `default-src 'none'; script-src 'unsafe-inline' ${localOrigin}; style-src 'unsafe-inline' ${localOrigin}; img-src ${localOrigin} data:; font-src ${localOrigin} data:; connect-src ${localOrigin};`;
    response.writeHead(200, headers);
    response.end(rewritePluginHtml(fs.readFileSync(file, "utf8"), id, clean));
    return;
  }
  response.writeHead(200, headers);
  fs.createReadStream(file).pipe(response);
}

function openSystemBrowser(url) {
  let parsed;
  try { parsed = new URL(url); } catch { return Promise.reject(new Error("browser-unavailable")); }
  if (parsed.protocol !== "https:" || parsed.hostname !== "accounts.google.com") return Promise.reject(new Error("browser-unavailable"));
  return new Promise((resolve, reject) => {
    execFile("open", [parsed.href], (error) => (error ? reject(error) : resolve()));
  });
}

async function exchangeLocal(payload, signal) {
  const reasons = { 400: "authorization-rejected", 401: "authorization-rejected", 403: "access-denied", 404: "backend-not-ready", 408: "exchange-timeout", 422: "invalid-request", 429: "rate-limited", 500: "service-unavailable", 502: "service-unavailable", 503: "configuration-or-service", 504: "exchange-timeout" };
  let response;
  try {
    response = await fetch(`${PUBLIC_API}/api/auth/google-login/desktop`, {
      method: "POST", redirect: "error", cache: "no-store", signal,
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify(payload),
    });
  } catch { throw new Error("network-unavailable"); }
  const text = await response.text();
  if (text.length > 65536) throw Object.assign(new Error("invalid-response"), { status: response.status });
  if (!response.ok) throw Object.assign(new Error(reasons[response.status] || "exchange-failed"), { status: response.status });
  let data;
  try { data = JSON.parse(text); } catch { throw Object.assign(new Error("invalid-response"), { status: response.status }); }
  if (!data || typeof data.access_token !== "string" || !data.access_token || data.token_type !== "bearer" || !data.user || typeof data.user.email !== "string") {
    throw Object.assign(new Error("invalid-response"), { status: response.status });
  }
  return data;
}

function createPluginGoogleLogin(options = {}) {
  const clientId = String(options.googleClientId || process.env.GOOGLE_DESKTOP_CLIENT_ID || BUILTIN_DESKTOP_CLIENT_ID).trim();
  const oauthFile = String(options.oauthModulePath || "");
  const openExternal = typeof options.openExternal === "function" ? options.openExternal : openSystemBrowser;
  if (!DESKTOP_CLIENT_PATTERN.test(clientId) || !oauthFile || !fs.existsSync(oauthFile)) {
    return { ready: false, start: async () => ({ ok: false, error: "not-configured" }), cancel: () => {} };
  }
  const { createGoogleOAuth } = createRequire(oauthFile)(oauthFile);
  const oauth = createGoogleOAuth({ clientId, openExternal, exchange: exchangeLocal, log: () => {} });
  return { ready: true, start: () => oauth.start(), cancel: () => oauth.cancel() };
}

function allowedLoginOrigin(origin) {
  if (LOGIN_ORIGINS.has(origin || "")) return origin;
  if (origin === `http://127.0.0.1:${boundPort}` || origin === `http://localhost:${boundPort}`) return origin;
  return "";
}

function sendJson(response, status, body, origin) {
  const headers = { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", vary: "Origin" };
  if (origin) headers["access-control-allow-origin"] = origin;
  response.writeHead(status, headers);
  response.end(JSON.stringify(body));
}

function sendIndex(response, indexFile, freshProject) {
  let html = fs.readFileSync(indexFile, "utf8");
  html = html.replace("</head>", `<script>window.__SKILL_STUDIO_PLUGIN__=true;</script></head>`);
  if (freshProject) html = html.replace("</head>", `${NEW_PROJECT}</head>`);
  response.writeHead(200, {
    "content-type": "text/html; charset=utf-8",
    "cache-control": "no-cache",
  });
  response.end(html);
}

export function publicApiPath(pathname) {
  return pathname === "/api/auth" || pathname.startsWith("/api/auth/") || pathname === "/api/skill-studio" || pathname.startsWith("/api/skill-studio/") || pathname === "/api/model-config/ask";
}

const IDE_HOST = "http://127.0.0.1:8787";
const LSP_ROOTS = [os.homedir(), "/tmp", "/private/tmp", "/Volumes", "/opt", "/usr/local"].filter(Boolean);
let pageLsp = null;

function lspAllowed(root) {
  const resolved = path.resolve(String(root || ""));
  if (!LSP_ROOTS.some((prefix) => resolved === prefix || resolved.startsWith(`${prefix}${path.sep}`))) return "";
  return resolved;
}

function lspInside(root, target) {
  const base = lspAllowed(root);
  if (!base) return "";
  const resolved = path.resolve(base, target || ".");
  if (resolved !== base && !resolved.startsWith(`${base}${path.sep}`)) return "";
  return resolved;
}

function completionService() {
  if (!pageLsp) pageLsp = createLsp({ allowed: lspAllowed, inside: lspInside });
  return pageLsp;
}

export function localWorkspaceHost(value) {
  const host = String(value || "").trim().toLowerCase();
  if (host === "localhost" || host === "127.0.0.1" || host === "::1") return host;
  return "";
}

export function workspaceHost(value) {
  const local = localWorkspaceHost(value);
  if (local) return local;
  const host = String(value || "").trim();
  if (!/^(?:[A-Za-z][\w.-]{0,32}@)?[A-Za-z0-9](?:[A-Za-z0-9-]{0,62}\.)*[A-Za-z0-9](?:[A-Za-z0-9-]{0,62})$/.test(host)) return "";
  const name = host.split("@").pop().toLowerCase();
  if (name === "github.com" || name.endsWith(".github.com")) return "";
  return host;
}

export function pickDevcontainer(names) {
  return String(names || "").split("\n").map((item) => item.trim()).find((item) => /^[A-Za-z0-9][\w.-]{0,80}$/.test(item) && !/investpro/i.test(item)) || "";
}

export function containerStartAllowed(root) {
  const raw = String(root || "");
  if (!raw.startsWith("/") || raw.split("/").includes("..") || /investpro/i.test(raw)) return false;
  const value = path.resolve(raw);
  return value.startsWith("/") && !/investpro/i.test(value);
}

export function remoteFolder(value) {
  const text = String(value || "").trim();
  if (!text.startsWith("/") || text.length > 240 || text.split("/").includes("..") || /[\0\r\n'"`$;&|<>\\ ]/.test(text)) return "";
  return text;
}

export function pluginEntryName(names) {
  const found = new Set((Array.isArray(names) ? names : []).map((item) => String(item || "").replace(/\\/g, "/")));
  return ["webview/index.html", "media/index.html", "gui/index.html"].find((item) => found.has(item)) || "";
}

function readDevcontainerJson(raw) {
  const stripped = String(raw || "").replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
  try { return JSON.parse(stripped); } catch { return null; }
}

export function devcontainerLaunch(root, raw) {
  const folder = path.resolve(String(root || ""));
  if (!containerStartAllowed(folder) || /investpro/i.test(String(raw || ""))) return null;
  const data = readDevcontainerJson(raw);
  const compose = data?.dockerComposeFile;
  const name = Array.isArray(compose) ? compose[0] : compose;
  if (typeof name === "string" && name && !name.includes("..") && !path.isAbsolute(name) && !/investpro/i.test(name)) {
    const base = path.join(folder, ".devcontainer");
    const file = path.resolve(base, name);
    if ((file === base || file.startsWith(`${base}${path.sep}`)) && fs.existsSync(file)) {
      let text = "";
      try { text = fs.readFileSync(file, "utf8"); } catch { text = ""; }
      if (/investpro/i.test(text)) return null;
      return { command: "docker", args: ["compose", "-f", file, "up", "-d"], cwd: base };
    }
  }
  return { command: "devcontainer", args: ["up", "--workspace-folder", folder], cwd: folder };
}

function readWorkspaceChoice(root) {
  const devcontainer = fs.existsSync(path.join(root, ".devcontainer", "devcontainer.json"));
  const file = path.join(root, ".studio", "remote.json");
  if (!fs.existsSync(file)) return { host: "", devcontainer, remote: "" };
  try {
    const data = JSON.parse(fs.readFileSync(file, "utf8"));
    return { host: workspaceHost(data?.host), devcontainer, remote: remoteFolder(data?.path) };
  } catch {
    return { host: "", devcontainer, remote: "" };
  }
}

function sshLocal(host) {
  return new Promise((resolve) => {
    execFile("ssh", ["-o", "BatchMode=yes", "-o", "ConnectTimeout=3", host, "true"], { timeout: 4000 }, (error) => {
      resolve(!error);
    });
  });
}

function sshRun(host, args) {
  return new Promise((resolve) => {
    execFile("ssh", ["-o", "BatchMode=yes", "-o", "ConnectTimeout=3", host, "--", ...args], { timeout: 5000, maxBuffer: 200000 }, (error, stdout) => {
      resolve({ ok: !error, output: error ? "" : String(stdout || "") });
    });
  });
}

function safeRel(value) {
  const rel = String(value || "").replace(/\\/g, "/");
  if (!rel || rel.length > 240 || rel.startsWith("/") || rel.split("/").some((part) => !part || part === "." || part === "..")) return "";
  if (!/^[\w./@+-]+$/.test(rel)) return "";
  return rel;
}

function runningDevcontainer(root) {
  return new Promise((resolve) => {
    execFile("docker", ["ps", "--filter", `label=devcontainer.local_folder=${root}`, "--format", "{{.Names}}"], { timeout: 4000 }, (error, stdout) => {
      resolve(error ? "" : pickDevcontainer(stdout));
    });
  });
}

function composeRunning(plan) {
  if (plan?.command !== "docker") return Promise.resolve("");
  return new Promise((resolve) => {
    execFile("docker", ["compose", "-f", plan.args[2], "ps", "--status", "running", "--format", "{{.Name}}"], { cwd: plan.cwd, timeout: 4000 }, (error, stdout) => {
      resolve(error ? "" : pickDevcontainer(stdout));
    });
  });
}

function startFolderContainer(root) {
  return new Promise((resolve) => {
    let raw = "";
    try { raw = fs.readFileSync(path.join(root, ".devcontainer", "devcontainer.json"), "utf8"); } catch {
      resolve({ container: "", started: false });
      return;
    }
    const plan = devcontainerLaunch(root, raw);
    if (!plan) {
      resolve({ container: "", started: false });
      return;
    }
    execFile(plan.command, plan.args, { cwd: plan.cwd, timeout: 20000 }, async () => {
      const labeled = await runningDevcontainer(root);
      const named = labeled || await composeRunning(plan);
      resolve({ container: named, started: Boolean(named) });
    });
  });
}
const IDE_PATHS = new Set(["/api/health", "/api/exec", "/api/git", "/api/debug", "/api/lsp", "/api/conda", "/api/python", "/api/open", "/api/write", "/api/check", "/api/sync", "/api/db", "/api/marketplace-search", "/api/model", "/api/pick-folder"]);
let ideHostChild = null;
let ideHostEntry = "";

function ideApiPath(pathname) {
  return IDE_PATHS.has(pathname);
}

async function ideHostReady() {
  try {
    const health = await fetch(`${IDE_HOST}/api/health`);
    return health.ok;
  } catch {
    return false;
  }
}

export async function ensureIdeHost(entry) {
  if (entry) ideHostEntry = entry;
  if (await ideHostReady()) return true;
  const script = ideHostEntry && fs.existsSync(ideHostEntry) ? ideHostEntry : "";
  if (!script) return false;
  if (!ideHostChild || ideHostChild.exitCode != null) {
    ideHostChild = spawn(process.execPath, [script], {
      cwd: path.dirname(script),
      stdio: "ignore",
      detached: true,
    });
    ideHostChild.unref();
  }
  for (let attempt = 0; attempt < 20; attempt += 1) {
    await new Promise((resolve) => setTimeout(resolve, 150));
    if (await ideHostReady()) return true;
  }
  return false;
}

function readSystemClipboard(done) {
  const finish = (error, stdout) => done(error ? "" : String(stdout || ""));
  const tryCommands = (commands) => {
    const next = (index) => {
      if (index >= commands.length) {
        done("");
        return;
      }
      const [command, args] = commands[index];
      execFile(command, args, { timeout: 2000, maxBuffer: 256 * 1024 }, (error, stdout) => {
        if (!error && stdout) done(String(stdout));
        else next(index + 1);
      });
    };
    next(0);
  };
  if (process.platform === "win32") {
    execFile("powershell.exe", ["-NoProfile", "-Command", "Get-Clipboard -Raw"], { timeout: 2000, maxBuffer: 256 * 1024, windowsHide: true }, finish);
    return;
  }
  if (process.platform === "darwin") {
    tryCommands([["/usr/bin/pbpaste", []], ["pbpaste", []]]);
    return;
  }
  tryCommands([
    ["wl-paste", ["--no-newline"]],
    ["xclip", ["-selection", "clipboard", "-o"]],
    ["xsel", ["--clipboard", "--output"]],
  ]);
}

async function proxyIdeHost(request, response, url) {
  let body;
  if (request.method !== "GET" && request.method !== "HEAD") {
    try { body = await readBody(request, 8000000); } catch {
      if (!response.headersSent) {
        response.writeHead(413, { "content-type": "application/json; charset=utf-8" });
        response.end(JSON.stringify({ ok: false, message: "Request too large" }));
      }
      return;
    }
  } else {
    request.resume();
  }
  let parsed = null;
  if (url.pathname === "/api/lsp" && body) {
    try { parsed = JSON.parse(body.toString("utf8")); } catch { parsed = null; }
  }
  if (!(await ideHostReady())) await ensureIdeHost();
  const sendJson = (payload) => {
    if (response.headersSent) return;
    response.writeHead(200, { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" });
    response.end(JSON.stringify(payload));
  };
  if (parsed && ["python", "typescript", "rust"].includes(parsed.language)) {
    try {
      sendJson(await completionService().handle(parsed));
    } catch (error) {
      sendJson({ ok: false, message: String(error?.message || "Language server failed").slice(0, 180) });
    }
    return;
  }
  try {
    const upstream = await fetch(`${IDE_HOST}${url.pathname}${url.search}`, {
      method: request.method,
      headers: { accept: "application/json", "content-type": "application/json" },
      body,
    });
    const payload = Buffer.from(await upstream.arrayBuffer());
    if (parsed?.action === "completion") {
      let data = null;
      try { data = JSON.parse(payload.toString("utf8")); } catch { data = null; }
      if (!(data && data.ok === true && Array.isArray(data.items))) {
        sendJson(await completionService().handle(parsed));
        return;
      }
    }
    if (!response.headersSent) {
      response.writeHead(upstream.status, {
        "content-type": upstream.headers.get("content-type") || "application/json",
        "cache-control": "no-store",
      });
      response.end(payload.slice(0, 8000000));
    }
  } catch {
    if (parsed?.action === "completion") {
      try {
        sendJson(await completionService().handle(parsed));
        return;
      } catch { /* The page service could not answer. */ }
    }
    sendJson({ ok: false, message: "The local IDE host is not running." });
  }
}

function readBody(request, limit = 1000000) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    request.on("data", (chunk) => {
      size += chunk.length;
      if (size > limit) {
        reject(new Error("too-large"));
        request.destroy();
        return;
      }
      chunks.push(chunk);
    });
    request.on("end", () => resolve(Buffer.concat(chunks)));
    request.on("error", reject);
  });
}

async function proxyPublicApi(request, response, url) {
  let target;
  try { target = new URL(url.pathname + url.search, PUBLIC_API); } catch { target = null; }
  if (!target || target.origin !== PUBLIC_API || !publicApiPath(target.pathname)) {
    response.writeHead(400, { "content-type": "text/plain" });
    response.end("Rejected");
    return;
  }
  const ask = target.pathname === "/api/model-config/ask";
  if (ask && request.method !== "POST") {
    response.writeHead(405, { "content-type": "text/plain", "cache-control": "no-store" });
    response.end("POST only");
    return;
  }
  const headers = { accept: request.headers.accept || "application/json" };
  if (request.headers["content-type"]) headers["content-type"] = String(request.headers["content-type"]).slice(0, 120);
  if (request.headers.authorization) headers.authorization = String(request.headers.authorization).slice(0, 4096);
  if (request.headers["idempotency-key"]) headers["idempotency-key"] = String(request.headers["idempotency-key"]).slice(0, 80);
  let body;
  if (request.method !== "GET" && request.method !== "HEAD") {
    try { body = await readBody(request); } catch {
      if (!response.headersSent) {
        response.writeHead(413, { "content-type": "text/plain" });
        response.end("Request too large");
      }
      return;
    }
  } else {
    request.resume();
  }
  if (ask) {
    let parsed;
    try { parsed = JSON.parse(body?.toString("utf8") || ""); } catch { parsed = null; }
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      response.writeHead(400, { "content-type": "text/plain" });
      response.end("Rejected");
      return;
    }
    delete parsed.api_key_override;
    delete parsed.session_keys;
    delete parsed.key;
    body = Buffer.from(JSON.stringify(parsed));
  }
  let upstream;
  try {
    upstream = await fetch(target, { method: request.method, headers, body, redirect: "manual" });
  } catch {
    if (!response.headersSent) {
      response.writeHead(502, { "content-type": "application/json; charset=utf-8" });
      response.end(JSON.stringify({ ok: false, error: "upstream-unavailable" }));
    }
    return;
  }
  const payload = Buffer.from(await upstream.arrayBuffer());
  if (payload.length > 2000000) {
    response.writeHead(502, { "content-type": "text/plain" });
    response.end("Upstream response too large");
    return;
  }
  const out = {
    "content-type": upstream.headers.get("content-type") || "application/octet-stream",
    "cache-control": "no-store",
  };
  const location = upstream.headers.get("location");
  if (location) {
    try {
      const parsed = new URL(location, PUBLIC_API);
      if (parsed.protocol === "https:") out.location = parsed.toString();
    } catch { /* Leave out an unusable redirect. */ }
  }
  response.writeHead(upstream.status, out);
  response.end(payload);
}

function listen(server, port) {
  return new Promise((resolve, reject) => {
    const onError = (error) => {
      server.removeListener("error", onError);
      if (error?.code === "EADDRINUSE" && port !== 0) {
        resolve(listen(server, 0));
        return;
      }
      reject(error);
    };
    server.once("error", onError);
    server.listen(port, STUDIO_HOST, () => {
      server.removeListener("error", onError);
      resolve(server.address().port);
    });
  });
}

function localModelUrl(value) {
  let target;
  try { target = new URL(String(value || "")); } catch { return null; }
  if (target.protocol !== "http:") return null;
  if (target.hostname !== "127.0.0.1" && target.hostname !== "localhost") return null;
  if (!target.pathname || target.pathname === "/") target.pathname = "/v1/chat/completions";
  return target;
}

function installedPluginDir(id) {
  if (!pluginIdPattern.test(id) || /investpro/i.test(id)) return "";
  const homes = [path.join(os.homedir(), ".vscode", "extensions"), path.join(os.homedir(), ".cursor", "extensions")];
  for (const home of homes) {
    let names = [];
    try { names = fs.readdirSync(home); } catch { continue; }
    const match = names.find((name) => (name === id || name.startsWith(`${id}-`)) && !/investpro/i.test(name));
    if (!match) continue;
    const dir = path.join(home, match);
    if (fs.existsSync(dir) && fs.statSync(dir).isDirectory()) return dir;
  }
  return "";
}

async function pluginPage(request, response) {
  const send = (payload) => {
    if (response.headersSent) return;
    response.writeHead(200, { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" });
    response.end(JSON.stringify(payload));
  };
  if (request.method !== "POST") {
    send({ ok: false, page: "" });
    return;
  }
  let body = {};
  try { body = JSON.parse((await readBody(request)).toString("utf8") || "{}"); } catch { body = {}; }
  const id = String(body.id || "");
  const dir = installedPluginDir(id);
  if (!dir) {
    send({ ok: false, page: "" });
    return;
  }
  const names = ["webview/index.html", "media/index.html", "gui/index.html"].filter((rel) => fs.existsSync(path.join(dir, rel)));
  const entry = pluginEntryName(names);
  if (!entry || !rememberPluginRoot(id, dir)) {
    send({ ok: false, page: "" });
    return;
  }
  send({ ok: true, page: `http://localhost:${boundPort}/plugin-ext/${encodeURIComponent(id)}/${entry}` });
}

async function workspaceAttach(request, response) {
  const send = (payload) => {
    if (response.headersSent) return;
    response.writeHead(200, { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" });
    response.end(JSON.stringify(payload));
  };
  if (request.method !== "POST") {
    send({ ok: false, target: "local", message: "POST only" });
    return;
  }
  let body = {};
  try { body = JSON.parse((await readBody(request)).toString("utf8") || "{}"); } catch { body = {}; }
  const root = lspAllowed(body.root);
  if (!root) {
    send({ ok: false, target: "local", message: "Open a folder on this computer." });
    return;
  }
  const choice = readWorkspaceChoice(root);
  const host = workspaceHost(body.host) || choice.host;
  const ssh = host && await sshLocal(host);
  let remoteReady = false;
  let files = [];
  if (ssh && choice.remote) {
    remoteReady = (await sshRun(host, ["test", "-d", choice.remote])).ok;
    if (remoteReady) {
      const listed = await sshRun(host, ["find", choice.remote, "-maxdepth", "2", "-type", "f"]);
      const prefix = choice.remote.endsWith("/") ? choice.remote : `${choice.remote}/`;
      files = listed.output.split("\n").map((line) => line.trim()).flatMap((line) => {
        if (!line.startsWith(prefix)) return [];
        const rel = safeRel(line.slice(prefix.length));
        return rel ? [rel] : [];
      }).slice(0, 24);
    }
  }
  if (body.action === "read") {
    const rel = safeRel(body.path);
    if (!ssh || !remoteReady || !rel || !files.includes(rel)) {
      send({ ok: false, text: "" });
      return;
    }
    const read = await sshRun(host, ["cat", "--", `${choice.remote}/${rel}`]);
    const text = read.ok && !read.output.includes("\0") ? read.output.slice(0, 20000) : "";
    send({ ok: Boolean(text), text, path: rel });
    return;
  }
  let container = "";
  let started = false;
  if (!ssh && choice.devcontainer) {
    container = await runningDevcontainer(root);
    if (!container && body.start === true) {
      const launched = await startFolderContainer(root);
      container = launched.container;
      started = launched.started;
    }
  }
  const target = ssh ? "ssh" : container ? "devcontainer" : "local";
  const message = ssh
    ? (remoteReady
      ? `Workspace files are read from ${host}:${choice.remote}. Language service and debugging stay on this computer.`
      : `SSH to ${host} is connected. Add a path in .studio/remote.json to read that machine's files.`)
    : container
      ? (started
        ? `Started the dev container ${container} for this folder.`
        : `Workspace is the running dev container ${container}.`)
      : choice.devcontainer
        ? "This folder's dev container did not start, so the folder stays on this computer."
        : host
          ? `SSH to ${host} did not connect, so the folder stays on this computer.`
          : "Workspace is open on this computer. Language service and debugging use this folder.";
  send({
    ok: true,
    target,
    root,
    host: ssh ? host : "",
    remote: remoteReady ? choice.remote : "",
    devcontainer: choice.devcontainer,
    container,
    started,
    files,
    message,
  });
}

async function localModel(request, response) {
  if (request.method !== "POST") {
    response.writeHead(405, { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" });
    response.end(JSON.stringify({ ok: false, message: "POST only" }));
    return;
  }
  let raw;
  try { raw = await readBody(request); } catch {
    response.writeHead(413, { "content-type": "application/json; charset=utf-8" });
    response.end(JSON.stringify({ ok: false, message: "Request too large" }));
    return;
  }
  let body = {};
  try { body = JSON.parse(raw.toString("utf8") || "{}"); } catch { body = {}; }
  const target = localModelUrl(body.endpoint || "http://127.0.0.1:11434/v1/chat/completions");
  if (!target) {
    response.writeHead(400, { "content-type": "application/json; charset=utf-8" });
    response.end(JSON.stringify({ ok: false, message: "Only a localhost model endpoint is allowed" }));
    return;
  }
  const headers = { "content-type": "application/json" };
  if (body.key) headers.authorization = `Bearer ${String(body.key).slice(0, 400)}`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);
  try {
    const upstream = await fetch(target, {
      method: "POST",
      headers,
      signal: controller.signal,
      body: JSON.stringify({
        model: String(body.model || "llama3.2").slice(0, 80),
        messages: [{ role: "user", content: String(body.prompt || "").slice(0, 24000) }],
        temperature: 0,
      }),
    });
    const payload = await upstream.json().catch(() => ({}));
    const text = payload?.choices?.[0]?.message?.content || "";
    response.writeHead(upstream.ok && text ? 200 : 502, { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" });
    response.end(JSON.stringify({ ok: Boolean(upstream.ok && text), text, message: text ? "" : "The local model did not answer" }));
  } catch {
    if (!response.headersSent) {
      response.writeHead(502, { "content-type": "application/json; charset=utf-8" });
      response.end(JSON.stringify({ ok: false, message: "The local model is not running" }));
    }
  } finally {
    clearTimeout(timer);
  }
}

export function startStudioServer(appDir, options = {}) {
  if (listening) return Promise.resolve(boundPort);
  const root = path.resolve(appDir);
  const indexFile = path.join(root, "index.html");
  const googleLogin = createPluginGoogleLogin(options);
  const server = http.createServer((request, response) => {
    const url = new URL(request.url || "/", `http://${STUDIO_HOST}:${STUDIO_PORT}`);
    if (publicApiPath(url.pathname)) {
      proxyPublicApi(request, response, url).catch(() => {
        if (!response.headersSent) {
          response.writeHead(502, { "content-type": "application/json; charset=utf-8" });
          response.end(JSON.stringify({ ok: false, error: "upstream-unavailable" }));
        }
      });
      return;
    }
    if (url.pathname === "/api/plugin-page") {
      pluginPage(request, response).catch(() => {
        if (!response.headersSent) {
          response.writeHead(200, { "content-type": "application/json; charset=utf-8" });
          response.end(JSON.stringify({ ok: false, page: "" }));
        }
      });
      return;
    }
    if (url.pathname === "/api/workspace") {
      workspaceAttach(request, response).catch(() => {
        if (!response.headersSent) {
          response.writeHead(200, { "content-type": "application/json; charset=utf-8" });
          response.end(JSON.stringify({ ok: false, target: "local", message: "Open a folder on this computer." }));
        }
      });
      return;
    }
    if (url.pathname === "/api/local-model") {
      localModel(request, response).catch(() => {
        if (!response.headersSent) {
          response.writeHead(502, { "content-type": "application/json; charset=utf-8" });
          response.end(JSON.stringify({ ok: false, message: "The local model is not running" }));
        }
      });
      return;
    }
    if (url.pathname === "/api/local-clipboard") {
      request.resume();
      if (request.method !== "GET") {
        response.writeHead(405, { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" });
        response.end("");
        return;
      }
      readSystemClipboard((text) => {
        if (response.headersSent) return;
        response.writeHead(200, { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" });
        response.end(String(text || "").slice(0, 200000));
      });
      return;
    }
    const pluginPath = url.pathname.match(/^\/plugin-ext\/([^/]+)\/(.+)$/);
    if (pluginPath) {
      request.resume();
      sendPlugin(response, decodeURIComponent(pluginPath[1]), decodeURIComponent(pluginPath[2]));
      return;
    }
    const origin = allowedLoginOrigin(request.headers.origin || "");
    if (url.pathname === "/plugin/google-login") {
      request.resume();
      if (request.method === "OPTIONS") {
        response.writeHead(204, {
          ...(origin ? { "access-control-allow-origin": origin, vary: "Origin" } : {}),
          "access-control-allow-methods": "GET, POST, DELETE, OPTIONS",
          "access-control-allow-headers": "accept, content-type",
        });
        response.end();
        return;
      }
      if (request.method === "DELETE") {
        googleLogin.cancel();
        sendJson(response, 200, { ok: true }, origin);
        return;
      }
      if (request.method !== "POST") {
        sendJson(response, request.method === "GET" ? 200 : 405, request.method === "GET" ? { ok: true, ready: googleLogin.ready } : { ok: false, error: "invalid-request" }, origin);
        return;
      }
      googleLogin.start().then((result) => {
        if (!response.headersSent) sendJson(response, 200, result, origin);
      }).catch(() => {
        if (!response.headersSent) sendJson(response, 200, { ok: false, error: "exchange-failed" }, origin);
      });
      return;
    }
    if (ideApiPath(url.pathname)) {
      proxyIdeHost(request, response, url).catch(() => {
        if (!response.headersSent) {
          response.writeHead(200, { "content-type": "application/json; charset=utf-8" });
          response.end(JSON.stringify({ ok: false, message: "The local IDE host is not running." }));
        }
      });
      return;
    }
    const rel = decodeURIComponent(url.pathname === "/" ? "/index.html" : url.pathname);
    const file = path.resolve(root, `.${rel}`);
    const freshProject = url.searchParams.get("new") === "1";
    if (file === indexFile || url.pathname === "/" || url.pathname === "/index.html") {
      if (fs.existsSync(indexFile)) sendIndex(response, indexFile, freshProject);
      else {
        response.writeHead(503, { "content-type": "text/plain" });
        response.end("Skill Studio panel is missing. Rebuild the packaged app.");
      }
      return;
    }
    if (file.startsWith(root) && fs.existsSync(file) && fs.statSync(file).isFile()) {
      response.writeHead(200, {
        "content-type": TYPES[path.extname(file)] || "application/octet-stream",
        "cache-control": "no-cache",
      });
      fs.createReadStream(file).pipe(response);
      return;
    }
    if (fs.existsSync(indexFile)) {
      sendIndex(response, indexFile, freshProject);
      return;
    }
    response.writeHead(503, { "content-type": "text/plain" });
    response.end("Skill Studio panel is missing. Rebuild the packaged app.");
  });
  server.requestTimeout = 0;
  return ensureIdeHost(options.ideHostEntry).catch(() => false).then(() => listen(server, STUDIO_PORT)).then((port) => {
    listening = server;
    boundPort = port;
    return port;
  });
}

function runningAsScript() {
  try {
    return Boolean(process.argv[1] && import.meta.url && fileURLToPath(import.meta.url) === path.resolve(process.argv[1]));
  } catch {
    return false;
  }
}

if (runningAsScript()) {
  const here = path.dirname(fileURLToPath(import.meta.url));
  const appDir = path.join(here, "media", "app");
  startStudioServer(appDir, {
    oauthModulePath: path.join(here, "auth", "google-oauth.cjs"),
    ideHostEntry: path.join(here, "ide-host", "server.mjs"),
  }).then((port) => {
    console.log(`Skill Studio plugin http://${STUDIO_HOST}:${port}`);
  });
}
