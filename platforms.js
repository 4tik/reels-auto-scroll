/**
 * platforms.js
 * Platform-specific DOM detection and navigation adapters for all supported
 * social media short-form video feeds.
 *
 * Attached to globalThis.RAS_PLATFORMS so re-injection is safe.
 */
(function (g) {
  'use strict';

  const Dom = {
    isTypingTarget(el) {
      if (!el || el.nodeType !== 1) return false;
      const tag = el.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
      if (el.isContentEditable) return true;
      const role = el.getAttribute('role');
      return role === 'textbox' || role === 'searchbox' || role === 'combobox';
    },

    isVisible(el) {
      if (!el || !el.isConnected) return false;
      const r = el.getBoundingClientRect();
      if (r.width < 1 || r.height < 1) return false;
      const cs = getComputedStyle(el);
      return cs.visibility !== 'hidden' && cs.display !== 'none' && cs.opacity !== '0';
    },

    /** Largest visible <video> (>= 45% in viewport), favouring actively playing videos. */
    findLargestVisibleVideo() {
      const videos = document.querySelectorAll('video');
      if (!videos.length) return null;
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      let best = null;
      let bestScore = 0;

      for (const v of videos) {
        const r = v.getBoundingClientRect();
        if (r.width < 60 || r.height < 60) continue;
        const iw = Math.max(0, Math.min(r.right, vw) - Math.max(r.left, 0));
        const ih = Math.max(0, Math.min(r.bottom, vh) - Math.max(r.top, 0));
        const visible = iw * ih;
        if (visible / (r.width * r.height) < 0.45) continue;
        let score = visible;
        if (!v.paused) score *= 1.5;
        if (score > bestScore) {
          best = v;
          bestScore = score;
        }
      }
      return best;
    },

    findButtonBySelectors(selectors) {
      for (const sel of selectors) {
        let nodes;
        try {
          nodes = document.querySelectorAll(sel);
        } catch (_) {
          continue;
        }
        for (const node of nodes) {
          const btn = node.closest('button, [role="button"]') || node;
          if (btn.disabled || btn.getAttribute('aria-disabled') === 'true') continue;
          if (Dom.isVisible(btn)) return btn;
        }
      }
      return null;
    },

    findScrollContainer(el) {
      let node = el && el.parentElement;
      while (node && node !== document.body && node !== document.documentElement) {
        const oy = getComputedStyle(node).overflowY;
        if ((oy === 'auto' || oy === 'scroll') && node.scrollHeight > node.clientHeight + 10) {
          return node;
        }
        node = node.parentElement;
      }
      return document.scrollingElement || document.documentElement;
    },

    findVideoBelow(current) {
      if (!current) return null;
      const top = current.getBoundingClientRect().top;
      let best = null;
      let bestTop = Infinity;
      for (const v of document.querySelectorAll('video')) {
        if (v === current) continue;
        const t = v.getBoundingClientRect().top;
        if (t > top + 20 && t < bestTop) {
          best = v;
          bestTop = t;
        }
      }
      return best;
    },

    dispatchKey(key, code, keyCode) {
      if (Dom.isTypingTarget(document.activeElement)) return false;
      const target =
        document.activeElement && document.activeElement !== document.body
          ? document.activeElement
          : document.body;
      const init = { key, code, keyCode, which: keyCode, bubbles: true, cancelable: true };
      target.dispatchEvent(new KeyboardEvent('keydown', init));
      target.dispatchEvent(new KeyboardEvent('keyup', init));
      return true;
    },

    scrollFallback(currentVideo) {
      const current =
        currentVideo && currentVideo.isConnected ? currentVideo : Dom.findLargestVisibleVideo();
      const nextVideo = Dom.findVideoBelow(current);
      if (nextVideo) {
        nextVideo.scrollIntoView({ behavior: 'smooth', block: 'center' });
        return true;
      }
      const container = Dom.findScrollContainer(current);
      const isPage =
        container === document.scrollingElement || container === document.documentElement;
      const amount = isPage ? window.innerHeight : container.clientHeight;
      if (isPage) window.scrollBy({ top: amount, behavior: 'smooth' });
      else container.scrollBy({ top: amount, behavior: 'smooth' });
      return true;
    }
  };

  function makeStrategies(adapter, getCurrentVideo) {
    const strategies = [];

    if (adapter.nextSelectors && adapter.nextSelectors.length) {
      strategies.push({
        name: 'native-next-button',
        run() {
          const btn = Dom.findButtonBySelectors(adapter.nextSelectors);
          if (!btn) return false;
          btn.click();
          return true;
        }
      });
    }

    if (adapter.useArrowDown !== false) {
      strategies.push({
        name: 'keyboard-arrow-down',
        run() {
          return Dom.dispatchKey('ArrowDown', 'ArrowDown', 40);
        }
      });
    }

    if (adapter.useArrowRight) {
      strategies.push({
        name: 'keyboard-arrow-right',
        run() {
          return Dom.dispatchKey('ArrowRight', 'ArrowRight', 39);
        }
      });
    }

    strategies.push({
      name: 'scroll-fallback',
      run() {
        return Dom.scrollFallback(getCurrentVideo());
      }
    });

    return strategies;
  }

  const ADAPTERS = {
    facebook: {
      nextSelectors: [
        '[aria-label="Next card" i]',
        '[aria-label="Next Reel" i]',
        '[aria-label="Next reel" i]',
        '[aria-label="Next video" i]',
        '[aria-label="Next" i]'
      ],
      findActiveVideo: () => Dom.findLargestVisibleVideo()
    },

    instagram: {
      nextSelectors: [
        '[aria-label="Next reel" i]',
        '[aria-label="Next Reel" i]',
        '[aria-label="Next card" i]',
        'button:has(svg[aria-label*="Down" i])',
        '[role="button"]:has(svg[aria-label*="Down" i])'
      ],
      findActiveVideo: () => Dom.findLargestVisibleVideo()
    },

    youtube: {
      routeEvents: ['yt-navigate-finish', 'yt-page-data-updated'],
      nextSelectors: [
        '#navigation-button-down button',
        '#navigation-button-down [role="button"]',
        'button[aria-label="Next video" i]'
      ],
      findActiveVideo() {
        const preferred = [
          'ytd-reel-video-renderer[is-active] video',
          '#shorts-player video.html5-main-video',
          '#shorts-player video'
        ];
        for (const sel of preferred) {
          const v = document.querySelector(sel);
          if (v && v.isConnected) {
            const r = v.getBoundingClientRect();
            if (r.width >= 60 && r.height >= 60) return v;
          }
        }
        return Dom.findLargestVisibleVideo();
      },
      getExtraSignature() {
        const active = document.querySelector('ytd-reel-video-renderer[is-active]');
        return active ? active.getAttribute('id') || active.dataset.style || '' : '';
      }
    },

    tiktok: {
      nextSelectors: [
        'button[data-e2e="arrow-right"]',
        '[data-e2e="arrow-right"]',
        'button[data-e2e="browse-next"]',
        'button[aria-label="Go to next video" i]',
        'button[aria-label="Next video" i]'
      ],
      findActiveVideo() {
        const preferred = [
          '[data-e2e="browse-video"] video',
          '[data-e2e="feed-video"] video'
        ];
        for (const sel of preferred) {
          const videos = document.querySelectorAll(sel);
          for (const v of videos) {
            const r = v.getBoundingClientRect();
            if (r.width >= 60 && r.height >= 60 && r.top >= -r.height * 0.5 && r.bottom <= window.innerHeight + r.height * 0.5) {
              return v;
            }
          }
        }
        return Dom.findLargestVisibleVideo();
      }
    },

    snapchat: {
      useArrowRight: true,
      nextSelectors: [
        'button[aria-label="Next Snap" i]',
        'button[aria-label="Next Spotlight" i]',
        'button[aria-label="Next" i]',
        '[aria-label="Next" i]',
        'button[data-testid*="next" i]'
      ],
      findActiveVideo: () => Dom.findLargestVisibleVideo()
    }
  };

  g.RAS_PLATFORMS = {
    Dom,
    ADAPTERS,
    makeStrategies
  };
})(globalThis);
