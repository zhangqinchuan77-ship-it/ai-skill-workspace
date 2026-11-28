import { useEffect, useMemo, useRef, useState } from 'react'
import Icon from './icons'
import {
  ROOT_ID, WORKSPACE, absolutePath, childrenOf, cursorFromIndex, diffLines, fileKind, findNode,
  highlightCode, isDescendant, languageOf, oneLine, outlineOf, parentFolderId, relativePath,
  rewritePython, rewriteReadme, rewriteSkillYaml, seedNodes, skillFolders, type DiffLine, type FSNode,
} from './model'

type SideTab = 'process' | 'preview' | 'chart'
type AuxTab = 'outline' | 'timeline' | 'bookmarks'
type Level = 'READ' | 'WRITE' | 'DIFF' | 'STATUS' | 'INFO' | 'ERROR'
type RunStatus = 'uptodate' | 'modifying' | 'success' | 'error'
type MenuState = { x: number; y: number; nodeId: string } | null
type TermLine = { id: string; text: string; kind: 'in' | 'out' | 'err' }
type TermTab = { id: string; title: string; cwd: string; lines: TermLine[] }
type LogItem = { id: string; time: string; level: Level; message: string }
type Bookmark = { fileId: string; line: number }
type TimelineItem = { id: string; time: string; label: string }
type RunPoint = { id: string; label: string; seconds: number; ok: boolean }

const FLOW = [
  { id: 'trigger', label: 'Trigger', icon: 'bolt' as const, tip: 'Receive the request' },
  { id: 'process', label: 'Process', icon: 'process' as const, tip: 'Read and change files' },
  { id: 'output', label: 'Output', icon: 'database' as const, tip: 'Write the result' },
  { id: 'complete', label: 'Complete', icon: 'check' as const, tip: 'Finish the run' },
]
const MODELS = ['GPT-4o', 'GPT-4.1', 'Claude', 'Local']
const PROJECTS = ['Personal Assistant', 'Support Bot', 'Research Desk']

const sleep = (ms: number) => new Promise(resolve => window.setTimeout(resolve, ms))
const uid = () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`
const stamp = () => new Date().toLocaleTimeString('en-GB', { hour12: false })
const typingTarget = (target: EventTarget | null) => {
  const element = target as HTMLElement | null
  return !!element && (element.tagName === 'INPUT' || element.tagName === 'TEXTAREA' || element.isContentEditable)
}

function iconFor(name: string): 'yaml' | 'python' | 'markdown' | 'json' | 'file' {
  const kind = fileKind(name)
  return kind === 'text' ? 'file' : kind
}

function starter(name: string) {
  if (name.endsWith('.py')) return `"""${name}"""\n\ndef run(payload: dict | None = None) -> dict:\n    return {"ok": True, "payload": payload or {}}\n`
  if (name.endsWith('.md')) return `# ${name.replace(/\.md$/, '')}\n\nDescribe this skill.\n`
  if (name.endsWith('.yaml') || name.endsWith('.yml')) return `name: ${name.replace(/\.ya?ml$/, '')}\ndescription: New skill\nruntime:\n  entrypoint: main.run\n`
  if (name.endsWith('.json')) return '{\n  \n}\n'
  return ''
}

function yamlField(content: string, key: string) {
  return content.match(new RegExp(`^\\s*${key}:\\s*(.+)$`, 'm'))?.[1]?.trim() || '—'
}

