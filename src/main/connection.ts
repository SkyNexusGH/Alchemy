import { app, net, session, type Session } from 'electron'
import { Resolver } from 'node:dns/promises'
import { networkInterfaces } from 'node:os'
import { DNS_PROVIDERS, type ConnectionCheck, type ConnectionLive, type DnsTiming, type NetworkInfo, type SpeedResult, type ToastData } from '@shared/types'
import { broadcast } from './broadcast'
import { dataSaverActive, initDataSaver, setMetered } from './datasaver'
import { downloadsRunning, resumeDropped } from './downloads'
import { connectTime, internetPing, networkInfo, routerPing } from './netinfo'
import { getSettings, onSettingsChanged } from './settings'
import type { Tab } from './tab'
import { BrowserWin } from './window'

// ---- address lookups (DNS) ------------------------------------------------------------

/** A DNS over HTTPS address people can type in themselves. */
export function validDnsUrl(url: string): boolean {
  try {
    return new URL(url.replace('{?dns}', '')).protocol === 'https:' && url.length < 300
  } catch {
    return false
  }
}

let appliedDns = ''

/**
 * Lookups are encrypted whenever possible. If the chosen service can't be reached (school and
 * hotel networks often block them), the network's own is used, so pages still load.
 */
function applyDns(): void {
  const dns = getSettings().dns ?? { provider: 'auto' }
  const url = dns.provider === 'custom' ? (dns.url ?? '') : (DNS_PROVIDERS.find((p) => p.id === dns.provider)?.url ?? '')
  if (url === appliedDns) return
  try {
    app.configureHostResolver({ secureDnsMode: 'automatic', secureDnsServers: url && validDnsUrl(url) ? [url] : [] })
    appliedDns = url
  } catch (err) {
    console.error('[dns] could not use', url, err)
  }
}

const median = (list: number[]): number | null => (list.length ? Math.round([...list].sort((a, b) => a - b)[Math.floor(list.length / 2)]) : null)

async function timed(times: number, fn: () => Promise<unknown>): Promise<number | null> {
  const took: number[] = []
  // The first one opens the connection, which only happens now and then, so it isn't counted.
  for (let i = 0; i <= times; i++) {
    const started = performance.now()
    try {
      await fn()
      if (i) took.push(performance.now() - started)
    } catch {
      if (!i) return null
    }
  }
  return median(took)
}

/** A DNS question for example.com, the way DNS over HTTPS wants it. */
const QUESTION = Buffer.concat([Buffer.from([0, 0, 1, 0, 0, 1, 0, 0, 0, 0, 0, 0]), Buffer.from('\x07example\x03com\x00'), Buffer.from([0, 1, 0, 1])]).toString('base64url')

/** Times each lookup service with a question for example.com. Only when you ask for it. */
export async function testDns(): Promise<DnsTiming[]> {
  const own = new Resolver({ timeout: 2000, tries: 1 })
  return Promise.all([
    timed(5, () => own.resolve4('example.com')).then((ms) => ({ id: 'auto' as const, ms })),
    ...DNS_PROVIDERS.map(async (p) => ({
      id: p.id,
      ms: await timed(5, async () => {
        const res = await testSession().fetch(`${p.url}?dns=${QUESTION}`, { headers: { accept: 'application/dns-message' }, cache: 'no-store', signal: AbortSignal.timeout(2500) })
        if (!res.ok) throw new Error(String(res.status))
        await res.arrayBuffer()
      })
    }))
  ])
}

// ---- dropping and coming back ---------------------------------------------------------

/** Load errors that come from the connection rather than the site's own answer. */
const CONNECTION_ERRORS = new Set([-7, -15, -21, -100, -101, -102, -104, -105, -106, -109, -118, -137, -324])

let online = true
let info: NetworkInfo | null = null
let interfaces = ''
let downFor = 0
let toldOffline = false
let askedAt = 0
const waiting = new WeakMap<Tab, { key: string; tries: number; loads: number; next: number; busy: boolean }>()

const everyTab = (): { tab: Tab; bw: BrowserWin }[] => [...BrowserWin.all].flatMap((bw) => bw.tabs.map((tab) => ({ tab, bw })))
const toast = (data: ToastData): void => {
  for (const bw of BrowserWin.all) bw.send('toast', data)
}

