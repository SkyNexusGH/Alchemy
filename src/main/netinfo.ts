import { execFile } from 'node:child_process'
import { connect } from 'node:net'
import type { NetworkInfo } from '@shared/types'

/**
 * What Windows knows about the connection: Wi-Fi or cable, its name and signal, and whether
 * it's marked as metered. Everything here stays on this PC.
 */

const run = (file: string, args: string[], timeout: number): Promise<string | null> =>
  new Promise((resolve) => {
    execFile(file, args, { windowsHide: true, timeout, encoding: 'utf8' }, (err, stdout) => resolve(err && !stdout ? null : stdout))
  })

// WinRT rather than netsh: netsh's labels are translated, and newer Windows hides them behind
// the location permission.
const PROFILE = `
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [Text.Encoding]::UTF8
[void][Windows.Networking.Connectivity.NetworkInformation, Windows.Networking.Connectivity, ContentType = WindowsRuntime]
$p = [Windows.Networking.Connectivity.NetworkInformation]::GetInternetConnectionProfile()
if (-not $p) { '{"kind":"none"}'; exit 0 }
$c = $p.GetConnectionCost()
@{
  kind = $(if ($p.IsWlanConnectionProfile) { 'wifi' } elseif ($p.IsWwanConnectionProfile) { 'mobile' } elseif ($p.NetworkAdapter.IanaInterfaceType -eq 6) { 'cable' } else { 'other' })
  name = $p.ProfileName
  bars = $p.GetSignalBars()
  linkMbps = [math]::Round($p.NetworkAdapter.InboundMaxBitsPerSecond / 1000000)
  metered = ("$($c.NetworkCostType)" -in 'Fixed', 'Variable') -or $c.Roaming
} | ConvertTo-Json -Compress`

/** Null when Windows couldn't be asked. */
export async function networkInfo(detailed = false): Promise<NetworkInfo | null> {
  if (process.platform !== 'win32') return null
  const encoded = Buffer.from(PROFILE, 'utf16le').toString('base64')
  const [profile, wlan] = await Promise.all([
    run('powershell.exe', ['-NoProfile', '-NonInteractive', '-WindowStyle', 'Hidden', '-EncodedCommand', encoded], 10_000),
    detailed ? run('netsh.exe', ['wlan', 'show', 'interfaces'], 5000) : null
  ])
  try {
    const p = JSON.parse((profile ?? '').trim()) as NetworkInfo
    if (p.kind === 'wifi' && wlan) {
      // Only the numbers are read, because the labels are in Windows' language.
      const signal = /:\s*(\d{1,3})\s*%/.exec(wlan)
      const band = /:\s*(2[.,]4|5|6)\s*GHz/i.exec(wlan)
      if (signal) p.signal = Math.min(100, Number(signal[1]))
      if (band) p.band = `${band[1].replace(',', '.')} GHz`
    }
    if (p.kind === 'wifi' && p.signal === undefined && typeof p.bars === 'number') p.signal = p.bars * 20
    return p
  } catch {
    return null
  }
}

/** The router's address, from the route Windows uses for everything else. */
async function gateway(): Promise<string | null> {
  const out = await run('route.exe', ['print', '-4', '0.0.0.0'], 5000)
  const routes = [...(out ?? '').matchAll(/^\s*0\.0\.0\.0\s+0\.0\.0\.0\s+(\d+\.\d+\.\d+\.\d+)\s+\S+\s+(\d+)/gm)]
  routes.sort((a, b) => Number(a[2]) - Number(b[2]))
  return routes[0]?.[1] ?? null
}

/** How long the router takes to answer, in ms; null if it didn't (some never answer pings). */
export async function routerPing(): Promise<number | null> {
  const ip = await gateway()
  if (!ip) return null
  const out = await run('ping.exe', ['-n', '1', '-w', '1500', ip], 4000)
  const ms = /[=<]\s*(\d+)\s*ms/i.exec(out ?? '')
  return ms ? Number(ms[1]) : null
}

/** How long a connection to a server takes to open, in ms; null if it didn't. */
export function connectTime(host: string, port: number, timeout = 3000): Promise<number | null> {
  return new Promise((resolve) => {
    const started = performance.now()
    const socket = connect({ host, port })
    const done = (ms: number | null): void => {
      socket.destroy()
      resolve(ms)
    }
    socket.setTimeout(timeout, () => done(null))
    socket.once('connect', () => done(Math.max(1, Math.round(performance.now() - started))))
    socket.once('error', () => done(null))
  })
}

/** Response time of the internet itself: Cloudflare's public server, or Google's if that's blocked. */
export const internetPing = async (): Promise<number | null> => (await connectTime('1.1.1.1', 443)) ?? (await connectTime('8.8.8.8', 443))
