const lyricsCache = new Map();
const artworkCache = new Map();
const searchCache = new Map();

export function cleanQuery(str = "") {
  return String(str)
    .replace(/\s*\((?:feat\.?|ft\.?|official|lyric|lyrics|audio|video|from\s+"[^"]+"|remastered|version)[^)]*\)/gi, "")
    .replace(/\s*\[(?:feat\.?|ft\.?|official|lyric|lyrics|audio|video|from\s+[^\]]+)[^\]]*\]/gi, "")
    .replace(/\s+-\s+(?:official\s+(?:video|audio|lyric)|remastered|from\s+.+)$/gi, "")
    .replace(/\|.*$/, "")
    .replace(/\s+/g, " ")
    .trim();
}

export function parseLrc(lrcText = "") {
  const lines = [];
  const lineRegex = /\[(\d{1,2}):(\d{2})(?:[.:](\d{1,3}))?\]/g;
  const wordRegex = /<(\d{1,2}):(\d{2})(?:[.:](\d{1,3}))?>\s*([^<]+)/g;

  for (const rawLine of String(lrcText).split(/\r?\n/)) {
    const timestamps = [];
    let match;
    lineRegex.lastIndex = 0;
    while ((match = lineRegex.exec(rawLine)) !== null) {
      const mins = Number(match[1]);
      const secs = Number(match[2]);
      const fracRaw = match[3] || "0";
      const fracMs = Number(fracRaw.padEnd(3, "0").slice(0, 3));
      timestamps.push(mins * 60_000 + secs * 1000 + fracMs);
    }
    if (timestamps.length === 0) continue;

    const stripped = rawLine.replace(lineRegex, "").trim();
    if (!stripped) continue;

    const words = [];
    wordRegex.lastIndex = 0;
    let wm;
    while ((wm = wordRegex.exec(stripped)) !== null) {
      const mins = Number(wm[1]);
      const secs = Number(wm[2]);
      const fracRaw = wm[3] || "0";
      const fracMs = Number(fracRaw.padEnd(3, "0").slice(0, 3));
      const text = wm[4].trim();
      if (text) words.push({ timeMs: mins * 60_000 + secs * 1000 + fracMs, text });
    }

    const plainLine = stripped.replace(/<\d{1,2}:\d{2}(?:[.:]\d{1,3})?>/g, "").replace(/\s+/g, " ").trim();
    if (!plainLine) continue;

    for (const timeMs of timestamps) {
      lines.push({
        timeMs,
        text: plainLine,
        ...(words.length > 0 ? { words } : {}),
      });
    }
  }
  lines.sort((a, b) => a.timeMs - b.timeMs);
  return lines;
}

function plainToEvenLines(plainLyrics = "", durationMs = 200_000) {
  const rows = String(plainLyrics)
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (rows.length === 0) return [];
  const usable = Math.max(30_000, durationMs - 6000);
  const step = usable / rows.length;
  return rows.map((text, idx) => ({
    timeMs: Math.round(2500 + idx * step),
    text,
  }));
}

