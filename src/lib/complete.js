const PY_KEYWORDS = ["False", "None", "True", "and", "as", "assert", "async", "await", "break", "class", "continue", "def", "del", "elif", "else", "except", "finally", "for", "from", "global", "if", "import", "in", "is", "lambda", "nonlocal", "not", "or", "pass", "raise", "return", "try", "while", "with", "yield"];
const PY_BUILTINS = ["abs", "all", "any", "bool", "dict", "enumerate", "filter", "float", "input", "int", "isinstance", "len", "list", "map", "max", "min", "open", "print", "range", "repr", "reversed", "round", "set", "sorted", "str", "sum", "tuple", "type", "zip", "Exception", "ValueError", "TypeError"];
const JS_KEYWORDS = ["async", "await", "break", "case", "catch", "class", "const", "continue", "default", "else", "export", "extends", "false", "finally", "for", "from", "function", "if", "import", "let", "new", "null", "return", "switch", "throw", "true", "try", "undefined", "var", "while", "yield"];
const PY_MODULES = ["json", "os", "sys", "re", "pathlib", "math", "datetime", "typing", "collections", "itertools", "functools", "dataclasses", "enum", "abc", "io", "csv", "textwrap"];
const PY_EXPORTS = {
  json: ["dump", "dumps", "load", "loads"],
  os: ["environ", "getcwd", "listdir", "makedirs", "path", "remove"],
  sys: ["argv", "exit", "path", "stdin", "stdout"],
  re: ["compile", "findall", "match", "search", "sub"],
  pathlib: ["Path"],
  Path: ["exists", "mkdir", "name", "parent", "read_text", "suffix", "write_text"],
  math: ["ceil", "floor", "sqrt"],
  datetime: ["date", "datetime", "time", "timedelta"],
  typing: ["Any", "Dict", "List", "Optional", "Union"],
  dataclasses: ["dataclass", "field"],
};
const PY_SIGNATURES = {
  print: "print(*args, sep=' ', end='\\n')",
  len: "len(obj)",
  range: "range(stop)",
  open: "open(file, mode='r')",
  int: "int(x=0)",
  str: "str(object='')",
  list: "list(iterable=())",
  dict: "dict(**kwargs)",
  enumerate: "enumerate(iterable, start=0)",
  zip: "zip(*iterables)",
  map: "map(function, iterable)",
  filter: "filter(function, iterable)",
  sorted: "sorted(iterable, key=None, reverse=False)",
  sum: "sum(iterable, start=0)",
  min: "min(iterable)",
  max: "max(iterable)",
  round: "round(number, ndigits=None)",
  isinstance: "isinstance(obj, classinfo)",
  input: "input(prompt='')",
  abs: "abs(x)",
};
const KIND_RANK = { parameter: 0, function: 1, class: 2, method: 3, import: 4, module: 5, variable: 6, keyword: 7, builtin: 8 };

function languageOf(path) {
  const name = String(path || "");
  if (name.endsWith(".py")) return "python";
  if (/\.(jsx?|mjs|cjs|tsx?)$/.test(name)) return "javascript";
  return "";
}

function splitParams(source) {
  return String(source || "").split(",").map((part) => part.trim().split(/[=\s:]/)[0].replace(/^\*+/, "")).filter((name) => /^[A-Za-z_]\w*$/.test(name) && name !== "self" && name !== "cls");
}

function paramDetail(source) {
  const names = splitParams(source);
  return names.length ? `(${names.join(", ")})` : "()";
}

function inStringOrComment(before, lang) {
  const line = String(before || "").split("\n").pop() || "";
  const mark = lang === "python" ? line.indexOf("#") : line.indexOf("//");
  const wordAt = line.search(/[A-Za-z_]\w*$/);
  if (mark >= 0 && (wordAt < 0 || mark < wordAt)) return true;
  let quote = "";
  for (let index = 0; index < line.length; index += 1) {
    const char = line[index];
    if (char === "\\") {
      index += 1;
      continue;
    }
    if (quote) {
      if (char === quote) quote = "";
    } else if (char === "'" || char === "\"" || char === "`") quote = char;
  }
  return Boolean(quote);
}

