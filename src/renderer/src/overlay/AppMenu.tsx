import {
  AppWindow,
  Bookmark,
  Clock,
  Code,
  Columns2,
  Download,
  Expand,
  Onion,
  Pipette,
  Plus,
  Printer,
  Puzzle,
  RefreshCw,
  Search,
  Settings as Gear,
  TextSearch,
  VenetianMask,
  Wifi,
  WorkspaceIcon,
  type Icon
} from '../lib/icons'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { AppMenuInfo } from '@shared/types'
import { api } from '../lib/api'
import { useSettings } from '../lib/settings'
import { BrandLogo } from '../lib/ui'

const run = (cmd: string, arg?: string, keepOpen = false): void => {
  void api.invoke('palette:run', cmd, arg)
  if (!keepOpen) void api.invoke('overlay:hide')
}

const TILES: { cmd: string; label: string; icon: Icon; hint?: string }[] = [
  { cmd: 'new-tab', label: 'New tab', icon: Plus, hint: 'Ctrl+T' },
  { cmd: 'new-window', label: 'New window', icon: AppWindow, hint: 'Ctrl+N' },
  { cmd: 'new-private', label: 'Masked', icon: VenetianMask, hint: 'Ctrl+Shift+N' },
  { cmd: 'split-view', label: 'Split view', icon: Columns2 },
  { cmd: 'history', label: 'History', icon: Clock, hint: 'Ctrl+H' },
  { cmd: 'downloads', label: 'Downloads', icon: Download, hint: 'Ctrl+J' },
  { cmd: 'bookmarks', label: 'Bookmarks', icon: Bookmark, hint: 'Ctrl+Shift+O' },
  { cmd: 'extensions', label: 'Extensions', icon: Puzzle }
]

/** The Athanor menu, opened from the logo: quick actions, workspaces, extensions and the look. */
export function AppMenu(): React.JSX.Element {
  const [info, setInfo] = useState<AppMenuInfo | null>(null)
  const settings = useSettings((s) => s.settings)
  const panel = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const load = (): void => void api.invoke<AppMenuInfo>('appmenu:info').then(setInfo)
    load()
    const id = setInterval(load, 1500)
    const hide = (): void => void api.invoke('overlay:hide')
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') hide()
    }
    window.addEventListener('blur', hide)
    window.addEventListener('keydown', onKey)
    return () => {
      clearInterval(id)
      window.removeEventListener('blur', hide)
      window.removeEventListener('keydown', onKey)
    }
  }, [])
  useLayoutEffect(() => {
    if (panel.current) void api.invoke('overlay:resize', panel.current.offsetHeight + 28)
  })

  return (
    <div className="panel app-menu" ref={panel}>
      <div className="am-head">
        <BrandLogo size={36} />
        <div className="am-title">
          <b>Athanor</b>
          <span>
            {info ? `Version ${info.version}` : ''}
            {info?.update.status === 'downloading' && ` · downloading update ${Math.round(info.update.percent ?? 0)}%`}
          </span>
        </div>
        <button className="am-icon" title="Command palette (Ctrl+K)" onClick={async () => {
            // The palette lives in this same overlay, so close the menu first.
            await api.invoke('overlay:hide')
            run('palette', undefined, true)
          }}>
          <Search size={17} />
        </button>
        <button className="am-icon" title="Settings" onClick={() => run('settings')}>
          <Gear size={17} />
        </button>
      </div>

      {info?.update.status === 'ready' && (
        <button className="am-update" onClick={() => run('install-update')}>
          <RefreshCw size={15} strokeWidth={2.4} />
          <span>
            Restart to update to <b>{info.update.version}</b>
          </span>
        </button>
      )}

      {!info?.private && settings && settings.workspaces.length > 1 && (
        <div className="am-workspaces">
          {settings.workspaces.map((w) => (
            <button
              key={w.id}
              className={`am-ws${w.id === info?.workspaceId ? ' on' : ''}`}
              style={w.accent ? ({ '--ws': w.accent } as React.CSSProperties) : undefined}
              onClick={() => run('workspace', w.id)}
            >
              <span className="am-ws-face">
                {w.icon ? <WorkspaceIcon id={w.icon} size={14} /> : w.name.charAt(0).toUpperCase()}
              </span>
              {w.name}
            </button>
          ))}
        </div>
      )}

      <div className="am-grid">
        {TILES.map((t) => (
          <button key={t.cmd} className="am-tile" title={t.hint ? `${t.label} (${t.hint})` : t.label} onClick={() => run(t.cmd)}>
            <t.icon size={19} />
            <span>{t.label}</span>
          </button>
        ))}
      </div>

      <div className="am-foot">
        <button onClick={() => run('new-tor')} title="New Athanor Tor window (hides your IP)" aria-label="New Athanor Tor window">
          <Onion size={16} />
        </button>
        <button onClick={() => run('connection')} title="Connection and speed test" aria-label="Connection and speed test">
          <Wifi size={16} />
        </button>
        <button onClick={() => run('find')} title="Find in page (Ctrl+F)" aria-label="Find in page">
          <TextSearch size={16} />
        </button>
        <button onClick={() => run('print')} title="Print (Ctrl+P)" aria-label="Print">
          <Printer size={16} />
        </button>
        <button onClick={() => run('color-picker')} title="Pick a color from the page" aria-label="Pick a color">
          <Pipette size={16} />
        </button>
        <button onClick={() => run('devtools')} title="Developer tools (F12)" aria-label="Developer tools">
          <Code size={16} />
        </button>
        <button onClick={() => run('fullscreen')} title="Full screen (F11)" aria-label="Full screen">
          <Expand size={16} />
        </button>
      </div>

      {info && (
        <div className="am-stats">
          {/* Mana: how much of the computer's memory Athanor is using. */}
          <span className="am-mana" title={`Athanor is using ${info.memoryMB.toLocaleString()} MB of ${Math.round(info.totalMB / 1024)} GB`}>
            <i style={{ width: `${Math.min(100, (info.memoryMB / Math.max(1, info.totalMB)) * 100 * 4)}%` }} />
            <b>{info.memoryMB >= 1024 ? `${(info.memoryMB / 1024).toFixed(1)} GB` : `${info.memoryMB} MB`}</b>
          </span>
          <span>
            {info.tabs} tab{info.tabs === 1 ? '' : 's'}
            {info.sleeping > 0 && ` · ${info.sleeping} asleep`}
          </span>
          {info.split ? (
            <span className="blocked">
              {info.split.ads.toLocaleString()} ads · {info.split.trackers.toLocaleString()} trackers
            </span>
          ) : (
            <span className="blocked">{info.blocked.toLocaleString()} blocked</span>
          )}
        </div>
      )}
    </div>
  )
}
