import { planTurn } from "./generate.js";

export const EXAMPLES = [
  { id: "order", label: "Order service", text: "An order service that coordinates payment and shipping." },
  { id: "deploy", label: "Deploy skill", text: "Create a deploy skill that reuses npm run build and npm run deploy." },
];

const SUGGESTIONS = [
  { id: "deploy", label: "Deploy", re: /deploy|部署|发布/i, text: "Create a deploy skill that reuses npm run build and npm run deploy." },
  { id: "review", label: "Review", re: /review|审查|(?<![A-Za-z0-9_])lint/i, text: "Create a review skill that runs the repo lint." },
  { id: "test", label: "Test", re: /测试|(?<![A-Za-z0-9_])pytest|(?<![A-Za-z0-9_])tests?/i, text: "Create a test skill that runs pytest -q." },
  { id: "docs", label: "Docs", re: /文档|(?<![A-Za-z0-9_])readme|(?<![A-Za-z0-9_])docs?/i, text: "Create a docs skill that updates the README." },
  { id: "database", label: "Database", re: /数据库|(?<![A-Za-z0-9_])database|(?<![A-Za-z0-9_])sql/i, text: "Create a database skill that creates a users table with a unique email." },
  { id: "git", label: "Git", re: /\bgit\b|\bpull request\b|\bprs?\b/i, text: "Create a git skill that opens a pull request." },
];

export const SHORTCUTS = [
  ["Ctrl+Enter", "send"],
  ["Ctrl+1", "Process"],
  ["Ctrl+2", "Preview"],
  ["Ctrl+3", "Chart"],
  ["Ctrl+B", "focus"],
  ["Ctrl+Z", "undo"],
  ["Ctrl+Shift+Z", "redo"],
];

export function suggestTemplate(text) {
  const source = String(text || "");
  if (source.trim().length < 3) return null;
  return SUGGESTIONS.find((item) => item.re.test(source)) || null;
}

export function packageScripts(files) {
  const names = [];
  for (const [path, text] of Object.entries(files || {})) {
    if (!path.endsWith("package.json")) continue;
    try {
      names.push(...Object.keys(JSON.parse(text).scripts || {}));
    } catch {
      /* unreadable package.json */
    }
  }
  return [...new Set(names)];
}

export function contextNote(files, text) {
  const scripts = packageScripts(files);
  if (!scripts.length) return "Context: no package.json scripts to reuse.";
  const source = String(text || "");
  const named = scripts.filter((name) => new RegExp(`(?:npm run\\s+|\\b)${name}\\b`, "i").test(source));
  const reused = named.length ? named : scripts;
  return `Context: will reuse ${reused.map((name) => `npm run ${name}`).join(", ")}.`;
}

export function frontmatterIssues(markdown) {
  const source = String(markdown || "");
  const fence = source.match(/^---\r?\n([\s\S]*?)\r?\n---/);
  if (!fence) return ["name", "description"];
  const missing = [];
  if (!/^name:\s*\S+/m.test(fence[1])) missing.push("name");
  if (!/^description:\s*\S+/m.test(fence[1])) missing.push("description");
  return missing;
}

export function previewNotes(typeLabel) {
  const type = String(typeLabel || "skill").toLowerCase();
  return {
    risk: `Risk: a failed ${type} step is described here and is not sent to a live host.`,
    missing: "Missing step: no rollback is written after the failing step.",
  };
}

