/* Popup: the toolbar icon always shows these buttons. Injects the collector into
   the active game tab first if the page was opened before the extension loaded. */
const FILES = ['lib/core.js', 'lib/github.js', 'lib/discover.js', 'lib/collect.js', 'lib/ui.js'];
const note = document.getElementById('note');

function say(text, ok) {
  note.textContent = text;
  note.className = ok ? 'ok' : '';
}

async function activeTab() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  return tab;
}

function isGame(tab) {
  try { return /(^|\.)powerplayusa\.net$/.test(new URL(tab.url).hostname); } catch (e) { return false; }
}

async function ensure(tabId) {
  try { await chrome.tabs.sendMessage(tabId, { refs: 'ping' }); return; }
  catch (e) { /* not injected yet */ }
  await chrome.scripting.executeScript({ target: { tabId }, files: FILES });
}

async function send(payload) {
  const tab = await activeTab();
  if (!tab || tab.id == null) return say('No active tab.');
  if (!isGame(tab)) return say('This tab is not powerplayusa.net. Open the game, signed in, then click again.');
  try {
    await ensure(tab.id);
    await chrome.tabs.sendMessage(tab.id, payload);
    say('Sent to the game tab.', true);
    if (payload.refs === 'run') setTimeout(() => window.close(), 250);
  } catch (e) {
    say('Could not reach the tab: ' + e.message);
  }
}

document.getElementById('open').addEventListener('click', () => send({ refs: 'open' }));
document.querySelectorAll('button[data-scope]').forEach(b => {
  b.addEventListener('click', () => send({ refs: 'run', scope: b.dataset.scope }));
});

(async () => {
  const tab = await activeTab();
  if (tab && isGame(tab)) say('Ready on ' + new URL(tab.url).pathname, true);
})();
