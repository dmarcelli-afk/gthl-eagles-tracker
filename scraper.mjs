import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const DATA_DIR = path.join(__dirname, 'data');
export const CACHE_FILE = path.join(DATA_DIR, 'cache.json');

export const CONFIG = {
  divisionCode: 'U10',
  divisionLabel: 'U10',
  categoryCode: 'A1',
  categoryLabel: 'A',
  region: 'West',
  teamName: 'Toronto Eagles',
  fallbackEventId: '187',
};

const BASE_HEADERS = {
  'Referer': 'https://gthlcanada.com/',
  'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
  'Accept-Language': 'en-CA,en;q=0.9',
};

function decodeHtml(str) {
  return str
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/\s+/g, ' ')
    .trim();
}

function stripTags(html) {
  return decodeHtml(html.replace(/<[^>]+>/g, ' '));
}

function extractFormFields(html) {
  const fields = new URLSearchParams();
  for (const m of html.matchAll(/<input[^>]*>/gi)) {
    const tag = m[0];
    const type = (tag.match(/type="([^"]*)"/i)?.[1] || 'text').toLowerCase();
    if (type === 'submit' || type === 'button' || type === 'checkbox' || type === 'radio') continue;
    const name = tag.match(/name="([^"]*)"/i)?.[1];
    if (!name) continue;
    const val = tag.match(/value="([^"]*)"/i)?.[1] || '';
    fields.set(name, val);
  }
  for (const m of html.matchAll(/<select[^>]*name="([^"]*)"[^>]*>([\s\S]*?)<\/select>/gi)) {
    const name = m[1];
    const body = m[2];
    const sel =
      body.match(/<option[^>]*selected[^>]*value="([^"]*)"/i) ||
      body.match(/<option[^>]*value="([^"]*)"/i);
    if (sel) fields.set(name, sel[1]);
  }
  return fields;
}

function mergeCookies(existing, res) {
  const map = new Map();
  if (existing) {
    for (const part of existing.split(';')) {
      const [k, ...v] = part.trim().split('=');
      if (k) map.set(k, v.join('='));
    }
  }
  const setCookies = res.headers.getSetCookie ? res.headers.getSetCookie() : [];
  for (const sc of setCookies) {
    const pair = sc.split(';')[0];
    const [k, ...v] = pair.trim().split('=');
    if (k) map.set(k, v.join('='));
  }
  return [...map.entries()].map(([k, v]) => `${k}=${v}`).join('; ');
}

function getSeasonDateRange(now = new Date()) {
  // Hockey season runs Sep 1 of startYear to May 31 of startYear + 1
  const month = now.getMonth() + 1; // 1..12
  const startYear = month >= 8 ? now.getFullYear() : now.getFullYear() - 1;
  return {
    from: `01-Sep-${startYear}`,
    to: `31-May-${startYear + 1}`,
    seasonLabel: `${String(startYear).slice(-2)}-${String(startYear + 1).slice(-2)}`,
  };
}

