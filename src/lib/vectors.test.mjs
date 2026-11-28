import assert from "node:assert/strict";
import test from "node:test";
import { planTurn } from "./generate.js";
import { applyVectorStore, vectorLine } from "./vectors.js";
import { pingVector } from "../../server/vector-ping.js";

test("choosing Qdrant names that store in the skill and leaves the key out", () => {
  const secret = "qdrant-page-key";
  const applied = applyVectorStore({
    files: { "SKILL.md": "---\nname: demo\n---\n\n# Demo\n", "package.json": '{"name":"demo"}\n' },
    store: "qdrant",
    active: "SKILL.md",
  });
  assert.equal(applied.line, vectorLine("qdrant"));
  assert.match(applied.files["SKILL.md"], /Database operation: use the Qdrant vector store\./);
  assert.doesNotMatch(applied.files["SKILL.md"], new RegExp(secret));
  assert.doesNotMatch(applied.files["package.json"], /Qdrant|qdrant/);

  const plan = planTurn({
    text: "Write a review skill for pull requests",
    model: "auto",
    interaction: "agent",
    vectorStore: "qdrant",
    project: {
      name: "skill-studio",
      origin: "starter",
      files: { "package.json": '{"name":"skill-studio","private":true}\n' },
      meta: { lang: "en", name: "skill-studio" },
    },
  });
  const packed = Object.values(plan.files).join("\n");
  assert.match(plan.files["SKILL.md"], /Database operation: use the Qdrant vector store\./);
  assert.doesNotMatch(packed, new RegExp(secret));
  assert.doesNotMatch(plan.files["package.json"] || "", /Qdrant/);
});

test("a vector test with no server reports the error and does not echo a key", async () => {
  const missing = await pingVector({ type: "qdrant" });
  assert.equal(missing.ok, false);
  assert.match(missing.message, /No URL/);

  const secret = "super-secret-vector-key";
  const down = await pingVector({ type: "qdrant", host: "127.0.0.1", port: 1, key: secret });
  assert.equal(down.ok, false);
  assert.match(down.message, /not reachable|ECONNREFUSED|EPERM|EACCES/i);
  assert.doesNotMatch(down.message, new RegExp(secret));
});
