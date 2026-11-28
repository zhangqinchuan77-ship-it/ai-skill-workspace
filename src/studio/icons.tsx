type IconName = 'cube' | 'search' | 'chevron' | 'folder' | 'file' | 'yaml' | 'python' | 'markdown' | 'json' | 'plus' | 'folder-plus' | 'refresh' | 'collapse' | 'dots' | 'close' | 'min' | 'max' | 'branch' | 'check' | 'alert' | 'bell' | 'play' | 'bolt' | 'process' | 'database' | 'flow' | 'terminal' | 'edit' | 'trash' | 'copy' | 'doc' | 'eye' | 'chart' | 'box'

export default function Icon({ name, className }: { name: IconName; className?: string }) {
  const common = { viewBox: '0 0 16 16', fill: 'none', stroke: 'currentColor', strokeWidth: 1.6, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const, className, 'aria-hidden': true }
  switch (name) {
    case 'cube':
      return <svg {...common}><path d="M8 1.8 13 4.6v6.8L8 14.2 3 11.4V4.6L8 1.8Z" /><path d="M8 8 13 4.6M8 8 3 4.6M8 8v6.2" /></svg>
    case 'search':
      return <svg {...common}><circle cx="7" cy="7" r="4.2" /><path d="m10.4 10.4 3 3" /></svg>
    case 'chevron':
      return <svg {...common}><path d="m6 4 4 4-4 4" /></svg>
    case 'folder':
      return <svg {...common}><path d="M2 4.2h4l1.2 1.3H14v7.2H2V4.2Z" /></svg>
    case 'file':
      return <svg {...common}><path d="M4 2.2h5l3 3V14H4V2.2Z" /><path d="M9 2.4V5.4h3" /></svg>
    case 'yaml':
      return <svg {...common}><path d="M4 2.2h5l3 3V14H4V2.2Z" /><path d="M6 8.2h4M6 10.5h3" /></svg>
    case 'python':
      return <svg {...common}><path d="M6 3.2h3.2A2.2 2.2 0 0 1 11.4 5.4V7H5.2A2.2 2.2 0 0 1 3 4.8v-.2A1.4 1.4 0 0 1 4.4 3.2" /><path d="M10 12.8H6.8A2.2 2.2 0 0 1 4.6 10.6V9h6.2A2.2 2.2 0 0 1 13 11.2v.2a1.4 1.4 0 0 1-1.4 1.4" /></svg>
    case 'markdown':
      return <svg {...common}><path d="M3 4.5h10v7H3v-7Z" /><path d="M5 10V6.5L6.6 8.4 8.2 6.5V10M10.2 10V6.5h2" /></svg>
    case 'json':
      return <svg {...common}><path d="M6 3.2c-1.4 0-2 .8-2 2v1.4c0 .8-.4 1.2-1.2 1.4.8.2 1.2.6 1.2 1.4v1.4c0 1.2.6 2 2 2M10 3.2c1.4 0 2 .8 2 2v1.4c0 .8.4 1.2 1.2 1.4-.8.2-1.2.6-1.2 1.4v1.4c0 1.2-.6 2-2 2" /></svg>
    case 'plus':
      return <svg {...common}><path d="M8 3.2v9.6M3.2 8h9.6" /></svg>
    case 'folder-plus':
      return <svg {...common}><path d="M2 4.2h3.6L7 5.5h7v2" /><path d="M2 6.2h8.2M10.6 9.2v4M8.6 11.2h4" /></svg>
    case 'refresh':
      return <svg {...common}><path d="M13 8a5 5 0 1 1-1.4-3.4" /><path d="M13 2.8v3.2H9.8" /></svg>
    case 'collapse':
      return <svg {...common}><path d="M3 6.2h10M3 9.8h10" /></svg>
    case 'dots':
      return <svg {...common}><path d="M3.5 8h.1M8 8h.1M12.5 8h.1" strokeWidth="2.4" /></svg>
    case 'close':
      return <svg {...common}><path d="m4 4 8 8M12 4 4 12" /></svg>
    case 'min':
      return <svg {...common}><path d="M3 8h10" /></svg>
    case 'max':
      return <svg {...common}><path d="M3.5 3.5h9v9h-9v-9Z" /></svg>
    case 'branch':
      return <svg {...common}><circle cx="4.5" cy="4" r="1.3" /><circle cx="4.5" cy="12" r="1.3" /><circle cx="11.5" cy="7" r="1.3" /><path d="M4.5 5.3v5.4M4.5 8h4.2A2.8 2.8 0 0 0 11.5 5.2" /></svg>
    case 'check':
      return <svg {...common}><path d="m3.2 8.2 3 3.1 6.6-6.8" /></svg>
    case 'alert':
      return <svg {...common}><path d="M8 2.8 14 13H2L8 2.8Z" /><path d="M8 6.6v3" /><path d="M8 11.4h.1" strokeWidth="2.2" /></svg>
    case 'bell':
      return <svg {...common}><path d="M8 2.6a3.2 3.2 0 0 0-3.2 3.2v2.2L3.4 10.4h9.2L11.2 8V5.8A3.2 3.2 0 0 0 8 2.6Z" /><path d="M6.6 11.6a1.5 1.5 0 0 0 2.8 0" /></svg>
    case 'play':
      return <svg {...common} fill="currentColor" stroke="none"><path d="M5.2 3.4v9.2L12.6 8 5.2 3.4Z" /></svg>
    case 'bolt':
      return <svg {...common}><path d="M9 1.8 4.2 9h3.2L7 14.2 11.8 7H8.6L9 1.8Z" /></svg>
    case 'process':
      return <svg {...common}><path d="M6 3.2h4v3H6v-3ZM3 10.2h4v3H3v-3ZM9 10.2h4v3H9v-3ZM8 6.2v2M5 10.2V9h6v1.2" /></svg>
    case 'database':
      return <svg {...common}><ellipse cx="8" cy="4" rx="4.2" ry="1.7" /><path d="M3.8 4v8c0 .9 1.9 1.7 4.2 1.7s4.2-.8 4.2-1.7V4" /><path d="M3.8 8c0 .9 1.9 1.7 4.2 1.7s4.2-.8 4.2-1.7" /></svg>
    case 'flow':
      return <svg {...common}><circle cx="3.2" cy="8" r="1.2" /><circle cx="8" cy="8" r="1.2" /><circle cx="12.8" cy="8" r="1.2" /><path d="M4.4 8h2.4M9.2 8h2.4" /></svg>
    case 'terminal':
      return <svg {...common}><path d="M3 4.2h10v7.6H3V4.2Z" /><path d="m5 7 1.6 1.2L5 9.4M8.2 9.6H11" /></svg>
    case 'edit':
      return <svg {...common}><path d="M9.2 3.2 12.8 6.8 6.4 13.2H2.8V9.6L9.2 3.2Z" /></svg>
    case 'trash':
      return <svg {...common}><path d="M3.2 4.4h9.6M6.2 4.4V3h3.6v1.4M4.4 4.4l.6 8.2h5.9l.6-8.2" /></svg>
    case 'copy':
      return <svg {...common}><path d="M6 6.2h6.2V13H6V6.2Z" /><path d="M4 10.2V3.4h6.2" /></svg>
    case 'doc':
      return <svg {...common}><path d="M4.2 2.4h5l2.6 2.6V13.6H4.2V2.4Z" /><path d="M9 2.6v2.6h2.6M6 8h4M6 10.4h3" /></svg>
    case 'eye':
      return <svg {...common}><path d="M1.8 8s2.4-3.6 6.2-3.6S14.2 8 14.2 8s-2.4 3.6-6.2 3.6S1.8 8 1.8 8Z" /><circle cx="8" cy="8" r="1.6" /></svg>
    case 'chart':
      return <svg {...common}><path d="M3 13V8M8 13V3.5M13 13V6" /></svg>
    case 'box':
      return <svg {...common}><path d="M3 5.2 8 2.8l5 2.4v6.2L8 13.4 3 11.4V5.2Z" /><path d="M3 5.4 8 7.8l5-2.4M8 7.8v5.4" /></svg>
    default:
      return null
  }
}
