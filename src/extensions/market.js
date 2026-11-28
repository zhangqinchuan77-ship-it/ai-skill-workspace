import { viewContributions } from "./views.js";

const PART = /^[A-Za-z0-9][A-Za-z0-9._-]{0,50}$/;
const OPEN_VSX = "https://open-vsx.org";

export function marketId(namespace, name) {
  const raw = `ox-${namespace}-${name}`.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
  return /^[a-z][a-z0-9-]{0,59}$/.test(raw) ? raw : "";
}

export function vsixEntryPath(entry) {
  const relative = String(entry || "").replace(/^\.\//, "");
  if (!/^[\w./-]+\.js$/.test(relative) || relative.split("/").includes("..")) return "";
  return `extension/${relative}`;
}

function takeContributes(value) {
  const source = value && typeof value === "object" ? value : {};
  const languages = (Array.isArray(source.languages) ? source.languages : []).slice(0, 12).map((item) => ({
    id: String(item?.id || "").slice(0, 40),
    aliases: [String(item?.aliases?.[0] || item?.id || "").slice(0, 40)].filter(Boolean),
    extensions: (Array.isArray(item?.extensions) ? item.extensions : []).filter((ext) => /^\.[A-Za-z0-9]+$/.test(ext)).slice(0, 12),
  })).filter((item) => item.id && item.extensions.length);
  const debuggers = (Array.isArray(source.debuggers) ? source.debuggers : []).slice(0, 8).map((item) => ({
    type: String(item?.type || "").slice(0, 40),
    extensions: (Array.isArray(item?.extensions) ? item.extensions : []).filter((ext) => /^\.[A-Za-z0-9]+$/.test(ext)).slice(0, 12),
  })).filter((item) => item.type && item.extensions.length);
  const commands = (Array.isArray(source.commands) ? source.commands : []).map((item) => String(item?.command || "")).filter((item) => /^[A-Za-z0-9][A-Za-z0-9._:-]{0,80}$/.test(item)).slice(0, 12);
  return {
    languages,
    debuggers,
    commands: commands.map((command) => ({ command })),
    ...viewContributions(source),
    ...(source.terminal ? { terminal: { profiles: [{ id: "terminal", title: "Terminal" }] } } : {}),
  };
}

export function marketPlugin(manifest, meta) {
  const namespace = String(meta?.namespace || "");
  const name = String(manifest?.name || meta?.name || "");
  const id = marketId(namespace, name);
  const engine = manifest?.engines?.vscode ?? manifest?.engines?.["skill-studio"];
  if (!id || !PART.test(namespace) || !PART.test(name) || engine == null || engine === "") return null;
  const contributes = takeContributes(manifest.contributes);
  return {
    id,
    name: String(manifest.displayName || name).slice(0, 80),
    detail: String(manifest.description || "").slice(0, 180),
    version: String(manifest.version || meta?.version || "").slice(0, 40),
    installed: true,
    on: true,
    market: true,
    namespace,
    extensionName: name,
    commands: contributes.commands.map((item) => item.command),
    entry: String(manifest.browser || manifest.main || "").slice(0, 160),
    contributes,
  };
}

function zipEntries(buffer) {
  const bytes = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let end = -1;
  const scan = Math.max(0, bytes.length - 22 - 65536);
  for (let index = bytes.length - 22; index >= scan; index -= 1) {
    if (view.getUint32(index, true) === 0x06054b50) {
      end = index;
      break;
    }
  }
  if (end < 0) return [];
  const count = view.getUint16(end + 10, true);
  let offset = view.getUint32(end + 16, true);
  const entries = [];
  for (let index = 0; index < count && offset + 46 <= bytes.length; index += 1) {
    if (view.getUint32(offset, true) !== 0x02014b50) break;
    const method = view.getUint16(offset + 10, true);
    const compressed = view.getUint32(offset + 20, true);
    const nameLength = view.getUint16(offset + 28, true);
    const extraLength = view.getUint16(offset + 30, true);
    const commentLength = view.getUint16(offset + 32, true);
    const local = view.getUint32(offset + 42, true);
    const name = new TextDecoder().decode(bytes.slice(offset + 46, offset + 46 + nameLength));
    entries.push({ name, method, compressed, local });
    offset += 46 + nameLength + extraLength + commentLength;
  }
  return entries.map((entry) => {
    if (entry.local + 30 > bytes.length || view.getUint32(entry.local, true) !== 0x04034b50) return null;
    const nameLength = view.getUint16(entry.local + 26, true);
    const extraLength = view.getUint16(entry.local + 28, true);
    const start = entry.local + 30 + nameLength + extraLength;
    return { ...entry, data: bytes.slice(start, start + entry.compressed) };
  }).filter(Boolean);
}

export async function unzipText(buffer, names) {
  const wanted = new Set(names);
  const found = {};
  for (const entry of zipEntries(buffer)) {
    if (!wanted.has(entry.name)) continue;
    if (entry.method === 0) found[entry.name] = new TextDecoder().decode(entry.data);
    else if (entry.method === 8) {
      const stream = new Blob([entry.data]).stream().pipeThrough(new DecompressionStream("deflate-raw"));
      found[entry.name] = await new Response(stream).text();
    }
    if (Object.keys(found).length === wanted.size) break;
  }
  return found;
}

export async function searchOpenVsx(query) {
  const text = String(query || "").trim().slice(0, 80);
  if (text.length < 2) return [];
  const response = await fetch(`${OPEN_VSX}/api/-/search?query=${encodeURIComponent(text)}&size=8`);
  if (!response.ok) throw new Error("Open VSX search failed");
  const body = await response.json();
  return (Array.isArray(body.extensions) ? body.extensions : []).flatMap((item) => {
    const namespace = String(item?.namespace || "");
    const name = String(item?.name || "");
    if (!PART.test(namespace) || !PART.test(name)) return [];
    return [{
      namespace,
      name,
      displayName: String(item.displayName || name).slice(0, 80),
      description: String(item.description || "").slice(0, 180),
      version: String(item.version || "").slice(0, 40),
    }];
  }).slice(0, 8);
}

export async function installFromOpenVsx(namespace, name) {
  if (!PART.test(namespace) || !PART.test(name)) throw new Error("That extension id is not valid");
  const metaResponse = await fetch(`${OPEN_VSX}/api/${namespace}/${name}`);
  if (!metaResponse.ok) throw new Error("Open VSX did not return this extension");
  const meta = await metaResponse.json();
  const download = String(meta?.files?.download || "");
  if (!download.startsWith(`${OPEN_VSX}/`)) throw new Error("Open VSX did not provide a package");
  const packageResponse = await fetch(download);
  if (!packageResponse.ok) throw new Error("Could not download the package");
  const length = Number(packageResponse.headers.get("content-length") || 0);
  if (length > 2000000) throw new Error("That package is too large to run in the page");
  const buffer = await packageResponse.arrayBuffer();
  if (buffer.byteLength > 2000000) throw new Error("That package is too large to run in the page");
  const manifestFiles = await unzipText(buffer, ["extension/package.json"]);
  const manifest = JSON.parse(manifestFiles["extension/package.json"] || "");
  const plugin = marketPlugin(manifest, { namespace, name, version: meta.version });
  if (!plugin) throw new Error("This package has no extension manifest the page can use");
  const entryPath = vsixEntryPath(plugin.entry);
  let entryCode = "";
  if (entryPath) {
    const entryFiles = await unzipText(buffer, [entryPath]);
    const code = entryFiles[entryPath] || "";
    if (code && code.length <= 500000) entryCode = code;
  }
  return { plugin, entryCode };
}
