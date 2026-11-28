import assert from "node:assert/strict";
import test from "node:test";
import { hostedPluginPage, mergeEditorViews } from "./views.js";

test("an extension page is hosted by this site and keeps its welcome text", () => {
  assert.equal(hostedPluginPage("http://localhost:5197/plugin-ext/lab.tools/webview/index.html"), "http://localhost:5197/plugin-ext/lab.tools/webview/index.html");
  assert.equal(hostedPluginPage("http://127.0.0.1:5197/plugin-ext/lab.tools/index.html"), "");
  assert.equal(hostedPluginPage("https://example.com/webview/index.html"), "");
  const [view] = mergeEditorViews([{ id: "lab.view", name: "Lab", extensionName: "Lab", extensionId: "lab.tools", welcome: ["Open a file"] }]);
  assert.deepEqual(view.welcome, ["Open a file"]);
});
