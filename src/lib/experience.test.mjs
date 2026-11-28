import assert from "node:assert/strict";
import test from "node:test";
import {
  compareDescriptions,
  contextNote,
  frontmatterIssues,
  parallelLanes,
  previewNotes,
  reparentSkill,
  suggestTemplate,
  unwritten,
} from "./experience.js";

test("context names package.json scripts that exist", () => {
  const files = { "package.json": JSON.stringify({ scripts: { build: "vite build", deploy: "node deploy.js", lint: "eslint ." } }) };
  assert.match(contextNote(files, "reuse npm run build and npm run deploy"), /npm run build/);
  assert.match(contextNote(files, "reuse npm run build and npm run deploy"), /npm run deploy/);
  assert.equal(contextNote({}, "deploy"), "Context: no package.json scripts to reuse.");
});

test("suggests one template for deploy, review, test, docs, database, or git", () => {
  assert.equal(suggestTemplate("please deploy the service").id, "deploy");
  assert.equal(suggestTemplate("review the lint").id, "review");
  assert.equal(suggestTemplate("run pytest").id, "test");
  assert.equal(suggestTemplate("update the docs").id, "docs");
  assert.equal(suggestTemplate("database migration").id, "database");
  assert.equal(suggestTemplate("open a pull request").id, "git");
  assert.equal(suggestTemplate("hi"), null);
});

test("frontmatter warns when name or description is missing", () => {
  assert.deepEqual(frontmatterIssues("# Hello"), ["name", "description"]);
  assert.deepEqual(frontmatterIssues("---\nname: demo\n---\n"), ["description"]);
  assert.deepEqual(frontmatterIssues('---\nname: demo\ndescription: "Does a thing."\n---\n'), []);
});

test("preview notes include one risk and one missing step", () => {
  const notes = previewNotes("deploy");
  assert.match(notes.risk, /Risk:/);
  assert.match(notes.missing, /Missing step:/);
});

test("a parent with two children gets a lane for each child", () => {
  const write = [
    { path: "order-service/SKILL.md", content: "parent" },
    { path: "order-service/payment/SKILL.md", content: "pay" },
    { path: "order-service/payment/scripts/run_payment.py", content: "p" },
    { path: "order-service/shipping/SKILL.md", content: "ship" },
    { path: "order-service/shipping/scripts/run_shipping.py", content: "s" },
  ];
  const split = parallelLanes(write);
  assert.equal(split.parallel.length, 2);
  assert.deepEqual(split.parallel.map((lane) => lane.label).sort(), ["payment", "shipping"]);
  assert.equal(split.serial.length, 1);
  const files = { "order-service/SKILL.md": "parent", "order-service/payment/SKILL.md": "partial" };
  const left = unwritten(write, files);
  assert.equal(left.some((item) => item.path === "order-service/SKILL.md"), false);
  assert.equal(left.some((item) => item.path === "order-service/payment/SKILL.md"), true);
});

test("dragging a child onto another node reparents it and updates the call list", () => {
  const files = {
    "order-service/SKILL.md": "---\nname: order-service\ndescription: \"parent\"\n---\n# Order\n\n## Calls\n\n1. Call Payment with `order-service/payment/`.\n2. Call Shipping with `order-service/shipping/`.\n\n## Commands\n\n- `go`\n",
    "order-service/payment/SKILL.md": "---\nname: payment\ndescription: \"pay\"\n---\n# Payment\n",
    "order-service/payment/scripts/run_payment.py": "print(1)\n",
    "order-service/shipping/SKILL.md": "---\nname: shipping\ndescription: \"ship\"\n---\n# Shipping\n\n## Calls\n\n1. Run the check command and read the output.\n\n## Commands\n\n- `go`\n",
  };
  const charts = {
    flow: {
      nodes: [
        { id: "order-service/SKILL.md", path: "order-service/SKILL.md", label: "Order", depth: 1 },
        { id: "order-service/payment/SKILL.md", path: "order-service/payment/SKILL.md", label: "Payment", depth: 2 },
        { id: "order-service/shipping/SKILL.md", path: "order-service/shipping/SKILL.md", label: "Shipping", depth: 2 },
      ],
      edges: [
        { from: "order-service/SKILL.md", to: "order-service/payment/SKILL.md", title: "Payment", step: 1, label: "1. Payment" },
        { from: "order-service/SKILL.md", to: "order-service/shipping/SKILL.md", title: "Shipping", step: 2, label: "2. Shipping" },
      ],
    },
  };
  const result = reparentSkill(files, charts, "order-service/payment/SKILL.md", "order-service/shipping/SKILL.md");
  assert.ok(result.files["order-service/shipping/payment/SKILL.md"]);
  assert.equal(result.files["order-service/payment/SKILL.md"], undefined);
  assert.match(result.files["order-service/shipping/SKILL.md"], /Call Payment/);
  assert.doesNotMatch(result.files["order-service/SKILL.md"], /Payment/);
  assert.ok(result.charts.flow.edges.some((edge) => edge.from === "order-service/shipping/SKILL.md" && edge.to === "order-service/shipping/payment/SKILL.md"));
});

test("compare labels each column with the model name and stays local", () => {
  const result = compareDescriptions("Create a docs skill that updates the README.", { style: "gpt", label: "GPT" }, { style: "claude", label: "Claude" });
  assert.equal(result.left.model, "GPT");
  assert.equal(result.right.model, "Claude");
  assert.match(result.left.description, /Model: GPT/);
  assert.match(result.right.description, /Model: Claude/);
  assert.notEqual(result.left.description, result.right.description);
});
