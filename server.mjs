import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DATA_DIR, loadCachedData, refreshLeagueData } from './scraper.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC_DIR = path.join(__dirname, 'public');
const LOGO_DIR = path.join(DATA_DIR, 'logos');
const PORT = Number(process.env.PORT) || 3000;
const HOST = process.env.HOST || '0.0.0.0';

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
};

let currentData = loadCachedData();
let isRefreshing = false;
let lastError = null;
let nextRefreshAt = null;
let refreshTimer = null;

function computeNext1159PM(fromDate = new Date()) {
  const target = new Date(fromDate);
  target.setHours(23, 59, 0, 0);
  if (target.getTime() <= fromDate.getTime() + 1000) {
    target.setDate(target.getDate() + 1);
  }
  return target;
}

async function runRefresh(reason = 'manual') {
  if (isRefreshing) {
    return currentData;
  }
  isRefreshing = true;
  lastError = null;
  console.log(`[${new Date().toLocaleString()}] Starting GTHL refresh (${reason})...`);
  try {
    currentData = await refreshLeagueData();
    console.log(
      `[${new Date().toLocaleString()}] Refresh complete: ${currentData.meta.teamCount} teams, ${currentData.meta.completedCount} results, ${currentData.meta.upcomingCount} upcoming.`
    );
    return currentData;
  } catch (err) {
    lastError = err?.message || String(err);
    console.error(`[${new Date().toLocaleString()}] Refresh failed:`, lastError);
    throw err;
  } finally {
    isRefreshing = false;
  }
}

function scheduleDailyRefresh() {
  if (refreshTimer) clearTimeout(refreshTimer);
  const nextRun = computeNext1159PM();
  nextRefreshAt = nextRun.toISOString();
  const delayMs = Math.max(1000, nextRun.getTime() - Date.now());
  console.log(`[Scheduler] Next automatic refresh scheduled for ${nextRun.toLocaleString()}`);

  refreshTimer = setTimeout(async () => {
    try {
      await runRefresh('scheduled 11:59 PM');
    } catch {
      // Error already logged and stored in lastError
    } finally {
      scheduleDailyRefresh();
    }
  }, delayMs);
}

function sendJson(res, status, obj) {
  const body = JSON.stringify(obj);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
  });
  res.end(body);
}

async function handleLogoRequest(code, res) {
  if (!/^[A-Za-z0-9_-]{2,12}$/.test(code)) {
    res.writeHead(400);
    res.end('Invalid logo code');
    return;
  }
  const safeCode = code.toUpperCase();
  fs.mkdirSync(LOGO_DIR, { recursive: true });
  const localPath = path.join(LOGO_DIR, `${safeCode}.png`);

  if (fs.existsSync(localPath)) {
    res.writeHead(200, {
      'Content-Type': 'image/png',
      'Cache-Control': 'public, max-age=604800',
    });
    fs.createReadStream(localPath).pipe(res);
    return;
  }

  try {
    const upstream = await fetch(`https://www.agilex.ca/SSP/Images/GTHL/Logo/${safeCode}.png`, {
      headers: {
        Referer: 'https://www.agilex.ca/SSP/',
        'User-Agent': 'Mozilla/5.0',
      },
      signal: AbortSignal.timeout(8000),
    });
    if (!upstream.ok) {
      res.writeHead(404);
      res.end();
      return;
    }
    const buf = Buffer.from(await upstream.arrayBuffer());
    fs.writeFileSync(localPath, buf);
    res.writeHead(200, {
      'Content-Type': 'image/png',
      'Cache-Control': 'public, max-age=604800',
    });
    res.end(buf);
  } catch {
    res.writeHead(404);
    res.end();
  }
}

function serveStatic(reqPath, res) {
  const rel = reqPath === '/' ? 'index.html' : reqPath.replace(/^\/+/, '');
  const fullPath = path.resolve(PUBLIC_DIR, rel);
  if (!fullPath.startsWith(PUBLIC_DIR)) {
    res.writeHead(403);
    res.end('Forbidden');
    return;
  }
  if (!fs.existsSync(fullPath) || fs.statSync(fullPath).isDirectory()) {
    res.writeHead(404);
    res.end('Not Found');
    return;
  }
  const ext = path.extname(fullPath).toLowerCase();
  res.writeHead(200, {
    'Content-Type': MIME_TYPES[ext] || 'application/octet-stream',
    'Cache-Control': ext === '.html' ? 'no-cache' : 'public, max-age=3600',
  });
  fs.createReadStream(fullPath).pipe(res);
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
  const pathname = url.pathname;

  if (pathname === '/api/health') {
    return sendJson(res, 200, {
      ok: true,
      hasData: Boolean(currentData),
      isRefreshing,
      nextRefreshAt,
      lastError,
    });
  }

  if (pathname === '/api/data' && req.method === 'GET') {
    return sendJson(res, 200, {
      data: currentData,
      isRefreshing,
      nextRefreshAt,
      lastError,
    });
  }

  if (pathname === '/api/refresh' && req.method === 'POST') {
    try {
      const data = await runRefresh('manual');
      return sendJson(res, 200, {
        ok: true,
        data,
        nextRefreshAt,
      });
    } catch (err) {
      return sendJson(res, 502, {
        ok: false,
        error: err?.message || 'Refresh failed',
        data: currentData,
        nextRefreshAt,
      });
    }
  }

  if (pathname.startsWith('/api/logo/') && req.method === 'GET') {
    const code = pathname.slice('/api/logo/'.length);
    return handleLogoRequest(code, res);
  }

  if (req.method === 'GET') {
    return serveStatic(pathname, res);
  }

  res.writeHead(405);
  res.end('Method Not Allowed');
});

server.listen(PORT, HOST, () => {
  console.log(`\n=======================================================`);
  console.log(`  GTHL U10 A West - Toronto Eagles Dashboard`);
  console.log(`  Local URL:  http://localhost:${PORT}`);
  console.log(`  Auto-refresh: Daily at 11:59 PM (local time)`);
  console.log(`=======================================================\n`);

  scheduleDailyRefresh();

  // Auto-populate on first boot if no cache exists or cache is older than 24h
  const staleMs = 24 * 60 * 60 * 1000;
  const isStale =
    !currentData?.meta?.refreshedAt ||
    Date.now() - new Date(currentData.meta.refreshedAt).getTime() > staleMs;
  if (isStale) {
    runRefresh('initial startup').catch(() => {});
  }
});