async function fetchJsonWithTimeout(url, timeoutMs = 8000, headers = {}) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      signal: ctrl.signal,
      headers: {
        "User-Agent": "NeedleLyrics3/3.0 (https://github.com/rijuljain111/needle-lyrics-3)",
        ...headers,
      },
    });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export async function getLyrics(title, artist, album, durationSec) {
  const cleanTitle = cleanQuery(title);
  const primaryArtist = cleanQuery(artist).split(/,|&|\band\b|\bfeat\.?\b|\bft\.?\b/i)[0].trim();
  const cacheKey = `${cleanTitle.toLowerCase()}|${primaryArtist.toLowerCase()}|${Math.round(durationSec || 0)}`;
  if (lyricsCache.has(cacheKey)) return lyricsCache.get(cacheKey);

  let record = null;
  if (cleanTitle && primaryArtist) {
    const qs = new URLSearchParams({
      track_name: cleanTitle,
      artist_name: primaryArtist,
    });
    if (album) qs.set("album_name", cleanQuery(album));
    if (durationSec > 10) qs.set("duration", String(Math.round(durationSec)));
    record = await fetchJsonWithTimeout(`https://lrclib.net/api/get?${qs.toString()}`);
  }

  if (!record || (!record.syncedLyrics && !record.plainLyrics)) {
    const searchQ = [cleanTitle, primaryArtist].filter(Boolean).join(" ").trim();
    if (searchQ) {
      const results = await fetchJsonWithTimeout(
        `https://lrclib.net/api/search?q=${encodeURIComponent(searchQ)}`
      );
      if (Array.isArray(results) && results.length > 0) {
        record = results.find((r) => r.syncedLyrics) || results.find((r) => r.plainLyrics) || results[0];
      }
    }
  }

  if (!record && cleanTitle) {
    const results = await fetchJsonWithTimeout(
      `https://lrclib.net/api/search?q=${encodeURIComponent(cleanTitle)}`
    );
    if (Array.isArray(results) && results.length > 0) {
      record = results.find((r) => r.syncedLyrics) || results.find((r) => r.plainLyrics) || null;
    }
  }

  const durationMs = record?.duration
    ? Math.round(record.duration * 1000)
    : durationSec > 0
      ? Math.round(durationSec * 1000)
      : 210_000;

  let lines = [];
  let mode = "none";
  if (record?.syncedLyrics) {
    lines = parseLrc(record.syncedLyrics);
    mode = "synced";
  } else if (record?.plainLyrics) {
    lines = plainToEvenLines(record.plainLyrics, durationMs);
    mode = "plain";
  }

  const result = {
    found: lines.length > 0,
    mode,
    instrumental: Boolean(record?.instrumental),
    trackName: record?.trackName || cleanTitle || title,
    artistName: record?.artistName || artist,
    albumName: record?.albumName || album,
    durationMs,
    source: record ? "LRCLIB" : "None",
    lines,
  };

  if (lyricsCache.size > 120) {
    const first = lyricsCache.keys().next().value;
    if (first) lyricsCache.delete(first);
  }
  lyricsCache.set(cacheKey, result);
  return result;
}

export async function getArtwork(title, artist) {
  const cleanTitle = cleanQuery(title);
  const primaryArtist = cleanQuery(artist).split(/,|&|\band\b|\bfeat\.?\b|\bft\.?\b/i)[0].trim();
  const key = `${cleanTitle.toLowerCase()}|${primaryArtist.toLowerCase()}`;
  if (artworkCache.has(key)) return artworkCache.get(key);

  const term = [cleanTitle, primaryArtist].filter(Boolean).join(" ").trim();
  if (!term) return { artworkUrl: null };

  const data = await fetchJsonWithTimeout(
    `https://itunes.apple.com/search?entity=song&limit=1&term=${encodeURIComponent(term)}`
  );
  const item = data?.results?.[0];
  const rawArt = item?.artworkUrl100 || null;
  const artworkUrl = rawArt ? rawArt.replace(/100x100bb\./, "600x600bb.") : null;
  const out = {
    artworkUrl,
    album: item?.collectionName || "",
    durationMs: item?.trackTimeMillis || 0,
  };
  if (artworkCache.size > 120) {
    const first = artworkCache.keys().next().value;
    if (first) artworkCache.delete(first);
  }
  artworkCache.set(key, out);
  return out;
}

export async function searchSongs(q) {
  const query = cleanQuery(q);
  if (!query) return { results: [] };
  const key = query.toLowerCase();
  if (searchCache.has(key)) return searchCache.get(key);

  const data = await fetchJsonWithTimeout(
    `https://lrclib.net/api/search?q=${encodeURIComponent(query)}`
  );
  const raw = Array.isArray(data) ? data : [];
  const seen = new Set();
  const results = [];
  for (const r of raw) {
    if (!r.trackName || (!r.syncedLyrics && !r.plainLyrics)) continue;
    const sig = `${r.trackName.toLowerCase()}|${(r.artistName || "").toLowerCase()}`;
    if (seen.has(sig)) continue;
    seen.add(sig);
    results.push({
      trackName: r.trackName,
      artistName: r.artistName || "",
      albumName: r.albumName || "",
      durationSec: r.duration || 0,
      hasSynced: Boolean(r.syncedLyrics),
    });
    if (results.length >= 10) break;
  }

  const out = { results };
  if (searchCache.size > 80) {
    const first = searchCache.keys().next().value;
    if (first) searchCache.delete(first);
  }
  searchCache.set(key, out);
  return out;
}
