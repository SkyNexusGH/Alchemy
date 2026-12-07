import { app } from 'electron'
import { existsSync, readdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

// Imported first by index.ts, before anything reads the profile folder.
if (!app.isPackaged) {
  // Development uses its own profile, so it never touches (or fights over) the
  // profile of an installed Athanor running at the same time.
  app.setPath('userData', moveProfile(['Alchemy Dev', 'Ovyra Dev'], 'Athanor Dev'))
  // Keep painting while covered by other windows, so dev builds can be inspected.
  app.commandLine.appendSwitch('disable-features', 'CalculateNativeWinOcclusion')
} else {
  app.setPath('userData', moveProfile(['Alchemy', 'Ovyra'], 'Athanor'))
}
renameSavedPages()

/**
 * Athanor used to be called Alchemy, and before that Ovyra. The profile (settings, tabs, logins)
 * moves to a folder with the new name; if that can't happen (another copy is still running),
 * the old one is used as is.
 */
function moveProfile(oldNames: string[], newName: string): string {
  const to = join(app.getPath('appData'), newName)
  const old = oldNames.map((n) => join(app.getPath('appData'), n)).find((p) => existsSync(p))
  if (!old || existsSync(to)) return to
  const from = old
  try {
    renameSync(from, to)
    return to
  } catch {
    return from
  }
}

/**
 * Athanor's own pages were alchemy:// (and ovyra:// before that). Saved tabs, bookmarks,
 * history, pinned sites and settings are rewritten once to the new athanor:// addresses.
 */
function renameSavedPages(): void {
  const dir = app.getPath('userData')
  const done = join(dir, 'renamed-athanor')
  if (existsSync(done) || !existsSync(dir)) return
  try {
    for (const name of readdirSync(dir)) {
      if (!name.endsWith('.json')) continue
      const file = join(dir, name)
      const text = readFileSync(file, 'utf8')
      const next = text.replace(/\b(?:alchemy|ovyra):\/\//g, 'athanor://')
      if (next !== text) writeFileSync(file, next)
    }
    writeFileSync(done, '')
  } catch {
    /* tried again on the next start */
  }
}

// Heavy Mode's engine switches and the graphics card switch have to be set before Chromium
// starts, so they're read straight from the settings file (changes apply on the next start).
try {
  const saved = JSON.parse(readFileSync(join(app.getPath('userData'), 'settings.json'), 'utf8'))
  const perf = saved?.performance
  if (perf?.hardwareAcceleration === false) app.disableHardwareAcceleration()
  if (perf?.heavy) {
    const heap = Math.min(Math.max(Number(perf.pageMemoryMB) || 4096, 1024), 16384)
    app.commandLine.appendSwitch('js-flags', `--max-old-space-size=${heap}`)
    // Background windows and tabs keep full priority.
    app.commandLine.appendSwitch('disable-renderer-backgrounding')
    app.commandLine.appendSwitch('disable-background-timer-throttling')
  }
} catch {
  /* first run: no settings yet */
}
