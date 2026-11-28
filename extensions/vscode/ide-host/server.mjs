import http from "node:http";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import dns from "node:dns";
import { spawn, execFileSync } from "node:child_process";
import { contextTokens, modelPayload, modelPayloadBase, vendorModelId } from "./modelPayload.mjs";
import { probeDatabase } from "./dbProbe.mjs";
import { authFinish, authProviders, authStart, saveTicket, takeTicket } from "./auth.mjs";
import { createLsp } from "./lsp.mjs";
import { createNodeDebug } from "./nodeDebug.mjs";
import { createTraceDebug } from "./traceDebug.mjs";

dns.setDefaultResultOrder("ipv4first");

const PORT = 8787;
const TEXT = new Set(["md", "txt", "py", "js", "jsx", "ts", "tsx", "json", "yaml", "yml", "toml", "css", "html", "htm", "xml", "csv", "sql", "sh", "ini", "svg"]);
const MEDIA = {
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  gif: "image/gif",
  webp: "image/webp",
  bmp: "image/bmp",
  ico: "image/x-icon",
  pdf: "application/pdf",
  mp4: "video/mp4",
  webm: "video/webm",
  mov: "video/quicktime",
  mp3: "audio/mpeg",
  wav: "audio/wav",
  ogg: "audio/ogg",
};
const HOME = os.homedir();
const ROOTS = [HOME, "/tmp", "/private/tmp", "/Volumes", "/opt", "/usr/local"].filter((prefix, index, list) => prefix && list.indexOf(prefix) === index);

function pythonBin() {
  try {
    const found = execFileSync("/usr/bin/which", ["python3"], { encoding: "utf8" }).trim();
    if (found) return found;
  } catch {
    /* python3 is not on PATH */
  }
  return "python3";
}

const PYTHON = pythonBin();
const CONDA_CANDIDATES = [
  path.join(HOME, "miniconda3/bin/conda"),
  path.join(HOME, "miniforge3/bin/conda"),
  path.join(HOME, "anaconda3/bin/conda"),
  "/opt/homebrew/bin/conda",
  "/usr/local/bin/conda",
  "/Applications/anaconda/anaconda3/bin/conda",
];
let condaCache = null;

function condaBinary() {
  for (const candidate of CONDA_CANDIDATES) {
    if (fs.existsSync(candidate)) return candidate;
  }
  try {
    return execFileSync("/usr/bin/which", ["conda"], { encoding: "utf8" }).trim();
  } catch {
    return "";
  }
}

function allowedPython(requested) {
  const value = path.resolve(String(requested || ""));
  const prefixes = [path.join(HOME, "miniconda3") + path.sep, path.join(HOME, "miniforge3") + path.sep, path.join(HOME, "anaconda3") + path.sep, "/opt/homebrew/", "/usr/local/bin/", "/usr/bin/", "/Applications/anaconda/anaconda3/"];
  if (requested && fs.existsSync(value) && prefixes.some((prefix) => value === prefix || value.startsWith(prefix))) return value;
  return PYTHON;
}

function condaBrief(output, fallback) {
  const clean = String(output || "").replace(/\u001b\[[0-9;]*[A-Za-z]/g, "").replace(/\r/g, "\n");
  const lines = clean.split("\n").map((line) => line.trim()).filter((line) => line && !/^\d+%$/.test(line));
  const important = lines.filter((line) => /^(Conda|Safety|Environment|Invalid|PackagesNotFound)/.test(line) || /not a conda environment/i.test(line));
  return (important[0] || lines.filter((line) => !line.startsWith("package") && !line.includes("|")).slice(-1)[0] || fallback).slice(0, 280);
}

function condaEnvs(conda) {
  if (condaCache?.conda === conda) return condaCache.envs;
  const listed = JSON.parse(execFileSync(conda, ["env", "list", "--json"], { encoding: "utf8", timeout: 20000 }));
  const envs = (listed.envs || []).map((prefix) => {
    const baseName = path.basename(prefix);
    const name = ["miniconda3", "miniforge3", "anaconda3"].includes(baseName) ? "base" : baseName;
    const python = path.join(prefix, "bin", "python");
    let version = "";
    try {
      version = execFileSync(python, ["-c", "import sys; print('%d.%d.%d' % sys.version_info[:3])"], { encoding: "utf8", timeout: 8000 }).trim();
    } catch {
      version = "";
    }
    return version ? { id: `conda-${name}`, name, kind: "conda", version, where: prefix, python } : null;
  }).filter(Boolean);
  condaCache = { conda, envs };
  return envs;
}

function allowed(root) {
  const resolved = path.resolve(String(root || ""));
  if (!ROOTS.some((prefix) => resolved === prefix || resolved.startsWith(prefix + path.sep))) return "";
  return resolved;
}

function gitRemoteTarget(value) {
  const url = String(value || "").trim();
  if (!url || /[\r\n\0]/.test(url)) return { ok: false, message: "Enter a GitHub URL or a local folder." };
  if (/^https:\/\/[^/\s]+@/.test(url)) return { ok: false, message: "Put the GitHub token in the GitHub panel. It is not saved in the remote URL." };
  if (/^https:\/\/github\.com\/[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+(?:\.git)?$/.test(url)) return { ok: true, url };
  if (/^git@github\.com:[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+(?:\.git)?$/.test(url)) return { ok: true, url };
  const local = allowed(url);
  if (local) return { ok: true, url: local, local: true };
  return { ok: false, message: "Use a GitHub URL or a folder on this computer." };
}

function inside(root, target) {
  const base = allowed(root);
  if (!base) return "";
  const resolved = path.resolve(base, target || ".");
  if (resolved !== base && !resolved.startsWith(base + path.sep)) return "";
  return resolved;
}

function readBody(request) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    request.on("data", (chunk) => chunks.push(chunk));
    request.on("end", () => {
      try {
        resolve(chunks.length ? JSON.parse(Buffer.concat(chunks).toString("utf8")) : {});
      } catch (error) {
        reject(error);
      }
    });
    request.on("error", reject);
  });
}

