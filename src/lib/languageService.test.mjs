import assert from "node:assert/strict";
import test from "node:test";
import { extractSelection } from "./languageService.js";

test("extract wraps the selected Python lines in a function", () => {
  const source = "def run(data):\n    value = data\n    return value\n";
  const start = source.indexOf("    value");
  const end = source.indexOf("    return");
  const next = extractSelection("scripts/main.py", source, start, end);
  assert.match(next, /value = extracted\(data\)/);
  assert.match(next, /def extracted\(data\):\n {4}value = data/);
  assert.match(next, /return value/);
});

test("extract keeps a selection with no outside names as a plain call", () => {
  const source = "def run():\n    value = 1\n    return value\n";
  const start = source.indexOf("    value");
  const end = source.indexOf("    return");
  const next = extractSelection("scripts/main.py", source, start, end);
  assert.match(next, /extracted\(\)/);
  assert.match(next, /def extracted\(\):/);
});
