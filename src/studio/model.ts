export type NodeType = 'file' | 'folder'

export interface FSNode {
  id: string
  parentId: string | null
  name: string
  type: NodeType
  expanded?: boolean
  content?: string
  order: number
}

export const ROOT_ID = 'root'
export const WORKSPACE = '/Users/chuan/Desktop/skill-studio'

export const SKILL_YAML = `# Skill configuration
name: greeting
version: 1.0.0
description: A simple skill to greet users

trigger:
  type: intent
  value: greet

config:
  language: en

runtime:
  entrypoint: main.greet
  requirements: []

metadata:
  author: Skill Studio
  license: MIT
# End of skill configuration
`

export const MAIN_PY = `"""Greeting skill. Call run() to execute it."""

def greet(name: str = "there") -> str:
    """Return a short greeting."""
    return f"Hello, {name}."


def run(payload: dict | None = None) -> dict:
    data = payload or {}
    message = greet(str(data.get("name", "there")))
    return {"skill": "greeting", "message": message}


if __name__ == "__main__":
    print(run({"name": "Skill Studio"})["message"])
`

export const README_MD = `# Greeting

A simple skill that greets the user.

## Run

Open the Process panel and press Run, or call \`run()\` from \`main.py\`.
`

export function seedNodes(): FSNode[] {
  return [
    { id: ROOT_ID, parentId: null, name: 'MY SKILLS', type: 'folder', expanded: true, order: 0 },
    { id: 'dot-skill', parentId: ROOT_ID, name: '.skill', type: 'folder', expanded: true, order: 1 },
    { id: 'skills', parentId: ROOT_ID, name: 'skills', type: 'folder', expanded: true, order: 2 },
    { id: 'greeting', parentId: 'skills', name: 'greeting', type: 'folder', expanded: true, order: 1 },
    { id: 'skill-yaml', parentId: 'greeting', name: 'skill.yaml', type: 'file', order: 1, content: SKILL_YAML },
    { id: 'main-py', parentId: 'greeting', name: 'main.py', type: 'file', order: 2, content: MAIN_PY },
    { id: 'readme', parentId: 'greeting', name: 'README.md', type: 'file', order: 3, content: README_MD },
    { id: 'data', parentId: ROOT_ID, name: 'data', type: 'folder', expanded: false, order: 3 },
    { id: 'sample', parentId: 'data', name: 'sample.txt', type: 'file', order: 1, content: 'name: Skill Studio\n' },
    { id: 'utils', parentId: ROOT_ID, name: 'utils', type: 'folder', expanded: false, order: 4 },
    { id: 'helpers', parentId: 'utils', name: 'helpers.py', type: 'file', order: 1, content: 'def clip(text: str, limit: int = 80) -> str:\n    text = " ".join(text.split())\n    return text if len(text) <= limit else text[: limit - 1] + "…"\n' },
    { id: 'gitignore', parentId: ROOT_ID, name: '.gitignore', type: 'file', order: 5, content: '__pycache__/\n.venv/\nnode_modules/\ndist/\n.DS_Store\n' },
    { id: 'requirements', parentId: ROOT_ID, name: 'requirements.txt', type: 'file', order: 6, content: '# Skill runtime\npyyaml>=6.0\n' },
  ]
}

export function childrenOf(nodes: FSNode[], parentId: string) {
  return nodes.filter(node => node.parentId === parentId).sort((a, b) => a.order - b.order || a.name.localeCompare(b.name))
}

export function findNode(nodes: FSNode[], id: string) {
  return nodes.find(node => node.id === id)
}

export function relativePath(nodes: FSNode[], id: string): string {
  const parts: string[] = []
  let current = findNode(nodes, id)
  while (current && current.id !== ROOT_ID) {
    parts.unshift(current.name)
    current = current.parentId ? findNode(nodes, current.parentId) : undefined
  }
  return parts.join('/')
}

export function absolutePath(nodes: FSNode[], id: string) {
  const relative = relativePath(nodes, id)
  return relative ? `${WORKSPACE}/${relative}` : WORKSPACE
}

export function parentFolderId(nodes: FSNode[], id: string) {
  const node = findNode(nodes, id)
  if (!node) return ROOT_ID
  return node.type === 'folder' ? node.id : node.parentId || ROOT_ID
}

export function isDescendant(nodes: FSNode[], id: string, ancestorId: string): boolean {
  let current = findNode(nodes, id)
  while (current) {
    if (current.id === ancestorId) return true
    current = current.parentId ? findNode(nodes, current.parentId) : undefined
  }
  return false
}

