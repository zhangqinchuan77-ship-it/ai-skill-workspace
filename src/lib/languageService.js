const RULES = {
  python: [
    [/^\s*(?:async\s+)?def\s+([A-Za-z_]\w*)/, "function"],
    [/^\s*class\s+([A-Za-z_]\w*)/, "class"],
    [/^\s*([A-Za-z_]\w*)\s*=/, "variable"],
  ],
  typescript: [
    [/^\s*(?:export\s+)?(?:async\s+)?function\s+([A-Za-z_$][\w$]*)/, "function"],
    [/^\s*(?:export\s+)?class\s+([A-Za-z_$][\w$]*)/, "class"],
    [/^\s*(?:export\s+)?(?:const|let|var)\s+([A-Za-z_$][\w$]*)/, "variable"],
  ],
  rust: [
    [/^\s*(?:pub\s+)?(?:async\s+)?fn\s+([A-Za-z_]\w*)/, "function"],
    [/^\s*(?:pub\s+)?struct\s+([A-Za-z_]\w*)/, "struct"],
    [/^\s*(?:let|const)\s+(?:mut\s+)?([A-Za-z_]\w*)/, "variable"],
  ],
};

export function languageId(file) {
  const name = String(file || "").toLowerCase();
  if (name.endsWith(".py")) return "python";
  if (name.endsWith(".rs")) return "rust";
  if (/\.(ts|tsx|js|jsx|mjs|cjs)$/.test(name)) return "typescript";
  return "";
}

function symbols(path, text) {
  const rules = RULES[languageId(path)];
  if (!rules) return [];
  const items = [];
  String(text || "").split("\n").forEach((line, index) => {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#") || trimmed.startsWith("//")) return;
    for (const [pattern, kind] of rules) {
      const name = line.match(pattern)?.[1] || "";
      if (!/^[A-Za-z_$][\w$]*$/.test(name)) continue;
      items.push({ name, kind, line: index + 1, signature: trimmed.slice(0, 120) });
      break;
    }
  });
  return items;
}

export function languageCompletion(path, text, prefix) {
  const folded = String(prefix || "").toLowerCase();
  const seen = new Set();
  const items = [];
  for (const item of symbols(path, text)) {
    if (folded && !item.name.toLowerCase().startsWith(folded)) continue;
    if (item.name === prefix || seen.has(item.name)) continue;
    seen.add(item.name);
    items.push({ name: item.name, kind: item.kind, detail: item.signature });
    if (items.length >= 12) break;
  }
  return items;
}

export function languageProblems(path, text) {
  if (!languageId(path)) return [];
  const body = String(text || "");
  let depth = 0;
  let quote = "";
  let opened = 1;
  for (let index = 0; index < body.length; index += 1) {
    const char = body[index];
    if (char === "\\") {
      index += 1;
      continue;
    }
    if (quote) {
      if (char === quote) quote = "";
      continue;
    }
    if (char === '"' || char === "'" || char === "`") quote = char;
    else if (char === "(" || char === "[" || char === "{") {
      depth += 1;
      opened = body.slice(0, index).split("\n").length;
    } else if (char === ")" || char === "]" || char === "}") depth -= 1;
    if (depth < 0) return [{ line: body.slice(0, index).split("\n").length, message: "Unmatched closing bracket" }];
  }
  if (quote) return [{ line: opened, message: "String is not closed" }];
  return depth > 0 ? [{ line: opened, message: "Bracket is not closed" }] : [];
}

const EXTRACT_WORDS = new Set("def class return if else elif for while import from as with try except finally pass None True False and or not in is lambda yield async await break continue raise function const let var fn mut pub struct enum impl use self super crate where match loop move ref typeof of new this static export default interface type void string number boolean any unknown never switch case throw catch public private protected readonly package".split(" "));

function extractWords(text) {
  return [...String(text || "").matchAll(/[A-Za-z_][\w]*/g)].map((match) => match[0]);
}