const PAGE_ORIGINS = new Set(["http://127.0.0.1:5175", "http://localhost:5175", "http://127.0.0.1:5197", "http://localhost:5197"]);

function send(response, status, body) {
  const requested = response.studioOrigin || "";
  response.writeHead(status, {
    "content-type": "application/json",
    "access-control-allow-origin": PAGE_ORIGINS.has(requested) ? requested : "http://127.0.0.1:5175",
    "access-control-allow-methods": "GET,POST,OPTIONS",
    "access-control-allow-headers": "content-type",
  });
  response.end(JSON.stringify(body));
}

function listProject(root) {
  const files = {};
  const folders = [];
  const walk = (dir) => {
    if (Object.keys(files).length > 400) return;
    for (const name of fs.readdirSync(dir)) {
      if (name === "node_modules" || name === ".git" || name.startsWith(".")) continue;
      const abs = path.join(dir, name);
      const rel = path.relative(root, abs).split(path.sep).join("/");
      let stat;
      try {
        stat = fs.lstatSync(abs);
        if (stat.isSymbolicLink()) stat = fs.statSync(abs);
      } catch {
        continue;
      }
      if (stat.isDirectory()) {
        folders.push(rel);
        walk(abs);
      } else {
        const ext = name.includes(".") ? name.split(".").pop().toLowerCase() : "txt";
        if (MEDIA[ext] && stat.size < 1500000) {
          files[rel] = `data:${MEDIA[ext]};base64,${fs.readFileSync(abs).toString("base64")}`;
        } else if (stat.size < 200000 && TEXT.has(ext)) {
          files[rel] = fs.readFileSync(abs, "utf8");
        }
      }
    }
  };
  walk(root);
  return { files, folders };
}

function run(command, args, cwd, timeout = 8000) {
  return new Promise((resolve) => {
    const child = spawn(command, args, { cwd, timeout, env: process.env });
    let out = "";
    let err = "";
    const take = (chunk, current) => (current + chunk.toString("utf8")).slice(0, 20000);
    child.stdout.on("data", (chunk) => { out = take(chunk, out); });
    child.stderr.on("data", (chunk) => { err = take(chunk, err); });
    child.on("error", (error) => resolve({ ok: false, code: 127, output: error.message }));
    child.on("close", (code) => resolve({ ok: code === 0, code: code ?? 1, output: `${out}${err}`.trim() }));
  });
}

function tracebackLine(output) {
  const matches = [...String(output).matchAll(/File ".+", line (\d+)/g)];
  return matches.length ? Number(matches[matches.length - 1][1]) : 0;
}

const shells = new Map();
const debugs = new Map();

