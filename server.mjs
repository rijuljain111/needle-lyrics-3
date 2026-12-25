import { createServer } from "node:http";
import { spawn } from "node:child_process";
import { readFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { getArtwork, getLyrics, searchSongs } from "./lib/musicApi.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC_DIR = path.join(__dirname, "public");
const WATCHER_SCRIPT = path.join(__dirname, "bridge", "smtc-watcher.ps1");
const PORT = Number(process.env.PORT || 4724);
const HOST = "127.0.0.1";
const APP_URL = `http://${HOST}:${PORT}`;

// Manual-only by design: never auto-opens, and cleanly exits 30s after the window closes.
const EXIT_WHEN_CLOSED =
  process.env.KEEP_ALIVE !== "1" && !process.argv.includes("--keep-alive");

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".json": "application/json; charset=utf-8",
  ".ico": "image/x-icon",
};

let latestState = {
  hasActiveSession: false,
  source: "",
  aumid: "",
  title: "",
  artist: "",
  album: "",
  status: "Stopped",
  positionMs: 0,
  durationMs: 0,
  updatedAtMs: Date.now(),
  artworkDataUrl: null,
  bridgeOnline: false,
};

const sseClients = new Set();
let hadSseClient = false;
let idleShutdownTimer = null;

function cancelIdleShutdown() {
  if (idleShutdownTimer) {
    clearTimeout(idleShutdownTimer);
    idleShutdownTimer = null;
  }
}

function scheduleIdleShutdown() {
  if (!EXIT_WHEN_CLOSED || !hadSseClient || sseClients.size > 0) return;
  cancelIdleShutdown();
  idleShutdownTimer = setTimeout(() => {
    if (sseClients.size === 0) {
      console.log("[Needle 3] Window closed — stopping background server and watcher.");
      cleanup();
    }
  }, 30_000);
}

function broadcast(state) {
  const payload = `data: ${JSON.stringify(state)}\n\n`;
  for (const res of sseClients) {
    try {
      res.write(payload);
    } catch {
      sseClients.delete(res);
    }
  }
}

let watcher = null;
function startWatcher() {
  if (process.platform !== "win32" || !existsSync(WATCHER_SCRIPT)) return;
  watcher = spawn(
    "powershell.exe",
    ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File", WATCHER_SCRIPT],
    { stdio: ["pipe", "pipe", "pipe"], windowsHide: true }
  );

  let buf = "";
  watcher.stdout.setEncoding("utf8");
  watcher.stdout.on("data", (chunk) => {
    buf += chunk;
    const parts = buf.split(/\r?\n/);
    buf = parts.pop() || "";
    for (const line of parts) {
      const trimmed = line.trim();
      if (!trimmed.startsWith("{")) continue;
      try {
        const msg = JSON.parse(trimmed);
        const artworkDataUrl =
          msg.artworkDataUrl === "__KEEP__" ? latestState.artworkDataUrl : msg.artworkDataUrl;
        latestState = {
          hasActiveSession: Boolean(msg.hasActiveSession),
          source: msg.source || "",
          aumid: msg.aumid || "",
          title: msg.title || "",
          artist: msg.artist || "",
          album: msg.album || "",
          status: msg.status || "Stopped",
          positionMs: Number(msg.positionMs || 0),
          durationMs: Number(msg.durationMs || 0),
          updatedAtMs: Number(msg.updatedAtMs || Date.now()),
          artworkDataUrl: artworkDataUrl || null,
          bridgeOnline: true,
        };
        broadcast(latestState);
      } catch {
        // ignore malformed chunk
      }
    }
  });

  watcher.stderr.setEncoding("utf8");
  watcher.stderr.on("data", (err) => {
    const s = err.trim();
    if (s) console.warn("[SMTC]", s);
  });

  watcher.on("exit", () => {
    latestState = { ...latestState, bridgeOnline: false };
    if (!shuttingDown) setTimeout(startWatcher, 2000);
  });
}

