export const PROVIDERS = [
  { id: "openai", label: "OpenAI", style: "gpt" },
  { id: "anthropic", label: "Anthropic", style: "claude" },
  { id: "google", label: "Google", style: "gpt" },
  { id: "xai", label: "xAI", style: "grok" },
  { id: "mistral", label: "Mistral", style: "auto" },
  { id: "cohere", label: "Cohere", style: "auto" },
  { id: "groq", label: "Groq", style: "auto" },
  { id: "custom", label: "Custom", style: "auto" },
];

export const MODEL_STORAGE_KEY = "skill-studio-models";

const BUILTIN = new Set(["auto", "composer", "gpt", "claude", "grok"]);

function providerOf(id) {
  return PROVIDERS.find((item) => item.id === id) || PROVIDERS.find((item) => item.id === "custom");
}

export function addCustomModel(list, { name, provider }) {
  const label = String(name || "").trim().slice(0, 40);
  if (!label) return list;
  const spec = providerOf(provider);
  let id = label.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 32) || "model";
  const taken = new Set([...(list || []).map((item) => item.id), ...BUILTIN]);
  if (taken.has(id)) {
    let n = 2;
    while (taken.has(`${id}-${n}`)) n += 1;
    id = `${id}-${n}`;
  }
  return [...(list || []), { id, label, provider: spec.id, style: spec.style }];
}

export function readCustomModels(storage) {
  if (!storage) return [];
  try {
    const raw = JSON.parse(storage.getItem(MODEL_STORAGE_KEY) || "[]");
    if (!Array.isArray(raw)) return [];
    return raw
      .filter((item) => item && item.id && item.label && PROVIDERS.some((provider) => provider.id === item.provider))
      .map((item) => {
        const spec = providerOf(item.provider);
        return { id: String(item.id), label: String(item.label).slice(0, 40), provider: spec.id, style: spec.style };
      });
  } catch {
    return [];
  }
}

export function writeCustomModels(storage, list) {
  storage.setItem(
    MODEL_STORAGE_KEY,
    JSON.stringify((list || []).map(({ id, label, provider }) => ({ id, label, provider }))),
  );
}
