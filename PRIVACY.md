# Athanor privacy policy

**Short version: Athanor has no servers, no accounts, no analytics and no telemetry. Everything you do stays on your
computer.** This page lists every connection Athanor itself makes, so you can check that for yourself in the source code.

## What Athanor stores, and where

Everything lives in your Windows profile, in `%APPDATA%\Athanor`, and nowhere else:

| What | File | Notes |
| --- | --- | --- |
| Settings, workspaces, speed dial | `settings.json` | |
| History | `history.json` | Clear it any time in Settings → Privacy, or per entry on the History page |
| Bookmarks | `bookmarks.json` | |
| Open tabs (to restore them) | `session.json` | Private windows are never saved |
| Downloads list, site permissions, per-site shield choices | `downloads.json`, `permissions.json`, `shields.json` | |
| Cookies, site data, cache | Chromium's own folders | Cookies are encrypted with Windows' data protection (DPAPI) |
| Ad-blocking filter lists | `filters-full.bin` | Public lists, nothing personal |

Private windows keep everything in memory and write nothing to disk. Uninstalling Athanor leaves this folder in place
so a reinstall keeps your data; delete the folder to remove it completely.

## Every connection Athanor makes on its own

Apart from the websites you visit, Athanor only ever connects to:

| Where | Why | What it sends |
| --- | --- | --- |
| The filter list hosts (EasyList, uBlock Origin's lists on GitHub, Peter Lowe's list, URLhaus, the NoCoin miner list) | Download ad and tracker blocking lists, about once a day | Nothing but a normal download request; no cookies |
| `github.com` (Athanor's releases) | Check for and download updates, every few hours | Nothing but a normal download request; no cookies |
| Your search engine's suggestion service | Search suggestions while you type in the address bar | What you type, **only** with suggestions on (Settings → New Tab & Search), from a separate session without your cookies |
| The sites in your sidebar | Fetch their icons once, so the sidebar looks right | A request for `/favicon.ico`, without cookies |
| The Chrome Web Store | Only when you install or update an extension | The extension's ID |
| The address lookup (DNS) service you choose | Only if you pick Cloudflare, Google, Quad9 or your own (Settings → Connection). Otherwise your network's is used | The names of the sites you open, encrypted |
| The site of a link you point at | So it opens sooner. Turn it off with Get links ready (Settings → Connection). Never in Masked Mode or Tor | Opens a connection, but requests nothing and sends no cookies |
| Cloudflare (`1.1.1.1`, or Google's `8.8.8.8` if that's blocked) | Measuring response time, while the Connection page is open or you press Fix it | An empty connection |
| `speed.cloudflare.com` | Only when you start a speed test | Meaningless test data, without cookies |
| Cloudflare, Google and Quad9's lookup services | Only when you press Compare on the Connection page | Lookups of `example.com`, without cookies |
| `www.msftconnecttest.com` (Windows' own connection test) and a lookup of `example.com` | Only when you press Fix it | A normal request, without cookies |
| The Tor network | Only while an Athanor Tor window is open | Tor's own encrypted traffic. If Tor can't connect, Athanor uses Snowflake bridges, which reach Tor through volunteer proxies and a CDN |

There is no crash reporting, usage tracking, "phone home", experiment system, or advertising ID. Athanor is built on
Electron, which (unlike Google Chrome) contains none of Google's services: no Safe Browsing lookups, no sync, no usage
statistics.

## Protections that are on by default

- Ads, trackers and malware domains blocked with uBlock Origin's filter lists
- Third-party cookies blocked
- HTTPS upgrades for sites that support it
- Fingerprinting protection (canvas, audio and hardware details are randomized per site)
- Global Privacy Control sent to every site
- WebRTC limited to the public network route, so sites can't read your local IP addresses
- DNS over HTTPS whenever your DNS provider supports it
- Search suggestions sent without cookies

## Athanor Tor

Athanor Tor windows send all of their traffic through the Tor network, using the Tor Expert Bundle from the Tor Project
(bundled with the installer and checked against the Tor Project's published checksums). Sites see a Tor exit address
instead of yours. Like Masked Mode, nothing from these windows is kept after you close them. Sidebar sites don't go
through Tor, so they're hidden in these windows. Athanor Tor protects your IP address; it is not Tor Browser, which
also guards against browser fingerprinting.

## Extensions

Chrome extensions you install can read and change websites according to their permissions, the same as in Chrome.
Athanor asks before installing one. Extensions are not loaded in private windows.

## Open source

Athanor's full source code is public at <https://github.com/SkyNexusGH/Alchemy>, so anyone can verify everything on this
page. If you find Athanor sending something not listed here, please [open an issue](https://github.com/SkyNexusGH/Alchemy/issues):
it's a bug.
