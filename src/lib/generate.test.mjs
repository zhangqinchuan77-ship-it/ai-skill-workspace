import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";
import {
  answerTurn,
  classifyRequest,
  detectPythonDeps,
  planTurn,
  wantsNewSkill,
} from "./generate.js";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const classifyPy = path.join(root, "cursor/skills/skill-studio/scripts/classify_request.py");
const detectPy = path.join(root, "cursor/skills/skill-studio/scripts/detect_python_deps.py");

const project = {
  name: "skill-studio",
  origin: "starter",
  files: {
    "package.json": `${JSON.stringify({
      name: "skill-studio",
      private: true,
      scripts: { dev: "vite", build: "vite build", test: "node --test src/lib/generate.test.mjs" },
      dependencies: { react: "^19.0.0" },
      devDependencies: { vite: "^6.0.0" },
    })}\n`,
  },
  meta: { lang: "zh", type: "custom", typeLabel: "自定义业务", commands: ["npm test"], commandSource: "starter", name: "skill-studio" },
};

function pythonType(text) {
  const result = spawnSync("python3", [classifyPy, text], { encoding: "utf8" });
  assert.equal(result.status, 0, result.stderr);
  return JSON.parse(result.stdout).type;
}

function compilePython(files) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "skill-studio-"));
  for (const [file, content] of Object.entries(files)) {
    if (!file.endsWith(".py")) continue;
    const full = path.join(dir, file);
    fs.mkdirSync(path.dirname(full), { recursive: true });
    fs.writeFileSync(full, content);
    const result = spawnSync("python3", ["-m", "py_compile", full], { encoding: "utf8" });
    assert.equal(result.status, 0, `${file}\n${result.stderr}`);
  }
}

test("python and javascript classifiers agree", () => {
  const samples = [
    ["为订单服务写一个部署技能，复用 npm run build 和 npm run deploy", "deploy"],
    ["写一个数据库技能：创建 users 表，包含 email 唯一约束，并给出 SQLAlchemy 模型。", "database"],
    ["写一个代码审查技能", "review"],
    ["准备一个 pull request", "git"],
    ["汇总客服工单并输出日报", "custom"],
    ["写一个测试技能，运行 npm test", "test"],
    ["写一个文档技能，维护 README 的发布说明", "docs"],
    ["审查这个 PR", "review"],
    ["写一个测试数据库迁移的技能", "database"],
  ];
  for (const [text, expected] of samples) {
    assert.equal(classifyRequest(text).id, expected, text);
    assert.equal(pythonType(text), expected, `python ${text}`);
  }
});

test("deploy skill reuses named commands and does not invent one", () => {
  const named = planTurn({
    text: "为订单服务写一个部署技能，复用 npm run build 和 npm run deploy",
    model: "auto",
    project,
  });
  assert.equal(named.mode, "create");
  assert.equal(named.projectName, "skill-orders-deploy");
  assert.deepEqual(named.meta.commands, ["npm run build", "npm run deploy"]);
  assert.match(named.files["SKILL.md"], /npm run build/);
  assert.match(named.files["SKILL.md"], /npm run deploy/);
  assert.match(named.files["scripts/deploy_check.py"], /PRIMARY_COMMANDS = \["npm run build", "npm run deploy"\]/);
  assert.equal(JSON.parse(named.files["package.json"]).scripts["skill:check"], "python3 scripts/deploy_check.py --dry-run");
  assert.doesNotMatch(named.files["SKILL.md"], /disable-model-invocation/);
  compilePython(named.files);

  const inferred = planTurn({ text: "写一个部署技能", model: "auto", project });
  assert.deepEqual(inferred.meta.commands, ["npm run build"]);
  assert.doesNotMatch(inferred.files["SKILL.md"], /^- `npm run deploy`/m);
});