function pythonLocals(text) {
  const items = [];
  String(text || "").split("\n").forEach((line) => {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) return;
    let match = trimmed.match(/^import\s+([A-Za-z_][\w.]*)(?:\s+as\s+([A-Za-z_]\w*))?/);
    if (match) {
      items.push({ name: match[2] || match[1].split(".")[0], kind: "module", detail: "import" });
      return;
    }
    match = trimmed.match(/^from\s+([A-Za-z_][\w.]*)\s+import\s+(.+)/);
    if (match) {
      match[2].split(",").forEach((part) => {
        const bits = part.trim().match(/([A-Za-z_]\w*)(?:\s+as\s+([A-Za-z_]\w*))?/);
        if (bits) items.push({ name: bits[2] || bits[1], kind: "import", detail: match[1] });
      });
      return;
    }
    match = trimmed.match(/^(?:async\s+)?def\s+([A-Za-z_]\w*)\s*\(([^)]*)\)/);
    if (match) {
      items.push({ name: match[1], kind: "function", detail: paramDetail(match[2]) });
      splitParams(match[2]).forEach((name) => items.push({ name, kind: "parameter", detail: match[1] }));
      return;
    }
    match = trimmed.match(/^class\s+([A-Za-z_]\w*)/);
    if (match) {
      items.push({ name: match[1], kind: "class", detail: "class" });
      return;
    }
    match = trimmed.match(/^([A-Za-z_]\w*)\s*=/);
    if (match) items.push({ name: match[1], kind: "variable", detail: "variable" });
  });
  return items;
}

function javascriptLocals(text) {
  const items = [];
  String(text || "").split("\n").forEach((line) => {
    const trimmed = line.trim();
    let match = trimmed.match(/^(?:export\s+)?(?:async\s+)?function\s+([A-Za-z_$][\w$]*)\s*\(([^)]*)\)/);
    if (match) {
      items.push({ name: match[1], kind: "function", detail: paramDetail(match[2]) });
      splitParams(match[2]).forEach((name) => items.push({ name, kind: "parameter", detail: match[1] }));
    }
    match = trimmed.match(/^(?:export\s+)?class\s+([A-Za-z_$][\w$]*)/);
    if (match) items.push({ name: match[1], kind: "class", detail: "class" });
    match = trimmed.match(/^(?:const|let|var)\s+([A-Za-z_$][\w$]*)/);
    if (match) items.push({ name: match[1], kind: "variable", detail: "variable" });
    match = trimmed.match(/^import\s+([A-Za-z_$][\w$]*)\s+from\s+/);
    if (match) items.push({ name: match[1], kind: "import", detail: "import" });
    match = trimmed.match(/^import\s+\{([^}]+)\}/);
    if (match) {
      match[1].split(",").forEach((part) => {
        const bits = part.trim().match(/(?:[A-Za-z_$][\w$]*\s+as\s+)?([A-Za-z_$][\w$]*)$/);
        if (bits) items.push({ name: bits[1], kind: "import", detail: "import" });
      });
    }
  });
  return items;
}

function classMethods(text, className) {
  const lines = String(text || "").split("\n");
  let indent = -1;
  const methods = [];
  for (const line of lines) {
    if (indent < 0) {
      const found = line.match(/^(\s*)class\s+([A-Za-z_]\w*)/);
      if (found && found[2] === className) indent = found[1].length;
      continue;
    }
    if (line.trim() && (line.match(/^\s*/)?.[0].length || 0) <= indent) break;
    const method = line.match(/^\s+(?:async\s+)?def\s+([A-Za-z_]\w*)\s*\(([^)]*)\)/);
    if (method) methods.push({ name: method[1], kind: "method", detail: paramDetail(method[2]) });
  }
  return methods;
}

function aliasMap(text) {
  const map = {};
  String(text || "").split("\n").forEach((line) => {
    const trimmed = line.trim();
    const imported = trimmed.match(/^import\s+([A-Za-z_][\w.]*)(?:\s+as\s+([A-Za-z_]\w*))?/);
    if (imported) {
      map[imported[2] || imported[1].split(".").pop()] = imported[1].split(".")[0];
      return;
    }
    const named = trimmed.match(/^from\s+([A-Za-z_][\w.]*)\s+import\s+(.+)/);
    if (!named) return;
    named[2].split(",").forEach((part) => {
      const bits = part.trim().match(/([A-Za-z_]\w*)(?:\s+as\s+([A-Za-z_]\w*))?/);
      if (bits) map[bits[2] || bits[1]] = bits[1];
    });
  });
  return map;
}

function projectSymbols(files, lang) {
  const items = [];
  Object.entries(files || {}).forEach(([filePath, body]) => {
    if (languageOf(filePath) !== lang) return;
    const locals = lang === "python" ? pythonLocals(body) : javascriptLocals(body);
    locals.forEach((item) => {
      if (item.kind === "function" || item.kind === "class") items.push({ ...item, detail: `${item.detail} · ${filePath}` });
    });
  });
  return items;
}

