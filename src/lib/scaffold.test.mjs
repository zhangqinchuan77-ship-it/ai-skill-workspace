import assert from "node:assert/strict";
import test from "node:test";
import { projectScaffold } from "./scaffold.js";

test("a new project scaffold is a named starter skill", () => {
  const { slug, files } = projectScaffold("Billing Desk");
  assert.equal(slug, "billing-desk");
  assert.deepEqual(Object.keys(files).sort(), [
    "SKILL.md",
    "assets/file-layout.txt",
    "package.json",
    "references/billing-desk.md",
    "scripts/run_skill.py",
  ]);
  assert.match(files["SKILL.md"], /name: billing-desk/);
  assert.match(files["SKILL.md"], /Billing Desk/);
  assert.match(files["SKILL.md"], /references\/billing-desk\.md/);
  assert.match(files["assets/file-layout.txt"], /references\/billing-desk\.md/);
  assert.equal(files["references/notes.md"], undefined);
  const billing = projectScaffold("Billing");
  assert.equal(Object.hasOwn(billing.files, "references/billing.md"), true);
  assert.match(billing.files["SKILL.md"], /references\/billing\.md/);
  assert.doesNotMatch(billing.files["SKILL.md"], /notes\.md/);
  assert.match(files["scripts/run_skill.py"], /dry-run/);
  assert.match(files["package.json"], /"name": "billing-desk"/);
  assert.doesNotMatch(Object.values(files).join("\n"), /localStorage|password|anthropic/);
});