function sendSmtcCommand(line) {
  if (!watcher || !watcher.stdin || watcher.stdin.destroyed) return false;
  try {
    watcher.stdin.write(`${line}\n`);
    return true;
  } catch {
    return false;
  }
}

async function readBody(req) {
  const chunks = [];
  let len = 0;
  for await (const c of req) {
    len += c.length;
    if (len > 32_768) break;
    chunks.push(c);
  }
  return Buffer.concat(chunks).toString("utf8");
}

function sendJson(res, status, data) {
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
  });
  res.end(JSON.stringify(data));
}

const server = createServer(async (req, res) => {
  const reqUrl = new URL(req.url || "/", APP_URL);
  const pathname = reqUrl.pathname;

  if (pathname === "/api/events") {
    res.writeHead(200, {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache",
      Connection: "keep-alive",
    });
    res.write(`data: ${JSON.stringify(latestState)}\n\n`);
    hadSseClient = true;
    cancelIdleShutdown();
    sseClients.add(res);
    req.on("close", () => {
      sseClients.delete(res);
      if (sseClients.size === 0) scheduleIdleShutdown();
    });
    return;
  }

  if (pathname === "/api/now-playing" && req.method === "GET") {
    sendJson(res, 200, latestState);
    return;
  }

  if (pathname === "/api/control" && req.method === "POST") {
    try {
      const body = JSON.parse((await readBody(req)) || "{}");
      const action = String(body.action || "");
      let ok = false;
      if (["toggle", "play", "pause", "next", "prev"].includes(action)) {
        ok = sendSmtcCommand(action);
      } else if (action === "seek" && Number.isFinite(Number(body.positionMs))) {
        ok = sendSmtcCommand(`seek:${Math.max(0, Math.round(Number(body.positionMs)))}`);
      }
      sendJson(res, ok ? 200 : 400, { ok });
    } catch {
      sendJson(res, 400, { ok: false });
    }
    return;
  }

  if (pathname === "/api/lyrics" && req.method === "GET") {
    const data = await getLyrics(
      reqUrl.searchParams.get("title") || "",
      reqUrl.searchParams.get("artist") || "",
      reqUrl.searchParams.get("album") || "",
      Number(reqUrl.searchParams.get("duration") || 0)
    );
    sendJson(res, 200, data);
    return;
  }

  if (pathname === "/api/artwork" && req.method === "GET") {
    const data = await getArtwork(
      reqUrl.searchParams.get("title") || "",
      reqUrl.searchParams.get("artist") || ""
    );
    sendJson(res, 200, data);
    return;
  }

  if (pathname === "/api/search" && req.method === "GET") {
    const data = await searchSongs(reqUrl.searchParams.get("q") || "");
    sendJson(res, 200, data);
    return;
  }

  const safePath = pathname === "/" ? "/index.html" : pathname;
  const resolved = path.normalize(path.join(PUBLIC_DIR, safePath));
  if (!resolved.startsWith(PUBLIC_DIR) || !existsSync(resolved)) {
    res.writeHead(404);
    res.end("Not Found");
    return;
  }

  const ext = path.extname(resolved).toLowerCase();
  const content = await readFile(resolved);
  res.writeHead(200, {
    "Content-Type": MIME[ext] || "application/octet-stream",
    "Cache-Control": "no-cache",
  });
  res.end(content);
});

let shuttingDown = false;
function cleanup() {
  shuttingDown = true;
  cancelIdleShutdown();
  if (watcher) {
    try {
      watcher.kill();
    } catch {}
  }
  process.exit(0);
}
process.on("SIGINT", cleanup);
process.on("SIGTERM", cleanup);

server.on("error", (err) => {
  if (err && err.code === "EADDRINUSE") {
    process.exit(0);
  }
  console.error("[Needle 3] Server error:", err);
  process.exit(1);
});

server.listen(PORT, HOST, () => {
  startWatcher();
  console.log(`\n  Needle Lyrics 3 (Lockscreen + iMessage + Maps) running at: ${APP_URL}`);
  console.log(`  Manual launch only • Auto-closes 30s after window closes.\n`);
});
