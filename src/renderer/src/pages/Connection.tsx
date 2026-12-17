import './pages.css'
import './connection.css'
import { useEffect, useState } from 'react'
import { DNS_PROVIDERS, type ConnectionCheck, type ConnectionLive, type DnsTiming, type NetworkInfo, type SpeedResult } from '@shared/types'
import { api } from '../lib/api'
import { Check, CloudOff, Gauge, Info, Settings as Gear, Wifi, Wrench, X } from '../lib/icons'
import { saveSettings, useSettings } from '../lib/settings'
import { setPageIcon } from '../lib/ui'

document.title = 'Connection'
setPageIcon('<path d="M2.5 9.5a14 14 0 0 1 19 0M5.8 13a9 9 0 0 1 12.4 0M9 16.4a4.4 4.4 0 0 1 6 0M12 19.8h.01"/>')

type Ping = { router: number | null; internet: number | null }

const KIND: Record<NetworkInfo['kind'], string> = { wifi: 'Wi-Fi', mobile: 'Mobile data', cable: 'Cable', other: 'Other (perhaps a VPN)', none: 'None' }
const mbps = (n: number): string => (n >= 100 ? Math.round(n).toString() : n.toFixed(1))
const ms = (n: number | null | undefined): string => (n === undefined ? '…' : n === null ? 'No answer' : `${n} ms`)
const signalWord = (n: number): string => (n >= 75 ? 'Strong' : n >= 50 ? 'Good' : n >= 30 ? 'Weak' : 'Very weak')

/** What a speed is enough for, in everyday terms. */
function enoughFor(down: number): string {
  if (down >= 100) return 'Plenty for several people streaming in 4K and downloading big files.'
  if (down >= 25) return 'Enough for 4K video and video calls.'
  if (down >= 8) return 'Enough for HD video and video calls.'
  if (down >= 3) return 'Fine for browsing and standard video. Data saver can help.'
  return 'Slow. Turning Data saver on will help pages load.'
}

function Fact({ label, value, note }: { label: string; value: string; note?: string }): React.JSX.Element {
  return (
    <div className="card conn-fact">
      <span>{label}</span>
      <b>{value}</b>
      {note && <small>{note}</small>}
    </div>
  )
}

export default function Connection(): React.JSX.Element {
  const [live, setLive] = useState<ConnectionLive | null>(null)
  const [ping, setPing] = useState<Ping>()

  // Kept fresh only while you're looking at the page.
  useEffect(() => {
    let stopped = false
    let timer: ReturnType<typeof setTimeout>
    const tick = async (): Promise<void> => {
      if (!document.hidden) {
        const [i, p] = await Promise.all([api.invoke<ConnectionLive>('connection:info'), api.invoke<Ping>('connection:ping')]).catch(() => [null, null] as const)
        if (stopped) return
        if (i) setLive(i)
        if (p) setPing(p)
      }
      timer = setTimeout(() => void tick(), 5000)
    }
    void tick()
    return () => {
      stopped = true
      clearTimeout(timer)
    }
  }, [])

  const n = live?.network
  const linked = !!live?.online && n?.kind !== 'none'
  const works = linked && ping?.internet !== null
  const title = !live || !ping ? 'Checking…' : !linked ? 'You’re offline' : !works ? 'Connected, but the internet isn’t answering' : 'You’re online'

  return (
    <div className="page">
      <div className="page-head">
        <span className="page-icon">{live && !linked ? <CloudOff size={22} /> : <Wifi size={22} />}</span>
        <div>
          <h1>{title}</h1>
          {n && n.kind !== 'none' && (
            <div className="conn-sub">
              {KIND[n.kind]}
              {n.name ? ` · ${n.name}` : ''}
              {n.metered ? ' · Metered' : ''}
            </div>
          )}
        </div>
        <span className="spacer" />
        <button className="btn" onClick={() => api.invoke('internal:open', 'settings', 'connection')}>
          <Gear size={15} /> Settings
        </button>
      </div>

      <div className="conn-facts">
        {n?.kind === 'wifi' && n.signal !== undefined && <Fact label="Wi-Fi signal" value={`${n.signal}%`} note={[signalWord(n.signal), n.band].filter(Boolean).join(' · ')} />}
        <Fact label="Router" value={ms(ping?.router)} note={ping?.router === null && works ? 'Some routers never answer' : 'Response time'} />
        <Fact label="Internet" value={ms(ping?.internet)} note="Response time" />
        {!!n?.linkMbps && <Fact label="Link speed" value={`${n.linkMbps} Mbit/s`} note="To your router, at most" />}
      </div>

      <Speed />
      <Fix />
      <Lookups />
      <p className="conn-note">
        <Info size={14} /> While this page is open, the internet’s response time is checked against Cloudflare (or Google if that’s blocked). Your network’s name and signal never leave this PC.
      </p>
    </div>
  )
}

