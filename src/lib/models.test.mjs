import assert from "node:assert/strict";
import test from "node:test";
import { planTurn } from "./generate.js";
import { PROVIDERS, addCustomModel, readCustomModels, writeCustomModels } from "./models.js";

test("a custom model keeps Agent styles and stays out of the skill files", () => {
  const list = addCustomModel([], { name: "Haiku", provider: "anthropic" });
  assert.equal(list[0].style, "claude");
  const again = addCustomModel(list, { name: "Haiku", provider: "openai" });
  assert.equal(again[1].id, "haiku-2");
  assert.equal(again[1].style, "gpt");
  const storage = new Map();
  const memory = {
    getItem: (key) => storage.get(key) ?? null,
    setItem: (key, value) => storage.set(key, value),
  };
  writeCustomModels(memory, list);
  assert.deepEqual(readCustomModels(memory)[0], { id: "haiku", label: "Haiku", provider: "anthropic", style: "claude" });
  assert.doesNotMatch(storage.values().next().value, /localStorage|SKILL\.md/);

  const plan = planTurn({
    text: "Write a review skill for pull requests",
    model: "claude",
    modelLabel: "Haiku",
    interaction: "agent",
    project: {
      name: "skill-studio",
      origin: "starter",
      files: { "package.json": '{"name":"skill-studio","private":true}\n' },
      meta: { lang: "en", name: "skill-studio" },
    },
  });
  const packed = Object.entries(plan.files)
    .map(([path, text]) => `${path}\n${text}`)
    .join("\n");
  assert.match(plan.assistant, /Haiku · Agent/);
  assert.match(packed, /Model: Haiku/);
  assert.doesNotMatch(packed, /anthropic|localStorage/);
  assert.doesNotMatch(plan.files["package.json"] || "", /Haiku|anthropic/);

  assert.deepEqual(PROVIDERS.map((item) => item.label), ["OpenAI", "Anthropic", "Google", "xAI", "Mistral", "Cohere", "Groq", "Custom"]);
  const mistral = addCustomModel([], { name: "Mistral Small", provider: "mistral" });
  assert.equal(mistral[0].provider, "mistral");
  assert.equal(mistral[0].style, "auto");
  assert.equal(mistral[0].id, "mistral-small");
});
