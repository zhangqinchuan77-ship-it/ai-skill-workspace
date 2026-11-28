import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const LANGUAGES = new Set(["go", "java", "c", "cpp", "php", "ruby", "perl", "shell", "lua", "swift", "kotlin", "css", "html", "xml", "sql", "json", "yaml", "python", "typescript", "javascript", "rust"]);
const BIN_DIRS = ["/opt/homebrew/bin", "/usr/local/bin", "/usr/bin", "/bin"];

const DECLARATIONS = {
  go: [
    [/^\s*func\s+(?:\([^)\n]*\)\s*)?([A-Za-z_]\w*)\s*\(/, "function"],
    [/^\s*type\s+([A-Za-z_]\w*)\b/, "type"],
    [/^\s*(?:var|const)\s+([A-Za-z_]\w*)\b/, "variable"],
  ],
  java: [
    [/^\s*(?:public|private|protected|abstract|final|static|\s)*\b(?:class|interface|enum|record)\s+([A-Za-z_]\w*)/, "type"],
    [/^\s*(?:public|private|protected|static|final|synchronized|\s)+[\w.<>,\[\]]+\s+([A-Za-z_]\w*)\s*\(/, "method"],
  ],
  c: [
    [/^\s*(?:typedef\s+)?(?:struct|enum|union)\s+([A-Za-z_]\w*)\b/, "type"],
    [/^\s*(?:[\w*]+\s+)+([A-Za-z_]\w*)\s*\([^;]*\)\s*\{?\s*$/, "function"],
  ],
  cpp: [
    [/^\s*(?:class|struct|enum|union)\s+([A-Za-z_]\w*)\b/, "type"],
    [/^\s*(?:[\w:*&<>]+\s+)+([A-Za-z_]\w*)\s*\([^;]*\)\s*(?:const\s*)?\{?\s*$/, "function"],
  ],
  php: [
    [/^\s*(?:abstract\s+|final\s+)?class\s+([A-Za-z_]\w*)\b/, "class"],
    [/^\s*(?:public|private|protected|static|\s)*function\s+([A-Za-z_]\w*)\s*\(/, "function"],
  ],
  ruby: [
    [/^\s*class\s+([A-Z]\w*)\b/, "class"],
    [/^\s*module\s+([A-Z]\w*)\b/, "module"],
    [/^\s*def\s+(?:self\.)?([A-Za-z_]\w*[?!=]?)/, "method"],
  ],
  perl: [[/^\s*sub\s+([A-Za-z_]\w*)\b/, "function"]],
  shell: [[/^\s*([A-Za-z_]\w*)\s*\(\s*\)\s*\{?\s*$/, "function"]],
  lua: [
    [/^\s*function\s+([A-Za-z_][\w.:]*)\s*\(/, "function"],
    [/^\s*local\s+function\s+([A-Za-z_]\w*)\s*\(/, "function"],
  ],
  swift: [
    [/^\s*(?:public|private|internal|open|final|\s)*(?:class|struct|enum|protocol)\s+([A-Za-z_]\w*)\b/, "type"],
    [/^\s*(?:public|private|internal|open|static|\s)*func\s+([A-Za-z_]\w*)\s*\(/, "function"],
  ],
  kotlin: [
    [/^\s*(?:public|private|internal|data|sealed|abstract|\s)*(?:class|interface|object)\s+([A-Za-z_]\w*)\b/, "type"],
    [/^\s*(?:public|private|internal|suspend|\s)*fun\s+([A-Za-z_]\w*)\s*\(/, "function"],
  ],
  css: [[/^\s*([.#]?[A-Za-z_][\w-]*)\s*[,{]/, "selector"]],
  sql: [[/^\s*create\s+table\s+(?:if\s+not\s+exists\s+)?["'`]?([A-Za-z_]\w*)["'`]?/i, "table"]],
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
  javascript: [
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

function binary(name) {
  for (const dir of BIN_DIRS) {
    const abs = path.join(dir, name);
    try {
      if (fs.statSync(abs).isFile()) return abs;
    } catch {
      /* This directory does not have the tool. */
    }
  }
  return "";
}

function signatureOf(line) {
  return String(line || "").trim().replace(/\s+/g, " ").slice(0, 180);
}

function scanText(language, file, text) {
  const symbols = [];
  const lines = String(text || "").split("\n");
  lines.forEach((line, index) => {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("//") || trimmed.startsWith("#") || trimmed.startsWith("--")) return;
    for (const [pattern, kind] of DECLARATIONS[language] || []) {
      const match = line.match(pattern);
      const name = String(match?.[1] || "").split(".").pop().replace(/^#/, "");
      if (!/^[A-Za-z_][\w$?!=-]*$/.test(name)) continue;
      const col = Math.max(1, line.indexOf(name) + 1);
      symbols.push({ path: file, line: index + 1, col, name, kind, signature: signatureOf(line) });
      break;
    }
    if (language === "html" || language === "xml") {
      const id = line.match(/\bid\s*=\s*["']([^"']+)["']/i);
      if (id && /^[A-Za-z_][\w:-]*$/.test(id[1])) symbols.push({ path: file, line: index + 1, col: line.indexOf(id[1]) + 1, name: id[1], kind: "id", signature: signatureOf(line) });
    }
    if (language === "json" || language === "yaml") {
      const key = line.match(/^\s*["']?([A-Za-z_][\w-]*)["']?\s*:/);
      if (key) symbols.push({ path: file, line: index + 1, col: line.indexOf(key[1]) + 1, name: key[1], kind: "key", signature: signatureOf(line) });
    }
  });
  return symbols;
}

function completionFromSymbols(symbols, prefix) {
  const folded = String(prefix || "").toLowerCase();
  const seen = new Set();
  const items = [];
  for (const item of symbols) {
    const name = String(item?.name || "");
    if (!/^[A-Za-z_][\w$?!=-]*$/.test(name)) continue;
    if (folded && !name.toLowerCase().startsWith(folded)) continue;
    if (name === prefix || seen.has(name)) continue;
    seen.add(name);
    items.push({ name, kind: item.kind || "variable", detail: String(item.signature || item.path || "").slice(0, 120) });
    if (items.length >= 12) break;
  }
  return items;
}

function wordAt(text, line, character) {
  const row = String(text || "").split("\n")[Math.max(0, line - 1)] || "";
  const col = Math.max(0, character - 1);
  const left = row.slice(0, col).match(/[A-Za-z_][\w$-]*$/)?.[0] || "";
  const right = row.slice(col).match(/^[\w$-]*/)?.[0] || "";
  return `${left}${right}`;
}

function lineComment(language, text, index) {
  if (["shell", "ruby", "perl", "yaml"].includes(language) && text.startsWith("#", index)) return "#";
  if (language === "php" && text.startsWith("#", index)) return "#";
  if (language === "php" && text.startsWith("//", index)) return "//";
  if (language === "sql" && text.startsWith("--", index)) return "--";
  if (language === "lua" && text.startsWith("--", index) && !text.startsWith("--[[", index)) return "--";
  if (["css", "go", "java", "c", "cpp", "php", "swift", "kotlin"].includes(language) && text.startsWith("//", index)) return "//";
  return "";
}

function blockComment(language, text, index) {
  if ((language === "html" || language === "xml") && text.startsWith("<!--", index)) return "-->";
  if (language === "lua" && text.startsWith("--[[", index)) return "]]";
  if (["css", "go", "java", "c", "cpp", "php", "swift", "kotlin", "sql"].includes(language) && text.startsWith("/*", index)) return "*/";
  return "";
}

export function renameSource(language, source, word, next) {
  if (!word || word === next) return String(source || "");
  const keyOnly = language === "json" || language === "yaml";
  const text = String(source || "");
  let out = "";
  let index = 0;
  while (index < text.length) {
    const comment = lineComment(language, text, index);
    if (comment) {
      const end = text.indexOf("\n", index);
      const stop = end < 0 ? text.length : end;
      out += text.slice(index, stop);
      index = stop;
      continue;
    }
    const block = blockComment(language, text, index);
    if (block) {
      const end = text.indexOf(block, index + 2);
      const stop = end < 0 ? text.length : end + block.length;
      out += text.slice(index, stop);
      index = stop;
      continue;
    }
    const char = text[index];
    if (char === "\"" || char === "'" || char === "`") {
      let cursor = index + 1;
      while (cursor < text.length && text[cursor] !== char) {
        if (text[cursor] === "\\") cursor += 2;
        else if (text[cursor] === "\n" && char !== "`") break;
        else cursor += 1;
      }
      if (text[cursor] === char) cursor += 1;
      const body = text.slice(index, cursor);
      const inner = body.slice(1, body.endsWith(char) ? -1 : undefined);
      const rest = text.slice(cursor);
      const quotedKey = keyOnly && inner === word && /^\s*:/.test(rest);
      const markupValue = (language === "html" || language === "xml") && inner === word;
      out += quotedKey || markupValue ? `${char}${next}${body.endsWith(char) ? char : ""}` : body;
      index = cursor;
      continue;
    }
    if (/[A-Za-z_]/.test(char)) {
      let cursor = index + 1;
      while (cursor < text.length && /[\w$-]/.test(text[cursor])) cursor += 1;
      const token = text.slice(index, cursor);
      const key = keyOnly && token === word && /^\s*:/.test(text.slice(cursor));
      out += token === word && (!keyOnly || key) ? next : token;
      index = cursor;
      continue;
    }
    out += char;
    index += 1;
  }
  return out;
}

function renameEdits(language, entries, word, next) {
  const edits = [];
  for (const [file, text] of entries) {
    const after = renameSource(language, text, word, next);
    if (after === text) continue;
    const lines = String(text).replace(/\r\n/g, "\n").split("\n");
    edits.push({
      path: file,
      start: { line: 0, character: 0 },
      end: { line: Math.max(0, lines.length - 1), character: (lines[lines.length - 1] || "").length },
      text: after,
    });
    if (edits.length >= 30) break;
  }
  return edits;
}

function jsonProblems(file, text) {
  try {
    JSON.parse(text);
    return [];
  } catch (error) {
    const position = Number(String(error?.message || "").match(/position (\d+)/)?.[1] || 0);
    const line = String(text || "").slice(0, position).split("\n").length || 1;
    return [{ path: file, line, message: "JSON is not valid" }];
  }
}

function markupProblems(file, text) {
  const problems = [];
  const stack = [];
  const voids = new Set("area base br col embed hr img input link meta source track wbr".split(" "));
  const pattern = /<!--[\s\S]*?-->|<\/?([A-Za-z][\w:-]*)\b[^>]*\/?>/g;
  let match = pattern.exec(text);
  while (match) {
    if (!match[0].startsWith("<!--")) {
      const tag = match[1].toLowerCase();
      const line = String(text).slice(0, match.index).split("\n").length;
      if (match[0].startsWith("</")) {
        const open = stack.pop();
        if (!open || open.tag !== tag) problems.push({ path: file, line, message: `Mismatched </${tag}>` });
      } else if (!match[0].endsWith("/>") && !voids.has(tag)) stack.push({ tag, line });
    }
    match = pattern.exec(text);
  }
  stack.forEach((open) => problems.push({ path: file, line: open.line, message: `Unclosed <${open.tag}>` }));
  return problems.slice(0, 20);
}

function yamlProblems(file, text) {
  const problems = [];
  String(text || "").split("\n").forEach((line, index) => {
    if (line.includes("\t")) problems.push({ path: file, line: index + 1, message: "YAML indentation uses tabs" });
  });
  return problems.slice(0, 20);
}

function cssProblems(file, text) {
  let depth = 0;
  let quote = "";
  let opened = 1;
  const body = String(text || "");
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
    if (char === '"' || char === "'") quote = char;
    else if (char === "{") {
      depth += 1;
      opened = body.slice(0, index).split("\n").length;
    } else if (char === "}") depth -= 1;
    if (depth < 0) return [{ path: file, line: body.slice(0, index).split("\n").length, message: "CSS has an extra }" }];
  }
  return depth > 0 ? [{ path: file, line: opened, message: "CSS has an unclosed {" }] : [];
}

function toolProblems(output) {
  const problems = [];
  const syntax = String(output || "").match(/SyntaxError: ([^\n]+)/);
  const syntaxLine = String(output || "").match(/line (\d+)/);
  if (syntax && syntaxLine) problems.push({ line: Number(syntaxLine[1]) || 1, message: syntax[1].trim().slice(0, 180) });
  for (const line of String(output || "").split("\n")) {
    if (/no syntax errors|syntax ok/i.test(line)) continue;
    const match = line.match(/(?:^|:)(\d+)(?::\d+)?:\s*(.+)$/) || line.match(/line (\d+):\s*(.+)$/i);
    if (!match) continue;
    const message = String(match[2] || "").replace(/^(error|warning):\s*/i, "").trim().slice(0, 180);
    if (!message) continue;
    problems.push({ line: Number(match[1]) || 1, message });
    if (problems.length >= 20) break;
  }
  return problems;
}

function runTool(command, args) {
  return new Promise((resolve) => {
    let child;
    try {
      child = spawn(command, args, { stdio: ["ignore", "pipe", "pipe"] });
    } catch {
      resolve("");
      return;
    }
    let output = "";
    const timer = setTimeout(() => {
      child.kill("SIGTERM");
    }, 2500);
    const take = (chunk) => {
      output = `${output}${chunk.toString("utf8")}`.slice(-4000);
    };
    child.stdout.on("data", take);
    child.stderr.on("data", take);
    child.on("error", () => {
      clearTimeout(timer);
      resolve("");
    });
    child.on("close", () => {
      clearTimeout(timer);
      resolve(output);
    });
  });
}

async function compilerProblems(language, file, text) {
  const suffix = { go: ".go", java: ".java", c: ".c", cpp: ".cpp", php: ".php", ruby: ".rb", shell: ".sh", python: ".py" }[language];
  if (!suffix) return [];
  const tool = language === "go" ? binary("gofmt")
    : language === "java" ? binary("javac")
      : language === "c" || language === "cpp" ? binary("clang")
        : language === "php" ? binary("php")
          : language === "ruby" ? binary("ruby")
            : language === "python" ? (binary("python3") || "/usr/bin/python3")
              : binary("bash");
  if (!tool) return [];
  const dir = fs.mkdtempSync("/tmp/skill-studio-lang-");
  const target = path.join(dir, `check${suffix}`);
  fs.writeFileSync(target, text);
  try {
    const args = language === "go" ? ["-e", target]
      : language === "java" ? ["-proc:none", "-d", dir, target]
        : language === "c" ? ["-fsyntax-only", "-x", "c", target]
          : language === "cpp" ? ["-fsyntax-only", "-x", "c++", target]
            : language === "php" ? ["-l", target]
              : language === "ruby" ? ["-c", target]
                : language === "python" ? ["-m", "py_compile", target]
                  : ["-n", target];
    const output = await runTool(tool, args);
    return toolProblems(output).map((item) => ({ path: file, line: item.line, message: item.message }));
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

function goProblems(file, text) {
  const problems = [];
  String(text || "").split("\n").forEach((line, index) => {
    if (/^\s*func\b/.test(line) && !line.includes(")")) problems.push({ path: file, line: index + 1, message: "Function declaration is missing )" });
  });
  return problems;
}

function localProblems(language, file, text) {
  if (language === "json") return jsonProblems(file, text);
  if (language === "html" || language === "xml") return markupProblems(file, text);
  if (language === "yaml") return yamlProblems(file, text);
  if (language === "css") return cssProblems(file, text);
  if (language === "go") return goProblems(file, text);
  if (language === "python" || language === "typescript" || language === "javascript" || language === "rust") return bracketProblems(file, text);
  return [];
}

function bracketProblems(file, text) {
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
    if (depth < 0) return [{ path: file, line: body.slice(0, index).split("\n").length, message: "Unmatched closing bracket" }];
  }
  if (quote) return [{ path: file, line: opened, message: "String is not closed" }];
  return depth > 0 ? [{ path: file, line: opened, message: "Bracket is not closed" }] : [];
}

function digest(entries) {
  let hash = 2166136261;
  for (const [file, text] of entries) {
    hash ^= file.length;
    hash = Math.imul(hash, 16777619);
    const body = String(text || "");
    for (let index = 0; index < body.length; index += 64) {
      hash ^= body.charCodeAt(index);
      hash = Math.imul(hash, 16777619);
    }
  }
  return `${entries.length}:${hash >>> 0}`;
}

export function createTextLanguages() {
  const cache = new Map();
  return {
    owns(language) {
      return LANGUAGES.has(String(language || ""));
    },
    async handle(body, { allowed, inside }) {
      const language = String(body.language || "");
      const action = String(body.action || "");
      if (!LANGUAGES.has(language)) return { ok: false, message: "That language is not available." };
      if (action === "stop") return { ok: true };
      const root = allowed(body.root);
      if (!root) return { ok: false, message: "Open a folder before using the language service." };
      if (action === "rename") {
        const next = String(body.newName || "");
        if (!/^[A-Za-z_][\w$-]*$/.test(next)) return { ok: false, message: "Use a different name." };
        const entries = [];
        const incoming = body.files && typeof body.files === "object" ? body.files : {};
        for (const [file, text] of Object.entries(incoming)) {
          if (!inside(root, file) || typeof text !== "string" || text.length > 200000) continue;
          entries.push([file, text]);
          if (entries.length >= 30) break;
        }
        const currentKey = String(body.path || "");
        if (typeof body.text === "string" && body.text.length <= 200000 && inside(root, currentKey)) {
          const at = entries.findIndex(([file]) => file === currentKey);
          if (at >= 0) entries[at][1] = body.text;
          else entries.unshift([currentKey, body.text]);
        }
        const current = entries.find(([file]) => file === currentKey)?.[1] || "";
        const word = wordAt(current, Number(body.line) || 1, Number(body.character) || 1);
        if (!word || word === next) return { ok: false, message: "Use a different name." };
        const edits = renameEdits(language, entries, word, next);
        return edits.length ? { ok: true, edits } : { ok: false, message: "No uses of that name." };
      }
      const key = `${language}\0${root}`;
      if (action === "sync") {
        const files = body.files && typeof body.files === "object" ? body.files : {};
        const entries = Object.entries(files).filter(([file, text]) => inside(root, file) && typeof text === "string" && text.length <= 200000).slice(0, 30);
        const stamp = digest(entries);
        const cached = cache.get(key);
        if (cached && cached.stamp === stamp) return { ok: true, diagnostics: cached.diagnostics };
        const symbols = [];
        const texts = new Map();
        const diagnostics = [];
        for (const [file, text] of entries) {
          texts.set(file, text);
          symbols.push(...scanText(language, file, text));
          diagnostics.push(...localProblems(language, file, text));
          diagnostics.push(...await compilerProblems(language, file, text));
        }
        const session = { stamp, symbols, texts, diagnostics: diagnostics.slice(0, 40) };
        cache.set(key, session);
        return { ok: true, diagnostics: session.diagnostics };
      }
      const file = inside(root, body.path);
      if (!file) return { ok: false, message: "That file is outside the open folder." };
      const session = cache.get(key) || { symbols: [], texts: new Map(), diagnostics: [] };
      const supplied = typeof body.text === "string" && body.text.length > 0 && body.text.length <= 200000 ? body.text : "";
      const text = supplied || session.texts.get(file) || "";
      const symbols = text && !session.texts.has(file) ? scanText(language, file, text) : session.symbols;
      if (action === "completion") {
        const prefix = String(body.prefix || wordAt(text, Number(body.line) || 1, Number(body.character) || 1) || "");
        const fresh = supplied ? scanText(language, file, supplied) : [];
        return { ok: true, prefix, items: completionFromSymbols([...fresh, ...symbols], prefix) };
      }
      const name = wordAt(text, Number(body.line) || 1, Number(body.character) || 1);
      if (!name) return action === "hover" ? { ok: true, text: "", line: Number(body.line) || 1 } : { ok: true };
      const matches = symbols.filter((item) => item.name === name);
      const hit = matches.find((item) => item.path === file) || matches[0];
      if (action === "hover") {
        return { ok: true, text: hit ? `${hit.kind} ${hit.name} — ${hit.signature}` : "", line: Number(body.line) || 1 };
      }
      if (action === "definition") {
        return hit ? { ok: true, path: hit.path, line: hit.line, col: hit.col } : { ok: true };
      }
      if (action === "diagnostics") return { ok: true, diagnostics: session.diagnostics || [] };
      return { ok: false, message: "Unknown language service action." };
    },
  };
}
