export const DIALECTS = [
  { id: "postgres", label: "PostgreSQL", port: "5432", fields: ["host", "port", "database", "user", "password", "url"] },
  { id: "mysql", label: "MySQL", port: "3306", fields: ["host", "port", "database", "user", "password", "url"] },
  { id: "sqlite", label: "SQLite", port: "", fields: ["file"] },
  { id: "mssql", label: "SQL Server", port: "1433", fields: ["host", "port", "database", "user", "password", "url"] },
  { id: "mongodb", label: "MongoDB", port: "27017", fields: ["host", "port", "database", "user", "password", "url"] },
];

const KNOWN = new Set(DIALECTS.map((item) => item.id));

export function normalizeDialect(value) {
  const id = String(value || "postgres").toLowerCase();
  return KNOWN.has(id) ? id : "postgres";
}

export function dialectLabel(value) {
  const id = normalizeDialect(value);
  return DIALECTS.find((item) => item.id === id).label;
}

export function withTarget(sentence, dialect, lang) {
  const label = dialectLabel(dialect);
  if (lang === "en") return `${String(sentence).replace(/\.$/, "")}. Target database: ${label}.`;
  return `${String(sentence).replace(/。$/, "")}。目标数据库：${label}。`;
}

function colType(dialect, col) {
  if (col.sql === "bigint") {
    if (dialect === "sqlite") return "integer";
    return "bigint";
  }
  if (dialect === "mysql") return col.name === "email" ? "varchar(320)" : "varchar(200)";
  if (dialect === "mssql") return col.name === "email" ? "nvarchar(320)" : "nvarchar(200)";
  return "text";
}

function literal(col) {
  if (col.sql === "bigint") return "0";
  if (col.name === "email") return "'ada@example.com'";
  return "'sample'";
}

export function clientCommand(spec) {
  const path = spec.sqlPath;
  if (spec.dialect === "mysql") return `mysql --protocol=tcp -h "$MYSQL_HOST" -P "$MYSQL_PORT" -D "$MYSQL_DATABASE" < ${path}`;
  if (spec.dialect === "sqlite") return `sqlite3 "$SQLITE_PATH" < ${path}`;
  if (spec.dialect === "mssql") return `sqlcmd -S "$SQLSERVER_HOST" -d "$SQLSERVER_DATABASE" -i ${path}`;
  if (spec.dialect === "mongodb") return `mongosh "$MONGODB_URI" --file ${path}`;
  return `psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f ${path}`;
}

export function renderSql(spec) {
  const dialect = normalizeDialect(spec.dialect);
  const comment = `-- ${spec.operation}`;
  if (dialect === "mongodb") return renderMongo(spec, comment);
  if (spec.action === "drop") return `${comment}\n\nDROP TABLE ${spec.table};\n`;
  if (spec.action === "seed") {
    const col = spec.columns[0];
    return `${comment}\n\nINSERT INTO ${spec.table} (${col.name}) VALUES (${literal(col)});\n`;
  }
  if (spec.action === "alter") {
    const col = spec.alter;
    const type = colType(dialect, col);
    if (dialect === "mssql") return `${comment}\n\nALTER TABLE ${spec.table} ADD ${col.name} ${type};\n`;
    return `${comment}\n\nALTER TABLE ${spec.table} ADD COLUMN ${col.name} ${type};\n`;
  }
  if (spec.action === "index") {
    const col = spec.indexCol;
    const unique = col.unique ? "UNIQUE " : "";
    const guard = dialect === "mysql" || dialect === "mssql" ? "" : "IF NOT EXISTS ";
    return `${comment}\n\nCREATE ${unique}INDEX ${guard}${col.constraint} ON ${spec.table} (${col.name});\n`;
  }
  const uniques = spec.columns.filter((col) => col.unique);
  const lines = [comment, "", `CREATE TABLE ${spec.table} (`];
  if (dialect === "mysql") lines.push("    id bigint NOT NULL AUTO_INCREMENT PRIMARY KEY,");
  else if (dialect === "sqlite") lines.push("    id integer PRIMARY KEY AUTOINCREMENT,");
  else if (dialect === "mssql") lines.push("    id bigint IDENTITY(1,1) NOT NULL PRIMARY KEY,");
  else lines.push("    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,");
  for (const col of spec.columns) lines.push(`    ${col.name} ${colType(dialect, col)} NOT NULL,`);
  if (dialect === "mysql") lines.push(`    created_at datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6)${uniques.length ? "," : ""}`);
  else if (dialect === "sqlite") lines.push(`    created_at text NOT NULL DEFAULT (datetime('now'))${uniques.length ? "," : ""}`);
  else if (dialect === "mssql") lines.push(`    created_at datetime2 NOT NULL DEFAULT SYSUTCDATETIME()${uniques.length ? "," : ""}`);
  else lines.push(`    created_at timestamptz NOT NULL DEFAULT now()${uniques.length ? "," : ""}`);
  uniques.forEach((col, index) => {
    const comma = index === uniques.length - 1 ? "" : ",";
    if (dialect === "mysql") lines.push(`    UNIQUE KEY ${col.constraint} (${col.name})${comma}`);
    else lines.push(`    CONSTRAINT ${col.constraint} UNIQUE (${col.name})${comma}`);
  });
  lines.push(");", "");
  return lines.join("\n");
}