/** Whether a page's own site answers again. Looked up the same way as the page itself. */
async function reachable(ses: Session, url: string): Promise<boolean> {
  try {
    const { hostname, port, protocol } = new URL(url)
    const { endpoints } = await ses.resolveHost(hostname.replace(/^\[|\]$/g, ''), { cacheUsage: 'disallowed' })
    for (const e of endpoints.slice(0, 2)) if ((await connectTime(e.address, Number(port) || (protocol === 'http:' ? 80 : 443))) !== null) return true
  } catch {
    /* still down */
  }
  return false
}

/** Loads pages that failed because of the connection again, once their site answers. */
async function retryPages(): Promise<void> {
  const now = Date.now()
  for (const { tab, bw } of everyTab()) {
    const failed = tab.failure
    const wc = tab.wc
    if (!failed || !wc || !/^https?:/.test(failed.url) || !CONNECTION_ERRORS.has(Number(failed.code))) continue
    let w = waiting.get(tab)
    // A page that keeps failing even though its site answers isn't tried forever.
    if (w?.key !== failed.url) waiting.set(tab, (w = { key: failed.url, tries: 0, loads: 0, next: now + 2000, busy: false }))
    if (w.busy || now < w.next || w.loads >= 3 || w.tries >= 40) continue
    w.busy = true
    w.tries++
    // Tor pages are never checked directly, which would go around Tor; they're just loaded again.
    void (bw.tor ? Promise.resolve(true) : reachable(wc.session, failed.url)).then((ok) => {
      w.busy = false
      w.next = Date.now() + Math.min(60_000, 3000 * 1.5 ** w.tries)
      if (!ok || tab.failure?.url !== failed.url) return
      w.loads++
      tab.load(failed.url)
    })
  }
}

/** The connection is back, or changed: try everything that was cut off straight away. */
function recover(): void {
  for (const { tab } of everyTab()) {
    const w = waiting.get(tab)
    if (w) Object.assign(w, { tries: 0, loads: 0, next: 0 })
  }
  void retryPages()
}

async function refreshInfo(): Promise<void> {
  askedAt = Date.now()
  info = await networkInfo()
  setMetered(!!info?.metered)
}

async function watch(): Promise<void> {
  const now = Object.entries(networkInterfaces())
    .flatMap(([name, list]) => (list ?? []).filter((a) => !a.internal && !a.address.startsWith('fe80')).map((a) => `${name}=${a.address}`))
    .sort()
    .join()
  const changed = now !== interfaces
  interfaces = now
  // Virtual network adapters make Chromium think there's still a connection; Windows knows better.
  if (changed || (!online && Date.now() - askedAt > 10_000)) await refreshInfo()
  const up = net.isOnline() && info?.kind !== 'none'
  if (up) {
    downFor = 0
    if (!online) {
      online = true
      const pages = everyTab().filter(({ tab }) => tab.failure && CONNECTION_ERRORS.has(Number(tab.failure.code))).length
      const files = resumeDropped(true)
      const what = [pages && `${pages} page${pages === 1 ? '' : 's'}`, files && `${files} download${files === 1 ? '' : 's'}`].filter(Boolean).join(' and ')
      if (toldOffline || what) toast({ text: what ? `Back online. Picking up ${what} again.` : 'Back online' })
      toldOffline = false
      broadcast('connection:online', true)
    }
    if (changed) recover()
  } else {
    // A blink while switching networks isn't worth mentioning.
    if (++downFor === 2) {
      online = false
      toldOffline = true
      toast({ text: 'You’re offline. Pages and downloads carry on when you’re back.', ms: 6000 })
      broadcast('connection:online', false)
    }
  }
  if (online) {
    resumeDropped(false)
    await retryPages()
  }
}

export function initConnection(): void {
  applyDns()
  onSettingsChanged(applyDns)
  initDataSaver()
  let watching = false
  setInterval(() => {
    if (watching) return
    watching = true
    void watch()
      .catch((err) => console.error('[connection]', err))
      .finally(() => (watching = false))
  }, 2500)
}

// ---- the Connection page ----------------------------------------------------------------

export async function connectionInfo(): Promise<ConnectionLive> {
  const network = await networkInfo(true)
  if (network) setMetered(!!network.metered)
  return { online: online && net.isOnline(), network, saver: dataSaverActive() }
}

export async function connectionPing(): Promise<{ router: number | null; internet: number | null }> {
  const [router, internet] = await Promise.all([routerPing(), internetPing()])
  return { router, internet }
}

/** Tests use a session of their own: no cookies, and the network limiter doesn't slow them. */
const testSession = (): Session => session.fromPartition('athanor-speedtest', { cache: false })

let speedStop: AbortController | null = null
export const stopSpeedTest = (): void => speedStop?.abort()

