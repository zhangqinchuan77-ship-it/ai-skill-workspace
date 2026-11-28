import { classifyRequest, detectPythonDeps, orderedPaths } from "./generate.js";
import { dialectLabel } from "./dialects.js";

export function listSkillRoots(files) {
  const roots = [];
  for (const path of Object.keys(files || {})) {
    if (path !== "SKILL.md" && !path.endsWith("/SKILL.md")) continue;
    const root = path.slice(0, path.length - "SKILL.md".length);
    const name = (files[path].match(/^name:\s*(\S+)/m) || [])[1] || root.replace(/\/$/, "").split("/").pop() || "skill";
    roots.push({ root, name, skillPath: path });
  }
  return roots.sort((a, b) => a.skillPath.localeCompare(b.skillPath));
}

export function skillForPath(files, activePath) {
  const roots = listSkillRoots(files);
  if (!roots.length) return null;
  if (activePath) {
    const nested = roots
      .filter((item) => item.root && activePath.startsWith(item.root))
      .sort((a, b) => b.root.length - a.root.length);
    if (nested.length) return nested[0];
    const atRoot = roots.find((item) => item.root === "");
    if (atRoot && !roots.some((item) => item.root && activePath.startsWith(item.root))) return atRoot;
  }
  return roots.find((item) => item.root === "") || roots[0];
}

function scopeFiles(files, root) {
  const scoped = {};
  for (const [path, content] of Object.entries(files || {})) {
    if (root) {
      if (path.startsWith(root)) scoped[path.slice(root.length)] = content;
    } else if (!/^(?:\.cursor|cursor)\/skills\//.test(path)) {
      scoped[path] = content;
    }
  }
  return scoped;
}

function quoted(source, pattern) {
  const match = source.match(pattern);
  if (!match) return "";
  try {
    return JSON.parse(match[1]);
  } catch {
    return match[1];
  }
}

function splitStatements(sql) {
  const stripped = String(sql || "").replace(/--[^\n]*/g, "");
  const parts = [];
  let current = "";
  let depth = 0;
  for (const char of stripped) {
    if (char === "(") depth += 1;
    else if (char === ")") depth = Math.max(0, depth - 1);
    if (char === ";" && depth === 0) {
      if (current.trim()) parts.push(current.trim());
      current = "";
    } else current += char;
  }
  if (current.trim()) parts.push(current.trim());
  return parts;
}

function splitTop(body) {
  const parts = [];
  let current = "";
  let depth = 0;
  for (const char of body) {
    if (char === "(") depth += 1;
    else if (char === ")") depth -= 1;
    if (char === "," && depth === 0) {
      parts.push(current.trim());
      current = "";
    } else current += char;
  }
  if (current.trim()) parts.push(current.trim());
  return parts;
}

function columnDefs(body) {
  const columns = [];
  for (const part of splitTop(body)) {
    if (/^(constraint|unique|primary|foreign|check)\b/i.test(part)) continue;
    const match = part.match(/^([A-Za-z_][\w]*)\s+([A-Za-z][\w]*)/i);
    if (match) columns.push({ name: match[1], type: match[2].toLowerCase() });
  }
  return columns;
}

function splitValues(body) {
  return splitTop(body).map((part) => part.replace(/^'(.*)'$/, "$1").replace(/''/g, "'"));
}

