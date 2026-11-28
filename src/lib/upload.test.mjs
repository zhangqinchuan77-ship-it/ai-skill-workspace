import assert from "node:assert/strict";
import test from "node:test";
import { acceptedUpload, looksBinary, mergeUpload } from "./upload.js";

test("an empty box takes the file and a filled box appends it", () => {
  assert.equal(acceptedUpload("notes.md"), true);
  assert.equal(acceptedUpload("picture.png"), false);
  for (const name of ["notes.yaml", "notes.yml", "notes.toml", "notes.xml", "notes.py", "notes.js", "notes.ts", "notes.sh", ".env"]) {
    assert.equal(acceptedUpload(name), true);
  }
  assert.equal(looksBinary("print('ok')\n"), false);
  assert.equal(looksBinary("a\u0000b"), true);
  assert.equal(mergeUpload("", "写一个数据库技能"), "写一个数据库技能");
  assert.equal(mergeUpload("已有描述\n", "第二段"), "已有描述\n\n第二段");
});
