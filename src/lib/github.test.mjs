import assert from "node:assert/strict";
import test from "node:test";
import { findRemoteSkills, parseRepo } from "./github.js";

test("parse a github repo and find skills in both layouts", () => {
  assert.deepEqual(parseRepo("https://github.com/octocat/Hello-World.git"), { owner: "octocat", name: "Hello-World" });
  assert.deepEqual(parseRepo("octocat/Hello-World"), { owner: "octocat", name: "Hello-World" });
  assert.equal(parseRepo("not a repo"), null);
  const skills = findRemoteSkills([
    "README.md",
    ".cursor/skills/alpha/SKILL.md",
    ".cursor/skills/alpha/scripts/run.py",
    "cursor/skills/beta/SKILL.md",
  ]);
  assert.deepEqual(
    skills.map((item) => item.name),
    ["alpha", "beta"],
  );
  assert.equal(skills[0].root, ".cursor/skills/alpha/");
  assert.equal(skills[1].root, "cursor/skills/beta/");
});
