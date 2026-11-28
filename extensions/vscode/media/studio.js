const api = typeof acquireVsCodeApi === "function" ? acquireVsCodeApi() : null;
const prices = { free: [0, 0], basic: [6, 60], pro: [15, 150], max: [29, 290] };
const fileNode = document.getElementById("studio-files");
let files = JSON.parse(fileNode.textContent);
let openDirs = new Set(["my-skill", "my-skill/tests"]);
let activePath = "";
let bill = "monthly";

const tree = document.getElementById("tree");
const chips = document.getElementById("project-chips");
const welcome = document.getElementById("welcome");
const editorFile = document.getElementById("editor-file");
const editorCode = document.getElementById("editor-code");
const editorTab = document.getElementById("editor-tab-name");
const outlineBody = document.getElementById("outline-body");
const panelBody = document.getElementById("panel-body");
const runLogs = [];
let runCount = 0;
let okCount = 0;

function post(message) {
  if (api) api.postMessage(message);
}

function dirsFrom(paths) {
  const dirs = new Set();
  for (const path of paths) {
    const parts = path.split("/");
    parts.pop();
    let current = "";
    for (const part of parts) {
      current = current ? `${current}/${part}` : part;
      dirs.add(current);
    }
  }
  return [...dirs];
}

function renderTree() {
  const paths = Object.keys(files).sort();
  const dirs = dirsFrom(paths);
  const rows = [];
  const seen = new Set();
  function walk(parent, depth) {
    const order = ["SKILL.md", "skill.yaml", "requirements.txt", "scripts", "references", "assets", "tests", "sub-skill-a", "main.py", "overview.md", "example.json", "test_main.py"];
    const names = new Set();
    for (const dir of dirs) {
      if (dir.split("/").slice(0, -1).join("/") !== parent) continue;
      names.add(dir.split("/").pop());
    }
    for (const path of paths) {
      const parts = path.split("/");
      if (parts.slice(0, -1).join("/") !== parent) continue;
      names.add(parts.pop());
    }
    for (const name of [...names].sort((a, b) => (order.indexOf(a) + 1 || 99) - (order.indexOf(b) + 1 || 99) || a.localeCompare(b))) {
      const path = parent ? `${parent}/${name}` : name;
      if (seen.has(path)) continue;
      seen.add(path);
      const isDir = dirs.includes(path);
      rows.push({ path, name, depth, isDir });
      if (isDir && openDirs.has(path)) walk(path, depth + 1);
    }
  }
  walk("", 0);
  tree.replaceChildren();
  for (const row of rows) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = `depth-${Math.min(row.depth, 2)}${activePath === row.path ? " is-on" : ""}`;
    button.setAttribute("role", "treeitem");
    button.dataset.path = row.path;
    button.dataset.dir = row.isDir ? "true" : "false";
    const chevron = document.createElement("span");
    chevron.className = "chev";
    chevron.textContent = row.isDir ? (openDirs.has(row.path) ? "▾" : "▸") : "";
    button.append(chevron, document.createTextNode(row.name));
    tree.append(button);
  }
  renderChips();
}

function renderChips() {
  const paths = Object.keys(files);
  const root = paths[0]?.split("/")[0] || "my-skill";
  const preferred = [`${root}/scripts/main.py`, `${root}/SKILL.md`].filter((path) => files[path] != null);
  chips.replaceChildren();
  for (const path of preferred) {
    const name = path.split("/").pop();
    const dir = path.slice(0, Math.max(0, path.length - name.length - 1));
    const item = document.createElement("li");
    const button = document.createElement("button");
    button.type = "button";
    button.dataset.path = path;
    button.dataset.dir = "false";
    const strong = document.createElement("strong");
    strong.textContent = name;
    button.append(strong);
    if (dir) {
      const em = document.createElement("em");
      em.textContent = dir;
      button.append(em);
    }
    item.append(button);
    chips.append(item);
  }
}