function renderMongo(spec, comment) {
  const lines = [comment, "", `const databaseName = process.env.MONGODB_DB || "app";`, "const database = db.getSiblingDB(databaseName);"];
  if (spec.action === "drop") {
    lines.push(`database.${spec.table}.drop();`, "");
    return lines.join("\n");
  }
  if (spec.action === "seed") {
    const col = spec.columns[0];
    const value = col.sql === "bigint" ? "0" : JSON.stringify(col.name === "email" ? "ada@example.com" : "sample");
    lines.push(`database.${spec.table}.insertOne({ ${col.name}: ${value} });`, "");
    return lines.join("\n");
  }
  if (spec.action === "alter" || spec.action === "index") {
    const col = spec.action === "alter" ? spec.alter : spec.indexCol;
    lines.push(`database.${spec.table}.createIndex({ ${col.name}: 1 }, { name: "${col.constraint}" });`, "");
    return lines.join("\n");
  }
  lines.push(`database.createCollection("${spec.table}");`);
  for (const col of spec.columns.filter((col) => col.unique)) {
    lines.push(`database.${spec.table}.createIndex({ ${col.name}: 1 }, { unique: true, name: "${col.constraint}" });`);
  }
  lines.push("");
  return lines.join("\n");
}

export function renderOrm(spec) {
  if (spec.action !== "create" && spec.action !== "alter") return null;
  if (spec.dialect === "mongodb") return renderPyMongo(spec);
  const className = modelClass(spec.table);
  if (spec.action === "alter") {
    const col = spec.alter;
    return [
      `"""Column added for ${dialectLabel(spec.dialect)}. This module does not connect."""`,
      "",
      "from sqlalchemy import String",
      "from sqlalchemy.orm import Mapped, mapped_column",
      "",
      `# ${spec.operation}`,
      `${col.name}: Mapped[str] = mapped_column(String(200), nullable=False)`,
      "",
    ].join("\n");
  }
  const lines = [
    `"""SQLAlchemy model for ${dialectLabel(spec.dialect)}. This module does not connect or create tables."""`,
    "",
  ];
  if (spec.dialect === "mysql") lines.push("from sqlalchemy import DateTime, String", "from sqlalchemy.dialects.mysql import BIGINT");
  else if (spec.dialect === "mssql") lines.push("from sqlalchemy import BigInteger, DateTime", "from sqlalchemy.dialects.mssql import NVARCHAR");
  else lines.push("from sqlalchemy import DateTime, Integer, String");
  lines.push("from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column", "", "", "class Base(DeclarativeBase):", "    pass", "", "", `class ${className}(Base):`, `    __tablename__ = "${spec.table}"`, "");
  if (spec.dialect === "mysql") lines.push("    id: Mapped[int] = mapped_column(BIGINT(unsigned=True), primary_key=True, autoincrement=True)");
  else if (spec.dialect === "mssql") lines.push("    id: Mapped[int] = mapped_column(BigInteger, primary_key=True, autoincrement=True)");
  else lines.push("    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)");
  for (const col of spec.columns) {
    if (spec.dialect === "mysql") lines.push(`    ${col.name}: Mapped[str] = mapped_column(String(${col.name === "email" ? 320 : 200}), nullable=False)`);
    else if (spec.dialect === "mssql") lines.push(`    ${col.name}: Mapped[str] = mapped_column(NVARCHAR(${col.name === "email" ? 320 : 200}), nullable=False)`);
    else lines.push(`    ${col.name}: Mapped[str] = mapped_column(String(${col.name === "email" ? 320 : 200}), nullable=False)`);
  }
  if (spec.dialect === "sqlite") lines.push("    created_at: Mapped[object] = mapped_column(DateTime, nullable=False)");
  else lines.push("    created_at: Mapped[object] = mapped_column(DateTime, nullable=False)");
  lines.push("");
  return lines.join("\n");
}

function renderPyMongo(spec) {
  const fields = ["id", ...spec.columns.map((col) => col.name), "created_at"];
  const unique = spec.columns.find((col) => col.unique);
  return [
    '"""PyMongo collection. This module does not connect."""',
    "",
    "from pymongo import ASCENDING",
    "",
    `# ${spec.operation}`,
    `COLLECTION = "${spec.table}"`,
    `FIELDS = ${JSON.stringify(fields)}`,
    unique ? `INDEX = {"keys": [("${unique.name}", ASCENDING)], "unique": True, "name": "${unique.constraint}"}` : "INDEX = None",
    "",
  ].join("\n");
}

function modelClass(table) {
  const base = table.endsWith("s") && table.length > 1 ? table.slice(0, -1) : table;
  return base.charAt(0).toUpperCase() + base.slice(1);
}