export function skillDescription(markdown) {
  const source = String(markdown || "");
  const fence = source.match(/^---\r?\n([\s\S]*?)\r?\n---/);
  let description = "";
  if (fence) {
    const line = fence[1].match(/^description:\s*(.*)$/m);
    if (line) {
      const raw = line[1].trim();
      try {
        description = JSON.parse(raw);
      } catch {
        description = raw.replace(/^["']|["']$/g, "");
      }
    }
  }
  const model = source.match(/^Model:.*$/m)?.[0] || "";
  return [description, model].filter(Boolean).join("\n");
}

function skillDirs(paths) {
  return paths.filter((path) => path.endsWith("SKILL.md")).map((path) => path.slice(0, -"SKILL.md".length));
}

export function parallelLanes(write) {
  const items = write || [];
  const dirs = new Set(skillDirs(items.map((item) => item.path)));
  const groups = new Map();
  for (const dir of dirs) {
    const parts = dir.split("/").filter(Boolean);
    if (parts.length < 2) continue;
    const parent = `${parts.slice(0, -1).join("/")}/`;
    if (!dirs.has(parent)) continue;
    const list = groups.get(parent) || [];
    list.push(dir);
    groups.set(parent, list);
  }
  const lanes = [];
  for (const kids of groups.values()) {
    if (kids.length < 2) continue;
    for (const dir of kids) {
      lanes.push({
        id: dir,
        label: dir.split("/").filter(Boolean).pop(),
        prefix: dir,
        files: items.filter((item) => item.path.startsWith(dir)),
      });
    }
  }
  if (lanes.length < 2) return { serial: items, parallel: [] };
  const prefixes = lanes.map((lane) => lane.prefix);
  return {
    serial: items.filter((item) => !prefixes.some((prefix) => item.path.startsWith(prefix))),
    parallel: lanes.filter((lane) => lane.files.length),
  };
}

export function unwritten(write, files) {
  return (write || []).filter((item) => {
    if (item.delete) return Object.prototype.hasOwnProperty.call(files || {}, item.path);
    return (files || {})[item.path] !== item.content;
  });
}

function callBlock(markdown) {
  const source = String(markdown || "");
  const match = source.match(/## Calls\n\n([\s\S]*?)(?=\n## |\s*$)/);
  if (!match) return [];
  return match[1].split("\n").map((line) => line.trim()).filter((line) => /^\d+\.\s+/.test(line));
}

function setCalls(markdown, lines) {
  const numbered = (lines.length ? lines : ["Run the check command and read the output."]).map((line, index) => `${index + 1}. ${line.replace(/^\d+\.\s+/, "")}`);
  const block = `## Calls\n\n${numbered.join("\n")}\n`;
  if (/## Calls\n\n/.test(markdown)) return markdown.replace(/## Calls\n\n[\s\S]*?(?=\n## |\s*$)/, block);
  return `${markdown.trimEnd()}\n\n${block}`;
}

function heading(markdown, fallback) {
  return String(markdown || "").match(/^#\s+(.+)$/m)?.[1]?.trim() || fallback;
}

export function reparentSkill(files, charts, childSkillPath, newParentSkillPath) {
  if (!childSkillPath || !newParentSkillPath || childSkillPath === newParentSkillPath) return null;
  if (!String(childSkillPath).endsWith("SKILL.md") || !String(newParentSkillPath).endsWith("SKILL.md")) return null;
  const childDir = childSkillPath.slice(0, -"SKILL.md".length);
  const parentDir = newParentSkillPath.slice(0, -"SKILL.md".length);
  if (!childDir || parentDir.startsWith(childDir) || childDir.startsWith(parentDir) && childDir.slice(parentDir.length).split("/").filter(Boolean).length === 1) return null;
  const slug = childDir.split("/").filter(Boolean).pop();
  const destDir = `${parentDir}${slug}/`;
  if (destDir === childDir || parentDir.startsWith(childDir)) return null;
  const next = {};
  for (const [path, text] of Object.entries(files || {})) {
    if (path.startsWith(childDir)) next[`${destDir}${path.slice(childDir.length)}`] = text;
    else next[path] = text;
  }
  const title = heading(files[childSkillPath], slug);
  const oldParent = `${childDir.split("/").filter(Boolean).slice(0, -1).join("/")}/SKILL.md`;
  if (next[oldParent]) {
    const kept = callBlock(next[oldParent]).filter((line) => !line.includes(title) && !line.includes(`\`${slug}/`) && !line.includes(`/${slug}/`));
    next[oldParent] = setCalls(next[oldParent], kept);
  }
  if (next[newParentSkillPath]) {
    const kept = callBlock(next[newParentSkillPath]).filter((line) => !/Run the check command/.test(line));
    kept.push(`Call ${title} with \`${slug}/\`.`);
    next[newParentSkillPath] = setCalls(next[newParentSkillPath], kept);
  }
  const from = childSkillPath;
  const to = `${destDir}SKILL.md`;
  const mapPath = (path) => (path === from ? to : String(path).startsWith(childDir) ? `${destDir}${path.slice(childDir.length)}` : path);
  let nextCharts = charts;
  if (charts?.flow) {
    const nodes = (charts.flow.nodes || []).map((node) => {
      const path = mapPath(node.path || node.id);
      return { ...node, id: path, path, depth: path.split("/").filter(Boolean).length - 1 };
    });
    const edges = (charts.flow.edges || []).map((edge) => {
      if (edge.to === from) {
        return { ...edge, from: newParentSkillPath, to, step: callBlock(next[newParentSkillPath]).length, label: `${callBlock(next[newParentSkillPath]).length}. ${title}` };
      }
      return { ...edge, from: mapPath(edge.from), to: mapPath(edge.to) };
    });
    nextCharts = { ...charts, flow: { ...charts.flow, nodes, edges }, dependencies: charts.dependencies ? { ...charts.dependencies, nodes, edges } : charts.dependencies };
  }
  return { files: next, charts: nextCharts, focus: to, child: title, parent: heading(files[newParentSkillPath], parentDir) };
}

export function compareDescriptions(text, modelA, modelB) {
  const project = { name: "compare", origin: "starter", files: {}, meta: null };
  const run = (model) => planTurn({
    text,
    model: model.style,
    modelLabel: model.label,
    interaction: "agent",
    project,
  });
  const column = (model) => {
    const plan = run(model);
    const path = Object.keys(plan.files).find((item) => item.endsWith("SKILL.md")) || "";
    return { model: model.label, description: skillDescription(plan.files[path] || "") };
  };
  return { left: column(modelA), right: column(modelB) };
}
