const VIEW_ID = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,120}$/;

function cleanViews(source) {
  const views = source && typeof source === "object" && !Array.isArray(source) ? source : {};
  const clean = {};
  for (const [containerId, items] of Object.entries(views).slice(0, 12)) {
    const key = String(containerId).slice(0, 80);
    if (!key) continue;
    clean[key] = (Array.isArray(items) ? items : []).slice(0, 12).flatMap((item) => {
      const id = String(item?.id || "");
      if (!VIEW_ID.test(id)) return [];
      return [{ id, name: String(item?.name || id).slice(0, 80) }];
    });
  }
  return clean;
}

function cleanContainers(source) {
  const containers = source && typeof source === "object" && !Array.isArray(source) ? source : {};
  const clean = {};
  for (const place of ["activitybar", "panel", "secondarySidebar"]) {
    clean[place] = (Array.isArray(containers[place]) ? containers[place] : []).slice(0, 12).flatMap((item) => {
      const id = String(item?.id || "").slice(0, 80);
      if (!id) return [];
      return [{ id, title: String(item?.title || id).slice(0, 80) }];
    });
  }
  return clean;
}

export function viewContributions(source) {
  const value = source && typeof source === "object" ? source : {};
  return {
    views: cleanViews(value.views),
    viewsContainers: cleanContainers(value.viewsContainers),
  };
}

export function hostedPluginPage(value) {
  return /^http:\/\/(?:127\.0\.0\.1|localhost):5197\/plugin-ext\/[A-Za-z0-9._%-]+\/(?:gui|media|webview)\/index\.html$/.test(String(value || "")) ? String(value) : "";
}

function cleanWelcome(value) {
  return (Array.isArray(value) ? value : []).map((item) => String(item || "").slice(0, 600)).filter(Boolean).slice(0, 4);
}

export function collectEditorViews(packages) {
  const views = [];
  const seen = new Set();
  for (const pack of Array.isArray(packages) ? packages : []) {
    const extensionId = String(pack?.extensionId || pack?.id || "");
    if (extensionId.startsWith("vscode.")) continue;
    const extensionName = String(pack?.displayName || pack?.name || extensionId).slice(0, 80);
    const contributed = pack?.views || pack?.contributes?.views || {};
    const containers = pack?.containers || pack?.contributes?.viewsContainers || {};
    const names = new Map();
    for (const place of ["activitybar", "panel", "secondarySidebar"]) {
      for (const container of containers[place] || []) {
        if (container?.id) names.set(container.id, String(container.title || container.id).slice(0, 80));
      }
    }
    for (const [containerId, items] of Object.entries(contributed)) {
      for (const view of items || []) {
        const id = String(view?.id || "");
        const name = String(view?.name || id).slice(0, 80);
        const key = `${extensionId}:${id}`;
        if (!VIEW_ID.test(id) || !name || seen.has(key)) continue;
        seen.add(key);
        views.push({
          id,
          name,
          extensionId,
          extensionName,
          container: String(names.get(containerId) || containerId).slice(0, 80),
        });
        if (views.length >= 60) return views;
      }
    }
  }
  return views;
}

export function mergeEditorViews(...groups) {
  const seen = new Set();
  const views = [];
  for (const group of groups) {
    for (const view of group || []) {
      const id = String(view?.id || "");
      const name = String(view?.name || "").slice(0, 80);
      const extensionName = String(view?.extensionName || "").slice(0, 80);
      const extensionId = String(view?.extensionId || "").slice(0, 80);
      const key = `${extensionName}:${id}`;
      if (!VIEW_ID.test(id) || !name || seen.has(key)) continue;
      seen.add(key);
      views.push({
        id,
        name,
        extensionId,
        extensionName,
        container: String(view?.container || "").slice(0, 80),
        welcome: cleanWelcome(view?.welcome),
      });
      if (views.length >= 60) return views;
    }
  }
  return views;
}
