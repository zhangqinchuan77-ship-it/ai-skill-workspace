export function lintText(path, text) {
  const source = String(text || "");
  if (!path || source.length > 200000) return [];
  const file = String(path);
  if (/\.json$/i.test(file)) return lintJson(source);
  if (/\.(mjs|cjs|js)$/i.test(file)) return lintJavaScript(source);
  if (/\.ya?ml$/i.test(file)) return lintYaml(source);
  return [];
}

function lintJson(source) {
  if (!source.trim()) return [];
  try {
    JSON.parse(source);
    return [];
  } catch (error) {
    const message = String(error?.message || "Invalid JSON");
    const position = Number(message.match(/position\s+(\d+)/i)?.[1]);
    const line = Number.isFinite(position) ? source.slice(0, position).split("\n").length : 1;
    return [{ line, message: message.split("\n")[0].slice(0, 180) }];
  }
}

function lintJavaScript(source) {
  if (!source.trim()) return [];
  try {
    new Function(source);
    return [];
  } catch (error) {
    const message = String(error?.message || "Syntax error");
    const line = Number(message.match(/:(\d+):/)?.[1]) || 1;
    return [{ line, message: message.split("\n")[0].slice(0, 180) }];
  }
}

function lintYaml(source) {
  const problems = [];
  source.split("\n").forEach((row, index) => {
    if (/^\t/.test(row)) problems.push({ line: index + 1, message: "YAML indentation uses a tab." });
    const quotes = row.replace(/\\"/g, "").match(/"/g);
    if (quotes && quotes.length % 2) problems.push({ line: index + 1, message: "YAML quote is not closed." });
  });
  return problems.slice(0, 20);
}

export function projectTasks(files) {
  const tasks = [];
  const seen = new Set();
  for (const [path, text] of Object.entries(files || {})) {
    if (!/(^|\/)package\.json$/.test(path)) continue;
    let json = null;
    try {
      json = JSON.parse(String(text || ""));
    } catch {
      json = null;
    }
    const scripts = json?.scripts && typeof json.scripts === "object" ? json.scripts : {};
    for (const [name, command] of Object.entries(scripts)) {
      if (!/^[\w:-]{1,40}$/.test(name) || typeof command !== "string" || seen.has(`npm:${name}`)) continue;
      seen.add(`npm:${name}`);
      tasks.push({ id: `npm:${name}`, label: name, detail: command.slice(0, 80), kind: "npm" });
    }
  }
  for (const [path, text] of Object.entries(files || {})) {
    if (!/skill\.ya?ml$/i.test(path)) continue;
    const root = path.split("/").slice(0, -1).join("/");
    for (const match of String(text || "").matchAll(/^[\t ]*script:\s*([A-Za-z0-9_./-]+\.py)\s*$/gm)) {
      const rel = match[1].replace(/^\.\//, "");
      const file = root ? `${root}/${rel}` : rel;
      if (!Object.prototype.hasOwnProperty.call(files, file) || seen.has(`py:${file}`)) continue;
      seen.add(`py:${file}`);
      tasks.push({ id: `py:${file}`, label: file, detail: "python3", kind: "python", path: file });
    }
  }
  for (const [path, text] of Object.entries(files || {})) {
    if (!/(^|\/)tasks\.json$/.test(path)) continue;
    for (const task of vscodeTasks(text)) {
      if (seen.has(task.id)) continue;
      seen.add(task.id);
      tasks.push(task);
    }
  }
  return tasks.slice(0, 16);
}

function taskToken(value) {
  const token = String(value ?? "");
  if (!token.trim() || token.length > 2000 || token.includes("\0")) return "";
  return token;
}

function taskMatcher(value) {
  if (value === "$tsc-watch") return "$tsc";
  if (typeof value === "string" && /^\$[A-Za-z][\w-]{0,30}$/.test(value)) return value;
  if (Array.isArray(value)) {
    const names = value.map((item) => taskMatcher(typeof item === "string" ? item : item?.base || item?.owner)).filter(Boolean);
    return names.length ? names : null;
  }
  if (value && typeof value.pattern === "object") return value.pattern;
  return null;
}

function vscodeTasks(text) {
  let json = null;
  try {
    json = JSON.parse(String(text || ""));
  } catch {
    return [];
  }
  const list = Array.isArray(json?.tasks) ? json.tasks : [];
  const tasks = [];
  for (const task of list) {
    if (!task || typeof task !== "object") continue;
    const label = String(task.label || task.script || "").trim();
    const script = String(task.script || "").trim();
    if (task.type === "npm" && /^[A-Za-z0-9:_-]{1,40}$/.test(script) && /^[\w .:-]{1,40}$/.test(label)) {
      tasks.push({ id: `task:${label}`, label, detail: `npm run ${script}`, kind: "npm", script, matcher: taskMatcher(task.problemMatcher) });
      continue;
    }
    const args = Array.isArray(task.args) ? task.args : [];
    const tokens = [task.command, ...args].map(taskToken).filter(Boolean);
    if (!/^[\w .:-]{1,40}$/.test(label) || !tokens.length || tokens.length !== [task.command, ...args].filter((item) => String(item || "").trim()).length) continue;
    tasks.push({ id: `task:${label}`, label, detail: tokens.join(" ").slice(0, 80), kind: "shell", command: tokens[0], args: tokens.slice(1), matcher: taskMatcher(task.problemMatcher) });
  }
  return tasks;
}

const MATCHERS = {
  $tsc: /^(.*?)\((\d+),\d+\): (?:error|warning) [\w-]+: (.*)$/,
  "$eslint-compact": /^(.*?): line (\d+), col \d+, (?:Error|Warning) - (.*)$/,
  $gcc: /^(.*?):(\d+):\d+: (?:error|warning): (.*)$/,
  $go: /^(.*?):(\d+):\d+: (.*)$/,
  "$msCompile": /^(.*?)\((\d+)\): (?:error|warning) [\w-]+: (.*)$/,
  $python: /^File "(.*?)", line (\d+)(?:, in .*)?$/,
  $node: /^(\S+\.(?:js|mjs|cjs|ts|tsx)):(\d+)(?::\d+)?$/,
  $rustc: /^(.*?):(\d+):\d+:\s+(?:error|warning)(?:\[[^\]]+\])?: (.*)$/,
  $javac: /^(.*?):(\d+): (?:error|warning): (.*)$/,
  $swift: /^(.*?):(\d+):\d+: (?:error|warning): (.*)$/,
};

