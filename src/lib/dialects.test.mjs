import assert from "node:assert/strict";
import test from "node:test";
import { planTurn, reapplyDialect } from "./generate.js";
import { scrubSecret } from "../../server/db-ping.js";

const project = {
  name: "skill-studio",
  origin: "starter",
  files: {
    "package.json": `${JSON.stringify({ name: "skill-studio", private: true, scripts: { dev: "vite" }, dependencies: { react: "^19.0.0" } })}\n`,
  },
  meta: { lang: "zh", type: "custom", typeLabel: "自定义业务", commands: [], name: "skill-studio" },
};

test("mysql, sqlite, sql server, and mongodb change the migration and omit secrets", () => {
  const secret = "page-only-db-password";
  const url = "mysql://app:page-only-db-password@db.internal/app";
  const mysql = planTurn({
    text: "写一个数据库技能：创建 users 表，包含 email 唯一约束，并给出 SQLAlchemy 模型。",
    model: "auto",
    project,
    dialect: "mysql",
    password: secret,
    url,
  });
  const sql = mysql.files["references/001_users.sql"];
  assert.match(sql, /AUTO_INCREMENT/);
  assert.match(sql, /UNIQUE KEY users_email_key \(email\)/);
  assert.match(mysql.preview.databaseOp, /MySQL/);
  assert.match(mysql.files["scripts/orm_snippet.py"], /sqlalchemy.dialects.mysql import BIGINT/);
  const blob = `${Object.values(mysql.files).join("\n")}\n${mysql.assistant}`;
  assert.equal(blob.includes(secret), false);
  assert.equal(blob.includes("db.internal"), false);

  const sqlite = reapplyDialect({ files: mysql.files, meta: mysql.meta, dialect: "sqlite", active: "references/001_users.sql" });
  assert.match(sqlite.files["references/001_users.sql"], /AUTOINCREMENT/);
  assert.match(sqlite.meta.databaseOp, /SQLite/);
  assert.doesNotMatch(sqlite.files["references/001_users.sql"], /timestamptz/);

  const mssql = reapplyDialect({ files: mysql.files, meta: mysql.meta, dialect: "mssql", active: "SKILL.md" });
  assert.match(mssql.files["references/001_users.sql"], /IDENTITY\(1,1\)/);
  assert.match(mssql.files["scripts/orm_snippet.py"], /NVARCHAR/);

  const mongo = reapplyDialect({ files: mysql.files, meta: mysql.meta, dialect: "mongodb", active: "SKILL.md" });
  const script = Object.entries(mongo.files).find(([path]) => path.endsWith(".mongo.js"));
  assert.ok(script);
  assert.match(script[1], /createIndex/);
  assert.match(mongo.files["scripts/orm_snippet.py"], /from pymongo import ASCENDING/);
  assert.equal(mongo.files["references/001_users.sql"], undefined);
  assert.equal(Object.values(mongo.files).join("\n").includes(secret), false);
});

test("a connection error does not keep the password", () => {
  const message = scrubSecret("connect ECONNREFUSED page-only-db-password@127.0.0.1:1", "page-only-db-password");
  assert.equal(message.includes("page-only-db-password"), false);
  assert.match(message, /••••/);
});
