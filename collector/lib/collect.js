/* Collection engine.
   Builds one job list per source, pushes each page as raw HTML into the references
   repo, and records every finished file so a re-run resumes instead of redoing it.
   sitemap.json is the manifest of what exists. */
(function () {
  'use strict';
  const C = window.RefsC;
  const D = window.RefsD;
  const G = window.RefsGit;

  const CORE = [
    '/', '/outreach', '/notifications', '/account',
    '/chambers/1', '/chambers/2', '/chambers/1/committees', '/chambers/2/committees',
    '/elections/overview', '/executive/metrics', '/conflicts', '/wiki/docs',
    '/national/states', '/national/politicians', '/national/parties', '/economy/corporations'
  ];
  const CORP_SUBS = ['overview', 'settings', 'production', 'commodities', 'research', 'contracts', 'board', 'finance'];
  const API_PATHS = ['/tick', '/states', '/parties', '/elections', '/commodities', '/stocks', '/presidential'];

  /* Gap-driven. A page family with one example in sitemap.json is already
     documented: its shape is known, so a disposable run does not re-crawl it.
     Bills and players are enumerated - the tools walk every one - so they are
     always topped up, and the fixed core pages are cheap. */
  const FAMILY = [
    [/^bills\//, 'bills'],
    [/^api\//, 'api'],
    [/_users_\d+/, 'players'],
    [/_corporations_\d+/, 'corporations'],
    [/_state-parties_\d+/, 'state-parties'],
    [/_primaries_\d+/, 'primaries'],
    [/_elections_\d+/, 'elections'],
    [/_states_\d+/, 'states'],
    [/_parties_\d+/, 'parties']
  ];
  const TEMPLATED = ['primaries', 'elections', 'states', 'parties', 'state-parties', 'corporations'];

  function familyOf(file) {
    for (const [re, name] of FAMILY) if (re.test(file)) return name;
    return 'core';
  }
  function coverage() {
    const fam = { core: 0 };
    Object.keys(sitemap && sitemap.pages ? sitemap.pages : {}).forEach(f => {
      const k = familyOf(f);
      fam[k] = (fam[k] || 0) + 1;
    });
    return fam;
  }
  function planFor(fam) {
    const plan = [
      { label: 'core', why: 'fixed pages, top-up (' + (fam.core || 0) + ' in repo)' },
      { label: 'bills', why: 'enumerated, every bill needed (' + (fam.bills || 0) + ' in repo)' },
      { label: 'players', why: 'enumerated, every player needed (' + (fam.players || 0) + ' in repo)' }
    ];
    for (const f of TEMPLATED) {
      plan.push(fam[f]
        ? { label: f, skip: true, why: 'documented by ' + fam[f] + ' example' + (fam[f] === 1 ? '' : 's') }
        : { label: f, why: 'missing, no example in repo' });
    }
    plan.push({ label: 'api', why: 'snapshots always refreshed (' + (fam.api || 0) + ' stored)' });
    return plan;
  }

  let sitemap = null;
  let RUN = null;

  /* One run, one record. The extension is disposable; this file is not. */
  async function writeRunLog(totals) {
    if (!RUN) return;
    RUN.finishedAt = new Date().toISOString();
    RUN.totals = totals;
    const lines = [
      '# References collector run',
      'scope: ' + RUN.scope,
      'started: ' + RUN.startedAt,
      'finished: ' + RUN.finishedAt,
      'pushed: ' + totals.pushed + '   already present: ' + totals.skipped + '   failed: ' + totals.failed,
      '',
      '## pushed'
    ];
    RUN.pushed.forEach(p => lines.push(p.file + '  ' + p.url + '  ' + p.bytes + ' bytes'));
    lines.push('', '## failed');
    if (!RUN.failed.length) lines.push('(none)');
    RUN.failed.forEach(f => lines.push((f.file || '?') + '  ' + f.url + '  ' + f.error));
    try { await G.putFile('collector/run-log.txt', lines.join('\n') + '\n', 'Collector run log: ' + totals.pushed + ' pushed, ' + totals.failed + ' failed'); }
    catch (e) { C.log('run-log.txt: ' + e.message, 'warn'); }
    try { await G.putJson('collector/run-log.json', RUN, 'Collector run log (json)'); }
    catch (e) { C.log('run-log.json: ' + e.message, 'warn'); }
    try {
      const fam = coverage();
      await G.putJson('collector/coverage.json', { generatedAt: new Date().toISOString(), families: fam, plan: planFor(fam) }, 'Coverage: what the repo already has');
    } catch (e) { C.log('coverage.json: ' + e.message, 'warn'); }
  }

  function job(url, extra) {
    const abs = C.abs(url);
    return Object.assign({ url: abs, file: C.fileName(abs) }, extra || {});
  }

  async function loadSitemap() {
    if (sitemap) return sitemap;
    try {
      const cur = await G.getFile('sitemap.json');
      sitemap = cur ? JSON.parse(cur.text) : { host: 'powerplayusa.net', pages: {} };
    } catch (e) { sitemap = { host: 'powerplayusa.net', pages: {} }; }
    sitemap.pages = sitemap.pages || {};
    return sitemap;
  }

  function note(entry) {
    if (!sitemap) return;
    sitemap.pages[entry.file] = { url: entry.url, bytes: entry.bytes, kind: entry.kind || 'page', scrapedAt: new Date().toISOString() };
  }

  async function flushSitemap() {
    if (!sitemap) return;
    sitemap.generatedAt = new Date().toISOString();
    sitemap.count = Object.keys(sitemap.pages).length;
    await G.putJson('sitemap.json', sitemap, 'Update sitemap (' + sitemap.count + ' files)');
    C.log('sitemap.json: ' + sitemap.count + ' files.');
  }

  /* ---------- engine ---------- */
  async function pushJobs(jobs, label, st, totals) {
    const s = await C.settings();
    const delay = Math.max(0, s.delayMs || 400);
    for (let i = 0; i < jobs.length; i++) {
      const j = jobs[i];
      if (!j.file) { totals.failed++; C.log('No filename for ' + j.url, 'warn'); continue; }
      if (st.done[j.file]) { totals.skipped++; continue; }
      try {
        const { html } = await C.fetchHtml(j.url);
        await G.putFile(j.file, html, 'Collect ' + j.url);
        st.done[j.file] = { url: j.url, bytes: html.length, ts: Date.now() };
        totals.pushed++;
        note({ file: j.file, url: j.url, bytes: html.length, kind: j.kind });
        if (RUN) RUN.pushed.push({ file: j.file, url: j.url, bytes: html.length });
        C.status(label + ': ' + (totals.pushed + totals.skipped + totals.failed) + ' - ' + j.file, { pct: totals.total ? Math.round(100 * (totals.pushed + totals.skipped) / totals.total) : null, silent: true });
      } catch (e) {
        totals.failed++;
        if (RUN) RUN.failed.push({ file: j.file, url: j.url, error: e.message });
        st.failed = st.failed || {};
        st.failed[j.file] = { url: j.url, error: e.message, ts: Date.now() };
        C.log(j.url + ': ' + e.message, 'warn');
        if (/rate limit|403|401/i.test(e.message) && totals.failed > 8) throw new Error('Stopping: GitHub is refusing writes (' + e.message + ').');
      }
      if (i % 5 === 0) { st.counts[label] = totals; await C.setState(st); }
      if (i % 25 === 0 && i) await flushSitemap();
      await C.sleep(delay);
    }
    st.counts[label] = totals;
    await C.setState(st);
    C.log(label + ': pushed ' + totals.pushed + ', skipped ' + totals.skipped + ', failed ' + totals.failed + '.');
    return totals;
  }

  function newTotals(total) { return { total, pushed: 0, skipped: 0, failed: 0 }; }

  /* ---------- sources ---------- */
  async function coreJobs() {
    const list = CORE.slice();
    list.push(location.pathname);       // whatever page you are on, always
    const jobs = [];
    const seen = new Set();
    for (const p of list) {
      const j = job(p);
      if (!j.file || seen.has(j.file)) continue;
      seen.add(j.file);
      jobs.push(Object.assign(j, { kind: 'core' }));
    }
    return jobs;
  }

  async function billJobs(st) {
    const s = await C.settings();
    const jobs = [];
    for (const chamber of [1, 2]) {
      C.status('Finding bills in chamber ' + chamber + ' (paging the live table)...', { silent: false });
      let links = [];
      try { links = await D.chamberBills(chamber, { maxPages: 60 }); }
      catch (e) { C.log('Chamber ' + chamber + ' paging failed: ' + e.message, 'warn'); }
      links = links.slice(0, s.maxBillsPerChamber || 400);
      /* Reuse bill files the toolkit already wrote as <id>-<slug>.txt. */
      const have = await G.listDir('bills/chamber-' + chamber).catch(() => []);
      const byId = {};
      have.forEach(name => { const m = /^(\d+)(?:-|\.txt)/.exec(name); if (m) byId[m[1]] = 'bills/chamber-' + chamber + '/' + name; });
      Object.keys(byId).forEach(id => { const f = byId[id]; if (!st.done[f]) st.done[f] = { seededRepo: true, ts: 0 }; });
      C.log('Chamber ' + chamber + ': ' + links.length + ' bills, ' + have.length + ' already in repo.');
      for (const row of links) {
        const url = typeof row === 'string' ? row : row.url;
        if (!url) continue;
        const id = (/(\d+)\s*$/.exec(new URL(url).pathname) || [])[1] || 'unknown';
        if (byId[id]) continue;
        const slug = String((row && row.title) || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60);
        jobs.push({ url, file: 'bills/chamber-' + chamber + '/' + id + (slug ? '-' + slug : '') + '.txt', kind: 'bill' });
      }
    }
    return jobs;
  }

  async function corpJobs() {
    const s = await C.settings();
    C.status('Paginating the corporation directory...');
    let links = [];
    try { links = await D.paginate('/economy/corporations', { pattern: /\/corporations\/\d+/, maxPages: s.maxListPages }); }
    catch (e) { C.log('Corporation directory: ' + e.message, 'warn'); }
    if (!links.length) {
      C.log('Directory returned no links from HTML; rendering it in a frame.', 'warn');
      try { links = await D.frameLinks('/economy/corporations', /\/corporations\/\d+/, { maxPages: s.maxListPages }); }
      catch (e) { C.log('Corporation frame fallback: ' + e.message, 'warn'); }
    }
    const ids = Array.from(new Set(links.map(u => (/\/corporations\/(\d+)/.exec(u) || [])[1]).filter(Boolean)))
      .slice(0, s.maxCorps || 300);
    C.log('Corporations found: ' + ids.length);
    const jobs = [];
    for (const id of ids) {
      for (const sub of CORP_SUBS) {
        const j = job('/corporations/' + id + '/' + sub);
        jobs.push(Object.assign(j, { kind: 'corporation' }));
      }
    }
    return jobs;
  }

  async function peopleJobs(st) {
    const s = await C.settings();
    C.status('Paginating the politicians directory...');
    let links = [];
    try { links = await D.paginate('/national/politicians', { pattern: /\/users\/\d+/, maxPages: s.maxListPages }); }
    catch (e) { C.log('Politicians directory: ' + e.message, 'warn'); }
    if (!links.length) {
      C.log('Directory returned no links from HTML; rendering it in a frame.', 'warn');
      try { links = await D.frameLinks('/national/politicians', /\/users\/\d+/, { maxPages: s.maxListPages }); }
      catch (e) { C.log('Politicians frame fallback: ' + e.message, 'warn'); }
    }
    const users = Array.from(new Set(links)).slice(0, s.maxUsers || 800);
    C.log('Players found: ' + users.length);
    st.ids = Object.assign({}, st.ids, { users: users.map(u => (/\/users\/(\d+)/.exec(u) || [])[1]).filter(Boolean) });
    await C.setState(st);
    return users.map(u => Object.assign(job(u), { kind: 'player' }));
  }

  async function govJobs() {
    const s = await C.settings();
    const jobs = [];
    for (const [list, pattern, kind] of [
      ['/national/states', /\/states\/\d+$/, 'state'],
      ['/national/parties', /\/parties\/\d+$/, 'party']
    ]) {
      let links = [];
      try { links = await D.paginate(list, { pattern, maxPages: s.maxListPages }); }
      catch (e) { C.log(list + ': ' + e.message, 'warn'); }
      if (!links.length) {
        try { links = await D.frameLinks(list, pattern, { maxPages: s.maxListPages }); }
        catch (e) { C.log(list + ' frame fallback: ' + e.message, 'warn'); }
      }
      C.log(list + ': ' + links.length + ' links');
      links.forEach(u => jobs.push(Object.assign(job(u), { kind })));
      if (kind === 'state') {
        /* /states/{id}/state-parties/{partyId} - cosponsor free mode reads your
           party id from that link, campaignmaxx reads state + party from it. */
        for (const stateUrl of links.slice(0, 80)) {
          try {
            const { doc } = await C.fetchHtml(stateUrl);
            D.links(doc, /\/state-parties\/\d+$/).forEach(u => jobs.push(Object.assign(job(u), { kind: 'state-party' })));
          } catch (e) { C.log('State page ' + stateUrl + ': ' + e.message, 'warn'); }
          await C.sleep(150);
        }
      }
    }
    return jobs;
  }

  /* Election and primary pages: campaignmaxx lifts its caps there, racePlan reads
     their ballot forms, and they are where the race itself is decided. */
  async function electionsJobs(st) {
    const s = await C.settings();
    const jobs = [];
    const seen = new Set();
    for (const start of ['/elections', '/elections/overview', '/primaries']) {
      let links = [];
      try { links = await D.paginate(start, { pattern: /\/elections\/\d+|\/primaries\/\d+/, maxPages: s.maxListPages }); }
      catch (e) { C.log(start + ': ' + e.message, 'warn'); }
      if (!links.length) {
        try { links = await D.frameLinks(start, /\/elections\/\d+|\/primaries\/\d+/, { maxPages: s.maxListPages }); }
        catch (e) { C.log(start + ' frame fallback: ' + e.message, 'warn'); }
      }
      for (const u of links) {
        if (seen.has(u)) continue;
        seen.add(u);
        jobs.push(Object.assign(job(u), { kind: 'election' }));
      }
    }
    for (const list of ['/elections', '/primaries']) {
      const j = job(list);
      if (j.file && !jobs.some(x => x.file === j.file)) jobs.push(Object.assign(j, { kind: 'core' }));
    }
    const electionIds = Array.from(seen).map(u => (/\/(elections|primaries)\/(\d+)/.exec(u) || [])[2]).filter(Boolean);
    st.ids = Object.assign({}, st.ids, { elections: electionIds });
    await C.setState(st);
    C.log('Elections/primaries found: ' + seen.size);
    return jobs;
  }

  /* API snapshots are JSON, not HTML: same repo, api/ folder. */
  async function apiSnapshots(st) {
    const s = await C.settings();
    if (!s.collectApi || !s.apiKey) { C.log('API snapshots skipped (no key or disabled).'); return { pushed: 0, failed: 0 }; }
    let pushed = 0, failed = 0;
    async function snap(path, file, label) {
      if (st.done[file]) return;
      try {
        const res = await fetch(path, { credentials: 'same-origin', headers: { 'X-API-Key': s.apiKey } });
        if (res.status === 429) { await C.sleep(6000); return; }
        const json = await res.json();
        await G.putJson(file, json, 'API snapshot ' + label);
        st.done[file] = { url: path, ts: Date.now() };
        note({ file, url: path, bytes: JSON.stringify(json).length, kind: 'api' });
        pushed++;
        C.status('API ' + label + ' saved.');
      } catch (e) { failed++; C.log('API ' + label + ': ' + e.message, 'warn'); }
      await C.sleep(Math.max(3400, s.delayMs || 0));
    }
    for (const path of API_PATHS) {
      const file = 'api/' + path.replace(/^\//, '').replace(/[^\w-]/g, '_') + '.json';
      if (st.done[file]) continue;
      try {
        const res = await fetch('/api/v1' + path, { credentials: 'same-origin', headers: { 'X-API-Key': s.apiKey } });
        if (res.status === 429) { await C.sleep(6000); continue; }
        const json = await res.json();
        await G.putJson(file, json, 'API snapshot ' + path);
        st.done[file] = { url: '/api/v1' + path, ts: Date.now() };
        note({ file, url: '/api/v1' + path, bytes: JSON.stringify(json).length, kind: 'api' });
        pushed++;
        C.status('API ' + path + ' saved.');
      } catch (e) { failed++; C.log('API ' + path + ': ' + e.message, 'warn'); }
      await C.sleep(Math.max(3400, s.delayMs || 0));
    }
    /* Per-object API snapshots, opt-in: /users/{id} and /elections/{id} for every
       id the page crawl found. The API allows 20/min, so 3.4s each. */
    if (s.apiPlayers && st.ids) {
      for (const id of (st.ids.elections || []).slice(0, 40)) {
        await snap('/api/v1/elections/' + id, 'api/elections/' + id + '.json', 'election ' + id);
      }
      for (const id of (st.ids.users || []).slice(0, s.maxUsers || 800)) {
        await snap('/api/v1/users/' + id, 'api/users/' + id + '.json', 'user ' + id);
      }
    }
    await C.setState(st);
    return { pushed, failed };
  }

  /* ---------- entry points ---------- */
  async function runScope(scope) {
    const st = await C.getState();
    await loadSitemap();
    /* Files already in sitemap.json count as done; first run does not re-push them. */
    for (const file of Object.keys(sitemap.pages || {})) {
      if (!st.done[file]) st.done[file] = { url: sitemap.pages[file].url, seeded: true, ts: 0 };
    }
    const totals = { pushed: 0, skipped: 0, failed: 0 };
    RUN = { scope, startedAt: new Date().toISOString(), pushed: [], failed: [] };
    const add = (r) => { totals.pushed += r.pushed || 0; totals.skipped += r.skipped || 0; totals.failed += r.failed || 0; };

    try {
    if (scope === 'page') {
      const j = job(location.pathname + location.search);
      const t = newTotals(1);
      await pushJobs([j], 'page', st, t);
      add(t);
    }
    if (scope === 'core') add(await pushJobs(await coreJobs(), 'core', st, newTotals(20)));
    if (scope === 'bills') add(await pushJobs(await billJobs(st), 'bills', st, newTotals(800)));
    if (scope === 'corps') add(await pushJobs(await corpJobs(), 'corporations', st, newTotals(2400)));
    if (scope === 'people') add(await pushJobs(await peopleJobs(st), 'players', st, newTotals(800)));
    if (scope === 'gov') add(await pushJobs(await govJobs(), 'states-parties', st, newTotals(400)));
    if (scope === 'elections') add(await pushJobs(await electionsJobs(st), 'elections', st, newTotals(200)));
    if (scope === 'api') { const r = await apiSnapshots(st); totals.pushed += r.pushed; totals.failed += r.failed; }

    if (scope === 'all' || scope === 'plan') {
      /* One source hitting the GitHub rate limit must not cancel the rest. */
      const step = async (label, fn) => {
        try { add(await fn()); }
        catch (e) {
          C.log(label + ' stopped: ' + e.message, 'warn');
          if (RUN) RUN.failed.push({ file: '(source)', url: label, error: e.message });
        }
      };
      const plan = planFor(coverage());
      plan.forEach(p => C.log((p.skip ? 'skip    ' : 'collect ') + p.label + ' - ' + p.why));
      const skip = f => plan.some(p => p.label === f && p.skip);
      if (scope === 'all') {
        await step('core', async () => pushJobs(await coreJobs(), 'core', st, newTotals(30)));
        if (!skip('elections') || !skip('primaries')) await step('elections', async () => pushJobs(await electionsJobs(st), 'elections', st, newTotals(200)));
        await step('bills', async () => pushJobs(await billJobs(st), 'bills', st, newTotals(1200)));
        await step('players', async () => pushJobs(await peopleJobs(st), 'players', st, newTotals(1200)));
        if (!skip('states') || !skip('parties') || !skip('state-parties')) await step('states-parties', async () => pushJobs(await govJobs(), 'states-parties', st, newTotals(500)));
        if (!skip('corporations')) await step('corporations', async () => pushJobs(await corpJobs(), 'corporations', st, newTotals(3200)));
        await step('api', async () => { const r = await apiSnapshots(st); totals.pushed += r.pushed; totals.failed += r.failed; return r; });
      }
    }
    } finally {
      await flushSitemap();
      await writeRunLog(totals);
      RUN = null;
    }
    C.status('Done: pushed ' + totals.pushed + ', already had ' + totals.skipped + ', failed ' + totals.failed + '.', { error: totals.failed > 0 });
    return totals;
  }

  C.collect = {
    all: () => runScope('all'),
    page: () => runScope('page'),
    core: () => runScope('core'),
    bills: () => runScope('bills'),
    corps: () => runScope('corps'),
    people: () => runScope('people'),
    gov: () => runScope('gov'),
    elections: () => runScope('elections'),
    plan: () => runScope('plan'),
    api: () => runScope('api'),
    reset: async () => { await C.resetState(); sitemap = null; C.status('Resume state cleared; next run re-checks every file.'); }
  };
})();
