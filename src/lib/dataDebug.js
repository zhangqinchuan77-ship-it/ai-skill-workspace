function shown(value) {
  if (typeof value === "string") return value;
  try {
    const text = JSON.stringify(value);
    return text == null ? String(value) : text;
  } catch {
    return String(value);
  }
}

function clip(value) {
  const text = shown(value);
  return text.length > 180 ? `${text.slice(0, 180)}…` : text;
}

function childPath(parent, key) {
  if (!/^[A-Za-z_][\w-]*$/.test(key)) return parent ? `${parent}["${key}"]` : `["${key}"]`;
  return parent ? `${parent}.${key}` : key;
}

function readPath(value, expression) {
  const text = String(expression || "").trim();
  if (!text || text.length > 200 || /[\r\n()]/.test(text)) return { ok: false };
  let rest = text === "$" ? "" : text.startsWith("$.") ? text.slice(2) : text;
  let current = value;
  if (!rest) return { ok: true, value: current };
  while (rest) {
    if (rest.startsWith("[")) {
      const match = rest.match(/^\[(?:(\d+)|"([^"]{1,80})"|'([^']{1,80})')\]/);
      if (!match) return { ok: false };
      const key = match[1] != null ? Number(match[1]) : (match[2] ?? match[3]);
      if (current == null) return { ok: false };
      current = current[key];
      rest = rest.slice(match[0].length);
      if (rest.startsWith(".")) rest = rest.slice(1);
      continue;
    }
    const match = rest.match(/^([A-Za-z_][\w-]*)/);
    if (!match || current == null) return { ok: false };
    current = current[match[1]];
    rest = rest.slice(match[1].length);
    if (rest.startsWith(".")) rest = rest.slice(1);
    else if (rest && !rest.startsWith("[")) return { ok: false };
  }
  return { ok: true, value: current };
}

function jsonModel(source) {
  const text = String(source || "").replace(/\r\n/g, "\n");
  let data = null;
  try {
    data = JSON.parse(text);
  } catch (error) {
    const position = Number(String(error?.message || "").match(/position (\d+)/)?.[1] || 0);
    return { kind: "json", units: [], error: "JSON is not valid", line: text.slice(0, position).split("\n").length || 1, data: null, rules: [] };
  }
  const units = [];
  const token = /"(?:\\.|[^"\\])*"|-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?|\b(?:true|false|null)\b|[{}\[\],:]/g;
  const stack = [{ type: "root", path: "" }];
  let pending = "";
  let match = token.exec(text);
  while (match) {
    const tok = match[0];
    const line = text.slice(0, match.index).split("\n").length;
    const frame = stack[stack.length - 1];
    if (tok === "{" || tok === "[") {
      let path = frame.path;
      if (frame.type === "array") {
        path = `${frame.path}[${frame.index}]`;
        frame.index += 1;
      } else if (pending) {
        path = childPath(frame.path, pending);
        pending = "";
      }
      stack.push({ type: tok === "{" ? "object" : "array", path, index: 0 });
      units.push({ line, label: path || (tok === "{" ? "object" : "array"), path });
    } else if (tok === "}" || tok === "]") {
      if (stack.length > 1) stack.pop();
      pending = "";
    } else if (tok !== "," && tok !== ":") {
      if (frame.type === "object" && !pending && tok.startsWith("\"")) {
        try { pending = JSON.parse(tok); } catch { pending = tok.slice(1, -1); }
        const path = childPath(frame.path, pending);
        units.push({ line, label: path, path });
      } else {
        let path = frame.path;
        if (frame.type === "array") {
          path = `${frame.path}[${frame.index}]`;
          frame.index += 1;
        } else if (pending) {
          path = childPath(frame.path, pending);
          pending = "";
        }
        let value = tok;
        try { value = JSON.parse(tok); } catch { value = tok; }
        units.push({ line, label: path ? `${path} = ${clip(value)}` : clip(value), path });
      }
    }
    match = token.exec(text);
  }
  return { kind: "json", units, error: "", line: units[0]?.line || 1, data, rules: [] };
}

