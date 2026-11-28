export function localBareRemote(root) {
  const base = String(root || "").split("/").filter(Boolean).pop() || "workspace";
  const name = base.replace(/[^\w.-]/g, "") || "workspace";
  return `/tmp/skill-studio-remotes/${name}.git`;
}

export function diffHunks(diff, filePath) {
  const wanted = String(filePath || "");
  const hunks = [];
  let take = false;
  let current = null;
  const push = () => {
    if (current?.lines?.length > 1) hunks.push(current);
    current = null;
  };
  for (const line of String(diff || "").split("\n")) {
    const header = /^diff --git a\/(.+) b\/(.+)$/.exec(line);
    if (header) {
      push();
      take = header[1] === wanted || header[2] === wanted;
      continue;
    }
    if (!take) continue;
    if (line.startsWith("@@")) {
      push();
      current = { header: line, lines: [line] };
      continue;
    }
    if (!current || line.startsWith("index ") || line.startsWith("--- ") || line.startsWith("+++ ")) continue;
    current.lines.push(line);
  }
  push();
  return hunks.slice(0, 20);
}

export function hunkPatch(filePath, hunk) {
  const file = String(filePath || "").replace(/\\/g, "/");
  if (!file || file.split("/").includes("..") || !hunk?.header?.startsWith("@@")) return "";
  const body = (hunk.lines || []).filter((line, index) => index === 0 || /^[ +\-\\]/.test(line));
  if (body.length < 2) return "";
  return `diff --git a/${file} b/${file}\n--- a/${file}\n+++ b/${file}\n${body.join("\n")}\n`;
}
