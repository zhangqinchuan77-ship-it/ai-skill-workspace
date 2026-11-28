import fs from "node:fs";
import path from "node:path";
import { spawn } from "node:child_process";
import { pathToFileURL } from "node:url";
import { prepareJsx } from "./tsxDebug.mjs";

const sessions = new Map();

function fileUrl(file) {
  return pathToFileURL(file).href;
}

function textOf(data) {
  if (typeof data === "string") return data;
  if (data == null) return "";
  if (typeof data.text === "function") return data.text();
  return String(data);
}

function request(session, method, params, timeout = 8000) {
  const id = session.nextId;
  session.nextId += 1;
  const promise = new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      session.pending.delete(id);
      reject(new Error("Debug timed out"));
    }, timeout);
    session.pending.set(id, {
      resolve: (value) => { clearTimeout(timer); resolve(value); },
      reject: (error) => { clearTimeout(timer); reject(error); },
    });
  });
  session.ws.send(JSON.stringify({ id, method, params }));
  return promise;
}

function waitPause(session, timeout = 8000) {
  if (session.paused) {
    const current = session.paused;
    session.paused = null;
    return Promise.resolve(current);
  }
  return new Promise((resolve) => {
    const timer = setTimeout(() => resolve(null), timeout);
    session.onPause = (params) => {
      clearTimeout(timer);
      session.onPause = null;
      session.onDone = null;
      resolve(params || null);
    };
    session.onDone = () => {
      clearTimeout(timer);
      session.onPause = null;
      session.onDone = null;
      resolve(null);
    };
  });
}

async function describe(session, params) {
  const frames = params?.callFrames || [];
  const frame = frames[0];
  if (!frame) return { ok: true, done: true, output: session.out.slice(-4000), message: "Debug finished" };
  session.callFrameId = frame.callFrameId;
  const generatedLine = Number(frame.location?.lineNumber || 0) + 1;
  const generatedColumn = Number(frame.location?.columnNumber || 0);
  const line = session.map ? session.map.sourceLine(generatedLine, generatedColumn, session.sourcePoints) : generatedLine;
  const scope = (frame.scopeChain || []).find((item) => item.type === "local" && item.object?.objectId);
  let locals = "";
  if (scope) {
    try {
      const props = await request(session, "Runtime.getProperties", { objectId: scope.object.objectId, ownProperties: true });
      locals = (props.result || []).filter((item) => item?.name && !["exports", "require", "module", "__filename", "__dirname"].includes(item.name) && !item.name.startsWith("__")).slice(0, 20).map((item) => {
        const value = item.value?.value !== undefined ? item.value.value : item.value?.description;
        return `${item.name} = ${String(value ?? "").slice(0, 80)}`;
      }).join("\n");
    } catch {
      locals = "";
    }
  }
  const stack = frames.slice(0, 8).map((item) => `${item.functionName || "(anonymous)"}:${Number(item.location?.lineNumber || 0) + 1}`).join("\n");
  return { ok: true, done: false, line, file: session.file, stack, locals, output: session.out.slice(-4000), message: `Paused at line ${line}` };
}

async function connect(session) {
  const url = await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("Node debugger did not open a port")), 4000);
    const take = () => {
      const match = session.err.match(/ws:\/\/127\.0\.0\.1:\d+\/[A-Za-z0-9-]+/);
      if (!match) return;
      clearTimeout(timer);
      resolve(match[0]);
    };
    session.onUrl = take;
    take();
  });
  const ws = new WebSocket(url);
  session.ws = ws;
  await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("Node debugger did not connect")), 4000);
    ws.addEventListener("open", () => { clearTimeout(timer); resolve(); }, { once: true });
    ws.addEventListener("error", () => { clearTimeout(timer); reject(new Error("Node debugger connection failed")); }, { once: true });
  });
  ws.addEventListener("message", (event) => {
    Promise.resolve(textOf(event.data)).then((body) => {
      let message = null;
      try { message = JSON.parse(body); } catch { message = null; }
      if (!message) return;
      if (message.id != null && session.pending.has(message.id)) {
        const wait = session.pending.get(message.id);
        session.pending.delete(message.id);
        if (message.error) wait.reject(new Error(String(message.error.message || "Debug error").slice(0, 180)));
        else wait.resolve(message.result || {});
        return;
      }
      if (message.method === "Debugger.paused") {
        const url = message.params?.callFrames?.[0]?.url || "";
        const base = session.debugFile ? path.basename(session.debugFile) : "";
        if (url.startsWith("node:") || (base && url && !url.includes(base))) {
          if (session.ws) session.ws.send(JSON.stringify({ id: session.nextId++, method: "Debugger.resume" }));
          return;
        }
        if (session.onPause) session.onPause(message.params);
        else session.paused = message.params;
      }
    }).catch(() => {});
  });
  ws.addEventListener("close", () => session.onDone?.());
}

function stop(id) {
  const session = sessions.get(id);
  if (!session) return;
  sessions.delete(id);
  try { session.ws?.close(); } catch { /* already closed */ }
  if (session.child && session.child.exitCode == null) session.child.kill("SIGTERM");
  if (session.generated) {
    try { fs.unlinkSync(session.generated); } catch { /* The translated file is already gone. */ }
  }
}

