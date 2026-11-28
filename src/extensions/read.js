export function readPlugins(catalog) {
  return (Array.isArray(catalog) ? catalog : []).flatMap((item) => {
    const id = String(item?.name || item?.id || "");
    if (!/^[a-z][a-z0-9-]*$/.test(id)) return [];
    const engine = item?.engines?.vscode ?? item?.engines?.["skill-studio"];
    if (engine == null || engine === "") return [];
    const entry = String(item.browser || item.main || "");
    return [{
      id,
      name: String(item.displayName || id),
      detail: String(item.description || ""),
      version: String(item.version || "1.0.0"),
      installed: item.defaultInstalled === true,
      entry: /^[\w./-]+\.js$/.test(entry.replace(/^\.\//, "")) ? entry : "",
      contributes: item.contributes && typeof item.contributes === "object" ? item.contributes : {},
    }];
  });
}

export function loadExtensionState(catalog, savedRaw) {
  const plugins = readPlugins(catalog);
  let saved = [];
  try {
    saved = JSON.parse(savedRaw || "[]");
  } catch {
    saved = [];
  }
  if (!Array.isArray(saved)) saved = [];
  return plugins.map((item) => {
    const hit = saved.find((entry) => entry?.id === item.id);
    const installed = typeof hit?.installed === "boolean" ? hit.installed : item.installed;
    const on = installed && (typeof hit?.on === "boolean" ? hit.on : true);
    return { ...item, installed, on };
  });
}
