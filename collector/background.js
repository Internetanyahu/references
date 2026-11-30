chrome.action.onClicked.addListener(async tab => {
  if (!tab || tab.id == null) return;
  try { await chrome.tabs.sendMessage(tab.id, { refs: 'toggle' }); }
  catch (e) {
    try {
      await chrome.scripting.executeScript({
        target: { tabId: tab.id },
        files: ['lib/core.js', 'lib/github.js', 'lib/discover.js', 'lib/collect.js', 'lib/ui.js']
      });
      setTimeout(() => chrome.tabs.sendMessage(tab.id, { refs: 'toggle' }).catch(() => {}), 300);
    } catch (err) { console.warn('References Collector: open a powerplayusa.net tab first.'); }
  }
});
