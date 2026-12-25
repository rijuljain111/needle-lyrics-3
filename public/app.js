(() => {
  const $ = (id) => document.getElementById(id);

  const isLocalHost =
    location.hostname === "127.0.0.1" || location.hostname === "localhost";

  const bgCanvas = $("bgCanvas");
  const bgCtx = bgCanvas.getContext("2d");
  const horizonArt = $("horizonArt");
  const statusDot = $("statusDot");
  const statusText = $("statusText");

  const modePlayerChip = $("modePlayerChip");
  const modeStarsChip = $("modeStarsChip");
  const glowToggleBtn = $("glowToggleBtn");
  const lockDate = $("lockDate");
  const lockTime = $("lockTime");

  const coverImg = $("coverImg");
  const coverEmpty = $("coverEmpty");
  const miniThumb = $("miniThumb");
  const miniThumbEmpty = $("miniThumbEmpty");
  const trackTitle = $("trackTitle");
  const trackArtist = $("trackArtist");
  const progressBar = $("progressBar");
  const progressFill = $("progressFill");
  const timeElapsed = $("timeElapsed");
  const timeRemaining = $("timeRemaining");
  const playIcon = $("playIcon");
  const pauseIcon = $("pauseIcon");

  const ghostEdges = $("ghostEdges");
  const activeEdges = $("activeEdges");
  const nodesLayer = $("nodesLayer");
  const reticle = $("reticle");
  const heroWord = $("heroWord");
  const starsHint = $("starsHint");
  const starsTrackTag = $("starsTrackTag");
  const starsTrackTitle = $("starsTrackTitle");
  const starsTrackArtist = $("starsTrackArtist");

  const idleDemoBtn = $("idleDemoBtn");
  const searchModal = $("searchModal");
  const searchInput = $("searchInput");
  const searchResults = $("searchResults");

  const SVG_NS = "http://www.w3.org/2000/svg";
  const SPARKLE_SVG = `<svg viewBox="0 0 12 12" width="10" height="10" fill="currentColor" aria-hidden="true"><path d="M6 0.4 L7.2 4.8 L11.6 6 L7.2 7.2 L6 11.6 L4.8 7.2 L0.4 6 L4.8 4.8 Z"/></svg>`;

  let viewState = "player"; // "player" | "stars"
  let glowOn = true;
  let liveState = null;
  let previewTrack = null;
  let sseFailures = 0;

  let currentTrackKey = "";
  let currentArtworkUrl = null;
  let currentLyrics = { lines: [], mode: "none", instrumental: false };
  let activeLineIdx = -1;
  let activeWordIdx = -1;
  let lineLayoutCache = new Map(); // lineIdx -> { nodes: [{text,x,y,labelSide}], edges: [[i,j,isCross]] }

  // Deterministic PRNG for stable, balanced star placements per phrase
  function mulberry32(seed) {
    let a = seed >>> 0;
    return () => {
      a |= 0;
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function hashStr(str) {
    let h = 2166136261;
    for (let i = 0; i < str.length; i++) {
      h ^= str.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return h >>> 0;
  }

  function formatTime(ms) {
    const s = Math.max(0, Math.floor(ms / 1000));
    return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
  }

  function updateClock() {
    const now = new Date();
    const w = now.toLocaleDateString("en-US", { weekday: "short" });
    const d = now.getDate();
    const m = now.toLocaleDateString("en-US", { month: "short" });
    lockDate.textContent = `${w} ${d} ${m}`;
    lockTime.textContent = `${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`;
  }
  updateClock();
  setInterval(updateClock, 10_000);

  function setViewState(next) {
    viewState = next;
    document.body.classList.toggle("state-player", next === "player");
    document.body.classList.toggle("state-stars", next === "stars");
    modePlayerChip.classList.toggle("active", next === "player");
    modeStarsChip.classList.toggle("active", next === "stars");
  }

  // Extract subtle warm-silver tint for the perimeter glow from the album art
  function updateGlowTint(imgEl) {
    try {
      const c = document.createElement("canvas");
      c.width = 40;
      c.height = 40;
      const ctx = c.getContext("2d", { willReadFrequently: true });
      ctx.drawImage(imgEl, 0, 0, 40, 40);
      const data = ctx.getImageData(0, 0, 40, 40).data;
      let rSum = 0, gSum = 0, bSum = 0, count = 0;
      for (let i = 0; i < data.length; i += 16) {
        const r = data[i], g = data[i + 1], b = data[i + 2];
        const lum = 0.299 * r + 0.587 * g + 0.114 * b;
        if (lum < 38 || lum > 240) continue;
        rSum += r; gSum += g; bSum += b; count += 1;
      }
      if (count > 4) {
        // Blend heavily toward crisp moonlight silver-white so it stays faithful to the aesthetic
        const r = Math.round((rSum / count) * 0.28 + 255 * 0.72);
        const g = Math.round((gSum / count) * 0.28 + 255 * 0.72);
        const b = Math.round((bSum / count) * 0.28 + 255 * 0.72);
        document.documentElement.style.setProperty("--glow-tint", `rgba(${r}, ${g}, ${b}, 0.28)`);
      } else {
        document.documentElement.style.setProperty("--glow-tint", "rgba(255, 255, 255, 0.26)");
      }
    } catch {
      document.documentElement.style.setProperty("--glow-tint", "rgba(255, 255, 255, 0.26)");
    }
  }

  function applyArtwork(url) {
    if (!url) {
      currentArtworkUrl = null;
      coverImg.classList.add("hidden");
      coverEmpty.classList.remove("hidden");
      miniThumb.classList.add("hidden");
      miniThumbEmpty.classList.remove("hidden");
      horizonArt.style.backgroundImage = "";
      return;
    }
    if (url === currentArtworkUrl) return;
    currentArtworkUrl = url;
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => {
      if (currentArtworkUrl !== url) return;
      coverImg.src = url;
      coverImg.classList.remove("hidden");
      coverEmpty.classList.add("hidden");
      miniThumb.src = url;
      miniThumb.classList.remove("hidden");
      miniThumbEmpty.classList.add("hidden");
      horizonArt.style.backgroundImage = `url("${url}")`;
      updateGlowTint(img);
    };
    img.onerror = () => {
      if (currentArtworkUrl !== url) return;
      coverImg.src = url;
      coverImg.classList.remove("hidden");
      coverEmpty.classList.add("hidden");
      miniThumb.src = url;
      miniThumb.classList.remove("hidden");
      miniThumbEmpty.classList.add("hidden");
      horizonArt.style.backgroundImage = `url("${url}")`;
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
        durationMs: liveState.durationMs || currentLyrics.durationMs || 232_000,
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
        durationMs: previewTrack.durationMs || currentLyrics.durationMs || 232_000,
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
    activeWordIdx = -1;
    lineLayoutCache.clear();
    currentLyrics = { lines: [], mode: "none", instrumental: false };
    clearConstellation();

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
      if (
        lyricsData.found &&
        previewTrack &&
        !active.isLive &&
        !previewTrack.explicitStart &&
        previewTrack.positionMs < 2500 &&
        lyricsData.lines[0]?.timeMs > 2500
      ) {
        previewTrack.positionMs = Math.max(0, lyricsData.lines[0].timeMs - 400);
      }
      if (lyricsData.found && previewTrack && !active.isLive && previewTrack.autoEnterStars) {
        previewTrack.autoEnterStars = false;
        setViewState("stars");
      }
    }
  }

  // ============ CONSTELLATION LAYOUT ENGINE ============
  function getLineLayout(lineIdx, lineText, avoidNodes = []) {
    if (lineLayoutCache.has(lineIdx)) return lineLayoutCache.get(lineIdx);
    const words = lineText.split(/\s+/).filter(Boolean);
    const rand = mulberry32(hashStr(`${currentTrackKey}|${lineIdx}`));

    // Keep star nodes inside the balanced visual band below the clock and above the bottom border
    const xMin = 14;
    const xMax = 86;
    const yMin = 35;
    const yMax = 74;
    const count = Math.max(1, words.length);
    const nodes = [];
    const reverseFlow = lineIdx % 2 === 1;

    for (let i = 0; i < count; i++) {
      const t = count === 1 ? 0.5 : i / (count - 1);
      const lane = reverseFlow ? 1 - t : t;
      const baseX = xMin + lane * (xMax - xMin);
      let x = baseX + (rand() - 0.5) * 14;
      let y = (i % 2 === 0 ? 43 : 65) + (rand() - 0.5) * 18;

      x = Math.max(xMin, Math.min(xMax, x));
      y = Math.max(yMin, Math.min(yMax, y));

      // Repulsion pass against both current line AND previous ghost line so labels never collide
      for (let attempt = 0; attempt < 28; attempt++) {
        let tooClose = false;
        for (const prev of nodes) {
          const dx = x - prev.x;
          const dy = (y - prev.y) * 1.45;
          if (Math.hypot(dx, dy) < 14) {
            tooClose = true;
            break;
          }
        }
        if (!tooClose) {
          for (const ghost of avoidNodes) {
            const dx = x - ghost.x;
            const dy = (y - ghost.y) * 1.5;
            if (Math.hypot(dx, dy) < 11.5) {
              tooClose = true;
              break;
            }
          }
        }
        if (!tooClose) break;
        x = Math.max(xMin, Math.min(xMax, x + (rand() - 0.5) * 20));
        y = Math.max(yMin, Math.min(yMax, y + (rand() - 0.5) * 20));
      }

      const labelSide =
        x > 78 ? "side-left" : x < 22 ? "side-right" : y > 68 ? "side-top" : "below";

      nodes.push({ text: words[i], x, y, labelSide });
    }

    // Build crisp astronomical edges: sequential spine + triangle cross-links
    const edges = [];
    for (let i = 1; i < nodes.length; i++) {
      edges.push([i - 1, i, false]);
      if (i >= 2 && (i % 2 === 0 || rand() > 0.35)) {
        const dx = nodes[i].x - nodes[i - 2].x;
        const dy = nodes[i].y - nodes[i - 2].y;
        if (Math.hypot(dx, dy) < 42) {
          edges.push([i - 2, i, true]);
        }
      }
    }
    if (nodes.length >= 4) {
      edges.push([0, nodes.length - 1, true]);
    }

    const layout = { nodes, edges };
    lineLayoutCache.set(lineIdx, layout);
    return layout;
  }

  function makeEdgeEl(x1, y1, x2, y2, cls) {
    const ln = document.createElementNS(SVG_NS, "line");
    ln.setAttribute("x1", (x1 * 10).toFixed(1));
    ln.setAttribute("y1", (y1 * 5.6).toFixed(1));
    ln.setAttribute("x2", (x2 * 10).toFixed(1));
    ln.setAttribute("y2", (y2 * 5.6).toFixed(1));
    ln.setAttribute("class", cls);
    return ln;
  }

  function makeNodeEl(node, extraClass = "") {
    const el = document.createElement("div");
    el.className = `star-node${extraClass ? ` ${extraClass}` : ""}`;
    el.style.left = `${node.x.toFixed(2)}%`;
    el.style.top = `${node.y.toFixed(2)}%`;
    const labelCls = node.labelSide === "below" ? "star-label" : `star-label ${node.labelSide}`;
    el.innerHTML = `<span class="star-dot">${SPARKLE_SVG}</span><span class="${labelCls}"></span>`;
    el.querySelector(".star-label").textContent = node.text;
    return el;
  }

  function clearConstellation() {
    ghostEdges.innerHTML = "";
    activeEdges.innerHTML = "";
    nodesLayer.innerHTML = "";
    reticle.classList.add("hidden");
    heroWord.classList.add("hidden");
    starsHint.classList.remove("hidden");
  }

  function renderConstellation(lineIdx, wordIdx) {
    const lines = currentLyrics.lines;
    const line = lines[lineIdx];
    if (!line) return;

    starsHint.classList.add("hidden");
    const prevLayout = lineIdx > 0 ? getLineLayout(lineIdx - 1, lines[lineIdx - 1].text) : null;
    const curLayout = getLineLayout(lineIdx, line.text, prevLayout ? prevLayout.nodes : []);
    const clampedWord = Math.max(0, Math.min(curLayout.nodes.length - 1, wordIdx));

    // Draw fading ghost constellation from previous phrase to form the multi-triangle web
    ghostEdges.innerHTML = "";
    nodesLayer.innerHTML = "";
    if (prevLayout) {
      for (const [a, b] of prevLayout.edges) {
        const na = prevLayout.nodes[a];
        const nb = prevLayout.nodes[b];
        ghostEdges.appendChild(makeEdgeEl(na.x, na.y, nb.x, nb.y, "const-edge ghost"));
      }
      // Faint bridge connecting previous final star to first star of current line
      if (prevLayout.nodes.length > 0 && curLayout.nodes.length > 0) {
        const lastPrev = prevLayout.nodes[prevLayout.nodes.length - 1];
        const firstCur = curLayout.nodes[0];
        ghostEdges.appendChild(makeEdgeEl(lastPrev.x, lastPrev.y, firstCur.x, firstCur.y, "const-edge ghost"));
      }
      for (const pn of prevLayout.nodes) {
        nodesLayer.appendChild(makeNodeEl(pn, "ghost"));
      }
    }

    // Active phrase edges accumulated up to clampedWord
    activeEdges.innerHTML = "";
    for (const [a, b, isCross] of curLayout.edges) {
      if (a <= clampedWord && b <= clampedWord) {
        const na = curLayout.nodes[a];
        const nb = curLayout.nodes[b];
        activeEdges.appendChild(
          makeEdgeEl(na.x, na.y, nb.x, nb.y, isCross ? "const-edge cross" : "const-edge")
        );
      }
    }

    // Active phrase star nodes revealed sequentially up to clampedWord
    for (let i = 0; i <= clampedWord; i++) {
      const node = curLayout.nodes[i];
      nodesLayer.appendChild(makeNodeEl(node, i === clampedWord ? "active" : ""));
    }

    // Smoothly glide crosshair reticle (⊕) & hero spotlight word to active node
    const target = curLayout.nodes[clampedWord];
    reticle.classList.remove("hidden");
    reticle.style.left = `${target.x.toFixed(2)}%`;
    reticle.style.top = `${target.y.toFixed(2)}%`;

    heroWord.classList.remove("hidden");
    const clampedHeroX = Math.max(12, Math.min(88, target.x));
    const placeAbove = target.y > 70;
    heroWord.classList.toggle("above", placeAbove);
    heroWord.style.left = `${clampedHeroX.toFixed(2)}%`;
    heroWord.style.top = placeAbove
      ? `calc(${target.y.toFixed(2)}% - 36px)`
      : `calc(${target.y.toFixed(2)}% + 32px)`;
    heroWord.textContent = target.text;
    heroWord.classList.remove("pop");
    void heroWord.offsetWidth;
    heroWord.classList.add("pop");
  }

  // Weight word durations slightly by character length so short words snap & long words linger
  function pickActiveWordIndex(words, elapsedMs, spanMs) {
    if (words.length <= 1) return 0;
    const weights = words.map((w) => Math.max(2, Math.min(10, w.replace(/[^a-z0-9]/gi, "").length || 2)) + 1.4);
    const total = weights.reduce((s, v) => s + v, 0);
    const ratio = Math.max(0, Math.min(0.9999, elapsedMs / Math.max(400, spanMs)));
    let acc = 0;
    for (let i = 0; i < words.length; i++) {
      acc += weights[i] / total;
      if (ratio <= acc) return i;
    }
    return words.length - 1;
  }

  // ============ PROCEDURAL 60FPS CANVAS BACKDROP ============
  let cw = 1280;
  let ch = 720;
  const ambientStars = Array.from({ length: 42 }, (_, i) => {
    const r = mulberry32(9001 + i * 77);
    return {
      x: r(),
      y: 0.24 + r() * 0.72,
      size: 0.6 + r() * 1.4,
      alpha: 0.14 + r() * 0.32,
      phase: r() * Math.PI * 2,
    };
  });

  function resizeCanvas() {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    cw = window.innerWidth;
    ch = window.innerHeight;
    bgCanvas.width = Math.max(1, Math.floor(cw * dpr));
    bgCanvas.height = Math.max(1, Math.floor(ch * dpr));
    bgCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }
  resizeCanvas();
  window.addEventListener("resize", resizeCanvas);

  // Mode A: 3D Perspective Topographic / Concentric Contour Waves (glowing silver-white toward horizon & bottom edge)
  function drawTopographicWaves(t) {
    bgCtx.fillStyle = "#050507";
    bgCtx.fillRect(0, 0, cw, ch);

    // Subtle horizon glow centered behind album card
    const hg = bgCtx.createRadialGradient(cw * 0.5, ch * 0.44, 10, cw * 0.5, ch * 0.55, Math.max(cw, ch) * 0.62);
    hg.addColorStop(0, "rgba(255,255,255,0.08)");
    hg.addColorStop(0.55, "rgba(255,255,255,0.025)");
    hg.addColorStop(1, "rgba(0,0,0,0)");
    bgCtx.fillStyle = hg;
    bgCtx.fillRect(0, 0, cw, ch);

    const rows = 26;
    const cols = 64;
    for (let r = 0; r < rows; r++) {
      const p = r / (rows - 1); // 0=horizon, 1=front bottom edge
      const depth = Math.pow(p, 1.48);
      const baseY = ch * 0.24 + depth * ch * 0.82;
      const amp = 10 + depth * 46;
      const alpha = 0.06 + Math.pow(p, 1.8) * 0.46;

      bgCtx.beginPath();
      for (let c = 0; c <= cols; c++) {
        const u = c / cols;
        const x = (u - 0.5) * cw * (1.06 + depth * 0.22) + cw * 0.5;
        const ridge =
          Math.sin(u * Math.PI * 3.4 + t * 0.65 + r * 0.28) * 0.55 +
          Math.cos(u * Math.PI * 6.2 - t * 0.42 + r * 0.16) * 0.3 +
          Math.sin((u - 0.5) * Math.PI * 2.0) * 0.35;
        // Dip softly under the center album card so contours cradle it cinematically
        const centerDip = Math.exp(-Math.pow((u - 0.5) * 4.2, 2)) * (1 - p) * 28;
        const y = baseY + ridge * amp + centerDip;
        if (c === 0) bgCtx.moveTo(x, y);
        else bgCtx.lineTo(x, y);
      }
      bgCtx.strokeStyle = `rgba(255, 255, 255, ${alpha.toFixed(3)})`;
      bgCtx.lineWidth = 0.7 + depth * 1.1;
      bgCtx.stroke();
    }

    // Bright bottom rim sheen matching reel Mode A
    const rim = bgCtx.createLinearGradient(0, ch * 0.78, 0, ch);
    rim.addColorStop(0, "rgba(255,255,255,0)");
    rim.addColorStop(1, "rgba(255,255,255,0.14)");
    bgCtx.fillStyle = rim;
    bgCtx.fillRect(0, ch * 0.78, cw, ch * 0.22);
  }

  // Mode B: Smoky Silver-White Drifting Aurora Ribbon Waves + Micro-Stars
  function drawSmokyAurora(t) {
    bgCtx.fillStyle = "#060608";
    bgCtx.fillRect(0, 0, cw, ch);

    const ribbons = [
      { yBase: 0.42, amp: 64, freq: 2.2, speed: 0.34, width: 78, alpha: 0.14 },
      { yBase: 0.58, amp: 82, freq: 1.75, speed: -0.26, width: 104, alpha: 0.13 },
      { yBase: 0.76, amp: 56, freq: 2.6, speed: 0.22, width: 92, alpha: 0.16 },
    ];
    bgCtx.save();
    for (let i = 0; i < ribbons.length; i++) {
      const rb = ribbons[i];
      bgCtx.beginPath();
      for (let x = 0; x <= cw; x += 26) {
        const u = x / cw;
        const y =
          ch * rb.yBase +
          Math.sin(u * Math.PI * rb.freq + t * rb.speed + i * 1.4) * rb.amp +
          Math.cos(u * Math.PI * (rb.freq + 1.3) - t * rb.speed * 0.7) * (rb.amp * 0.38);
        if (x === 0) bgCtx.moveTo(x, y);
        else bgCtx.lineTo(x, y);
      }
      bgCtx.strokeStyle = `rgba(235, 240, 248, ${rb.alpha})`;
      bgCtx.lineWidth = rb.width;
      bgCtx.lineCap = "round";
      bgCtx.filter = "blur(28px)";
      bgCtx.stroke();
    }
    bgCtx.restore();

    // Subtle drifting corner glow (bottom-left bright moonlight wash like the reel)
    const bl = bgCtx.createRadialGradient(cw * 0.08, ch * 0.96, 10, cw * 0.12, ch * 0.92, Math.max(cw, ch) * 0.46);
    bl.addColorStop(0, "rgba(255,255,255,0.22)");
    bl.addColorStop(0.45, "rgba(255,255,255,0.06)");
    bl.addColorStop(1, "rgba(0,0,0,0)");
    bgCtx.fillStyle = bl;
    bgCtx.fillRect(0, 0, cw, ch);

    // Ambient twinkling dust stars
    for (const s of ambientStars) {
      const pulse = 0.55 + 0.45 * Math.sin(t * 1.6 + s.phase);
      bgCtx.fillStyle = `rgba(255,255,255,${(s.alpha * pulse).toFixed(3)})`;
      bgCtx.beginPath();
      bgCtx.arc(s.x * cw, s.y * ch, s.size, 0, Math.PI * 2);
      bgCtx.fill();
    }
  }

  // ============ MAIN ANIMATION LOOP ============
  let lastFrame = performance.now();
  function tick(now) {
    const dt = Math.min(0.1, (now - lastFrame) / 1000);
    lastFrame = now;
    const tSec = now / 1000;

    if (viewState === "player") drawTopographicWaves(tSec);
    else drawSmokyAurora(tSec);

    if (previewTrack && previewTrack.playing) {
      previewTrack.positionMs += dt * 1000;
      if (previewTrack.positionMs >= (previewTrack.durationMs || 232_000)) {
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

      trackTitle.textContent = active.title || "Untitled";
      trackArtist.textContent = active.artist || active.source;
      starsTrackTitle.textContent = active.title || "Untitled";
      starsTrackArtist.textContent = active.artist || active.source;
      starsTrackTag.classList.remove("hidden");

      const remaining = Math.max(0, active.durationMs - active.positionMs);
      timeElapsed.textContent = formatTime(active.positionMs);
      timeRemaining.textContent = `-${formatTime(remaining)}`;
      const pct = active.durationMs > 0 ? Math.min(100, (active.positionMs / active.durationMs) * 100) : 0;
      progressFill.style.width = `${pct}%`;

      playIcon.classList.toggle("hidden", active.playing);
      pauseIcon.classList.toggle("hidden", !active.playing);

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
        const span = Math.max(850, (nextMs - line.timeMs) * 0.9);
        const wIdx = pickActiveWordIndex(words, Math.max(0, active.positionMs + 140 - line.timeMs), span);

        if (idx !== activeLineIdx || wIdx !== activeWordIdx) {
          activeLineIdx = idx;
          activeWordIdx = wIdx;
          renderConstellation(idx, wIdx);
        }
      }
    } else {
      idleDemoBtn.classList.remove("hidden");
      starsTrackTag.classList.add("hidden");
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

  // ============ SSE (Local Windows SMTC Bridge Only) ============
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

  function startPreview(track, opts = {}) {
    previewTrack = {
      title: track.trackName || track.title,
      artist: track.artistName || track.artist || "",
      album: track.albumName || track.album || "",
      durationMs: Math.round((track.durationSec || 210) * 1000),
      positionMs: opts.startAtMs || 0,
      explicitStart: Boolean(opts.startAtMs),
      autoEnterStars: Boolean(opts.enterStars),
      playing: true,
      artworkUrl: null,
    };
    currentTrackKey = "";
    activeLineIdx = -1;
    activeWordIdx = -1;
    lineLayoutCache.clear();
    if (opts.enterStars) setViewState("stars");
  }

  function startAllTheStarsDemo() {
    // Jump directly to "This may be the night..." -> "All the stars are closer"
    startPreview(
      {
        trackName: "All The Stars",
        artistName: "Kendrick Lamar, SZA",
        albumName: "Black Panther The Album",
        durationSec: 232,
      },
      { startAtMs: 38600, enterStars: true }
    );
  }

  // Buttons & Interactions
  modePlayerChip.addEventListener("click", () => setViewState("player"));
  modeStarsChip.addEventListener("click", () => setViewState("stars"));
  $("enterStarsBtn").addEventListener("click", () => setViewState("stars"));
  $("cornerChevronBtn").addEventListener("click", () => setViewState("player"));
  idleDemoBtn.addEventListener("click", startAllTheStarsDemo);

  $("playBtn").addEventListener("click", () => sendControl("toggle"));
  $("prevBtn").addEventListener("click", () => sendControl("prev"));
  $("nextBtn").addEventListener("click", () => sendControl("next"));

  progressBar.addEventListener("click", (e) => {
    const active = getActivePlayback();
    if (!active || !active.durationMs) return;
    const rect = progressBar.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    sendControl("seek", { positionMs: Math.round(ratio * active.durationMs) });
  });

  glowToggleBtn.addEventListener("click", () => {
    glowOn = !glowOn;
    document.body.classList.toggle("glow-on", glowOn);
    glowToggleBtn.classList.toggle("active", glowOn);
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
  $("searchOpenBtn").addEventListener("click", openSearch);
  $("widgetSearchBtn").addEventListener("click", openSearch);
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
          startPreview(item, { enterStars: true });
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
      setViewState("player");
    } else if (e.key === "2" || e.key === "3" || e.key.toLowerCase() === "l") {
      setViewState(viewState === "stars" && e.key.toLowerCase() === "l" ? "player" : "stars");
    } else if (e.key.toLowerCase() === "g") {
      glowToggleBtn.click();
    } else if (e.key.toLowerCase() === "f") {
      $("fullscreenBtn").click();
    } else if (e.key.toLowerCase() === "s") {
      startAllTheStarsDemo();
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
      if (searchModal.classList.contains("hidden") && viewState === "stars") {
        document.body.classList.add("idle-cursor");
      }
    }, 3000);
  }
  window.addEventListener("mousemove", wakeChrome);
  window.addEventListener("mousedown", wakeChrome);
  window.addEventListener("keydown", wakeChrome);
})();
