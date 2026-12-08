/**
 * popup.js
 * Clean multi-platform controller UI for Reels Auto Scroll.
 */
(function () {
  'use strict';

  const {
    PLATFORMS,
    DEFAULT_PLATFORMS,
    DEFAULT_COUNTS,
    DELAY_CHOICES,
    DEFAULTS,
    MAX_CUSTOM_DELAY_SEC,
    MSG,
    getSettings,
    setSettings,
    isPlatformEnabled,
    resolveDelayMs,
    formatDelay,
    clampCustomDelay,
    detectPlatform,
    isReelsUrl
  } = RAS;

  /** Crisp inline brand marks (zero external font/CDN dependencies). */
  const ICONS = {
    facebook:
      '<svg viewBox="0 0 24 24" fill="#1877F2"><path d="M22 12a10 10 0 1 0-11.56 9.88v-6.99H7.9V12h2.54V9.8c0-2.5 1.49-3.89 3.78-3.89 1.1 0 2.24.2 2.24.2v2.46h-1.26c-1.24 0-1.63.77-1.63 1.56V12h2.78l-.44 2.89h-2.34v6.99A10 10 0 0 0 22 12z"/></svg>',
    instagram:
      '<svg viewBox="0 0 24 24" fill="none"><defs><linearGradient id="igGrad" x1="0" y1="1" x2="1" y2="0"><stop offset="0%" stop-color="#F58529"/><stop offset="50%" stop-color="#DD2A7B"/><stop offset="100%" stop-color="#515BD4"/></linearGradient></defs><rect x="2.5" y="2.5" width="19" height="19" rx="5.5" stroke="url(#igGrad)" stroke-width="2.2"/><circle cx="12" cy="12" r="4.2" stroke="url(#igGrad)" stroke-width="2.1"/><circle cx="17.3" cy="6.7" r="1.3" fill="#DD2A7B"/></svg>',
    youtube:
      '<svg viewBox="0 0 24 24" fill="none"><path d="M17.8 4.4c-1.4-.9-3.2-.6-4.4.1L7.3 8.1A3.6 3.6 0 0 0 5.5 11.2c0 1.4.8 2.6 2 3.2l.9.5-.9.5a3.6 3.6 0 0 0-2 3.2 3.6 3.6 0 0 0 5.4 3.1l6.1-3.6a3.6 3.6 0 0 0 1.8-3.1c0-1.4-.8-2.6-2-3.2l-.9-.5.9-.5a3.6 3.6 0 0 0 1-5.4z" fill="#FF0000"/><path d="M10.4 9.6l4.6 2.6-4.6 2.6V9.6z" fill="#fff"/></svg>',
    tiktok:
      '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M16.6 3c.4 2.3 1.9 3.9 4.2 4.2v3a7.1 7.1 0 0 1-4.1-1.3v5.7a5.6 5.6 0 1 1-4.8-5.5v3a2.6 2.6 0 1 0 1.8 2.5V3h2.9z"/></svg>',
    snapchat:
      '<svg viewBox="0 0 24 24" fill="#FFFC00" stroke="#0f172a" stroke-width="1.3" stroke-linejoin="round"><path d="M12 3.2c-2.6 0-4.4 1.8-4.4 4.5v1.6c-.5.2-1 .1-1.3-.1-.3-.2-.6 0-.6.3 0 .5.6.9 1.4 1.2.1.6-.4 1.7-2.2 2.4-.4.2-.6.5-.4.8.2.3.8.5 1.7.7.2.4.3.9.5 1.1.3.3.9.2 1.6.1.9-.1 1.6.7 3.7.7s2.8-.8 3.7-.7c.7.1 1.3.2 1.6-.1.2-.2.3-.7.5-1.1.9-.2 1.5-.4 1.7-.7.2-.3 0-.6-.4-.8-1.8-.7-2.3-1.8-2.2-2.4.8-.3 1.4-.7 1.4-1.2 0-.3-.3-.5-.6-.3-.3.2-.8.3-1.3.1V7.7c0-2.7-1.8-4.5-4.4-4.5z"/></svg>',
    info:
      '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="10" cy="10" r="7.5"/><path d="M10 9v4.5M10 6.5h.01"/></svg>',
    warn:
      '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M10 3.2L2.8 16.2h14.4L10 3.2z"/><path d="M10 8.2v3.8M10 14h.01"/></svg>',
    external:
      '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M6.5 3.5H3.8A1.3 1.3 0 0 0 2.5 4.8v7.4a1.3 1.3 0 0 0 1.3 1.3h7.4a1.3 1.3 0 0 0 1.3-1.3V9.5"/><path d="M9.5 2.5h4v4"/><path d="M13.5 2.5L7.5 8.5"/></svg>'
  };

  const $ = (id) => document.getElementById(id);
  const el = {
    brandSub: $('brandSub'),
    pill: $('statusPill'),
    pillText: $('statusPillText'),
    contextBar: $('contextBar'),
    contextIcon: $('contextIcon'),
    contextText: $('contextText'),
    contextActions: $('contextActions'),
    enabled: $('enabledToggle'),
    autoStart: $('autoStartToggle'),
    delaySummary: $('delaySummary'),
    delayGroup: $('delayGroup'),
    customWrap: $('customWrap'),
    customDelay: $('customDelay'),
    platformSummary: $('platformSummary'),
    enableAllBtn: $('enableAllBtn'),
    platformList: $('platformList'),
    count: $('countValue'),
    reset: $('resetBtn'),
    version: $('version')
  };

  let settings = Object.assign({}, DEFAULTS);
  let page = { kind: 'other', platform: null, info: null, tabId: null, tabUrl: '' };
  let pollTimer = null;

  /* ------------------------------------------------------------ Helpers */

  async function openPlatformUrl(url) {
    try {
      const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
      const canReuse =
        tab &&
        tab.id != null &&
        tab.url &&
        (tab.url === 'chrome://newtab/' || detectPlatform(tab.url));
      if (canReuse) {
        await chrome.tabs.update(tab.id, { url });
      } else {
        await chrome.tabs.create({ url });
      }
      window.close();
    } catch (err) {
      console.error('[RAS] open url failed', err);
    }
  }

  function describeLiveState() {
    const info = page.info;
    const p = page.platform;
    if (!p) return '';
    if (!isPlatformEnabled(settings, p.id)) return p.shortName + ' is disabled';
    if (!settings.enabled) return p.name + ' · Paused';
    if (!info) return p.name + ' · Active';
    switch (info.state) {
      case 'playing':
        return p.name + ' · Watching';
      case 'scheduled':
        return p.name + ' · ' + (info.secondsLeft > 0 ? 'Next in ' + info.secondsLeft + 's' : 'Moving on…');
      case 'navigating':
        return p.name + ' · Moving to next…';
      case 'buffering':
        return p.name + ' · Buffering…';
      case 'video-paused':
        return p.name + ' · Video paused';
      case 'searching':
        return p.name + ' · Detecting video…';
      case 'error':
        return info.message || 'Could not advance';
      default:
        return p.name + ' · Active';
    }
  }

  /* ------------------------------------------------------------ Render */

  function renderContextBar() {
    el.contextActions.innerHTML = '';
    el.contextBar.className = 'context';

    if (page.kind === 'reels' && page.platform) {
      const p = page.platform;
      const platOn = isPlatformEnabled(settings, p.id);
      const liveActive = platOn && settings.enabled;
      el.contextIcon.innerHTML = ICONS[p.id];
      el.contextText.textContent = describeLiveState();

      if (!platOn) {
        el.contextBar.classList.add('context--warn');
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'ctx-btn';
        btn.textContent = 'Enable';
        btn.addEventListener('click', () => {
          save({ platforms: Object.assign({}, settings.platforms, { [p.id]: true }) }).then(refreshPage);
        });
        el.contextActions.appendChild(btn);
      } else if (liveActive) {
        el.contextBar.classList.add('context--active');
      }
      return;
    }

    if (page.kind === 'platform' && page.platform) {
      const p = page.platform;
      el.contextIcon.innerHTML = ICONS[p.id];
      el.contextText.textContent = 'On ' + p.shortName + ' · Open ' + p.feedLabel + ' to start';
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'ctx-btn';
      btn.textContent = 'Open ' + p.feedLabel;
      btn.addEventListener('click', () => openPlatformUrl(p.launchUrl));
      el.contextActions.appendChild(btn);
      return;
    }

    if (page.kind === 'unreachable' && page.platform) {
      el.contextBar.classList.add('context--warn');
      el.contextIcon.innerHTML = ICONS.warn;
      el.contextText.textContent = 'Reload ' + page.platform.shortName + ' tab to connect';
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'ctx-btn';
      btn.textContent = 'Reload';
      btn.addEventListener('click', async () => {
        if (page.tabId != null) {
          await chrome.tabs.reload(page.tabId);
          window.close();
        }
      });
      el.contextActions.appendChild(btn);
      return;
    }

    // Default: not on a supported site -> quick launch buttons for all platforms
    el.contextIcon.innerHTML = ICONS.info;
    el.contextText.textContent = 'Open Reels';
    for (const p of PLATFORMS) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'quick-launch-btn';
      btn.title = 'Open ' + p.name;
      btn.setAttribute('aria-label', 'Open ' + p.name);
      btn.innerHTML = ICONS[p.id];
      btn.addEventListener('click', () => openPlatformUrl(p.launchUrl));
      el.contextActions.appendChild(btn);
    }
  }

  function renderDelayGroup() {
    const buttons = el.delayGroup.querySelectorAll('.seg-btn');
    for (const btn of buttons) {
      btn.setAttribute('aria-checked', String(btn.dataset.value === settings.delayChoice));
    }
    el.customWrap.hidden = settings.delayChoice !== 'custom';
    if (document.activeElement !== el.customDelay) {
      el.customDelay.value = settings.customDelaySec;
    }
    el.delaySummary.textContent = formatDelay(resolveDelayMs(settings));
  }

  function renderPlatforms() {
    let enabledCount = 0;
    for (const p of PLATFORMS) {
      if (isPlatformEnabled(settings, p.id)) enabledCount++;
    }
    el.platformSummary.textContent = enabledCount + ' / ' + PLATFORMS.length + ' on';
    el.enableAllBtn.hidden = enabledCount === PLATFORMS.length;

    const rows = el.platformList.querySelectorAll('.platform-row');
    for (const row of rows) {
      const id = row.dataset.platformId;
      const isOn = isPlatformEnabled(settings, id);
      const isCurrent = page.platform && page.platform.id === id;
      const count = (settings.platformCounts && settings.platformCounts[id]) || 0;

      row.classList.toggle('is-off', !isOn);
      const input = row.querySelector('input[type="checkbox"]');
      if (input) input.checked = isOn;

      const dot = row.querySelector('.current-dot');
      if (dot) dot.hidden = !isCurrent;

      const tag = row.querySelector('.count-tag');
      if (tag) {
        tag.hidden = count <= 0;
        tag.textContent = String(count);
      }
    }
  }

  function render() {
    el.enabled.checked = !!settings.enabled;
    el.autoStart.checked = !!settings.autoStart;

    const currentPlatOn = !page.platform || isPlatformEnabled(settings, page.platform.id);
    const showActive = !!settings.enabled && currentPlatOn;
    el.pill.className = 'pill ' + (showActive ? 'pill--active' : 'pill--paused');
    el.pillText.textContent = showActive ? 'Active' : 'Paused';

    el.brandSub.textContent = page.platform ? page.platform.name : 'All social platforms';

    el.count.textContent = String(settings.sessionCount || 0);
    el.reset.disabled = (settings.sessionCount || 0) <= 0;

    renderContextBar();
    renderDelayGroup();
    renderPlatforms();
  }

  /* --------------------------------------------------- Page / tab status */

  async function refreshPage() {
    let tab;
    try {
      [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    } catch (_) {
      tab = null;
    }

    const platform = tab && tab.url ? detectPlatform(tab.url) : null;
    if (!tab || !tab.url || !platform) {
      page = { kind: 'other', platform: null, info: null, tabId: tab ? tab.id : null, tabUrl: '' };
      return render();
    }

    let info = null;
    try {
      info = await chrome.tabs.sendMessage(tab.id, { type: MSG.GET_STATUS });
    } catch (_) {
      try {
        await chrome.scripting.executeScript({
          target: { tabId: tab.id },
          files: ['shared.js', 'platforms.js', 'content.js']
        });
        await new Promise((r) => setTimeout(r, 200));
        info = await chrome.tabs.sendMessage(tab.id, { type: MSG.GET_STATUS });
      } catch (_2) {
        info = null;
      }
    }

    if (!info) {
      page = { kind: 'unreachable', platform, info: null, tabId: tab.id, tabUrl: tab.url };
    } else {
      const onReels = info.onReels || isReelsUrl(tab.url);
      page = {
        kind: onReels ? 'reels' : 'platform',
        platform,
        info,
        tabId: tab.id,
        tabUrl: tab.url
      };
    }
    render();
  }

  /* ------------------------------------------------------------ Builders */

  function buildDelayButtons() {
    el.delayGroup.innerHTML = '';
    for (const c of DELAY_CHOICES) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'seg-btn';
      btn.role = 'radio';
      btn.dataset.value = c.value;
      btn.setAttribute('aria-checked', 'false');
      btn.textContent = c.shortLabel;
      btn.title = c.label;
      btn.addEventListener('click', () => save({ delayChoice: c.value }));
      el.delayGroup.appendChild(btn);
    }
  }

  function buildPlatformList() {
    el.platformList.innerHTML = '';
    for (const p of PLATFORMS) {
      const li = document.createElement('li');
      li.className = 'platform-row';
      li.dataset.platformId = p.id;

      const info = document.createElement('div');
      info.className = 'platform-info';

      const badge = document.createElement('span');
      badge.className = 'platform-badge';
      badge.setAttribute('aria-hidden', 'true');
      badge.innerHTML = ICONS[p.id];

      const name = document.createElement('span');
      name.className = 'platform-name';
      name.textContent = p.name;

      const dot = document.createElement('span');
      dot.className = 'current-dot';
      dot.title = 'Current tab';
      dot.hidden = true;

      info.append(badge, name, dot);

      const actions = document.createElement('div');
      actions.className = 'platform-actions';

      const countTag = document.createElement('span');
      countTag.className = 'count-tag';
      countTag.title = 'Viewed this session';
      countTag.hidden = true;

      const openBtn = document.createElement('button');
      openBtn.type = 'button';
      openBtn.className = 'open-btn';
      openBtn.title = 'Open ' + p.name;
      openBtn.setAttribute('aria-label', 'Open ' + p.name);
      openBtn.innerHTML = ICONS.external;
      openBtn.addEventListener('click', () => openPlatformUrl(p.launchUrl));

      const sw = document.createElement('label');
      sw.className = 'switch switch--sm';
      const input = document.createElement('input');
      input.type = 'checkbox';
      input.setAttribute('aria-label', 'Enable ' + p.name);
      input.addEventListener('change', () => {
        const nextPlatforms = Object.assign({}, settings.platforms, { [p.id]: input.checked });
        save({ platforms: nextPlatforms }).then(refreshPage);
      });
      const slider = document.createElement('span');
      slider.className = 'slider';
      sw.append(input, slider);

      actions.append(countTag, openBtn, sw);
      li.append(info, actions);
      el.platformList.appendChild(li);
    }
  }

  /* ------------------------------------------------------------ Events */

  async function save(patch) {
    if (patch.platforms) {
      settings.platforms = Object.assign({}, DEFAULT_PLATFORMS, settings.platforms, patch.platforms);
      const next = Object.assign({}, patch, { platforms: settings.platforms });
      Object.assign(settings, next);
      render();
      try {
        await setSettings(next);
      } catch (err) {
        console.error('[RAS] Could not save settings', err);
      }
      return;
    }

    Object.assign(settings, patch);
    render();
    try {
      await setSettings(patch);
    } catch (err) {
      console.error('[RAS] Could not save settings', err);
    }
  }

  function bind() {
    el.enabled.addEventListener('change', () =>
      save({ enabled: el.enabled.checked }).then(refreshPage)
    );
    el.autoStart.addEventListener('change', () =>
      save({ autoStart: el.autoStart.checked })
    );

    const commitCustom = () => {
      const value = clampCustomDelay(el.customDelay.value);
      el.customDelay.value = value;
      save({ customDelaySec: value });
    };
    el.customDelay.addEventListener('change', commitCustom);
    el.customDelay.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') el.customDelay.blur();
    });

    el.enableAllBtn.addEventListener('click', () => {
      save({ platforms: Object.assign({}, DEFAULT_PLATFORMS) }).then(refreshPage);
    });

    el.reset.addEventListener('click', () =>
      save({ sessionCount: 0, platformCounts: Object.assign({}, DEFAULT_COUNTS) })
    );

    chrome.storage.onChanged.addListener((changes, area) => {
      if (area !== 'local') return;
      for (const key of Object.keys(changes)) {
        if (key in DEFAULTS) settings[key] = changes[key].newValue;
      }
      render();
    });
  }

  /* -------------------------------------------------------------- Init */

  async function init() {
    buildDelayButtons();
    buildPlatformList();
    el.customDelay.max = String(MAX_CUSTOM_DELAY_SEC);
    el.version.textContent = 'v' + chrome.runtime.getManifest().version;

    settings = await getSettings();
    bind();
    render();
    await refreshPage();

    pollTimer = setInterval(refreshPage, 1000);
    window.addEventListener('unload', () => clearInterval(pollTimer));
  }

  init();
})();
