import {
  AppWindow,
  Bookmark,
  BookmarkPlus,
  Clock,
  Code,
  Columns2,
  Copy,
  Download,
  Expand,
  Globe,
  Keyboard,
  Languages,
  PanelTop,
  Pin,
  Plus,
  Pipette,
  Printer,
  Puzzle,
  RefreshCw,
  RotateCcw,
  Search,
  Settings,
  Shield,
  ShieldOff,
  Store,
  TextSearch,
  Onion,
  Sparkle,
  Moon,
  Palette as PaletteIcon,
  Volume2,
  VolumeX,
  VenetianMask,
  X,
  Wifi,
  ZoomIn,
  ZoomOut,
  WorkspaceIcon
} from '../lib/icons'
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { engineOf, type LocalSuggestions, type TabState } from '@shared/types'
import { inkOn } from '../lib/color'
import { toUrl } from '@shared/url'
import { api } from '../lib/api'
import { useSettings } from '../lib/settings'
import { Favicon } from '../lib/ui'

interface Item {
  key: string
  group: string
  title: string
  detail?: string
  keywords?: string
  shortcut?: string
  icon: ReactNode
  cmd: string
  arg?: string
  /** A small label after the title, like "Hides IP". */
  tag?: string
}

const COMMANDS: Omit<Item, 'group' | 'key'>[] = [
  { title: 'New tab', cmd: 'new-tab', shortcut: 'Ctrl+T', icon: <Plus size={16} /> },
  { title: 'New window', cmd: 'new-window', shortcut: 'Ctrl+N', icon: <AppWindow size={16} /> },
  { title: 'New Masked Mode window', cmd: 'new-private', shortcut: 'Ctrl+Shift+N', keywords: 'incognito private', icon: <VenetianMask size={16} /> },
  { title: 'Ask this page', cmd: 'ask', keywords: 'ai question answer tabs on device', icon: <Sparkle size={16} /> },
  { title: 'MyHue Restyle this site', cmd: 'restyle', keywords: 'style css hide element font myhue custom', icon: <PaletteIcon size={16} /> },
  { title: 'Turn Force dark on/off', cmd: 'force-dark', keywords: 'dark mode night invert', icon: <Moon size={16} /> },
  { title: 'New Athanor Tor window', cmd: 'new-tor', keywords: 'tor onion anonymous vpn ip hide', icon: <Onion size={16} />, tag: 'Hides IP' },
  { title: 'New Tor identity', cmd: 'tor-identity', keywords: 'tor onion new identity circuit ip refresh', icon: <Onion size={16} /> },
  { title: 'Reopen closed tab', cmd: 'reopen-tab', shortcut: 'Ctrl+Shift+T', keywords: 'undo restore', icon: <RotateCcw size={16} /> },
  { title: 'Close tab', cmd: 'close-tab', shortcut: 'Ctrl+W', icon: <X size={16} /> },
  { title: 'Reader view', cmd: 'reader', shortcut: 'F9', keywords: 'read article clean text distraction', icon: <Columns2 size={16} /> },
  { title: 'Save page to Later list', cmd: 'later-add', keywords: 'read later reading list save', icon: <Columns2 size={16} /> },
  { title: 'Show Later list', cmd: 'later', keywords: 'read later reading list', icon: <Columns2 size={16} /> },
  { title: 'Split view', cmd: 'split-view', keywords: 'side by side tile two tabs', icon: <Columns2 size={16} /> },
  { title: 'Swap split sides', cmd: 'split-swap', keywords: 'split view switch left right', icon: <Columns2 size={16} /> },
  { title: 'Split top and bottom, or side by side', cmd: 'split-direction', keywords: 'split view vertical horizontal stack rotate', icon: <Columns2 size={16} /> },
  { title: 'Mute other tabs', cmd: 'mute-others', keywords: 'silence sound audio quiet', icon: <VolumeX size={16} /> },
  { title: 'Pin / unpin tab', cmd: 'pin-tab', icon: <Pin size={16} /> },
  { title: 'Duplicate tab', cmd: 'duplicate-tab', icon: <Copy size={16} /> },
  { title: 'Bookmark this page', cmd: 'bookmark', shortcut: 'Ctrl+D', icon: <BookmarkPlus size={16} /> },
  { title: 'Find in page', cmd: 'find', shortcut: 'Ctrl+F', icon: <TextSearch size={16} /> },
  { title: 'History', cmd: 'history', shortcut: 'Ctrl+H', icon: <Clock size={16} /> },
  { title: 'Bookmarks', cmd: 'bookmarks', shortcut: 'Ctrl+Shift+O', icon: <Bookmark size={16} /> },
  { title: 'Downloads', cmd: 'downloads', shortcut: 'Ctrl+J', icon: <Download size={16} /> },
  { title: 'Connection and speed test', cmd: 'connection', keywords: 'wifi wi-fi internet network slow fix offline dns ping', icon: <Wifi size={16} /> },
  { title: 'Show / hide bookmarks bar', cmd: 'bookmarks-bar', shortcut: 'Ctrl+Shift+B', icon: <PanelTop size={16} /> },
  { title: 'Settings', cmd: 'settings', keywords: 'preferences options', icon: <Settings size={16} /> },
  { title: 'Extensions', cmd: 'extensions', keywords: 'add-ons plugins', icon: <Puzzle size={16} /> },
  { title: 'Get extensions (Chrome Web Store)', cmd: 'web-store', keywords: 'add-ons install', icon: <Store size={16} /> },
  { title: 'Turn protections off/on for this site', cmd: 'site-shields', keywords: 'shield adblock allow', icon: <ShieldOff size={16} /> },
  { title: 'Turn Aegis blocker off/on everywhere', cmd: 'toggle-adblock', keywords: 'shield ads ad blocking adblock', icon: <Shield size={16} /> },
  { title: 'Update Aegis blocker filter lists', cmd: 'update-filters', keywords: 'adblock ad blocking', icon: <RefreshCw size={16} /> },
  { title: 'Zoom in', cmd: 'zoom-in', shortcut: 'Ctrl+=', icon: <ZoomIn size={16} /> },
  { title: 'Zoom out', cmd: 'zoom-out', shortcut: 'Ctrl+-', icon: <ZoomOut size={16} /> },
  { title: 'Reset zoom', cmd: 'zoom-reset', shortcut: 'Ctrl+0', icon: <Search size={16} /> },
  { title: 'Print', cmd: 'print', shortcut: 'Ctrl+P', icon: <Printer size={16} /> },
  { title: 'Full screen', cmd: 'fullscreen', shortcut: 'F11', icon: <Expand size={16} /> },
  { title: 'Pick a color from the page', cmd: 'color-picker', keywords: 'eyedropper hex colour', icon: <Pipette size={16} /> },
  { title: 'Developer tools', cmd: 'devtools', shortcut: 'F12', keywords: 'inspect console', icon: <Code size={16} /> },
  { title: 'Translate this page', cmd: 'translate', keywords: 'language foreign', icon: <Languages size={16} /> },
  { title: 'Mute / unmute this tab', cmd: 'mute-tab', keywords: 'sound audio silence', icon: <VolumeX size={16} /> },
  { title: 'Put other tabs to sleep', cmd: 'sleep-others', keywords: 'memory ram free', icon: <Moon size={16} /> },
  { title: 'Keep this site awake on/off', cmd: 'keep-awake', keywords: 'sleep never', icon: <Clock size={16} /> },
  { title: 'View page source', cmd: 'view-source', shortcut: 'Ctrl+U', keywords: 'html code', icon: <Code size={16} /> },
  { title: 'Keyboard shortcuts', cmd: 'settings', arg: 'shortcuts', keywords: 'keys hotkeys mouse tips help', icon: <Keyboard size={16} /> },
  { title: 'Play the potion game', cmd: 'game', keywords: 'offline fun wizard', icon: <Sparkle size={16} /> }
]