const MB = 1_000_000
const SPEED = 'https://speed.cloudflare.com'

/** Moves data for a few seconds over several connections at once, and reports the steady speed. */
async function measure(seconds: number, maxBytes: number, stop: AbortSignal, worker: (count: (n: number) => void, signal: AbortSignal, left: () => number) => Promise<void>, onSpeed: (mbps: number) => void): Promise<{ mbps: number; bytes: number }> {
  const end = new AbortController()
  const signal = AbortSignal.any([stop, end.signal])
  const started = performance.now()
  const marks: { t: number; bytes: number }[] = [{ t: 0, bytes: 0 }]
  let bytes = 0
  let failure: unknown
  const elapsed = (): number => (performance.now() - started) / 1000
  // The first second is the connection getting up to speed, so it isn't counted.
  const speed = (): number => {
    const t = elapsed()
    const from = t > 1.8 ? (marks.find((m) => m.t >= 1) ?? marks[0]) : marks[0]
    return t > from.t ? ((bytes - from.bytes) * 8) / MB / (t - from.t) : 0
  }
  const timer = setInterval(() => {
    marks.push({ t: elapsed(), bytes })
    onSpeed(speed())
    if (elapsed() >= seconds || bytes >= maxBytes) end.abort()
  }, 200)
  let final = 0
  end.signal.addEventListener('abort', () => (final = speed()), { once: true })
  await Promise.all(
    Array.from({ length: 4 }, async () => {
      try {
        while (!signal.aborted) await worker((n) => (bytes += n), signal, () => maxBytes - bytes)
      } catch (err) {
        if (!signal.aborted) failure = err
      }
    })
  )
  if (!end.signal.aborted) final = speed()
  clearInterval(timer)
  stop.throwIfAborted()
  if (!bytes) throw failure ?? new Error('No data arrived.')
  return { mbps: final, bytes }
}

/** Download, upload and response time, against Cloudflare's speed test servers. */
export async function speedTest(): Promise<SpeedResult> {
  speedStop?.abort()
  const stop = (speedStop = new AbortController())
  const ses = testSession()
  const say = (step: 'ping' | 'down' | 'up', mbps = 0): void => broadcast('connection:speed', { step, mbps })
  try {
    say('ping')
    const pings: number[] = []
    for (let i = 0; i < 6 && !stop.signal.aborted; i++) {
      const ms = await internetPing()
      if (ms !== null) pings.push(ms)
    }
    say('down')
    const down = await measure(
      7,
      200 * MB,
      stop.signal,
      async (count, signal) => {
        const res = await ses.fetch(`${SPEED}/__down?bytes=${25 * MB}`, { cache: 'no-store', signal })
        if (!res.ok || !res.body) throw new Error(`The speed test server said no (${res.status}).`)
        for await (const chunk of res.body as unknown as AsyncIterable<Uint8Array>) count(chunk.length)
      },
      (mbps) => say('down', mbps)
    )
    say('up')
    // Pieces small enough that a slow upload still finishes a few.
    const piece = Buffer.alloc(down.mbps > 50 ? 2 * MB : down.mbps > 10 ? MB / 2 : MB / 8)
    const up = await measure(
      6,
      80 * MB,
      stop.signal,
      async (count, signal) => {
        const res = await ses.fetch(`${SPEED}/__up`, { method: 'POST', body: piece, cache: 'no-store', signal })
        if (!res.ok) throw new Error(`The speed test server said no (${res.status}).`)
        await res.arrayBuffer()
        count(piece.length)
      },
      (mbps) => say('up', mbps)
    )
    return { ok: true, down: down.mbps, up: up.mbps, ping: median(pings), usedMB: Math.round((down.bytes + up.bytes) / MB) }
  } catch (err) {
    if (stop.signal.aborted) return { ok: false, error: '' }
    return { ok: false, error: err instanceof Error && /server said no/.test(err.message) ? err.message : 'Couldn’t reach the speed test server.' }
  } finally {
    if (speedStop === stop) speedStop = null
    await ses.closeAllConnections().catch(() => {})
  }
}

const sessionsInUse = (): Set<Session> => new Set([session.defaultSession, ...everyTab().flatMap(({ tab }) => (tab.wc ? [tab.wc.session] : []))])

async function looksUp(): Promise<boolean> {
  try {
    return (await session.defaultSession.resolveHost('example.com', { cacheUsage: 'disallowed' })).endpoints.length > 0
  } catch {
    return false
  }
}