export function createNodeDebug() {
  return {
    has(id) { return sessions.has(id); },
    stop,
    async start(id, root, file, points) {
      stop(id);
      const jsx = /\.(tsx|jsx)$/i.test(file) ? prepareJsx(file) : null;
      if (jsx && !jsx.ok) return { ok: false, done: true, message: jsx.message || "JSX could not be translated" };
      const debugFile = jsx?.file || file;
      const args = ["--inspect-brk=127.0.0.1:0"];
      if (jsx?.shim) args.push("-r", jsx.shim);
      else if (/\.(ts|mts|cts)$/i.test(file)) args.push("--experimental-strip-types");
      args.push(debugFile);
      const child = spawn(process.execPath, args, { cwd: root, stdio: ["ignore", "pipe", "pipe"] });
      const session = {
        id, child, file, debugFile, generated: jsx?.file || "", map: jsx?.map || null,
        sourcePoints: points.map((point) => point.line), out: "", err: "", ws: null, nextId: 1, pending: new Map(), paused: null, callFrameId: "",
      };
      child.stdout.on("data", (chunk) => { session.out = (session.out + chunk.toString("utf8")).slice(-20000); });
      child.stderr.on("data", (chunk) => {
        session.err += chunk.toString("utf8");
        session.onUrl?.();
      });
      child.on("exit", () => session.onDone?.());
      sessions.set(id, session);
      try {
        await connect(session);
        await request(session, "Debugger.enable");
        await request(session, "Debugger.setBreakpointsActive", { active: true });
        for (const point of points) {
          const target = jsx ? debugFile : (point.file || file);
          const line = jsx?.map ? jsx.map.toGenerated(point.line) : point.line;
          let real = target;
          try { real = fs.realpathSync(target); } catch { real = target; }
          const pattern = `${real.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`;
          try {
            await request(session, "Debugger.setBreakpointByUrl", { lineNumber: Math.max(0, line - 1), urlRegex: pattern });
          } catch {
            try {
              await request(session, "Debugger.setBreakpointByUrl", { lineNumber: Math.max(0, line - 1), url: fileUrl(real) });
            } catch {
              /* A line that is not executable is skipped. */
            }
          }
        }
        await request(session, "Runtime.runIfWaitingForDebugger");
        const wanted = new Set(points.map((point) => (jsx?.map ? jsx.map.toGenerated(point.line) : point.line)));
        let pause = await waitPause(session);
        for (let guard = 0; pause && wanted.size && !wanted.has(Number(pause.callFrames?.[0]?.location?.lineNumber || 0) + 1) && guard < 30; guard += 1) {
          await request(session, "Debugger.resume");
          pause = await waitPause(session);
        }
        if (!pause) {
          stop(id);
          return { ok: true, done: true, output: session.out.slice(-4000), message: "Debug finished" };
        }
        return describe(session, pause);
      } catch (error) {
        stop(id);
        return { ok: false, done: true, message: String(error?.message || "Node debugger did not start").slice(0, 180) };
      }
    },
    async step(id) {
      const session = sessions.get(id);
      if (!session || session.child.exitCode != null) return { ok: false, done: true, message: "No debug session." };
      session.paused = null;
      await request(session, "Debugger.stepOver");
      const pause = await waitPause(session);
      if (!pause) return { ok: true, done: true, output: session.out.slice(-4000), message: "Debug finished" };
      return describe(session, pause);
    },
    async resume(id, points) {
      const session = sessions.get(id);
      if (!session || session.child.exitCode != null) return { ok: false, done: true, message: "No debug session." };
      const wanted = new Set((points || []).map((point) => {
        const line = Number(point.line);
        if (!(line > 0)) return 0;
        return session.map ? session.map.toGenerated(line) : line;
      }).filter((line) => line > 0));
      session.paused = null;
      await request(session, "Debugger.resume");
      let pause = await waitPause(session);
      for (let guard = 0; pause && wanted.size && !wanted.has(Number(pause.callFrames?.[0]?.location?.lineNumber || 0) + 1) && guard < 30; guard += 1) {
        await request(session, "Debugger.resume");
        pause = await waitPause(session);
      }
      if (!pause) return { ok: true, done: true, output: session.out.slice(-4000), message: "Debug finished" };
      return describe(session, pause);
    },
    async evaluate(id, expression) {
      const session = sessions.get(id);
      if (!session || !session.callFrameId || session.child.exitCode != null) return { ok: false, value: "No debug session." };
      try {
        const result = await request(session, "Debugger.evaluateOnCallFrame", { callFrameId: session.callFrameId, expression, returnByValue: true, silent: true });
        if (result.exceptionDetails) return { ok: false, value: String(result.exceptionDetails.text || result.result?.description || "The expression failed").slice(0, 180) };
        const value = result.result?.value !== undefined ? result.result.value : result.result?.description;
        return { ok: true, value: String(value ?? "undefined").slice(0, 180) };
      } catch (error) {
        return { ok: false, value: String(error?.message || "The expression did not return.").slice(0, 180) };
      }
    },
  };
}
