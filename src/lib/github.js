export function parseRepo(input) {
  const text = String(input || "").trim().replace(/\.git$/, "");
  const url = text.match(/github\.com[:/]([^/\s]+)\/([^/\s#]+)/i);
  if (url) return { owner: url[1], name: url[2] };
  const short = text.match(/^([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+)$/);
  if (short) return { owner: short[1], name: short[2] };
  return null;
}

export function findRemoteSkills(paths) {
  const found = [];
  for (const path of paths || []) {
    const match = String(path).match(/^((?:\.cursor|cursor)\/skills\/([^/]+))\/SKILL\.md$/);
    if (match) found.push({ name: match[2], root: `${match[1]}/`, skillPath: path });
  }
  return found;
}

async function explain(response) {
  if (response.status === 401) return "Authentication failed: the token was rejected. The token stays on this page and was not written to a file.";
  if (response.status === 403 || response.status === 429) return "GitHub refused the request (rate limit or permissions). The rest of the studio still works.";
  if (response.status === 404) return "Repository not found. A public repository can be read directly; a private one needs a valid token.";
  return `GitHub request failed: HTTP ${response.status}. The rest of the studio still works.`;
}

function headersFor(token) {
  const headers = { Accept: "application/vnd.github+json", "X-GitHub-Api-Version": "2022-11-28" };
  const value = String(token || "").trim();
  if (value) headers.Authorization = `Bearer ${value}`;
  return headers;
}

export async function connectRepo({ repo, token, branch }) {
  const parsed = parseRepo(repo);
  if (!parsed) throw new Error("Repository should be owner/name.");
  const headers = headersFor(token);
  const base = `https://api.github.com/repos/${parsed.owner}/${parsed.name}`;
  let repoResponse;
  try {
    repoResponse = await fetch(base, { headers });
  } catch (error) {
    throw new Error(`Network failed: ${error.message}. The rest of the studio still works.`);
  }
  if (!repoResponse.ok) throw new Error(await explain(repoResponse));
  const data = await repoResponse.json();
  const ref = branch || data.default_branch;
  const branchResponse = await fetch(`${base}/branches?per_page=100`, { headers });
  if (!branchResponse.ok) throw new Error(await explain(branchResponse));
  const branchData = await branchResponse.json();
  const treeResponse = await fetch(`${base}/git/trees/${encodeURIComponent(ref)}?recursive=1`, { headers });
  if (!treeResponse.ok) throw new Error(await explain(treeResponse));
  const tree = await treeResponse.json();
  const files = (tree.tree || []).filter((item) => item.type === "blob").map((item) => item.path);
  return {
    owner: parsed.owner,
    name: parsed.name,
    private: Boolean(data.private),
    defaultBranch: data.default_branch,
    branch: ref,
    branches: Array.isArray(branchData) ? branchData.map((item) => item.name) : [],
    files,
    truncated: Boolean(tree.truncated),
    skills: findRemoteSkills(files),
  };
}

function decodeBase64(value) {
  const binary = atob(value);
  const bytes = Uint8Array.from(binary, (char) => char.charCodeAt(0));
  return new TextDecoder().decode(bytes);
}

export async function fetchSkillFiles({ owner, name, root, ref, token, paths }) {
  const headers = headersFor(token);
  const wanted = (paths || []).filter((path) => path.startsWith(root));
  const files = {};
  for (const path of wanted) {
    const encoded = path.split("/").map(encodeURIComponent).join("/");
    const url = `https://api.github.com/repos/${owner}/${name}/contents/${encoded}?ref=${encodeURIComponent(ref)}`;
    let response;
    try {
      response = await fetch(url, { headers });
    } catch (error) {
      throw new Error(`Network failed: ${error.message}. The rest of the studio still works.`);
    }
    if (!response.ok) throw new Error(await explain(response));
    const data = await response.json();
    if (data.encoding !== "base64" || typeof data.content !== "string") throw new Error(`Could not read ${path}`);
    files[path] = decodeBase64(data.content.replace(/\n/g, ""));
  }
  return files;
}
