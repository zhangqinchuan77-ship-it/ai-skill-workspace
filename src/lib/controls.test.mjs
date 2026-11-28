import assert from "node:assert/strict";
import test from "node:test";
import { advanceConfirm, buildBatch, diffLines, envConfig, failurePreview, importedSkill, isDatabaseWrite, isProdDeploy, parseBatch, zipFiles } from "./controls.js";

test("a follow-up diff shows additions and removals", () => {
  const rows = diffLines("alpha\nkeep\n", "beta\nkeep\nmore\n");
  assert.ok(rows.some((row) => row.kind === "del" && row.text === "alpha"));
  assert.ok(rows.some((row) => row.kind === "add" && row.text === "beta"));
  assert.ok(rows.some((row) => row.kind === "add" && row.text === "more"));
  assert.ok(rows.some((row) => row.kind === "same" && row.text === "keep"));
});

test("failure preview names the step, rollback, and error", () => {
  const failure = failurePreview({ checkCommand: "python3 scripts/deploy_check.py --dry-run" });
  assert.match(failure.step, /deploy_check/);
  assert.match(failure.rollback, /unchanged/);
  assert.match(failure.error, /exit 1/);
});

test("prod changes the preview host and flags", () => {
  assert.equal(envConfig("dev").host, "dev.internal");
  assert.equal(envConfig("prod").host, "prod.internal");
  assert.match(envConfig("prod").flags, /--env=prod/);
});

test("confirm commits only on the second yes", () => {
  const first = advanceConfirm({ kind: "delete", step: 1, path: "notes.txt" });
  assert.equal(first.commit, false);
  assert.equal(first.pending.step, 2);
  const second = advanceConfirm(first.pending);
  assert.equal(second.commit, true);
  assert.equal(second.pending, null);
});

test("a batch description creates one root per skill", () => {
  const items = parseBatch("Create a deploy skill and a review skill");
  assert.deepEqual(items.map((item) => item.id), ["deploy", "review"]);
  assert.equal(parseBatch("Create a deploy skill that reuses npm run build and npm run deploy."), null);
  const plan = buildBatch(parseBatch("批量：部署和审查"), { meta: {} }, { style: "auto", label: "Auto" });
  assert.ok(plan.files["deploy/SKILL.md"]);
  assert.ok(plan.files["review/SKILL.md"]);
  assert.equal(plan.files["SKILL.md"], undefined);
});

test("import and zip do not need a disk path", () => {
  const skill = importedSkill("---\nname: billing\ndescription: \"Bills an order.\"\n---\n# Billing\n");
  assert.equal(skill.path, "billing/SKILL.md");
  const zip = zipFiles({ "billing/SKILL.md": skill.content });
  assert.equal(zip[0], 0x50);
  assert.equal(zip[1], 0x4b);
  assert.equal(isDatabaseWrite("Database operation: CREATE TABLE users."), true);
  assert.equal(isProdDeploy("prod", "python3 scripts/deploy_check.py --dry-run"), true);
  assert.equal(isProdDeploy("dev", "python3 scripts/deploy_check.py --dry-run"), false);
});