export function executeSql(sql) {
  const tables = new Map();
  const notes = [];
  let ok = true;
  const shown = [];
  for (const statement of splitStatements(sql)) {
    const create = statement.match(/^CREATE TABLE(?:\s+IF\s+NOT\s+EXISTS)?\s+([A-Za-z_][\w]*)\s*\(([\s\S]*)\)$/i);
    if (create) {
      const columns = columnDefs(create[2]);
      const table = { name: create[1], columns, rows: [] };
      tables.set(create[1].toLowerCase(), table);
      notes.push(`CREATE TABLE ${create[1]}`);
      shown.push({
        caption: `${create[1]} columns`,
        columns: ["column_name", "data_type"],
        rows: columns.map((col) => [col.name, col.type]),
      });
      shown.push({
        caption: `SELECT * FROM ${create[1]}`,
        columns: columns.map((col) => col.name),
        rows: [],
      });
      continue;
    }
    const insert = statement.match(/^INSERT INTO\s+([A-Za-z_][\w]*)\s*\(([^)]+)\)\s*VALUES\s*\(([\s\S]*)\)$/i);
    if (insert) {
      let table = tables.get(insert[1].toLowerCase());
      const names = splitTop(insert[2]);
      const values = splitValues(insert[3]);
      if (!table) {
        table = { name: insert[1], columns: names.map((name) => ({ name, type: "text" })), rows: [] };
        tables.set(insert[1].toLowerCase(), table);
      }
      const row = table.columns.map((col) => {
        const index = names.indexOf(col.name);
        return index >= 0 ? values[index] : "";
      });
      table.rows.push(row);
      notes.push(`INSERT INTO ${insert[1]} (${table.rows.length} rows)`);
      shown.push({
        caption: `SELECT * FROM ${insert[1]}`,
        columns: table.columns.map((col) => col.name),
        rows: table.rows.map((item) => item.map((value) => String(value))),
      });
      continue;
    }
    const select = statement.match(/^SELECT\s+([\s\S]+?)\s+FROM\s+([A-Za-z_][\w]*)$/i);
    if (select) {
      const table = tables.get(select[2].toLowerCase());
      if (!table) {
        ok = false;
        notes.push(`No table ${select[2]}`);
        continue;
      }
      const columns = select[1].trim() === "*" ? table.columns.map((col) => col.name) : splitTop(select[1]);
      const rows = table.rows.map((row) =>
        columns.map((name) => {
          const index = table.columns.findIndex((col) => col.name === name);
          return index >= 0 ? String(row[index]) : "";
        }),
      );
      notes.push(`SELECT ${rows.length} rows FROM ${select[2]}`);
      shown.push({ caption: statement, columns, rows });
      continue;
    }
    const alter = statement.match(/^ALTER TABLE\s+([A-Za-z_][\w]*)\s+ADD(?:\s+COLUMN)?\s+([A-Za-z_][\w]*)\s+([A-Za-z][\w]*)/i);
    if (alter) {
      const table = tables.get(alter[1].toLowerCase()) || { name: alter[1], columns: [], rows: [] };
      table.columns.push({ name: alter[2], type: alter[3].toLowerCase() });
      table.rows = table.rows.map((row) => [...row, ""]);
      tables.set(alter[1].toLowerCase(), table);
      notes.push(`ALTER TABLE ${alter[1]} ADD COLUMN ${alter[2]}`);
      shown.push({
        caption: `${alter[1]} columns`,
        columns: ["column_name", "data_type"],
        rows: table.columns.map((col) => [col.name, col.type]),
      });
      continue;
    }
    const index = statement.match(/^CREATE(?:\s+UNIQUE)?\s+INDEX(?:\s+IF\s+NOT\s+EXISTS)?\s+([A-Za-z_][\w]*)\s+ON\s+([A-Za-z_][\w]*)\s*\(([^)]+)\)/i);
    if (index) {
      notes.push(`CREATE INDEX ${index[1]}`);
      shown.push({
        caption: index[1],
        columns: ["index_name", "table_name", "columns"],
        rows: [[index[1], index[2], index[3].trim()]],
      });
      continue;
    }
    const drop = statement.match(/^DROP TABLE(?:\s+IF\s+EXISTS)?\s+([A-Za-z_][\w]*)/i);
    if (drop) {
      tables.delete(drop[1].toLowerCase());
      notes.push(`DROP TABLE ${drop[1]}`);
      shown.push({ caption: `DROP TABLE ${drop[1]}`, columns: ["result"], rows: [["dropped"]] });
      continue;
    }
    ok = false;
    notes.push(`Could not run: ${statement.slice(0, 80)}`);
  }
  const last = shown[shown.length - 1];
  return {
    ok: ok && shown.length > 0,
    notes,
    columns: last?.columns || [],
    rows: last?.rows || [],
    tables: shown,
  };
}