export function languageOf(name: string) {
  if (name.endsWith('.yaml') || name.endsWith('.yml')) return 'YAML'
  if (name.endsWith('.py')) return 'Python'
  if (name.endsWith('.md')) return 'Markdown'
  if (name.endsWith('.json')) return 'JSON'
  if (name.endsWith('.txt')) return 'Plain Text'
  if (name.startsWith('.git')) return 'Ignore'
  return 'Text'
}

export function fileKind(name: string): 'yaml' | 'python' | 'markdown' | 'json' | 'text' {
  if (name.endsWith('.yaml') || name.endsWith('.yml')) return 'yaml'
  if (name.endsWith('.py')) return 'python'
  if (name.endsWith('.md')) return 'markdown'
  if (name.endsWith('.json')) return 'json'
  return 'text'
}

export type DiffKind = 'same' | 'add' | 'del' | 'mod'

export interface DiffLine {
  kind: DiffKind
  text: string
  before?: string
}

export function diffLines(before: string, after: string): DiffLine[] {
  const a = before.replace(/\n$/, '').split('\n')
  const b = after.replace(/\n$/, '').split('\n')
  const n = a.length
  const m = b.length
  const dp = Array.from({ length: n + 1 }, () => Array(m + 1).fill(0))
  for (let i = n - 1; i >= 0; i -= 1) {
    for (let j = m - 1; j >= 0; j -= 1) dp[i][j] = a[i] === b[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1])
  }
  const raw: DiffLine[] = []
  let i = 0
  let j = 0
  while (i < n && j < m) {
    if (a[i] === b[j]) {
      raw.push({ kind: 'same', text: a[i] })
      i += 1
      j += 1
    } else if (dp[i + 1][j] >= dp[i][j + 1]) {
      raw.push({ kind: 'del', text: a[i] })
      i += 1
    } else {
      raw.push({ kind: 'add', text: b[j] })
      j += 1
    }
  }
  while (i < n) raw.push({ kind: 'del', text: a[i++] })
  while (j < m) raw.push({ kind: 'add', text: b[j++] })
  const merged: DiffLine[] = []
  for (let k = 0; k < raw.length; k += 1) {
    const next = raw[k + 1]
    if (raw[k].kind === 'del' && next?.kind === 'add') {
      merged.push({ kind: 'del', text: raw[k].text })
      merged.push({ kind: 'mod', text: next.text, before: raw[k].text })
      k += 1
    } else merged.push(raw[k])
  }
  return merged
}

function escapeHtml(value: string) {
  return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
}

const PY_KEYWORDS = new Set(['def', 'return', 'if', 'else', 'elif', 'for', 'while', 'import', 'from', 'as', 'class', 'None', 'True', 'False', 'in', 'or', 'and', 'not', 'with', 'lambda', 'pass'])
const PY_FUNCS = new Set(['greet', 'run', 'print', 'str', 'dict'])

function highlightPython(line: string) {
  let html = ''
  let index = 0
  while (index < line.length) {
    const char = line[index]
    if (char === '#') {
      html += `<span class="tok-comment">${escapeHtml(line.slice(index))}</span>`
      break
    }
    if ((char === 'f' || char === 'F') && (line[index + 1] === '"' || line[index + 1] === "'")) {
      const quote = line[index + 1]
      let end = index + 2
      while (end < line.length && line[end] !== quote) end += 1
      html += `<span class="tok-string">${escapeHtml(line.slice(index, Math.min(line.length, end + 1)))}</span>`
      index = end + 1
      continue
    }
    if (char === '"' || char === "'") {
      let end = index + 1
      while (end < line.length && line[end] !== char) end += 1
      html += `<span class="tok-string">${escapeHtml(line.slice(index, Math.min(line.length, end + 1)))}</span>`
      index = end + 1
      continue
    }
    if (/[A-Za-z_]/.test(char)) {
      let end = index + 1
      while (end < line.length && /\w/.test(line[end])) end += 1
      const word = line.slice(index, end)
      const kind = PY_KEYWORDS.has(word) ? 'tok-keyword' : PY_FUNCS.has(word) ? 'tok-fn' : ''
      html += kind ? `<span class="${kind}">${escapeHtml(word)}</span>` : escapeHtml(word)
      index = end
      continue
    }
    if (/\d/.test(char)) {
      let end = index + 1
      while (end < line.length && /[\d.]/.test(line[end])) end += 1
      html += `<span class="tok-num">${escapeHtml(line.slice(index, end))}</span>`
      index = end
      continue
    }
    html += escapeHtml(char)
    index += 1
  }
  return html
}

