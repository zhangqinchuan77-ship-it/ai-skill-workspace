const KEYWORDS = {
  py: new Set("import from def return if else elif for while class pass raise with as not and or in is None True False".split(" ")),
  sql: new Set("CREATE TABLE ALTER ADD COLUMN INDEX UNIQUE INSERT INTO VALUES DROP PRIMARY KEY NOT NULL DEFAULT CONSTRAINT GENERATED ALWAYS AS IDENTITY IF EXISTS ON SELECT WHERE".split(" ")),
  sh: new Set("if then else fi for do done echo export".split(" ")),
  go: new Set("package import func return if else for range switch case type struct interface var const go defer break continue".split(" ")),
  java: new Set("package import class interface public private protected static void int boolean return if else for while new extends implements try catch finally".split(" ")),
  c: new Set("if else for while return struct enum typedef const static void int char include break continue switch case".split(" ")),
  ruby: new Set("def class module end if else elsif unless return do yield require include attr_reader".split(" ")),
  php: new Set("function class public private protected return if else foreach echo new namespace use static".split(" ")),
  perl: new Set("sub my our if else elsif unless return foreach while use package".split(" ")),
  lua: new Set("function local end if then else elseif return for while do require".split(" ")),
  swift: new Set("func class struct enum protocol import return if else for while let var guard switch case".split(" ")),
  kotlin: new Set("fun class interface object package import return if else for while val var when".split(" ")),
  css: new Set("important hover focus before after".split(" ")),
  html: new Set("html head body div span script style link meta section article button input form".split(" ")),
  js: new Set("import export function return if else for while class const let var new async await try catch".split(" ")),
  rust: new Set("fn let mut struct enum impl trait pub use mod return if else for while match".split(" ")),
};

const KINDS = {
  py: "py", sql: "sql", json: "json", sh: "sh", bash: "sh", md: "md", yaml: "yaml", yml: "yaml",
  go: "go", java: "java", c: "c", h: "c", cpp: "c", cc: "c", cxx: "c", hpp: "c", hh: "c",
  rb: "ruby", php: "php", pl: "perl", pm: "perl", lua: "lua", css: "css", html: "html", htm: "html",
  swift: "swift", kt: "kotlin", kts: "kotlin", js: "js", jsx: "js", mjs: "js", cjs: "js", ts: "js", tsx: "js", rs: "rust",
};

export function highlightKind(path) {
  const ext = String(path || "").split(".").pop().toLowerCase();
  return KINDS[ext] || "txt";
}

function partsFrom(line, regex, map) {
  const parts = [];
  let cursor = 0;
  for (const match of line.matchAll(regex)) {
    if (match.index > cursor) parts.push({ text: line.slice(cursor, match.index), cls: "" });
    parts.push({ text: match[0], cls: map(match) });
    cursor = match.index + match[0].length;
  }
  if (cursor < line.length) parts.push({ text: line.slice(cursor), cls: "" });
  if (!parts.length) parts.push({ text: line, cls: "" });
  return parts;
}

function codeLine(line, kind) {
  if (kind === "py" && /^\s*#/.test(line)) return [{ text: line, cls: "tok-cmt" }];
  if (kind === "sql" && /^\s*--/.test(line)) return [{ text: line, cls: "tok-cmt" }];
  if (kind === "json" && /^\s*\/\//.test(line)) return [{ text: line, cls: "tok-cmt" }];
  const words = KEYWORDS[kind] || new Set();
  return partsFrom(line, /("""[\s\S]*"""|'''[\s\S]*'''|"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|--.*$|#.*$|\b\d+\b|[A-Za-z_][\w]*)/g, (match) => {
    const token = match[0];
    if (token.startsWith('"') || token.startsWith("'") || token.startsWith("--") || token.startsWith("#")) {
      return token.startsWith('"') || token.startsWith("'") ? "tok-str" : "tok-cmt";
    }
    if (/^\d+$/.test(token)) return "tok-num";
    if (words.has(token) || (kind === "sql" && words.has(token.toUpperCase()))) return "tok-kw";
    if (kind === "json" && match.index > 0 && /[:\s]$/.test(line.slice(0, match.index)) === false && line.slice(match.index + token.length).trimStart().startsWith(":")) {
      return "tok-key";
    }
    if ((kind === "py" || kind === "yaml") && /^\s*\(/.test(line.slice(match.index + token.length))) return "tok-fn";
    return "";
  });
}

function markdownLine(line, fence) {
  if (line.startsWith("```")) return { parts: [{ text: line, cls: "tok-kw" }], fence: !fence };
  if (fence) return { parts: [{ text: line, cls: "tok-str" }], fence };
  if (/^#{1,6}\s/.test(line)) return { parts: [{ text: line, cls: "tok-kw" }], fence };
  if (/^\s*---\s*$/.test(line)) return { parts: [{ text: line, cls: "tok-cmt" }], fence };
  return {
    parts: partsFrom(line, /(`[^`]+`|\*\*[^*]+\*\*)/g, () => "tok-str"),
    fence,
  };
}

export function highlightLines(source, path) {
  const ext = String(path || "").split(".").pop().toLowerCase();
  const kind = highlightKind(path);
  const out = [];
  let fence = false;
  for (const line of lines) {
    if (kind === "md") {
      const next = markdownLine(line, fence);
      fence = next.fence;
      out.push(next.parts);
    } else if (kind === "txt") {
      out.push([{ text: line, cls: "" }]);
    } else if (kind === "yaml") {
      out.push(partsFrom(line, /(#.*$|"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|\b(?:true|false|null)\b|\b\d+(?:\.\d+)?\b|[A-Za-z_][\w-]*(?=\s*:))/g, (match) => {
        const token = match[0];
        if (token.startsWith("#")) return "tok-cmt";
        if (token.startsWith('"') || token.startsWith("'")) return "tok-str";
        if (token === "true" || token === "false" || token === "null") return "tok-bool";
        if (/^\d/.test(token)) return "tok-num";
        return "tok-key";
      }));
    } else {
      out.push(codeLine(line, kind));
    }
  }
  return out;
}
