const TEXT_EXT = new Set(["md", "txt", "py", "js", "ts", "java", "go", "rs", "yaml", "yml", "json", "toml", "ini", "env", "csv", "xml", "sql", "sh", "html"])

export function fileExtension(name) {
  const clean = String(name || "").split("?")[0]
  const part = clean.split(".").pop().toLowerCase()
  return part === clean.toLowerCase() ? "" : part
}

export function canReadText(name) {
  return TEXT_EXT.has(fileExtension(name))
}

export function skillName(text) {
  const latin = String(text || "").toLowerCase().match(/[a-z][a-z0-9-]{1,24}/)
  if (latin) return latin[0]
  return "generated-skill"
}

export function isMultiSkill(text) {
  const value = String(text || "")
  return /多层级|子技能|两个技能|多个技能|parent\/child|multiple skills/i.test(value) || (value.match(/技能/g) || []).length > 1
}

export function schemaFor(db) {
  const base = String(db.database || db.name || "app").replace(/[^A-Za-z0-9_]/g, "_").toLowerCase() || "app"
  if (db.type === "Redis") return [{ name: `${base}:keys`, columns: ["key", "type", "ttl"] }]
  if (db.type === "Elasticsearch") return [{ name: `${base}-index`, columns: ["_id", "title", "body"] }]
  if (db.type === "MongoDB") return [{ name: "users", columns: ["_id", "email", "status"] }, { name: "orders", columns: ["_id", "userId", "total"] }]
  return [
    { name: "users", columns: ["id", "email", "status"] },
    { name: `${base}_records`, columns: ["id", "name", "created_at"] },
  ]
}

export function testDatabase(form) {
  if (!form.name.trim()) return { ok: false, message: "Enter a connection name." }
  if (!form.type) return { ok: false, message: "Choose a database type." }
  if (form.type !== "SQLite" && !form.host.trim()) return { ok: false, message: "Enter a host." }
  const schema = schemaFor(form)
  const message = form.type === "SQLite"
    ? "SQLite can run in this browser."
    : `${form.type} ${form.host}:${form.port || ""} passed the form check. This page cannot open a live network connection.`
  return { ok: true, message, schema }
}

function scriptFor(name, text, db) {
  const note = String(text || "").replace(/\\/g, "\\\\").replace(/"/g, '\\"').replace(/\s+/g, " ").trim().slice(0, 120)
  const query = db
    ? db.type === "MongoDB"
      ? `client["${db.database || "app"}"].users.find({})`
      : db.type === "Redis"
        ? `client.keys("*")`
        : `SELECT id, email, status FROM users`
    : ""
  const connect = !db
    ? "    return {\"ok\": True, \"request\": payload}"
    : db.type === "SQLite"
      ? `    import sqlite3\n    conn = sqlite3.connect("${db.database || ":memory:"}")\n    rows = conn.execute("${query}").fetchall()\n    return {"ok": True, "rows": rows, "request": payload}`
      : `    # ${db.type} ${db.host}:${db.port} / ${db.database}\n    # ${query}\n    return {"ok": True, "database": "${db.name}", "request": payload}`
  return `"""${name}: ${note}"""\n\ndef run(payload=None):\n    payload = payload or {}\n${connect}\n\n\nif __name__ == "__main__":\n    print(run({"request": "${note}"}))\n`
}

export function buildSkillFiles({ text, contexts = [], databases = [] }) {
  const name = skillName(text)
  const multi = isMultiSkill(text)
  const roots = multi ? [`MY-SKILL/${name}/ingest`, `MY-SKILL/${name}/report`] : [`MY-SKILL/${name}`]
  const db = databases[0]
  const summary = String(text || "").replace(/\s+/g, " ").trim().slice(0, 180)
  const contextList = contexts.map((item) => `- ${item.name}`).join("\n") || "- none"
  const schema = db ? schemaFor(db).map((table) => `- ${table.name}(${table.columns.join(", ")})`).join("\n") : "- none"
  const files = {}
  roots.forEach((root, index) => {
    const leaf = root.split("/").pop()
    files[`${root}/SKILL.md`] = `---\nname: ${leaf}\ndescription: "${summary}"\n---\n# ${leaf}\n\n## Steps\n\n1. Read the request and attached context.\n2. ${db ? `Query ${db.name}.` : "Read the local context."}\n3. Write the result.\n\n## Context\n\n${contextList}\n\n## Schema\n\n${schema}\n`
    files[`${root}/skill.yaml`] = `name: ${leaf}\ndescription: ${summary}\nentry: scripts/main.py\nsteps:\n  - read context\n  - ${db ? "query database" : "transform input"}\n  - write result\nlevel: ${index + 1}\n`
    files[`${root}/scripts/main.py`] = scriptFor(leaf, summary, db)
    files[`${root}/references/guide.md`] = `# ${leaf}\n\n${summary}\n\n${contextList}\n`
    files[`${root}/assets/template.txt`] = `Request: {{request}}\nSkill: ${leaf}\n`
  })
  if (multi) {
    files[`MY-SKILL/${name}/SKILL.md`] = `---\nname: ${name}\ndescription: "${summary}"\n---\n# ${name}\n\nCalls the child skills in order.\n\n1. ingest\n2. report\n`
  }
  return { name, multi, files }
}

export function addedLines(content) {
  const lines = String(content || "").replace(/\n$/, "").split("\n").filter((line) => line.trim()).slice(0, 8)
  const body = lines.map((line) => `│ + ${line}`).join("\n")
  return `┌─ 新增 ${lines.length} 行 ──────────────┐\n${body}\n└──────────────────────────────┘`
}
