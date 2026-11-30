# references

Raw Power Play USA pages, plus the extension that collects them.

## Layout

```
view-source_https___powerplayusa.net_<path>.txt   raw page HTML (view-source), 13 so far
bills/chamber-<n>/<bill id>.txt                   bill pages, written by the collector
api/<endpoint>.json                               Bot API snapshots
sitemap.json                                      every collected file, its URL and size
needed.json                                       pages the game tools still need
collector/                                        the Chrome extension that fills this repo
```

Filename convention: `view-source_https___powerplayusa.net_<path with / replaced by _>.txt`.
No query string.

## Collector

`collector/` is a Chrome extension released from this repo
(**Releases → PPUSA-Collector-v*.zip**).

It opens the pages while you are signed in, follows their pagers, and commits each
raw page here. It covers core pages, both chambers and every bill, every
corporation and its eight subpages, the political directories, every player page,
states and parties, and the Bot API endpoints.

Install: download the release zip, unzip, `chrome://extensions` → Developer mode →
**Load unpacked**. Open a `powerplayusa.net` tab, click the toolbar icon, paste the
repo (`Internetanyahu/references`) and a fine-grained token with **Contents:
read/write**.

Runs are resumable: already-pushed files are skipped, and `sitemap.json` is rewritten
each run with what exists.

See [collector/README.md](collector/README.md) for what each button collects, how the
client-side chamber pagers are driven, and the limits.

## Why an extension

The site returns Cloudflare `403` to non-browser requests, so no crawler or CI job can
fetch these pages. The collector works from a signed-in tab with the page's own
cookies and can click the game's own table pagers.