function assignedNames(text, id) {
  const names = new Set();
  const patterns = id === "rust"
    ? [/^\s*let\s+(?:mut\s+)?([A-Za-z_]\w*)/gm]
    : id === "typescript"
      ? [/^\s*(?:const|let|var)\s+([A-Za-z_$][\w$]*)/gm, /^\s*([A-Za-z_$][\w$]*)\s*=/gm]
      : [/^\s*([A-Za-z_]\w*)\s*=/gm];
  for (const pattern of patterns) {
    for (const match of String(text || "").matchAll(pattern)) {
      if (match[1] && !EXTRACT_WORDS.has(match[1])) names.add(match[1]);
    }
  }
  return names;
}

export function extractSelection(path, text, start, end) {
  const body = String(text || "");
  const from = Math.max(0, Math.min(Number(start) || 0, Number(end) || 0));
  const to = Math.max(from, Math.max(Number(start) || 0, Number(end) || 0));
  const selected = body.slice(from, to);
  if (!selected.trim()) return "";
  const lineStart = body.lastIndexOf("\n", Math.max(0, from - 1)) + 1;
  const indent = (body.slice(lineStart, from).match(/^[ \t]*/) || [""])[0];
  const id = languageId(path);
  if (!id) return "";
  const before = body.slice(0, from);
  const after = body.slice(to);
  const assigned = assignedNames(selected, id);
  const seen = new Set();
  const params = [];
  for (const name of extractWords(selected)) {
    if (EXTRACT_WORDS.has(name) || assigned.has(name) || seen.has(name)) continue;
    if (!new RegExp(`\\b${name}\\b`).test(before)) continue;
    seen.add(name);
    params.push(name);
  }
  const returns = [...assigned].filter((name) => new RegExp(`\\b${name}\\b`).test(after));
  const args = params.join(", ");
  const call = id === "python"
    ? (returns.length > 1 ? `${returns.join(", ")} = extracted(${args})` : returns.length === 1 ? `${returns[0]} = extracted(${args})` : `extracted(${args})`)
    : id === "typescript"
      ? (returns.length > 1 ? `const [${returns.join(", ")}] = extracted(${args});` : returns.length === 1 ? `const ${returns[0]} = extracted(${args});` : `extracted(${args});`)
      : (returns.length > 1 ? `let (${returns.join(", ")}) = extracted(${args});` : returns.length === 1 ? `let ${returns[0]} = extracted(${args});` : `extracted(${args});`);
  const returned = !returns.length
    ? ""
    : id === "python"
      ? `\n${indent}    return ${returns.join(", ")}`
      : id === "rust"
        ? `\n${indent}    ${returns.length === 1 ? returns[0] : `(${returns.join(", ")})`}`
        : `\n${indent}    return ${returns.length === 1 ? returns[0] : `[${returns.join(", ")}]`};`;
  const block = selected.replace(/\s+$/, "").split("\n").map((line) => (line.trim() ? `${indent}    ${line.trim()}` : "")).join("\n");
  const signature = id === "python"
    ? `${indent}def extracted(${args}):\n${block}${returned}\n`
    : id === "typescript"
      ? `${indent}function extracted(${args}) {\n${block}${returned}\n${indent}}\n`
      : `${indent}fn extracted(${args}) {\n${block}${returned}\n${indent}}\n`;
  return `${body.slice(0, lineStart)}${indent}${call}\n${body.slice(to)}\n${signature}`;
}

export function languageHover(path, text, line, column) {
  const rows = String(text || "").split("\n");
  const row = rows[(Number(line) || 1) - 1] || "";
  const at = Math.max(0, (Number(column) || 1) - 1);
  const word = `${row.slice(0, at).match(/[A-Za-z_$][\w$]*$/)?.[0] || ""}${row.slice(at).match(/^[\w$]*/)?.[0] || ""}`;
  const hit = symbols(path, text).find((item) => item.name === word);
  if (!hit) return null;
  return { line: Number(line) || 1, text: `${hit.kind} ${hit.name} — ${hit.signature}` };
}