function shQuote(value) {
  return `'${String(value).replace(/'/g, `'\\''`)}'`;
}

function stripAnsi(text) {
  return String(text)
    .replace(/\x1b\][^\x07]*(?:\x07|\x1b\\)/g, "")
    .replace(/\x1b\[[0-9;?]*[A-Za-z]/g, (seq) => (seq.endsWith("m") ? seq : ""))
    .replace(/\r/g, "");
}

const PTY_SCRIPT = `
import os, pty, select, signal, sys
root = sys.argv[1]
master, slave = pty.openpty()
pid = os.fork()
if pid == 0:
    os.setsid()
    os.dup2(slave, 0)
    os.dup2(slave, 1)
    os.dup2(slave, 2)
    os.close(master)
    os.close(slave)
    os.chdir(root)
    os.environ["TERM"] = "xterm-256color"
    os.environ["PS1"] = ""
    safe = root.replace('"', "")
    os.environ["PROMPT_COMMAND"] = 'case "$PWD/" in "' + safe + '/"* ) ;; *) cd "' + safe + '" ;; esac'
    os.execv("/bin/bash", ["bash", "-i"])
os.close(slave)
def stop(*_args):
    try:
        os.kill(pid, signal.SIGTERM)
    except OSError:
        pass
    sys.exit(0)
signal.signal(signal.SIGTERM, stop)
while True:
    readable, _, _ = select.select([master, sys.stdin], [], [], 0.2)
    if sys.stdin in readable:
        data = os.read(sys.stdin.fileno(), 4096)
        if not data:
            stop()
        os.write(master, data)
    if master in readable:
        try:
            data = os.read(master, 4096)
        except OSError:
            break
        if not data:
            break
        os.write(sys.stdout.fileno(), data)
`;

function ensureShell(id, root) {
  const existing = shells.get(id);
  if (existing && existing.root === root && existing.child.exitCode == null && !existing.child.killed) return existing;
  if (existing) existing.child.kill("SIGTERM");
  const child = spawn(PYTHON, ["-u", "-c", PTY_SCRIPT, root], { stdio: ["pipe", "pipe", "pipe"] });
  const session = { id, root, child, buf: "", cwd: "." };
  const take = (chunk) => {
    session.buf = (session.buf + stripAnsi(chunk.toString("utf8"))).slice(-80000);
  };
  child.stdout.on("data", take);
  child.stderr.on("data", take);
  shells.set(id, session);
  return session;
}

function takeOutput(session) {
  const output = session.buf;
  session.buf = "";
  return output;
}

function settleOutput(session) {
  return new Promise((resolve) => {
    const started = Date.now();
    let last = session.buf.length;
    let quiet = 0;
    const timer = setInterval(() => {
      if (session.buf.length !== last) {
        last = session.buf.length;
        quiet = 0;
        return;
      }
      quiet += 40;
      if (quiet >= 140 || Date.now() - started > 600) {
        clearInterval(timer);
        resolve(takeOutput(session));
      }
    }, 40);
  });
}

const DEBUG_SCRIPT = `
import os, sys
target, raw, mode = sys.argv[1], sys.argv[2], sys.argv[3]
points = {}
for item in raw.split(";"):
    if ":" not in item:
        continue
    file, line = item.rsplit(":", 1)
    if line.isdigit():
        points.setdefault(os.path.realpath(file), set()).add(int(line))
state = {"step": mode == "step"}

def report(frame):
    stack = []
    cursor = frame
    while cursor:
        code = cursor.f_code
        if code.co_filename and not code.co_filename.startswith("<"):
            stack.append("%s:%d %s" % (code.co_filename, cursor.f_lineno, code.co_name))
        cursor = cursor.f_back
    sys.stderr.write("DEBUG_PAUSED %d\\n" % frame.f_lineno)
    sys.stderr.write("DEBUG_FILE %s\\n" % frame.f_code.co_filename)
    sys.stderr.write("DEBUG_STACK\\n%s\\n" % "\\n".join(stack))
    sys.stderr.write("DEBUG_LOCALS\\n")
    for key, value in list(frame.f_locals.items()):
        if not str(key).startswith("_"):
            sys.stderr.write(("%s = %r\\n" % (key, value))[:180])
    sys.stderr.write("DEBUG_WAIT\\n")
    sys.stderr.flush()
    while True:
        cmd = sys.stdin.readline()
        if not cmd or cmd.strip() == "stop":
            raise SystemExit
        if cmd.startswith("eval "):
            expr = cmd[5:].strip()[:200]
            try:
                shown = repr(eval(expr, frame.f_globals, frame.f_locals))
            except Exception as exc:
                shown = "ERROR " + str(exc)
            shown = shown.replace("\\n", " ")[:180]
            sys.stderr.write("DEBUG_VALUE %s\\n" % shown)
            sys.stderr.write("DEBUG_WAIT\\n")
            sys.stderr.flush()
            continue
        state["step"] = cmd.strip() == "step"
        break

def trace(frame, event, arg):
    if event == "line":
        filename = frame.f_code.co_filename
        if os.path.exists(filename):
            filename = os.path.realpath(filename)
        if state["step"] or frame.f_lineno in points.get(filename, ()):
            state["step"] = False
            report(frame)
    return trace

sys.settrace(trace)
namespace = {"__name__": "__main__", "__file__": target}
try:
    with open(target, "r", encoding="utf-8") as handle:
        code = compile(handle.read(), target, "exec")
    sys.settrace(trace)
    exec(code, namespace)
except SystemExit:
    pass
except Exception as exc:
    sys.stderr.write("DEBUG_ERROR %s\\n" % exc)
sys.stderr.write("DEBUG_DONE\\n")
sys.stderr.flush()
`;

function parseDebug(session) {
  const err = session.err;
  if (!err.includes("DEBUG_WAIT")) {
    return { ok: true, done: true, output: session.out.slice(-4000), message: err.includes("DEBUG_ERROR") ? err.split("DEBUG_ERROR").pop().split("\n")[0].trim() : "Debug finished" };
  }
  const waitAt = err.lastIndexOf("DEBUG_WAIT");
  const pausedAt = err.lastIndexOf("DEBUG_PAUSED", waitAt);
  const block = err.slice(Math.max(0, pausedAt), waitAt);
  const line = Number(block.split("\n")[0].replace("DEBUG_PAUSED", "").trim()) || 1;
  const file = (block.match(/DEBUG_FILE (.+)/) || [])[1]?.trim() || "";
  const stackAt = block.indexOf("DEBUG_STACK");
  const localsAt = block.indexOf("DEBUG_LOCALS");
  const stack = stackAt >= 0 && localsAt > stackAt ? block.slice(stackAt + "DEBUG_STACK".length, localsAt).trim() : "";
  const locals = localsAt >= 0 ? block.slice(localsAt + "DEBUG_LOCALS".length).trim() : "";
  session.err = "";
  return { ok: true, done: false, line, file, stack, locals, output: session.out.slice(-4000), message: `Paused at line ${line}` };
}

function waitDebug(session) {
  return new Promise((resolve) => {
    const finish = () => {
      clearTimeout(timer);
      session.notify = null;
      resolve(parseDebug(session));
    };
    session.notify = () => {
      if (session.err.includes("DEBUG_WAIT") || session.err.includes("DEBUG_DONE") || session.child.exitCode != null) finish();
    };
    const timer = setTimeout(() => {
      session.child.kill("SIGTERM");
      debugs.delete(session.id);
      resolve({ ok: false, done: true, message: "Debug timed out" });
    }, 8000);
    session.notify();
  });
}

function waitEval(session) {
  return new Promise((resolve) => {
    const finish = () => {
      clearTimeout(timer);
      session.notify = null;
      const match = session.err.match(/DEBUG_VALUE (.*)/);
      session.err = "";
      resolve({ ok: Boolean(match), value: match ? match[1].trim() : "The expression did not return." });
    };
    session.notify = () => {
      if (session.err.includes("DEBUG_VALUE") || session.child.exitCode != null) finish();
    };
    const timer = setTimeout(() => resolve({ ok: false, value: "The expression timed out." }), 2000);
    session.notify();
  });
}

function startDebugSession(id, root, file, points, mode, pythonPath) {
  const previous = debugs.get(id);
  if (previous) previous.child.kill("SIGTERM");
  const encoded = points.map((item) => `${item.file}:${item.line}`).join(";");
  const child = spawn(allowedPython(pythonPath), ["-u", "-c", DEBUG_SCRIPT, file, encoded, mode === "step" ? "step" : "continue"], { cwd: root, env: { ...process.env, PYTHONUNBUFFERED: "1" }, stdio: ["pipe", "pipe", "pipe"] });
  const session = { id, child, out: "", err: "" };
  child.stdout.on("data", (chunk) => { session.out = (session.out + chunk.toString("utf8")).slice(-20000); });
  child.stderr.on("data", (chunk) => {
    session.err += chunk.toString("utf8");
    session.notify?.();
  });
  child.on("exit", () => session.notify?.());
  debugs.set(id, session);
  return session;
}

const lsp = createLsp({ allowed, inside });
const nodeDebug = createNodeDebug();
const traceDebug = createTraceDebug();
const GALLERY = "https://marketplace.visualstudio.com/_apis/public/gallery/extensionquery";
const EXT_PART = /^[A-Za-z0-9][A-Za-z0-9._-]{0,50}$/;

async function searchGallery(query) {
  const text = String(query || "").trim().slice(0, 80);
  if (text.length < 2) return [];
  const response = await fetch(GALLERY, {
    method: "POST",
    headers: { Accept: "application/json;api-version=3.0-preview.1", "Content-Type": "application/json" },
    body: JSON.stringify({
      filters: [{
        criteria: [
          { filterType: 8, value: "Microsoft.VisualStudio.Code" },
          { filterType: 10, value: text },
        ],
        pageNumber: 1,
        pageSize: 20,
        sortBy: 0,
        sortOrder: 0,
      }],
      assetTypes: [],
      flags: 512,
    }),
  });
  if (!response.ok) throw new Error("VS Code Marketplace search failed");
  const body = await response.json();
  const items = body?.results?.[0]?.extensions || [];
  return items.flatMap((item) => {
    const namespace = String(item?.publisher?.publisherName || "");
    const name = String(item?.extensionName || "");
    if (!EXT_PART.test(namespace) || !EXT_PART.test(name)) return [];
    return [{
      namespace,
      name,
      displayName: String(item.displayName || name).slice(0, 80),
      description: String(item.shortDescription || "").slice(0, 180),
      version: String(item.versions?.[0]?.version || "").slice(0, 40),
    }];
  }).slice(0, 20);
}

const server = http.createServer(async (request, response) => {
  response.studioOrigin = request.headers.origin || "";
  if (request.method === "OPTIONS") {
    send(response, 204, {});
    return;
  }
  const url = new URL(request.url || "/", "http://127.0.0.1");
  try {
    if (request.method === "GET" && url.pathname === "/api/health") {
      send(response, 200, { ok: true, python: PYTHON });
      return;
    }
    if (request.method === "GET" && url.pathname === "/api/auth/providers") {
      send(response, 200, authProviders());
      return;
    }
    if (request.method === "GET" && url.pathname === "/api/auth/start") {
      send(response, 200, authStart(url.searchParams.get("provider") || ""));
      return;
    }
    const googleReturn = request.method === "GET" && (url.pathname === "/api/auth/callback" || (url.pathname === "/" && url.searchParams.has("state") && (url.searchParams.has("code") || url.searchParams.has("error"))));
    if (googleReturn) {
      const result = await authFinish(url.searchParams);
      const target = result.ok ? `http://127.0.0.1:5175/?auth=${saveTicket(result.profile)}` : "http://127.0.0.1:5175/?auth=failed";
      response.writeHead(302, { location: target });
      response.end();
      return;
    }
    if (request.method === "GET" && url.pathname === "/api/auth/ticket") {
      const profile = takeTicket(url.searchParams.get("id") || "");
      send(response, 200, profile ? { ok: true, profile } : { ok: false, message: "Google sign-in did not finish." });
      return;
    }
    const body = request.method === "POST" ? await readBody(request) : {};
    if (url.pathname === "/api/pick-folder") {
      const opening = body.purpose === "open";
      const prompt = opening
        ? (body.lang === "zh" || body.lang === "zh-Hant" ? "选择本地项目" : "Choose a local project")
        : (body.lang === "zh" || body.lang === "zh-Hant" ? "选择项目保存位置" : "Choose where to save the project");
      const result = await run("/usr/bin/osascript", ["-e", `POSIX path of (choose folder with prompt ${JSON.stringify(prompt)})`], "/tmp", 180000);
      if (!result.ok) {
        const canceled = /user cancel/i.test(result.output || "");
        send(response, 200, { ok: false, canceled, message: canceled ? "" : (result.output || "Could not open the folder picker.") });
        return;
      }
      const picked = result.output.trim().replace(/\/+$/, "");
      const root = allowed(picked);
      if (!root || !fs.existsSync(root) || !fs.statSync(root).isDirectory()) {
        send(response, 200, { ok: false, message: "Choose a folder on this computer." });
        return;
      }
      send(response, 200, { ok: true, root });
      return;
    }
    if (url.pathname === "/api/open") {
      const root = allowed(body.root);
      if (!root) {
        send(response, 200, { ok: false, message: "Choose a folder on this computer." });
        return;
      }
      if (!fs.existsSync(root) || !fs.statSync(root).isDirectory()) {
        send(response, 200, { ok: false, missing: !fs.existsSync(root), root, message: "Choose a folder on this computer." });
        return;
      }
      const listed = listProject(root);
      send(response, 200, { ok: true, root, name: path.basename(root), ...listed });
      return;
    }
    if (url.pathname === "/api/write") {
      const file = inside(body.root, body.path);
      if (!file || file.endsWith(path.sep)) {
        send(response, 200, { ok: false, message: "That file is outside the open folder." });
        return;
      }
      fs.mkdirSync(path.dirname(file), { recursive: true });
      const payload = String(body.text ?? "");
      const encoded = payload.match(/^data:[^;]+;base64,([\s\S]+)$/);
      const encoding = ["utf8", "utf16le", "latin1"].includes(body.encoding) ? body.encoding : "utf8";
      if (encoded) fs.writeFileSync(file, Buffer.from(encoded[1], "base64"));
      else fs.writeFileSync(file, payload, encoding);
      send(response, 200, { ok: true });
      return;
    }
    if (url.pathname === "/api/check") {
      const file = inside(body.root, body.path);
      if (!file) {
        send(response, 200, { ok: false, message: "That file is outside the open folder." });
        return;
      }
      const result = await run(PYTHON, ["-m", "py_compile", file], path.dirname(file));
      const line = tracebackLine(result.output) || 1;
      send(response, 200, result.ok ? { ok: true } : { ok: false, line, message: result.output || "Syntax error" });
      return;
    }
    if (url.pathname === "/api/sync") {
      const root = allowed(body.root);
      if (root !== path.resolve("/tmp/skill-studio-preview")) {
        send(response, 200, { ok: false, message: "Sync is only available for the preview folder." });
        return;
      }
      fs.mkdirSync(root, { recursive: true });
      const incoming = body.files && typeof body.files === "object" ? body.files : {};
      const keep = new Set();
      for (const [rel, text] of Object.entries(incoming).slice(0, 400)) {
        if (!rel || rel.startsWith("/") || rel.split("/").includes("..")) continue;
        const payload = String(text ?? "");
        if (!payload.startsWith("data:") && payload.length > 200000) continue;
        if (payload.length > 1500000) continue;
        const file = inside(root, rel);
        if (!file || file === root) continue;
        fs.mkdirSync(path.dirname(file), { recursive: true });
        const encoded = payload.match(/^data:[^;]+;base64,([\s\S]+)$/);
        fs.writeFileSync(file, encoded ? Buffer.from(encoded[1], "base64") : payload);
        keep.add(file);
      }
      const walk = (dir) => {
        for (const name of fs.readdirSync(dir)) {
          if (name === ".git") continue;
          const abs = path.join(dir, name);
          const stat = fs.lstatSync(abs);
          if (stat.isSymbolicLink()) {
            if (!keep.has(abs)) fs.unlinkSync(abs);
            continue;
          }
          if (stat.isDirectory()) {
            walk(abs);
            if (!fs.readdirSync(abs).length) fs.rmdirSync(abs);
          } else if (!keep.has(abs)) fs.unlinkSync(abs);
        }
      };
      walk(root);
      send(response, 200, { ok: true, root, count: keep.size });
      return;
    }
    if (url.pathname === "/api/python") {
      const file = inside(body.root, body.path);
      const cwd = inside(body.root, body.cwd || ".") || allowed(body.root);
      if (!file || !cwd) {
        send(response, 200, { ok: false, message: "That file is outside the open folder." });
        return;
      }
      const result = await run(allowedPython(body.python), [file], cwd);
      send(response, 200, { ...result, line: result.ok ? 0 : tracebackLine(result.output) });
      return;
    }
    if (url.pathname === "/api/debug") {
      const action = body.action || "start";
      const id = String(body.session || "debug");
      if (body.runtime === "node" || nodeDebug.has(id)) {
        if (action === "stop") {
          nodeDebug.stop(id);
          send(response, 200, { ok: true, done: true, message: "Debug stopped" });
          return;
        }
        if (action === "eval") {
          const expression = String(body.expression || "").trim();
          if (!expression || expression.length > 200 || /[\r\n]/.test(expression)) {
            send(response, 200, { ok: false, value: "That expression cannot run." });
            return;
          }
          send(response, 200, await nodeDebug.evaluate(id, expression));
          return;
        }
        if (action === "step") {
          send(response, 200, { ...(await nodeDebug.step(id)), session: id });
          return;
        }
        if (action === "continue") {
          send(response, 200, { ...(await nodeDebug.resume(id)), session: id });
          return;
        }
        const root = allowed(body.root);
        const file = inside(body.root, body.path);
        if (!root || !file || !/\.(js|mjs|cjs|jsx|ts|mts|cts|tsx)$/i.test(file)) {
          send(response, 200, { ok: false, done: true, message: "Node can debug JavaScript and TypeScript files in the open folder." });
          return;
        }
        const requested = Array.isArray(body.points) ? body.points : [];
        const points = requested.map((item) => {
          const hit = inside(root, item.path);
          const line = Number(item.line);
          return hit && line > 0 && /\.(js|mjs|cjs|jsx|ts|mts|cts|tsx)$/i.test(hit) ? { file: hit, line } : null;
        }).filter(Boolean);
        if (!points.length) points.push({ file, line: Number(body.line) || 1 });
        send(response, 200, { ...(await nodeDebug.start(id, root, file, points)), session: id });
        return;
      }
      if (body.runtime === "shell" || body.runtime === "ruby" || body.runtime === "perl" || traceDebug.has(id)) {
        if (action === "stop") {
          traceDebug.stop(id);
          send(response, 200, { ok: true, done: true, message: "Debug stopped" });
          return;
        }
        if (action === "eval") {
          const expression = String(body.expression || "").trim();
          if (!expression || expression.length > 200 || /[\r\n]/.test(expression)) {
            send(response, 200, { ok: false, value: "That expression cannot run." });
            return;
          }
          send(response, 200, await traceDebug.evaluate(id, expression));
          return;
        }
        if (action === "step") {
          send(response, 200, { ...(await traceDebug.step(id)), session: id });
          return;
        }
        if (action === "continue") {
          send(response, 200, { ...(await traceDebug.resume(id)), session: id });
          return;
        }
        const root = allowed(body.root);
        const file = inside(body.root, body.path);
        const runtime = String(body.runtime || "");
        const okFile = runtime === "shell" ? /\.(sh|bash)$/i.test(file || "") : runtime === "ruby" ? /\.rb$/i.test(file || "") : /\.pl$/i.test(file || "");
        if (!root || !file || !okFile) {
          send(response, 200, { ok: false, done: true, message: "That file cannot be debugged with this runtime." });
          return;
        }
        const requested = Array.isArray(body.points) ? body.points : [];
        const points = requested.map((item) => {
          const hit = inside(root, item.path);
          const line = Number(item.line);
          return hit === file && line > 0 ? line : 0;
        }).filter(Boolean);
        if (!points.length) points.push(Number(body.line) || 1);
        send(response, 200, { ...(await traceDebug.start(id, runtime, root, file, points)), session: id });
        return;
      }
      if (action === "stop") {
        const session = debugs.get(id);
        if (session) session.child.kill("SIGTERM");
        debugs.delete(id);
        send(response, 200, { ok: true, done: true, message: "Debug stopped" });
        return;
      }
      if (action === "eval") {
        const session = debugs.get(id);
        const expression = String(body.expression || "").trim();
        if (!session || session.child.exitCode != null) {
          send(response, 200, { ok: false, value: "No debug session." });
          return;
        }
        if (!expression || expression.length > 200 || /[\r\n]/.test(expression)) {
          send(response, 200, { ok: false, value: "That expression cannot run." });
          return;
        }
        session.err = "";
        session.child.stdin.write(`eval ${expression}\n`);
        send(response, 200, await waitEval(session));
        return;
      }
      if (action === "step" || action === "continue") {
        const session = debugs.get(id);
        if (!session || session.child.exitCode != null) {
          send(response, 200, { ok: false, done: true, message: "No debug session." });
          return;
        }
        session.err = "";
        session.child.stdin.write(`${action}\n`);
        send(response, 200, { ...(await waitDebug(session)), session: id });
        return;
      }
      const root = allowed(body.root);
      const file = inside(body.root, body.path);
      if (!root || !file) {
        send(response, 200, { ok: false, message: "That file is outside the open folder." });
        return;
      }
      const requested = Array.isArray(body.points) ? body.points : [];
      const points = requested.map((item) => {
        const hit = inside(root, item.path);
        const line = Number(item.line);
        return hit && line > 0 ? { file: hit, line } : null;
      }).filter(Boolean);
      if (!points.length) {
        const line = Number(body.line) || 1;
        points.push({ file, line });
      }
      const session = startDebugSession(id, root, file, points, points.length ? "continue" : "step", body.python);
      send(response, 200, { ...(await waitDebug(session)), session: id });
      return;
    }
    if (url.pathname === "/api/marketplace-search") {
      try {
        send(response, 200, { ok: true, extensions: await searchGallery(body.query) });
      } catch {
        send(response, 200, { ok: false, message: "VS Code Marketplace search failed", extensions: [] });
      }
      return;
    }
    if (url.pathname === "/api/lsp") {
      send(response, 200, await lsp.handle(body));
      return;
    }
    if (url.pathname === "/api/exec") {
      const root = allowed(body.root);
      const command = String(body.command || "");
      if (!root) {
        send(response, 200, { ok: false, message: "Open a folder before running a command." });
        return;
      }
      if (body.action === "close") {
        const existing = shells.get(String(body.session || ""));
        if (existing) existing.child.kill("SIGTERM");
        shells.delete(String(body.session || ""));
        send(response, 200, { ok: true });
        return;
      }
      const session = ensureShell(String(body.session || "term"), root);
      if (body.action === "read") {
        send(response, 200, { ok: true, output: takeOutput(session), cwd: session.cwd, alive: session.child.exitCode == null });
        return;
      }
      if (!command.trim()) {
        send(response, 200, { ok: false, message: "Open a folder before running a command." });
        return;
      }
      if (!session.booted) {
        session.booted = true;
        const start = inside(root, body.cwd || ".");
        if (start && start !== root) session.child.stdin.write(`cd ${shQuote(start)}\n`);
      }
      session.child.stdin.write(command.endsWith("\n") ? command : `${command}\n`);
      const output = await settleOutput(session);
      send(response, 200, { ok: true, output, cwd: session.cwd, alive: session.child.exitCode == null });
      return;
    }
    if (url.pathname === "/api/conda") {
      const conda = condaBinary();
      if (!conda) {
        send(response, 200, { ok: false, missing: true, message: "conda is not installed on this computer." });
        return;
      }
      const name = String(body.name || "");
      if (body.action === "list" || (!name && body.action !== "remove")) {
        try {
          send(response, 200, { ok: true, conda, envs: condaEnvs(conda) });
        } catch (error) {
          send(response, 200, { ok: false, message: error.message || "Could not list conda environments." });
        }
        return;
      }
      if (!/^[A-Za-z][A-Za-z0-9_-]{0,31}$/.test(name) || name === "base") {
        send(response, 200, { ok: false, message: name === "base" ? "The base environment stays installed." : "Invalid environment name." });
        return;
      }
      condaCache = null;
      if (body.action === "remove") {
        const result = await run(conda, ["env", "remove", "-y", "-n", name], process.cwd(), 120000);
        send(response, 200, { ...result, conda, message: result.ok ? `Removed conda environment ${name}` : condaBrief(result.output, "Could not remove the environment.") });
        return;
      }
      const version = String(body.version || "");
      const allowedPkgs = new Set(["pyyaml", "pytest", "requests"]);
      const packages = Array.isArray(body.packages) ? body.packages.filter((item) => allowedPkgs.has(item)) : [];
      const result = await run(conda, ["create", "-y", "-n", name, `python=${version}`, ...packages], process.cwd(), 180000);
      send(response, 200, { ...result, conda, message: result.ok ? `Created conda environment ${name}` : condaBrief(result.output, "conda create failed") });
      return;
    }
    if (url.pathname === "/api/git") {
      const root = allowed(body.root);
      if (!root || !fs.existsSync(path.join(root, ".git"))) {
        send(response, 200, { ok: false, message: "This folder is not a Git repository." });
        return;
      }
      const action = body.action;
      if (action === "status") {
        const result = await run("git", ["status", "--porcelain"], root);
        send(response, 200, { ...result, message: result.output || "Working tree clean" });
        return;
      }
      if (action === "diff") {
        const diff = await run("git", ["diff", "--no-ext-diff"], root);
        const staged = await run("git", ["diff", "--cached", "--no-ext-diff"], root);
        const status = await run("git", ["status", "--porcelain"], root);
        send(response, 200, { ok: true, diff: diff.output, staged: staged.output, status: status.output, message: status.output || "Working tree clean" });
        return;
      }
      if (action === "commit") {
        const paths = Array.isArray(body.paths) ? body.paths.filter((item) => inside(root, item)) : [];
        if (!paths.length) {
          send(response, 200, { ok: false, message: "Nothing to commit" });
          return;
        }
        const relative = paths.map((item) => path.relative(root, inside(root, item)));
        const added = await run("git", ["add", "--", ...relative], root);
        if (!added.ok) {
          send(response, 200, { ok: false, message: added.output || "git add failed" });
          return;
        }
        const message = String(body.message || "Update files from Skill Studio").slice(0, 200);
        const committed = await run("git", ["-c", "user.name=Skill Studio", "-c", "user.email=skill-studio@localhost", "commit", "-m", message], root);
        send(response, 200, { ...committed, message: committed.ok ? committed.output : (committed.output || "Commit failed") });
        return;
      }
      if (action === "remote") {
        const target = gitRemoteTarget(body.url);
        if (!body.url) {
          const result = await run("git", ["remote", "get-url", "origin"], root);
          send(response, 200, { ok: result.ok, url: result.ok ? result.output.trim() : "", message: result.ok ? result.output.trim() : "No remote" });
          return;
        }
        if (!target.ok) {
          send(response, 200, target);
          return;
        }
        if (target.local && !fs.existsSync(path.join(target.url, "HEAD"))) {
          if (!target.url.startsWith("/tmp/")) {
            send(response, 200, { ok: false, message: "That folder is not a Git remote." });
            return;
          }
          fs.mkdirSync(target.url, { recursive: true });
          const init = await run("git", ["init", "--bare", "-b", "main"], target.url);
          if (!init.ok) {
            send(response, 200, { ok: false, message: init.output || "Could not create the remote." });
            return;
          }
        }
        const existing = await run("git", ["remote", "get-url", "origin"], root);
        const set = existing.ok
          ? await run("git", ["remote", "set-url", "origin", target.url], root)
          : await run("git", ["remote", "add", "origin", target.url], root);
        send(response, 200, { ok: set.ok, url: target.url, message: set.ok ? target.url : (set.output || "Could not set the remote") });
        return;
      }
      if (action === "pull" || action === "push") {
        const origin = await run("git", ["remote", "get-url", "origin"], root);
        if (!origin.ok) {
          send(response, 200, { ok: false, message: "Set a remote before pull or push." });
          return;
        }
        const branch = await run("git", ["rev-parse", "--abbrev-ref", "HEAD"], root);
        const name = branch.output.trim() || "main";
        const args = action === "push" ? ["push", "-u", "origin", name] : ["pull", "origin", name];
        const token = String(body.token || "");
        if (token && /^https:\/\/github\.com\//.test(origin.output.trim())) args.unshift("-c", "http.extraHeader=AUTHORIZATION: bearer " + token);
        const result = await run("git", args, root, 15000);
        const message = (result.output || (result.ok ? `${action} finished` : `${action} failed`)).split(token || "\u0000").join("").trim();
        send(response, 200, { ok: result.ok, message });
        return;
      }
      send(response, 200, { ok: false, message: "Unknown git action." });
      return;
    }
    if (url.pathname === "/api/db") {
      const result = await probeDatabase(body, { python: PYTHON, allowed });
      send(response, 200, result);
      return;
    }
    if (url.pathname === "/api/model") {
      const endpoint = String(body.endpoint || "");
      if (!endpoint.startsWith("https://")) {
        send(response, 200, { ok: false, message: "The model endpoint must be an https URL." });
        return;
      }
      const vendor = vendorModelId(body.model);
      if (!vendor) {
        send(response, 200, { ok: false, message: "This model has no published API id.", applied: { vendorModel: "", contextTokens: contextTokens(body.context) } });
        return;
      }
      const payload = modelPayload({ ...body, model: vendor });
      const applied = {
        context: String(body.context || ""),
        vendorModel: payload.model,
        effort: payload.reasoning_effort || "",
        fast: Boolean(body.fast),
        sent: ["reasoning_effort", "service_tier"].filter((key) => payload[key]),
      };
      const call = async (next) => {
        const upstream = await fetch(endpoint, {
          method: "POST",
          headers: { "content-type": "application/json", authorization: `Bearer ${body.key || ""}` },
          body: JSON.stringify(next),
        });
        const data = await upstream.json().catch(() => ({}));
        const text = data.choices?.[0]?.message?.content || data.error?.message || "";
        return { ok: upstream.ok && Boolean(text), text, status: upstream.status, message: upstream.ok ? "Model replied" : (text || `Model request failed (${upstream.status})`) };
      };
      try {
        const optional = ["service_tier", "reasoning_effort"];
        let next = payload;
        let result = await call(next);
        const dropped = [];
        while (!result.ok && /unrecognized|unknown|unexpected|invalid|extra|not supported/i.test(result.message || "")) {
          const key = optional.find((item) => next[item] != null && !dropped.includes(item));
          if (!key) break;
          dropped.push(key);
          next = { ...next };
          delete next[key];
          result = await call(next);
        }
        if (!result.ok && dropped.length && (next.reasoning_effort || next.service_tier)) {
          result = await call(modelPayloadBase(payload));
          dropped.push("options");
        }
        send(response, 200, { ...result, applied: { ...applied, vendorModel: payload.model, context: String(body.context || ""), contextTokens: contextTokens(body.context), dropped: dropped.filter((item) => item !== "options"), stripped: dropped.includes("options") } });
      } catch (error) {
        send(response, 200, { ok: false, message: error.message || "Model request failed", applied });
      }
      return;
    }
    send(response, 404, { ok: false, message: "Not found" });
  } catch (error) {
    send(response, 500, { ok: false, message: error.message || "Host failed" });
  }
});

server.listen(PORT, "127.0.0.1");
