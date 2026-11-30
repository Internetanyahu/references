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
| States + parties | paginates `/national/states` and `/national/parties`, then each state and party page, and every `/states/{id}/state-parties/{partyId}` link found on the state pages |
| Elections + primaries | paginates `/elections`, `/elections/overview` and `/primaries`, then every `/elections/{id}` and `/primaries/{id}` page |
| Bot API snapshots | `tick`, `states`, `parties`, `elections`, `commodities`, `stocks`, `presidential` as JSON in `api/`. With the checkbox on, also `api/users/{id}.json` and `api/elections/{id}.json` for every id the page crawl found |

## Coverage of the other tools

| Tool | What it reads | Collector |
| --- | --- | --- |
| Campaignmaxx | `/outreach`, action cards, cap text, PAC block | Core pages (what you are on is always included) |
| Race plan | `/primaries/{id}`, `/elections/{id}` and their ballot forms | Elections + primaries |
| Approvalmaxx | every bill page in `/chambers/1` and `/chambers/2` | Bills |
| Cosponsor | bill pages, `/users/{sponsorId}`, `/states/{id}/state-parties/{partyId}` | Bills + Players + States + parties |
| Notifications publisher | `/notifications` | Core pages (your account's notifications) |
| API tab | `/tick`, `/states`, `/parties`, `/elections`, `/commodities`, `/stocks`, `/presidential`, `/users/{id}` | Bot API snapshots (+ per-player checkbox) |
| Scrape tab | its own page sets | superseded by this extension |

Bill files use the toolkit's own name, `bills/chamber-<n>/<id>-<slug>.txt`. Before
fetching, the collector lists that folder and skips any id already there, so running
it after the toolkit does not duplicate bills.

Not collected, because there is nothing to store: `/api/general/csrf` and
`/api/campaign-actions/quote` are live endpoints, not pages.

## Pagination

- Server-rendered lists: follows `rel=next`, "Next"/"›" anchors and `?page=N` links,
  stopping on a repeat or after `maxListPages` (40).
- Chamber tables: rendered by the game's JS, so the collector opens the page in a
  hidden same-origin iframe and clicks `#floorBillsScrollRightBtn` /
  `#committeeBillsScrollRightBtn` until they stop moving, harvesting bill links.

## Run once, then delete it

The extension is disposable: one press of **Collect everything** is meant to be the
whole life of it.

It is gap-driven, not exhaustive. Before fetching, it reads `sitemap.json` and counts
what the repo already has. A page family with **one** example already documents its
shape, so it is skipped:

- `/corporations/234/*` exists → **no corporation crawl at all**. Same rule for
  primaries, elections, states, parties and state-parties: one example and it is done.
- **Bills and players are enumerated** — approvalmaxx walks every bill and the API tab
  needs every player — so they are always topped up, skipping files already present.
- Core fixed pages and API snapshots are cheap and always refreshed.

Press **What is missing? (plan)** to print and commit the same plan without crawling:
the result is `collector/coverage.json` (`families` counts plus the plan), so the next
scraper can see exactly which families are documented and which are missing.

The **Corporations** button still crawls the whole directory, for the case where you
do want more than the one example. It is never part of the one-press run while an
example exists.

Each run also commits `collector/run-log.txt` (and the same data as
`collector/run-log.json`) with every file written and every URL that failed, so the
result outlives the extension and the next scraper can read exactly which gaps exist.

If the run is interrupted — closed tab, rate limit, GitHub down — reopen the panel and
press the same button. Finished files are skipped, so it continues instead of
starting over. Uninstalling the extension discards that resume state; the repo already
has everything pushed before that point.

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
