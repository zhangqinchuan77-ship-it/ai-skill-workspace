import assert from "node:assert/strict";
import test from "node:test";
import { languageServerInventory } from "./lsp.mjs";
import { mkdtempSync, mkdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { containerStartAllowed, devcontainerLaunch, localWorkspaceHost, pickDevcontainer, pluginEntryName, publicApiPath, remoteFolder, workspaceHost } from "../server.mjs";

test("language servers on this computer are discoverable", () => {
  const found = languageServerInventory();
  assert.ok(found.python.endsWith("server.js"));
  assert.ok(found.typescript.endsWith("tsserver.js"));
  assert.ok(found.rust.endsWith("rust-analyzer"));
});

test("workspace attach only accepts a localhost SSH host", () => {
  assert.equal(localWorkspaceHost("localhost"), "localhost");
  assert.equal(localWorkspaceHost("127.0.0.1"), "127.0.0.1");
  assert.equal(localWorkspaceHost("example.com"), "");
  assert.equal(localWorkspaceHost("git@github.com"), "");
});

test("a configured SSH host is accepted and GitHub is not probed", () => {
  assert.equal(workspaceHost("localhost"), "localhost");
  assert.equal(workspaceHost("dev.local"), "dev.local");
  assert.equal(workspaceHost("lab-user@dev.local"), "lab-user@dev.local");
  assert.equal(workspaceHost("git@github.com"), "");
  assert.equal(workspaceHost("bad host"), "");
});

test("a running dev container is used only when it is not an investPro container", () => {
  assert.equal(pickDevcontainer("investpro-web\nskill-lab\n"), "skill-lab");
  assert.equal(pickDevcontainer("investpro-api\n"), "");
});

test("account model asks are proxied and client keys are not part of the path", () => {
  assert.equal(publicApiPath("/api/model-config/ask"), true);
  assert.equal(publicApiPath("/api/model-config"), false);
  assert.equal(publicApiPath("/api/model-config/keys"), false);
});

test("only this folder's dev container can be started", () => {
  assert.equal(containerStartAllowed("/tmp/skill-lab"), true);
  assert.equal(containerStartAllowed("/Users/chuan/Desktop/investPro"), false);
  assert.equal(containerStartAllowed("/tmp/../etc"), false);
  const root = mkdtempSync(path.join(tmpdir(), "skill-studio-dev-"));
  mkdirSync(path.join(root, ".devcontainer"));
  writeFileSync(path.join(root, ".devcontainer", "compose.yml"), "services:\n  lab:\n    image: busybox\n");
  const blocked = devcontainerLaunch(root, "{\n  \"dockerComposeFile\": \"compose.yml\",\n  \"name\": \"investpro\"\n}\n");
  assert.equal(blocked, null);
  const plan = devcontainerLaunch(root, "{\n  \"dockerComposeFile\": \"compose.yml\"\n}\n");
  assert.equal(plan.command, "docker");
  assert.deepEqual(plan.args.slice(0, 3), ["compose", "-f", path.join(root, ".devcontainer", "compose.yml")]);
});

test("a remote folder and an extension page are explicit", () => {
  assert.equal(remoteFolder("/workspace/app"), "/workspace/app");
  assert.equal(remoteFolder("/tmp/../etc"), "");
  assert.equal(remoteFolder("relative"), "");
  assert.equal(pluginEntryName(["package.json", "webview/index.html"]), "webview/index.html");
  assert.equal(pluginEntryName(["index.html"]), "");
});