/** Higher is better; null means no match. Prefix > word start > substring > in-order letters. */
function score(text: string, query: string): number | null {
  const t = text.toLowerCase()
  const q = query.toLowerCase().trim()
  if (!q) return 1
  const i = t.indexOf(q)
  if (i === 0) return 100
  if (i > 0) return t[i - 1] === ' ' ? 80 : 60
  let at = 0
  for (const c of q) {
    at = t.indexOf(c, at) + 1
    if (!at) return null
  }
  return 20
}

export function Palette({ onFit }: { onFit: (h: number) => void }): React.JSX.Element {
  const [query, setQuery] = useState('')
  const [selected, setSelected] = useState(0)
  const [tabs, setTabs] = useState<(TabState & { workspaceId: string })[]>([])
  const [activeId, setActiveId] = useState<number | null>(null)
  const [found, setFound] = useState<LocalSuggestions>({ items: [], inline: null })
  const [inTabs, setInTabs] = useState<{ tabId: number; title: string; url: string; favicon: string | null; snippet: string }[]>([])
  const settings = useSettings((s) => s.settings)
  const panel = useRef<HTMLDivElement>(null)
  const list = useRef<HTMLDivElement>(null)

  useEffect(() => {
    api.invoke<{ tabs: (TabState & { workspaceId: string })[]; activeId: number | null }>('palette:data').then((d) => {
      setTabs(d.tabs)
      setActiveId(d.activeId)
    })
  }, [])

  useEffect(() => {
    if (!query.trim()) return setFound({ items: [], inline: null })
    const id = setTimeout(() => api.invoke<LocalSuggestions>('omnibox:local', query).then(setFound), 60)
    return () => clearTimeout(id)
  }, [query])

  // The words inside your open tabs, a moment after you stop typing.
  useEffect(() => {
    setInTabs([])
    if (query.trim().length < 3) return
    const id = setTimeout(() => void api.invoke<typeof inTabs>('tabs:searchContent', query).then(setInTabs), 180)
    return () => clearTimeout(id)
  }, [query])

  const items = useMemo(() => {
    const ws = new Map(settings?.workspaces.map((w) => [w.id, w]) ?? [])
    const pool: (Item & { score: number })[] = []
    const add = (item: Item, text: string, boost = 0): void => {
      const s = score(text, query)
      // Open tabs win ties, but only on real (word/substring) matches, not scattered letters.
      if (s !== null) pool.push({ ...item, score: s + (s >= 60 ? boost : 0) })
    }
    for (const t of tabs) {
      if (t.id === activeId) continue
      const w = ws.get(t.workspaceId)
      add(
        {
          key: `tab:${t.id}`,
          group: 'Open tabs',
          title: t.title,
          detail: (settings?.workspaces.length ?? 0) > 1 && w ? `${w.icon || '●'} ${w.name}` : t.displayUrl.replace(/^https?:\/\//, ''),
          icon: <Favicon src={t.favicon} url={t.displayUrl} size={16} />,
          cmd: 'tab',
          arg: String(t.id)
        },
        `${t.title} ${t.displayUrl}`,
        query ? 15 : 0
      )
    }
    for (const c of COMMANDS) if (c.cmd !== 'ask' || settings?.lab?.ask) add({ ...c, key: `cmd:${c.cmd}:${c.title}`, group: 'Commands' }, `${c.title} ${c.keywords ?? ''}`)
    for (const w of settings?.workspaces ?? []) {
      const accent = w.accent ?? settings?.appearance.accent ?? '#ec4856'
      add(
        {
          key: `ws:${w.id}`,
          group: 'Workspaces',
          title: `Switch to ${w.name}`,
          icon: (
            <span className="pal-ws" style={{ background: accent, color: inkOn(accent) }}>
              {w.icon ? <WorkspaceIcon id={w.icon} size={13} /> : w.name.charAt(0)}
            </span>
          ),
          cmd: 'workspace',
          arg: w.id
        },
        `workspace ${w.name}`
      )
    }
    for (const p of settings?.panels ?? []) {
      add(
        { key: `panel:${p.id}`, group: 'Sidebar', title: `Open ${p.title}`, icon: <Favicon url={p.url} size={16} />, cmd: 'panel', arg: p.id },
        `${p.title} sidebar messenger`
      )
    }
    if (query.trim()) {
      for (const m of inTabs) {
        pool.push({
          key: `intab:${m.tabId}`,
          group: 'In your tabs',
          title: m.title,
          detail: m.snippet,
          icon: <Favicon src={m.favicon} url={m.url} size={16} />,
          cmd: 'tab',
          arg: String(m.tabId),
          score: 55
        })
      }
      pool.push({
        key: 'settings-search',
        group: 'Go',
        title: `Search Settings for “${query.trim()}”`,
        icon: <Settings size={16} />,
        cmd: 'settings',
        arg: `q=${query.trim()}`,
        score: 8
      })
      if (settings?.lab?.searchEverywhere !== false) pool.push({
        key: 'multi',
        group: 'Go',
        title: `Search everywhere for “${query.trim()}”`,
        detail: 'Several engines, side by side',
        icon: <Columns2 size={16} />,
        cmd: 'search-everywhere',
        arg: query.trim(),
        score: 9
      })
      for (const s of found.items) {
        pool.push({
          key: `hist:${s.value}`,
          group: 'Bookmarks & history',
          title: s.title,
          detail: s.detail,
          icon: <Favicon src={s.favicon} url={s.value} size={16} />,
          cmd: 'open',
          arg: s.value,
          score: 30
        })
      }
      const url = toUrl(query)
      pool.push({
        key: 'go',
        group: 'Go',
        title: url ? `Go to ${query.trim()}` : `Search ${(settings ? engineOf(settings).name : 'Google')} for “${query.trim()}”`,
        icon: url ? <Globe size={16} /> : <Search size={16} />,
        cmd: 'open',
        arg: query.trim(),
        score: 10
      })
    }
    // Without a query: tabs first, then commands. With one: best matches first.
    if (query.trim()) pool.sort((a, b) => b.score - a.score)
    return pool.slice(0, 60)
  }, [tabs, activeId, settings, query, found, inTabs])

  useEffect(() => setSelected(0), [query])
  useLayoutEffect(() => {
    if (panel.current) onFit(panel.current.offsetHeight)
    fadeIfMore()
  })
  // Fade the bottom of the list while there's more below, so a half-shown row reads as "scroll for more".
  function fadeIfMore(): void {
    const l = list.current
    if (l) l.classList.toggle('more', l.scrollTop + l.clientHeight < l.scrollHeight - 4)
  }
  useEffect(() => {
    list.current?.querySelector('.pal-item.selected')?.scrollIntoView({ block: 'nearest' })
  }, [selected])

  const run = (item: Item | undefined): void => {
    if (!item) return
    void api.invoke('palette:run', item.cmd, item.arg)
    api.invoke('overlay:hide')
  }

  let lastGroup = ''
  // Quick actions on the highlighted tab: pin, mute or close it without leaving the palette.
  function TabActions({
    tab,
    onChanged
  }: {
    tab: (TabState & { workspaceId: string }) | undefined
    onChanged: (patch: Partial<TabState>, removed?: boolean) => void
  }): React.JSX.Element | null {
    if (!tab) return null
    const act = (e: React.MouseEvent, fn: () => void): void => {
      e.preventDefault()
      e.stopPropagation()
      fn()
    }
    return (
      <span className="pal-actions">
        <button title={tab.pinned ? 'Unpin' : 'Pin'} onMouseDown={(e) => act(e, () => (void api.invoke('tab:pin', tab.id), onChanged({ pinned: !tab.pinned })))}>
          <Pin size={13} />
        </button>
        <button title={tab.muted ? 'Unmute' : 'Mute'} onMouseDown={(e) => act(e, () => (void api.invoke('tab:mute', tab.id), onChanged({ muted: !tab.muted })))}>
          {tab.muted ? <VolumeX size={13} /> : <Volume2 size={13} />}
        </button>
        <button title="Close tab" onMouseDown={(e) => act(e, () => (void api.invoke('tab:close', tab.id), onChanged({}, true)))}>
          <X size={13} />
        </button>
      </span>
    )
  }
  return (
    <div className="panel palette" ref={panel}>
      <div className="pal-input">
        <Search size={18} />
        <input
          autoFocus
          value={query}
          placeholder="Search tabs, commands, history…"
          spellCheck={false}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
              e.preventDefault()
              const n = items.length
              if (n) setSelected((s) => (s + (e.key === 'ArrowDown' ? 1 : -1) + n) % n)
            }
            if (e.key === 'Enter') run(items[selected])
          }}
        />
        <kbd>Esc</kbd>
      </div>
      <div className="pal-list" ref={list} onScroll={fadeIfMore}>
        {items.length === 0 && <div className="pal-empty">Nothing found.</div>}
        {items.map((item, i) => {
          const header = !query.trim() && item.group !== lastGroup ? item.group : null
          lastGroup = item.group
          return (
            <div key={item.key}>
              {header && <div className="pal-group">{header}</div>}
              <div
                className={`pal-item${i === selected ? ' selected' : ''}`}
                onMouseMove={() => i !== selected && setSelected(i)}
                onMouseDown={(e) => {
                  e.preventDefault()
                  run(item)
                }}
              >
                <span className="pal-icon">{item.icon}</span>
                <span className="pal-title">{item.title}</span>
                {item.tag && <span className="pal-tag">{item.tag}</span>}
                {item.cmd === 'tab' && i === selected && (
                  <TabActions
                    tab={tabs.find((t) => String(t.id) === item.arg)}
                    onChanged={(patch, removed) =>
                      setTabs((cur) => (removed ? cur.filter((t) => String(t.id) !== item.arg) : cur.map((t) => (String(t.id) === item.arg ? { ...t, ...patch } : t))))
                    }
                  />
                )}
                {item.detail && <span className="pal-detail">{item.detail}</span>}
                {item.shortcut && (
                  <span className="pal-keys">
                    {item.shortcut.split('+').map((k) => (
                      <kbd key={k}>{k}</kbd>
                    ))}
                  </span>
                )}
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )
}
