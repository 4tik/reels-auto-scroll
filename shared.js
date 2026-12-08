/**
 * shared.js
 * Platform registry, settings defaults, and helpers shared by the popup,
 * content scripts, and background service worker.
 *
 * Attached to globalThis.RAS so re-injection never causes duplicate-declaration errors.
 */
(function (g) {
  'use strict';

  /** Supported social media short-form video platforms. */
  const PLATFORMS = Object.freeze([
    {
      id: 'facebook',
      name: 'Facebook Reels',
      shortName: 'Facebook',
      feedLabel: 'Reels',
      color: '#1877F2',
      hosts: ['facebook.com', 'www.facebook.com', 'web.facebook.com', 'm.facebook.com'],
      launchUrl: 'https://www.facebook.com/reel/',
      matchPatterns: [
        'https://www.facebook.com/*',
        'https://web.facebook.com/*',
        'https://m.facebook.com/*',
        'https://facebook.com/*'
      ]
    },
    {
      id: 'instagram',
      name: 'Instagram Reels',
      shortName: 'Instagram',
      feedLabel: 'Reels',
      color: '#E4405F',
      hosts: ['instagram.com', 'www.instagram.com'],
      launchUrl: 'https://www.instagram.com/reels/',
      matchPatterns: [
        'https://www.instagram.com/*',
        'https://instagram.com/*'
      ]
    },
    {
      id: 'youtube',
      name: 'YouTube Shorts',
      shortName: 'YouTube',
      feedLabel: 'Shorts',
      color: '#FF0000',
      hosts: ['youtube.com', 'www.youtube.com', 'm.youtube.com'],
      launchUrl: 'https://www.youtube.com/shorts/',
      matchPatterns: [
        'https://www.youtube.com/*',
        'https://m.youtube.com/*',
        'https://youtube.com/*'
      ]
    },
    {
      id: 'tiktok',
      name: 'TikTok',
      shortName: 'TikTok',
      feedLabel: 'For You',
      color: '#FE2C55',
      hosts: ['tiktok.com', 'www.tiktok.com', 'm.tiktok.com'],
      launchUrl: 'https://www.tiktok.com/foryou',
      matchPatterns: [
        'https://www.tiktok.com/*',
        'https://m.tiktok.com/*',
        'https://tiktok.com/*'
      ]
    },
    {
      id: 'snapchat',
      name: 'Snapchat Spotlight',
      shortName: 'Snapchat',
      feedLabel: 'Spotlight',
      color: '#FFFC00',
      hosts: ['snapchat.com', 'www.snapchat.com', 'web.snapchat.com'],
      launchUrl: 'https://www.snapchat.com/spotlight',
      matchPatterns: [
        'https://www.snapchat.com/*',
        'https://web.snapchat.com/*',
        'https://snapchat.com/*'
      ]
    }
  ]);

  const PLATFORM_MAP = Object.freeze(
    PLATFORMS.reduce((acc, p) => {
      acc[p.id] = p;
      return acc;
    }, {})
  );

  const DEFAULT_PLATFORMS = Object.freeze(
    PLATFORMS.reduce((acc, p) => {
      acc[p.id] = true;
      return acc;
    }, {})
  );

  const DEFAULT_COUNTS = Object.freeze(
    PLATFORMS.reduce((acc, p) => {
      acc[p.id] = 0;
      return acc;
    }, {})
  );

  /** Persisted settings and their defaults (chrome.storage.local). */
  const DEFAULTS = Object.freeze({
    enabled: false,
    autoStart: false,
    delayChoice: '0',
    customDelaySec: 3,
    sessionCount: 0,
    sessionStartedAt: 0,
    platforms: DEFAULT_PLATFORMS,
    platformCounts: DEFAULT_COUNTS
  });

  const DELAY_CHOICES = Object.freeze([
    { value: '0', shortLabel: '0s', label: 'Instant' },
    { value: '2', shortLabel: '2s', label: '2s' },
    { value: '5', shortLabel: '5s', label: '5s' },
    { value: '10', shortLabel: '10s', label: '10s' },
    { value: 'custom', shortLabel: 'Custom', label: 'Custom' }
  ]);

  const MAX_CUSTOM_DELAY_SEC = 300;

  /** Message types exchanged between popup / background / content script. */
  const MSG = Object.freeze({
    GET_STATUS: 'RAS_GET_STATUS',
    COMMAND: 'RAS_COMMAND',
    REEL_VIEWED: 'RAS_REEL_VIEWED',
    GET_SETTINGS: 'RAS_GET_SETTINGS',
    UPDATE_SETTINGS: 'RAS_UPDATE_SETTINGS'
  });

  function clampCustomDelay(value) {
    const n = Number(value);
    if (!Number.isFinite(n)) return DEFAULTS.customDelaySec;
    return Math.min(MAX_CUSTOM_DELAY_SEC, Math.max(0, Math.round(n * 10) / 10));
  }

  function mergeSettings(raw) {
    const out = Object.assign({}, DEFAULTS, raw);
    out.platforms = Object.assign({}, DEFAULT_PLATFORMS, raw && raw.platforms);
    out.platformCounts = Object.assign({}, DEFAULT_COUNTS, raw && raw.platformCounts);
    return out;
  }

  /** Reads all settings, filling in defaults for anything missing. */
  async function getSettings() {
    const stored = await chrome.storage.local.get(DEFAULTS);
    return mergeSettings(stored);
  }

  /** Writes a partial settings object (sanitised). */
  async function setSettings(patch) {
    const clean = Object.assign({}, patch);
    if ('customDelaySec' in clean) clean.customDelaySec = clampCustomDelay(clean.customDelaySec);
    if ('sessionCount' in clean) clean.sessionCount = Math.max(0, Math.floor(Number(clean.sessionCount) || 0));
    if ('platforms' in clean && clean.platforms && typeof clean.platforms === 'object') {
      const next = {};
      for (const p of PLATFORMS) {
        if (p.id in clean.platforms) next[p.id] = !!clean.platforms[p.id];
      }
      const existing = (await chrome.storage.local.get({ platforms: DEFAULT_PLATFORMS })).platforms;
      clean.platforms = Object.assign({}, DEFAULT_PLATFORMS, existing, next);
    }
    if ('platformCounts' in clean && clean.platformCounts && typeof clean.platformCounts === 'object') {
      const next = {};
      for (const p of PLATFORMS) {
        if (p.id in clean.platformCounts) {
          next[p.id] = Math.max(0, Math.floor(Number(clean.platformCounts[p.id]) || 0));
        }
      }
      const existing = (await chrome.storage.local.get({ platformCounts: DEFAULT_COUNTS })).platformCounts;
      clean.platformCounts = Object.assign({}, DEFAULT_COUNTS, existing, next);
    }
    await chrome.storage.local.set(clean);
    return clean;
  }

  function isPlatformEnabled(settings, platformId) {
    if (!platformId) return false;
    return !settings || !settings.platforms || settings.platforms[platformId] !== false;
  }

  function resolveDelayMs(settings) {
    const choice = settings.delayChoice;
    const seconds = choice === 'custom' ? clampCustomDelay(settings.customDelaySec) : Number(choice);
    return Math.max(0, (Number.isFinite(seconds) ? seconds : 0) * 1000);
  }

  function formatDelay(ms) {
    if (!ms) return 'Instant';
    const s = ms / 1000;
    return (Number.isInteger(s) ? s : s.toFixed(1)) + 's';
  }

  function detectPlatform(url) {
    try {
      const u = new URL(url);
      if (u.protocol !== 'https:') return null;
      const host = u.hostname.toLowerCase();
      for (const p of PLATFORMS) {
        if (p.hosts.some((h) => host === h || host.endsWith('.' + h))) return p;
      }
      return null;
    } catch (_) {
      return null;
    }
  }

  function isReelsPathForPlatform(platformId, pathname) {
    const path = pathname || '';
    switch (platformId) {
      case 'facebook':
        return /^\/(reel|reels)(\/|$)/i.test(path);
      case 'instagram':
        return /^\/(reel|reels)(\/|$)/i.test(path);
      case 'youtube':
        return /^\/shorts(\/|$)/i.test(path);
      case 'tiktok':
        return (
          path === '/' ||
          /^\/(foryou|following|explore|friends)(\/|$)/i.test(path) ||
          /^\/@[^/]+\/video\/\d+/i.test(path)
        );
      case 'snapchat':
        return /^\/spotlight(\/|$)/i.test(path);
      default:
        return false;
    }
  }

  function isReelsUrl(url) {
    try {
      const p = detectPlatform(url);
      return !!(p && isReelsPathForPlatform(p.id, new URL(url).pathname));
    } catch (_) {
      return false;
    }
  }

  function getAllMatchPatterns() {
    return PLATFORMS.flatMap((p) => p.matchPatterns);
  }

  g.RAS = {
    PLATFORMS,
    PLATFORM_MAP,
    DEFAULT_PLATFORMS,
    DEFAULT_COUNTS,
    DEFAULTS,
    DELAY_CHOICES,
    MAX_CUSTOM_DELAY_SEC,
    MSG,
    clampCustomDelay,
    mergeSettings,
    getSettings,
    setSettings,
    isPlatformEnabled,
    resolveDelayMs,
    formatDelay,
    detectPlatform,
    isReelsPathForPlatform,
    isReelsUrl,
    getAllMatchPatterns
  };
})(globalThis);
