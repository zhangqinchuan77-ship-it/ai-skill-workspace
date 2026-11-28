/**
 * Client-side skill writer. Keyword weights match
 * cursor/skills/skill-studio/scripts/classify_request.py.
 */

import { clientCommand, normalizeDialect, renderOrm, renderSql, withTarget } from "./dialects.js";
import { applyVectorStore } from "./vectors.js";
import { buildHierarchy, mentionedLevel } from "./hierarchy.js";

export const MODELS = [
  { id: "auto", label: "Auto" },
  { id: "composer", label: "Composer" },
  { id: "gpt", label: "GPT" },
  { id: "claude", label: "Claude" },
  { id: "grok", label: "Grok" },
];

export const INTERACTION_MODES = [
  { id: "agent", label: "Agent" },
  { id: "plan", label: "Plan" },
  { id: "ask", label: "Ask" },
];

const TYPE_RULES = [
  {
    id: "database",
    labelZh: "数据库",
    labelEn: "database",
    rules: [
      ["数据库", 5],
      ["迁移", 4],
      ["建表", 4],
      ["改表", 4],
      ["唯一索引", 3],
      ["(?<![A-Za-z0-9_])migrations?(?![A-Za-z0-9_])", 4],
      ["(?<![A-Za-z0-9_])alembic(?![A-Za-z0-9_])", 4],
      ["(?<![A-Za-z0-9_])sqlalchemy(?![A-Za-z0-9_])", 4],
      ["(?<![A-Za-z0-9_])orm(?![A-Za-z0-9_])", 3],
      ["(?<![A-Za-z0-9_])sql(?![A-Za-z0-9_])", 3],
      ["postgres|mysql|sqlite", 2],
      ["create table", 4],
      ["alter table", 4],
    ],
  },
  {
    id: "git",
    labelZh: "Git/PR",
    labelEn: "git/PR",
    rules: [
      ["pull request", 4],
      ["合并请求", 4],
      ["(?<![A-Za-z0-9_])pr(?![A-Za-z0-9_])", 3],
      ["(?<![A-Za-z0-9_])git(?![A-Za-z0-9_])", 3],
      ["分支", 2],
      ["(?<![A-Za-z0-9_])commit(?![A-Za-z0-9_])", 2],
    ],
  },
  {
    id: "deploy",
    labelZh: "部署",
    labelEn: "deploy",
    rules: [
      ["部署", 4],
      ["发布", 3],
      ["上线", 3],
      ["回滚", 3],
      ["(?<![A-Za-z0-9_])deploy(?:ment|ing|s)?(?![A-Za-z0-9_])", 4],
      ["rollback", 3],
      ["kubernetes|docker", 2],
    ],
  },
  {
    id: "review",
    labelZh: "审查",
    labelEn: "review",
    rules: [
      ["代码审查", 6],
      ["审查", 5],
      ["(?<![A-Za-z0-9_])review(?![A-Za-z0-9_])", 4],
      ["(?<![A-Za-z0-9_])lint(?![A-Za-z0-9_])", 2],
    ],
  },
  {
    id: "test",
    labelZh: "测试",
    labelEn: "test",
    rules: [
      ["测试", 3],
      ["(?<![A-Za-z0-9_])pytest(?![A-Za-z0-9_])", 4],
      ["(?<![A-Za-z0-9_])vitest(?![A-Za-z0-9_])", 4],
      ["(?<![A-Za-z0-9_])e2e(?![A-Za-z0-9_])", 3],
      ["覆盖率", 2],
      ["(?<![A-Za-z0-9_])tests?(?![A-Za-z0-9_])", 2],
    ],
  },
  {
    id: "docs",
    labelZh: "文档",
    labelEn: "docs",
    rules: [
      ["文档", 4],
      ["说明书", 3],
      ["(?<![A-Za-z0-9_])readme(?![A-Za-z0-9_])", 3],
      ["(?<![A-Za-z0-9_])docs?(?![A-Za-z0-9_])", 3],
      ["changelog", 3],
    ],
  },
];

const PIP_NAMES = {
  yaml: "pyyaml",
  dotenv: "python-dotenv",
  cv2: "opencv-python",
  sklearn: "scikit-learn",
  PIL: "pillow",
  bs4: "beautifulsoup4",
  psycopg2: "psycopg2-binary",
  psycopg: "psycopg[binary]",
  sqlalchemy: "sqlalchemy",
  alembic: "alembic",
  requests: "requests",
  httpx: "httpx",
  rich: "rich",
  click: "click",
  jinja2: "Jinja2",
  pytest: "pytest",
};

const STDLIB = new Set(
  `abc argparse array ast asyncio atexit base64 binascii bisect builtins bz2
   calendar cmath collections concurrent configparser contextlib copy csv
   dataclasses datetime decimal difflib dis email enum errno faulthandler
   filecmp fnmatch fractions functools gc getopt getpass glob gzip hashlib
   heapq hmac html http importlib inspect io ipaddress itertools json
   linecache locale logging lzma math mimetypes multiprocessing numbers
   operator os pathlib pdb pickle pkgutil platform plistlib pprint pty pwd
   py_compile queue quopri random re reprlib runpy secrets select selectors
   shlex shutil signal site socket sqlite3 ssl stat statistics string struct
   subprocess sys sysconfig tarfile tempfile textwrap threading time timeit
   token tokenize tomllib trace traceback types typing unicodedata unittest
   urllib uuid warnings weakref xml zipfile zipimport zlib __future__`.split(
    /\s+/,
  ),
);

const SCRIPT_NAME = {
  deploy: "scripts/deploy_check.py",
  review: "scripts/review_diff.py",
  test: "scripts/run_tests.py",
  docs: "scripts/list_docs.py",
  git: "scripts/pr_prep.py",
  database: "scripts/apply_migration.py",
  custom: "scripts/run_task.py",
};

const REFERENCE_NAME = {
  deploy: "references/deploy-checklist.md",
  review: "references/review-checklist.md",
  test: "references/test-matrix.md",
  docs: "references/docs-template.md",
  git: "references/pr-body.md",
  database: "references/migration-checklist.md",
  custom: "references/workflow.md",
};

const STOP_WORDS = new Set(
  `the and for with skill that this from into your repo existing npm run
   create write when user asks using then build test deploy lint pytest docs
   readme python java script command commands`.split(/\s+/),
);

function countPattern(pattern, text) {
  return [...text.matchAll(new RegExp(pattern, "gi"))].length;
}

export function classifyRequest(text) {
  const source = String(text || "");
  let best = null;
  let bestScore = 0;
  const scores = {};
  for (const type of TYPE_RULES) {
    let score = 0;
    for (const [pattern, weight] of type.rules) {
      score += countPattern(pattern, source) * weight;
    }
    scores[type.id] = score;
    if (!best || score > bestScore) {
      best = type;
      bestScore = score;
    }
  }
  if (!best || bestScore === 0) {
    return {
      id: "custom",
      labelZh: "自定义业务",
      labelEn: "custom business",
      score: 0,
      scores,
    };
  }
  return { id: best.id, labelZh: best.labelZh, labelEn: best.labelEn, score: bestScore, scores };
}

export function extractCommands(text) {
  const re =
    /npm run [\w:-]+|npm test|pnpm run [\w:-]+|pnpm test|yarn [\w:-]+|pytest(?:\s+-q)?|vitest run|npx tsc --noEmit|ruff check|alembic upgrade head|gh pr create|git status|git diff|make (?!a\b|the\b|sure\b|it\b)[\w:-]+/g;
  const out = [];
  for (const match of String(text || "").matchAll(re)) {
    const command = match[0].replace(/\s+/g, " ").trim();
    if (!out.includes(command)) out.push(command);
  }
  return out;
}

export function orderedPaths(paths) {
  const rank = (p) => {
    if (p === "SKILL.md") return 0;
    if (p.endsWith(".sql")) return 1;
    if (p.startsWith("scripts/")) return 2;
    if (p.startsWith("references/")) return 3;
    if (p.startsWith("assets/")) return 4;
    if (p === "package.json") return 5;
    return 6;
  };
  return [...paths].sort((a, b) => rank(a) - rank(b) || a.localeCompare(b));
}

export function detectPythonDeps(files) {
  const local = new Set();
  for (const path of Object.keys(files || {})) {
    if (path.endsWith(".py")) local.add(path.split("/").pop().replace(/\.py$/, ""));
  }
  const found = new Set();
  const importRe = /^\s*(?:import|from)\s+([A-Za-z_][\w.]*)/gm;
  for (const [path, content] of Object.entries(files || {})) {
    if (!path.endsWith(".py") || content == null) continue;
    for (const match of String(content).matchAll(importRe)) {
      const top = match[1].split(".")[0];
      if (STDLIB.has(top) || local.has(top)) continue;
      found.add(PIP_NAMES[top] || top);
    }
  }
  const packages = [...found].sort();
  return {
    packages,
    command: packages.length ? `pip install ${packages.join(" ")}` : "",
    note: packages.length
      ? "pip cannot run in the browser. Run the command above in the skill directory. Keep the package list and the command when the network is unavailable."
      : "No third-party Python dependencies detected. No pip install is needed.",
  };
}

export function wantsNewSkill(text, origin) {
  if (/重新创建|从头/.test(text)) return true;
  const create =
    /写一个|写个|创建一个|新建一个|生成一个|生成技能|做一个|做个|来一个|帮我写|帮我做|(?<![A-Za-z])create(?![A-Za-z])|build a skill|new skill/i.test(
      text,
    );
  const revise = /修改|改成|改为|换成|加上|添加|新增|更新|删除|去掉|移除|补充|继续|再把|调整/.test(text);
  if (create && !revise) return true;
  if (revise) return false;
  return origin !== "generated";
}