export function matchDiagnostics(output, matcher, files = {}) {
  if (Array.isArray(matcher)) return matcher.flatMap((item) => matchDiagnostics(output, item, files)).slice(0, 20);
  const source = String(output || "");
  if (!matcher || !source) return [];
  const rows = source.split("\n").slice(0, 200);
  const found = [];
  const pattern = typeof matcher === "string" ? MATCHERS[matcher] : matcherPattern(matcher);
  if (!pattern) return [];
  rows.forEach((row, index) => {
    const match = row.slice(0, 400).match(pattern);
    if (!match) return;
    const file = String(match[1] || "").replace(/\\/g, "/");
    const line = Number(match[2]) || 1;
    let message = match[3] || rows[index + 1] || matcher;
    message = String(message).trim().slice(0, 180);
    if (!file || !message) return;
    const path = Object.keys(files).find((item) => item === file || item.endsWith(`/${file}`)) || file;
    found.push({ path, line, message });
  });
  return found.slice(0, 20);
}

function matcherPattern(pattern) {
  const regexp = String(pattern?.regexp || "");
  if (regexp.length < 3 || regexp.length > 80 || /[+*]{2,}|\(\?/.test(regexp)) return null;
  const file = Number(pattern.file) || 1;
  const line = Number(pattern.line) || 2;
  const message = Number(pattern.message) || 3;
  if ([file, line, message].some((group) => group < 1 || group > 6)) return null;
  try {
    const source = new RegExp(regexp);
    return { [Symbol.match](text) { const hit = source.exec(text); return hit && [hit[0], hit[file], hit[line], hit[message]]; } };
  } catch {
    return null;
  }
}

const PY_KNOWN = new Set("False None True and as assert async await break class continue def del elif else except finally for from global if import in is lambda nonlocal not or pass raise return try while with yield abs all any bool dict enumerate filter float input int isinstance len list map max min open print range repr reversed round set sorted str sum tuple type zip Exception ValueError TypeError self cls __name__".split(" "));
const JS_KNOWN = new Set("async await break case catch class const continue default else export extends false finally for from function if import let new null return switch throw true try undefined var while yield console Math JSON Object Array String Number Boolean Date Promise Error Map Set parseInt parseFloat isNaN NaN Infinity document window globalThis require module exports process arguments this".split(" "));

export function typeProblems(path, text, files = {}) {
  const source = String(text || "");
  if (!path || source.length > 200000) return [];
  if (/\.py$/i.test(path)) return typePython(path, source, files);
  if (/\.(mjs|cjs|js)$/i.test(path)) return typeJavaScript(source);
  return [];
}

function typePython(path, source, files) {
  const defined = definedPython(source);
  const problems = [];
  for (const match of source.matchAll(/^[\t ]*from\s+([\w.]+)\s+import\s+([^\n#]+)/gm)) {
    const moduleName = match[1].replace(/\./g, "/");
    const modulePath = Object.keys(files).find((item) => item === `${moduleName}.py` || item.endsWith(`/${moduleName}.py`));
    if (!modulePath) continue;
    const there = definedPython(String(files[modulePath] || ""));
    const line = source.slice(0, match.index).split("\n").length;
    match[2].split(",").forEach((part) => {
      const name = (part.trim().match(/([A-Za-z_]\w*)(?:\s+as\s+[A-Za-z_]\w*)?$/) || [])[1];
      if (name && !there.has(name)) problems.push({ line, message: `${name} is not defined in ${modulePath}` });
    });
  }
  problems.push(...unknownNames(source, defined, "python"));
  return problems.slice(0, 20);
}

function typeJavaScript(source) {
  return unknownNames(source, definedJavaScript(source), "javascript").slice(0, 20);
}

function definedPython(source) {
  const names = new Set(PY_KNOWN);
  String(source).split("\n").forEach((line) => {
    const trimmed = line.trim();
    let match = trimmed.match(/^import\s+([A-Za-z_][\w.]*)(?:\s+as\s+([A-Za-z_]\w*))?/);
    if (match) names.add(match[2] || match[1].split(".")[0]);
    match = trimmed.match(/^from\s+[A-Za-z_][\w.]*\s+import\s+(.+)/);
    if (match) match[1].split(",").forEach((part) => { const bits = part.trim().match(/([A-Za-z_]\w*)(?:\s+as\s+([A-Za-z_]\w*))?/); if (bits) names.add(bits[2] || bits[1]); });
    match = trimmed.match(/^(?:async\s+)?def\s+([A-Za-z_]\w*)\s*\(([^)]*)\)/);
    if (match) { names.add(match[1]); splitNames(match[2]).forEach((name) => names.add(name)); }
    match = trimmed.match(/^class\s+([A-Za-z_]\w*)/);
    if (match) names.add(match[1]);
    match = trimmed.match(/^for\s+([A-Za-z_]\w*)\s+in\b/);
    if (match) names.add(match[1]);
    match = trimmed.match(/^([A-Za-z_]\w*)\s*(?::\s*[A-Za-z_][\w.[\]]*)?\s*=/);
    if (match) names.add(match[1]);
  });
  return names;
}

function definedJavaScript(source) {
  const names = new Set(JS_KNOWN);
  String(source).split("\n").forEach((line) => {
    const trimmed = line.trim();
    let match = trimmed.match(/^(?:export\s+)?(?:async\s+)?function\s+([A-Za-z_$][\w$]*)\s*\(([^)]*)\)/);
    if (match) { names.add(match[1]); splitNames(match[2]).forEach((name) => names.add(name)); }
    match = trimmed.match(/^(?:export\s+)?class\s+([A-Za-z_$][\w$]*)/);
    if (match) names.add(match[1]);
    match = trimmed.match(/^(?:const|let|var)\s+([A-Za-z_$][\w$]*)/);
    if (match) names.add(match[1]);
    match = trimmed.match(/^import\s+(?:([A-Za-z_$][\w$]*)|\{([^}]+)\})/);
    if (match?.[1]) names.add(match[1]);
    if (match?.[2]) match[2].split(",").forEach((part) => { const bits = part.trim().match(/([A-Za-z_$][\w$]*)$/); if (bits) names.add(bits[1]); });
  });
  return names;
}

function splitNames(source) {
  return String(source || "").split(",").map((part) => part.trim().split(/[=\s:]/)[0].replace(/^\*+/, "")).filter((name) => /^[A-Za-z_$][\w$]*$/.test(name));
}

function unknownNames(source, defined, lang) {
  const problems = [];
  const seen = new Set();
  const masked = blanked(source, lang).split("\n");
  source.split("\n").forEach((original, index) => {
    if (/^\s*(?:from|import|export)\s/.test(original)) return;
    const line = masked[index] || "";
    for (const match of line.matchAll(/(^|[^.\w$])([A-Za-z_$][\w$]*)/g)) {
      const name = match[2];
      if (defined.has(name) || seen.has(name)) continue;
      seen.add(name);
      problems.push({ line: index + 1, message: `${name} is not defined` });
    }
  });
  return problems;
}

function blanked(source, lang) {
  let out = "";
  let quote = "";
  const comment = lang === "python" ? "#" : "//";
  for (let index = 0; index < source.length; index += 1) {
    if (!quote && source.startsWith(comment, index)) {
      const end = source.indexOf("\n", index);
      const stop = end < 0 ? source.length : end;
      out += " ".repeat(stop - index);
      index = stop - 1;
      continue;
    }
    const char = source[index];
    if (quote) {
      if (char === "\\") { out += "  "; index += 1; continue; }
      out += char === "\n" ? "\n" : " ";
      if (char === quote) quote = "";
      continue;
    }
    if (char === "'" || char === "\"" || char === "`") {
      const prefix = source.slice(Math.max(0, index - 2), index);
      const matched = prefix.match(/(?:^|[^A-Za-z0-9_$])([fbru]{1,2})$/i) || (prefix.match(/^([fbru]{1,2})$/i));
      const size = matched ? matched[1].length : 0;
      if (size) out = `${out.slice(0, -size)}${" ".repeat(size)}`;
      quote = char;
      out += " ";
      continue;
    }
    out += char;
  }
  return out;
}

export function hoverInfo(files, path, line, column, languages = []) {
  const rows = String(files?.[path] ?? "").replace(/\r\n/g, "\n").split("\n");
  const row = rows[(Number(line) || 1) - 1] || "";
  const at = Math.max(0, (Number(column) || 1) - 1);
  let word = `${row.slice(0, at).match(/[A-Za-z_$][\w$]*$/)?.[0] || ""}${row.slice(at).match(/^[\w$]*/)?.[0] || ""}`;
  if (PY_KNOWN.has(word) || JS_KNOWN.has(word)) word = (row.match(/(?:def|class|function)\s+([A-Za-z_$][\w$]*)/) || [])[1] || "";
  const provider = (languages || []).find((item) => (item.extensions || []).some((ext) => String(path).toLowerCase().endsWith(String(ext).toLowerCase())));
  if (!word) return provider ? { word: "", title: provider.id, detail: provider.owner } : null;
  const found = findDefinition(files, word, path);
  const signature = found?.signature || word;
  const type = found?.type ? ` · ${found.type}` : "";
  return { word, title: signature, detail: `${found?.kind || "name"}${type}${found ? ` · ${found.path}:${found.line}` : ""}${provider ? ` · ${provider.owner}` : ""}` };
}

function findDefinition(files, word, fromPath) {
  const escaped = word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const patterns = [
    { kind: "function", re: new RegExp(`^\\s*(?:export\\s+)?(?:async\\s+)?(?:def|function)\\s+${escaped}\\s*\\(([^)]*)\\)\\s*(?:->\\s*([A-Za-z_][\\w.[\\]]*))?`) },
    { kind: "class", re: new RegExp(`^\\s*(?:export\\s+)?class\\s+${escaped}\\b(?:\\(([^)]*)\\))?`) },
    { kind: "variable", re: new RegExp(`^\\s*(?:const|let|var)?\\s*${escaped}\\s*(?::\\s*([A-Za-z_][\\w.[\\]]*))?\\s*=\\s*(.*)$`) },
  ];
  const order = [fromPath, ...Object.keys(files || {}).filter((item) => item !== fromPath && /\.(py|js|mjs|cjs|jsx|tsx?)$/.test(item))];
  for (const filePath of order) {
    const body = files[filePath];
    if (typeof body !== "string" || body.startsWith("data:")) continue;
    const lines = body.split("\n");
    for (let index = 0; index < lines.length; index += 1) {
      for (const pattern of patterns) {
        const match = lines[index].match(pattern.re);
        if (!match) continue;
        const signature = pattern.kind === "function" ? `${word}(${splitNames(match[1]).join(", ")})${match[2] ? ` -> ${match[2]}` : ""}` : pattern.kind === "class" ? `class ${word}` : word;
        const type = pattern.kind === "variable" ? (match[1] || literalType(match[2] || "")) : (match[2] || "");
        const next = (lines[index + 1] || "").trim();
        const doc = /^["']/.test(next) ? next.replace(/^["']+|["']+$/g, "").slice(0, 120) : "";
        return { path: filePath, line: index + 1, kind: pattern.kind, signature, type: type || doc };
      }
    }
  }
  return null;
}

