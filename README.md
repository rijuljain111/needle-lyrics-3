# Needle Lyrics 3 — Apple Lock Screen, iMessage & Maps Lyrics Visualizer

[![Live App](https://img.shields.io/badge/Live%20Web%20Preview-needle--lyrics--3.vercel.app-0A84FF?style=for-the-badge&logo=vercel&logoColor=white)](https://needle-lyrics-3.vercel.app)

> **Live Web Preview:** [https://needle-lyrics-3.vercel.app](https://needle-lyrics-3.vercel.app)
> **GitHub Repo:** [https://github.com/rijuljain111/needle-lyrics-3](https://github.com/rijuljain111/needle-lyrics-3)

A third-generation, zero-dependency, zero-API-key lyrics visualizer inspired by the **Verci + Lumn** Apple-design architecture (`@arkcurates`, reel `DgO71FkgpsG`).

- **Manual-only Windows Desktop App (`D:\Coding\needle-lyrics-3`):** Double-click **`Needle Lyrics 3.lnk`** on your Desktop to launch. Does **not** run on Windows startup, does **not** reopen when closed, and shuts down its local watcher automatically **30 seconds** after closing the window.
- **Live Sync (zero Premium, zero OAuth):** Reads **Spotify Desktop**, **JioSaavn**, **YouTube Music**, **Apple Music**, and **VLC** via Windows SMTC (`bridge/smtc-watcher.ps1`, port **`4724`** — runs independently from Needle 1 `4720` and Needle 2 `4722`).
- **Vercel-Ready Web Preview:** Includes shared `lib/musicApi.mjs` + `api/lyrics.js`, `api/artwork.js`, `api/search.js` + `vercel.json`.

---

## 3-State Apple-Design Architecture

1. **`1` — Compact Mini-Card Player:** Pitch-black backdrop, rounded vertical squircle album cover, 4 circular dark-glass buttons, `Lyrics` pill, and floating horizontal bottom dock.
2. **`2` — Full-Bleed Album Art Player:** Full-screen cover wallpaper with a frosted dark-glass control pill and live seek bar.
3. **`3` / `L` — Lock Screen + Apple Maps + iMessage Lyric Canvas:**
   - **Adaptive Lock-Screen Clock:** Automatically selects dark charcoal ink on light/paper album covers or crisp white ink on dark covers based on top-slice canvas luminance.
   - **Left-Edge Vertical Control Rail:** Unobtrusive floating frosted pill with playback & view toggles.
   - **Apple Maps Live Navigation Card:** Dark vector street grid, glowing `#0A84FF` route polyline, pulsing `#FF453A` pin, ETA badge, word-streamed lyric headline, and rotating landmark subtitles.
   - **iMessage Conversation Thread:** Alternates dark incoming bubbles (left) and `#0A84FF` outgoing bubbles (right) with authentic bubble tails, word-by-word streaming expansion, dimming of elapsed words, **`Delivered`** receipt, and animated **`•••` typing indicator** cue.
   - **Lumn-Style Ambient Edge Glow (`G`):** Screen-synced backlight derived from the cover art's dominant color.

---

## Shortcuts

| Key | Action |
| --- | --- |
| `1` / `2` / `3` | Mini-Card / Full-Bleed Album / Lock Screen Lyrics |
| `L` | Toggle Lock Screen Lyrics ↔ Mini-Card |
| `Space` | Play / Pause |
| `G` | Toggle Lumn-style ambient edge glow |
| `/` | Search & preview any song (English or Hindi) |
| `S` | Start Dominic Fike — *Babydoll* demo preview |
| `F` | Fullscreen |
| `←` / `→` | Previous / Next track |

## Run Locally

Double-click **`Needle Lyrics 3.lnk`** on your Desktop (or [Open-Needle3-Window.bat](./Open-Needle3-Window.bat)). Stop immediately anytime via [Stop-Needle3.bat](./Stop-Needle3.bat).

**Environment Variables:** None required. Zero API keys, zero `node_modules`.

## Author

Built for **Rijul Jain** · Computer Science & Bioscience, Uka Tarsadia University, Bardoli  
Portfolio: [https://rijul-jain.vercel.app](https://rijul-jain.vercel.app)
