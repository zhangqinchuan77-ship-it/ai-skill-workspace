import assert from "node:assert/strict";
import test from "node:test";
import { codeCompletions } from "./complete.js";

const skill = {
  "my-skill/scripts/main.py": "def run(data):\n    name = data.get(\"name\")\n    return name\n",
};

test("suggests python keywords, builtins, and project functions while typing", () => {
  const typed = "pri";
  const result = codeCompletions({ path: "my-skill/scripts/main.py", files: skill, text: typed, caret: typed.length });
  assert.ok(result.items.some((item) => item.name === "print"));
  const call = "ru";
  const functions = codeCompletions({ path: "my-skill/scripts/next.py", files: skill, text: call, caret: call.length });
  const run = functions.items.find((item) => item.name === "run");
  assert.equal(run.kind, "function");
  assert.match(run.detail, /\(data\)/);
});

test("suggests imported members and call parameters", () => {
  const source = "import json\njson.lo";
  const members = codeCompletions({ path: "app.py", files: {}, text: source, caret: source.length });
  assert.ok(members.items.some((item) => item.name === "loads"));
  const call = "run(";
  const signature = codeCompletions({ path: "app.py", files: skill, text: call, caret: call.length });
  assert.equal(signature.signature, "run(data)");
});

test("skips strings and comments", () => {
  const quoted = "name = \"pri";
  assert.deepEqual(codeCompletions({ path: "app.py", files: skill, text: quoted, caret: quoted.length }).items, []);
  const comment = "# pri";
  assert.deepEqual(codeCompletions({ path: "app.py", files: skill, text: comment, caret: comment.length }).items, []);
});

test("suggests javascript functions", () => {
  const keyword = codeCompletions({ path: "app.js", files: {}, text: "fun", caret: 3 });
  assert.ok(keyword.items.some((item) => item.name === "function"));
  const source = "function greet(name) {}\ngre";
  const result = codeCompletions({ path: "app.js", files: {}, text: source, caret: source.length });
  const greet = result.items.find((item) => item.name === "greet");
  assert.equal(greet.kind, "function");
  assert.match(greet.detail, /\(name\)/);
});
