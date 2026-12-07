import { app, type WebContents } from 'electron'

/**
 * Google refuses to sign in from browsers built on Electron ("This browser or app may not be
 * secure"), even with a plain Chrome user agent. Its sign-in pages do accept Firefox, so on
 * accounts.google.com Athanor presents itself as Firefox: the user agent header and
 * navigator.userAgent say Firefox, and the Chrome-only client hints (Sec-CH-UA headers,
 * navigator.userAgentData) are left out so nothing contradicts it. Other browsers built on
 * Electron (Min, Ferdium) do the same. Everywhere else stays plain Chrome.
 */

const SIGN_IN_HOSTS = new Set(['accounts.google.com'])

export function isGoogleSignIn(url: string | null | undefined): boolean {
  if (!url) return false
  try {
    const { protocol, hostname } = new URL(url)
    return protocol === 'https:' && SIGN_IN_HOSTS.has(hostname)
  } catch {
    return false
  }
}

/** A current Firefox release: one every four weeks since Firefox 128 (9 July 2024), one behind to be safe. */
function firefoxVersion(): number {
  const weeks = (Date.now() - Date.UTC(2024, 6, 9)) / (7 * 24 * 3600 * 1000)
  return Math.max(128, 128 + Math.floor(weeks / 4) - 1)
}

function firefoxUserAgent(): string {
  const v = firefoxVersion()
  const os =
    process.platform === 'darwin' ? 'Macintosh; Intel Mac OS X 10.15' : process.platform === 'linux' ? 'X11; Linux x86_64' : 'Windows NT 10.0; Win64; x64'
  return `Mozilla/5.0 (${os}; rv:${v}.0) Gecko/20100101 Firefox/${v}.0`
}

/** For a request to (or made by) Google's sign-in page: Firefox's user agent and no Chrome client hints. */
export function fixGoogleSignInHeaders(headers: Record<string, string>, url: string, top: string | null | undefined): void {
  if (!isGoogleSignIn(url) && !isGoogleSignIn(top)) return
  for (const name of Object.keys(headers)) {
    const n = name.toLowerCase()
    if (n === 'user-agent' || n.startsWith('sec-ch-ua')) delete headers[name]
  }
  headers['User-Agent'] = firefoxUserAgent()
}

/** While a tab or pop-up is on Google's sign-in page, its pages see Firefox too. */
const usual = new WeakMap<WebContents, string>()

function watch(wc: WebContents): void {
  wc.on('did-start-navigation', (details) => {
    if (!details.isMainFrame || details.isSameDocument) return
    const signingIn = isGoogleSignIn(details.url)
    const switched = usual.has(wc)
    if (signingIn && !switched) {
      usual.set(wc, wc.getUserAgent())
      wc.setUserAgent(firefoxUserAgent())
    } else if (!signingIn && switched) {
      wc.setUserAgent(usual.get(wc)!)
      usual.delete(wc)
    }
  })
}

export function setupGoogleSignIn(): void {
  app.on('web-contents-created', (_e, wc) => {
    if (wc.getType() !== 'backgroundPage') watch(wc)
  })
}