export function starterMeta() {
  return {
    name: "skill-studio",
    type: "custom",
    typeLabel: "自定义业务",
    model: "auto",
    modelLabel: "Auto",
    lang: "zh",
    topic: "skill studio",
    goal: "示例项目 skill-studio",
    commands: ["npm test"],
    commandSource: "当前 package.json 里已有的 test 脚本",
    checkCommand: 'python3 scripts/classify_request.py "deploy the api"',
    databaseOp: null,
    scriptPath: "scripts/classify_request.py",
    referencePath: "references/type-notes.md",
    assetPath: "assets/file-layout.txt",
  };
}

export function starterPreview(paths) {
  return {
    typeLabel: "Custom",
    modelLabel: "Auto",
    flow: [
      "The skill-studio example project is open.",
      "scripts/classify_request.py classifies a request as deploy, review, test, docs, git/PR, database, or custom business.",
      "A skill is written one file at a time: SKILL.md, scripts, references, assets, then package.json only when npm scripts or Node dependencies are needed.",
    ],
    expected: [
      "classify_request.py reports type deploy for a deploy description.",
      "detect_python_deps.py reports an empty packages list for a stdlib-only script.",
    ],
    tests: [
      'python3 cursor/skills/skill-studio/scripts/classify_request.py "deploy the api with npm run deploy"',
      "Open a file in the explorer to read it. Switch to Edit and the change shows in the editor.",
    ],
    databaseOp: null,
    python: detectPythonDeps({}),
    fileList: orderedPaths(paths),
  };
}

function langOf(text) {
  const cjk = (String(text).match(/[\u4e00-\u9fff]/g) || []).length;
  return cjk >= 2 ? "zh" : "en";
}

function modelMeta(model, label) {
  const found = MODELS.find((item) => item.id === model) || MODELS[0];
  const name = String(label || "").trim();
  return name && name !== found.label ? { ...found, label: name } : found;
}

function readPkg(text) {
  if (!text) return { scripts: {}, deps: {} };
  try {
    const parsed = JSON.parse(text);
    return {
      scripts: parsed.scripts || {},
      deps: { ...(parsed.dependencies || {}), ...(parsed.devDependencies || {}) },
    };
  } catch {
    return { scripts: {}, deps: {} };
  }
}

function chooseCommands(type, text, packageText) {
  const extracted = extractCommands(text);
  if (extracted.length) {
    return { commands: extracted, source: langOf(text) === "en" ? "commands named in the request" : "描述里点名的命令" };
  }
  const pkg = readPkg(packageText);
  const has = (name) => Object.prototype.hasOwnProperty.call(pkg.scripts, name);
  const picked = [];
  if (type === "deploy") {
    if (has("build")) picked.push("npm run build");
    if (has("deploy")) picked.push("npm run deploy");
  } else if (type === "test" && has("test")) {
    picked.push("npm test");
  } else if (type === "review") {
    if (has("lint")) picked.push("npm run lint");
    else if (pkg.deps.typescript) picked.push("npx tsc --noEmit");
  } else if (type === "database" && has("db:migrate")) {
    picked.push("npm run db:migrate");
  }
  if (picked.length) {
    return {
      commands: picked,
      source: langOf(text) === "en" ? "scripts already in package.json" : "当前 package.json 里已有的脚本",
    };
  }
  const zh = langOf(text) !== "en";
  if (type === "deploy") {
    return {
      commands: ["npm run build"],
      source: zh
        ? "描述未点名命令，package.json 也没有 deploy。沿用惯例命令 npm run build，不新造 deploy 入口"
        : "No command was named and package.json has no deploy script. Reuse the conventional npm run build and do not invent a deploy entrypoint",
    };
  }
  if (type === "review") {
    return {
      commands: ["npm run lint"],
      source: zh ? "未发现 lint 脚本。沿用惯例命令 npm run lint" : "No lint script found. Use the conventional npm run lint",
    };
  }
  if (type === "test") {
    return {
      commands: ["npm test"],
      source: zh ? "未发现 test 脚本。沿用惯例命令 npm test" : "No test script found. Use the conventional npm test",
    };
  }
  if (type === "git") {
    const commands = ["git status", "git diff"];
    if (/打开|创建/.test(text) && /pr|pull request|合并请求/i.test(text)) commands.push("gh pr create");
    return {
      commands,
      source: zh ? "沿用惯例的 git 命令。只有请求明确要开 PR 时才包含 gh pr create" : "Conventional git commands. gh pr create is included only when the request asks to open a PR",
    };
  }
  if (type === "database") {
    return {
      commands: [],
      source: zh
        ? "未点名命令。先 dry-run。真正执行时用已有的 alembic upgrade head，否则用 psql 跑 SQL 文件，不新造迁移入口"
        : "No command was named. Dry-run first. Apply with alembic upgrade head when Alembic exists, otherwise psql on the SQL file",
    };
  }
  if (type === "docs") {
    return {
      commands: [],
      source: zh ? "文档技能只列出 Markdown，不新造文档命令" : "The docs skill lists markdown and does not invent a docs command",
    };
  }
  return {
    commands: [],
    source: zh ? "请求没有点名命令，脚本只打印目标，不新造入口" : "The request names no command. The script prints the goal and does not invent an entrypoint",
  };
}

function topicOf(text, type, table) {
  const match = String(text).match(/为([^，。\n]{2,18}?)(?:写|做|创建|生成|准备)/);
  if (match) return match[1].trim();
  if (type === "database" && table) return `${table} 表`;
  return "";
}

function slugFrom(text, type) {
  const entities = [
    [/订单/, "orders"],
    [/用户/, "users"],
    [/支付/, "payments"],
    [/库存/, "inventory"],
    [/商品/, "products"],
    [/发票/, "invoices"],
    [/退款/, "refunds"],
    [/客服/, "support"],
    [/工单/, "tickets"],
    [/日报/, "digest"],
  ];
  const bits = [];
  for (const [re, name] of entities) {
    if (re.test(text) && !bits.includes(name)) bits.push(name);
  }
  for (const word of String(text).toLowerCase().match(/[a-z][a-z0-9]+/g) || []) {
    if (STOP_WORDS.has(word) || word.length < 3 || bits.includes(word)) continue;
    bits.push(word);
    if (bits.length >= 3) break;
  }
  const typeBit = type === "git" ? "git" : type;
  if (!bits.includes(typeBit)) bits.push(typeBit);
  let name = `skill-${bits.slice(0, 3).join("-")}`
    .replace(/[^a-z0-9-]/g, "")
    .replace(/--+/g, "-")
    .replace(/^-|-$/g, "");
  if (name.length > 64) name = name.slice(0, 64).replace(/-$/, "");
  return name || "skill-custom";
}

function ident(raw, fallback) {
  const value = String(raw || "").toLowerCase().replace(/[^a-z0-9_]/g, "");
  return /^[a-z_][a-z0-9_]*$/.test(value) ? value : fallback;
}