function Speed(): React.JSX.Element {
  const [now, setNow] = useState<{ step: 'ping' | 'down' | 'up'; mbps: number } | null>(null)
  const [down, setDown] = useState<number | null>(null)
  const [result, setResult] = useState<SpeedResult | null>(null)
  useEffect(
    () =>
      api.on('connection:speed', (p: { step: 'ping' | 'down' | 'up'; mbps: number }) => {
        // Late news from a test that has already ended is ignored.
        setNow((cur) => (cur ? p : cur))
        if (p.step === 'down' && p.mbps) setDown(p.mbps)
      }),
    []
  )
  const start = async (): Promise<void> => {
    setResult(null)
    setDown(null)
    setNow({ step: 'ping', mbps: 0 })
    const r = await api.invoke<SpeedResult>('connection:speedtest')
    setNow(null)
    setResult(r)
  }
  const good = result?.ok ? result : null
  const shownDown = good ? good.down : down
  const shownUp = good ? good.up : now?.step === 'up' ? now.mbps : null
  return (
    <section className="card conn-card">
      <div className="conn-head">
        <Gauge size={18} />
        <div>
          <h2>Speed test</h2>
          <p>Uses Cloudflare’s test servers and up to 280 MB of data, less on slower connections.</p>
        </div>
        {now ? (
          <button className="btn" onClick={() => api.invoke('connection:stop')}>
            <X size={15} /> Stop
          </button>
        ) : (
          <button className="btn primary" onClick={() => void start()}>
            {result ? 'Test again' : 'Start test'}
          </button>
        )}
      </div>
      {(now || good) && (
        <div className="conn-speeds">
          <div className={now?.step === 'down' ? 'on' : ''}>
            <span>Download</span>
            <b>{shownDown ? mbps(shownDown) : '–'}</b>
            <small>Mbit/s</small>
          </div>
          <div className={now?.step === 'up' ? 'on' : ''}>
            <span>Upload</span>
            <b>{shownUp ? mbps(shownUp) : '–'}</b>
            <small>Mbit/s</small>
          </div>
          <div className={now?.step === 'ping' ? 'on' : ''}>
            <span>Response</span>
            <b>{good?.ping ?? '–'}</b>
            <small>ms</small>
          </div>
        </div>
      )}
      {good && (
        <p className="conn-verdict">
          {enoughFor(good.down)} <span>Used {good.usedMB} MB.</span>
        </p>
      )}
      {result && !result.ok && result.error && <p className="conn-verdict bad">{result.error}</p>}
    </section>
  )
}

function Fix(): React.JSX.Element {
  const [steps, setSteps] = useState<ConnectionCheck['steps']>([])
  const [result, setResult] = useState<ConnectionCheck | null>(null)
  const [busy, setBusy] = useState(false)
  useEffect(() => api.on('connection:steps', setSteps), [])
  const start = async (): Promise<void> => {
    setBusy(true)
    setResult(null)
    setSteps([])
    const r = await api.invoke<ConnectionCheck>('connection:fix').catch(() => null)
    if (r) {
      setSteps(r.steps)
      setResult(r)
    }
    setBusy(false)
  }
  return (
    <section className="card conn-card">
      <div className="conn-head">
        <Wrench size={18} />
        <div>
          <h2>Fix my connection</h2>
          <p>Clears stuck connections, then finds where things stop. Calls and uploads in Athanor may be interrupted.</p>
        </div>
        <button className="btn primary" disabled={busy} onClick={() => void start()}>
          {busy ? 'Checking…' : 'Fix it'}
        </button>
      </div>
      {steps.length > 0 && (
        <ul className="conn-steps">
          {steps.map((s) => (
            <li key={s.id} className={s.ok === false ? 'bad' : s.ok ? 'ok' : ''}>
              {s.ok === false ? <X size={15} aria-label="Problem" /> : s.ok ? <Check size={15} aria-label="OK" /> : <Info size={15} aria-label="Unknown" />}
              <b>{s.label}</b>
              <span>{s.detail}</span>
            </li>
          ))}
        </ul>
      )}
      {result && (
        <div className={`conn-verdict${result.ok ? '' : ' bad'}`} role="status">
          {result.verdict}
          {result.action === 'wifi' && (
            <button className="btn small" onClick={() => api.invoke('connection:wifi')}>
              Open Windows’ Wi-Fi settings
            </button>
          )}
          {result.action === 'signin' && (
            <button className="btn small" onClick={() => api.invoke('connection:signin')}>
              Open the sign-in page
            </button>
          )}
          {result.action === 'dns' && (
            <button className="btn small" onClick={() => api.invoke('internal:open', 'settings', 'connection')}>
              Change address lookups
            </button>
          )}
        </div>
      )}
    </section>
  )
}

/** Compares lookup services from here, since the quickest one depends on where you are. */
function Lookups(): React.JSX.Element {
  const dns = useSettings((s) => s.settings)?.dns ?? { provider: 'auto' as const }
  const [times, setTimes] = useState<DnsTiming[] | null>(null)
  const [busy, setBusy] = useState(false)
  const start = async (): Promise<void> => {
    setBusy(true)
    setTimes(await api.invoke<DnsTiming[]>('connection:dns').catch(() => []))
    setBusy(false)
  }
  const name = (id: DnsTiming['id']): string => (id === 'auto' ? 'Your network (Automatic)' : (DNS_PROVIDERS.find((p) => p.id === id)?.label ?? id))
  const sorted = [...(times ?? [])].sort((a, b) => (a.ms ?? 1e9) - (b.ms ?? 1e9))
  return (
    <section className="card conn-card">
      <div className="conn-head">
        <Wifi size={18} />
        <div>
          <h2>Quickest address lookups</h2>
          <p>Every new site starts with a lookup. This asks each service for example.com a few times and compares them.</p>
        </div>
        <button className="btn primary" disabled={busy} onClick={() => void start()}>
          {busy ? 'Comparing…' : times ? 'Compare again' : 'Compare'}
        </button>
      </div>
      {sorted.length > 0 && (
        <ul className="conn-steps">
          {sorted.map((t) => (
            <li key={t.id}>
              <b>{name(t.id)}</b>
              <span>{ms(t.ms)}</span>
              {dns.provider === t.id ? (
                <em>In use</em>
              ) : (
                <button className="btn small" disabled={t.ms === null} onClick={() => saveSettings({ dns: { ...dns, provider: t.id } })}>
                  Use this
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
      {sorted.length > 0 && <p className="conn-note">A few milliseconds either way won’t be noticeable. The service you pick sees which sites you look up.</p>}
    </section>
  )
}
