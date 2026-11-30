/* Writes files into the references repo with the user's own token. */
(function () {
  'use strict';
  const C = window.RefsC;
  const API = 'https://api.github.com';

  async function cfg() {
    const s = await C.settings();
    return { repo: s.repo, branch: s.branch || 'main', token: s.token };
  }

  function b64(text) {
    const bytes = new TextEncoder().encode(text);
    let bin = '';
    for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
    return btoa(bin);
  }
  function unb64(str) {
    const bin = atob(String(str).replace(/\n/g, ''));
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return new TextDecoder().decode(bytes);
  }

  async function request(path, opts) {
    const c = await cfg();
    if (!c.token) throw new Error('No GitHub token. Put one in the collector panel.');
    const res = await fetch(API + path, Object.assign({}, opts, {
      headers: Object.assign({
        Authorization: 'Bearer ' + c.token,
        Accept: 'application/vnd.github+json',
        'X-GitHub-Api-Version': '2022-11-28'
      }, (opts && opts.headers) || {})
    }));
    const text = await res.text();
    let json = null;
    try { json = text ? JSON.parse(text) : null; } catch (e) {}
    if (!res.ok) throw new Error('GitHub: ' + ((json && json.message) || res.status));
    return json;
  }

  async function getFile(path) {
    const c = await cfg();
    try {
      const j = await request('/repos/' + c.repo + '/contents/' + encodeURI(path) + '?ref=' + encodeURIComponent(c.branch));
      if (!j || Array.isArray(j) || !j.content) return null;
      return { sha: j.sha, text: unb64(j.content) };
    } catch (e) {
      if (/Not Found|404/.test(e.message)) return null;
      throw e;
    }
  }

  async function putFile(path, text, message) {
    const c = await cfg();
    const existing = await getFile(path);
    const body = { message: message || ('Collect ' + path), content: b64(text), branch: c.branch };
    if (existing) body.sha = existing.sha;
    const j = await request('/repos/' + c.repo + '/contents/' + encodeURI(path), {
      method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body)
    });
    return { path, sha: j && j.content && j.content.sha, created: !existing };
  }

  async function putJson(path, value, message) {
    return putFile(path, JSON.stringify(value, null, 2) + '\n', message);
  }
  async function whoami() { return request('/user'); }

  /* Names of files already in a folder, so bills written by the toolkit
     (id-slug.txt) are not duplicated by the collector (id.txt). */
  async function listDir(path) {
    const c = await cfg();
    try {
      const j = await request('/repos/' + c.repo + '/contents/' + encodeURI(path) + '?ref=' + encodeURIComponent(c.branch));
      return Array.isArray(j) ? j.filter(x => x.type === 'file').map(x => x.name) : [];
    } catch (e) {
      if (/Not Found|404/.test(e.message)) return [];
      throw e;
    }
  }

  window.RefsGit = { getFile, putFile, putJson, whoami, listDir };
})();
