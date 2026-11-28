const TEXT_EXTENSIONS = new Set(["txt", "md", "sql", "json", "csv", "yaml", "yml", "toml", "xml", "py", "js", "ts", "sh", "env"]);

export function acceptedUpload(name) {
  const named = String(name || "").toLowerCase();
  if (!named.includes(".")) return false;
  return TEXT_EXTENSIONS.has(named.split(".").pop());
}

export function looksBinary(text) {
  const value = String(text ?? "");
  if (value.includes("\u0000")) return true;
  const sample = value.slice(0, 8000);
  if (!sample) return false;
  let odd = 0;
  for (const char of sample) {
    const code = char.charCodeAt(0);
    if (code === 9 || code === 10 || code === 13) continue;
    if (code < 32) odd += 1;
  }
  return odd / sample.length > 0.05;
}

export function mergeUpload(current, text) {
  const next = String(text || "").replace(/^\uFEFF/, "");
  if (!String(current || "").trim()) return next;
  return `${String(current).replace(/\s+$/, "")}\n\n${next}`;
}