function literalType(value) {
  const text = String(value || "").trim();
  if (/^["'`]/.test(text) || /^f["']/.test(text)) return "str";
  if (/^-?\d+(\.\d+)?$/.test(text)) return "number";
  if (text.startsWith("[")) return "list";
  if (text.startsWith("{")) return "dict";
  if (text === "True" || text === "False" || text === "true" || text === "false") return "bool";
  return "";
}

export function symbolEdits(files, word, next) {
  if (!/^[A-Za-z_$][\w$]*$/.test(word) || !/^[A-Za-z_$][\w$]*$/.test(next) || word === next) return [];
  const changes = [];
  Object.entries(files || {}).forEach(([path, text]) => {
    if (typeof text !== "string" || text.startsWith("data:") || !/\.(py|js|mjs|cjs|jsx|tsx?)$/.test(path)) return;
    const lang = /\.py$/i.test(path) ? "python" : "javascript";
    const after = renameCode(text, word, next, lang);
    if (after !== text) changes.push({ path, after });
  });
  return changes;
}

function renameCode(source, word, next, lang) {
  const pattern = new RegExp(`\\b${word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "g");
  let out = "";
  let quote = "";
  const comment = lang === "python" ? "#" : "//";
  for (let index = 0; index < source.length; index += 1) {
    if (!quote && source.startsWith(comment, index)) {
      const end = source.indexOf("\n", index);
      const stop = end < 0 ? source.length : end;
      out += source.slice(index, stop);
      index = stop - 1;
      continue;
    }
    const char = source[index];
    if (quote) {
      if (char === "\\") { out += source.slice(index, index + 2); index += 1; continue; }
      out += char;
      if (char === quote) quote = "";
      continue;
    }
    if (char === "'" || char === "\"" || char === "`") { quote = char; out += char; continue; }
    pattern.lastIndex = index;
    const match = pattern.exec(source);
    if (match && match.index === index) { out += next; index += word.length - 1; continue; }
    out += char;
  }
  return out;
}

export function callOutline(path, text) {
  const rows = String(text || "").split("\n");
  const items = [];
  rows.forEach((line, index) => {
    const match = line.match(/^\s*(?:export\s+)?(?:async\s+)?(?:def|function)\s+([A-Za-z_$][\w$]*)\s*\(([^)]*)\)/);
    if (!match) return;
    const body = rows.slice(index + 1, index + 40).join("\n");
    const calls = [...body.matchAll(/(^|[^.\w])([A-Za-z_][\w]*)\s*\(/g)].map((item) => item[2]).filter((name, at, list) => name !== match[1] && !PY_KNOWN.has(name) && !JS_KNOWN.has(name) && list.indexOf(name) === at).slice(0, 4);
    items.push({ name: match[1], line: index + 1, path, detail: calls.length ? calls.join(", ") : splitNames(match[2]).join(", ") || path });
  });
  return items.slice(0, 20);
}

function localsMap(locals) {
  const map = {};
  String(locals || "").split("\n").forEach((row) => {
    const at = row.indexOf(" = ");
    if (at <= 0) return;
    const key = row.slice(0, at).trim();
    if (/^[\w.]+$/.test(key)) map[key] = coerceLocal(row.slice(at + 3).trim());
  });
  return map;
}

function coerceLocal(raw) {
  if (raw === "True") return true;
  if (raw === "False") return false;
  if (raw === "None" || raw === "null" || raw === "undefined") return null;
  if (/^-?\d+(\.\d+)?$/.test(raw)) return Number(raw);
  if ((raw.startsWith("'") && raw.endsWith("'")) || (raw.startsWith("\"") && raw.endsWith("\""))) return raw.slice(1, -1);
  if (raw.startsWith("{") || raw.startsWith("[")) {
    try { return JSON.parse(raw.replace(/'/g, "\"").replace(/\bTrue\b/g, "true").replace(/\bFalse\b/g, "false").replace(/\bNone\b/g, "null")); }
    catch { return raw; }
  }
  return raw;
}

function formatWatch(value) {
  if (value === null) return "None";
  if (typeof value === "string") return `'${value}'`;
  if (typeof value === "boolean") return value ? "True" : "False";
  if (typeof value === "number") return String(value);
  try { return JSON.stringify(value).slice(0, 180); }
  catch { return String(value).slice(0, 180); }
}

export function watchValue(locals, expression) {
  const source = String(expression || "").trim();
  if (!source) return "";
  if (!locals) return "—";
  const scope = localsMap(locals);
  try {
    const parsed = evalWatch(source, scope);
    if (parsed.rest.trim()) return "not an expression";
    return formatWatch(parsed.value);
  } catch (error) {
    return error.watch || "not an expression";
  }
}

function watchFail(message) {
  const error = new Error(message);
  error.watch = message;
  throw error;
}

function evalWatch(source, scope) {
  const parsed = parseAdd(source.trim(), scope);
  let rest = parsed.rest.trim();
  const op = rest.match(/^(===|==|!==|!=|<=|>=|<|>)/);
  if (!op) return parsed;
  const right = parseAdd(rest.slice(op[1].length).trim(), scope);
  const left = parsed.value;
  const value = op[1] === "==" || op[1] === "===" ? left === right.value : op[1] === "!=" || op[1] === "!==" ? left !== right.value : op[1] === "<" ? left < right.value : op[1] === ">" ? left > right.value : op[1] === "<=" ? left <= right.value : left >= right.value;
  return { value, rest: right.rest };
}

function parseAdd(source, scope) {
  let parsed = parseMul(source, scope);
  let rest = parsed.rest.trim();
  while (rest.startsWith("+") || (rest.startsWith("-") && rest[1] !== undefined)) {
    const op = rest[0];
    const right = parseMul(rest.slice(1).trim(), scope);
    parsed = { value: op === "+" ? parsed.value + right.value : parsed.value - right.value, rest: right.rest };
    rest = parsed.rest.trim();
  }
  return parsed;
}

function parseMul(source, scope) {
  let parsed = parseUnary(source, scope);
  let rest = parsed.rest.trim();
  while (/^[*/%]/.test(rest)) {
    const op = rest[0];
    const right = parseUnary(rest.slice(1).trim(), scope);
    if (op !== "*" && right.value === 0) watchFail("division by zero");
    parsed = { value: op === "*" ? parsed.value * right.value : op === "/" ? parsed.value / right.value : parsed.value % right.value, rest: right.rest };
    rest = parsed.rest.trim();
  }
  return parsed;
}

function parseUnary(source, scope) {
  if (source.startsWith("-")) {
    const parsed = parsePrimary(source.slice(1).trim(), scope);
    return { value: -parsed.value, rest: parsed.rest };
  }
  return parsePrimary(source, scope);
}

function parsePrimary(source, scope) {
  if (source.startsWith("(")) {
    const parsed = evalWatch(source.slice(1).trim(), scope);
    const rest = parsed.rest.trim();
    if (!rest.startsWith(")")) watchFail("not an expression");
    return { value: parsed.value, rest: rest.slice(1) };
  }
  const number = source.match(/^-?\d+(?:\.\d+)?/);
  if (number && source[0] !== "-") return { value: Number(number[0]), rest: source.slice(number[0].length) };
  const text = source.match(/^(['"])((?:\\.|(?!\1).)*)\1/);
  if (text) return { value: text[2], rest: source.slice(text[0].length) };
  const name = source.match(/^[A-Za-z_]\w*/);
  if (!name) watchFail("not an expression");
  if (!Object.prototype.hasOwnProperty.call(scope, name[0])) watchFail("not in scope");
  let value = scope[name[0]];
  let rest = source.slice(name[0].length).trim();
  while (rest.startsWith(".") || rest.startsWith("[")) {
    if (rest.startsWith(".")) {
      const member = rest.slice(1).match(/^[\s]*([A-Za-z_]\w*)/);
      if (!member) watchFail("not an expression");
      value = value?.[member[1]];
      rest = rest.slice(1 + member[0].length).trim();
    } else {
      const inner = evalWatch(rest.slice(1).trim(), scope);
      const after = inner.rest.trim();
      if (!after.startsWith("]")) watchFail("not an expression");
      value = value?.[inner.value];
      rest = after.slice(1).trim();
    }
  }
  return { value, rest };
}
