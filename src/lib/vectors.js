export const VECTOR_STORES = [
  {
    id: "pinecone",
    label: "Pinecone",
    port: "443",
    fields: [
      { id: "url", label: "URL", placeholder: "https://index.pinecone.io" },
      { id: "key", label: "API key", secret: true, placeholder: "API key, this page only" },
      { id: "index", label: "Index", placeholder: "Index name" },
    ],
  },
  {
    id: "milvus",
    label: "Milvus",
    port: "19530",
    fields: [
      { id: "host", label: "Host", placeholder: "Host" },
      { id: "port", label: "Port", placeholder: "19530" },
      { id: "key", label: "Token", secret: true, placeholder: "Token, this page only" },
      { id: "collection", label: "Collection", placeholder: "Collection name" },
    ],
  },
  {
    id: "qdrant",
    label: "Qdrant",
    port: "6333",
    fields: [
      { id: "url", label: "URL", placeholder: "http://127.0.0.1:6333" },
      { id: "key", label: "API key", secret: true, placeholder: "API key, this page only" },
      { id: "collection", label: "Collection", placeholder: "Collection name" },
    ],
  },
  {
    id: "weaviate",
    label: "Weaviate",
    port: "8080",
    fields: [
      { id: "url", label: "URL", placeholder: "http://127.0.0.1:8080" },
      { id: "key", label: "API key", secret: true, placeholder: "API key, this page only" },
      { id: "collection", label: "Collection", placeholder: "Collection name" },
    ],
  },
  {
    id: "chroma",
    label: "Chroma",
    port: "8000",
    fields: [
      { id: "url", label: "URL", placeholder: "http://127.0.0.1:8000" },
      { id: "key", label: "Token", secret: true, placeholder: "Token, this page only" },
      { id: "collection", label: "Collection", placeholder: "Collection name" },
    ],
  },
  {
    id: "pgvector",
    label: "pgvector",
    port: "5432",
    fields: [
      { id: "url", label: "URL", secret: true, placeholder: "Postgres URL, this page only" },
      { id: "key", label: "Password", secret: true, placeholder: "Password, this page only" },
      { id: "collection", label: "Collection", placeholder: "Collection name" },
    ],
  },
];

export function vectorById(id) {
  return VECTOR_STORES.find((item) => item.id === id) || null;
}

export function vectorLabel(id) {
  return vectorById(id)?.label || "";
}

export function vectorLine(id) {
  const label = vectorLabel(id);
  return label ? `Database operation: use the ${label} vector store.` : "";
}

function skillPathFor(files, active) {
  const keys = Object.keys(files || {});
  const nested = String(active || "").match(/^((?:\.cursor|cursor)\/skills\/[^/]+\/)/);
  if (nested && keys.includes(`${nested[1]}SKILL.md`)) return `${nested[1]}SKILL.md`;
  if (keys.includes("SKILL.md")) return "SKILL.md";
  return keys.find((path) => path.endsWith("/SKILL.md")) || "";
}

export function stampSkillText(text, line) {
  const label = line.match(/use the (.+) vector store/)?.[1] || "";
  const named = label ? `Vector store: ${label}.` : line;
  let source = String(text || "");
  if (/^Database operation: use the .+ vector store\.$/m.test(source)) {
    source = source.replace(/^Database operation: use the .+ vector store\.$/m, line);
  } else if (/^Database operation:/m.test(source)) {
    source = source.replace(/^Database operation:.*$/m, (row) => {
      const base = row.replace(/\s*Vector store: [^.\n]+\.?/g, "").replace(/\s+$/, "");
      return `${base} ${named}`;
    });
  } else {
    const front = source.match(/^---\r?\n[\s\S]*?\r?\n---\r?\n/);
    source = front ? `${source.slice(0, front[0].length)}\n${line}\n${source.slice(front[0].length)}` : `${line}\n\n${source}`;
  }
  return source;
}

export function applyVectorStore({ files, store, active }) {
  const line = vectorLine(store);
  if (!line) return null;
  const path = skillPathFor(files, active);
  if (!path) return null;
  const next = { ...(files || {}) };
  next[path] = stampSkillText(next[path], line);
  return { files: next, line, focus: path };
}
