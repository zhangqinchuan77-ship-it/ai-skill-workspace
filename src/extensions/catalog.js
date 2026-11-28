const packs = import.meta.glob("./bundled/*/package.json", { eager: true, import: "default" });

const order = ["python", "markdown", "yaml", "json", "javascript", "shell", "skill", "html", "csv", "sql"];

export const pluginCatalog = order.map((name) => {
  const hit = Object.entries(packs).find(([path, item]) => item?.name === name || path.endsWith(`/${name}/package.json`));
  return hit?.[1];
}).filter(Boolean);