function highlightYamlValue(value: string) {
  const matched = value.match(/^(\s*)([\s\S]*)$/)
  if (!matched || !matched[2]) return escapeHtml(value)
  const hash = matched[2].search(/\s#/)
  const text = hash >= 0 ? matched[2].slice(0, hash) : matched[2]
  const comment = hash >= 0 ? matched[2].slice(hash) : ''
  const trimmed = text.trim()
  const kind = /^-?\d+(?:\.\d+)?$/.test(trimmed) ? 'tok-num' : /^(true|false|null)$/.test(trimmed) ? 'tok-keyword' : 'tok-string'
  return `${escapeHtml(matched[1])}<span class="${kind}">${escapeHtml(text)}</span>${comment ? `<span class="tok-comment">${escapeHtml(comment)}</span>` : ''}`
}

export function highlightLine(line: string, language: string) {
  if (language === 'Python') return highlightPython(line)
  if (language === 'YAML' || language === 'JSON') {
    if (line.trim().startsWith('#')) return `<span class="tok-comment">${escapeHtml(line)}</span>`
    const matched = line.match(/^(\s*)([A-Za-z0-9_.-]+)(\s*:)(.*)$/)
    if (matched) return `${escapeHtml(matched[1])}<span class="tok-key">${escapeHtml(matched[2])}</span><span class="tok-punct">${escapeHtml(matched[3])}</span>${highlightYamlValue(matched[4])}`
    return highlightYamlValue(line)
  }
  if (language === 'Markdown') {
    if (/^#{1,6}\s/.test(line)) return `<span class="tok-key">${escapeHtml(line)}</span>`
    if (line.trim().startsWith('```')) return `<span class="tok-comment">${escapeHtml(line)}</span>`
    return escapeHtml(line).replace(/`[^`]+`/g, match => `<span class="tok-string">${match}</span>`)
  }
  return escapeHtml(line)
}

export function highlightCode(content: string, language: string) {
  return content.split('\n').map(line => highlightLine(line, language) || '&nbsp;').join('\n')
}

export function cursorFromIndex(text: string, index: number) {
  const safe = Math.max(0, Math.min(index, text.length))
  const slice = text.slice(0, safe)
  const lines = slice.split('\n')
  return { line: lines.length, column: lines[lines.length - 1].length + 1 }
}

export function outlineOf(content: string, language: string) {
  const rows: { line: number; label: string; depth: number }[] = []
  content.split('\n').forEach((line, index) => {
    if (language === 'YAML' || language === 'JSON') {
      const matched = line.match(/^(\s*)([A-Za-z0-9_.-]+)\s*:/)
      if (matched) rows.push({ line: index + 1, label: matched[2], depth: Math.floor(matched[1].length / 2) })
    } else if (language === 'Python') {
      const matched = line.match(/^(\s*)(?:def|class)\s+([A-Za-z_][\w]*)/)
      if (matched) rows.push({ line: index + 1, label: matched[2], depth: Math.floor(matched[1].length / 4) })
    } else if (language === 'Markdown') {
      const matched = line.match(/^(#{1,6})\s+(.*)$/)
      if (matched) rows.push({ line: index + 1, label: matched[2], depth: matched[1].length - 1 })
    }
  })
  return rows
}

export function skillFolders(nodes: FSNode[]) {
  return childrenOf(nodes, 'skills').filter(node => node.type === 'folder')
}

export function oneLine(value: string, limit = 72) {
  const text = value.replace(/\s+/g, ' ').trim()
  return text.length > limit ? `${text.slice(0, limit - 1)}…` : text
}

export function rewriteSkillYaml(content: string, description: string) {
  const next = oneLine(description, 90)
  if (/^description:.*$/m.test(content)) return content.replace(/^description:.*$/m, `description: ${next}`)
  return `${content.replace(/\s*$/, '')}\ndescription: ${next}\n`
}

export function rewritePython(content: string, description: string) {
  const note = oneLine(description, 48).replace(/"/g, "'")
  const replacement = `return f"Hello, {name}. ${note}"`
  if (content.includes('return f"Hello, {name}."')) return content.replace('return f"Hello, {name}."', replacement)
  return `${content.replace(/\s*$/, '')}\n\n# Applied: ${note}\n`
}

export function rewriteReadme(content: string, description: string) {
  const note = oneLine(description, 120)
  return `${content.replace(/\s*$/, '')}\n\n## Latest change\n\n${note}\n`
}
