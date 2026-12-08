# Reels Auto Scroll

A lightweight, self-contained Chrome extension (Manifest V3) that automatically moves to the next short-form video when the current one finishes playing — supporting **Facebook Reels**, **Instagram Reels**, **YouTube Shorts**, **TikTok**, and **Snapchat Spotlight** from one clean popup.

---

## Supported Platforms

| Platform | Supported URLs |
|----------|----------------|
| **Facebook Reels** | `facebook.com/reel/...`, `facebook.com/reels/...` |
| **Instagram Reels** | `instagram.com/reels/...`, `instagram.com/reel/...` |
| **YouTube Shorts** | `youtube.com/shorts/...`, `m.youtube.com/shorts/...` |
| **TikTok** | `tiktok.com/`, `/foryou`, `/following`, `/explore`, `/friends`, `/@user/video/...` |
| **Snapchat Spotlight** | `snapchat.com/spotlight/...` |

Each platform can be toggled ON/OFF individually in the **Platforms** manager inside the popup.

---

## Features

- **All major Reels platforms in one extension.** Uses dedicated DOM and navigation adapters per platform (`platforms.js`) while sharing one unified controller (`content.js`).
- **Per-platform management.** Enable or disable any platform individually, see per-platform session counts, or jump straight to any feed from the popup.
- **Works with looping videos.** Disables `video.loop` while active so `ended` fires, with a loop wrap-around safety net on `timeupdate`. Restores original loop state when paused.
- **Configurable delay.** Instant (`0s`), `2s`, `5s`, `10s`, or `Custom` (`0–300s`).
- **Auto Start.** Automatically activates auto-scroll when you open a Reels feed on an enabled platform.
- **Keyboard shortcuts.**
  - `Alt + Shift + S` — Toggle auto-scroll ON/OFF
  - `Alt + Shift + N` — Move to the next video
  - Ignored automatically while typing in inputs, search boxes, or comment fields.
- **Clean, offline-ready UI.** Inline SVG icons, adaptive light/dark theme, smart tab context bar, and zero external dependencies.

---

## Project Structure

```
reels-auto-scroll/
├── manifest.json        # MV3 manifest: host permissions, scripts, commands
├── shared.js            # Platform registry, settings defaults, URL detection
├── platforms.js         # Platform-specific DOM selectors & navigation adapters
├── content.js           # Unified video lifecycle, timers, and shortcut controller
├── background.js        # Service worker: badge sync, commands, counter queue
├── popup/
│   ├── popup.html       # Clean popup markup
│   ├── popup.css        # Adaptive light/dark theme styles
│   └── popup.js         # Popup state, platform toggles, live tab polling
└── assets/
    └── icons/
        ├── logo.svg
        └── generate-icons.html
```

---

## Installation

1. Open Chrome and go to `chrome://extensions/`.
2. Enable **Developer mode** (top-right).
3. Click **Load unpacked** and select this folder.
4. Open any supported Reels, Shorts, TikTok, or Spotlight page and click the extension icon to configure.
