import { BUNDLED_EXTENSIONS, activateBuiltin } from "./builtins.js";

const bundled = new Set(BUNDLED_EXTENSIONS);

function matches(path, extension) {
  return String(path || "").toLowerCase().endsWith(String(extension || "").toLowerCase());
}

export function createExtensionHost() {
  const active = new Map();
  const registry = { languages: [], debuggers: [], breakpoints: [], commands: [], terminals: [] };
  let plugins = [];
  let enabledIds = new Set();

  function drop(list, record) {
    const index = list.indexOf(record);
    if (index >= 0) list.splice(index, 1);
  }

  function createApi() {
    const subscriptions = [];
    const api = {
      subscriptions: { push(item) { subscriptions.push(item); } },
      languages: {
        registerLanguage(info) {
          const record = { ...info };
          registry.languages.push(record);
          const dispose = () => drop(registry.languages, record);
          subscriptions.push({ dispose });
          return { dispose };
        },
      },
      debug: {
        registerDebugger(info) {
          const record = { ...info };
          registry.debuggers.push(record);
          const dispose = () => drop(registry.debuggers, record);
          subscriptions.push({ dispose });
          return { dispose };
        },
        registerBreakpoints(info) {
          const record = { ...info };
          registry.breakpoints.push(record);
          const dispose = () => drop(registry.breakpoints, record);
          subscriptions.push({ dispose });
          return { dispose };
        },
      },
      commands: {
        registerCommand(command) {
          registry.commands.push(command);
          const dispose = () => drop(registry.commands, command);
          subscriptions.push({ dispose });
          return { dispose };
        },
      },
      terminal: {
        register() {
          const record = { id: "terminal" };
          registry.terminals.push(record);
          const dispose = () => drop(registry.terminals, record);
          subscriptions.push({ dispose });
          return { dispose };
        },
      },
    };
    return { api, dispose() { subscriptions.splice(0).forEach((item) => item.dispose?.()); } };
  }

  function enabled(id) {
    return enabledIds.has(id);
  }

  function activate(id) {
    if (!enabled(id)) return false;
    if (active.has(id)) return true;
    const plugin = plugins.find((item) => item.id === id);
    if (!plugin || (!bundled.has(id) && plugin.market !== true)) return false;
    const session = createApi();
    activateBuiltin(session.api, plugin);
    active.set(id, session);
    return true;
  }

  function deactivate(id) {
    const session = active.get(id);
    if (!session) return;
    session.dispose();
    active.delete(id);
  }

  function adopt(kind, info) {
    if (kind === "language" && info && typeof info === "object") {
      const extensions = (Array.isArray(info.extensions) ? info.extensions : []).filter((item) => /^\.[A-Za-z0-9]+$/.test(item)).slice(0, 12);
      if (extensions.length) registry.languages.push({ id: String(info.id || "").slice(0, 40), aliases: [String(info.aliases?.[0] || info.id || "").slice(0, 40)], extensions });
    } else if (kind === "debugger" && info && typeof info === "object") {
      const extensions = (Array.isArray(info.extensions) ? info.extensions : []).filter((item) => /^\.[A-Za-z0-9]+$/.test(item)).slice(0, 12);
      const type = String(info.type || "").slice(0, 40);
      if (type && extensions.length) registry.debuggers.push({ type, extensions });
    } else if (kind === "breakpoints" && info && typeof info === "object") {
      const language = String(info.language || "").slice(0, 40);
      if (language) registry.breakpoints.push({ language });
    } else if (kind === "command" && typeof info === "string" && /^[A-Za-z0-9][A-Za-z0-9._:-]{0,80}$/.test(info)) {
      registry.commands.push(info);
    } else if (kind === "terminal") {
      registry.terminals.push({ id: "terminal" });
    }
  }

  function sync(list) {
    plugins = Array.isArray(list) ? list : [];
    const next = new Set();
    plugins.forEach((item) => {
      if (!item || item.installed === false || item.on === false) return;
      if (bundled.has(item.id) || item.market === true) next.add(item.id);
    });
    for (const id of [...active.keys()]) {
      if (!next.has(id)) deactivate(id);
    }
    enabledIds = next;
  }

  function languageClaim(path) {
    for (const plugin of plugins) {
      for (const language of plugin.contributes?.languages || []) {
        if ((language.extensions || []).some((extension) => matches(path, extension))) {
          return { extensionId: plugin.id, label: language.aliases?.[0] || language.id || plugin.name };
        }
      }
    }
    return null;
  }

  function debuggerOwner(path) {
    for (const plugin of plugins) {
      for (const item of plugin.contributes?.debuggers || []) {
        if ((item.extensions || []).some((extension) => matches(path, extension))) {
          return { extensionId: plugin.id, type: item.type };
        }
      }
    }
    return null;
  }

  function breakpointOwner(path) {
    for (const plugin of plugins) {
      const points = new Set((plugin.contributes?.breakpoints || []).map((item) => item.language || item));
      if (!points.size) continue;
      for (const language of plugin.contributes?.languages || []) {
        if (!points.has(language.id)) continue;
        if ((language.extensions || []).some((extension) => matches(path, extension))) return plugin.id;
      }
    }
    return "";
  }

  function terminalOwner() {
    return plugins.find((plugin) => plugin.contributes?.terminal)?.id || "";
  }

  function reviewOwner() {
    return plugins.find((plugin) => (plugin.contributes?.commands || []).some((item) => item.command === "skill.review"))?.id || "";
  }

  function activateForPath(path) {
    const language = languageClaim(path);
    if (language) activate(language.extensionId);
    const debug = debuggerOwner(path);
    if (debug) activate(debug.extensionId);
  }

  return {
    sync,
    enabled,
    activate,
    deactivate,
    activateForPath,
    languageClaim,
    debuggerOwner,
    breakpointOwner,
    terminalOwner,
    reviewOwner,
    isActive(id) { return active.has(id); },
    adopt,
    registry,
  };
}
