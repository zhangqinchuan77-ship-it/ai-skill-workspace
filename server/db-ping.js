const DRIVERS = {
  postgres: "pg",
  mysql: "mysql2",
  mssql: "mssql",
  mongodb: "mongodb",
};

export function scrubSecret(message, secret) {
  const text = String(message || "");
  const hidden = String(secret || "").trim();
  if (!hidden) return text;
  return text.split(hidden).join("••••");
}

function fail(message) {
  return { ok: false, message };
}

export async function pingDatabase(body) {
  const type = String(body?.type || "");
  const host = String(body?.host || "").trim();
  const port = Number(body?.port);
  const database = String(body?.database || "");
  const user = String(body?.user || "");
  const password = String(body?.password || "");
  const url = String(body?.url || "").trim();
  if (type === "sqlite") return { ok: true, message: "SQLite runs in the browser and does not go through the server." };
  if (!DRIVERS[type]) return fail("Unsupported database type.");
  if (!url && !host) return fail("No host. No default account was filled in.");
  if (!url && (!Number.isInteger(port) || port < 1 || port > 65535)) return fail("No usable port. No default account was filled in.");
  try {
    if (type === "postgres") await pingPostgres({ host, port, database, user, password, url });
    else if (type === "mysql") await pingMysql({ host, port, database, user, password, url });
    else if (type === "mssql") await pingMssql({ host, port, database, user, password, url });
    else await pingMongo({ host, port, database, user, password, url });
    const where = url ? "connection URL" : `${host}:${port}`;
    return { ok: true, message: `Connected to ${type} (${where}). The password and URL were not written to a file.` };
  } catch (error) {
    const missing = error?.code === "ERR_MODULE_NOT_FOUND" || /Cannot find package|Cannot find module/.test(error?.message || "");
    if (missing) return fail(`Driver is not installed (${DRIVERS[type]}). The rest of the studio still works.`);
    const detail = scrubSecret(error?.message || "connection failed", password);
    const safe = scrubSecret(detail, url);
    const unreachable = /ECONNREFUSED|ENOTFOUND|ETIMEDOUT|timeout|EHOSTUNREACH|ECONNRESET/i.test(safe);
    const where = url ? "connection URL" : `${host}:${port}`;
    return fail(`${unreachable ? "Host unreachable or connection refused" : "Connection failed"} (${where}). ${safe}`.slice(0, 400));
  }
}

async function pingPostgres({ host, port, database, user, password, url }) {
  const { Client } = await import("pg");
  const client = new Client({
    connectionString: url || undefined,
    host: url ? undefined : host,
    port: url ? undefined : port,
    database: url ? undefined : database,
    user: url ? undefined : user,
    password: url ? undefined : password,
    connectionTimeoutMillis: 2000,
  });
  await client.connect();
  await client.end();
}

async function pingMysql({ host, port, database, user, password, url }) {
  const mysql = await import("mysql2/promise");
  const connection = await mysql.createConnection(
    url || { host, port, database, user, password, connectTimeout: 2000 },
  );
  await connection.ping();
  await connection.end();
}

async function pingMssql({ host, port, database, user, password, url }) {
  const sql = await import("mssql");
  const pool = url
    ? await sql.connect(url)
    : await sql.connect({
        server: host,
        port,
        user,
        password,
        database,
        connectionTimeout: 2000,
        options: { encrypt: false, trustServerCertificate: true },
      });
  await pool.close();
}

async function pingMongo({ host, port, database, user, password, url }) {
  const { MongoClient } = await import("mongodb");
  const auth = user ? `${encodeURIComponent(user)}:${encodeURIComponent(password)}@` : "";
  const target = url || `mongodb://${auth}${host}:${port}/${database || "admin"}?serverSelectionTimeoutMS=2000`;
  const client = new MongoClient(target, { serverSelectionTimeoutMS: 2000 });
  await client.connect();
  await client.db(database || "admin").command({ ping: 1 });
  await client.close();
}

export function attachDbPing(middlewares) {
  middlewares.use("/api/db-ping", (req, res) => {
    if (req.method !== "POST") {
      res.statusCode = 405;
      res.end(JSON.stringify({ ok: false, message: "Only POST is accepted." }));
      return;
    }
    const chunks = [];
    let size = 0;
    req.on("data", (chunk) => {
      size += chunk.length;
      if (size > 8000) {
        res.statusCode = 413;
        res.end(JSON.stringify({ ok: false, message: "Request is too large." }));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", async () => {
      let body = {};
      try {
        body = JSON.parse(Buffer.concat(chunks).toString("utf8") || "{}");
      } catch {
        res.statusCode = 400;
        res.end(JSON.stringify({ ok: false, message: "Request is not JSON." }));
        return;
      }
      const result = await pingDatabase(body);
      res.setHeader("content-type", "application/json; charset=utf-8");
      res.end(JSON.stringify(result));
    });
  });
}
