import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import { diffHunks, hunkPatch, localBareRemote } from "./gitWorkbench.js";

test("pull and push can use a local remote when none is configured", () => {
  assert.equal(localBareRemote("/tmp/skill-studio-preview"), "/tmp/skill-studio-remotes/skill-studio-preview.git");
  assert.equal(localBareRemote("/tmp/bad name"), "/tmp/skill-studio-remotes/badname.git");
});

test("one hunk can be staged without taking the rest of the file", () => {
  const root = mkdtempSync(path.join(tmpdir(), "skill-studio-hunk-"));
  const git = (args) => execFileSync("git", args, { cwd: root, encoding: "utf8" });
  git(["init", "-b", "main"]);
  writeFileSync(path.join(root, "main.py"), "def run():\n    first = 1\n    second = 2\n    return first\n");
  git(["add", "main.py"]);
  git(["-c", "user.email=skill-studio@localhost", "-c", "user.name=Skill Studio", "commit", "-m", "start"]);
  writeFileSync(path.join(root, "main.py"), "def run():\n    first = 4\n    second = 2\n    return first\n");
  const diff = git(["diff", "--no-ext-diff", "--", "main.py"]);
  const hunks = diffHunks(diff, "main.py");
  assert.equal(hunks.length, 1);
  writeFileSync(path.join(root, "hunk.patch"), hunkPatch("main.py", hunks[0]));
  git(["apply", "--cached", "--", "hunk.patch"]);
  const staged = git(["diff", "--cached", "--", "main.py"]);
  assert.match(staged, /-    first = 1/);
  assert.match(staged, /\+    first = 4/);
});