/** Windows' own test page: a network that wants you to sign in answers with something else. */
async function webWorks(): Promise<'ok' | 'signin' | 'no'> {
  try {
    const res = await testSession().fetch('http://www.msftconnecttest.com/connecttest.txt', { cache: 'no-store', signal: AbortSignal.timeout(6000) })
    return (await res.text()).trim() === 'Microsoft Connect Test' ? 'ok' : 'signin'
  } catch {
    return 'no'
  }
}

/**
 * Fix my connection: follows the path a page takes (this PC, the router, the internet, address
 * lookups, a page), freshens what can go stale, and says where it stops.
 */
export async function fixConnection(): Promise<ConnectionCheck> {
  const steps: ConnectionCheck['steps'] = []
  const step = (id: string, label: string, ok: boolean | null, detail: string): void => {
    steps.push({ id, label, ok, detail })
    broadcast('connection:steps', steps)
  }

  // Old addresses and stuck connections first. Running downloads are left alone.
  const busy = downloadsRunning()
  for (const ses of sessionsInUse()) {
    await ses.clearHostResolverCache().catch(() => {})
    if (!busy) await ses.closeAllConnections().catch(() => {})
  }
  step('clean', 'Cleared old connections', true, busy ? 'Saved addresses cleared. Connections were kept, because something is downloading.' : 'Saved addresses and open connections cleared.')

  const network = await networkInfo(true)
  const linked = net.isOnline() && network?.kind !== 'none'
  const where = network?.kind === 'wifi' ? 'Wi-Fi' : 'network'
  step('link', 'Connected to a network', linked, linked ? (network?.name ? `${network.name}${network.signal === undefined ? '' : `, signal ${network.signal}%`}` : 'Connected') : 'No Wi-Fi or cable connection.')
  if (!linked) return { steps, ok: false, verdict: 'This PC isn’t connected to a network. Turn Wi-Fi on and pick your network, or check the cable.', action: 'wifi' }

  const [{ router, internet }, dnsOk, web] = await Promise.all([connectionPing(), looksUp(), webWorks()])
  const through = internet !== null || web === 'ok'
  // Some routers never answer, which means nothing as long as the internet works.
  step('router', 'Router', router !== null ? true : through ? null : false, router !== null ? `Answers in ${router} ms` : through ? 'Doesn’t answer checks, but it’s passing traffic on' : 'No answer')
  step('internet', 'Internet', through, internet !== null ? `Answers in ${internet} ms` : through ? 'Working' : 'No answer')
  step('dns', 'Looking up addresses', dnsOk, dnsOk ? 'Working' : 'Addresses aren’t being found')
  step('web', 'Loading a page', web === 'ok', web === 'ok' ? 'Working' : web === 'signin' ? 'The network showed its own page instead' : 'The test page didn’t load')

  recover()
  resumeDropped(true)
  if (web === 'signin') return { steps, ok: false, verdict: 'This network wants you to sign in or accept its terms first.', action: 'signin' }
  if (!through && router === null) return { steps, ok: false, verdict: `You’re connected to the ${where}, but the router isn’t answering. Move closer, or turn the router off and on again.`, action: 'wifi' }
  if (!through) return { steps, ok: false, verdict: 'Your router works, but it has no internet. Restart it, and if that doesn’t help, the problem is with your internet provider.' }
  if (!dnsOk)
    return (getSettings().dns?.provider ?? 'auto') === 'auto'
      ? { steps, ok: false, verdict: 'The internet works, but your network can’t look up site addresses. Choosing Cloudflare or Google for address lookups usually fixes this.', action: 'dns' }
      : { steps, ok: false, verdict: 'The internet works, but addresses aren’t being found. Try setting address lookups back to Automatic.', action: 'dns' }
  if (web === 'no') return { steps, ok: false, verdict: 'The internet answers, but web pages don’t load. A VPN, proxy or security app may be blocking them.' }
  if (network?.kind === 'wifi' && (network.signal ?? 100) < 45) return { steps, ok: true, verdict: 'Everything works, but the Wi-Fi signal is weak, which makes pages slow. Moving closer to the router will help most.' }
  if ((router ?? 0) > 60) return { steps, ok: true, verdict: 'Everything works, but your router is slow to answer. The Wi-Fi may be crowded: try 5 GHz, or restart the router.' }
  if ((internet ?? 0) > 200) return { steps, ok: true, verdict: 'Everything works, but the internet is slow to answer right now.' }
  return { steps, ok: true, verdict: 'Your connection is working. If one site still won’t load, the problem is on its side.' }
}
