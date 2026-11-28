let sqlPromise;

async function loadSql() {
  if (!sqlPromise) {
    sqlPromise = (async () => {
      const initSqlJs = (await import("sql.js")).default;
      if (typeof window === "undefined") {
        const { createRequire } = await import("node:module");
        const { readFileSync } = await import("node:fs");
        const require = createRequire(import.meta.url);
        const wasmBinary = readFileSync(require.resolve("sql.js/dist/sql-wasm.wasm"));
        return initSqlJs({ wasmBinary });
      }
      const wasmUrl = (await import("sql.js/dist/sql-wasm.wasm?url")).default;
      return initSqlJs({ locateFile: () => wasmUrl });
    })();
  }
  return sqlPromise;
}

function quoteIdent(name) {
  if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(name)) throw new Error(`Illegal table name ${name}`);
  return name;
}

export function sqlStatements(source) {
  const lines = String(source || "").replace(/\r\n/g, "\n").replace(/\r/g, "\n").split("\n");
  const units = [];
  let buf = [];
  let start = 1;
  lines.forEach((line, index) => {
    if (!buf.length) start = index + 1;
    buf.push(line);
    if (!/;\s*$/.test(line.trim()) && index !== lines.length - 1) return;
    const text = buf.join("\n").trim();
    buf = [];
    if (!text || text.split("\n").every((item) => {
      const trimmed = item.trim();
      return !trimmed || trimmed.startsWith("--");
    })) return;
    units.push({ line: start, text });
  });
  return units;
}

export async function createSqlSession() {
  const SQL = await loadSql();
  const db = new SQL.Database();
  return {
    exec(script) {
      const result = db.exec(String(script || ""));
      return result.map((table) => {
        const head = (table.columns || []).join(" | ");
        const rows = (table.values || []).map((row) => row.map((cell) => (cell == null ? "" : String(cell))).join(" | ")).join("\n");
        return [head, rows].filter(Boolean).join("\n");
      }).join("\n");
    },
    close() {
      db.close();
    },
  };
}

export async function runSqliteSql(script) {
  const SQL = await loadSql();
  const db = new SQL.Database();
  try {
    db.exec(String(script || ""));
    const listed = db.exec("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name");
    const names = (listed[0]?.values || []).map((row) => String(row[0]));
    const tables = [];
    for (const name of names) {
      const ident = quoteIdent(name);
      const info = db.exec(`SELECT name, type FROM pragma_table_info('${ident}')`);
      tables.push({
        caption: `${name} columns`,
        columns: ["column_name", "data_type"],
        rows: (info[0]?.values || []).map((row) => [String(row[0]), String(row[1])]),
      });
      const data = db.exec(`SELECT * FROM ${ident}`);
      tables.push({
        caption: `SELECT * FROM ${name}`,
        columns: data[0]?.columns || (info[0]?.values || []).map((row) => String(row[0])),
        rows: (data[0]?.values || []).map((row) => row.map((cell) => (cell == null ? "" : String(cell)))),
      });
    }
    const columnTable = tables.find((table) => table.caption.endsWith(" columns"));
    return {
      ok: names.length > 0 || /CREATE|INSERT|SELECT/i.test(script),
      output: `SQLite ran in the browser.\n${names.length} table${names.length === 1 ? "" : "s"}\nexit 0`,
      tables,
      columns: columnTable?.columns || [],
      rows: columnTable?.rows || [],
    };
  } catch (error) {
    return {
      ok: false,
      output: `SQLite failed: ${error.message}\nexit 1`,
      tables: [],
      columns: [],
      rows: [],
    };
  } finally {
    db.close();
  }
}
