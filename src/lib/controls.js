import { detectPythonDeps, planTurn, starterMeta } from "./generate.js";

export const TEMPLATES = [
  { id: "deploy", label: "Deploy", text: "Create a deploy skill that reuses npm run build and npm run deploy." },
  { id: "review", label: "Review", text: "Create a review skill that runs the repo lint." },
  { id: "test", label: "Test", text: "Create a test skill that runs pytest -q." },
  { id: "docs", label: "Docs", text: "Create a docs skill that updates the README." },
  { id: "database", label: "Database", text: "Create a database skill that creates a users table with a unique email." },
];

const BATCH_KINDS = [
  { id: "deploy", re: /部署|发布|(?<![A-Za-z0-9_])deploy/i, text: TEMPLATES[0].text },
  { id: "review", re: /审查|(?<![A-Za-z0-9_])review|(?<![A-Za-z0-9_])lint/i, text: TEMPLATES[1].text },
  { id: "test", re: /测试|(?<![A-Za-z0-9_])pytest|(?<![A-Za-z0-9_])tests?/i, text: TEMPLATES[2].text },
  { id: "docs", re: /文档|(?<![A-Za-z0-9_])readme|(?<![A-Za-z0-9_])docs?/i, text: TEMPLATES[3].text },
  { id: "database", re: /数据库|(?<![A-Za-z0-9_])database|(?<![A-Za-z0-9_])sql/i, text: TEMPLATES[4].text },
];

export function parseBatch(text) {
  const source = String(text || "");
  const named = BATCH_KINDS.filter((kind) => kind.re.test(source));
  const bulk = /批量/.test(source);
  if (bulk && named.length === 0) return BATCH_KINDS.map(({ id, text: line }) => ({ id, text: line }));
  if (named.length >= 2 || (bulk && named.length >= 1)) return named.map(({ id, text: line }) => ({ id, text: line }));
  return null;
}

export function buildBatch(items, project, modelInfo) {
  const files = {};
  const write = [];
  let check = "";
  for (const item of items) {
    const plan = planTurn({
      text: item.text,
      model: modelInfo.style,
      modelLabel: modelInfo.label,
      interaction: "agent",
      project: { name: item.id, origin: "starter", files: {}, meta: starterMeta() },
    });
    if (!check && plan.meta?.checkCommand) check = plan.meta.checkCommand.replace(/^python3 /, `python3 ${item.id}/`);
    for (const [path, content] of Object.entries(plan.files)) {
      const full = `${item.id}/${path}`;
      files[full] = content;
      write.push({ path: full, content });
    }
  }
  return {
    mode: "create",
    projectName: items.map((item) => item.id).join("-"),
    origin: "generated",
    files,
    write,
    preview: {
      typeLabel: "batch",
      modelLabel: modelInfo.label,
      flow: items.map((item) => `Write the ${item.id} skill at ${item.id}/`),
      expected: items.map((item) => `${item.id} dry-run exits 0`),
      tests: ["Each skill is its own tree root."],
      fileList: [],
      python: detectPythonDeps(files),
      databaseOp: null,
    },
    meta: {
      ...(project?.meta || {}),
      name: items.map((item) => item.id).join("-"),
      typeLabel: "batch",
      checkCommand: check,
      lang: "en",
    },
    focus: write.find((item) => item.path.endsWith("/SKILL.md"))?.path || write[0]?.path || "",
    assistant: `Wrote ${items.map((item) => item.id).join(", ")} as separate roots.`,
    startNote: `Writing ${items.map((item) => item.id).join(", ")}…`,
    interaction: "agent",
  };
}