async function discoverEventId() {
  try {
    const res = await fetch('https://gthlcanada.com/standing/', {
      headers: { 'User-Agent': BASE_HEADERS['User-Agent'] },
      signal: AbortSignal.timeout(10000),
    });
    if (res.ok) {
      const html = await res.text();
      const match = html.match(/agilex\.ca\/SSP\/standings\.aspx\?[^"']*event=(\d+)/i);
      if (match?.[1]) return match[1];
    }
  } catch {
    // Fall back to known current event ID
  }
  return CONFIG.fallbackEventId;
}

function parseStandingsHtml(html) {
  const tables = [...html.matchAll(/<table[^>]*>[\s\S]*?<\/table>/gi)];
  const standingsTable = tables.find(t => t[0].includes('tblPTS') || t[0].includes('cell-team'))?.[0];
  if (!standingsTable) {
    throw new Error('Could not find standings table in Agilex response');
  }

  const rows = [...standingsTable.matchAll(/<tr[^>]*>[\s\S]*?<\/tr>/gi)];
  const standings = [];

  for (const [rowHtml] of rows) {
    if (!rowHtml.includes('cell-team')) continue;

    const teamName =
      rowHtml.match(/class="[^"]*cell-team[^"]*"[^>]*data=['"]([^'"]+)['"]/i)?.[1] ||
      stripTags(rowHtml.match(/<a[^>]*class="[^"]*linkButton[^"]*"[^>]*>([\s\S]*?)<\/a>/i)?.[1] || '');
    const logoCode = rowHtml.match(/data-logo=['"]([^'"]+)['"]/i)?.[1] || '';

    const getCell = (cls) => {
      const m = rowHtml.match(new RegExp(`<td[^>]*class="[^"]*\\b${cls}\\b[^"]*"[^>]*>([\\s\\S]*?)<\\/td>`, 'i'));
      return m ? stripTags(m[1]) : '';
    };

    const gp = Number(getCell('tblGP')) || 0;
    const wlt = getCell('tblWLT');
    const [w = 0, l = 0, t = 0] = wlt.split('-').map(n => Number(n) || 0);
    const pts = Number(getCell('tblPTS')) || 0;
    const winPct = getCell('tblPPG');
    const gfa = getCell('tblGFA');
    const gaa = getCell('tblGAA');
    const home = getCell('tblHome');
    const away = getCell('tblAway');
    const p10 = getCell('tblP10');
    const streak = getCell('tblStreak');
    const pim = getCell('tblPIM');

    standings.push({
      rank: standings.length + 1,
      team: decodeHtml(teamName),
      logoCode,
      isMyTeam: decodeHtml(teamName).toLowerCase() === CONFIG.teamName.toLowerCase(),
      gp,
      w,
      l,
      t,
      wlt,
      pts,
      winPct,
      gfa,
      gaa,
      home,
      away,
      p10,
      streak,
      pim,
    });
  }

  return standings;
}

function parseSchedulesHtml(html) {
  const tables = [...html.matchAll(/<table[^>]*>[\s\S]*?<\/table>/gi)];
  const scheduleTable = tables.find(t => t[0].includes('cell-match') || t[0].includes('data-label="Date"'))?.[0];
  if (!scheduleTable) {
    return [];
  }

  const rows = [...scheduleTable.matchAll(/<tr[^>]*>[\s\S]*?<\/tr>/gi)];
  const games = [];

  for (const [rowHtml] of rows) {
    if (!rowHtml.includes('cell-match')) continue;

    const isoDate = rowHtml.match(/data-label="Date"[^>]*data=['"]([^'"]+)['"]/i)?.[1] || '';
    const displayDate = stripTags(rowHtml.match(/<td[^>]*data-label="Date"[^>]*>([\s\S]*?)<\/td>/i)?.[1] || '');
    const time = stripTags(rowHtml.match(/<td[^>]*data-label="Time"[^>]*>([\s\S]*?)<\/td>/i)?.[1] || '');
    const awayTeam = stripTags(rowHtml.match(/<span[^>]*class="[^"]*cell-away[^"]*"[^>]*>([\s\S]*?)<\/span>/i)?.[1] || '');
    const homeTeam = stripTags(rowHtml.match(/<span[^>]*class="[^"]*cell-home[^"]*"[^>]*>([\s\S]*?)<\/span>/i)?.[1] || '');
    const rawScore = stripTags(rowHtml.match(/<span[^>]*class="[^"]*cell-score[^"]*"[^>]*>([\s\S]*?)<\/span>/i)?.[1] || '');
    const arena = stripTags(rowHtml.match(/<td[^>]*data-label="Arena"[^>]*>([\s\S]*?)<\/td>/i)?.[1] || '');
    const region = stripTags(rowHtml.match(/<td[^>]*data-label="Region"[^>]*>([\s\S]*?)<\/td>/i)?.[1] || '');
    const gameType = stripTags(rowHtml.match(/<td[^>]*data-label="Type"[^>]*>([\s\S]*?)<\/td>/i)?.[1] || '');

    const logos = [...rowHtml.matchAll(/data-alt=['"]([^'"]+)['"]/gi)].map(m => m[1]);
    const awayLogo = logos[0] || '';
    const homeLogo = logos[1] || '';

    const liveBarnUrl = rowHtml.match(/href=['"](https:\/\/livebarn\.com[^'"]+)['"]/i)?.[1] || null;

    const scoreMatch = rawScore.match(/^(\d+)\s*:\s*(\d+)$/);
    const awayScore = scoreMatch ? Number(scoreMatch[1]) : null;
    const homeScore = scoreMatch ? Number(scoreMatch[2]) : null;
    const isCompleted = awayScore !== null && homeScore !== null;

    const myTeamLower = CONFIG.teamName.toLowerCase();
    const isMyTeamAway = awayTeam.toLowerCase() === myTeamLower;
    const isMyTeamHome = homeTeam.toLowerCase() === myTeamLower;
    const isMyTeam = isMyTeamAway || isMyTeamHome;

    let myTeamOutcome = null;
    if (isMyTeam && isCompleted) {
      const myScore = isMyTeamAway ? awayScore : homeScore;
      const oppScore = isMyTeamAway ? homeScore : awayScore;
      myTeamOutcome = myScore > oppScore ? 'W' : myScore < oppScore ? 'L' : 'T';
    }

    games.push({
      id: `${isoDate}_${time}_${awayLogo || awayTeam}_${homeLogo || homeTeam}`.replace(/\s+/g, ''),
      isoDate,
      displayDate,
      time,
      awayTeam,
      awayLogo,
      awayScore,
      homeTeam,
      homeLogo,
      homeScore,
      isCompleted,
      arena,
      region,
      gameType,
      liveBarnUrl,
      isMyTeam,
      myTeamOutcome,
    });
  }

  return games;
}

async function fetchStandings(eventId) {
  const url = `https://www.agilex.ca/SSP/standings.aspx?event=${eventId}&div=gthl`;
  const r1 = await fetch(url, { headers: BASE_HEADERS, signal: AbortSignal.timeout(15000) });
  if (!r1.ok) throw new Error(`Standings GET failed: ${r1.status}`);
  let cookie = mergeCookies('', r1);
  const h1 = await r1.text();

  // Step 1: Select Division U10 + Category A1
  const f1 = extractFormFields(h1);
  f1.set('ddlDiv', CONFIG.divisionCode);
  f1.set('ddlCat', CONFIG.categoryCode);
  f1.set('__EVENTTARGET', 'ddlCat');
  f1.set('__EVENTARGUMENT', '');

  const r2 = await fetch(url, {
    method: 'POST',
    headers: {
      ...BASE_HEADERS,
      Referer: url,
      'Content-Type': 'application/x-www-form-urlencoded',
      ...(cookie ? { Cookie: cookie } : {}),
    },
    body: f1.toString(),
    signal: AbortSignal.timeout(15000),
  });
  if (!r2.ok) throw new Error(`Standings POST (cat) failed: ${r2.status}`);
  cookie = mergeCookies(cookie, r2);
  const h2 = await r2.text();

  // Step 2: Select Region West
  const f2 = extractFormFields(h2);
  f2.set('ddlDiv', CONFIG.divisionCode);
  f2.set('ddlCat', CONFIG.categoryCode);
  f2.set('ddlRegion', CONFIG.region);
  f2.set('__EVENTTARGET', 'ddlRegion');
  f2.set('__EVENTARGUMENT', '');

  const r3 = await fetch(url, {
    method: 'POST',
    headers: {
      ...BASE_HEADERS,
      Referer: url,
      'Content-Type': 'application/x-www-form-urlencoded',
      ...(cookie ? { Cookie: cookie } : {}),
    },
    body: f2.toString(),
    signal: AbortSignal.timeout(15000),
  });
  if (!r3.ok) throw new Error(`Standings POST (region) failed: ${r3.status}`);
  const h3 = await r3.text();

  return parseStandingsHtml(h3);
}

async function fetchSchedules(eventId, seasonRange) {
  const url = `https://www.agilex.ca/SSP/schedules.aspx?event=${eventId}`;
  const r1 = await fetch(url, { headers: BASE_HEADERS, signal: AbortSignal.timeout(15000) });
  if (!r1.ok) throw new Error(`Schedules GET failed: ${r1.status}`);
  const cookie = mergeCookies('', r1);
  const h1 = await r1.text();

  const f1 = extractFormFields(h1);
  f1.set('ddlDiv', CONFIG.divisionCode);
  f1.set('ddlCat', CONFIG.categoryCode);
  // Query ALL regions because Agilex leaves the Region column blank for some
  // West home games (e.g. George Bell Titans); we filter to division teams below.
  f1.set('ddlRegion', 'ALL');
  f1.set('ddlType', 'ALL');
  f1.set('ddlClub', 'ALL');
  f1.set('ddlArena', 'ALL');
  f1.set('dpFrom', seasonRange.from);
  f1.set('dpTo', seasonRange.to);
  f1.set('sche_btnSearch', 'Search');

  const r2 = await fetch(url, {
    method: 'POST',
    headers: {
      ...BASE_HEADERS,
      Referer: url,
      'Content-Type': 'application/x-www-form-urlencoded',
      ...(cookie ? { Cookie: cookie } : {}),
    },
    body: f1.toString(),
    signal: AbortSignal.timeout(15000),
  });
  if (!r2.ok) throw new Error(`Schedules POST failed: ${r2.status}`);
  const h2 = await r2.text();

  return parseSchedulesHtml(h2);
}

export async function refreshLeagueData() {
  const startedAt = new Date();
  const seasonRange = getSeasonDateRange(startedAt);
  const eventId = await discoverEventId();

  const [standings, allGames] = await Promise.all([
    fetchStandings(eventId),
    fetchSchedules(eventId, seasonRange),
  ]);

  const divisionTeams = new Set(standings.map(s => s.team.toLowerCase()));
  const games = allGames.filter(
    g => divisionTeams.has(g.awayTeam.toLowerCase()) || divisionTeams.has(g.homeTeam.toLowerCase())
  );

  const completedGames = games
    .filter(g => g.isCompleted)
    .sort((a, b) => b.isoDate.localeCompare(a.isoDate));

  const upcomingGames = games
    .filter(g => !g.isCompleted)
    .sort((a, b) => a.isoDate.localeCompare(b.isoDate));

  const payload = {
    meta: {
      league: 'GTHL',
      division: CONFIG.divisionLabel,
      category: CONFIG.categoryLabel,
      region: CONFIG.region,
      teamName: CONFIG.teamName,
      season: seasonRange.seasonLabel,
      eventId,
      refreshedAt: new Date().toISOString(),
      completedCount: completedGames.length,
      upcomingCount: upcomingGames.length,
      teamCount: standings.length,
    },
    standings,
    results: completedGames,
    upcoming: upcomingGames,
  };

  fs.mkdirSync(DATA_DIR, { recursive: true });
  fs.writeFileSync(CACHE_FILE, JSON.stringify(payload, null, 2), 'utf8');
  return payload;
}

export function loadCachedData() {
  if (!fs.existsSync(CACHE_FILE)) return null;
  try {
    return JSON.parse(fs.readFileSync(CACHE_FILE, 'utf8'));
  } catch {
    return null;
  }
}

// Allow running directly via `node scraper.mjs`
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  console.log('[GTHL Scraper] Refreshing U10 A West standings & results...');
  refreshLeagueData()
    .then(data => {
      console.log(
        `[GTHL Scraper] Success! ${data.meta.teamCount} teams, ${data.meta.completedCount} completed games, ${data.meta.upcomingCount} upcoming games (event ${data.meta.eventId}).`
      );
    })
    .catch(err => {
      console.error('[GTHL Scraper] Error:', err);
      process.exit(1);
    });
}