function parseScalar(raw) {
  const text = String(raw || "").trim();
  if (!text || text === "~" || /^null$/i.test(text)) return null;
  if (/^true$/i.test(text)) return true;
  if (/^false$/i.test(text)) return false;
  if (/^-?\d+$/.test(text)) return Number(text);
  if (/^-?\d+\.\d+$/.test(text)) return Number(text);
  if ((text.startsWith("\"") && text.endsWith("\"")) || (text.startsWith("'") && text.endsWith("'"))) return text.slice(1, -1);
  return text;
}

function yamlComment(value) {
  if (/^['"]/.test(value)) return value;
  return value.replace(/\s+#.*$/, "").trim();
}

function nextYaml(lines, from, indent) {
  for (let index = from; index < lines.length; index += 1) {
    const trimmed = lines[index].trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const width = lines[index].match(/^ */)?.[0].length || 0;
    if (width <= indent) return null;
    return { text: trimmed };
  }
  return null;
}

function yamlModel(source) {
  const lines = String(source || "").replace(/\r\n/g, "\n").split("\n");
  const first = lines.find((line) => {
    const trimmed = line.trim();
    return trimmed && !trimmed.startsWith("#");
  });
  const root = first && /^\s*-\s?/.test(first) ? [] : {};
  const stack = [{ indent: -1, container: root, path: "" }];
  const units = [];
  for (let index = 0; index < lines.length; index += 1) {
    const raw = lines[index];
    if (raw.includes("\t")) return { kind: "yaml", units: [], error: "YAML cannot use tabs", line: index + 1, data: null, rules: [] };
    const trimmed = raw.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const indent = raw.match(/^ */)?.[0].length || 0;
    while (stack.length > 1 && indent <= stack[stack.length - 1].indent) stack.pop();
    const frame = stack[stack.length - 1];
    if (trimmed === "-" || trimmed.startsWith("- ")) {
      if (!Array.isArray(frame.container)) return { kind: "yaml", units, error: "YAML list item is outside a list", line: index + 1, data: root, rules: [] };
      const body = trimmed === "-" ? "" : trimmed.slice(2).trim();
      const inline = body.match(/^([A-Za-z_][\w-]*)\s*:\s*(.*)$/);
      const itemPath = `${frame.path}[${frame.container.length}]`;
      if (!body) {
        const upcoming = nextYaml(lines, index + 1, indent);
        const child = upcoming && (upcoming.text === "-" || upcoming.text.startsWith("- ")) ? [] : {};
        frame.container.push(child);
        stack.push({ indent, container: child, path: itemPath });
        units.push({ line: index + 1, label: itemPath, path: itemPath });
      } else if (inline && !yamlComment(inline[2])) {
        const child = {};
        const item = { [inline[1]]: child };
        frame.container.push(item);
        const path = childPath(itemPath, inline[1]);
        stack.push({ indent, container: child, path });
        units.push({ line: index + 1, label: path, path });
      } else if (inline) {
        const value = parseScalar(yamlComment(inline[2]));
        frame.container.push({ [inline[1]]: value });
        const path = childPath(itemPath, inline[1]);
        units.push({ line: index + 1, label: `${path} = ${clip(value)}`, path });
      } else {
        const value = parseScalar(yamlComment(body));
        frame.container.push(value);
        units.push({ line: index + 1, label: `${itemPath} = ${clip(value)}`, path: itemPath });
      }
      continue;
    }
    const keyMatch = trimmed.match(/^([A-Za-z_][\w-]*)\s*:\s*(.*)$/);
    if (!keyMatch || Array.isArray(frame.container)) return { kind: "yaml", units, error: "YAML is not valid", line: index + 1, data: root, rules: [] };
    const key = keyMatch[1];
    const rest = yamlComment(keyMatch[2]);
    const path = childPath(frame.path, key);
    if (!rest) {
      const upcoming = nextYaml(lines, index + 1, indent);
      const child = upcoming && (upcoming.text === "-" || upcoming.text.startsWith("- ")) ? [] : {};
      frame.container[key] = child;
      stack.push({ indent, container: child, path });
      units.push({ line: index + 1, label: path, path });
    } else {
      const value = parseScalar(rest);
      frame.container[key] = value;
      units.push({ line: index + 1, label: `${path} = ${clip(value)}`, path });
    }
  }
  return { kind: "yaml", units, error: "", line: units[0]?.line || 1, data: root, rules: [] };
}

function cssModel(source) {
  const text = String(source || "").replace(/\r\n/g, "\n").replace(/\/\*[\s\S]*?\*\//g, (block) => block.replace(/[^\n]/g, " "));
  const rules = [];
  const units = [];
  let depth = 0;
  let selector = "";
  let decls = null;
  let start = 1;
  let buffer = "";
  const flushDecl = (chunk, line) => {
    const match = chunk.trim().match(/^([A-Za-z_-][\w-]*)\s*:\s*([\s\S]*)$/);
    if (!match || !decls) return;
    const value = match[2].trim().replace(/;$/, "").trim();
    decls[match[1]] = value;
    units.push({ line, label: `${match[1]}: ${value}`, path: match[1], rule: selector });
  };
  text.split("\n").forEach((line, index) => {
    const lineNo = index + 1;
    if (depth === 0) buffer += `${buffer && !buffer.endsWith(" ") ? " " : ""}${line}`;
    else buffer += `\n${line}`;
    while (buffer.includes("{") || buffer.includes("}") || buffer.includes(";")) {
      if (depth === 0) {
        const open = buffer.indexOf("{");
        if (open < 0) break;
        selector = buffer.slice(0, open).replace(/\s+/g, " ").trim();
        start = lineNo;
        decls = {};
        if (selector) {
          units.push({ line: lineNo, label: selector, path: selector, rule: selector });
          rules.push({ selector, decls, start, end: lineNo });
        }
        buffer = buffer.slice(open + 1);
        depth = 1;
        continue;
      }
      const close = buffer.indexOf("}");
      const semi = buffer.indexOf(";");
      if (semi >= 0 && (close < 0 || semi < close)) {
        flushDecl(buffer.slice(0, semi), lineNo);
        buffer = buffer.slice(semi + 1);
        continue;
      }
      if (close >= 0) {
        const tail = buffer.slice(0, close).trim();
        if (tail) flushDecl(tail, lineNo);
        const rule = rules[rules.length - 1];
        if (rule && rule.selector === selector) rule.end = lineNo;
        buffer = buffer.slice(close + 1);
        depth = 0;
        selector = "";
        decls = null;
        continue;
      }
      break;
    }
  });
  return { kind: "css", units, error: units.length ? "" : "", line: units[0]?.line || 1, data: null, rules };
}

function cssWatch(model, line, expression) {
  const expr = expression.trim();
  if (!expr || expr.length > 120 || /[{}()]/.test(expr)) return "—";
  const current = (model.rules || []).find((rule) => line >= rule.start && line <= rule.end);
  if (/^[A-Za-z_-][\w-]*$/.test(expr)) {
    if (current?.decls?.[expr] != null) return current.decls[expr];
    const found = (model.rules || []).find((rule) => rule.decls?.[expr] != null);
    return found ? found.decls[expr] : "—";
  }
  const match = (model.rules || []).find((rule) => rule.selector === expr || rule.selector.split(",").some((part) => part.trim() === expr));
  if (!match) return "—";
  const text = Object.entries(match.decls || {}).map(([key, value]) => `${key}: ${value}`).join("; ");
  return text || "—";
}

export function openDataModel(kind, source) {
  if (kind === "json") return jsonModel(source);
  if (kind === "yaml") return yamlModel(source);
  if (kind === "css") return cssModel(source);
  return { kind, units: [], error: "", line: 1, data: null, rules: [] };
}

export function dataWatch(model, line, expression) {
  if (!model) return "—";
  if (model.kind === "css") return cssWatch(model, Number(line) || 1, String(expression || ""));
  const found = readPath(model.data, expression);
  if (!found.ok || typeof found.value === "undefined") return "—";
  return clip(found.value);
}