function signatureFor(name, text, files) {
  const sources = [text, ...Object.values(files || {})];
  const pattern = new RegExp(`(?:^|\\n)\\s*(?:async\\s+)?def\\s+${name}\\s*\\(([^)]*)\\)`);
  for (const source of sources) {
    const match = String(source || "").match(pattern);
    if (match) return `${name}(${splitParams(match[1]).join(", ")})`;
  }
  return PY_SIGNATURES[name] || "";
}

function ranked(items, prefix, limit) {
  const folded = prefix.toLowerCase();
  const unique = new Map();
  items.forEach((item) => {
    if (!item?.name || !/^[A-Za-z_$][\w$]*$/.test(item.name)) return;
    if (folded && !item.name.toLowerCase().startsWith(folded)) return;
    if (item.name === prefix) return;
    const previous = unique.get(item.name);
    if (!previous || (KIND_RANK[item.kind] ?? 9) < (KIND_RANK[previous.kind] ?? 9)) unique.set(item.name, item);
  });
  return [...unique.values()]
    .sort((left, right) => (KIND_RANK[left.kind] ?? 9) - (KIND_RANK[right.kind] ?? 9) || left.name.localeCompare(right.name))
    .slice(0, limit);
}

export function codeCompletions({ path, files, text, caret, force = false }) {
  const lang = languageOf(path);
  const source = String(text || "");
  const at = Math.max(0, Math.min(source.length, Number(caret) || 0));
  const before = source.slice(0, at);
  if (!lang || inStringOrComment(before, lang)) return { prefix: "", items: [], signature: "" };
  const call = before.match(/([A-Za-z_]\w*)\s*\(([^()]*)$/);
  const signature = call ? signatureFor(call[1], source, files) : "";
  const member = before.match(/([A-Za-z_]\w*)\s*\.\s*([A-Za-z_]\w*)?$/);
  const fromImport = before.match(/(?:^|\n)\s*from\s+([A-Za-z_][\w.]*)\s+import\s+([A-Za-z_]\w*)?$/);
  const importModule = before.match(/(?:^|\n)\s*(?:import|from)\s+([A-Za-z_][\w.]*)?$/);
  const ident = before.match(/[A-Za-z_]\w*$/);
  let prefix = "";
  let pool = [];
  if (member) {
    prefix = member[2] || "";
    const target = aliasMap(source)[member[1]] || member[1];
    const known = PY_EXPORTS[target] || [];
    pool = known.map((name) => ({ name, kind: "method", detail: target }));
    Object.values(files || {}).concat(source).forEach((body) => pool.push(...classMethods(body, target)));
  } else if (fromImport) {
    prefix = fromImport[2] || "";
    const moduleName = fromImport[1].split(".").pop();
    pool = (PY_EXPORTS[moduleName] || []).map((name) => ({ name, kind: "import", detail: fromImport[1] }));
  } else if (importModule && /(?:^|\n)\s*(?:import|from)\s+[A-Za-z_][\w.]*$/.test(before)) {
    prefix = importModule[1] || "";
    const local = Object.keys(files || {}).filter((filePath) => filePath.endsWith(".py")).map((filePath) => filePath.split("/").pop().replace(/\.py$/, ""));
    pool = [...PY_MODULES, ...local].map((name) => ({ name, kind: "module", detail: "import" }));
  } else if (ident || force) {
    prefix = ident?.[0] || "";
    const locals = lang === "python" ? pythonLocals(source) : javascriptLocals(source);
    const keywords = (lang === "python" ? PY_KEYWORDS : JS_KEYWORDS).map((name) => ({ name, kind: "keyword", detail: lang }));
    const builtins = lang === "python" ? PY_BUILTINS.map((name) => ({ name, kind: "builtin", detail: PY_SIGNATURES[name] || "builtin" })) : [];
    pool = [...locals, ...projectSymbols(files, lang), ...keywords, ...builtins];
    if (!prefix && !force) pool = [];
  }
  const items = ranked(pool, prefix, force && !prefix ? 10 : 8);
  if (!items.length && !(signature && (force || before.endsWith("(") || call))) return { prefix, items: [], signature: "" };
  return { prefix, items, signature: signature && (items.length || before.endsWith("(") || /[A-Za-z_]\w*$/.test(call?.[2] || "")) ? signature : "" };
}