export default function App() {
  const [nodes, setNodes] = useState<FSNode[]>(seedNodes)
  const [selectedId, setSelectedId] = useState('skill-yaml')
  const [openIds, setOpenIds] = useState<string[]>(['skill-yaml', 'main-py', 'readme'])
  const [activeId, setActiveId] = useState('skill-yaml')
  const [cursor, setCursor] = useState({ line: 1, column: 1 })
  const [diffs, setDiffs] = useState<Record<string, DiffLine[]>>({})
  const [leftWidth, setLeftWidth] = useState(248)
  const [rightWidth, setRightWidth] = useState(332)
  const [termHeight, setTermHeight] = useState(220)
  const [leftOpen, setLeftOpen] = useState(() => window.innerWidth >= 980)
  const [rightOpen, setRightOpen] = useState(() => window.innerWidth >= 980)
  const [narrow, setNarrow] = useState(() => window.innerWidth < 980)
  const [menu, setMenu] = useState<MenuState>(null)
  const [creating, setCreating] = useState<{ parentId: string; type: 'file' | 'folder' } | null>(null)
  const [renaming, setRenaming] = useState<string | null>(null)
  const [draft, setDraft] = useState('')
  const [pendingDelete, setPendingDelete] = useState<string | null>(null)
  const [query, setQuery] = useState('')
  const [searchOpen, setSearchOpen] = useState(false)
  const [project, setProject] = useState(PROJECTS[0])
  const [projectOpen, setProjectOpen] = useState(false)
  const [sideTab, setSideTab] = useState<SideTab>('process')
  const [auxTab, setAuxTab] = useState<AuxTab>('outline')
  const [logs, setLogs] = useState<LogItem[]>([])
  const [status, setStatus] = useState<RunStatus>('uptodate')
  const [flowIndex, setFlowIndex] = useState(-1)
  const [flowDone, setFlowDone] = useState<number[]>([])
  const [flowError, setFlowError] = useState<number | null>(null)
  const [progress, setProgress] = useState(0)
  const [summary, setSummary] = useState({ lastRun: '—', duration: '—', output: '—' })
  const [description, setDescription] = useState('')
  const [skillId, setSkillId] = useState('greeting')
  const [model, setModel] = useState(MODELS[0])
  const [modelOpen, setModelOpen] = useState(false)
  const [skillOpen, setSkillOpen] = useState(false)
  const [terminalOpen, setTerminalOpen] = useState(false)
  const [terms, setTerms] = useState<TermTab[]>([{ id: 'term-1', title: 'main', cwd: 'greeting', lines: [{ id: uid(), text: `cd ${WORKSPACE}/skills/greeting`, kind: 'out' }] }])
  const [activeTerm, setActiveTerm] = useState('term-1')
  const [command, setCommand] = useState('')
  const [bookmarks, setBookmarks] = useState<Bookmark[]>([])
  const [timeline, setTimeline] = useState<TimelineItem[]>([])
  const [runs, setRuns] = useState<RunPoint[]>([])
  const [issues, setIssues] = useState(0)
  const [notice, setNotice] = useState('All systems go')
  const [minimized, setMinimized] = useState(false)
  const [closed, setClosed] = useState(false)
  const [treeFlash, setTreeFlash] = useState(false)
  const searchRef = useRef<HTMLInputElement>(null)
  const logRef = useRef<HTMLDivElement>(null)
  const editorRef = useRef<HTMLTextAreaElement>(null)
  const termRef = useRef<HTMLInputElement>(null)
  const busy = useRef(false)
  const naming = useRef(false)

  const active = findNode(nodes, activeId)
  const activeContent = active?.content ?? ''
  const activeLanguage = active ? languageOf(active.name) : 'Text'
  const activeDiff = diffs[activeId]
  const skills = skillFolders(nodes)
  const outline = active?.type === 'file' ? outlineOf(activeContent, activeLanguage) : []
  const matches = useMemo(() => {
    const needle = query.trim().toLowerCase()
    if (!needle) return []
    return nodes.filter(node => node.type === 'file' && node.name.toLowerCase().includes(needle)).slice(0, 8)
  }, [nodes, query])

  useEffect(() => {
    let wasNarrow = window.innerWidth < 980
    const onResize = () => {
      const next = window.innerWidth < 980
      setNarrow(next)
      if (next && !wasNarrow) {
        setLeftOpen(false)
        setRightOpen(false)
      }
      if (!next && wasNarrow) {
        setLeftOpen(true)
        setRightOpen(true)
      }
      wasNarrow = next
    }
    window.addEventListener('resize', onResize)
    return () => window.removeEventListener('resize', onResize)
  }, [])

  useEffect(() => {
    if (logRef.current) logRef.current.scrollTop = logRef.current.scrollHeight
  }, [logs])

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const meta = event.metaKey || event.ctrlKey
      if (meta && event.key.toLowerCase() === 'k') {
        event.preventDefault()
        searchRef.current?.focus()
        setSearchOpen(true)
      } else if (meta && event.shiftKey && event.key.toLowerCase() === 'n') {
        event.preventDefault()
        beginCreate('folder')
      } else if (meta && event.key.toLowerCase() === 'n') {
        event.preventDefault()
        beginCreate('file')
      } else if (event.key === 'F2') {
        event.preventDefault()
        beginRename(selectedId)
      } else if (meta && event.shiftKey && event.key.toLowerCase() === 'c' && !typingTarget(event.target)) {
        event.preventDefault()
        copyPath(selectedId, false)
      } else if (event.key === '`' && event.ctrlKey) {
        event.preventDefault()
        setTerminalOpen(open => !open)
      } else if ((event.key === 'Backspace' || event.key === 'Delete') && !typingTarget(event.target)) {
        if (selectedId !== ROOT_ID) setPendingDelete(selectedId)
      } else if (event.key === 'Escape') {
        setMenu(null)
        setSearchOpen(false)
        setProjectOpen(false)
        setSkillOpen(false)
        setModelOpen(false)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [selectedId])

  function pushLog(level: Level, message: string) {
    setLogs(prev => [...prev, { id: uid(), time: stamp(), level, message }])
  }

  function remember(label: string) {
    setTimeline(prev => [{ id: uid(), time: stamp(), label }, ...prev].slice(0, 20))
  }

  function openFile(id: string, line = 1) {
    const node = findNode(nodes, id)
    if (!node || node.type !== 'file') return
    setOpenIds(prev => prev.includes(id) ? prev : [...prev, id])
    setActiveId(id)
    setSelectedId(id)
    setCursor({ line, column: 1 })
    window.setTimeout(() => editorRef.current?.focus(), 0)
  }

  function closeTab(id: string) {
    setOpenIds(prev => {
      const next = prev.filter(item => item !== id)
      if (activeId === id) setActiveId(next[next.length - 1] || '')
      return next
    })
  }

  function toggleFolder(id: string) {
    setNodes(prev => prev.map(node => node.id === id ? { ...node, expanded: !node.expanded } : node))
  }

  function beginCreate(type: 'file' | 'folder', parentId = parentFolderId(nodes, selectedId)) {
    setCreating({ parentId, type })
    setDraft('')
    setMenu(null)
    setLeftOpen(true)
    setNodes(prev => prev.map(node => node.id === parentId ? { ...node, expanded: true } : node))
  }

  function commitCreate() {
    if (naming.current) return
    naming.current = true
    window.setTimeout(() => { naming.current = false }, 0)
    const name = draft.trim()
    if (!creating || !name) {
      setCreating(null)
      return
    }
    const id = uid()
    const node: FSNode = {
      id, parentId: creating.parentId, name, type: creating.type, expanded: true,
      order: Date.now(), content: creating.type === 'file' ? starter(name) : undefined,
    }
    setNodes(prev => [...prev.map(item => item.id === creating.parentId ? { ...item, expanded: true } : item), node])
    setCreating(null)
    setSelectedId(id)
    if (creating.type === 'file') {
      setOpenIds(prev => [...prev, id])
      setActiveId(id)
      remember(`Created ${name}`)
    }
  }

  function beginRename(id: string) {
    const node = findNode(nodes, id)
    if (!node || node.id === ROOT_ID) return
    setRenaming(id)
    setDraft(node.name)
    setMenu(null)
  }

  function commitRename() {
    if (naming.current) return
    naming.current = true
    window.setTimeout(() => { naming.current = false }, 0)
    const name = draft.trim()
    if (renaming && name) {
      setNodes(prev => prev.map(node => node.id === renaming ? { ...node, name } : node))
      remember(`Renamed to ${name}`)
    }
    setRenaming(null)
  }

  function removeNode(id: string) {
    const drop = new Set<string>()
    const visit = (current: string) => {
      drop.add(current)
      nodes.filter(node => node.parentId === current).forEach(node => visit(node.id))
    }
    visit(id)
    setNodes(prev => prev.filter(node => !drop.has(node.id)))
    setOpenIds(prev => prev.filter(item => !drop.has(item)))
    if (drop.has(activeId)) setActiveId(openIds.find(item => !drop.has(item)) || '')
    if (drop.has(selectedId)) setSelectedId(ROOT_ID)
    setPendingDelete(null)
    remember('Deleted a file')
  }

  async function copyPath(id: string, relative: boolean) {
    const value = relative ? relativePath(nodes, id) : absolutePath(nodes, id)
    try { await navigator.clipboard.writeText(value) } catch { /* clipboard may be denied */ }
    setNotice(relative ? 'Relative path copied' : 'Path copied')
    setMenu(null)
  }

  function moveNode(id: string, parentId: string) {
    setNodes(prev => {
      if (id === parentId || id === ROOT_ID || isDescendant(prev, parentId, id)) return prev
      const order = Math.max(0, ...prev.filter(node => node.parentId === parentId).map(node => node.order)) + 1
      return prev.map(node => node.id === id ? { ...node, parentId, order } : node.id === parentId ? { ...node, expanded: true } : node)
    })
    remember('Moved a file')
  }

  function updateContent(id: string, content: string) {
    setNodes(prev => prev.map(node => node.id === id ? { ...node, content } : node))
    setDiffs(prev => {
      if (!prev[id]) return prev
      const next = { ...prev }
      delete next[id]
      return next
    })
  }

  function placeCursor(text: string, index: number) {
    setCursor(cursorFromIndex(text, index))
  }

  function toggleBookmark(fileId: string, line: number) {
    setBookmarks(prev => prev.some(item => item.fileId === fileId && item.line === line)
      ? prev.filter(item => !(item.fileId === fileId && item.line === line))
      : [...prev, { fileId, line }])
    setAuxTab('bookmarks')
  }

  function openTerminal(id: string) {
    const node = findNode(nodes, id)
    const folder = node?.type === 'folder' ? id : node?.parentId || ROOT_ID
    const path = absolutePath(nodes, folder)
    setTerminalOpen(true)
    setTerms(prev => prev.map(term => term.id === activeTerm ? {
      ...term,
      cwd: folder,
      lines: [...term.lines, { id: uid(), text: `cd ${path}`, kind: 'out' }],
    } : term))
    setMenu(null)
    window.setTimeout(() => termRef.current?.focus(), 30)
  }

  function runTerm(raw: string) {
    const term = terms.find(item => item.id === activeTerm)
    if (!term) return
    const text = raw.trim()
    const write = (lines: TermLine[], cwd = term.cwd) => setTerms(prev => prev.map(item => item.id === term.id ? { ...item, cwd, lines } : item))
    const base = [...term.lines, { id: uid(), text: `$ ${raw}`, kind: 'in' as const }]
    if (!text) { write(base); setCommand(''); return }
    const [cmd, ...rest] = text.split(/\s+/)
    const arg = rest.join(' ')
    if (cmd === 'clear') { write([]); setCommand(''); return }
    if (cmd === 'pwd') write([...base, { id: uid(), text: absolutePath(nodes, term.cwd), kind: 'out' }])
    else if (cmd === 'help') write([...base, { id: uid(), text: 'Commands: help  clear  pwd  ls  cd  cat  echo', kind: 'out' }])
    else if (cmd === 'echo') write([...base, { id: uid(), text: arg, kind: 'out' }])
    else if (cmd === 'ls') {
      const names = childrenOf(nodes, term.cwd).map(node => node.type === 'folder' ? `${node.name}/` : node.name)
      write([...base, { id: uid(), text: names.join('  ') || '(empty)', kind: 'out' }])
    } else if (cmd === 'cd') {
      const target = arg === '..' ? (findNode(nodes, term.cwd)?.parentId || ROOT_ID) : childrenOf(nodes, term.cwd).find(node => node.type === 'folder' && node.name === arg)?.id
      if (!arg || arg === '~') write(base, ROOT_ID)
      else if (target) write([...base, { id: uid(), text: absolutePath(nodes, target), kind: 'out' }], target)
      else write([...base, { id: uid(), text: `cd: no such directory: ${arg}`, kind: 'err' }])
    } else if (cmd === 'cat') {
      const file = childrenOf(nodes, term.cwd).find(node => node.type === 'file' && node.name === arg)
      write([...base, { id: uid(), text: file?.content ?? `cat: ${arg || 'missing file'}`, kind: file ? 'out' : 'err' }])
    } else write([...base, { id: uid(), text: `command not found: ${cmd}`, kind: 'err' }])
    setCommand('')
  }

  function addTerm() {
    const id = uid()
    setTerms(prev => [...prev, { id, title: `term ${prev.length + 1}`, cwd: 'greeting', lines: [] }])
    setActiveTerm(id)
  }

  async function modify(text: string) {
    const request = text.trim()
    if (!request || busy.current) return
    busy.current = true
    const started = performance.now()
    const fail = /\b(error|fail|失败|错误)\b/i.test(request)
    setStatus('modifying')
    setIssues(0)
    setNotice('Modifying')
    setSideTab('process')
    setFlowError(null)
    setFlowDone([])
    setFlowIndex(0)
    setProgress(8)
    pushLog('INFO', `分析中：${oneLine(request, 80)}`)
    const targets = [findNode(nodes, 'skill-yaml'), findNode(nodes, 'main-py'), /readme|文档|说明/i.test(request) ? findNode(nodes, 'readme') : undefined].filter((node): node is FSNode => !!node)
    try {
      await sleep(280)
      if (fail) {
        pushLog('READ', relativePath(nodes, targets[0]?.id || 'skill-yaml'))
        await sleep(320)
        setFlowIndex(1)
        setFlowError(1)
        setProgress(36)
        pushLog('ERROR', '修改失败：目标约束冲突，未写入文件。')
        setStatus('error')
        setIssues(1)
        setNotice('Run failed')
        setSummary({ lastRun: stamp(), duration: `${((performance.now() - started) / 1000).toFixed(1)}s`, output: 'No files written' })
        return
      }
      let latest = nodes
      for (const [index, file] of targets.entries()) {
        const path = relativePath(latest, file.id)
        pushLog('READ', path)
        setSelectedId(file.id)
        reveal(file.id)
        setOpenIds(prev => prev.includes(file.id) ? prev : [...prev, file.id])
        setActiveId(file.id)
        setFlowIndex(1)
        setProgress(20 + index * 25)
        await sleep(340)
        const previous = findNode(latest, file.id)?.content || ''
        const next = file.name.endsWith('.py') ? rewritePython(previous, request) : file.name.endsWith('.md') ? rewriteReadme(previous, request) : rewriteSkillYaml(previous, request)
        const diff = diffLines(previous, next)
        latest = latest.map(node => node.id === file.id ? { ...node, content: next } : node)
        setNodes(latest)
        setDiffs(prev => ({ ...prev, [file.id]: diff }))
        const changed = diff.filter(line => line.kind !== 'same').length
        pushLog('DIFF', `${path}  ${changed} line${changed === 1 ? '' : 's'} highlighted`)
        setFlowIndex(2)
        setProgress(55 + index * 15)
        await sleep(380)
        pushLog('WRITE', path)
        remember(`Updated ${path}`)
        setFlowDone(prev => [...new Set([...prev, 0, 1, 2])])
      }
      setFlowIndex(3)
      setFlowDone([0, 1, 2, 3])
      setProgress(100)
      pushLog('STATUS', `修改完成，共 ${targets.length} 个文件。`)
      setStatus('success')
      setNotice('All systems go')
      const seconds = (performance.now() - started) / 1000
      setSummary({ lastRun: stamp(), duration: `${seconds.toFixed(1)}s`, output: `${targets.length} files changed` })
      setRuns(prev => [...prev, { id: uid(), label: oneLine(request, 18), seconds: Math.max(0.4, seconds), ok: true }].slice(-8))
    } finally {
      busy.current = false
    }
  }

  function reveal(id: string) {
    setNodes(prev => {
      const open = new Set<string>()
      let current = findNode(prev, id)
      while (current?.parentId) {
        open.add(current.parentId)
        current = findNode(prev, current.parentId)
      }
      return prev.map(node => open.has(node.id) ? { ...node, expanded: true } : node)
    })
  }

  function subtreeHas(id: string, needle: string): boolean {
    return childrenOf(nodes, id).some(child => child.name.toLowerCase().includes(needle) || relativePath(nodes, child.id).toLowerCase().includes(needle) || subtreeHas(child.id, needle))
  }

  async function runSkill() {
    if (busy.current) return
    busy.current = true
    const started = performance.now()
    const skill = findNode(nodes, skillId)
    const folderFiles = skill ? childrenOf(nodes, skill.id) : []
    const py = folderFiles.find(node => node.name === 'main.py')
    const yaml = folderFiles.find(node => node.name === 'skill.yaml')
    setStatus('modifying')
    setNotice('Running')
    setSideTab('process')
    setFlowError(null)
    setFlowDone([])
    setFlowIndex(0)
    setProgress(12)
    pushLog('INFO', `Run ${skill?.name || 'skill'} with ${model}`)
    try {
      await sleep(260)
      if (yaml) {
        pushLog('READ', relativePath(nodes, yaml.id))
        reveal(yaml.id)
        setSelectedId(yaml.id)
      }
      setFlowIndex(1)
      setProgress(40)
      await sleep(320)
      if (!py) {
        setFlowError(1)
        pushLog('ERROR', '找不到 main.py，无法执行。')
        setStatus('error')
        setIssues(1)
        setNotice('Run failed')
        return
      }
      pushLog('READ', relativePath(nodes, py.id))
      setOpenIds(prev => prev.includes(py.id) ? prev : [...prev, py.id])
      setActiveId(py.id)
      setSelectedId(py.id)
      const message = (py.content || '').match(/return f"([^"]+)"/)?.[1]?.replace('{name}', 'Skill Studio') || 'Hello, Skill Studio.'
      setFlowIndex(2)
      setProgress(72)
      await sleep(300)
      pushLog('STATUS', message)
      setFlowIndex(3)
      setFlowDone([0, 1, 2, 3])
      setProgress(100)
      const seconds = (performance.now() - started) / 1000
      setStatus('success')
      setIssues(0)
      setNotice('All systems go')
      setSummary({ lastRun: stamp(), duration: `${seconds.toFixed(1)}s`, output: message })
      setRuns(prev => [...prev, { id: uid(), label: skill?.name || 'run', seconds: Math.max(0.4, seconds), ok: true }].slice(-8))
      remember(`Ran ${skill?.name || 'skill'}`)
    } finally {
      busy.current = false
    }
  }

  function startResize(kind: 'left' | 'right' | 'term', event: React.PointerEvent) {
    event.preventDefault()
    const start = event.clientX
    const startY = event.clientY
    const initial = kind === 'left' ? leftWidth : kind === 'right' ? rightWidth : termHeight
    const move = (ev: PointerEvent) => {
      if (kind === 'left') setLeftWidth(Math.min(420, Math.max(188, initial + ev.clientX - start)))
      else if (kind === 'right') setRightWidth(Math.min(480, Math.max(268, initial - (ev.clientX - start))))
      else setTermHeight(Math.min(420, Math.max(120, initial - (ev.clientY - startY))))
    }
    const stop = () => {
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', stop)
    }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', stop)
  }

  function renderTree(parentId: string, depth: number) {
    const needle = query.trim().toLowerCase()
    return childrenOf(nodes, parentId).filter(node => !needle || node.name.toLowerCase().includes(needle) || subtreeHas(node.id, needle)).map(node => {
      const expanded = node.type === 'folder' && (needle ? true : node.expanded)
      const selected = node.id === selectedId
      return <div key={node.id}>
        <div className={`tree-row${selected ? ' selected' : ''}`} style={{ paddingLeft: 8 + depth * 14 }} draggable={node.id !== ROOT_ID}
          onDragStart={event => event.dataTransfer.setData('text/id', node.id)}
          onDragOver={event => { if (node.type === 'folder' || node.type === 'file') event.preventDefault() }}
          onDrop={event => { event.preventDefault(); event.stopPropagation(); const id = event.dataTransfer.getData('text/id'); if (id) moveNode(id, node.type === 'folder' ? node.id : node.parentId || ROOT_ID) }}
          onClick={() => { setSelectedId(node.id); if (node.type === 'folder') toggleFolder(node.id); else openFile(node.id) }}
          onContextMenu={event => { event.preventDefault(); setSelectedId(node.id); setMenu({ x: event.clientX, y: event.clientY, nodeId: node.id }) }}>
          {node.type === 'folder' ? <button className={`twist${expanded ? ' open' : ''}`} type="button" aria-label={expanded ? 'Collapse' : 'Expand'} onClick={event => { event.stopPropagation(); toggleFolder(node.id) }}><Icon name="chevron" /></button> : <span className="twist blank" />}
          <Icon name={node.type === 'folder' ? 'folder' : iconFor(node.name)} />
          {renaming === node.id ? <input className="tree-input" autoFocus value={draft} onChange={event => setDraft(event.target.value)} onClick={event => event.stopPropagation()} onKeyDown={event => { if (event.key === 'Enter') commitRename(); if (event.key === 'Escape') setRenaming(null) }} onBlur={commitRename} /> : <span>{node.name}</span>}
        </div>
        {expanded && renderTree(node.id, depth + 1)}
        {creating?.parentId === node.id && expanded && <form className="tree-row creating" style={{ paddingLeft: 28 + (depth + 1) * 14 }} onSubmit={event => { event.preventDefault(); commitCreate() }}>
          <Icon name={creating.type === 'folder' ? 'folder' : 'file'} />
          <input className="tree-input" autoFocus value={draft} placeholder={creating.type === 'folder' ? 'folder name' : 'file name'} onChange={event => setDraft(event.target.value)} onKeyDown={event => { if (event.key === 'Escape') setCreating(null) }} onBlur={commitCreate} />
        </form>}
      </div>
    })
  }

  const statusLabel = status === 'uptodate' ? 'Up to date' : status === 'modifying' ? 'Modifying' : status === 'success' ? 'Success' : 'Error'
  const term = terms.find(item => item.id === activeTerm) || terms[0]

  if (closed) {
    return <div className="relaunch"><div className="brand-mark"><Icon name="cube" /></div><strong>Skill Studio</strong><p>The window is closed.</p><button type="button" onClick={() => setClosed(false)}>Reopen</button></div>
  }

  return <div className={`studio${minimized ? ' minimized' : ''}${narrow ? ' narrow' : ''}${treeFlash ? ' flash' : ''}`} onClick={() => { setMenu(null); setProjectOpen(false); setSkillOpen(false); setModelOpen(false) }}>
    <header className="topbar">
      <div className="brand"><span className="brand-mark"><Icon name="cube" /></span><strong>Skill Studio</strong></div>
      <div className="project-wrap">
        <button type="button" className="project" onClick={event => { event.stopPropagation(); setProjectOpen(open => !open) }}>Project: {project} <Icon name="chevron" /></button>
        {projectOpen && <div className="menu project-menu" onClick={event => event.stopPropagation()}>{PROJECTS.map(item => <button type="button" key={item} className={item === project ? 'active' : ''} onClick={() => { setProject(item); setProjectOpen(false) }}>{item}</button>)}</div>}
      </div>
      <div className="search-wrap">
        <Icon name="search" />
        <input ref={searchRef} value={query} placeholder="Search files, symbols, actions..." onFocus={() => setSearchOpen(true)} onChange={event => { setQuery(event.target.value); setSearchOpen(true) }} />
        <kbd>⌘K</kbd>
        {searchOpen && query.trim() && <div className="search-results" onMouseDown={event => event.preventDefault()}>{matches.length ? matches.map(node => <button type="button" key={node.id} onClick={() => { openFile(node.id); setSearchOpen(false) }}><Icon name={iconFor(node.name)} /><span>{node.name}</span><small>{relativePath(nodes, node.id)}</small></button>) : <p>No matching files</p>}</div>}
      </div>
      <div className="window-controls">
        <button type="button" aria-label="Minimize" onClick={() => setMinimized(value => !value)}><Icon name="min" /></button>
        <button type="button" aria-label="Maximize" onClick={() => document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen?.()}><Icon name="max" /></button>
        <button type="button" aria-label="Close" onClick={() => setClosed(true)}><Icon name="close" /></button>
      </div>
    </header>
    {!minimized && <div className="workspace"><div className="columns">
      {narrow && <div className="drawer-toggles"><button type="button" onClick={() => setLeftOpen(value => !value)}>Explorer</button><button type="button" onClick={() => setRightOpen(value => !value)}>Process</button></div>}
      {leftOpen && <aside className="sidebar" style={narrow ? undefined : { width: leftWidth }}>
        <div className="pane-title"><span>EXPLORER</span><span className="icon-buttons">
          <button type="button" title="New File" onClick={() => beginCreate('file')}><Icon name="plus" /></button>
          <button type="button" title="New Folder" onClick={() => beginCreate('folder')}><Icon name="folder-plus" /></button>
          <button type="button" title="Refresh" onClick={() => { setTreeFlash(true); window.setTimeout(() => setTreeFlash(false), 280); setNotice('Explorer refreshed') }}><Icon name="refresh" /></button>
          <button type="button" title="Collapse" onClick={() => setNodes(prev => prev.map(node => node.id === ROOT_ID ? node : node.type === 'folder' ? { ...node, expanded: false } : node))}><Icon name="collapse" /></button>
        </span></div>
        <div className="tree" onContextMenu={event => { if (event.target === event.currentTarget) { event.preventDefault(); setMenu({ x: event.clientX, y: event.clientY, nodeId: ROOT_ID }) } }}>
          <div className="tree-row root" onClick={() => toggleFolder(ROOT_ID)}><button className={`twist${findNode(nodes, ROOT_ID)?.expanded ? ' open' : ''}`} type="button"><Icon name="chevron" /></button><span>MY SKILLS</span></div>
          {findNode(nodes, ROOT_ID)?.expanded && renderTree(ROOT_ID, 0)}
          {creating?.parentId === ROOT_ID && <form className="tree-row creating" onSubmit={event => { event.preventDefault(); commitCreate() }}><Icon name={creating.type === 'folder' ? 'folder' : 'file'} /><input className="tree-input" autoFocus value={draft} onChange={event => setDraft(event.target.value)} onKeyDown={event => { if (event.key === 'Escape') setCreating(null) }} onBlur={commitCreate} /></form>}
        </div>
        <div className="aux">
          <div className="aux-tabs">{(['outline', 'timeline', 'bookmarks'] as AuxTab[]).map(tab => <button type="button" key={tab} className={auxTab === tab ? 'active' : ''} onClick={() => setAuxTab(tab)}>{tab.toUpperCase()}</button>)}</div>
          <div className="aux-body">
            {auxTab === 'outline' && (outline.length && active?.name !== 'skill.yaml' ? outline.map(item => <button type="button" key={`${item.line}-${item.label}`} className="aux-item" style={{ paddingLeft: 10 + item.depth * 12 }} onClick={() => openFile(activeId, item.line)}>{item.label}<small>{item.line}</small></button>) : <Empty icon="box" title="No outline available" text="Open a skill.yaml or source file to see its structure." />)}
            {auxTab === 'timeline' && (timeline.length ? timeline.map(item => <div key={item.id} className="aux-item"><span>{item.label}</span><small>{item.time}</small></div>) : <Empty icon="flow" title="No timeline yet" text="Edits and runs will appear here." />)}
            {auxTab === 'bookmarks' && (bookmarks.length ? bookmarks.map(item => <button type="button" key={`${item.fileId}-${item.line}`} className="aux-item" onClick={() => openFile(item.fileId, item.line)}>{findNode(nodes, item.fileId)?.name}<small>Ln {item.line}</small></button>) : <Empty icon="doc" title="No bookmarks" text="Click a line number to bookmark it." />)}
          </div>
        </div>
      </aside>}
      {leftOpen && !narrow && <div className="resizer" onPointerDown={event => startResize('left', event)} />}
      <main className="editor-pane">
        <div className="tabs">
          {openIds.map(id => {
            const node = findNode(nodes, id)
            if (!node) return null
            return <div key={id} className={`tab${id === activeId ? ' active' : ''}`} onClick={() => { setActiveId(id); setSelectedId(id) }}>
              <Icon name={iconFor(node.name)} />
              <span>{node.name}</span>
              {diffs[id] && <i className="dirty" />}
              <button type="button" aria-label={`Close ${node.name}`} onClick={event => { event.stopPropagation(); closeTab(id) }}><Icon name="close" /></button>
            </div>
          })}
          <button className="tab-add" type="button" title="New File" onClick={() => beginCreate('file')}><Icon name="plus" /></button>
        </div>
        {active ? <div className="editor-meta"><span>{activeLanguage}</span><span>Ln {cursor.line}, Col {cursor.column}</span><span>Spaces: 2</span><span>UTF-8</span><span>LF</span></div> : <div className="editor-meta"><span>No file</span></div>}
        <div className="editor-scroll">
          {active && activeDiff ? <div className="diff-view">{activeDiff.map((line, index) => <div className={`code-line ${line.kind}`} key={`${line.kind}-${index}`}><button type="button" className="gutter-num" onClick={() => toggleBookmark(active.id, index + 1)}>{line.kind === 'del' ? '' : index + 1}</button><code dangerouslySetInnerHTML={{ __html: highlightLineSafe(line.text, activeLanguage) }} /></div>)}</div>
            : active ? <div className="code-grid">
              <pre className="highlight" dangerouslySetInnerHTML={{ __html: highlightCode(activeContent, activeLanguage) }} />
              <textarea ref={editorRef} spellCheck={false} value={activeContent} onChange={event => { updateContent(active.id, event.target.value); placeCursor(event.target.value, event.target.selectionStart) }} onClick={event => placeCursor(activeContent, event.currentTarget.selectionStart)} onKeyUp={event => placeCursor(activeContent, event.currentTarget.selectionStart)} onKeyDown={event => { if (event.key === 'Tab') { event.preventDefault(); const el = event.currentTarget; const next = `${activeContent.slice(0, el.selectionStart)}  ${activeContent.slice(el.selectionEnd)}`; updateContent(active.id, next); requestAnimationFrame(() => { el.selectionStart = el.selectionEnd = (event.currentTarget.selectionStart || 0) }) } }} />
              <div className="gutter-overlay">{activeContent.split('\n').map((_, index) => <button type="button" key={index} className={cursor.line === index + 1 ? 'current' : ''} onClick={() => toggleBookmark(active.id, index + 1)}>{index + 1}</button>)}</div>
            </div> : <Empty icon="doc" title="No file open" text="Choose a file from the explorer." />}
        </div>
      </main>
      {rightOpen && !narrow && <div className="resizer" onPointerDown={event => startResize('right', event)} />}
      {rightOpen && <aside className="inspector" style={narrow ? undefined : { width: rightWidth }}>
        <div className="side-tabs">{(['process', 'preview', 'chart'] as SideTab[]).map(tab => <button type="button" key={tab} className={sideTab === tab ? 'active' : ''} onClick={() => setSideTab(tab)}>{tab.toUpperCase()}</button>)}</div>
        {sideTab === 'process' && <div className="process">
          <section className="card">
            <header><Icon name="flow" /> Execution Flow <Icon name="chevron" /></header>
            <div className="flow">
              {FLOW.map((step, index) => <div className="flow-step" key={step.id}>
                <button type="button" className={`flow-node${flowIndex === index ? ' current' : ''}${flowDone.includes(index) ? ' done' : ''}${flowError === index ? ' bad' : ''}`} data-tip={step.tip}><Icon name={step.icon} /></button>
                <small>{step.label}</small>
                {index < FLOW.length - 1 && <span className="arrow">→</span>}
              </div>)}
            </div>
            <div className="progress"><span>{progress}%</span><i><b style={{ width: `${progress}%` }} /></i><span>{progress}%</span></div>
          </section>
          <section className="card summary">
            <header><Icon name="flow" /> Execution Summary</header>
            <dl><div><dt>Status</dt><dd className={`status-pill ${status}`}><i />{statusLabel}</dd></div><div><dt>Last run</dt><dd>{summary.lastRun}</dd></div><div><dt>Duration</dt><dd>{summary.duration}</dd></div><div><dt>Output</dt><dd>{summary.output}</dd></div></dl>
          </section>
          <section className="card logs">
            <header><Icon name="box" /> LOGS</header>
            {logs.length === 0 ? <div className="log-empty"><Icon name="doc" /><strong>No logs yet.</strong><span>Run your skill to see logs here</span></div> : <div className="log-list" ref={logRef}>{logs.map(item => <p key={item.id}><time>{item.time}</time><b className={item.level.toLowerCase()}>{item.level}</b><span>{item.message}</span></p>)}</div>}
          </section>
          <label className="description">Description<textarea maxLength={300} value={description} placeholder="Enter a description for this run (optional)" onChange={event => setDescription(event.target.value)} onKeyDown={event => { if (event.key === 'Enter' && !event.shiftKey) { event.preventDefault(); modify(description) } }} /><span>{description.length}/300</span></label>
          <div className="runbar">
            <label>Skill<div className="select"><button type="button" onClick={event => { event.stopPropagation(); setSkillOpen(open => !open); setModelOpen(false) }}>{findNode(nodes, skillId)?.name || 'greeting'} <Icon name="chevron" /></button>{skillOpen && <div className="menu up">{skills.map(item => <button type="button" key={item.id} onClick={() => { setSkillId(item.id); setSkillOpen(false) }}>{item.name}</button>)}</div>}</div></label>
            <label>Model<div className="select"><button type="button" onClick={event => { event.stopPropagation(); setModelOpen(open => !open); setSkillOpen(false) }}>{model} <Icon name="chevron" /></button>{modelOpen && <div className="menu up">{MODELS.map(item => <button type="button" key={item} onClick={() => { setModel(item); setModelOpen(false) }}>{item}</button>)}</div>}</div></label>
            <button className="run" type="button" onClick={runSkill} disabled={status === 'modifying'}><Icon name="play" /> Run</button>
          </div>
        </div>}
        {sideTab === 'preview' && <div className="preview-pane"><article className="card"><header><Icon name="eye" /> Skill preview</header><h3>{yamlField(findNode(nodes, 'skill-yaml')?.content || '', 'name')}</h3><p>{yamlField(findNode(nodes, 'skill-yaml')?.content || '', 'description')}</p><p className="muted">Entry {yamlField(findNode(nodes, 'skill-yaml')?.content || '', 'entrypoint')}</p></article>{active?.name.endsWith('.md') && <article className="card markdown"><header><Icon name="markdown" /> {active.name}</header><Markdown text={active.content || ''} /></article>}</div>}
        {sideTab === 'chart' && <div className="chart-pane"><section className="card"><header><Icon name="chart" /> Run history</header>{runs.length === 0 ? <Empty icon="chart" title="No runs yet" text="Press Run or apply a change to plot duration." /> : <div className="bars">{runs.map(item => <div key={item.id}><i style={{ height: `${Math.min(100, item.seconds * 28)}%` }} className={item.ok ? 'ok' : 'bad'} /><span>{item.label}</span></div>)}</div>}</section></div>}
      </aside>}
      </div>
      {terminalOpen && <section className="terminal" style={{ height: termHeight }}>
        <div className="term-resize" onPointerDown={event => startResize('term', event)} />
        <div className="term-tabs">{terms.map(item => <button type="button" key={item.id} className={item.id === activeTerm ? 'active' : ''} onClick={() => setActiveTerm(item.id)}>{item.title}<span onClick={event => { event.stopPropagation(); setTerms(prev => prev.filter(tab => tab.id !== item.id).length ? prev.filter(tab => tab.id !== item.id) : prev); if (item.id === activeTerm) setActiveTerm(terms.find(tab => tab.id !== item.id)?.id || item.id) }}><Icon name="close" /></span></button>)}<button type="button" onClick={addTerm}><Icon name="plus" /></button><button type="button" className="term-hide" onClick={() => setTerminalOpen(false)}><Icon name="close" /></button></div>
        <div className="term-screen">{term.lines.map(line => <div key={line.id} className={line.kind}>{line.text}</div>)}<form onSubmit={event => { event.preventDefault(); runTerm(command) }}><span>$</span><input ref={termRef} value={command} onChange={event => setCommand(event.target.value)} aria-label="Terminal command" /></form></div>
      </section>}
    </div>}
    <footer className="statusbar"><div><Icon name="branch" /><span>main</span><span className="sep" /><Icon name="check" /><span>{issues ? `${issues} error` : 'No issues'}</span><span className="sep" /><Icon name="alert" /><span>0 warnings</span></div><div><span>Skill Studio 1.0.0</span><span className={`go ${status === 'error' ? 'bad' : ''}`}><i />{notice}</span><button type="button" aria-label="Notifications" onClick={() => setNotice(notice === 'All systems go' ? 'No new notifications' : 'All systems go')}><Icon name="bell" /></button></div></footer>
    {menu && <div className="context" style={{ left: Math.min(menu.x, window.innerWidth - 230), top: Math.min(menu.y, window.innerHeight - 250) }} onClick={event => event.stopPropagation()}>
      <button type="button" onClick={() => beginCreate('file', parentFolderId(nodes, menu.nodeId))}><Icon name="file" /> New File <kbd>⌘N</kbd></button>
      <button type="button" onClick={() => beginCreate('folder', parentFolderId(nodes, menu.nodeId))}><Icon name="folder" /> New Folder <kbd>⌘⇧N</kbd></button>
      <hr />
      <button type="button" onClick={() => beginRename(menu.nodeId)}><Icon name="edit" /> Rename <kbd>F2</kbd></button>
      <button type="button" onClick={() => { setPendingDelete(menu.nodeId); setMenu(null) }}><Icon name="trash" /> Delete <kbd>⌫</kbd></button>
      <hr />
      <button type="button" onClick={() => openTerminal(menu.nodeId)}><Icon name="terminal" /> Open in Terminal</button>
      <button type="button" onClick={() => copyPath(menu.nodeId, false)}><Icon name="copy" /> Copy Path <kbd>⌘⇧C</kbd></button>
      <button type="button" onClick={() => copyPath(menu.nodeId, true)}><Icon name="copy" /> Copy Relative Path</button>
    </div>}
    {pendingDelete && <div className="modal-back"><div className="modal"><strong>Delete {findNode(nodes, pendingDelete)?.name}?</strong><p>This removes it from the studio workspace.</p><div><button type="button" onClick={() => setPendingDelete(null)}>Cancel</button><button type="button" className="danger" onClick={() => removeNode(pendingDelete)}>Delete</button></div></div></div>}
  </div>
}

function highlightLineSafe(text: string, language: string) {
  return highlightCode(text || ' ', language)
}

function Empty({ icon, title, text }: { icon: 'box' | 'flow' | 'doc' | 'chart'; title: string; text: string }) {
  return <div className="empty"><Icon name={icon} /><strong>{title}</strong><span>{text}</span></div>
}

function Markdown({ text }: { text: string }) {
  return <div>{text.split('\n').map((line, index) => line.startsWith('# ') ? <h3 key={index}>{line.slice(2)}</h3> : line.startsWith('## ') ? <h4 key={index}>{line.slice(3)}</h4> : <p key={index}>{line || '\u00a0'}</p>)}</div>
}