function tableName(text) {
  let match = String(text).match(/(?:表|table)\s*[`"']?([A-Za-z_][A-Za-z0-9_]*)/i);
  if (match) return ident(match[1], "records");
  match = String(text).match(/([A-Za-z_][A-Za-z0-9_]*)\s*表/);
  if (match) return ident(match[1], "records");
  const zh = [
    [/用户/, "users"],
    [/订单/, "orders"],
    [/商品/, "products"],
    [/支付/, "payments"],
    [/库存/, "inventory"],
    [/发票/, "invoices"],
  ];
  for (const [re, name] of zh) if (re.test(text)) return name;
  return "records";
}

function dbAction(text) {
  if (/drop table|删除表|删表/i.test(text)) return "drop";
  if (/建表|创建表|create table|创建\s*[a-z_]*\s*表/i.test(text)) return "create";
  if (/加一列|加列|添加字段|新增字段|alter table|add column/i.test(text)) return "alter";
  if (/插入|seed|填充/i.test(text)) return "seed";
  if (/索引|index/i.test(text)) return "index";
  return "create";
}

function columnSpecs(text) {
  const unique = /唯一|unique/i.test(text);
  const cols = [];
  if (/email|邮箱/i.test(text)) cols.push({ name: "email", sql: "text", unique });
  if (/昵称|nickname/i.test(text)) cols.push({ name: "nickname", sql: "text", unique: false });
  if (/状态|status/i.test(text)) cols.push({ name: "status", sql: "text", unique: false });
  if (/金额|amount_cents|amount|total/i.test(text)) cols.push({ name: "amount_cents", sql: "bigint", unique: false });
  if (!cols.length) cols.push({ name: "label", sql: "text", unique: false });
  return cols;
}

function alterColumn(text, table) {
  const match = String(text).match(/(?:加一列|添加字段|新增字段|add column)\s*[`"']?([A-Za-z_][A-Za-z0-9_]*)/i);
  let name = match ? ident(match[1], "") : "";
  if (!name) {
    if (/昵称|nickname/i.test(text)) name = "nickname";
    else if (/email|邮箱/i.test(text)) name = "email";
    else if (/状态|status/i.test(text)) name = "status";
    else name = "extra";
  }
  const sql = /金额|amount/i.test(text) ? "bigint" : "text";
  return { name, sql, unique: false, constraint: `${table}_${name}_key` };
}

function operationSentence(spec) {
  const zh = spec.lang !== "en";
  if (spec.action === "drop") {
    return zh
      ? `数据库操作：DROP TABLE ${spec.table}。这会删除该表及其中的数据。`
      : `Database operation: DROP TABLE ${spec.table}. This removes the table and its rows.`;
  }
  if (spec.action === "seed") {
    return zh
      ? `数据库操作：向 ${spec.table} 插入一行示例数据。不建表，不删除已有行。`
      : `Database operation: INSERT one sample row into ${spec.table}. Does not create the table or delete rows.`;
  }
  if (spec.action === "alter") {
    const col = spec.alter;
    return zh
      ? `数据库操作：ALTER TABLE ${spec.table} ADD COLUMN ${col.name} ${col.sql}。不删除已有列。`
      : `Database operation: ALTER TABLE ${spec.table} ADD COLUMN ${col.name} ${col.sql}. Does not drop existing columns.`;
  }
  if (spec.action === "index") {
    const col = spec.indexCol;
    const kind = col.unique ? "CREATE UNIQUE INDEX" : "CREATE INDEX";
    return zh
      ? `数据库操作：${kind} ${col.constraint} ON ${spec.table} (${col.name})。不改其他列。`
      : `Database operation: ${kind} ${col.constraint} ON ${spec.table} (${col.name}). Does not change other columns.`;
  }
  const names = ["id", ...spec.columns.map((col) => col.name), "created_at"].join(zh ? "、" : ", ");
  const uniques = spec.columns.filter((col) => col.unique);
  if (!uniques.length) {
    return zh
      ? `数据库操作：CREATE TABLE ${spec.table}（${names}）。不修改已有表。`
      : `Database operation: CREATE TABLE ${spec.table} (${names}). Does not change existing tables.`;
  }
  const keys = uniques.map((col) => col.constraint).join(zh ? "、" : ", ");
  return zh
    ? `数据库操作：CREATE TABLE ${spec.table}（${names}），并添加唯一约束 ${keys}。不修改已有表。`
    : `Database operation: CREATE TABLE ${spec.table} (${names}) and add unique constraint ${keys}. Does not change existing tables.`;
}

function sqlFor(spec) {
  if (spec.dialect && spec.dialect !== "postgres") return renderSql(spec);
  const comment = `-- ${spec.operation}`;
  if (spec.action === "drop") return `${comment}\n\nDROP TABLE ${spec.table};\n`;
  if (spec.action === "seed") {
    const col = spec.columns[0];
    const literal = col.sql === "bigint" ? "0" : col.name === "email" ? "'ada@example.com'" : "'sample'";
    return `${comment}\n\nINSERT INTO ${spec.table} (${col.name}) VALUES (${literal});\n`;
  }
  if (spec.action === "alter") {
    return `${comment}\n\nALTER TABLE ${spec.table} ADD COLUMN ${spec.alter.name} ${spec.alter.sql};\n`;
  }
  if (spec.action === "index") {
    const unique = spec.indexCol.unique ? "UNIQUE " : "";
    return `${comment}\n\nCREATE ${unique}INDEX IF NOT EXISTS ${spec.indexCol.constraint} ON ${spec.table} (${spec.indexCol.name});\n`;
  }
  const lines = [comment, "", `CREATE TABLE ${spec.table} (`, "    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,"];
  for (const col of spec.columns) lines.push(`    ${col.name} ${col.sql} NOT NULL,`);
  const uniques = spec.columns.filter((col) => col.unique);
  lines.push(`    created_at timestamptz NOT NULL DEFAULT now()${uniques.length ? "," : ""}`);
  uniques.forEach((col, index) => {
    const comma = index === uniques.length - 1 ? "" : ",";
    lines.push(`    CONSTRAINT ${col.constraint} UNIQUE (${col.name})${comma}`);
  });
  lines.push(");", "");
  return lines.join("\n");
}

function ormFor(spec) {
  if (spec.dialect && spec.dialect !== "postgres") return renderOrm(spec);
  if (spec.action !== "create" && spec.action !== "alter") return null;
  if (spec.action === "alter") {
    const type = spec.alter.sql === "bigint" ? "BigInteger" : "String(120)";
    const importName = spec.alter.sql === "bigint" ? "BigInteger" : "String";
    const pyType = spec.alter.sql === "bigint" ? "int" : "str";
    return [
      '"""Column added by the migration. This module does not connect."""',
      "",
      `from sqlalchemy import ${importName}`,
      "from sqlalchemy.orm import Mapped, mapped_column",
      "",
      `# ${spec.operation}`,
      `${spec.alter.name}: Mapped[${pyType}] = mapped_column(${type})`,
      "",
    ].join("\n");
  }
  const uniques = spec.columns.filter((col) => col.unique);
  const imports = ["BigInteger", "DateTime", "String"];
  if (uniques.length) imports.push("UniqueConstraint");
  imports.push("func");
  const className = modelClass(spec.table);
  const lines = [
    '"""SQLAlchemy model for the migration. This module does not connect or create tables."""',
    "",
    `from sqlalchemy import ${imports.join(", ")}`,
    "from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column",
    "",
    "",
    "class Base(DeclarativeBase):",
    "    pass",
    "",
    "",
    `class ${className}(Base):`,
    `    __tablename__ = "${spec.table}"`,
  ];
  if (uniques.length) {
    const args = uniques
      .map((col) => `UniqueConstraint("${col.name}", name="${col.constraint}")`)
      .join(", ");
    lines.push(`    __table_args__ = (${args},)`);
  }
  lines.push("");
  lines.push("    id: Mapped[int] = mapped_column(BigInteger, primary_key=True)");
  for (const col of spec.columns) {
    if (col.sql === "bigint") {
      lines.push(`    ${col.name}: Mapped[int] = mapped_column(BigInteger, nullable=False)`);
    } else {
      const size = col.name === "email" ? 320 : 200;
      lines.push(`    ${col.name}: Mapped[str] = mapped_column(String(${size}), nullable=False)`);
    }
  }
  lines.push(
    "    created_at: Mapped[object] = mapped_column(DateTime(timezone=True), server_default=func.now(), nullable=False)",
  );
  lines.push("");
  return lines.join("\n");
}

function modelClass(table) {
  const base = table.endsWith("s") && table.length > 1 ? table.slice(0, -1) : table;
  return base.charAt(0).toUpperCase() + base.slice(1);
}

function buildDatabase(text, lang, dialect = "postgres") {
  const action = dbAction(text);
  const table = tableName(text);
  const columns = columnSpecs(text).map((col) => ({
    ...col,
    constraint: `${table}_${col.name}_${col.unique ? "key" : "idx"}`,
  }));
  const spec = {
    action,
    table,
    columns,
    alter: action === "alter" ? alterColumn(text, table) : null,
    indexCol: action === "index" ? columns[0] : null,
    lang,
    dialect: normalizeDialect(dialect),
    sqlPath: `references/001_${table}.sql`,
  };
  if (spec.dialect === "mongodb") spec.sqlPath = `references/001_${table}.mongo.js`;
  if (spec.indexCol && /唯一|unique/i.test(text)) spec.indexCol = { ...spec.indexCol, unique: true, constraint: `${table}_${spec.indexCol.name}_key` };
  spec.operation = withTarget(operationSentence(spec), spec.dialect, lang);
  spec.sql = sqlFor(spec);
  spec.orm = ormFor(spec);
  spec.clientCommand = clientCommand(spec);
  return spec;
}

export function databaseSignals(text) {
  return /数据库|迁移|建表|改表|(?<![A-Za-z0-9_])sql(?![A-Za-z0-9_])|sqlalchemy|(?<![A-Za-z0-9_])orm(?![A-Za-z0-9_])|alembic|唯一索引|唯一约束|create table|alter table|drop table/i.test(
    text,
  );
}

function runnerSource({ blurb, commands, goal }) {
  const list = commands.map((command) => JSON.stringify(command)).join(", ");
  const lines = [
    "#!/usr/bin/env python3",
    `"""${blurb.replaceAll('"""', "'''")}"""`,
    "",
    "import argparse",
    "import shlex",
    "import subprocess",
    "import sys",
    "",
    `PRIMARY_COMMANDS = [${list}]`,
    "",
    "",
    "def main() -> int:",
    `    parser = argparse.ArgumentParser(description=${JSON.stringify(blurb)})`,
    '    parser.add_argument("--dry-run", action="store_true", help="print commands and exit 0")',
    "    args = parser.parse_args()",
  ];
  if (goal) lines.push(`    print(${JSON.stringify(goal)})`);
  lines.push(
    "    if not PRIMARY_COMMANDS:",
    "        return 0",
    "    for command in PRIMARY_COMMANDS:",
    '        print("+ " + command)',
    "        if args.dry_run:",
    "            continue",
    "        completed = subprocess.run(shlex.split(command))",
    "        if completed.returncode != 0:",
    "            return completed.returncode",
    "    return 0",
    "",
    "",
    'if __name__ == "__main__":',
    "    sys.exit(main())",
    "",
  );
  return lines.join("\n");
}

function listDocsSource() {
  return [
    "#!/usr/bin/env python3",
    '"""List markdown files. Does not rewrite them."""',
    "",
    "import argparse",
    "import sys",
    "from pathlib import Path",
    "",
    "",
    "def main() -> int:",
    '    parser = argparse.ArgumentParser(description="List markdown files.")',
    '    parser.add_argument("--dry-run", action="store_true", help="list markdown and exit 0")',
    "    parser.parse_args()",
    '    root = Path(".")',
    '    for path in sorted(root.rglob("*.md")):',
    '        if "node_modules" in path.parts or ".git" in path.parts:',
    "            continue",
    "        print(path.as_posix())",
    "    return 0",
    "",
    "",
    'if __name__ == "__main__":',
    "    sys.exit(main())",
    "",
  ].join("\n");
}

function migrationSource(spec) {
  if (spec.dialect && spec.dialect !== "postgres") {
    const shown = spec.clientCommand || clientCommand(spec);
    return [
      "#!/usr/bin/env python3",
      '"""Print the database operation. --dry-run does not connect or read a password."""',
      "",
      "import argparse",
      "import sys",
      "",
      `OPERATION = ${JSON.stringify(spec.operation)}`,
      `DIALECT = ${JSON.stringify(spec.dialect)}`,
      "",
      "",
      "def main() -> int:",
      '    parser = argparse.ArgumentParser(description="Apply the skill migration.")',
      '    parser.add_argument("--dry-run", action="store_true", help="print the database operation and exit 0")',
      "    parser.parse_args()",
      "    print(OPERATION)",
      `    print("+ " + ${JSON.stringify(shown)})`,
      '    print("target=" + DIALECT)',
      "    return 0",
      "",
      "",
      'if __name__ == "__main__":',
      "    sys.exit(main())",
      "",
    ].join("\n");
  }
  const shown = `psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f ${spec.sqlPath}`;
  return [
    "#!/usr/bin/env python3",
    '"""Print the database operation. --dry-run does not connect."""',
    "",
    "import argparse",
    "import os",
    "import subprocess",
    "import sys",
    "",
    `OPERATION = ${JSON.stringify(spec.operation)}`,
    `SQL_PATH = ${JSON.stringify(spec.sqlPath)}`,
    "",
    "",
    "def main() -> int:",
    '    parser = argparse.ArgumentParser(description="Apply the skill migration.")',
    '    parser.add_argument("--dry-run", action="store_true", help="print the database operation and exit 0")',
    "    args = parser.parse_args()",
    "    print(OPERATION)",
    `    print("+ " + ${JSON.stringify(shown)})`,
    "    if args.dry_run:",
    "        return 0",
    '    url = os.environ.get("DATABASE_URL", "")',
    "    if not url:",
    '        print("DATABASE_URL is not set. The migration was not applied.", file=sys.stderr)',
    "        return 2",
    '    completed = subprocess.run(["psql", url, "-v", "ON_ERROR_STOP=1", "-f", SQL_PATH])',
    "    return completed.returncode",
    "",
    "",
    'if __name__ == "__main__":',
    "    sys.exit(main())",
    "",
  ].join("\n");
}

function delegateSource(target) {
  return [
    "#!/usr/bin/env python3",
    '"""Delegate to the skill script."""',
    "",
    "import subprocess",
    "import sys",
    "",
    `TARGET = ${JSON.stringify(target)}`,
    "",
    "",
    "def main() -> int:",
    "    return subprocess.call([sys.executable, TARGET, *sys.argv[1:]])",
    "",
    "",
    'if __name__ == "__main__":',
    "    sys.exit(main())",
    "",
  ].join("\n");
}

function descriptionOf(meta) {
  const triggers = {
    deploy: meta.lang === "en" ? "deploy, ship, or roll back" : "部署、发布、上线",
    review: meta.lang === "en" ? "review or lint" : "审查、review、lint",
    test: meta.lang === "en" ? "test" : "测试、pytest、npm test",
    docs: meta.lang === "en" ? "update docs or the README" : "文档、README、docs",
    git: meta.lang === "en" ? "prepare a git change or a PR" : "git、PR、pull request",
    database: meta.lang === "en" ? "change a database schema" : "数据库、SQL、迁移",
    custom: meta.lang === "en" ? "run this business task" : "自定义业务",
  };
  const topic = meta.topic || (meta.lang === "en" ? "the repo" : "目标仓库");
  let text;
  if (meta.lang === "en") {
    if (meta.databaseOp) {
      text = `Changes ${topic} by running ${meta.checkCommand}. ${meta.databaseOp} Use when the user asks to ${triggers[meta.type]}.`;
    } else if (meta.commands.length) {
      text = `Runs ${meta.commands.join(", then ")} for ${topic}. Check first with ${meta.checkCommand}. Use when the user asks to ${triggers[meta.type]}.`;
    } else {
      text = `Handles ${topic} by running ${meta.checkCommand}. Use when the user asks to ${triggers[meta.type]}.`;
    }
  } else if (meta.databaseOp) {
    text = `在用户要求变更 ${topic} 时，执行 ${meta.checkCommand}。${meta.databaseOp} 适用于${triggers[meta.type]}。`;
  } else if (meta.commands.length) {
    text = `在用户要求处理 ${topic} 时，按顺序执行 ${meta.commands.join("，然后执行 ")}。执行前运行 ${meta.checkCommand}。适用于${triggers[meta.type]}。`;
  } else {
    text = `在用户要求处理 ${topic} 时，执行 ${meta.checkCommand}。适用于${triggers[meta.type]}。`;
  }
  if (text.length > 1024) return `${text.slice(0, 1021)}...`;
  return text;
}

function workflowSteps(meta) {
  const zh = meta.lang !== "en";
  const cmds = meta.commands.map((command) => `\`${command}\``).join(zh ? "、" : ", ");
  const check = `\`${meta.checkCommand}\``;
  const steps = [];
  if (meta.databaseOp) {
    steps.push(zh ? `先确认数据库操作：${meta.databaseOp}` : `Confirm the database operation: ${meta.databaseOp}`);
  }
  if (meta.commands.length) {
    steps.push(
      zh
        ? `复用 ${cmds}。来源：${meta.commandSource}。不另起同名入口。`
        : `Reuse ${cmds}. Source: ${meta.commandSource}. Do not add another entrypoint.`,
    );
  } else {
    steps.push(
      zh ? `不新造仓库命令。来源：${meta.commandSource}。` : `Do not invent a repo command. Source: ${meta.commandSource}.`,
    );
  }
  steps.push(
    zh
      ? `运行 ${check}，核对输出后再决定是否去掉 --dry-run。`
      : `Run ${check}. Read the output before dropping --dry-run.`,
  );
  if (meta.model === "composer") {
    steps.push(
      zh
        ? "也可以运行 `python3 scripts/run_skill.py --dry-run`，它只转交到上面的脚本。"
        : "Or run `python3 scripts/run_skill.py --dry-run`. It only delegates to the script above.",
    );
  }
  return meta.model === "grok" ? steps.slice(0, 3) : steps;
}

function fileHints(meta) {
  const zh = meta.lang !== "en";
  const hints = [zh ? `\`${meta.checkCommand}\` 退出码为 0。` : `\`${meta.checkCommand}\` exits 0.`];
  if (meta.commands.length) {
    hints.push(zh ? `描述中出现命令 ${meta.commands[0]}。` : `The description names ${meta.commands[0]}.`);
  }
  if (meta.databaseOp) {
    hints.push(
      zh ? "SQL 文件第一行与数据库操作说明一致。" : "The first line of the SQL file matches the database operation.",
    );
  }
  return hints;
}

function skillMarkdown(meta, paths) {
  const zh = meta.lang !== "en";
  const title = meta.topic
    ? `${meta.topic}${zh ? meta.typeLabel : ` ${meta.typeLabel}`}`
    : zh
      ? `${meta.typeLabel}技能`
      : `${meta.typeLabel} skill`;
  const lines = [
    "---",
    `name: ${meta.name}`,
    `description: ${JSON.stringify(descriptionOf(meta))}`,
    "---",
    "",
    `# ${title}`,
    "",
    zh ? `生成模型：${meta.modelLabel}` : `Model: ${meta.modelLabel}`,
    "",
    zh ? "## 分类" : "## Classify",
    "",
    zh
      ? `${meta.typeLabel}。${meta.commandSource}`
      : `${meta.typeLabel}. ${meta.commandSource}`,
    "",
    zh ? "## 工作流" : "## Workflow",
    "",
    ...workflowSteps(meta).map((step, index) => `${index + 1}. ${step}`),
    "",
    zh ? "## 复用的命令" : "## Commands",
    "",
    ...(meta.commands.length
      ? meta.commands.map((command) => `- \`${command}\``)
      : [zh ? "不新造仓库命令。" : "No extra repo command."]),
    "",
    zh ? `来源：${meta.commandSource}` : `Source: ${meta.commandSource}`,
    "",
  ];
  if (meta.databaseOp) {
    lines.push(zh ? "## 数据库操作" : "## Database operation", "", meta.databaseOp, "");
  }
  lines.push(zh ? "## 文件布局" : "## File layout", "");
  for (const path of paths) lines.push(`- \`${path}\``);
  lines.push("");
  if (meta.model !== "grok") {
    lines.push(
      zh ? "## 示例" : "## Example",
      "",
      zh ? `输入：${meta.goal}` : `Input: ${meta.goal}`,
      "",
      zh
        ? `预期：\`${meta.checkCommand}\` 以退出码 0 结束。`
        : `Expected: \`${meta.checkCommand}\` exits 0.`,
      "",
    );
  }
  if (meta.model === "gpt") {
    lines.push(
      zh ? "## 输入与输出" : "## Input and output",
      "",
      zh ? `- 输入：${meta.goal}` : `- Input: ${meta.goal}`,
      zh
        ? "- 输出：上面的文件，以及自检命令的退出码。成功时退出码为 0。"
        : "- Output: the files above, and exit code 0 from the check command.",
      "",
    );
  }
  if (meta.model === "claude") {
    lines.push(
      zh ? "## 边界" : "## Limits",
      "",
      zh ? "- 不新造与仓库重复的命令入口。" : "- Do not add an entrypoint the repo already has.",
      zh ? "- 不把密钥、令牌或连接串写进文件。" : "- Do not write secrets, tokens, or connection strings into files.",
      zh ? "- 数据库文件只包含已声明的那一种操作。" : "- Database files contain only the declared operation.",
      "",
    );
  }
  lines.push(zh ? "## 测试提示" : "## Test hints", "");
  for (const hint of fileHints(meta)) lines.push(`- ${hint}`);
  lines.push("", zh ? "## 本次修订" : "## Revisions", "", zh ? "尚无。后续对话只改被点名的文件。" : "None yet. Later turns edit only the files the new request names.", "");
  return lines.join("\n");
}

function checklist(meta) {
  const zh = meta.lang !== "en";
  const lines = [
    zh ? "# 核对" : "# Checklist",
    "",
    zh ? "先跑 dry-run，再决定是否真正执行。" : "Run the dry run before the real command.",
    "",
  ];
  for (const command of meta.commands) lines.push(`- \`${command}\``);
  lines.push("", `- \`${meta.checkCommand}\``, "");
  if (meta.databaseOp) lines.push(meta.databaseOp, "");
  return lines.join("\n");
}

function commandsAsset(meta) {
  const lines = [...meta.commands];
  if (meta.checkCommand && !lines.includes(meta.checkCommand)) lines.push(meta.checkCommand);
  return `${lines.join("\n")}\n`;
}

const NPM_PACKAGES = {
  vitest: { dev: true, version: "^3.2.4", scripts: { test: "vitest run" } },
  typescript: { dev: true, version: "^5.8.3", scripts: {} },
  eslint: { dev: true, version: "^9.16.0", scripts: { lint: "eslint ." } },
  prettier: { dev: true, version: "^3.4.2", scripts: {} },
  zod: { dev: false, version: "^3.24.1", scripts: {} },
  pg: { dev: false, version: "^8.13.1", scripts: {} },
  prisma: { dev: true, version: "^6.1.0", scripts: {} },
};

function shouldTouchPackage(text) {
  try {
    const pkg = JSON.parse(text || "{}");
    if (pkg.scripts && pkg.scripts["skill:check"]) return true;
    if (pkg.dependencies && pkg.dependencies.react) return false;
    if (pkg.devDependencies && (pkg.devDependencies.vite || pkg.devDependencies["@vitejs/plugin-react"])) return false;
    return false;
  } catch {
    return true;
  }
}

function applyNpm(text, pkg) {
  let changed = false;
  for (const [name, spec] of Object.entries(NPM_PACKAGES)) {
    if (!new RegExp(`(?<![A-Za-z0-9_])${name}(?![A-Za-z0-9_])`, "i").test(text)) continue;
    changed = true;
    const bucket = spec.dev ? "devDependencies" : "dependencies";
    pkg[bucket] = pkg[bucket] || {};
    if (!pkg[bucket][name]) pkg[bucket][name] = spec.version;
    pkg.scripts = pkg.scripts || {};
    Object.assign(pkg.scripts, spec.scripts);
  }
  return changed;
}

function packageObject(meta, text) {
  const pkg = {
    name: meta.name,
    private: true,
    description: descriptionOf(meta),
    scripts: { "skill:check": meta.checkCommand },
  };
  applyNpm(`${text}\n${meta.goal || ""}`, pkg);
  return pkg;
}

function packageText(meta, text) {
  return `${JSON.stringify(packageObject(meta, text), null, 2)}\n`;
}

function scriptBody(meta, spec) {
  if (meta.type === "docs") return listDocsSource();
  if (meta.type === "database" && spec) return migrationSource(spec);
  const blurb = meta.lang === "en" ? `Run reused commands for the ${meta.type} skill.` : `按顺序执行${meta.typeLabel}技能复用的命令。`;
  return runnerSource({
    blurb,
    commands: meta.commands,
    goal: meta.type === "custom" ? meta.goal : "",
  });
}

function supportingFiles(meta, spec, text) {
  const files = {};
  files[meta.scriptPath] = scriptBody(meta, spec);
  if (spec) {
    files[spec.sqlPath] = spec.sql;
    if (spec.orm) files["scripts/orm_snippet.py"] = spec.orm;
    files["assets/db-operation.txt"] = `${spec.operation}\n`;
    meta.assetPath = "assets/db-operation.txt";
  }
  files[meta.referencePath] = checklist(meta);
  if (!spec) {
    files[meta.assetPath] = meta.type === "custom" ? `${meta.goal}\n` : commandsAsset(meta);
  } else if (meta.assetPath !== "assets/db-operation.txt") {
    files[meta.assetPath] = commandsAsset(meta);
  }
  if (meta.model === "composer") files["scripts/run_skill.py"] = delegateSource(meta.scriptPath);
  files["package.json"] = packageText(meta, text);
  return files;
}

function buildMeta({ text, model, modelLabel, packageText: pkgText, previous, dialect }) {
  const kind = classifyRequest(text);
  const lang = langOf(text);
  const modelInfo = modelMeta(model, modelLabel);
  const chosen = chooseCommands(kind.id, text, pkgText || "");
  const chosenDialect = normalizeDialect(dialect || previous?.dialect || "postgres");
  const spec = kind.id === "database" || databaseSignals(text) ? buildDatabase(text, lang, chosenDialect) : null;
  const type = kind.id;
  const scriptPath = previous?.scriptPath && type === previous.type ? previous.scriptPath : SCRIPT_NAME[type];
  const referencePath =
    previous?.referencePath && type === previous.type ? previous.referencePath : REFERENCE_NAME[type];
  const assetPath =
    spec
      ? "assets/db-operation.txt"
      : previous?.assetPath && type === previous.type
        ? previous.assetPath
        : type === "custom"
          ? "assets/notes.txt"
          : "assets/commands.txt";
  const goal = String(text).replace(/\s+/g, " ").trim().slice(0, 240);
  const meta = {
    name: previous?.name && previous.origin === "generated" ? previous.name : slugFrom(text, type),
    type,
    typeLabel: lang === "en" ? kind.labelEn : kind.labelZh,
    model: modelInfo.id,
    modelLabel: modelInfo.label,
    lang,
    topic: topicOf(text, type, spec?.table) || previous?.topic || "",
    goal: goal || previous?.goal || "",
    commands: chosen.commands,
    commandSource: chosen.source,
    checkCommand: `python3 ${scriptPath} --dry-run`,
    databaseOp: spec ? spec.operation : null,
    dialect: chosenDialect,
    scriptPath,
    referencePath,
    assetPath,
    spec,
  };
  if (!meta.topic && spec) meta.topic = `${spec.table} 表`;
  return meta;
}

function createProject({ text, model, modelLabel, packageText: pkgText, dialect }) {
  const meta = buildMeta({ text, model, modelLabel, packageText: pkgText, dialect });
  meta.name = slugFrom(text, meta.type);
  const files = supportingFiles(meta, meta.spec, text);
  const paths = orderedPaths(["SKILL.md", ...Object.keys(files)]);
  files["SKILL.md"] = skillMarkdown(meta, paths);
  return { meta, files };
}

function escapeRegExp(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function replaceSection(markdown, heading, body) {
  const block = `## ${heading}\n\n${body.trim()}\n`;
  const re = new RegExp(`## ${escapeRegExp(heading)}\\n[\\s\\S]*?(?=\\n## |$)`);
  if (re.test(markdown)) return markdown.replace(re, block);
  return `${markdown.trimEnd()}\n\n${block}`;
}

function insertBeforeRevisions(markdown, heading, body) {
  if (markdown.includes(`## ${heading}\n`)) return replaceSection(markdown, heading, body);
  const block = `\n\n## ${heading}\n\n${body.trim()}\n`;
  const marker = markdown.includes("\n## 本次修订") ? "\n## 本次修订" : markdown.includes("\n## Revisions") ? "\n## Revisions" : "";
  if (!marker) return markdown.trimEnd() + block;
  const index = markdown.indexOf(marker);
  return markdown.slice(0, index) + block + markdown.slice(index);
}

function addRich(source) {
  let next = source || runnerSource({ blurb: "Print the step.", commands: [], goal: "" });
  if (!/^import rich\b/m.test(next)) {
    const match = next.match(/^(?:#![^\n]*\n)?(?:"""[\s\S]*?"""\n)?/);
    const head = match ? match[0] : "";
    next = `${head}import rich\n${next.slice(head.length)}`;
  }
  if (next.includes('print("+ " + command)')) {
    next = next.replaceAll('print("+ " + command)', 'rich.print("+", command)');
  } else if (!next.includes("rich.print")) {
    next = next.replace("    return 0\n", '    rich.print("step")\n    return 0\n');
  }
  return next;
}

function patchSkill(markdown, meta, request) {
  let next = markdown || skillMarkdown(meta, orderedPaths(["SKILL.md"]));
  const modelLine = meta.lang === "en" ? `Model: ${meta.modelLabel}` : `生成模型：${meta.modelLabel}`;
  if (/^(?:生成模型|Model)\s*[:：].*/m.test(next)) {
    next = next.replace(/^(?:生成模型|Model)\s*[:：].*/m, modelLine);
  } else {
    next = next.replace(/^(# .+\n)/m, `$1\n${modelLine}\n`);
  }
  if (/^description:\s*".*"/m.test(next)) {
    next = next.replace(/^description:\s*".*"/m, `description: ${JSON.stringify(descriptionOf(meta))}`);
  }
  const commandBody = [
    ...(meta.commands.length
      ? meta.commands.map((command) => `- \`${command}\``)
      : [meta.lang === "en" ? "No extra repo command." : "不新造仓库命令。"]),
    "",
    meta.lang === "en" ? `Source: ${meta.commandSource}` : `来源：${meta.commandSource}`,
  ].join("\n");
  const commandHeading = next.includes("## 复用的命令") || meta.lang !== "en" ? "复用的命令" : "Commands";
  if (next.includes("## 复用的命令") || next.includes("## Commands")) {
    next = replaceSection(next, next.includes("## 复用的命令") ? "复用的命令" : "Commands", commandBody);
  } else {
    next = insertBeforeRevisions(next, commandHeading, commandBody);
  }
  const steps = workflowSteps(meta).map((step, index) => `${index + 1}. ${step}`).join("\n");
  if (next.includes("## 工作流")) next = replaceSection(next, "工作流", steps);
  else if (next.includes("## Workflow")) next = replaceSection(next, "Workflow", steps);
  if (meta.databaseOp) {
    const heading = meta.lang === "en" ? "Database operation" : "数据库操作";
    next = insertBeforeRevisions(next, heading, meta.databaseOp);
  }
  const hintHeading = next.includes("## 测试提示") || meta.lang !== "en" ? "测试提示" : "Test hints";
  if (next.includes(`## ${hintHeading}`)) next = replaceSection(next, hintHeading, fileHints(meta).map((hint) => `- ${hint}`).join("\n"));
  if (meta.model === "claude") {
    const heading = meta.lang === "en" ? "Limits" : "边界";
    const body =
      meta.lang === "en"
        ? "- Do not add an entrypoint the repo already has.\n- Do not write secrets, tokens, or connection strings into files.\n- Database files contain only the declared operation."
        : "- 不新造与仓库重复的命令入口。\n- 不把密钥、令牌或连接串写进文件。\n- 数据库文件只包含已声明的那一种操作。";
    next = insertBeforeRevisions(next, heading, body);
  }
  const entry = meta.lang === "en" ? `- Written by ${meta.modelLabel}. Request: ${request}` : `- 由 ${meta.modelLabel} 写入。请求：${request}`;
  const revisionHeading = next.includes("## 本次修订") ? "本次修订" : next.includes("## Revisions") ? "Revisions" : meta.lang === "en" ? "Revisions" : "本次修订";
  if (!next.includes(`## ${revisionHeading}`)) {
    next = `${next.trimEnd()}\n\n## ${revisionHeading}\n\n${entry}\n`;
  } else {
    next = next.replace(/尚无。后续对话只改被点名的文件。\n?/, "");
    next = next.replace(/None yet\. Later turns edit only the files the new request names\.\n?/, "");
    const body = sectionBody(next, revisionHeading).trim();
    next = replaceSection(next, revisionHeading, body ? `${body}\n\n${entry}` : entry);
  }
  return next;
}

function sectionBody(markdown, heading) {
  const match = markdown.match(new RegExp(`## ${escapeRegExp(heading)}\\n([\\s\\S]*?)(?=\\n## |$)`));
  return match ? match[1] : "";
}

function applyRevision(project, text, model, modelLabel) {
  const files = { ...project.files };
  const modelInfo = modelMeta(model, modelLabel);
  const lang = project.meta?.lang || langOf(text);
  let meta = {
    ...starterMeta(),
    ...project.meta,
    model: modelInfo.id,
    modelLabel: modelInfo.label,
    lang,
    goal: project.meta?.goal || "",
  };
  const commands = extractCommands(text);
  if (commands.length) {
    meta.commands = commands;
    meta.commandSource = lang === "en" ? "command named in the revision" : "修订里点名的命令";
    for (const path of Object.keys(files)) {
      if (path.endsWith(".py") && files[path] && files[path].includes("PRIMARY_COMMANDS = [")) {
        const list = commands.map((command) => JSON.stringify(command)).join(", ");
        files[path] = files[path].replace(/PRIMARY_COMMANDS = \[[\s\S]*?\]/, `PRIMARY_COMMANDS = [${list}]`);
      }
    }
  }
  if (/\brich\b/i.test(text)) {
    const target =
      Object.keys(files).find((path) => path.endsWith(".py") && files[path].includes("PRIMARY_COMMANDS = [")) ||
      meta.scriptPath ||
      "scripts/extra_step.py";
    files[target] = addRich(files[target]);
  }
  if (/覆盖率/.test(text) && !commands.length) {
    meta.commands = ["pytest -q --cov"];
    meta.commandSource = lang === "en" ? "coverage step added by the revision" : "修订要求覆盖率，沿用 pytest -q --cov";
    files["scripts/coverage_check.py"] = runnerSource({
      blurb: "Run the test command with coverage.",
      commands: meta.commands,
      goal: "",
    });
  }
  const added = text.match(/(?:添加|新建|加上)(?:一个)?(?:文件|脚本|参考)?\s*[`']?([A-Za-z0-9_./-]+\.(?:py|md|sql|json|txt))/);
  if (added && !files[added[1]]) {
    files[added[1]] = added[1].endsWith(".py")
      ? runnerSource({ blurb: "Added by a follow-up edit.", commands: meta.commands, goal: text.slice(0, 120) })
      : `${text.trim()}\n`;
  }
  const removed = text.match(/(?:删除|去掉|移除)(?:文件)?\s*[`']?([A-Za-z0-9_./-]+\.[A-Za-z0-9]+)/);
  if (removed && removed[1] !== "SKILL.md" && removed[1] in files) delete files[removed[1]];
  if (databaseSignals(text)) {
    const spec = buildDatabase(text, lang, project.dialect || project.meta?.dialect || "postgres");
    meta.databaseOp = spec.operation;
    meta.dialect = spec.dialect;
    meta.spec = spec;
    if (!meta.topic) meta.topic = `${spec.table} 表`;
    for (const path of Object.keys(files)) {
      if (/^references\/001_.*\.(sql|mongo\.js)$/.test(path) && path !== spec.sqlPath) delete files[path];
    }
    files[spec.sqlPath] = spec.sql;
    files["scripts/apply_migration.py"] = migrationSource(spec);
    if (spec.orm) files["scripts/orm_snippet.py"] = spec.orm;
    files["assets/db-operation.txt"] = `${spec.operation}\n`;
    meta.assetPath = "assets/db-operation.txt";
  }
  const ownedReferences = new Set(Object.values(REFERENCE_NAME));
  if (ownedReferences.has(meta.referencePath)) {
    const currentNote = files[meta.referencePath];
    const ownedNote = typeof currentNote === "string" && (currentNote.startsWith("# 核对") || currentNote.startsWith("# Checklist"));
    if (currentNote == null || ownedNote) files[meta.referencePath] = checklist(meta);
  }
  if (meta.assetPath === "assets/db-operation.txt" && meta.databaseOp) {
    files[meta.assetPath] = `${meta.databaseOp}\n`;
  } else if (meta.assetPath === "assets/notes.txt") {
    files[meta.assetPath] = `${meta.goal}\n`;
  } else if (meta.assetPath === "assets/commands.txt") {
    files[meta.assetPath] = commandsAsset(meta);
  }
  if (files["package.json"] && shouldTouchPackage(files["package.json"])) {
    let pkg;
    try {
      pkg = JSON.parse(files["package.json"]);
    } catch {
      pkg = { name: meta.name || "skill-project", private: true, scripts: {} };
    }
    pkg.description = descriptionOf(meta);
    pkg.scripts = pkg.scripts || {};
    if (meta.checkCommand) pkg.scripts["skill:check"] = meta.checkCommand;
    applyNpm(text, pkg);
    files["package.json"] = `${JSON.stringify(pkg, null, 2)}\n`;
  }
  files["SKILL.md"] = patchSkill(files["SKILL.md"], meta, text.replace(/\s+/g, " ").trim().slice(0, 240));
  return { files, meta };
}

function narrative(meta, python) {
  const zh = meta.lang !== "en";
  const cmds = meta.commands.length
    ? meta.commands.map((command) => `\`${command}\``).join(zh ? "、" : ", ")
    : zh
      ? "（无额外仓库命令）"
      : "(no extra repo command)";
  const flow = [
    zh ? `分类为「${meta.typeLabel}」。` : `Type: ${meta.typeLabel}.`,
    zh ? `命令来源：${meta.commandSource}。使用 ${cmds}。` : `Command source: ${meta.commandSource}. Use ${cmds}.`,
    zh ? "按顺序写入文件，每写完一个再写下一个。" : "Write one file at a time.",
    zh ? `自检命令：\`${meta.checkCommand}\`。` : `Check command: \`${meta.checkCommand}\`.`,
  ];
  if (meta.databaseOp) flow.push(meta.databaseOp);
  if (meta.model === "claude") flow.push(zh ? "本轮按 Claude 的写法补充边界，不扩大操作范围。" : "This pass uses the Claude limits and does not widen the operation.");
  if (meta.model === "grok") flow.push(zh ? "本轮按 Grok 的写法保留短工作流。" : "This pass uses the short Grok workflow.");
  if (meta.model === "gpt") flow.push(zh ? "本轮按 GPT 的写法补充输入与输出。" : "This pass adds the GPT input and output section.");
  if (meta.model === "composer") flow.push(zh ? "本轮按 Composer 的写法额外写入 scripts/run_skill.py。" : "This pass adds scripts/run_skill.py in the Composer style.");
  const expected = [];
  if (meta.databaseOp) expected.push(zh ? "标准输出的第一行是数据库操作说明。" : "The first stdout line is the database operation.");
  expected.push(zh ? `\`${meta.checkCommand}\` 退出码为 0。` : `\`${meta.checkCommand}\` exits 0.`);
  if (meta.commands.length) expected.push(zh ? `输出中能看到 ${cmds}。` : `The output includes ${cmds}.`);
  else expected.push(zh ? "输出为目标说明或文件列表，没有新造的命令入口。" : "The output is the goal or a file list.");
  const tests = [...fileHints(meta), zh ? "切换模型后再发送，新回复以新型号标注。" : "After a model change, the next reply is labeled with that model."];
  if (python.packages.length) {
    tests.push(
      zh
        ? `第三方依赖用 \`${python.command}\` 安装。当前页面不执行 pip。`
        : `Install third-party packages with \`${python.command}\`. This page does not run pip.`,
    );
  }
  return { flow, expected, tests };
}

function bracket(meta, interaction) {
  const modeLabel = interaction === "agent" ? "Agent" : interaction === "plan" ? "Plan" : interaction === "ask" ? "Ask" : "";
  const name = modeLabel ? `${meta.modelLabel} · ${modeLabel}` : meta.modelLabel;
  return meta.lang === "en" ? `[${name}]` : `〔${name}〕`;
}

function assistantText(meta, python, mode, interaction) {
  const zh = meta.lang !== "en";
  const mark = bracket(meta, interaction);
  let verb;
  if (interaction === "plan") verb = zh ? "已写好计划，尚未修改文件" : "Planned without changing files";
  else if (interaction === "ask") verb = zh ? "只回答，未修改文件" : "Answered without changing files";
  else if (mode === "add") verb = zh ? "已添加" : "Added";
  else if (mode === "create") verb = zh ? "已写好" : "Wrote";
  else verb = zh ? "已更新" : "Updated";
  let text = zh ? `${mark}${verb}「${meta.typeLabel}」技能 ${meta.name}。` : `${mark} ${verb} the ${meta.typeLabel} skill ${meta.name}.`;
  if (meta.databaseOp) text += `\n${meta.databaseOp}`;
  if (python.packages.length) text += zh ? `\n安装步骤：${python.command}` : `\nInstall step: ${python.command}`;
  if (interaction === "plan") text += zh ? "\n确认写入后才会改左侧文件。" : "\nFiles change only after confirmation.";
  if (interaction === "ask") text += zh ? "\nAsk 不写文件。" : "\nAsk does not write files.";
  return text;
}

function diffWrites(before, after) {
  const paths = orderedPaths([...new Set([...Object.keys(before), ...Object.keys(after)])]);
  const writes = [];
  for (const path of paths) {
    if (before[path] === after[path]) continue;
    if (!(path in after)) writes.push({ path, delete: true });
    else writes.push({ path, content: after[path] });
  }
  return writes;
}

export function nestedSkillRoot(path) {
  const match = String(path || "").match(/^((?:\.cursor|cursor)\/skills\/[^/]+\/)/);
  return match ? match[1] : "";
}

function filesInRoot(files, root) {
  const out = {};
  for (const [path, content] of Object.entries(files || {})) {
    if (!root) {
      if (!nestedSkillRoot(path)) out[path] = content;
    } else if (path.startsWith(root)) {
      out[path.slice(root.length)] = content;
    }
  }
  return out;
}

function writeRoot(base, root, relative) {
  if (!root) {
    const next = {};
    for (const [path, content] of Object.entries(base || {})) {
      if (nestedSkillRoot(path)) next[path] = content;
    }
    for (const [path, content] of Object.entries(relative)) next[path] = content;
    return next;
  }
  const next = { ...(base || {}) };
  for (const path of Object.keys(next)) {
    if (path.startsWith(root)) delete next[path];
  }
  for (const [path, content] of Object.entries(relative)) {
    if (path === "package.json") next["package.json"] = content;
    else next[`${root}${path}`] = content;
  }
  return next;
}

function mergePackage(currentText, nextText) {
  let current = {};
  let next = {};
  try {
    current = currentText ? JSON.parse(currentText) : {};
  } catch {
    current = {};
  }
  try {
    next = JSON.parse(nextText);
  } catch {
    return currentText || nextText;
  }
  const scripts = { ...(current.scripts || {}), ...(next.scripts || {}) };
  const dependencies = { ...(current.dependencies || {}) };
  for (const [name, version] of Object.entries(next.dependencies || {})) {
    if (!(name in dependencies)) dependencies[name] = version;
  }
  const merged = {
    ...current,
    scripts,
    dependencies: Object.keys(dependencies).length ? dependencies : current.dependencies,
  };
  if (current.name) merged.name = current.name;
  if (current.private != null) merged.private = current.private;
  if (current.devDependencies) merged.devDependencies = current.devDependencies;
  if (current.type) merged.type = current.type;
  if (current.version) merged.version = current.version;
  if (!current.description && next.description) merged.description = next.description;
  return `${JSON.stringify(merged, null, 2)}\n`;
}

function activeRoot(project) {
  if (project.active) return nestedSkillRoot(project.active);
  return project.meta?.skillRoot || "";
}

function metaFromSkill(relative, fallback) {
  const skill = relative["SKILL.md"] || "";
  const name = (skill.match(/^name:\s*(\S+)/m) || [])[1] || fallback?.name || "skill";
  const script = Object.keys(relative).find((path) => path.endsWith(".py") && relative[path].includes("PRIMARY_COMMANDS"));
  let commands = fallback?.commands || [];
  if (script) {
    const block = relative[script].match(/PRIMARY_COMMANDS = \[([\s\S]*?)\]/);
    if (block) commands = [...block[1].matchAll(/"((?:\\.|[^"\\])*)"/g)].map((match) => JSON.parse(`"${match[1]}"`));
  }
  return {
    ...starterMeta(),
    ...fallback,
    name,
    commands,
    commandSource: fallback?.commandSource || "当前技能文件",
    scriptPath: script || fallback?.scriptPath || "scripts/run_task.py",
    lang: /[\u4e00-\u9fff]/.test(skill) ? "zh" : fallback?.lang || "zh",
    skillRoot: "",
  };
}

function reviseScoped(current, goal, modelId) {
  const level = mentionedLevel(current.files, goal);
  if (level) {
    const relative = {};
    for (const [path, content] of Object.entries(current.files || {})) {
      if (path.startsWith(level)) relative[path.slice(level.length)] = content;
    }
    const revised = applyRevision({ ...current, files: relative, meta: { ...(current.meta || {}), skillRoot: "" } }, goal, modelId, current.modelLabel);
    const next = { ...(current.files || {}) };
    for (const path of Object.keys(next)) {
      if (path.startsWith(level)) delete next[path];
    }
    for (const [path, content] of Object.entries(revised.files)) next[`${level}${path}`] = content;
    revised.meta = {
      ...current.meta,
      ...revised.meta,
      skillRoot: level,
      hierarchy: current.meta?.hierarchy,
      levels: current.meta?.levels,
      charts: current.meta?.charts,
      callOrder: current.meta?.callOrder,
      expectedSample: current.meta?.expectedSample,
    };
    return { files: next, meta: revised.meta };
  }
  const root = activeRoot(current);
  const relativeFiles = filesInRoot(current.files, root);
  const sameMeta = (current.meta?.skillRoot || "") === root;
  const baseMeta = sameMeta && current.meta ? { ...current.meta } : metaFromSkill(relativeFiles, current.meta);
  const meta = { ...baseMeta, skillRoot: "" };
  for (const key of ["scriptPath", "referencePath", "assetPath"]) {
    if (root && typeof meta[key] === "string" && meta[key].startsWith(root)) meta[key] = meta[key].slice(root.length);
  }
  const revised = applyRevision({ ...current, files: relativeFiles, meta }, goal, modelId, current.modelLabel);
  revised.meta.skillRoot = root;
  return { files: writeRoot(current.files, root, revised.files), meta: revised.meta };
}

function packResult({ mode, projectName, origin, files, before, meta, interaction, focus, freshList }) {
  let packedFiles = files;
  let packedMeta = meta;
  let packedFocus = focus;
  if (meta?.vectorStore) {
    const stamped = applyVectorStore({ files, store: meta.vectorStore, active: focus });
    if (stamped) {
      packedFiles = stamped.files;
      packedFocus = stamped.focus || focus;
      packedMeta = { ...meta, databaseOp: meta.databaseOp ? `${meta.databaseOp} ${stamped.line}` : stamped.line };
    }
  }
  const python = detectPythonDeps(packedFiles);
  const story = narrative(packedMeta, python);
  const preview = {
    typeLabel: meta.typeLabel,
    modelLabel: meta.modelLabel,
    ...story,
    databaseOp: packedMeta.databaseOp,
    python,
    fileList: freshList ? [] : orderedPaths(Object.keys(packedFiles)),
  };
  if (packedMeta.levels?.length) {
    preview.levels = packedMeta.levels;
    preview.callOrder = packedMeta.callOrder;
    preview.expectedSample = packedMeta.expectedSample;
    preview.charts = packedMeta.charts;
    preview.flow = [`${packedMeta.topic} calls ${packedMeta.callOrder.join(" ")}`, ...packedMeta.levels.map((level) => `${level.title}: ${level.job}`)];
    preview.expected = [packedMeta.expectedSample];
  }
  const write =
    mode === "create"
      ? orderedPaths(Object.keys(packedFiles)).map((path) => ({ path, content: packedFiles[path] }))
      : diffWrites(before || {}, packedFiles);
  const mark = bracket(packedMeta, interaction);
  const zh = packedMeta.lang !== "en";
  let startNote;
  if (interaction === "plan") startNote = zh ? `${mark}正在整理计划，不会改文件。` : `${mark} Planning. Files stay as they are.`;
  else if (interaction === "ask") startNote = zh ? `${mark}只回答，不改文件。` : `${mark} Answering. Files stay as they are.`;
  else if (mode === "add") startNote = zh ? `${mark}正在添加「${meta.typeLabel}」技能 ${meta.name}…` : `${mark} Adding the ${meta.typeLabel} skill ${meta.name}…`;
  else if (mode === "create") {
    startNote = zh ? `${mark}正在生成「${meta.typeLabel}」技能 ${meta.name}…` : `${mark} Writing the ${meta.typeLabel} skill ${meta.name}…`;
  } else startNote = zh ? `${mark}正在按修订更新「${meta.typeLabel}」技能…` : `${mark} Updating the ${meta.typeLabel} skill…`;
  return {
    mode,
    projectName,
    origin,
    files: packedFiles,
    write,
    preview,
    meta: packedMeta,
    focus: packedFocus || (packedFiles["SKILL.md"] ? "SKILL.md" : Object.keys(packedFiles)[0] || ""),
    assistant: assistantText(packedMeta, python, mode, interaction),
    startNote,
    interaction: interaction || "agent",
  };
}

function addSkill(current, goal, modelId, interaction) {
  const created = createProject({
    text: goal,
    model: modelId,
    modelLabel: current.modelLabel,
    packageText: current.files["package.json"] || "",
    dialect: current.dialect || current.meta?.dialect,
  });
  let folderName = created.meta.name;
  let root = `cursor/skills/${folderName}/`;
  let suffix = 2;
  while (current.files[`${root}SKILL.md`]) {
    folderName = `${created.meta.name}-${suffix}`;
    root = `cursor/skills/${folderName}/`;
    suffix += 1;
  }
  const merged = { ...current.files };
  for (const [path, content] of Object.entries(created.files)) {
    if (path === "package.json") merged["package.json"] = mergePackage(current.files["package.json"], content);
    else merged[`${root}${path}`] = content;
  }
  if (folderName !== created.meta.name && merged[`${root}SKILL.md`]) {
    merged[`${root}SKILL.md`] = merged[`${root}SKILL.md`].replace(/^name:\s*\S+/m, `name: ${folderName}`);
  }
  created.meta.skillRoot = root;
  created.meta.name = folderName;
  if (current.vectorStore) created.meta.vectorStore = current.vectorStore;
  return packResult({
    mode: "add",
    projectName: current.name || folderName,
    origin: current.origin === "starter" ? "starter" : current.origin || "generated",
    files: merged,
    before: current.files,
    meta: created.meta,
    interaction,
    focus: `${root}SKILL.md`,
  });
}

export function answerTurn({ text, model, project, action, modelLabel }) {
  const goal = String(text || "").replace(/\s+/g, " ").trim();
  const modelInfo = modelMeta(model, modelLabel);
  const current = project || { name: "skill-studio", origin: "starter", files: {}, meta: starterMeta() };
  const created = createProject({
    text: goal || "skill",
    model: modelInfo.id,
    modelLabel: modelInfo.label,
    packageText: "",
    dialect: current.dialect || current.meta?.dialect,
  });
  created.meta.model = modelInfo.id;
  created.meta.modelLabel = modelInfo.label;
  const folder = `cursor/skills/${created.meta.name}/`;
  const zh = created.meta.lang !== "en";
  const openRoot = activeRoot(current);
  const openName = openRoot ? openRoot.split("/").filter(Boolean).pop() : current.meta?.name || current.name || "当前技能";
  const relative = filesInRoot(current.files, openRoot);
  const skill = relative["SKILL.md"] || "";
  const openCommands = [];
  for (const [path, content] of Object.entries(relative)) {
    if (!String(path).endsWith(".py") || !content) continue;
    const block = String(content).match(/PRIMARY_COMMANDS = \[([\s\S]*?)\]/);
    if (!block) continue;
    for (const match of block[1].matchAll(/"((?:\\.|[^"\\])*)"/g)) openCommands.push(JSON.parse(`"${match[1]}"`));
  }
  const checkMatch = skill.match(/python3\s+scripts\/[A-Za-z0-9_./-]+\.py(?:\s+--[A-Za-z0-9-]+)*/);
  const openCheck = checkMatch ? checkMatch[0].replace(/\s+/g, " ") : "";
  const openDb = (skill.match(/数据库操作：[^\n]+/) || skill.match(/Database operation:[^\n]+/) || [])[0] || "";
  const lines = [
    zh
      ? `${bracket(created.meta, "ask")}未修改文件。当前技能是 ${openName}。`
      : `${bracket(created.meta, "ask")} No files were changed. Open skill: ${openName}.`,
  ];
  if (openCommands.length) {
    lines.push(zh ? `当前技能会执行：${openCommands.join("，然后 ")}。` : `This skill runs: ${openCommands.join(", then ")}.`);
  }
  if (openCheck) lines.push(zh ? `自检命令：\`${openCheck}\`` : `Check: \`${openCheck}\``);
  else if (action === "add" || !skill) {
    if (created.meta.commands.length) {
      lines.push(zh ? `可执行命令：${created.meta.commands.join("，然后 ")}。` : `Commands: ${created.meta.commands.join(", then ")}.`);
    }
    lines.push(zh ? `自检命令：${created.meta.checkCommand}` : `Check: ${created.meta.checkCommand}`);
  }
  if (openDb) lines.push(openDb);
  else if (action === "add" && created.meta.databaseOp) lines.push(created.meta.databaseOp);
  lines.push(zh ? `这句话会分类为「${created.meta.typeLabel}」。` : `This request classifies as ${created.meta.typeLabel}.`);
  if (action === "add") {
    lines.push(zh ? `若改用 Agent 的添加技能，会新建 ${folder}，并保留现有文件。` : `Agent's add-skill action would create ${folder} and keep the current files.`);
  } else {
    lines.push(zh ? "Ask 只放在对话里。改文件需要 Agent，或在 Plan 里确认写入。" : "Ask stays in the transcript. Writing files needs Agent, or a confirmed Plan.");
  }
  return {
    mode: "ask",
    interaction: "ask",
    assistant: lines.join("\n"),
    startNote: lines[0],
    folder,
    typeLabel: created.meta.typeLabel,
    databaseOp: created.meta.databaseOp,
  };
}

export function reapplyDialect({ files, meta, dialect, active }) {
  const text = meta?.goal || "";
  if (!databaseSignals(text) && !meta?.spec && !meta?.databaseOp) return null;
  const lang = meta?.lang || langOf(text || "数据库");
  const spec = buildDatabase(text || "创建 records 表", lang, dialect);
  const root = nestedSkillRoot(active || "") || meta?.skillRoot || "";
  const next = { ...(files || {}) };
  for (const path of Object.keys(next)) {
    if (root && !path.startsWith(root)) continue;
    const rel = root ? path.slice(root.length) : path;
    if (/^references\/001_.*\.(sql|mongo\.js)$/.test(rel) && rel !== spec.sqlPath) delete next[path];
  }
  next[`${root}${spec.sqlPath}`] = spec.sql;
  if (spec.orm) next[`${root}scripts/orm_snippet.py`] = spec.orm;
  next[`${root}scripts/apply_migration.py`] = migrationSource(spec);
  next[`${root}assets/db-operation.txt`] = `${spec.operation}\n`;
  const skillPath = `${root}SKILL.md`;
  if (next[skillPath]) {
    next[skillPath] = patchSkill(
      next[skillPath],
      {
        ...meta,
        databaseOp: spec.operation,
        dialect: spec.dialect,
        lang,
        model: meta?.model || "auto",
        modelLabel: meta?.modelLabel || "Auto",
      },
      `目标数据库改为 ${spec.dialect}`,
    );
  }
  return {
    files: next,
    meta: { ...meta, databaseOp: spec.operation, dialect: spec.dialect, spec, goal: text || meta?.goal },
    focus: `${root}${spec.sqlPath}`,
  };
}

export function planTurn({ text, model, project, placement, interaction, dialect, modelLabel, vectorStore }) {
  const goal = String(text || "").replace(/\s+/g, " ").trim();
  const modelInfo = modelMeta(model, modelLabel);
  const current = project || { name: "skill-studio", origin: "starter", files: {}, meta: starterMeta(), active: "" };
  current.modelLabel = modelInfo.label;
  current.files = current.files || {};
  current.dialect = normalizeDialect(dialect || current.dialect || current.meta?.dialect || "postgres");
  current.vectorStore = vectorStore || current.meta?.vectorStore || "";
  if (placement === "add") return addSkill(current, goal, modelInfo.id, interaction);
  if (placement === "revise" || !wantsNewSkill(goal, current.origin)) {
    const revised = reviseScoped(current, goal, modelInfo.id);
    if (current.vectorStore) revised.meta.vectorStore = current.vectorStore;
    return packResult({
      mode: "revise",
      projectName: current.name || revised.meta.name,
      origin: "generated",
      files: revised.files,
      before: current.files,
      meta: revised.meta,
      interaction,
      focus: revised.meta.skillRoot ? `${revised.meta.skillRoot}SKILL.md` : "SKILL.md",
    });
  }
  const hierarchy = buildHierarchy(goal);
  if (hierarchy) {
    hierarchy.meta.model = modelInfo.id;
    hierarchy.meta.modelLabel = modelInfo.label;
    if (current.vectorStore) hierarchy.meta.vectorStore = current.vectorStore;
    return packResult({
      mode: "create",
      projectName: hierarchy.meta.name,
      origin: "generated",
      files: hierarchy.files,
      before: {},
      meta: hierarchy.meta,
      interaction,
      focus: `${hierarchy.parent.slug}/SKILL.md`,
      freshList: true,
    });
  }
  const created = createProject({
    text: goal,
    model: modelInfo.id,
    modelLabel: modelInfo.label,
    packageText: current.files["package.json"] || "",
    dialect: current.dialect,
  });
  created.meta.skillRoot = "";
  if (current.vectorStore) created.meta.vectorStore = current.vectorStore;
  return packResult({
    mode: "create",
    projectName: created.meta.name,
    origin: "generated",
    files: created.files,
    before: {},
    meta: created.meta,
    interaction,
    focus: "SKILL.md",
    freshList: true,
  });
}
