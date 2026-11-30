/* Collector panel. Toolbar click toggles it; X hides it. */
(function () {
  'use strict';
  if (window.__refsUI) return;
  window.__refsUI = true;
  const C = window.RefsC;
  let host, root, body, statusEl, bar, consoleEl, visible = false;

  const CSS = `
  #refs-panel{position:fixed;top:14px;right:14px;width:410px;max-height:calc(100vh - 28px);z-index:2147483000;
    background:#0f172a;color:#e2e8f0;border:1px solid #334155;border-radius:10px;box-shadow:0 12px 40px rgba(0,0,0,.45);
    font:12px/1.45 -apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;display:flex;flex-direction:column;overflow:hidden}
  #refs-panel *{box-sizing:border-box}
  #refs-head{display:flex;align-items:center;padding:9px 11px;background:#111c33;border-bottom:1px solid #24334f}
  #refs-head b{color:#7dd3fc;font-size:13px;flex:1}
  #refs-close{background:none;border:0;color:#94a3b8;font-size:16px;cursor:pointer}
  #refs-body{padding:10px 11px;overflow:auto}
  #refs-body h4{margin:10px 0 5px;font-size:11px;color:#93c5fd;text-transform:uppercase;letter-spacing:.4px}
  #refs-body p{margin:0 0 8px;color:#94a3b8}
  .refs-row{display:flex;flex-wrap:wrap;gap:6px;margin-bottom:7px}
  .refs-btn{background:#1d4ed8;border:0;color:#fff;border-radius:5px;padding:6px 9px;font-size:11.5px;font-weight:600;cursor:pointer}
  .refs-btn.alt{background:#334155}
  .refs-btn.green{background:#047857}
  .refs-btn.red{background:#b91c1c}
  .refs-btn:disabled{opacity:.45;cursor:wait}
  .refs-in{width:100%;background:#0b1222;border:1px solid #334155;border-radius:5px;color:#e2e8f0;padding:5px 7px;font:11.5px ui-monospace,monospace;margin-bottom:5px}
  #refs-status{padding:6px 11px;border-top:1px solid #1e293b;background:#0b1222;color:#cbd5e1;font-size:11px}
  #refs-status.err{color:#fca5a5}
  #refs-bar{height:3px;background:#1e293b}
  #refs-bar i{display:block;height:100%;width:0;background:#22c55e;transition:width .2s}
  #refs-console{width:100%;height:150px;margin-top:6px;background:#030712;color:#cbd5e1;border:1px solid #1e293b;
    border-radius:5px;padding:6px;font:10.5px/1.45 ui-monospace,monospace;resize:vertical}
  `;

  function el(tag, attrs, text) {
    const n = document.createElement(tag);
    Object.assign(n, attrs || {});
    if (text != null) n.textContent = text;
    return n;
  }
  function btn(label, fn, cls) {
    const b = el('button', { className: 'refs-btn ' + (cls || '') }, label);
    b.addEventListener('click', async () => {
      b.disabled = true;
      try { await fn(); } catch (e) { C.status(e.message || String(e), { error: true }); }
      b.disabled = false;
    });
    return b;
  }
  const run = (label, fn) => () => C.run(label, fn);

  async function render() {
    const s = await C.settings();
    body.innerHTML = '';
    body.append(el('p', null, 'Pushes raw page HTML into the references repo with the existing view-source_*.txt names, plus sitemap.json. Everything is resumable: re-running only fetches files that are not in the repo yet.'));

    body.append(el('h4', null, 'Repo'));
    const repo = el('input', { className: 'refs-in', value: s.repo, placeholder: 'owner/repo' });
    const token = el('input', { className: 'refs-in', value: s.token, type: 'password', placeholder: 'GitHub token (Contents: read/write)' });
    const key = el('input', { className: 'refs-in', value: s.apiKey, type: 'password', placeholder: 'Bot API key (optional, api/ snapshots)' });
    const save = () => C.save({ repo: repo.value.trim(), token: token.value.trim(), apiKey: key.value.trim() });
    for (const inp of [repo, token, key]) inp.addEventListener('change', save);
    body.append(repo, token, key);

    body.append(el('h4', null, 'Collect'));
    body.append(el('div', { className: 'refs-row' }, [
      btn('Collect everything', run('Collect all', () => C.collect.all()), 'green'),
      btn('This page', run('Collect page', () => C.collect.page()))
    ]));
    body.append(el('div', { className: 'refs-row' }, [
      btn('What is missing? (plan)', run('Plan', () => C.collect.plan()), 'alt')
    ]));
    body.append(el('div', { className: 'refs-row' }, [
      btn('Core pages', run('Core pages', () => C.collect.core()), 'alt'),
      btn('Bills (both chambers)', run('Bills', () => C.collect.bills()), 'alt')
    ]));
    body.append(el('div', { className: 'refs-row' }, [
      btn('Corporations', run('Corporations', () => C.collect.corps()), 'alt'),
      btn('Players', run('Players', () => C.collect.people()), 'alt')
    ]));
    body.append(el('div', { className: 'refs-row' }, [
      btn('States + parties', run('States and parties', () => C.collect.gov()), 'alt'),
      btn('Elections + primaries', run('Elections', () => C.collect.elections()), 'alt')
    ]));
    body.append(el('div', { className: 'refs-row' }, [
      btn('Bot API snapshots', run('API snapshots', () => C.collect.api()), 'alt')
    ]));
    const chk = el('input', { type: 'checkbox' });
    chk.checked = !!s.apiPlayers;
    chk.addEventListener('change', () => C.save({ apiPlayers: chk.checked }));
    const lab = el('label');
    lab.style.cssText = 'display:flex;gap:6px;align-items:flex-start;margin:0 0 6px;color:#94a3b8';
    lab.append(chk, document.createTextNode('API: also snapshot every player and election (/users/{id}, /elections/{id}); 3.4s each'));
    body.append(lab);
    body.append(el('div', { className: 'refs-row' }, [
      btn('Clear resume state', () => C.collect.reset(), 'red')
    ]));

    body.append(el('h4', null, 'Console'), consoleEl);
  }

  function panel() {
    host = document.createElement('div');
    const style = el('style', null, CSS);
    root = el('div', { id: 'refs-panel' });
    const head = el('div', { id: 'refs-head' });
    head.append(el('b', null, 'References Collector'), el('button', { id: 'refs-close' }, 'x'));
    body = el('div', { id: 'refs-body' });
    statusEl = el('div', { id: 'refs-status' }, 'Ready.');
    const barWrap = el('div', { id: 'refs-bar' });
    bar = el('i');
    barWrap.append(bar);
    consoleEl = el('textarea', { id: 'refs-console', readOnly: true });
    consoleEl.value = C.lines().map(l => '[' + l.ts + '] ' + l.text).join('\n');
    root.append(head, body, barWrap, statusEl);
    host.append(style, root);
    document.documentElement.appendChild(host);

    head.querySelector('#refs-close').addEventListener('click', () => { visible = false; host.style.display = 'none'; });
    C.onStatus(st => {
      if (!statusEl) return;
      statusEl.textContent = st.text;
      statusEl.className = st.error ? 'err' : '';
      bar.style.width = st.pct == null ? '0' : st.pct + '%';
    });
    C.onLog(e => {
      if (!consoleEl) return;
      consoleEl.value += '[' + e.ts + '] ' + e.text + '\n';
      consoleEl.scrollTop = consoleEl.scrollHeight;
    });
    render();
  }

  function open() {
    if (!host) panel();
    visible = true;
    host.style.display = '';
    render();
  }
  function toggle() {
    if (!host) panel();
    visible = !visible;
    host.style.display = visible ? '' : 'none';
    if (visible) render();
  }

  const SCOPES = {
    all: () => C.collect.all(),
    page: () => C.collect.page(),
    core: () => C.collect.core(),
    bills: () => C.collect.bills(),
    corps: () => C.collect.corps(),
    people: () => C.collect.people(),
    gov: () => C.collect.gov(),
    elections: () => C.collect.elections(),
    plan: () => C.collect.plan(),
    api: () => C.collect.api()
  };

  chrome.runtime.onMessage.addListener((msg, sender, reply) => {
    if (!msg || !msg.refs) return;
    if (msg.refs === 'ping') { reply({ ok: true }); return; }
    if (msg.refs === 'toggle') toggle();
    if (msg.refs === 'open') open();
    if (msg.refs === 'run') {
      open();
      const fn = SCOPES[msg.scope];
      if (fn) C.run(msg.scope, fn);
      else C.status('Unknown scope: ' + msg.scope, { error: true });
    }
  });

  /* Always-visible launcher, so the panel is never reachable only via the icon. */
  function pill() {
    const b = document.createElement('button');
    b.id = 'refs-pill';
    b.textContent = 'REFS';
    b.title = 'References Collector - click to open';
    b.style.cssText = 'position:fixed;right:14px;bottom:14px;z-index:2147483000;padding:7px 10px;border:0;' +
      'border-radius:16px;background:#1d4ed8;color:#fff;font:700 11px -apple-system,Segoe UI,sans-serif;' +
      'letter-spacing:.5px;cursor:pointer;box-shadow:0 4px 14px rgba(0,0,0,.35)';
    b.addEventListener('click', () => (visible ? toggle() : open()));
    document.documentElement.appendChild(b);
  }
  if (document.body) pill(); else window.addEventListener('DOMContentLoaded', pill);
})();
