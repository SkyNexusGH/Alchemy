import type { Session } from 'electron'
import { broadcast } from './broadcast'
import { isDangerous } from './privacy/engine'
import { getSettings, onSettingsChanged } from './settings'

/**
 * Data saver: asks sites for lighter pages (the Save-Data header), stops pages being fetched
 * ahead of time, and keeps videos from starting by themselves. Auto follows Windows: on while
 * the connection is marked as metered.
 */
let metered = false
let last = false

export function dataSaverActive(): boolean {
  const mode = getSettings().dataSaver ?? 'auto'
  return mode === 'on' || (mode === 'auto' && metered)
}

function update(): void {
  const now = dataSaverActive()
  if (now === last) return
  last = now
  broadcast('datasaver', now)
}

export function setMetered(on: boolean): void {
  metered = on
  update()
}

export function initDataSaver(): void {
  last = dataSaverActive()
  onSettingsChanged(update)
}

/** Sites a connection was recently opened to. */
const warmed = new Map<string, number>()

/**
 * Opens the connection to the site of a link you're pointing at, so a click skips that wait.
 * No page is requested and nothing about you is sent.
 */
export function warmLink(session: Session, url: string, from: string): void {
  if (getSettings().warmLinks === false || dataSaverActive() || !url.startsWith('https://')) return
  try {
    const { origin } = new URL(url)
    if (from.startsWith(`${origin}/`) || isDangerous(url)) return
    const now = Date.now()
    if (now - (warmed.get(origin) ?? 0) < 20_000) return
    if (warmed.size > 200) warmed.clear()
    warmed.set(origin, now)
    session.preconnect({ url: origin, numSockets: 1 })
  } catch {
    /* not a web address */
  }
}
