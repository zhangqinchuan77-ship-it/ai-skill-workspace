const PY_IMPORTS = ["requests", "httpx", "sqlalchemy", "rich", "pandas", "numpy", "fastapi", "flask", "boto3"];

const ZH_SLUGS = [
  ["订单服务", "order-service"],
  ["支付", "payment"],
  ["物流", "shipping"],
  ["配送", "shipping"],
  ["发货", "shipping"],
  ["授权", "authorize"],
  ["预授权", "authorize"],
  ["扣款", "capture"],
  ["请款", "capture"],
  ["捕获", "capture"],
];

function slugify(value) {
  const raw = String(value || "").trim();
  const known = ZH_SLUGS.find(([zh]) => raw === zh || raw.toLowerCase() === zh);
  if (known) return known[1];
  const slug = raw
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 40);
  if (slug) return slug;
  let hash = 0;
  for (const char of raw) hash = (hash * 33 + char.codePointAt(0)) >>> 0;
  return `skill-${hash.toString(36).slice(0, 6)}`;
}

function titleOf(value) {
  return String(value || "")
    .trim()
    .replace(/^(please\s+)?(write|create|build|make)\s+(?:a|an|the\s+)?/i, "")
    .replace(/^(a|an|the)\s+/i, "")
    .replace(/^(请|帮我)?(写|创建|建立|做|生成)?(一个|一项|一套)/, "")
    .replace(/\s+skill$/i, "")
    .replace(/\s+/g, " ")
    .split(" ")
    .filter(Boolean)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(" ");
}

function splitJobs(text) {
  const source = String(text || "")
    .replace(/\s+and\s+/gi, ", ")
    .replace(/以及|与|和|、/g, ",");
  const parts = [];
  let buf = "";
  let depth = 0;
  for (const char of source) {
    if (char === "(") depth += 1;
    if (char === ")" && depth) depth -= 1;
    if (char === "," && depth === 0) {
      if (buf.trim()) parts.push(buf.trim());
      buf = "";
    } else buf += char;
  }
  if (buf.trim()) parts.push(buf.trim());
  return parts.map(parseJob).filter((job) => job.title && job.slug);
}

function parseJob(token) {
  const match = String(token || "").trim().match(/^(.+?)\s*\(([^)]+)\)$/);
  if (match) {
    const title = titleOf(match[1]);
    return { title, slug: slugify(title), children: splitJobs(match[2]) };
  }
  const title = titleOf(token);
  return { title, slug: slugify(title), children: [] };
}

