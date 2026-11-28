import assert from "node:assert/strict";
import test from "node:test";
import { planTurn } from "./generate.js";
import { accountAskBody, accountAskMessage, executeSql, proposeLocalEdit, reviewConfirmState, simulateRun } from "./runPreview.js";

const project = {
  name: "skill-studio",
  origin: "starter",
  files: {
    "package.json": `${JSON.stringify({ name: "skill-studio", private: true, scripts: { dev: "vite", build: "vite build" } })}\n`,
  },
  meta: { lang: "zh", type: "custom", typeLabel: "自定义业务", commands: [], name: "skill-studio" },
};

test("a local edit replaces the first string when no model answers", () => {
  assert.equal(proposeLocalEdit('print("hello")\n', '把问候改成 "ready"', "main.py"), 'print("ready")\n');
});

test("a local edit renames an identifier when no model answers", () => {
  assert.equal(proposeLocalEdit("def run(data):\n    return data\n", "把 run 改成 start", "main.py"), "def start(data):\n    return data\n");
});

test("a local edit can delete a function, change its return, or add an import", () => {
  const source = "def run(data):\n    return data\n\ndef other():\n    return 1\n";
  assert.equal(proposeLocalEdit(source, "删除函数 other", "main.py"), "def run(data):\n    return data\n");
  assert.equal(proposeLocalEdit(source, "把 run 的返回值改成 None", "main.py"), "def run(data):\n    return None\n\ndef other():\n    return 1\n");
  assert.equal(proposeLocalEdit("def run(data):\n    return data\n", "添加导入 json", "main.py"), "import json\ndef run(data):\n    return data\n");
});

test("a signed-in account edit does not send a client model key", () => {
  const body = accountAskBody("把问候改成 ready");
  assert.deepEqual(Object.keys(body).sort(), ["auto_select", "max_tokens", "prompt", "temperature", "top_p"]);
  assert.equal(body.auto_select, true);
  assert.equal(accountAskBody("  "), null);
  assert.equal(accountAskMessage({ error: "missing sk-abcdefghijklmnopqrstuvwxyz" }), "missing ");
});

test("a model edit can be confirmed only after the batch finishes streaming", () => {
  assert.deepEqual(reviewConfirmState("streaming"), { visible: true, ready: false });
  assert.deepEqual(reviewConfirmState("pending"), { visible: true, ready: true });
  assert.deepEqual(reviewConfirmState("applied"), { visible: false, ready: false });
  assert.deepEqual(reviewConfirmState(undefined), { visible: false, ready: false });
});

test("database preview shows result rows for the created table", () => {
  const plan = planTurn({
    text: "写一个数据库技能：创建 users 表，包含 email 唯一约束，并给出 SQLAlchemy 模型。",
    model: "auto",
    project,
  });
  const run = simulateRun(plan.files, "SKILL.md");
  assert.equal(run.ok, true, run.steps.map((step) => step.output).join("\n"));
  const sql = run.steps.find((step) => step.kind === "sql");
  assert.ok(sql);
  assert.match(sql.output, /CREATE TABLE users/);
  const columns = sql.tables.find((table) => table.caption.includes("columns"));
  assert.deepEqual(
    columns.rows.map((row) => row[0]),
    ["id", "email", "created_at"],
  );
  const data = sql.tables.find((table) => table.caption.startsWith("SELECT *"));
  assert.deepEqual(data.columns, ["id", "email", "created_at"]);
  assert.deepEqual(data.rows, []);
});

test("deploy preview prints reused commands and passes", () => {
  const plan = planTurn({
    text: "为订单服务写一个部署技能，复用 npm run build 和 npm run deploy",
    model: "auto",
    project,
  });
  const run = simulateRun(plan.files, "SKILL.md");
  assert.equal(run.ok, true);
  const script = run.steps.find((step) => step.label.endsWith("deploy_check.py"));
  assert.match(script.output, /\+ npm run build/);
  assert.match(script.output, /\+ npm run deploy/);
  assert.match(script.output, /exit 0/);
});

test("seed sql returns the inserted row", () => {
  const result = executeSql("INSERT INTO users (email) VALUES ('ada@example.com');");
  assert.equal(result.ok, true);
  const table = result.tables.find((item) => item.caption.startsWith("SELECT *"));
  assert.deepEqual(table.columns, ["email"]);
  assert.deepEqual(table.rows, [["ada@example.com"]]);
});

test("sqlite engine returns real table rows", async (t) => {
  const { runSqliteSql } = await import("./sqliteRun.js");
  let result;
  try {
    result = await runSqliteSql(
      "CREATE TABLE users (id integer PRIMARY KEY AUTOINCREMENT, email text NOT NULL, created_at text NOT NULL DEFAULT (datetime('now')));",
    );
  } catch (error) {
    if (/Cannot find package/.test(error.message)) {
      t.skip(error.message);
      return;
    }
    throw error;
  }
  assert.equal(result.ok, true);
  const columns = result.tables.find((table) => table.caption.endsWith(" columns"));
  assert.deepEqual(
    columns.rows.map((row) => row[0]),
    ["id", "email", "created_at"],
  );
});
