const PAGE = `<!doctype html><meta charset="utf-8"><script>
const commands = new Map();
function post(message) { parent.postMessage(message, "*"); }
const vscode = {
  languages: { registerLanguage(info) { post({ type: "studio-ext-register", kind: "language", info }); return { dispose() {} }; } },
  debug: {
    registerDebugger(info) { post({ type: "studio-ext-register", kind: "debugger", info }); return { dispose() {} }; },
    registerBreakpoints(info) { post({ type: "studio-ext-register", kind: "breakpoints", info }); return { dispose() {} }; },
  },
  commands: { registerCommand(command, handler) { commands.set(String(command || ""), handler); post({ type: "studio-ext-register", kind: "command", info: String(command || "") }); return { dispose() { commands.delete(String(command || "")); } }; } },
  window: { showInformationMessage(message) { post({ type: "studio-ext-notice", message: String(message || "").slice(0, 240) }); return Promise.resolve(); }, showWarningMessage(message) { post({ type: "studio-ext-notice", message: String(message || "").slice(0, 240) }); return Promise.resolve(); }, createOutputChannel() { return { append() {}, appendLine() {}, show() {}, dispose() {} }; } },
  workspace: { getConfiguration() { return { get() { return undefined; }, update() { return Promise.resolve(); } }; } },
  terminal: { register() { post({ type: "studio-ext-register", kind: "terminal", info: {} }); return { dispose() {} }; } },
  ExtensionMode: { Production: 1 },
};
function requireModule(name) {
  if (name === "vscode") return vscode;
  throw new Error("Only the vscode module is available in the page sandbox");
}
window.addEventListener("message", (event) => {
  if (event.source !== parent) return;
  const data = event.data || {};
  if (data.type === "studio-ext-api") {
    const exports = {};
    const module = { exports };
    let ok = true;
    let message = "Downloaded the entry and started it in the page sandbox.";
    try {
      const run = new Function("exports", "module", "require", String(data.code || "") + "\\nreturn module.exports;");
      const exported = run(exports, module, requireModule) || exports;
      const activate = exported.activate || module.exports.activate;
      if (typeof activate === "function") activate({ subscriptions: { push(item) { item; } }, extensionMode: 1 });
      else message = "Downloaded the entry, but it has no activate function.";
    } catch (error) {
      ok = false;
      message = String(error && error.message || error).slice(0, 240);
    }
    post({ type: "studio-ext-done", ok, message });
  } else if (data.type === "studio-ext-run") {
    const handler = commands.get(String(data.command || ""));
    if (typeof handler !== "function") {
      post({ type: "studio-ext-notice", message: "That command is not registered by the running entry." });
      return;
    }
    try { handler(); }
    catch (error) { post({ type: "studio-ext-notice", message: String(error && error.message || error).slice(0, 240) }); }
  }
});
</script>`;

export function startExtensionSandbox(code, hooks) {
  const frame = document.createElement("iframe");
  frame.setAttribute("sandbox", "allow-scripts");
  frame.hidden = true;
  frame.title = "Extension sandbox";
  frame.srcdoc = PAGE;
  let settled = false;
  let finish = () => {};
  const done = new Promise((resolve) => { finish = resolve; });
  const onMessage = (event) => {
    if (event.source !== frame.contentWindow) return;
    const data = event.data || {};
    if (data.type === "studio-ext-register") hooks.onRegister?.(data.kind, data.info);
    if (data.type === "studio-ext-notice") hooks.onNotice?.(String(data.message || "").slice(0, 240));
    if (data.type === "studio-ext-done" && !settled) {
      settled = true;
      finish({ ok: data.ok === true, message: String(data.message || "").slice(0, 240) });
    }
  };
  window.addEventListener("message", onMessage);
  frame.addEventListener("load", () => frame.contentWindow?.postMessage({ type: "studio-ext-api", code: String(code || "") }, "*"), { once: true });
  document.body.appendChild(frame);
  const timer = setTimeout(() => {
    if (settled) return;
    settled = true;
    finish({ ok: false, message: "The extension entry did not finish starting." });
  }, 2500);
  return {
    done,
    run(command) {
      if (!/^[A-Za-z0-9][A-Za-z0-9._:-]{0,80}$/.test(command)) return;
      frame.contentWindow?.postMessage({ type: "studio-ext-run", command }, "*");
    },
    stop() {
      clearTimeout(timer);
      window.removeEventListener("message", onMessage);
      frame.remove();
    },
  };
}