function simulateScript(path, source, scoped) {
  const lines = [];
  let command = `python3 ${path} --dry-run`;
  if (/PRIMARY_COMMANDS\s*=/.test(source)) {
    const block = source.match(/PRIMARY_COMMANDS = \[([\s\S]*?)\]/);
    const list = block ? [...block[1].matchAll(/"((?:\\.|[^"\\])*)"/g)].map((match) => JSON.parse(`"${match[1]}"`)) : [];
    const goal = quoted(source, /print\(("(?:\\.|[^"\\])*")\)/);
    lines.push(`$ ${command}`);
    if (goal && !/^\+ /.test(goal)) lines.push(goal);
    for (const item of list) lines.push(`+ ${item}`);
    if (/^import rich\b/m.test(source)) lines.push("rich.print ok");
    lines.push("exit 0");
    return { kind: "command", label: path, command, output: lines.join("\n"), ok: true };
  }
  if (/OPERATION\s*=/.test(source)) {
    const operation = quoted(source, /OPERATION = ("(?:\\.|[^"\\])*")/);
    const follow = quoted(source, /print\("\+ " \+ ("(?:\\.|[^"\\])*")\)/);
    lines.push(`$ ${command}`);
    if (operation) lines.push(operation);
    if (follow) lines.push(`+ ${follow}`);
    lines.push("exit 0");
    return { kind: "command", label: path, command, output: lines.join("\n"), ok: true };
  }
  if (/rglob\("\*\.md"\)/.test(source)) {
    const docs = orderedPaths(Object.keys(scoped).filter((item) => item.endsWith(".md")));
    lines.push(`$ ${command}`, ...docs, "exit 0");
    return { kind: "command", label: path, command, output: lines.join("\n"), ok: true };
  }
  if (/RULES/.test(source) && /json/.test(source)) {
    const sample = "deploy the api";
    command = `python3 ${path} ${JSON.stringify(sample)}`;
    const found = classifyRequest(sample);
    lines.push(`$ ${command}`, JSON.stringify({ type: found.id, label: found.labelEn }), "exit 0");
    return { kind: "command", label: path, command, output: lines.join("\n"), ok: found.id === "deploy" };
  }
  if (/PIP_NAMES|stdlib_module_names/.test(source)) {
    const detected = detectPythonDeps(scoped);
    command = `python3 ${path} .`;
    lines.push(`$ ${command}`, JSON.stringify({ packages: detected.packages, command: detected.command }), "exit 0");
    return { kind: "command", label: path, command, output: lines.join("\n"), ok: true };
  }
  if (/TARGET = /.test(source)) {
    const target = quoted(source, /TARGET = ("(?:\\.|[^"\\])*")/) || "script";
    lines.push(`$ ${command}`, `delegate ${target} --dry-run`, "exit 0");
    return { kind: "command", label: path, command, output: lines.join("\n"), ok: true };
  }
  if (/does not connect|This module does not/.test(source)) {
    lines.push(`$ python3 -c "import ast, pathlib; ast.parse(pathlib.Path('${path}').read_text())"`, "module parsed; not executed", "exit 0");
    return { kind: "command", label: path, command: `python3 -c "import ast; ast.parse(open('${path}').read())"`, output: lines.join("\n"), ok: true };
  }
  if (/return 0/.test(source)) {
    lines.push(`$ ${command}`, "exit 0");
    return { kind: "command", label: path, command, output: lines.join("\n"), ok: true };
  }
  lines.push(`$ ${command}`, "Preview could not determine the exit code", "exit 1");
  return { kind: "command", label: path, command, output: lines.join("\n"), ok: false };
}

function blockStarts(line, name) {
  return new RegExp(`^\\s*(?:async\\s+)?def\\s+${name}\\b`).test(line)
    || new RegExp(`^\\s*(?:export\\s+)?(?:async\\s+)?function\\s+${name}\\b`).test(line)
    || new RegExp(`^\\s*(?:pub\\s+)?(?:async\\s+)?fn\\s+${name}\\b`).test(line);
}

function removeNamedBlock(source, name) {
  const lines = String(source || "").replace(/\n$/, "").split("\n");
  const start = lines.findIndex((line) => blockStarts(line, name));
  if (start < 0) return "";
  const indent = (lines[start].match(/^[ \t]*/) || [""])[0].length;
  const braced = /\{/.test(lines[start]) || /\b(?:function|fn)\b/.test(lines[start]);
  if (braced) {
    let depth = 0;
    let seen = false;
    let end = start;
    for (let index = start; index < lines.length; index += 1) {
      for (const char of lines[index]) {
        if (char === "{") {
          depth += 1;
          seen = true;
        } else if (char === "}") depth -= 1;
      }
      end = index;
      if (seen && depth <= 0) break;
    }
    lines.splice(start, end - start + 1);
  } else {
    let end = start + 1;
    while (end < lines.length) {
      const line = lines[end];
      if (line.trim() && (line.match(/^[ \t]*/) || [""])[0].length <= indent) break;
      end += 1;
    }
    lines.splice(start, end - start);
  }
  return `${lines.join("\n").replace(/\n{3,}/g, "\n\n").replace(/^\n+/, "").replace(/\n+$/, "")}\n`;
}

function rewriteReturn(source, name, expr) {
  const safe = String(expr || "").trim();
  if (!/^[\w."']+$/.test(safe) || safe.length > 80) return "";
  const lines = String(source || "").replace(/\n$/, "").split("\n");
  const start = lines.findIndex((line) => blockStarts(line, name));
  if (start < 0) return "";
  const indent = (lines[start].match(/^[ \t]*/) || [""])[0].length;
  const python = /^\s*(?:async\s+)?def\s+/.test(lines[start]);
  for (let index = start + 1; index < lines.length; index += 1) {
    const line = lines[index];
    if (line.trim() && (line.match(/^[ \t]*/) || [""])[0].length <= indent) break;
    if (/^\s*return\b/.test(line)) {
      const pad = (line.match(/^[ \t]*/) || [""])[0];
      lines[index] = python ? `${pad}return ${safe}` : `${pad}return ${safe};`;
      return `${lines.join("\n")}\n`;
    }
  }
  return "";
}

export function accountAskBody(prompt) {
  const text = String(prompt || "").slice(0, 24000);
  if (!text.trim()) return null;
  return { prompt: text, auto_select: true, temperature: 0, max_tokens: 4096, top_p: 1 };
}

export function accountAskMessage(payload) {
  const detail = payload?.detail;
  const text = typeof payload?.error === "string" ? payload.error
    : typeof detail === "string" ? detail
    : typeof detail?.message === "string" ? detail.message
    : "";
  return text.replace(/sk-[A-Za-z0-9_-]{8,}/g, "").slice(0, 180);
}

export function proposeLocalEdit(source, request, path = "") {
  const raw = String(source ?? "").replace(/\r\n/g, "\n");
  const requestText = String(request || "").replace(/\s+/g, " ").trim();
  if (!requestText) return "";
  const quoted = requestText.match(/["“]([^"”]{1,160})["”]/)?.[1] || requestText.match(/'([^']{1,160})'/)?.[1] || "";
  const body = raw.endsWith("\n") ? raw.slice(0, -1) : raw;
  if (quoted) {
    let changed = false;
    const next = body.replace(/(["'])((?:\\.|(?!\1).)*)\1/, (match, quote, inner) => {
      if (changed || inner === quoted) return match;
      changed = true;
      return `${quote}${quoted.split("\\").join("\\\\").split(quote).join(`\\${quote}`)}${quote}`;
    });
    if (changed && next !== body) return `${next}\n`;
  }
  const renamed = requestText.match(/(?:rename|重命名)\s+([A-Za-z_]\w*)\s+(?:to|为|成)\s+([A-Za-z_]\w*)/i)
    || requestText.match(/把\s+([A-Za-z_]\w*)\s+(?:重命名为|改成|改为)\s+([A-Za-z_]\w*)/);
  if (renamed && renamed[1] !== renamed[2] && new RegExp(`\\b${renamed[1]}\\b`).test(body)) {
    return `${body.replace(new RegExp(`\\b${renamed[1]}\\b`, "g"), renamed[2])}\n`;
  }
  const added = requestText.match(/(?:add function|添加函数)\s+([A-Za-z_]\w*)/i);
  if (added && !new RegExp(`\\b${added[1]}\\b`).test(body)) {
    const pythonFile = /\.py$/i.test(path) || /^(?:def |class |import |from )/m.test(body);
    const fn = pythonFile ? `\ndef ${added[1]}():\n    return None\n` : `\nfunction ${added[1]}() {\n  return null;\n}\n`;
    return `${body}${fn}`;
  }
  const removed = requestText.match(/(?:删除函数|删掉函数|delete function|remove function)\s+([A-Za-z_]\w*)/i);
  if (removed) return removeNamedBlock(body, removed[1]);
  const returned = requestText.match(/(?:把|将)\s+([A-Za-z_]\w*)\s+的返回值(?:改成|改为)\s+([A-Za-z0-9_."']+)/)
    || requestText.match(/change\s+([A-Za-z_]\w*)\s+return\s+to\s+([A-Za-z0-9_."']+)/i);
  if (returned) return rewriteReturn(body, returned[1], returned[2]);
  const imported = requestText.match(/(?:添加导入|add import)\s+([A-Za-z_][\w.]*)/i);
  if (imported && !new RegExp(`\\b${imported[1].replace(/\./g, "\\.")}\\b`).test(body)) {
    const pythonFile = /\.py$/i.test(path) || /^(?:def |class |import |from )/m.test(body);
    return `import ${imported[1]}${pythonFile ? "" : ";"}\n${body}\n`;
  }
  const python = /\.py$/i.test(path) || /^(?:def |class |import |from )/m.test(body);
  const line = `${python ? "#" : "//"} ${requestText.slice(0, 160)}`;
  if (body.split("\n").includes(line)) return "";
  return `${body}${body ? "\n" : ""}${line}\n`;
}

export function reviewConfirmState(status) {
  if (status === "streaming") return { visible: true, ready: false };
  if (status === "pending") return { visible: true, ready: true };
  return { visible: false, ready: false };
}

export function simulateRun(files, activePath, options = {}) {
  const skill = skillForPath(files, activePath);
  if (!skill) {
    return {
      ok: false,
      skillName: "",
      skillRoot: "",
        steps: [{ kind: "note", label: "No skill", command: "", output: "This project has no SKILL.md.", ok: false }],
    };
  }
  const scoped = scopeFiles(files, skill.root);
  const steps = [];
  const scripts = orderedPaths(Object.keys(scoped).filter((path) => path.startsWith("scripts/") && path.endsWith(".py")));
  for (const path of scripts) steps.push(simulateScript(path, scoped[path] || "", scoped));
  const dataFiles = orderedPaths(Object.keys(scoped).filter((path) => path.endsWith(".sql") || path.endsWith(".mongo.js")));
  for (const path of dataFiles) {
    const source = scoped[path] || "";
    const target = (source.match(/目标数据库：([^。\n]+)/) || [])[1] || dialectLabel(options.dialect || "postgres");
    const mongo = path.endsWith(".mongo.js");
    const executed = mongo ? { notes: ["MongoDB script is generated. The preview does not connect to a server."], ok: true, columns: [], rows: [], tables: [] } : executeSql(source);
    const output = [`Target database: ${target}`, ...executed.notes, executed.ok ? "exit 0" : "exit 1"].join("\n");
    steps.push({
      kind: "sql",
      label: path,
      command: target === "SQLite" ? "sqlite3 :memory:" : mongo ? `mongosh "$MONGODB_URI" --file ${path}` : `psql -v ON_ERROR_STOP=1 -f ${path}`,
      output,
      ok: executed.ok,
      columns: executed.columns,
      rows: executed.rows,
      tables: executed.tables,
      sqlText: source,
    });
  }
  if (!steps.length) {
    const hasWorkflow = /##\s+(工作流|Workflow)/.test(scoped["SKILL.md"] || "");
    steps.push({
      kind: "note",
      label: "SKILL.md",
      command: "",
      output: hasWorkflow ? "The skill has a workflow and no runnable script.\nexit 0" : "No workflow and no script.\nexit 1",
      ok: hasWorkflow,
    });
  }
  return {
    ok: steps.every((step) => step.ok),
    skillName: skill.name,
    skillRoot: skill.root,
    steps,
  };
}
