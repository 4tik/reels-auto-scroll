/**
 * background.js (Manifest V3 service worker)
 *
 * Responsibilities:
 *  - Seed/migrate default settings on install and inject scripts into open platform tabs.
 *  - Reset session counters on browser startup and apply Auto Start.
 *  - Route keyboard commands to the active supported tab.
 *  - Serialise session & per-platform counter updates across tabs.
 *  - Keep the toolbar badge in sync with storage.
 */
importScripts('shared.js');

const {
  DEFAULT_COUNTS,
  MSG,
  mergeSettings,
  getSettings,
  setSettings,
  detectPlatform,
  getAllMatchPatterns
} = RAS;

/* ----------------------------------------------------------------- Badge */

async function updateBadge() {
  try {
    const { enabled } = await getSettings();
    await chrome.action.setBadgeText({ text: enabled ? 'ON' : '' });
    await chrome.action.setBadgeBackgroundColor({ color: enabled ? '#10b981' : '#64748b' });
    await chrome.action.setTitle({
      title: 'Reels Auto Scroll — ' + (enabled ? 'Active' : 'Paused')
    });
  } catch (err) {
    console.debug('[RAS] badge update failed', err);
  }
}

/* ------------------------------------------------------ Install / startup */

async function injectIntoOpenTabs() {
  let tabs = [];
  try {
    tabs = await chrome.tabs.query({ url: getAllMatchPatterns() });
  } catch (_) {
    return;
  }
  for (const tab of tabs) {
    if (tab.id == null) continue;
    try {
      await chrome.scripting.executeScript({
        target: { tabId: tab.id },
        files: ['shared.js', 'platforms.js', 'content.js']
      });
    } catch (err) {
      console.debug('[RAS] could not inject into tab', tab.id, err && err.message);
    }
  }
}

chrome.runtime.onInstalled.addListener(async () => {
  const existing = await chrome.storage.local.get(null);
  await chrome.storage.local.set(mergeSettings(existing));
  await updateBadge();
  await injectIntoOpenTabs();
});

chrome.runtime.onStartup.addListener(async () => {
  const s = await getSettings();
  await setSettings({
    enabled: !!s.autoStart,
    sessionCount: 0,
    platformCounts: Object.assign({}, DEFAULT_COUNTS),
    sessionStartedAt: Date.now()
  });
  await updateBadge();
});

chrome.storage.onChanged.addListener((changes, area) => {
  if (area === 'local' && changes.enabled) updateBadge();
});

/* -------------------------------------------------------------- Commands */

async function getActiveTab() {
  const [tab] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
  return tab || null;
}

async function toggleStoredState() {
  const s = await getSettings();
  await setSettings({ enabled: !s.enabled });
}

chrome.commands.onCommand.addListener(async (command) => {
  const action =
    command === 'toggle-auto-scroll' ? 'toggle' : command === 'next-reel' ? 'next' : null;
  if (!action) return;

  const tab = await getActiveTab();
  const onSupported = tab && tab.id != null && tab.url && detectPlatform(tab.url);

  if (onSupported) {
    try {
      await chrome.tabs.sendMessage(tab.id, {
        type: MSG.COMMAND,
        command: action,
        origin: 'command'
      });
      return;
    } catch (_) {
      // Tab opened before install / extension reload — fall through.
    }
  }
  if (action === 'toggle') await toggleStoredState();
});

/* ------------------------------------------------------------- Messaging */

let counterQueue = Promise.resolve();
function incrementCounter(platformId) {
  counterQueue = counterQueue
    .then(async () => {
      const s = await getSettings();
      const patch = { sessionCount: s.sessionCount + 1 };
      if (platformId && platformId in s.platformCounts) {
        patch.platformCounts = Object.assign({}, s.platformCounts, {
          [platformId]: s.platformCounts[platformId] + 1
        });
      }
      await setSettings(patch);
    })
    .catch((err) => console.debug('[RAS] counter error', err));
  return counterQueue;
}

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (!msg || typeof msg.type !== 'string') return false;

  switch (msg.type) {
    case MSG.REEL_VIEWED:
      incrementCounter(msg.platform).then(() => sendResponse({ ok: true }));
      return true;

    case MSG.GET_SETTINGS:
      getSettings().then((settings) => sendResponse({ ok: true, settings }));
      return true;

    case MSG.UPDATE_SETTINGS:
      setSettings(msg.patch || {}).then(async () => {
        sendResponse({ ok: true, settings: await getSettings() });
      });
      return true;

    default:
      return false;
  }
});

updateBadge();