export function diffLines(before, after) {
  const a = String(before ?? "").replace(/\r\n/g, "\n").split("\n");
  const b = String(after ?? "").replace(/\r\n/g, "\n").split("\n");
  const n = a.length;
  const m = b.length;
  const dp = Array.from({ length: n + 1 }, () => new Uint32Array(m + 1));
  for (let i = n - 1; i >= 0; i -= 1) {
    for (let j = m - 1; j >= 0; j -= 1) {
      dp[i][j] = a[i] === b[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
    }
  }
  const rows = [];
  let i = 0;
  let j = 0;
  while (i < n && j < m) {
    if (a[i] === b[j]) {
      rows.push({ kind: "same", text: a[i] });
      i += 1;
      j += 1;
    } else if (dp[i + 1][j] >= dp[i][j + 1]) {
      rows.push({ kind: "del", text: a[i] });
      i += 1;
    } else {
      rows.push({ kind: "add", text: b[j] });
      j += 1;
    }
  }
  while (i < n) rows.push({ kind: "del", text: a[i++] });
  while (j < m) rows.push({ kind: "add", text: b[j++] });
  return rows;
}

export function sideColumns(rows) {
  const left = [];
  const right = [];
  let index = 0;
  while (index < rows.length) {
    if (rows[index].kind === "same") {
      left.push(rows[index]);
      right.push(rows[index]);
      index += 1;
      continue;
    }
    const dels = [];
    const adds = [];
    while (index < rows.length && rows[index].kind === "del") dels.push(rows[index++]);
    while (index < rows.length && rows[index].kind === "add") adds.push(rows[index++]);
    const count = Math.max(dels.length, adds.length, 1);
    for (let slot = 0; slot < count; slot += 1) {
      left.push(dels[slot] || { kind: "pad", text: "" });
      right.push(adds[slot] || { kind: "pad", text: "" });
    }
  }
  return { left, right };
}

export function failurePreview({ checkCommand, flow } = {}) {
  const step = checkCommand || flow?.[0] || "the check command";
  return {
    step,
    rollback: "Stop the later steps. Leave files unchanged and return to the previous version.",
    error: `${step}\nerror: step failed\nexit 1`,
  };
}

export function envConfig(env) {
  const table = {
    dev: { host: "dev.internal", flags: "--env=dev --dry-run" },
    staging: { host: "staging.internal", flags: "--env=staging" },
    prod: { host: "prod.internal", flags: "--env=prod" },
  };
  return table[env] || table.dev;
}

export function writeEnvironment(markdown, env, config) {
  const body = `Host: ${config.host}\nFlags: \`${config.flags}\``;
  const heading = "## Environment";
  const source = String(markdown || "");
  if (source.includes(heading)) return source.replace(/## Environment\n[\s\S]*?(?=\n## |$)/, `${heading}\n\n${body}\n`);
  return `${source.trimEnd()}\n\n${heading}\n\n${body}\n`;
}

export function isDatabaseWrite(text) {
  return /create table|insert into|update |delete from|drop table|alter table|建表|插入|删除表|写入/i.test(String(text || ""));
}

export function isProdDeploy(env, command) {
  return env === "prod" && /deploy/i.test(String(command || ""));
}

export function advanceConfirm(pending) {
  if (!pending) return { pending: null, commit: false };
  if (pending.step < 2) return { pending: { ...pending, step: pending.step + 1 }, commit: false };
  return { pending: null, commit: true };
}

export function importedSkill(text) {
  const source = String(text || "").replace(/^\uFEFF/, "").trim();
  if (!source) return null;
  const name = (source.match(/^name:\s*([A-Za-z0-9_-]+)/m) || [])[1] || "imported";
  return { path: `${name}/SKILL.md`, content: `${source}\n` };
}

function crc32(bytes) {
  let crc = ~0;
  for (const byte of bytes) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit += 1) crc = (crc >>> 1) ^ (0xedb88320 & -(crc & 1));
  }
  return ~crc >>> 0;
}

export function zipFiles(files) {
  const encoder = new TextEncoder();
  const entries = Object.keys(files || {})
    .sort()
    .map((name) => {
      const data = encoder.encode(String(files[name] ?? ""));
      return { name: encoder.encode(name), data, crc: crc32(data) };
    });
  let size = 22;
  for (const entry of entries) size += 30 + entry.name.length + entry.data.length + 46 + entry.name.length;
  const out = new Uint8Array(size);
  const view = new DataView(out.buffer);
  let offset = 0;
  const central = [];
  for (const entry of entries) {
    const local = offset;
    view.setUint32(offset, 0x04034b50, true);
    offset += 4;
    view.setUint16(offset, 20, true);
    offset += 2;
    view.setUint16(offset, 0, true);
    offset += 2;
    view.setUint16(offset, 0, true);
    offset += 2;
    view.setUint16(offset, 0, true);
    offset += 2;
    view.setUint16(offset, 0, true);
    offset += 2;
    view.setUint32(offset, entry.crc, true);
    offset += 4;
    view.setUint32(offset, entry.data.length, true);
    offset += 4;
    view.setUint32(offset, entry.data.length, true);
    offset += 4;
    view.setUint16(offset, entry.name.length, true);
    offset += 2;
    view.setUint16(offset, 0, true);
    offset += 2;
    out.set(entry.name, offset);
    offset += entry.name.length;
    out.set(entry.data, offset);
    offset += entry.data.length;
    central.push({ entry, local });
  }
  const centralStart = offset;
  for (const item of central) {
    view.setUint32(offset, 0x02014b50, true);
    offset += 4;
    view.setUint16(offset, 20, true);
    offset += 2;
    view.setUint16(offset, 20, true);
    offset += 2;
    view.setUint16(offset, 0, true);
    offset += 2;
    view.setUint16(offset, 0, true);
    offset += 2;
    view.setUint16(offset, 0, true);
    offset += 2;
    view.setUint16(offset, 0, true);
    offset += 2;
    view.setUint32(offset, item.entry.crc, true);
    offset += 4;
    view.setUint32(offset, item.entry.data.length, true);
    offset += 4;
    view.setUint32(offset, item.entry.data.length, true);
    offset += 4;
    view.setUint16(offset, item.entry.name.length, true);
    offset += 2;
    view.setUint16(offset, 0, true);
    offset += 2;
    view.setUint16(offset, 0, true);
    offset += 2;
    view.setUint16(offset, 0, true);
    offset += 2;
    view.setUint16(offset, 0, true);
    offset += 2;
    view.setUint32(offset, 0, true);
    offset += 4;
    view.setUint32(offset, item.local, true);
    offset += 4;
    out.set(item.entry.name, offset);
    offset += item.entry.name.length;
  }
  const centralSize = offset - centralStart;
  view.setUint32(offset, 0x06054b50, true);
  offset += 4;
  view.setUint16(offset, 0, true);
  offset += 2;
  view.setUint16(offset, 0, true);
  offset += 2;
  view.setUint16(offset, entries.length, true);
  offset += 2;
  view.setUint16(offset, entries.length, true);
  offset += 2;
  view.setUint32(offset, centralSize, true);
  offset += 4;
  view.setUint32(offset, centralStart, true);
  offset += 4;
  view.setUint16(offset, 0, true);
  return out.slice(0, offset + 2);
}
