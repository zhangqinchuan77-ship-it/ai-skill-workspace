import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const MONGO_SCRIPT = `
import socket, struct, sys
host, port, database = sys.argv[1], int(sys.argv[2]), sys.argv[3]

def cstring(text):
    return text.encode() + b"\\x00"

def encode(doc):
    body = b""
    for key, value in doc.items():
        if isinstance(value, bool):
            body += bytes([8]) + cstring(key) + (b"\\x01" if value else b"\\x00")
        elif isinstance(value, int):
            body += bytes([16]) + cstring(key) + struct.pack("<i", value)
        elif isinstance(value, str):
            raw = value.encode() + b"\\x00"
            body += bytes([2]) + cstring(key) + struct.pack("<i", len(raw)) + raw
        elif isinstance(value, dict):
            body += bytes([3]) + cstring(key) + encode(value)
        else:
            raise SystemExit("Unsupported value")
    return struct.pack("<i", len(body) + 5) + body + b"\\x00"

def decode(buf, start=0):
    size = struct.unpack_from("<i", buf, start)[0]
    pos = start + 4
    end = start + size - 1
    out = {}
    while pos < end:
        kind = buf[pos]
        pos += 1
        name_end = buf.index(b"\\x00", pos)
        name = buf[pos:name_end].decode()
        pos = name_end + 1
        if kind == 16:
            out[name] = struct.unpack_from("<i", buf, pos)[0]
            pos += 4
        elif kind == 18:
            out[name] = struct.unpack_from("<q", buf, pos)[0]
            pos += 8
        elif kind == 1:
            pos += 8
            out[name] = 0
        elif kind == 8:
            out[name] = buf[pos] == 1
            pos += 1
        elif kind == 2:
            length = struct.unpack_from("<i", buf, pos)[0]
            pos += 4
            out[name] = buf[pos:pos + length - 1].decode()
            pos += length
        elif kind in (3, 4):
            nested = struct.unpack_from("<i", buf, pos)[0]
            out[name] = decode(buf, pos)
            pos += nested
        elif kind == 7:
            pos += 12
        elif kind == 10:
            out[name] = None
        elif kind == 5:
            length = struct.unpack_from("<i", buf, pos)[0]
            pos += 5 + length
        else:
            raise SystemExit("Unread BSON type %s" % kind)
    return out

def call(sock, doc):
    payload = encode(doc)
    body = struct.pack("<i", 0) + bytes([0]) + payload
    sock.sendall(struct.pack("<iiii", 16 + len(body), 1, 0, 2013) + body)
    header = b""
    while len(header) < 16:
        chunk = sock.recv(16 - len(header))
        if not chunk:
            raise SystemExit("MongoDB closed the connection")
        header += chunk
    length = struct.unpack("<i", header[:4])[0]
    rest = b""
    while len(rest) < length - 16:
        chunk = sock.recv(length - 16 - len(rest))
        if not chunk:
            raise SystemExit("MongoDB closed the connection")
        rest += chunk
    if not rest or rest[4] != 0:
        raise SystemExit("MongoDB reply was not a document")
    return decode(rest, 5)

def names(value, found):
    if isinstance(value, dict):
        if isinstance(value.get("name"), str) and "type" in value:
            found.append(value["name"])
        for item in value.values():
            names(item, found)
    elif isinstance(value, list):
        for item in value:
            names(item, found)

try:
    sock = socket.create_connection((host, port), 4)
    try:
        hello = call(sock, {"hello": 1, "$db": "admin"})
        if hello.get("ok") != 1:
            raise SystemExit(hello.get("errmsg") or "MongoDB handshake failed")
        listed = call(sock, {"listCollections": 1, "nameOnly": True, "$db": database or "admin"})
        if listed.get("ok") != 1:
            raise SystemExit(listed.get("errmsg") or "Could not list collections")
        found = []
        names(listed, found)
        print("\\n".join(found))
    finally:
        sock.close()
except SystemExit:
    raise
except OSError as error:
    raise SystemExit(error.strerror or str(error))
`;

function runCommand(command, args, env, timeout = 8000) {
  return new Promise((resolve) => {
    const child = spawn(command, args, { env, timeout });
    let out = "";
    let err = "";
    const take = (chunk, current) => (current + chunk.toString("utf8")).slice(0, 20000);
    child.stdout.on("data", (chunk) => { out = take(chunk, out); });
    child.stderr.on("data", (chunk) => { err = take(chunk, err); });
    child.on("error", (error) => resolve({ ok: false, output: error.message }));
    child.on("close", (code) => resolve({ ok: code === 0, output: `${out}${err}`.trim() }));
  });
}

