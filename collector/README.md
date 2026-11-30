# PPUSA References Collector

Loads the pages Power Play USA serves, follows their pagers, and commits every raw
page into this repo with the naming the dumps already use:

```
view-source_https___powerplayusa.net_<path with / replaced by _>.txt
```

Bills and API snapshots go to `bills/` and `api/`. `sitemap.json` is rewritten at
the end of a run and lists every file with its source URL and size.

Why an extension: `powerplayusa.net` answers Cloudflare `403` to non-browser
requests, so a script cannot crawl it. The extension fetches from a signed-in tab
(same origin, cookies included) and can drive the game's own client-side table
pagers in a hidden iframe.

## Install

1. Download `PPUSA-Collector-v1.0.0.zip` from Releases and unzip it, **or** clone the
   repo and use the `collector/` folder.
2. `chrome://extensions` → Developer mode → **Load unpacked** → pick the folder with
   `collector/manifest.json`.
3. Open any `powerplayusa.net` page while signed in. There are two ways to start:
   - click the **REFS** button in the bottom-right corner of the page, or
   - click the extension icon in the toolbar (pin it from the puzzle-piece menu if
     it is hidden) and press **Open collector panel** or a run button there.
4. Fill in **repo** (`Internetanyahu/references`), a fine-grained token with
   **Contents: read/write** on it, and optionally a Bot API key for `api/`.

## What it collects

| Button | Covers |
| --- | --- |
| Collect everything | all of the below, in one resumable run |
| This page | the page you are on (keeps query string out of the filename) |
| Core pages | `/`, `/outreach`, `/notifications`, `/account`, both chambers and committees, `/elections/overview`, `/executive/metrics`, `/conflicts`, `/wiki/docs`, and the three national directories |
| Bills | pages chamber 1 and 2 tables via the game's own scroll buttons, collects every bill link, then fetches each bill page |
| Corporations | paginates `/economy/corporations`, then all eight subpages of every corporation |
| Players | paginates `/national/politicians`, then every `/users/{id}` page |
| States + parties | paginates `/national/states` and `/national/parties`, then each state/party page |
| Bot API snapshots | `tick`, `states`, `parties`, `elections`, `commodities`, `stocks`, `presidential` as JSON in `api/` |

## Pagination

- Server-rendered lists: follows `rel=next`, "Next"/"›" anchors and `?page=N` links,
  stopping on a repeat or after `maxListPages` (40).
- Chamber tables: rendered by the game's JS, so the collector opens the page in a
  hidden same-origin iframe and clicks `#floorBillsScrollRightBtn` /
  `#committeeBillsScrollRightBtn` until they stop moving, harvesting bill links.

## Resuming and re-running

Every finished file is recorded in `chrome.storage.local` (`refs_state`). A re-run
skips files already pushed, so a run that hits a rate limit or the browser closing
continues where it stopped. **Clear resume state** forces a full re-check.

Writes are paced at 400 ms by default. GitHub allows 5,000 authenticated requests an
hour; a full run over a few hundred bills plus players stays under it.

## Limits

- Needs a signed-in tab on `powerplayusa.net`; Cloudflare blocks everything else.
- If the game renames its pager buttons, bill collection logs zero links: the
  console says which chamber and how many links it found.
- `notifications` is only as complete as the account in the tab you run from — that
  is your own notifications, not every player's.
- The collector does not deduplicate page content; that is the next pass over these
  files.
