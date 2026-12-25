# Needle Lyrics 3 — Constellation Star-Map & Topographic Lock Player

[![Live App](https://img.shields.io/badge/Live%20Web%20Preview-needle--lyrics--3.vercel.app-ffffff?style=for-the-badge&logo=vercel&logoColor=black)](https://needle-lyrics-3.vercel.app)

> **Live Web Preview:** [https://needle-lyrics-3.vercel.app](https://needle-lyrics-3.vercel.app)
> **GitHub Repo:** [https://github.com/rijuljain111/needle-lyrics-3](https://github.com/rijuljain111/needle-lyrics-3)

A zero-dependency, zero-API-key desktop & web lyrics visualizer redesigned after **`@needlemacb`'s Constellation Star-Map** architecture (Instagram reel `DgBqvIKsjyp`, *Kendrick Lamar & SZA — All The Stars*).

- **Manual-only Windows Desktop App (`D:\Coding\needle-lyrics-3`):** Double-click **`Needle Lyrics 3.lnk`** on your Desktop to launch. Does **not** run on Windows startup, does **not** reopen when closed, and shuts down its local watcher automatically **30 seconds** after closing the window.
- **Live Sync (zero Premium, zero OAuth):** Reads **Spotify Desktop**, **JioSaavn**, **YouTube Music**, **Apple Music**, and **VLC** via Windows SMTC (`bridge/smtc-watcher.ps1`, port **`4724`** — runs independently from Needle 1 `4720` and Needle 2 `4722`).
- **Vercel-Ready Web Preview:** Uses shared `lib/musicApi.mjs` + `api/lyrics.js`, `api/artwork.js`, `api/search.js` + `vercel.json`.

---

## Visual Modes

1. **`1` — Lock Screen & Glassmorphic Media Player:**
   - Live animated **3D perspective topographic contour waves** on a pitch-charcoal canvas, brightening along the bottom edge.
   - Persistent top-center date & translucent clock (`SF Pro / Segoe UI Variable`).
   - Centered square album art cover with a crisp **frosted dark-glass media widget** anchored underneath (mini thumbnail, title, artist, scrubber with elapsed & negative remaining time, transport buttons, search & constellation toggle).
2. **`2` / `3` / `L` — Spatial Constellation Star-Map Lyrics Visualizer:**
   - **Album-art horizon bleed:** Softly masks the active cover art descending from the top edge right behind the clock.
   - **Smoky silver-white aurora waves:** Drifting procedural canvas ribbons + twinkling micro-stars + screen-edge backlight glow (`G`).
   - **Dynamic Constellation Web:** Maps words of every synced phrase to balanced 2D star nodes (`✦`) linked with thin crisp vector lines and triangle cross-links (preserving a fading ghost web of the previous phrase for continuity).
   - **Crosshair Target Reticle (`⊕`) & Hero Word:** Smoothly glides from word to word on every beat, scaling the currently sung word into large, bold, blooming pure white typography right beneath (or above) the reticle.

---

## Shortcuts

| Key | Action |
| --- | --- |
| `1` | Lock Screen & Topographic Player |
| `2` / `3` / `L` | Constellation Star-Map Lyrics (`L` toggles back to Player) |
| `Space` | Play / Pause |
| `G` | Toggle perimeter silver backlight glow |
| `/` | Search & preview any song (English or Hindi) |
| `S` | Launch *Kendrick Lamar, SZA — All The Stars* demo straight into the chorus |
| `F` | Fullscreen |
| `←` / `→` | Previous / Next track |

## Run Locally

Double-click **`Needle Lyrics 3.lnk`** on your Desktop (or [Open-Needle3-Window.bat](./Open-Needle3-Window.bat)). Stop immediately anytime via [Stop-Needle3.bat](./Stop-Needle3.bat).

**Environment Variables:** None required. Zero API keys, zero `node_modules`.

## Author

Built for **Rijul Jain** · Computer Science & Bioscience, Uka Tarsadia University, Bardoli  
Portfolio: [https://rijul-jain.vercel.app](https://rijul-jain.vercel.app)