function safeName(value, label) {
  const text = String(value || "").trim();
  if (!text || /[\r\n\0]/.test(text) || text.length > 120) return "";
  if (label === "host" && !/^[A-Za-z0-9._-]+$/.test(text)) return "";
  if (label === "port" && !/^\d{1,5}$/.test(text)) return "";
  if ((label === "database" || label === "user") && !/^[A-Za-z0-9_$@.-]+$/.test(text)) return "";
  return text;
}

function groupColumns(rows) {
  const tables = new Map();
  for (const line of rows) {
    const [table, column] = line.split("\t");
    if (!table || !column) continue;
    if (!tables.has(table)) tables.set(table, []);
    tables.get(table).push(column);
  }
  return [...tables.entries()].map(([name, columns]) => ({ name, columns }));
}

export async function probeDatabase(body, { python, allowed }) {
  const type = String(body.type || "");
  const password = String(body.password || "");
  if (type === "SQLite") {
    const requested = String(body.database || "").trim() || ":memory:";
    const file = requested === ":memory:" ? ":memory:" : allowed(requested);
    if (!file) return { ok: false, message: "Choose a SQLite file inside your home folder or /tmp." };
    if (file !== ":memory:") fs.mkdirSync(path.dirname(file), { recursive: true });
    const result = await runCommand(python, ["-c", "import sqlite3,sys\npath=sys.argv[1]\nconn=sqlite3.connect(path)\nrows=conn.execute(\"select name from sqlite_master where type='table' and name not like 'sqlite_%' order by 1\").fetchall()\ncols=[]\nfor (name,) in rows:\n    cols.append(name+'\\t'+','.join(row[1] for row in conn.execute(f'pragma table_info({name})')))\nprint('\\n'.join(cols))", file]);
    if (!result.ok) return { ok: false, message: result.output || "SQLite connection failed" };
    const schema = result.output ? result.output.split("\n").filter(Boolean).map((line) => {
      const [name, columns] = line.split("\t");
      return { name, columns: columns ? columns.split(",") : [] };
    }) : [];
    return { ok: true, message: file === ":memory:" ? "Connected to SQLite in memory" : `Connected to ${file}`, schema };
  }
  const host = safeName(body.host, "host");
  const port = safeName(body.port, "port");
  const database = safeName(body.database, "database");
  const user = safeName(body.user, "user");
  if (!host || !port) return { ok: false, message: "Enter a host and port." };
  if (type === "PostgreSQL") {
    if (!database || !user) return { ok: false, message: "Enter the PostgreSQL database and user." };
    const env = { ...process.env, PGPASSWORD: password, PGCONNECT_TIMEOUT: "4" };
    const args = ["-w", "-h", host, "-p", port, "-U", user, "-d", database, "-v", "ON_ERROR_STOP=1", "-At", "-F", "\t", "-c"];
    const check = await runCommand("psql", [...args, "SELECT current_database()"], env);
    if (!check.ok) return { ok: false, message: check.output || "PostgreSQL connection failed" };
    if (body.action === "query" && String(body.sql || "").trim()) {
      const query = await runCommand("psql", [...args, String(body.sql).slice(0, 20000)], env, 12000);
      return query.ok ? { ok: true, message: "Query finished", output: query.output || "No rows", schema: [] } : { ok: false, message: query.output || "Query failed" };
    }
    const columns = await runCommand("psql", [...args, "SELECT table_name, column_name FROM information_schema.columns WHERE table_schema NOT IN ('pg_catalog','information_schema') ORDER BY table_name, ordinal_position"], env);
    const schema = columns.ok ? groupColumns(columns.output.split("\n").filter(Boolean)) : [];
    return { ok: true, message: `Connected to PostgreSQL database ${check.output.split("\n")[0] || database}`, schema };
  }
  if (type === "MongoDB") {
    const result = await runCommand(python, ["-c", MONGO_SCRIPT, host, port, database || "admin"]);
    if (!result.ok) return { ok: false, message: result.output || "MongoDB connection failed" };
    const schema = result.output ? result.output.split("\n").filter(Boolean).map((name) => ({ name, columns: [] })) : [];
    return { ok: true, message: `Connected to MongoDB ${host}:${port}/${database || "admin"}`, schema };
  }
  if (type === "Redis") {
    const result = await runCommand(python, ["-c", "import socket,sys\ns=socket.create_connection((sys.argv[1], int(sys.argv[2])), 4)\ns.sendall(b'PING\\r\\n')\ndata=s.recv(32)\ns.close()\nraise SystemExit(0 if data.startswith(b'+PONG') else data.decode(errors='replace'))", host, port]);
    return result.ok ? { ok: true, message: `Connected to Redis ${host}:${port}`, schema: [] } : { ok: false, message: result.output || "Redis connection failed" };
  }
  if (type === "MySQL") {
    return { ok: false, message: "MySQL client is not installed on this computer." };
  }
  return { ok: false, message: "Choose a database type." };
}