function showFile(path) {
  if (files[path] == null) return;
  activePath = path;
  welcome.hidden = true;
  editorFile.hidden = false;
  editorTab.textContent = path.split("/").pop();
  editorCode.textContent = files[path];
  const heads = String(files[path]).split("\n").filter((line) => /^#{1,3} /.test(line) || /^def |^class /.test(line));
  outlineBody.replaceChildren();
  const title = document.createElement("p");
  title.textContent = path;
  outlineBody.append(title);
  if (!heads.length) {
    const empty = document.createElement("p");
    empty.textContent = "No symbols in this file.";
    outlineBody.append(empty);
  } else {
    for (const line of heads) {
      const item = document.createElement("p");
      item.textContent = line.replace(/^#+\s/, "");
      outlineBody.append(item);
    }
  }
  renderTree();
  post({ type: "openFile", path });
}

function showWelcome() {
  activePath = "";
  welcome.hidden = false;
  editorFile.hidden = true;
  outlineBody.replaceChildren();
  const first = document.createElement("p");
  first.textContent = "No outline yet.";
  const second = document.createElement("p");
  second.textContent = "Open a file to see its outline.";
  outlineBody.append(first, second);
  renderTree();
}

function setBill(next) {
  bill = next;
  document.getElementById("bill-monthly").setAttribute("aria-pressed", next === "monthly" ? "true" : "false");
  document.getElementById("bill-yearly").setAttribute("aria-pressed", next === "yearly" ? "true" : "false");
  const index = next === "yearly" ? 1 : 0;
  for (const card of document.querySelectorAll(".plan-card")) {
    const amount = prices[card.dataset.plan][index];
    card.querySelector(".plan-price").textContent = `$${amount}`;
    card.querySelector(".plan-cycle").textContent = next === "yearly" ? "Per year, priced as 10 months" : "Per month";
  }
}

function setRail(id) {
  for (const button of document.querySelectorAll(".activity button")) {
    const on = button.dataset.rail === id;
    button.classList.toggle("is-on", on);
    button.setAttribute("aria-pressed", on ? "true" : "false");
  }
  for (const pane of document.querySelectorAll(".side-main")) pane.hidden = pane.dataset.pane !== id;
  if (id === "run") document.getElementById("request").focus();
}

function setTab(id) {
  for (const button of document.querySelectorAll(".side-tabs button")) {
    const on = button.dataset.tab === id;
    button.classList.toggle("is-on", on);
    button.setAttribute("aria-selected", on ? "true" : "false");
  }
  document.getElementById("details-process").hidden = id !== "process";
  document.getElementById("details-preview").hidden = id !== "preview";
  document.getElementById("details-chart").hidden = id !== "chart";
}

function clockNow() {
  return new Date().toTimeString().slice(0, 8);
}

function renderRunLogs() {
  const list = document.getElementById("run-log");
  const empty = document.getElementById("log-empty");
  list.replaceChildren();
  if (!runLogs.length) {
    empty.hidden = false;
    list.hidden = true;
    return;
  }
  empty.hidden = true;
  list.hidden = false;
  for (const item of runLogs) {
    const row = document.createElement("li");
    const badge = document.createElement("span");
    badge.className = "log-badge";
    badge.textContent = item.badge;
    const time = document.createElement("time");
    time.textContent = item.at;
    const text = document.createElement("span");
    text.textContent = item.text;
    row.append(badge, time, text);
    list.append(row);
  }
  list.scrollTop = list.scrollHeight;
}

function recordRun(text) {
  const ok = /exit 0/.test(text) && !/exit 1/.test(text);
  runCount += 1;
  if (ok) okCount += 1;
  document.getElementById("run-state").textContent = ok ? "Completed" : "Failed";
  document.getElementById("run-pip").classList.toggle("is-bad", !ok);
  document.getElementById("run-meta").textContent = `${((okCount / runCount) * 100).toFixed(1)}% · ${runCount}`;
  const at = clockNow();
  for (const line of String(text || "").split("\n").filter(Boolean)) {
    runLogs.push({ badge: /exit 1|fail/i.test(line) ? "ERROR" : "STATUS", at, text: line });
  }
  renderRunLogs();
}

function showOutput(text, title) {
  for (const button of document.querySelectorAll(".panel-tabs button")) {
    const on = button.dataset.bottom === "output";
    button.classList.toggle("is-on", on);
    button.setAttribute("aria-selected", on ? "true" : "false");
  }
  panelBody.hidden = false;
  panelBody.textContent = title ? `${title}\n${text}` : text;
  if (/exit [01]/.test(text)) recordRun(text);
}

function replaceFiles(next) {
  files = next && Object.keys(next).length ? next : files;
  const root = Object.keys(files)[0]?.split("/")[0];
  openDirs = new Set(root ? [root] : []);
  showWelcome();
}

document.body.addEventListener("click", (event) => {
  const menuButton = event.target.closest(".menu > button");
  if (menuButton) {
    const menu = menuButton.parentElement;
    const open = menu.classList.toggle("is-open");
    menu.querySelector(".menu-pop").hidden = !open;
    menuButton.setAttribute("aria-expanded", open ? "true" : "false");
    return;
  }
  if (!event.target.closest(".menu")) {
    const menu = document.querySelector(".menu");
    menu.classList.remove("is-open");
    menu.querySelector(".menu-pop").hidden = true;
    menu.querySelector("button").setAttribute("aria-expanded", "false");
  }
  const action = event.target.closest("[data-action]")?.dataset.action;
  if (action === "new") {
    post({ type: "newProject" });
    if (!api) {
      const name = window.prompt("Project name", "my-skill");
      if (name) replaceFiles({ [`${name}/SKILL.md`]: `# ${name}\n` });
    }
    return;
  }
  if (action === "open") {
    post({ type: "openProject" });
    return;
  }
  if (action === "subscribe") {
    post({ type: "subscribe", plan: event.target.dataset.plan, billing: bill });
    showOutput("Checkout stays on the Skill Studio account. This button does not charge a card.", "Skill Studio");
    return;
  }
  if (action === "search") return setRail("search");
  if (action === "focus-run") return setRail("run");
  if (action === "focus-details") return setTab("process");
  if (action === "focus-side") return setRail("files");
  if (action === "focus-editor") return document.getElementById("editor").scrollIntoView();
  if (action === "help") {
    showOutput("Skill Studio: Open restores this window. New Project writes SKILL.md and scripts/run_skill.py into the current workspace.", "Help");
  }
  if (action === "clear-logs") {
    runLogs.length = 0;
    renderRunLogs();
    return;
  }
  const rail = event.target.closest(".activity button")?.dataset.rail;
  if (rail) setRail(rail);
  const tab = event.target.closest(".side-tabs button")?.dataset.tab;
  if (tab) setTab(tab);
  const bottom = event.target.closest(".panel-tabs button")?.dataset.bottom;
  if (bottom) {
    for (const button of document.querySelectorAll(".panel-tabs button")) {
      const on = button === event.target.closest(".panel-tabs button");
      button.classList.toggle("is-on", on);
      button.setAttribute("aria-selected", on ? "true" : "false");
    }
    const labels = { problems: "No problems.", output: panelBody.textContent || "No output yet.", debug: "No debug session.", terminal: "Terminal output appears after Run." };
    panelBody.hidden = false;
    if (bottom !== "output" || !panelBody.textContent) panelBody.textContent = labels[bottom];
  }
  const item = event.target.closest(".tree button, .editor-welcome-files button");
  if (item?.dataset.path) {
    if (item.dataset.dir === "true") {
      if (openDirs.has(item.dataset.path)) openDirs.delete(item.dataset.path);
      else openDirs.add(item.dataset.path);
      renderTree();
    } else showFile(item.dataset.path);
  }
});

document.getElementById("bill-monthly").addEventListener("click", () => setBill("monthly"));
document.getElementById("bill-yearly").addEventListener("click", () => setBill("yearly"));
document.getElementById("close-file").addEventListener("click", showWelcome);
document.getElementById("file-search").addEventListener("input", (event) => {
  const query = event.target.value.trim().toLowerCase();
  const results = document.getElementById("search-results");
  results.replaceChildren();
  for (const path of Object.keys(files).sort()) {
    if (query && !path.toLowerCase().includes(query)) continue;
    const button = document.createElement("button");
    button.type = "button";
    button.dataset.path = path;
    button.dataset.dir = "false";
    button.textContent = path;
    results.append(button);
  }
});
document.getElementById("composer").addEventListener("submit", (event) => {
  event.preventDefault();
  const text = document.getElementById("request").value.trim();
  const mode = document.getElementById("mode").value;
  const model = document.getElementById("model").value;
  post({ type: "run", text, mode, model, files, active: activePath || Object.keys(files).find((path) => path.endsWith("SKILL.md")) || "" });
  if (!api) showOutput(`$ preview ${mode} ${model}\n${text || "my-skill"}\nexit 0`, "Skill Studio");
  setTab("preview");
  document.getElementById("preview-copy").textContent = text ? `Waiting for approval: ${text}` : "Model edits appear here. Each batch waits for approval.";
});

window.addEventListener("message", (event) => {
  const message = event.data;
  if (!message || typeof message !== "object") return;
  if (message.type === "files") replaceFiles(message.files);
  if (message.type === "output") {
    showOutput(message.text || "", "Skill Studio");
    document.getElementById("preview-copy").textContent = message.ok ? "Preview passed." : "Preview finished.";
    setTab("preview");
  }
  if (message.type === "status") showOutput(message.text || "", "Skill Studio");
});

renderTree();
post({ type: "ready" });
