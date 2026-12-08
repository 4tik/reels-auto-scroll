/**
 * content.js — runs on supported social media Reels/Shorts/TikTok/Spotlight hosts.
 *
 * Uses globalThis.RAS (shared.js) and globalThis.RAS_PLATFORMS (platforms.js).
 */
(function () {
  'use strict';

  const g = globalThis;

  // Shut down any previous copy of this script (extension reload / re-injection).
  for (const key of ['__RAS_TEARDOWN', '__FBRAS_TEARDOWN']) {
    if (typeof g[key] === 'function') {
      try { g[key](); } catch (_) { /* old context may be invalid */ }
    }
  }

  const R = g.RAS;
  const P = g.RAS_PLATFORMS;
  if (!R || !P) return;

  const {
    MSG, DEFAULTS, getSettings, setSettings, isPlatformEnabled,
    resolveDelayMs, detectPlatform, isReelsPathForPlatform
  } = R;
  const { Dom, ADAPTERS, makeStrategies } = P;

  const platform = detectPlatform(location.href);
  if (!platform) return;
  const adapter = ADAPTERS[platform.id];
  if (!adapter) return;

  /* ===================================================== 1. Config */

  const TIMING = {
    routePollMs: 900,
    scanThrottleMs: 250,
    navVerifyTimeoutMs: 1800,
    navPollMs: 100,
    maxNavAttempts: 2,
    retryDelayMs: 1800,
    loopWrapWindowSec: 1.2,
    commandDedupeMs: 450,
    toastMs: 1900
  };

  /* ===================================================== 2. State */

  const S = {
    settings: Object.assign({}, DEFAULTS),
    destroyed: false,
    onReels: false,
    lastPath: '',

    video: null,
    videoAc: null,
    reel: null,
    buffering: false,

    timer: null,
    dueAt: 0,
    navigating: false,
    error: null,

    routeAc: null,
    observer: null,
    scanTimer: null,
    routeTimer: null,
    globalAc: null,
    lastCmd: {},
    lastCountedKey: '',
    toastHost: null,
    toastTimer: null
  };

  let idCounter = 0;
  const elementIds = new WeakMap();
  const elementId = (el) => {
    if (!elementIds.has(el)) elementIds.set(el, ++idCounter);
    return elementIds.get(el);
  };

  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const alive = () => { try { return !!(chrome.runtime && chrome.runtime.id); } catch (_) { return false; } };
  const srcOf = (v) => (v && (v.currentSrc || v.src)) || '';
  const isEffectiveActive = (settings = S.settings) =>
    !!(settings.enabled && isPlatformEnabled(settings, platform.id));

  function newReel(video) {
    return {
      src: srcOf(video),
      counted: false,
      finished: false,
      advanced: false,
      lastTime: 0,
      origLoop: false
    };
  }

  /* ================================================ 3. Navigation */

  const strategies = makeStrategies(adapter, () => S.video);

  function signature() {
    const v = adapter.findActiveVideo();
    const extra = typeof adapter.getExtraSignature === 'function' ? '|' + adapter.getExtraSignature() : '';
    return (
      location.pathname +
      location.search +
      '|' +
      (v ? elementId(v) + '|' + srcOf(v) : 'none') +
      extra
    );
  }

  const Navigation = {
    async waitForChange(startSig, source) {
      const deadline = Date.now() + TIMING.navVerifyTimeoutMs;
      while (Date.now() < deadline) {
        await sleep(TIMING.navPollMs);
        if (S.destroyed || !S.onReels) return 'aborted';
        if (source === 'auto' && !isEffectiveActive()) return 'aborted';
        if (signature() !== startSig) return 'changed';
      }
      return 'timeout';
    },

    async goNext(source) {
      if (S.navigating || S.destroyed || !S.onReels) return false;
      clearTimer();
      S.navigating = true;
      S.error = null;
      try {
        const startSig = signature();
        for (let attempt = 0; attempt < TIMING.maxNavAttempts; attempt++) {
          for (const strategy of strategies) {
            let attempted = false;
            try {
              attempted = strategy.run();
            } catch (err) {
              console.debug('[RAS]', platform.id, strategy.name, 'failed', err);
            }
            if (!attempted) continue;
            const result = await Navigation.waitForChange(startSig, source);
            if (result === 'aborted') return false;
            if (result === 'changed') {
              scanNow();
              return true;
            }
          }
          if (attempt < TIMING.maxNavAttempts - 1) {
            await sleep(TIMING.retryDelayMs);
            if (S.destroyed || !S.onReels || (source === 'auto' && !isEffectiveActive())) return false;
          }
        }
        S.error = 'Could not move to the next ' + platform.feedLabel;
        return false;
      } finally {
        S.navigating = false;
      }
    }
  };

  /* ================================================ 4. Controller */

  function clearTimer() {
    if (S.timer) {
      clearTimeout(S.timer);
      S.timer = null;
    }
  }

  function applyLoopOverride() {
    const v = S.video;
    if (!v || !S.reel) return;
    if (isEffectiveActive()) {
      if (v.loop) {
        S.reel.origLoop = true;
        v.loop = false;
      }
    } else if (S.reel.origLoop) {
      v.loop = true;
      S.reel.origLoop = false;
    }
  }

  function restoreLoop(video, reel) {
    if (video && reel && reel.origLoop) {
      try { video.loop = true; } catch (_) { /* ignore */ }
      reel.origLoop = false;
    }
  }

  function resetReel(src) {
    clearTimer();
    restoreLoop(S.video, S.reel);
    S.reel = newReel(S.video);
    S.reel.src = src;
    S.buffering = false;
    S.error = null;
    applyLoopOverride();
  }

  function syncSrc() {
    if (!S.video) return;
    const src = srcOf(S.video);
    if (src && src !== S.reel.src) resetReel(src);
  }

  function reportViewed() {
    try {
      const p = chrome.runtime.sendMessage({ type: MSG.REEL_VIEWED, platform: platform.id });
      if (p && p.catch) p.catch(() => {});
    } catch (_) { /* context invalidated */ }
  }

  function onPlaying() {
    syncSrc();
    S.buffering = false;
    applyLoopOverride();
    if (S.reel && !S.reel.counted) {
      S.reel.counted = true;
      const key = platform.id + '|' + location.pathname + location.search + '|' + S.reel.src;
      if (key !== S.lastCountedKey) {
        S.lastCountedKey = key;
        reportViewed();
      }
    }
  }

  function onTimeUpdate() {
    const v = S.video;
    const r = S.reel;
    if (!v || !r) return;
    if (isEffectiveActive() && v.loop) applyLoopOverride();
    const t = v.currentTime;
    const d = v.duration;
    if (isFinite(d) && d > 0.8 && !r.finished) {
      const wrapWindow = Math.min(TIMING.loopWrapWindowSec, d * 0.4);
      const minDrop = Math.min(0.5, d * 0.3);
      const wrapped = r.lastTime >= d - wrapWindow && t < r.lastTime - minDrop;
      if (wrapped) {
        r.lastTime = t;
        onFinished('loop-wrap');
        return;
      }
    }
    r.lastTime = t;
  }

  function onFinished(reason) {
    const r = S.reel;
    if (!r || r.finished || !isEffectiveActive() || !S.onReels) return;
    r.finished = true;
    scheduleNext(r, reason);
  }

  function scheduleNext(reel) {
    clearTimer();
    const delay = resolveDelayMs(S.settings);
    S.dueAt = Date.now() + delay;
    S.timer = setTimeout(() => {
      S.timer = null;
      if (S.destroyed || !isEffectiveActive() || !S.onReels) return;
      if (reel !== S.reel || reel.advanced) return;
      reel.advanced = true;
      Navigation.goNext('auto');
    }, delay);
  }

  function attachVideo(video) {
    if (S.video === video) {
      syncSrc();
      return;
    }
    detachVideo();

    const ac = new AbortController();
    const opt = { signal: ac.signal };
    S.video = video;
    S.videoAc = ac;
    S.reel = newReel(video);
    S.buffering = false;
    S.error = null;

    video.addEventListener('playing', onPlaying, opt);
    video.addEventListener('timeupdate', onTimeUpdate, opt);
    video.addEventListener('ended', () => onFinished('ended'), opt);
    video.addEventListener('waiting', () => { S.buffering = true; }, opt);
    video.addEventListener('stalled', () => { S.buffering = true; }, opt);
    video.addEventListener('canplay', () => { S.buffering = false; syncSrc(); }, opt);
    video.addEventListener('loadstart', syncSrc, opt);
    video.addEventListener('loadedmetadata', syncSrc, opt);
    video.addEventListener('emptied', () => resetReel(''), opt);

    applyLoopOverride();
    if (!video.paused && !video.ended && video.readyState >= 2) onPlaying();
    else if (video.ended) onFinished('ended');
  }

  function detachVideo() {
    clearTimer();
    if (S.videoAc) {
      S.videoAc.abort();
      S.videoAc = null;
    }
    restoreLoop(S.video, S.reel);
    S.video = null;
    S.reel = null;
    S.buffering = false;
  }

  /* --- scanning --- */

  function scanNow() {
    if (S.destroyed) return;
    if (!S.onReels) {
      if (S.video) detachVideo();
      return;
    }
    const v = adapter.findActiveVideo();
    if (v) attachVideo(v);
    else if (S.video && !S.video.isConnected) detachVideo();
  }

  function scheduleScan() {
    if (S.scanTimer || S.destroyed) return;
    S.scanTimer = setTimeout(() => {
      S.scanTimer = null;
      scanNow();
    }, TIMING.scanThrottleMs);
  }

  /* --- settings --- */

  function applySettings(patch) {
    const prev = S.settings;
    const prevActive = isEffectiveActive(prev);
    S.settings = Object.assign({}, prev, patch);
    const nextActive = isEffectiveActive(S.settings);
    if (prevActive !== nextActive) onActiveChange(nextActive);
  }

  function onActiveChange(active) {
    if (!active) {
      clearTimer();
      S.error = null;
      if (S.reel) S.reel.finished = false;
      applyLoopOverride();
    } else {
      applyLoopOverride();
      if (S.video && S.video.ended) onFinished('ended');
      scheduleScan();
    }
  }

  function onStorageChanged(changes, area) {
    if (area !== 'local') return;
    const patch = {};
    for (const key of Object.keys(changes)) {
      if (key in DEFAULTS) patch[key] = changes[key].newValue;
    }
    if (Object.keys(patch).length) applySettings(patch);
  }

  /* ================================================ 5. UI helpers */

  function showToast(text) {
    try {
      if (!S.toastHost) {
        const host = document.createElement('div');
        host.style.cssText =
          'all:initial;position:fixed;z-index:2147483647;left:50%;bottom:32px;transform:translateX(-50%);pointer-events:none;';
        const root = host.attachShadow({ mode: 'closed' });
        const box = document.createElement('div');
        box.style.cssText =
          'font:600 12.5px/1.3 system-ui,-apple-system,Segoe UI,Roboto,sans-serif;color:#fff;background:rgba(15,23,42,.92);backdrop-filter:blur(8px);padding:8px 14px;border-radius:999px;border:1px solid rgba(255,255,255,.12);box-shadow:0 8px 24px rgba(0,0,0,.28);transition:opacity .2s;';
        root.appendChild(box);
        host._box = box;
        S.toastHost = host;
      }
      S.toastHost._box.textContent = text;
      S.toastHost._box.style.opacity = '1';
      if (!S.toastHost.isConnected) document.documentElement.appendChild(S.toastHost);
      clearTimeout(S.toastTimer);
      S.toastTimer = setTimeout(removeToast, TIMING.toastMs);
    } catch (_) { /* ignore */ }
  }

  function removeToast() {
    clearTimeout(S.toastTimer);
    if (S.toastHost && S.toastHost.isConnected) S.toastHost.remove();
  }

  function persist(patch) {
    try {
      const p = setSettings(patch);
      if (p && p.catch) p.catch(() => {});
    } catch (_) { /* context invalidated */ }
  }

  function handleCommand(command) {
    const now = Date.now();
    if (now - (S.lastCmd[command] || 0) < TIMING.commandDedupeMs) {
      return { handled: false, reason: 'duplicate' };
    }
    S.lastCmd[command] = now;
    if (Dom.isTypingTarget(document.activeElement)) {
      return { handled: false, reason: 'typing' };
    }

    if (command === 'toggle') {
      if (!isPlatformEnabled(S.settings, platform.id)) {
        showToast(platform.shortName + ' is disabled in Platforms');
        return { handled: false, reason: 'platform-disabled' };
      }
      const next = !S.settings.enabled;
      applySettings({ enabled: next });
      persist({ enabled: next });
      showToast(platform.name + ': ' + (next ? 'ON' : 'OFF'));
      return { handled: true, enabled: next };
    }

    if (command === 'next') {
      if (!S.onReels) {
        showToast('Open ' + platform.name + ' first');
        return { handled: false, reason: 'not-reels' };
      }
      clearTimer();
      Navigation.goNext('manual').then((ok) => {
        if (!ok && S.error) showToast(S.error);
      });
      return { handled: true };
    }

    return { handled: false, reason: 'unknown' };
  }

  function onKeyDown(e) {
    if (!e.altKey || !e.shiftKey || e.ctrlKey || e.metaKey || e.repeat) return;
    if (Dom.isTypingTarget(e.target)) return;
    const command = e.code === 'KeyS' ? 'toggle' : e.code === 'KeyN' ? 'next' : null;
    if (!command) return;
    const res = handleCommand(command);
    if (res.handled) {
      e.preventDefault();
      e.stopPropagation();
    }
  }

  function computeStatus() {
    if (!isPlatformEnabled(S.settings, platform.id)) return { state: 'platform-disabled' };
    if (!S.onReels) return { state: 'not-reels' };
    if (!S.settings.enabled) return { state: 'off' };
    if (S.navigating) return { state: 'navigating' };
    if (S.error) return { state: 'error', message: S.error };
    if (S.timer) return { state: 'scheduled', secondsLeft: Math.max(0, Math.ceil((S.dueAt - Date.now()) / 1000)) };
    if (!S.video) return { state: 'searching' };
    if (S.buffering) return { state: 'buffering' };
    if (S.video.paused && !S.video.ended) return { state: 'video-paused' };
    return { state: 'playing' };
  }

  function onMessage(msg, _sender, sendResponse) {
    if (!msg || typeof msg.type !== 'string') return false;
    if (msg.type === MSG.GET_STATUS) {
      sendResponse(
        Object.assign(
          {
            ok: true,
            platformId: platform.id,
            onReels: S.onReels,
            enabled: S.settings.enabled,
            platformEnabled: isPlatformEnabled(S.settings, platform.id)
          },
          computeStatus()
        )
      );
    } else if (msg.type === MSG.COMMAND) {
      sendResponse(handleCommand(msg.command));
    }
    return false;
  }

  /* ================================================ 6. Lifecycle */

  function enterReels() {
    S.onReels = true;
    S.lastPath = location.pathname + location.search;

    S.routeAc = new AbortController();
    const opt = { signal: S.routeAc.signal };
    document.addEventListener(
      'playing',
      (e) => {
        if (e.target && e.target.tagName === 'VIDEO') scheduleScan();
      },
      Object.assign({ capture: true }, opt)
    );
    document.addEventListener('scroll', scheduleScan, {
      capture: true,
      passive: true,
      signal: S.routeAc.signal
    });

    S.observer = new MutationObserver(scheduleScan);
    S.observer.observe(document.body || document.documentElement, {
      childList: true,
      subtree: true
    });

    if (S.settings.autoStart && isPlatformEnabled(S.settings, platform.id) && !S.settings.enabled) {
      applySettings({ enabled: true });
      persist({ enabled: true });
      showToast(platform.name + ': auto-scroll ON');
    }
    scanNow();
  }

  function leaveReels() {
    S.onReels = false;
    if (S.routeAc) {
      S.routeAc.abort();
      S.routeAc = null;
    }
    if (S.observer) {
      S.observer.disconnect();
      S.observer = null;
    }
    if (S.scanTimer) {
      clearTimeout(S.scanTimer);
      S.scanTimer = null;
    }
    detachVideo();
    S.error = null;
  }

  function checkRoute() {
    if (S.destroyed) return;
    const on = isReelsPathForPlatform(platform.id, location.pathname);
    const fullPath = location.pathname + location.search;
    if (on && !S.onReels) enterReels();
    else if (!on && S.onReels) leaveReels();
    else if (on && fullPath !== S.lastPath) {
      S.lastPath = fullPath;
      scheduleScan();
    }
  }

  function teardown() {
    if (S.destroyed) return;
    S.destroyed = true;
    clearTimer();
    leaveReels();
    clearInterval(S.routeTimer);
    if (S.globalAc) S.globalAc.abort();
    try { chrome.storage.onChanged.removeListener(onStorageChanged); } catch (_) {}
    try { chrome.runtime.onMessage.removeListener(onMessage); } catch (_) {}
    removeToast();
    if (g.__RAS_TEARDOWN === teardown) delete g.__RAS_TEARDOWN;
  }

  async function init() {
    g.__RAS_TEARDOWN = teardown;
    try {
      S.settings = await getSettings();
    } catch (_) {
      return teardown();
    }
    if (S.destroyed) return;

    S.globalAc = new AbortController();
    window.addEventListener('keydown', onKeyDown, { capture: true, signal: S.globalAc.signal });
    window.addEventListener('popstate', checkRoute, { signal: S.globalAc.signal });
    window.addEventListener('hashchange', checkRoute, { signal: S.globalAc.signal });
    if (Array.isArray(adapter.routeEvents)) {
      for (const evt of adapter.routeEvents) {
        window.addEventListener(evt, checkRoute, { signal: S.globalAc.signal });
      }
    }
    chrome.storage.onChanged.addListener(onStorageChanged);
    chrome.runtime.onMessage.addListener(onMessage);

    S.routeTimer = setInterval(() => {
      if (!alive()) return teardown();
      checkRoute();
    }, TIMING.routePollMs);

    checkRoute();
  }

  init();
})();
