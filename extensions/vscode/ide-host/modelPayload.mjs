const VENDOR_MODEL_IDS = {
  "grok-4.7": "grok-4.7",
  "Grok 4.7": "grok-4.7",
  "grok-4.6": "grok-4.6",
  "Grok 4.6": "grok-4.6",
  "grok-5": "",
  "Grok 5 Preview": "",
  "gpt-6.2-astra": "gpt-6.2-astra",
  "GPT-6.2 Astra": "gpt-6.2-astra",
  "gpt-6.2-sol": "gpt-6.2-sol",
  "GPT-6.2 Sol": "gpt-6.2-sol",
  "claude-fable-5.2": "claude-fable-5-2",
  "Claude Fable 5.2": "claude-fable-5-2",
  "claude-fable-5-2": "claude-fable-5-2",
  "claude-opus-5.5": "claude-opus-5-5",
  "Claude Opus 5.5": "claude-opus-5-5",
  "claude-opus-5-5": "claude-opus-5-5",
  "gemini-4-neon": "gemini-4-neon",
  "Gemini 4 Neon": "gemini-4-neon",
  "gemini-4-carbon": "gemini-4-carbon",
  "Gemini 4 Carbon": "gemini-4-carbon",
  "deepseek-v4.1": "deepseek-flash",
  "DeepSeek V4.1": "deepseek-flash",
  "deepseek-flash": "deepseek-flash",
  "qwen4-max": "qwen4-max",
  "Qwen4-Max": "qwen4-max",
};

export function vendorModelId(model) {
  const text = String(model || "").trim();
  if (Object.prototype.hasOwnProperty.call(VENDOR_MODEL_IDS, text)) return VENDOR_MODEL_IDS[text];
  return text;
}

export function effortParam(value) {
  const key = String(value || "").trim().toLowerCase();
  if (key === "low" || key === "medium" || key === "high") return key;
  if (key === "extra high" || key === "max") return "high";
  return "";
}

export function contextTokens(context) {
  const text = String(context || "").trim().replace(/,/g, "");
  if (/^\d+$/.test(text)) return Number(text);
  const match = text.match(/^(\d+(?:\.\d+)?)([km])$/i);
  if (!match) return 0;
  return Math.round(Number(match[1]) * (match[2].toLowerCase() === "m" ? 1000000 : 1000));
}

export function promptLimit(context) {
  const tokens = contextTokens(context);
  if (!tokens) return 8000;
  return Math.max(2000, Math.min(tokens * 4, 100000));
}

export function modelPayload({ model, prompt, context, effort, fast }) {
  const body = {
    model: vendorModelId(model),
    messages: [{ role: "user", content: String(prompt || "").slice(0, promptLimit(context)) }],
  };
  const level = effortParam(effort);
  if (level) body.reasoning_effort = level;
  if (fast) body.service_tier = "priority";
  return body;
}

export function modelPayloadBase(payload) {
  return { model: payload.model, messages: payload.messages };
}