test("database skill states the operation and the pip install", () => {
  const plan = planTurn({
    text: "写一个数据库技能：创建 users 表，包含 email 唯一约束，并给出 SQLAlchemy 模型。",
    model: "gpt",
    project,
  });
  assert.equal(plan.meta.type, "database");
  assert.match(plan.preview.databaseOp, /CREATE TABLE users/);
  assert.match(plan.preview.databaseOp, /唯一约束 users_email_key/);
  assert.match(plan.preview.databaseOp, /不修改已有表/);
  const sql = plan.files["references/001_users.sql"];
  assert.ok(sql.startsWith(`-- ${plan.preview.databaseOp}`));
  assert.match(sql, /CONSTRAINT users_email_key UNIQUE \(email\)/);
  assert.match(plan.files["scripts/orm_snippet.py"], /from sqlalchemy import/);
  assert.deepEqual(plan.preview.python.packages, ["sqlalchemy"]);
  assert.equal(plan.preview.python.command, "pip install sqlalchemy");
  assert.match(plan.files["SKILL.md"], /## 输入与输出/);
  assert.match(plan.assistant, /〔GPT〕/);
  assert.match(plan.assistant, /数据库操作：/);
  compilePython(plan.files);
});

test("model style changes the files", () => {
  const claude = planTurn({ text: "写一个审查技能，复用 npm run lint", model: "claude", project });
  assert.match(claude.files["SKILL.md"], /## 边界/);
  assert.match(claude.files["SKILL.md"], /生成模型：Claude/);

  const grok = planTurn({ text: "写一个文档技能，维护发布说明", model: "grok", project });
  assert.doesNotMatch(grok.files["SKILL.md"], /## 边界/);
  assert.doesNotMatch(grok.files["SKILL.md"], /## 示例/);
  assert.match(grok.files["SKILL.md"], /生成模型：Grok/);

  const composer = planTurn({ text: "写一个测试技能，运行 npm test", model: "composer", project });
  assert.ok(composer.files["scripts/run_skill.py"]);
  assert.match(composer.files["SKILL.md"], /run_skill\.py/);
  compilePython(composer.files);
});

test("a follow-up edits the open skill and detects rich", () => {
  const created = planTurn({
    text: "为订单服务写一个部署技能，复用 npm run build 和 npm run deploy",
    model: "auto",
    project,
  });
  assert.equal(wantsNewSkill("把主命令改成 pytest -q，并加上用 rich 打印命令的步骤。", "generated"), false);
  const revised = planTurn({
    text: "把主命令改成 pytest -q，并加上用 rich 打印命令的步骤。",
    model: "claude",
    project: { name: created.projectName, origin: "generated", files: created.files, meta: created.meta },
  });
  assert.equal(revised.mode, "revise");
  assert.match(revised.files["scripts/deploy_check.py"], /PRIMARY_COMMANDS = \["pytest -q"\]/);
  assert.match(revised.files["scripts/deploy_check.py"], /^import rich$/m);
  assert.match(revised.files["scripts/deploy_check.py"], /rich\.print/);
  assert.match(revised.files["SKILL.md"], /pytest -q/);
  assert.match(revised.files["SKILL.md"], /## 边界/);
  assert.match(revised.files["SKILL.md"], /由 Claude 写入/);
  assert.deepEqual(revised.preview.python.packages, ["rich"]);
  assert.equal(revised.preview.python.command, "pip install rich");
  assert.ok(revised.write.some((file) => file.path === "SKILL.md"));
  assert.ok(revised.write.some((file) => file.path === "scripts/deploy_check.py"));
  compilePython(revised.files);
});

test("english request still produces an executable skill", () => {
  const plan = planTurn({
    text: "Create a skill that deploys the web app with npm run build",
    model: "auto",
    project,
  });
  assert.equal(plan.meta.lang, "en");
  assert.match(plan.files["SKILL.md"], /^name: skill-[a-z0-9-]+$/m);
  assert.match(plan.files["SKILL.md"], /npm run build/);
  assert.ok(plan.files["SKILL.md"].includes("description: "));
  compilePython(plan.files);
});

test("skill scripts report no third-party packages", () => {
  const skillDir = path.join(root, "cursor/skills/skill-studio");
  const result = spawnSync("python3", [detectPy, skillDir], { encoding: "utf8" });
  assert.equal(result.status, 0, result.stderr);
  const parsed = JSON.parse(result.stdout);
  assert.deepEqual(parsed.packages, []);
  assert.equal(parsed.command, "");
  const sample = detectPythonDeps({
    "scripts/orm_snippet.py": "from sqlalchemy.orm import DeclarativeBase\n",
    "scripts/local_mod.py": "value = 1\n",
  });
  assert.deepEqual(sample.packages, ["sqlalchemy"]);
});

test("adding a skill keeps the open project and leaves a page token out of files", () => {
  const token = "ghp_PAGE_ONLY_TOKEN";
  const plan = planTurn({
    text: "写一个数据库技能：创建 orders 表，包含 email 唯一约束，并给出 SQLAlchemy 模型。",
    model: "claude",
    project,
    placement: "add",
    interaction: "agent",
    pageToken: token,
  });
  assert.equal(plan.mode, "add");
  assert.equal(plan.projectName, "skill-studio");
  assert.match(plan.focus, /^cursor\/skills\/.+\/SKILL\.md$/);
  assert.match(plan.assistant, /Claude · Agent/);
  const pkg = JSON.parse(plan.files["package.json"]);
  assert.equal(pkg.dependencies.react, "^19.0.0");
  assert.equal(pkg.scripts.dev, "vite");
  assert.match(plan.files[plan.focus], /name: /);
  const sql = Object.entries(plan.files).find(([file]) => file.endsWith(".sql"));
  assert.ok(sql[0].startsWith("cursor/skills/"));
  assert.match(sql[1], /CREATE TABLE orders/);
  assert.equal(Object.values(plan.files).join("\n").includes(token), false);
  assert.equal(plan.write.some((item) => item.path === "SKILL.md"), false);
});

test("ask answers without a file payload and plan says files are unchanged", () => {
  const answer = answerTurn({ text: "这个技能会执行什么命令？", model: "grok", project, action: "ask" });
  assert.match(answer.assistant, /Grok · Ask/);
  assert.match(answer.assistant, /未修改文件/);
  assert.equal(answer.files, undefined);
  const open = answerTurn({
    text: "这个技能会执行哪条命令？",
    model: "claude",
    project: {
      ...project,
      active: "cursor/skills/orders/SKILL.md",
      files: {
        ...project.files,
        "cursor/skills/orders/SKILL.md": "---\nname: orders\n---\n\n运行 `python3 scripts/apply_migration.py --dry-run`。\n数据库操作：CREATE TABLE orders。\n",
        "cursor/skills/orders/scripts/apply_migration.py": "PRIMARY_COMMANDS = []\n",
      },
    },
  });
  assert.match(open.assistant, /python3 scripts\/apply_migration.py --dry-run/);
  assert.match(open.assistant, /CREATE TABLE orders/);
  assert.doesNotMatch(open.assistant, /run_task\.py/);
  const plan = planTurn({
    text: "把主命令改成 pytest -q",
    model: "gpt",
    project,
    placement: "revise",
    interaction: "plan",
  });
  assert.match(plan.assistant, /GPT · Plan/);
  assert.match(plan.assistant, /尚未修改文件/);
  assert.equal(plan.interaction, "plan");
});
