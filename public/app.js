(() => {
  const $ = (id) => document.getElementById(id);

  const LOCATIONS = [
    { place: "Sagrada Familia, Barcelona", eta: "4 mins" },
    { place: "Marine Drive, Mumbai", eta: "6 mins" },
    { place: "Shibuya Crossing, Tokyo", eta: "3 mins" },
    { place: "Golden Gate Overlook, SF", eta: "8 mins" },
    { place: "Juhu Beach, Mumbai", eta: "5 mins" },
    { place: "Champs-Élysées, Paris", eta: "7 mins" },
  ];

  const isLocalHost =
    location.hostname === "127.0.0.1" || location.hostname === "localhost";

  const wallpaperImg = $("wallpaperImg");
  const statusDot = $("statusDot");
  const statusText = $("statusText");
  const lumnToggleBtn = $("lumnToggleBtn");

  const miniCoverImg = $("miniCoverImg");
  const miniCoverEmpty = $("miniCoverEmpty");
  const miniTitle = $("miniTitle");
  const miniArtist = $("miniArtist");
  const miniPlayIcon = $("miniPlayIcon");
  const miniPauseIcon = $("miniPauseIcon");
  const idleDemoBtn = $("idleDemoBtn");

  const albumTitle = $("albumTitle");
  const albumArtist = $("albumArtist");
  const albumElapsed = $("albumElapsed");
  const albumDuration = $("albumDuration");
  const albumProgressBar = $("albumProgressBar");
  const albumProgressFill = $("albumProgressFill");
  const albumPlayIcon = $("albumPlayIcon");
  const albumPauseIcon = $("albumPauseIcon");

  const lockDate = $("lockDate");
  const lockTime = $("lockTime");
  const railPlayIcon = $("railPlayIcon");
  const railPauseIcon = $("railPauseIcon");
  const mapsLyric = $("mapsLyric");
  const mapsLocation = $("mapsLocation");
  const etaBadge = $("etaBadge");
  const chatThread = $("chatThread");

  const searchModal = $("searchModal");
  const searchInput = $("searchInput");
  const searchResults = $("searchResults");

  let viewState = "mini"; // "mini" | "album" | "lock"
  let lumnOn = true;
  let liveState = null;
  let previewTrack = null;
  let sseFailures = 0;

  let currentTrackKey = "";
  let currentArtworkUrl = null;
  let currentLyrics = { lines: [], mode: "none", instrumental: false };
  let activeLineIdx = -1;
  let activeWordCount = -1;
  let activeIsComplete = false;

  lumnToggleBtn.classList.toggle("active", lumnOn);

  function esc(str = "") {
    return String(str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function formatTime(ms) {
    const s = Math.max(0, Math.floor(ms / 1000));
    return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
  }

  function updateClock() {
    const now = new Date();
    const w = now.toLocaleDateString("en-US", { weekday: "short" });
    const m = now.toLocaleDateString("en-US", { month: "short" });
    const d = now.getDate();
    lockDate.textContent = `${w} ${m} ${d}`;
    lockTime.textContent = `${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`;
  }
  updateClock();
  setInterval(updateClock, 10_000);

  function setViewState(next) {
    viewState = next;
    document.body.classList.toggle("state-mini", next === "mini");
    document.body.classList.toggle("state-album", next === "album");
    document.body.classList.toggle("state-lock", next === "lock");
    $("dockMiniBtn").classList.toggle("active", next === "mini");
    $("dockAlbumBtn").classList.toggle("active", next === "album");
    $("dockLockBtn").classList.toggle("active", next === "lock");
  }

  // Extract Lumn edge color + adaptive top clock ink contrast (dark ink on bright paper covers!)
  function analyzeCoverArt(imgEl) {
    try {
      const c = document.createElement("canvas");
      c.width = 48;
      c.height = 48;
      const ctx = c.getContext("2d", { willReadFrequently: true });
      ctx.drawImage(imgEl, 0, 0, 48, 48);

      // Top third luminance decides clock ink contrast
      const topData = ctx.getImageData(0, 0, 48, 16).data;
      let lumSum = 0;
      let count = 0;
      for (let i = 0; i < topData.length; i += 4) {
        lumSum += 0.299 * topData[i] + 0.587 * topData[i + 1] + 0.114 * topData[i + 2];
        count += 1;
      }
      const topLum = lumSum / Math.max(1, count);

      // Bottom luminance decides footer ink contrast
      const botData = ctx.getImageData(0, 38, 48, 10).data;
      let botSum = 0;
      let botCount = 0;
      for (let i = 0; i < botData.length; i += 4) {
        botSum += 0.299 * botData[i] + 0.587 * botData[i + 1] + 0.114 * botData[i + 2];
        botCount += 1;
      }
      const botLum = botSum / Math.max(1, botCount);

      // Saturated accent for Lumn edge backlight
      const fullData = ctx.getImageData(0, 0, 48, 48).data;
      let best = { r: 255, g: 107, b: 74, score: 0 };
      for (let i = 0; i < fullData.length; i += 16) {
        const r = fullData[i], g = fullData[i + 1], b = fullData[i + 2];
        const max = Math.max(r, g, b), min = Math.min(r, g, b);
        const lum = 0.299 * r + 0.587 * g + 0.114 * b;
        if (lum < 28 || lum > 235) continue;
        const sat = max === 0 ? 0 : (max - min) / max;
        const score = sat * 2.4 + 0.2;
        if (score > best.score) best = { r, g, b, score };
      }

      const root = document.documentElement.style;
      root.setProperty("--lumn-color", `rgb(${best.r}, ${best.g}, ${best.b})`);

      if (topLum > 145) {
        root.setProperty("--clock-ink", "rgba(32, 32, 36, 0.72)");
        root.setProperty("--clock-sub", "rgba(32, 32, 36, 0.62)");
        root.setProperty("--clock-shadow", "0 1px 12px rgba(255, 255, 255, 0.3)");
      } else {
        root.setProperty("--clock-ink", "rgba(255, 255, 255, 0.92)");
        root.setProperty("--clock-sub", "rgba(255, 255, 255, 0.78)");
        root.setProperty("--clock-shadow", "0 2px 24px rgba(0, 0, 0, 0.45)");
      }

      root.setProperty(
        "--footer-ink",
        botLum > 145 ? "rgba(32, 32, 36, 0.65)" : "rgba(255, 255, 255, 0.6)"
      );
    } catch {
      // Keep default readable styling if canvas is tainted
    }
  }

  function applyArtwork(url) {
    if (!url) {
      currentArtworkUrl = null;
      miniCoverImg.classList.add("hidden");
      miniCoverEmpty.classList.remove("hidden");
      wallpaperImg.style.backgroundImage = "";
      return;
    }
    if (url === currentArtworkUrl) return;
    currentArtworkUrl = url;
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => {
      if (currentArtworkUrl !== url) return;
      miniCoverImg.src = url;
      miniCoverImg.classList.remove("hidden");
      miniCoverEmpty.classList.add("hidden");
      wallpaperImg.style.backgroundImage = `url("${url}")`;
      analyzeCoverArt(img);
    };
    img.onerror = () => {
      if (currentArtworkUrl !== url) return;
      miniCoverImg.src = url;
      miniCoverImg.classList.remove("hidden");
      miniCoverEmpty.classList.add("hidden");
      wallpaperImg.style.backgroundImage = `url("${url}")`;
    };
    img.src = url;
  }

  function getActivePlayback() {
    const livePlaying = liveState && liveState.hasActiveSession && liveState.status === "Playing";
    if (livePlaying || (!previewTrack && liveState && liveState.hasActiveSession)) {
      const elapsed = liveState.status === "Playing" ? Math.max(0, Date.now() - liveState.updatedAtMs) : 0;
      const posMs = Math.min(liveState.durationMs || 999_999_999, liveState.positionMs + elapsed);
      return {
        isLive: true,
        source: liveState.source || "Media",
        title: liveState.title,
        artist: liveState.artist,
        album: liveState.album,
        playing: liveState.status === "Playing",
        positionMs: posMs,
        durationMs: liveState.durationMs || currentLyrics.durationMs || 210_000,
        artworkDataUrl: liveState.artworkDataUrl,
      };
    }
    if (previewTrack) {
      return {
        isLive: false,
        source: "Preview",
        title: previewTrack.title,
        artist: previewTrack.artist,
        album: previewTrack.album || "",
        playing: previewTrack.playing,
        positionMs: previewTrack.positionMs,
        durationMs: previewTrack.durationMs || currentLyrics.durationMs || 210_000,
        artworkDataUrl: previewTrack.artworkUrl || null,
      };
    }
    return null;
  }

  async function loadTrackMetadata(active) {
    const key = `${active.title.toLowerCase()}|${active.artist.toLowerCase()}`;
    if (key === currentTrackKey) return;
    currentTrackKey = key;
    activeLineIdx = -1;
    activeWordCount = -1;
    activeIsComplete = false;
    currentLyrics = { lines: [], mode: "none", instrumental: false };
    mapsLyric.textContent = active.title;
    chatThread.innerHTML = "";

    const durSec = active.durationMs > 0 ? Math.round(active.durationMs / 1000) : 0;
    const lyricsP = fetch(
      `/api/lyrics?title=${encodeURIComponent(active.title)}&artist=${encodeURIComponent(active.artist)}&album=${encodeURIComponent(active.album || "")}&duration=${durSec}`
    )
      .then((r) => r.json())
      .catch(() => null);

    const artP = !active.artworkDataUrl || !active.isLive
      ? fetch(`/api/artwork?title=${encodeURIComponent(active.title)}&artist=${encodeURIComponent(active.artist)}`)
          .then((r) => r.json())
          .catch(() => null)
      : Promise.resolve(null);

    if (active.artworkDataUrl && active.isLive) applyArtwork(active.artworkDataUrl);

    const [lyricsData, artData] = await Promise.all([lyricsP, artP]);
    if (currentTrackKey !== key) return;

    if (artData?.artworkUrl) {
      applyArtwork(artData.artworkUrl);
      if (previewTrack && !active.isLive) {
        previewTrack.artworkUrl = artData.artworkUrl;
        if (artData.durationMs > 0) previewTrack.durationMs = artData.durationMs;
      }
    }
    if (lyricsData) {
      currentLyrics = lyricsData;
      if (previewTrack && !active.isLive && lyricsData.durationMs > 0) {
        previewTrack.durationMs = lyricsData.durationMs;
      }
      if (lyricsData.found && previewTrack && !active.isLive && previewTrack.positionMs < 2500 && lyricsData.lines[0]?.timeMs > 2500) {
        previewTrack.positionMs = Math.max(0, lyricsData.lines[0].timeMs - 500);
      }
    }
  }

  // Group every 4-line cycle: [0]=Maps Card, [1]=Incoming dark, [2]=Incoming dark, [3]=Outgoing blue + Delivered + typing cue!
  function formatStreamedWords(text, visibleCount, completed) {
    const words = text.split(/\s+/).filter(Boolean);
    const shown = words.slice(0, Math.max(1, visibleCount));
    if (completed && shown.length > 1) {
      const earlier = esc(shown.slice(0, -1).join(" "));
      const last = esc(shown[shown.length - 1]);
      return `<span class="b-dim">${earlier}</span> <span class="b-bright">${last}</span>`;
    }
    return esc(shown.join(" "));
  }

  function renderChoreography(idx, wordCount, isComplete) {
    const lines = currentLyrics.lines;
    const cycleStart = Math.floor(idx / 4) * 4;
    const loc = LOCATIONS[Math.floor(idx / 4) % LOCATIONS.length];
    mapsLocation.textContent = loc.place;
    etaBadge.textContent = loc.eta;

    const mapsIdx = cycleStart;
    const mapsText = lines[mapsIdx]?.text || "";
    if (idx === mapsIdx) {
      const mw = mapsText.split(/\s+/).filter(Boolean);
      mapsLyric.textContent = mw.slice(0, Math.max(1, wordCount)).join(" ");
    } else {
      mapsLyric.textContent = mapsText;
    }

    const htmlParts = [];
    const slotInCycle = idx - cycleStart; // 0=maps, 1=in, 2=in, 3=out(blue)

    for (let s = 1; s <= slotInCycle; s++) {
      const li = cycleStart + s;
      if (li >= lines.length) break;
      const lineText = lines[li].text;
      const isCurrent = li === idx;
      const side = s === 3 ? "out" : "in";
      const totalWords = lineText.split(/\s+/).filter(Boolean).length;
      const contentHtml = isCurrent
        ? formatStreamedWords(lineText, wordCount, isComplete)
        : formatStreamedWords(lineText, totalWords, true);

      htmlParts.push(`
        <div class="msg-row ${side}">
          <div class="bubble ${side}">${contentHtml}</div>
          ${side === "out" && (!isCurrent || isComplete) ? `<div class="receipt">Delivered</div>` : ""}
        </div>
      `);
    }

    // Show authentic ••• typing indicator bubble on opposite side when a line finishes
    if (isComplete && idx + 1 < lines.length) {
      const nextSide = (idx + 1) % 4 === 3 ? "out" : "in";
      htmlParts.push(`
        <div class="msg-row ${nextSide}">
          <div class="typing-bubble" aria-label="Typing next lyric">
            <span class="typing-dot"></span>
            <span class="typing-dot"></span>
            <span class="typing-dot"></span>
          </div>
        </div>
      `);
    }

    chatThread.innerHTML = htmlParts.join("");
  }

  let lastFrame = performance.now();
  function tick(now) {
    const dt = Math.min(0.1, (now - lastFrame) / 1000);
    lastFrame = now;

    if (previewTrack && previewTrack.playing) {
      previewTrack.positionMs += dt * 1000;
      if (previewTrack.positionMs >= (previewTrack.durationMs || 210_000)) {
        previewTrack.positionMs = 0;
      }
    }

    const active = getActivePlayback();
    if (active) {
      idleDemoBtn.classList.toggle("hidden", active.playing && currentLyrics.found);
      statusDot.className = `status-dot ${active.isLive ? "live" : "preview"}`;
      statusText.textContent = active.isLive
        ? `Live · ${active.source}${active.playing ? "" : " (Paused)"}`
        : `Preview · LRCLIB${active.playing ? "" : " (Paused)"}`;

      miniTitle.textContent = active.title || "Untitled";
      miniArtist.textContent = active.artist || active.source;
      albumTitle.textContent = active.title || "Untitled";
      albumArtist.textContent = active.artist || active.source;
      albumElapsed.textContent = formatTime(active.positionMs);
      albumDuration.textContent = formatTime(active.durationMs);
      const pct = active.durationMs > 0 ? Math.min(100, (active.positionMs / active.durationMs) * 100) : 0;
      albumProgressFill.style.width = `${pct}%`;

      [miniPlayIcon, albumPlayIcon, railPlayIcon].forEach((el) => el.classList.toggle("hidden", active.playing));
      [miniPauseIcon, albumPauseIcon, railPauseIcon].forEach((el) => el.classList.toggle("hidden", !active.playing));

      loadTrackMetadata(active);

      if (currentLyrics.found && currentLyrics.lines.length > 0) {
        let idx = 0;
        for (let i = 0; i < currentLyrics.lines.length; i++) {
          if (active.positionMs + 140 >= currentLyrics.lines[i].timeMs) idx = i;
          else break;
        }
        const line = currentLyrics.lines[idx];
        const nextMs =
          idx + 1 < currentLyrics.lines.length
            ? currentLyrics.lines[idx + 1].timeMs
            : Math.max(line.timeMs + 4000, active.durationMs);

        const words = line.text.split(/\s+/).filter(Boolean);
        const span = Math.max(850, Math.min(3000, (nextMs - line.timeMs) * 0.6));
        const ratio = Math.max(0.05, Math.min(1, (active.positionMs + 140 - line.timeMs) / span));
        const wordCount = Math.max(1, Math.ceil(words.length * ratio));
        const isComplete = ratio >= 0.88;

        if (
          idx !== activeLineIdx ||
          wordCount !== activeWordCount ||
          isComplete !== activeIsComplete
        ) {
          activeLineIdx = idx;
          activeWordCount = wordCount;
          activeIsComplete = isComplete;
          renderChoreography(idx, wordCount, isComplete);
        }
      }
    } else {
      idleDemoBtn.classList.remove("hidden");
      statusDot.className = "status-dot";
      statusText.textContent = !isLocalHost
        ? "Web Preview · Search or click Demo"
        : liveState && liveState.bridgeOnline
          ? "Listening for Spotify / JioSaavn…"
          : "Connecting to Windows media…";
    }

    requestAnimationFrame(tick);
  }
  requestAnimationFrame(tick);

  // ============ SSE (Local Windows SMTC only) ============
  function connectEvents() {
    if (!isLocalHost) return;
    const es = new EventSource("/api/events");
    es.onopen = () => { sseFailures = 0; };
    es.onmessage = (ev) => {
      try {
        const next = JSON.parse(ev.data);
        liveState = next;
        if (next.hasActiveSession && next.status === "Playing" && previewTrack) {
          previewTrack = null;
        }
      } catch {}
    };
    es.onerror = () => {
      es.close();
      sseFailures += 1;
      if (sseFailures < 3) setTimeout(connectEvents, 2000);
    };
  }
  connectEvents();

  // ============ CONTROLS ============
  async function sendControl(action, extra = {}) {
    const active = getActivePlayback();
    if (!active) return;
    if (!active.isLive && previewTrack) {
      if (action === "toggle") previewTrack.playing = !previewTrack.playing;
      if (action === "seek" && Number.isFinite(extra.positionMs)) previewTrack.positionMs = extra.positionMs;
      if (action === "prev" || action === "next") previewTrack.positionMs = 0;
      return;
    }
    await fetch("/api/control", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action, ...extra }),
    }).catch(() => {});
  }

  function startPreview(track) {
    previewTrack = {
      title: track.trackName || track.title,
      artist: track.artistName || track.artist || "",
      album: track.albumName || track.album || "",
      durationMs: Math.round((track.durationSec || 180) * 1000),
      positionMs: 0,
      playing: true,
      artworkUrl: null,
    };
    currentTrackKey = "";
    activeLineIdx = -1;
    setViewState("lock");
  }

  function startBabydollDemo() {
    startPreview({
      trackName: "Babydoll",
      artistName: "Dominic Fike",
      albumName: "Don't Forget About Me, Demos",
      durationSec: 98,
    });
  }

  // Bind buttons
  $("dockMiniBtn").addEventListener("click", () => setViewState("mini"));
  $("dockAlbumBtn").addEventListener("click", () => setViewState("album"));
  $("dockLockBtn").addEventListener("click", () => setViewState("lock"));
  $("enterLyricsBtn").addEventListener("click", () => setViewState("lock"));
  $("albumToLockBtn").addEventListener("click", () => setViewState("lock"));
  $("albumToMiniBtn").addEventListener("click", () => setViewState("mini"));
  $("railToAlbumBtn").addEventListener("click", () => setViewState("album"));
  $("railToMiniBtn").addEventListener("click", () => setViewState("mini"));
  idleDemoBtn.addEventListener("click", startBabydollDemo);

  ["miniPlayBtn", "albumPlayBtn", "railPlayBtn"].forEach((id) => $(id).addEventListener("click", () => sendControl("toggle")));
  ["miniPrevBtn", "albumPrevBtn", "railPrevBtn"].forEach((id) => $(id).addEventListener("click", () => sendControl("prev")));
  ["miniNextBtn", "albumNextBtn", "railNextBtn"].forEach((id) => $(id).addEventListener("click", () => sendControl("next")));

  albumProgressBar.addEventListener("click", (e) => {
    const active = getActivePlayback();
    if (!active || !active.durationMs) return;
    const rect = albumProgressBar.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    sendControl("seek", { positionMs: Math.round(ratio * active.durationMs) });
  });

  lumnToggleBtn.addEventListener("click", () => {
    lumnOn = !lumnOn;
    document.body.classList.toggle("lumn-on", lumnOn);
    lumnToggleBtn.classList.toggle("active", lumnOn);
  });

  $("fullscreenBtn").addEventListener("click", () => {
    if (!document.fullscreenElement) document.documentElement.requestFullscreen?.().catch(() => {});
    else document.exitFullscreen?.().catch(() => {});
  });

  function openSearch() {
    searchModal.classList.remove("hidden");
    setTimeout(() => searchInput.focus(), 40);
  }
  function closeSearch() {
    searchModal.classList.add("hidden");
  }
  ["searchOpenBtn", "miniSearchBtn", "railSearchBtn"].forEach((id) => $(id).addEventListener("click", openSearch));
  $("searchCloseBtn").addEventListener("click", closeSearch);
  searchModal.addEventListener("click", (e) => {
    if (e.target === searchModal) closeSearch();
  });

  $("searchForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const q = searchInput.value.trim();
    if (!q) return;
    searchResults.innerHTML = `<div class="search-note">Searching LRCLIB…</div>`;
    try {
      const res = await fetch(`/api/search?q=${encodeURIComponent(q)}`);
      const data = await res.json();
      const items = data.results || [];
      if (items.length === 0) {
        searchResults.innerHTML = `<div class="search-note">No matches found. Try song name + artist.</div>`;
        return;
      }
      searchResults.innerHTML = "";
      for (const item of items) {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "search-item";
        btn.innerHTML = `
          <div>
            <div style="font-size:14px;font-weight:700"></div>
            <div style="font-size:12px;color:rgba(255,255,255,0.58)"></div>
          </div>
          ${item.hasSynced ? '<span class="sync-tag">Synced</span>' : ""}
        `;
        btn.querySelector("div > div:first-child").textContent = item.trackName;
        btn.querySelector("div > div:last-child").textContent =
          [item.artistName, item.albumName].filter(Boolean).join(" • ") || "LRCLIB";
        btn.addEventListener("click", () => {
          closeSearch();
          startPreview(item);
        });
        searchResults.appendChild(btn);
      }
    } catch {
      searchResults.innerHTML = `<div class="search-note">Network error — check internet connection.</div>`;
    }
  });

  window.addEventListener("keydown", (e) => {
    if (document.activeElement === searchInput) {
      if (e.key === "Escape") closeSearch();
      return;
    }
    if (e.key === " ") {
      e.preventDefault();
      sendControl("toggle");
    } else if (e.key === "1") {
      setViewState("mini");
    } else if (e.key === "2") {
      setViewState("album");
    } else if (e.key === "3" || e.key.toLowerCase() === "l") {
      setViewState(viewState === "lock" ? "mini" : "lock");
    } else if (e.key.toLowerCase() === "g") {
      lumnToggleBtn.click();
    } else if (e.key.toLowerCase() === "f") {
      $("fullscreenBtn").click();
    } else if (e.key.toLowerCase() === "s") {
      startBabydollDemo();
    } else if (e.key === "/") {
      e.preventDefault();
      openSearch();
    } else if (e.key === "ArrowRight") {
      sendControl("next");
    } else if (e.key === "ArrowLeft") {
      sendControl("prev");
    } else if (e.key === "Escape") {
      closeSearch();
    }
  });

  let idleTimer = null;
  function wakeChrome() {
    document.body.classList.remove("idle-cursor");
    clearTimeout(idleTimer);
    idleTimer = setTimeout(() => {
      if (searchModal.classList.contains("hidden") && viewState === "lock") {
        document.body.classList.add("idle-cursor");
      }
    }, 3000);
  }
  window.addEventListener("mousemove", wakeChrome);
  window.addEventListener("mousedown", wakeChrome);
  window.addEventListener("keydown", wakeChrome);
})();
