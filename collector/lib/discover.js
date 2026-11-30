/* Pagination + link discovery.
   fetchHtml pagination follows the page's own Next link (?page=N, rel=next,
   .pagination anchors). Client-side chamber tables are paged inside a hidden
   same-origin iframe by clicking the game's own scroll buttons. */
(function () {
  'use strict';
  const C = window.RefsC;
  const D = window.RefsD = {};

  const NEXT_TEXT = /^(next|next\s*page|older|more|›|»|→)\s*$/i;

  D.nextHref = function (doc, current) {
    const cur = C.abs(current);
    const cand = [];
    for (const a of doc.querySelectorAll('a[href]')) {
      const rel = (a.getAttribute('rel') || '').toLowerCase();
      const text = C.clean(a.textContent);
      const href = a.getAttribute('href') || '';
      if (!href || href === '#') continue;
      const abs = C.abs(href);
      if (abs === cur) continue;
      let score = 0;
      if (rel.indexOf('next') >= 0) score += 5;
      if (NEXT_TEXT.test(text)) score += 3;
      if (/[?&]page=\d+/.test(abs)) score += 2;
      if ((a.className || '').toString().indexOf('disabled') >= 0) score -= 9;
      if (a.getAttribute('aria-disabled') === 'true') score -= 9;
      if (a.closest('.pagination, .pager, nav')) score += 1;
      if (score > 0) cand.push({ abs, score });
    }
    cand.sort((a, b) => b.score - a.score);
    return cand.length ? cand[0].abs : null;
  };

  D.links = function (doc, pattern) {
    const out = new Set();
    for (const a of doc.querySelectorAll('a[href]')) {
      const href = a.getAttribute('href') || '';
      if (!pattern.test(href)) continue;
      out.add(C.abs(href.split('#')[0]));
    }
    return Array.from(out);
  };

  /* Walk a server-rendered list until the pager runs out. */
  D.paginate = async function (start, opts) {
    const o = opts || {};
    const seen = new Set();
    const found = new Set();
    let url = C.abs(start);
    for (let page = 0; page < (o.maxPages || 40); page++) {
      if (seen.has(url)) break;
      seen.add(url);
      const { doc } = await C.fetchHtml(url);
      const here = o.pattern ? D.links(doc, o.pattern) : [];
      here.forEach(h => found.add(h));
      if (o.onPage) o.onPage(page + 1, here.length, found.size);
      const next = D.nextHref(doc, url);
      if (!next || seen.has(next)) break;
      url = next;
      await C.sleep(250);
    }
    return Array.from(found);
  };

  /* Chamber tables render client-side; drive the game's own pager in an iframe. */
  D.chamberBills = async function (chamber, opts) {
    const o = opts || {};
    const frame = await C.frame('/chambers/' + chamber + (o.committees ? '/committees' : ''), 2000);
    const found = new Map();   // url -> row title, so bill files can be id-slug.txt
    const pattern = /\/chambers\/\d+\/[a-z-]*\/?\d+|\/(bill|resolution|amendment)s?\/\d+/i;
    try {
      for (let pass = 0; pass < (o.maxPages || 60); pass++) {
        const before = found.size;
        for (const a of frame.doc.querySelectorAll('a[href]')) {
          const href = a.getAttribute('href') || '';
          if (pattern.test(href) && !/create-|committees|calendar|requests|elections/i.test(href)) {
            const abs = C.abs(href.split('#')[0]);
            if (!found.has(abs)) found.set(abs, C.clean(a.textContent).slice(0, 80));
          }
        }
        const btns = ['#floorBillsScrollRightBtn', '#committeeBillsScrollRightBtn']
          .map(sel => frame.doc.querySelector(sel)).filter(Boolean)
          .filter(b => !b.disabled && b.getAttribute('aria-disabled') !== 'true');
        if (!btns.length) break;
        btns.forEach(b => b.click());
        await C.sleep(450);
        if (found.size === before && pass > 2) break;
      }
    } finally { frame.destroy(); }
    return Array.from(found, ([url, title]) => ({ url, title }));
  };

  /* Fallback for directories that are also rendered client-side: harvest links
     from a hidden iframe and drive its pager until it stops producing new ones. */
  D.frameLinks = async function (url, pattern, opts) {
    const o = opts || {};
    const frame = await C.frame(url, 2000);
    const found = new Set();
    try {
      for (let pass = 0; pass < (o.maxPages || 40); pass++) {
        const before = found.size;
        for (const a of frame.doc.querySelectorAll('a[href]')) {
          const href = a.getAttribute('href') || '';
          if (pattern.test(href)) found.add(C.abs(href.split('#')[0]));
        }
        const next = D.nextHref(frame.doc, url);
        const btn = frame.doc.querySelector('#floorBillsScrollRightBtn, .pagination .next:not(.disabled), [aria-label="Next"]');
        let moved = false;
        if (btn && !btn.disabled && btn.getAttribute('aria-disabled') !== 'true') { btn.click(); moved = true; }
        if (!next && !moved) break;
        await C.sleep(450);
        if (found.size === before && pass > 2) break;
      }
    } finally { frame.destroy(); }
    return Array.from(found);
  };

  window.RefsD = D;
})();
