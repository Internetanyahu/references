/* Collector core: settings, logging, server-HTML fetch, iframe rendering for
   client-side tables, the references filename convention, and resumable state. */
(function () {
  'use strict';
  if (window.RefsC) return;
  const C = window.RefsC = {};
  const HOST = 'powerplayusa.net';

  const DEFAULTS = {
    repo: 'Internetanyahu/references',
    branch: 'main',
    token: '',
    apiKey: '',
    delayMs: 400,
    maxBillsPerChamber: 600,
    maxUsers: 1200,
    maxCorps: 400,
    maxListPages: 80,
    collectApi: true,
    apiPlayers: false
  };
  let cache = null;
  C.settings = function () {
    if (cache) return Promise.resolve(Object.assign({}, DEFAULTS, cache));
    return new Promise(r => {
      try { chrome.storage.local.get('refs_settings', v => { cache = v.refs_settings || {}; r(Object.assign({}, DEFAULTS, cache)); }); }
      catch (e) { r(Object.assign({}, DEFAULTS)); }
    });
  };
  C.save = function (patch) {
    return C.settings().then(s => {
      const next = Object.assign({}, s, patch);
      cache = next;
      return new Promise(r => { try { chrome.storage.local.set({ refs_settings: next }, r); } catch (e) { r(); } });
    });
  };

  /* ---------- log + status ---------- */
  const lines = [];
  const subs = new Set();
  function log(text, kind) {
    const e = { ts: new Date().toLocaleTimeString(), kind: kind || 'info', text: String(text) };
    lines.push(e);
    while (lines.length > 600) lines.shift();
    subs.forEach(fn => { try { fn(e); } catch (x) {} });
    try { (kind === 'error' ? console.error : console.log)('[Refs] ' + e.text); } catch (x) {}
  }
  C.log = log;
  C.lines = () => lines.slice();
  C.onLog = fn => { subs.add(fn); return () => subs.delete(fn); };

  let status = { text: 'Ready.', error: false, pct: null };
  const statusSubs = new Set();
  C.status = function (text, opts) {
    status = { text: String(text), error: !!(opts && opts.error), pct: opts && opts.pct != null ? opts.pct : null };
    statusSubs.forEach(fn => { try { fn(status); } catch (x) {} });
    if (opts && opts.silent) return;
    log(text, status.error ? 'error' : 'info');
  };
  C.state = () => status;
  C.onStatus = fn => { statusSubs.add(fn); return () => statusSubs.delete(fn); };

  C.sleep = ms => new Promise(r => setTimeout(r, ms));
  C.clean = s => String(s == null ? '' : s).replace(/\s+/g, ' ').trim();
  C.abs = url => new URL(url, location.href).href;

  /* Server HTML (what view-source shows), not the rendered DOM. */
  C.fetchHtml = async function (url) {
    const res = await fetch(C.abs(url), { credentials: 'same-origin', cache: 'no-store', headers: { Accept: 'text/html' } });
    const html = await res.text();
    if (!res.ok) throw new Error('HTTP ' + res.status + ' for ' + url);
    return { html, doc: new DOMParser().parseFromString(html, 'text/html'), url: C.abs(url) };
  };

  /* Client-side tables (chamber bills) only exist after the game's JS runs, so
     render the page in a hidden same-origin iframe and read that document. */
  C.frame = function (url, waitMs) {
    return new Promise((resolve, reject) => {
      const f = document.createElement('iframe');
      f.style.cssText = 'position:fixed;left:-10000px;top:0;width:1280px;height:900px;opacity:0;pointer-events:none';
      f.src = C.abs(url);
      let done = false;
      const timer = setTimeout(() => finish(null), waitMs || 6000);
      function finish(err) {
        if (done) return;
        done = true;
        clearTimeout(timer);
        if (err || !f.contentDocument) {
          try { f.remove(); } catch (e) {}
          reject(err || new Error('iframe did not load ' + url));
          return;
        }
        resolve({ doc: f.contentDocument, win: f.contentWindow, destroy: () => { try { f.remove(); } catch (e) {} } });
      }
      f.addEventListener('load', () => setTimeout(() => finish(null), waitMs || 2500));
      f.addEventListener('error', () => finish(new Error('iframe failed: ' + url)));
      document.documentElement.appendChild(f);
    });
  };

  /* references filename convention: view-source_https___powerplayusa.net_<path>.txt */
  C.fileName = function (url) {
    let u;
    try { u = new URL(url, location.href); } catch (e) { return null; }
    if (u.hostname.indexOf(HOST) < 0) return null;
    let p = u.pathname.replace(/\/+$/, '') || '/';
    return 'view-source_https___' + HOST + p.replace(/\//g, '_') + '.txt';
  };

  /* Resumable collection state. */
  const KEY = 'refs_state';
  C.getState = function () {
    return new Promise(r => { try { chrome.storage.local.get(KEY, v => r(v[KEY] || { done: {}, counts: {} })); } catch (e) { r({ done: {}, counts: {} }); } });
  };
  C.setState = function (s) {
    return new Promise(r => { try { chrome.storage.local.set({ [KEY]: s }, r); } catch (e) { r(); } });
  };
  C.resetState = function () {
    return new Promise(r => { try { chrome.storage.local.remove(KEY, r); } catch (e) { r(); } });
  };

  let busy = false;
  C.isBusy = () => busy;
  C.run = async function (name, fn) {
    if (busy) { C.status('Busy: ' + busy + ' is running.', { error: true }); return; }
    busy = name;
    try { return await fn(); }
    catch (e) { C.status(name + ' failed: ' + (e && e.message ? e.message : e), { error: true }); }
    finally { busy = false; }
  };
})();