function englishCoordination(source, requireThat) {
  const direct = requireThat
    ? source.match(/([A-Za-z][\w' -]{1,60}?)\s+that\s+coordinates?\s+(.+)/i)
    : source.match(/([A-Za-z][\w' -]{1,60}?)\s+(?:that\s+)?coordinates?\s+(.+)/i);
  const flipped = source.match(/coordinates?\s+(.+)\s+for\s+(?:the\s+|an\s+|a\s+)?([A-Za-z][\w' -]{1,60})/i);
  const match = direct || flipped;
  if (!match) return null;
  const isFlip = !direct && flipped;
  return { parent: titleOf(isFlip ? match[2] : match[1]), jobs: splitJobs(isFlip ? match[1] : match[2]) };
}

function chineseCoordination(source) {
  if (/父/.test(source) && /子/.test(source)) {
    const pair = source.match(/父(?:技能|级|节点|服务)?\s*[:：]?\s*([^，,。；;子]+?)\s*[，,]?\s*子(?:技能|级|节点|服务)?\s*[:：]?\s*(.+)/)
      || source.match(/子(?:技能|级|节点|服务)?\s*[:：]?\s*([^，,。；;父]+?)\s*[，,]?\s*父(?:技能|级|节点|服务)?\s*[:：]?\s*(.+)/);
    if (pair) {
      const childFirst = pair[0].trim().startsWith("子");
      return { parent: titleOf(childFirst ? pair[2] : pair[1]), jobs: splitJobs(childFirst ? pair[1] : pair[2]) };
    }
  }
  const verb = source.match(/^(.{1,40}?)[，,]\s*(?:协调|调用|负责)\s*(.+)$/)
    || source.match(/^(.{1,40}?)(?:协调|调用|负责)\s*(.+)$/);
  if (!verb) return null;
  return { parent: titleOf(verb[1]), jobs: splitJobs(verb[2]) };
}

function coordination(sentence, requireThat) {
  const source = String(sentence || "").trim().replace(/[。.!！?？\s]+$/g, "");
  if (!source) return null;
  return englishCoordination(source, requireThat) || chineseCoordination(source);
}

function attachSentence(parent, sentence) {
  const found = coordination(sentence, false);
  if (!found || found.jobs.length < 2) return;
  const slug = slugify(found.parent);
  const walk = (node) => {
    if (node.slug === slug || node.title.toLowerCase() === found.parent.toLowerCase()) {
      if (!node.children.length) node.children = found.jobs;
      return true;
    }
    return node.children.some(walk);
  };
  walk(parent);
}

export function parseHierarchy(text) {
  const source = String(text || "").replace(/\s+/g, " ").trim();
  const first = source.split(/(?<=[.。！!？?])/)[0] || source;
  const found = coordination(first, true);
  if (!found?.parent || found.jobs.length < 2) return null;
  const parent = { title: found.parent, slug: slugify(found.parent), children: found.jobs };
  for (const sentence of source.split(/(?<=[.。])/).slice(1)) attachSentence(parent, sentence);
  return parent;
}

function scriptName(slug) {
  return `run_${slug.replace(/-/g, "_")}.py`;
}

function commandFor(dir, slug) {
  return `python3 ${dir}scripts/${scriptName(slug)} --dry-run`;
}

function importsFor(text) {
  const found = PY_IMPORTS.filter((name) => new RegExp(`(?<![A-Za-z0-9_])${name}(?![A-Za-z0-9_])`, "i").test(text));
  return [...new Set(found)];
}

function needsNode(text) {
  return /(?<![A-Za-z0-9_])(npm|node|express|package\.json)(?![A-Za-z0-9_])/i.test(text);
}

function skillDoc(node, dir, calls) {
  const command = commandFor(dir, node.slug);
  const callLines = calls.length
    ? calls.map((call) => `${call.order}. Call ${call.title} with \`${call.command}\`.`)
    : ["1. Run the check command and read the output."];
  const description = calls.length
    ? `Coordinates ${calls.map((call) => call.title).join(" and then ")} for ${node.title}. Runs ${command}. Use when the user asks to run ${node.title}.`
    : `Runs the ${node.title} step with ${command}. Use when the user asks to run ${node.title}.`;
  return `---
name: ${node.slug}
description: ${JSON.stringify(description.slice(0, 1024))}
---

# ${node.title}

Model: Auto

## Job

${node.title}${calls.length ? ` calls ${calls.map((call) => call.title).join(", then ")}.` : " runs its own check."}

## Calls

${callLines.join("\n")}

## Commands

- \`${command}\`

## File layout

- \`SKILL.md\`
- \`scripts/${scriptName(node.slug)}\`
- \`references/${node.slug}.md\`
- \`assets/layout.txt\`
${calls.map((call) => `- \`${call.slug}/\``).join("\n")}
`;
}

function pythonSource(node, imports) {
  const header = imports.length ? `${imports.map((name) => `import ${name}`).join("\n")}\n` : "";
  return `#!/usr/bin/env python3
"""Run the ${node.title} skill."""
import argparse
import sys
${header}

def main():
    parser = argparse.ArgumentParser(description=${JSON.stringify(node.title)})
    parser.add_argument("--dry-run", action="store_true")
    args = parser.parse_args()
    print(${JSON.stringify(node.title)})
    print("dry-run" if args.dry_run else "run")
    return 0


if __name__ == "__main__":
    sys.exit(main())
`;
}

function writeLevel(node, dir, request, files, levels, order) {
  const calls = node.children.map((child, index) => ({
    order: index + 1,
    title: child.title,
    slug: child.slug,
    command: commandFor(`${dir}${child.slug}/`, child.slug),
  }));
  const script = `scripts/${scriptName(node.slug)}`;
  files[`${dir}SKILL.md`] = skillDoc(node, dir, calls);
  files[`${dir}${script}`] = pythonSource(node, importsFor(request));
  files[`${dir}references/${node.slug}.md`] = `# ${node.title}\n\nJob: ${node.title}.\n`;
  files[`${dir}assets/layout.txt`] = `${node.slug}/\n  SKILL.md\n  ${script}\n  references/${node.slug}.md\n  assets/layout.txt\n`;
  if (needsNode(request) && dir.split("/").filter(Boolean).length === 1) {
    files[`${dir}package.json`] = `${JSON.stringify({ name: node.slug, private: true, scripts: { check: commandFor(dir, node.slug) } }, null, 2)}\n`;
  }
  levels.push({
    title: node.title,
    slug: node.slug,
    depth: dir.split("/").filter(Boolean).length,
    job: calls.length ? `Call ${calls.map((call) => call.title).join(", then ")}.` : `Run ${node.title}.`,
    path: `${dir}SKILL.md`,
    calls: calls.map((call) => call.title),
  });
  order.push(node.title);
  for (const child of node.children) writeLevel(child, `${dir}${child.slug}/`, request, files, levels, order);
}

function chartKind(text) {
  if (/\bpie\b|proportion|share of|占比|饼图/i.test(text)) return "pie";
  if (/\bline\b|trend|over time|折线/i.test(text)) return "line";
  return "bar";
}

function buildCharts(parent, levels, files) {
  const nodes = levels.map((level) => ({ id: level.path, label: level.title, depth: level.depth, path: level.path }));
  const edges = [];
  const walk = (node, dir) => {
    node.children.forEach((child, index) => {
      const childPath = `${dir}${child.slug}/SKILL.md`;
      edges.push({
        from: `${dir}SKILL.md`,
        to: childPath,
        title: child.title,
        step: index + 1,
        label: `${index + 1}. ${child.title}`,
      });
      walk(child, `${dir}${child.slug}/`);
    });
  };
  walk(parent, `${parent.slug}/`);
  const points = levels.map((level) => ({
    label: level.title,
    value: Object.keys(files).filter((path) => path.startsWith(level.path.slice(0, -"SKILL.md".length))).length,
  }));
  return {
    flow: { nodes, edges },
    architecture: { nodes, edges },
    data: { kind: chartKind(parent.request || ""), title: "Files at each level", points },
    sequence: {
      actors: levels.filter((level) => level.depth <= 2).map((level) => level.title),
      messages: edges.map((edge) => ({ from: nodes.find((node) => node.id === edge.from)?.label, to: edge.title, text: "call" })),
    },
    dependencies: { nodes, edges },
    stats: {
      points: [
        { label: "Levels", value: levels.length },
        { label: "Files", value: Object.keys(files).length },
        { label: "Calls", value: edges.length },
      ],
    },
  };
}

export function buildHierarchy(text) {
  const parent = parseHierarchy(text);
  if (!parent) return null;
  parent.request = text;
  const files = {};
  const levels = [];
  const order = [];
  writeLevel(parent, `${parent.slug}/`, text, files, levels, order);
  const callOrder = parent.children.map((child, index) => `${index + 1}. ${child.title}`);
  const expectedSample = levels.map((level) => `${level.title}\ndry-run`).join("\n");
  const charts = buildCharts(parent, levels, files);
  charts.data.kind = chartKind(text);
  const meta = {
    name: parent.slug,
    type: "custom",
    typeLabel: "custom business",
    model: "auto",
    modelLabel: "Auto",
    lang: "en",
    topic: parent.title,
    goal: String(text || "").slice(0, 240),
    commands: [],
    commandSource: "child skills named in the request",
    checkCommand: commandFor(`${parent.slug}/`, parent.slug),
    databaseOp: null,
    scriptPath: `${parent.slug}/scripts/${scriptName(parent.slug)}`,
    referencePath: `${parent.slug}/references/${parent.slug}.md`,
    assetPath: `${parent.slug}/assets/layout.txt`,
    skillRoot: `${parent.slug}/`,
    hierarchy: true,
    levels,
    callOrder,
    expectedSample,
    charts,
  };
  return { meta, files, parent };
}

export function mentionedLevel(files, text) {
  const lowered = String(text || "").toLowerCase();
  const hits = Object.keys(files || {})
    .filter((path) => path.endsWith("/SKILL.md"))
    .map((path) => {
      const dir = path.slice(0, -"SKILL.md".length);
      const slug = dir.split("/").filter(Boolean).pop();
      const words = slug.split("-").filter((word) => word.length > 2);
      const hit = lowered.includes(slug) || (words.length > 0 && words.every((word) => lowered.includes(word)));
      return { dir, depth: dir.split("/").filter(Boolean).length, hit };
    })
    .filter((item) => item.hit)
    .sort((a, b) => b.depth - a.depth);
  return hits[0]?.dir || "";
}
