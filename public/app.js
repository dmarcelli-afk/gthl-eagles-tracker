const state = {
  data: null,
  activeTab: 'results',
  resultsFilter: 'all', // 'all' | 'eagles'
  teamFilter: 'ALL',
  upcomingFilter: 'all', // 'all' | 'eagles'
  upcomingTeamFilter: 'ALL',
  sortKey: 'pts',
  sortDir: 'desc',
};

const els = {
  seasonPill: document.getElementById('season-pill'),
  statRank: document.getElementById('stat-rank'),
  statRecord: document.getElementById('stat-record'),
  statPts: document.getElementById('stat-pts'),
  statStreak: document.getElementById('stat-streak'),
  lastUpdated: document.getElementById('last-updated'),
  nextRefresh: document.getElementById('next-refresh'),
  badgeResults: document.getElementById('badge-results'),
  badgeUpcoming: document.getElementById('badge-upcoming'),
  badgeStandings: document.getElementById('badge-standings'),
  errorBanner: document.getElementById('error-banner'),
  gamesList: document.getElementById('games-list'),
  upcomingList: document.getElementById('upcoming-list'),
  standingsBody: document.getElementById('standings-body'),
  teamFilter: document.getElementById('team-filter'),
  upcomingTeamFilter: document.getElementById('upcoming-team-filter'),
  refreshBtn: document.getElementById('refresh-btn'),
  copyBtn: document.getElementById('copy-btn'),
  toast: document.getElementById('toast'),
};

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function showToast(msg) {
  els.toast.textContent = msg;
  els.toast.classList.remove('hidden');
  clearTimeout(showToast._t);
  showToast._t = setTimeout(() => els.toast.classList.add('hidden'), 2600);
}

function formatDateTime(iso) {
  if (!iso) return 'Not synced yet';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

function formatGroupDate(isoDate, fallback) {
  if (!isoDate) return fallback || 'Date TBD';
  const [y, m, d] = isoDate.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  if (Number.isNaN(dt.getTime())) return fallback || isoDate;
  return dt.toLocaleDateString(undefined, {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

function teamBadgeHtml(logoCode, teamName) {
  const initials = (teamName || '?')
    .split(/\s+/)
    .map(w => w[0])
    .join('')
    .slice(0, 3)
    .toUpperCase();
  if (!logoCode) {
    return `<span class="team-monogram">${escapeHtml(initials)}</span>`;
  }
  return `<img class="team-logo" src="/api/logo/${encodeURIComponent(logoCode)}" alt="" loading="lazy" onerror="this.outerHTML='<span class=\\'team-monogram\\'>${escapeHtml(initials)}</span>'" />`;
}

function renderSummary() {
  const data = state.data;
  if (!data) return;

  els.seasonPill.textContent = data.meta?.season || '';
  els.badgeResults.textContent = data.results?.length ?? 0;
  els.badgeUpcoming.textContent = data.upcoming?.length ?? 0;
  els.badgeStandings.textContent = data.standings?.length ?? 0;

  const eagles = (data.standings || []).find(t => t.isMyTeam);
  if (eagles) {
    els.statRank.textContent = `#${eagles.rank}`;
    els.statRecord.textContent = eagles.wlt;
    els.statPts.textContent = `${eagles.pts}`;
    els.statStreak.textContent = eagles.streak || '—';
  }

  els.lastUpdated.textContent = `Updated ${formatDateTime(data.meta?.refreshedAt)}`;
}

function populateTeamFilter() {
  const standings = state.data?.standings || [];
  const teams = [...new Set(standings.map(s => s.team))].sort();
  const optionsHtml =
    `<option value="ALL">All U10 A West Teams</option>` +
    teams.map(t => `<option value="${escapeHtml(t)}">${escapeHtml(t)}</option>`).join('');

  els.teamFilter.innerHTML = optionsHtml;
  els.upcomingTeamFilter.innerHTML = optionsHtml;

  if (teams.includes(state.teamFilter)) {
    els.teamFilter.value = state.teamFilter;
  } else {
    state.teamFilter = 'ALL';
    els.teamFilter.value = 'ALL';
  }

  if (teams.includes(state.upcomingTeamFilter)) {
    els.upcomingTeamFilter.value = state.upcomingTeamFilter;
  } else {
    state.upcomingTeamFilter = 'ALL';
    els.upcomingTeamFilter.value = 'ALL';
  }
}

function renderGameCards(container, list, emptyMsg) {
  if (list.length === 0) {
    container.innerHTML = `<div class="empty-state">${escapeHtml(emptyMsg)}</div>`;
    return;
  }

  // Group by isoDate
  const groups = new Map();
  for (const g of list) {
    const key = g.isoDate || g.displayDate || 'TBD';
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(g);
  }

  const html = [];
  for (const [dateKey, games] of groups.entries()) {
    html.push(`<div class="date-group">`);
    html.push(`<div class="date-heading">${escapeHtml(formatGroupDate(dateKey, games[0].displayDate))}</div>`);

    for (const g of games) {
      const awayWin = g.isCompleted && g.awayScore > g.homeScore;
      const homeWin = g.isCompleted && g.homeScore > g.awayScore;
      const isEaglesAway = g.awayTeam.toLowerCase() === 'toronto eagles';
      const isEaglesHome = g.homeTeam.toLowerCase() === 'toronto eagles';

      const outcomeTag = g.myTeamOutcome
        ? `<span class="outcome-badge outcome-${g.myTeamOutcome}">${g.myTeamOutcome === 'W' ? 'WIN' : g.myTeamOutcome === 'L' ? 'LOSS' : 'TIE'}</span>`
        : '';

      const scoreHtml = g.isCompleted
        ? `<div class="score-box"><span>${g.awayScore}</span><span class="score-sep">-</span><span>${g.homeScore}</span></div>`
        : `<div class="score-box upcoming">${escapeHtml(g.time || 'TBD')}</div>`;

      const liveBarn = g.liveBarnUrl
        ? `<a class="livebarn-link" href="${escapeHtml(g.liveBarnUrl)}" target="_blank" rel="noopener">Video ↗</a>`
        : '';

      html.push(`
        <article class="game-card ${g.isMyTeam ? 'is-eagles' : ''}">
          <div class="game-meta">
            <div class="meta-left">
              ${outcomeTag}
              <span>${escapeHtml(g.time)}</span>
              <span>·</span>
              <span class="arena-text">${escapeHtml(g.arena || 'Arena TBD')}</span>
            </div>
            ${liveBarn}
          </div>
          <div class="matchup">
            <div class="team-side away ${awayWin ? 'winner' : ''} ${isEaglesAway ? 'eagles-team' : ''}">
              ${teamBadgeHtml(g.awayLogo, g.awayTeam)}
              <span class="team-name">${escapeHtml(g.awayTeam)}</span>
            </div>
            ${scoreHtml}
            <div class="team-side home ${homeWin ? 'winner' : ''} ${isEaglesHome ? 'eagles-team' : ''}">
              <span class="team-name">${escapeHtml(g.homeTeam)}</span>
              ${teamBadgeHtml(g.homeLogo, g.homeTeam)}
            </div>
          </div>
        </article>
      `);
    }
    html.push(`</div>`);
  }

  container.innerHTML = html.join('');
}

function renderGames() {
  const data = state.data;
  if (!data) return;

  let list = data.results || [];
  if (state.resultsFilter === 'eagles') {
    list = list.filter(g => g.isMyTeam);
  }
  if (state.teamFilter !== 'ALL') {
    list = list.filter(g => g.awayTeam === state.teamFilter || g.homeTeam === state.teamFilter);
  }
  renderGameCards(els.gamesList, list, 'No completed game results match the current filter.');
}

function renderUpcoming() {
  const data = state.data;
  if (!data) return;

  let list = data.upcoming || [];
  if (state.upcomingFilter === 'eagles') {
    list = list.filter(g => g.isMyTeam);
  }
  if (state.upcomingTeamFilter !== 'ALL') {
    list = list.filter(
      g => g.awayTeam === state.upcomingTeamFilter || g.homeTeam === state.upcomingTeamFilter
    );
  }
  renderGameCards(els.upcomingList, list, 'No upcoming games match the current filter.');
}

function renderStandings() {
  const standings = [...(state.data?.standings || [])];
  if (standings.length === 0) {
    els.standingsBody.innerHTML = `<tr><td colspan="12" class="empty-state">No standings available yet.</td></tr>`;
    return;
  }

  const key = state.sortKey;
  const dir = state.sortDir === 'asc' ? 1 : -1;
  standings.sort((a, b) => {
    const va = Number(a[key]) || 0;
    const vb = Number(b[key]) || 0;
    if (va !== vb) return (va - vb) * dir;
    return a.rank - b.rank;
  });

  els.standingsBody.innerHTML = standings
    .map((row, idx) => {
      const streakClass = row.streak?.startsWith('Won')
        ? 'streak-win'
        : row.streak?.startsWith('Lost')
          ? 'streak-loss'
          : 'streak-tie';

      return `
        <tr class="${row.isMyTeam ? 'eagles-row' : ''}">
          <td class="sticky-col">${idx + 1}</td>
          <td class="col-team">
            <div class="standings-team-cell">
              ${teamBadgeHtml(row.logoCode, row.team)}
              <span>${escapeHtml(row.team)}</span>
            </div>
          </td>
          <td>${row.gp}</td>
          <td>${escapeHtml(row.wlt)}</td>
          <td class="pts-cell">${row.pts}</td>
          <td>${escapeHtml(row.winPct)}</td>
          <td>${escapeHtml(row.gfa)}</td>
          <td>${escapeHtml(row.gaa)}</td>
          <td>${escapeHtml(row.home)}</td>
          <td>${escapeHtml(row.away)}</td>
          <td>${escapeHtml(row.p10)}</td>
          <td class="${streakClass}">${escapeHtml(row.streak)}</td>
        </tr>
      `;
    })
    .join('');
}

function buildTextSummary() {
  const d = state.data;
  if (!d) return '';
  const lines = [`GTHL U10 A West Update (${formatDateTime(d.meta?.refreshedAt)})`, ''];
  lines.push('STANDINGS:');
  for (const s of d.standings || []) {
    const marker = s.isMyTeam ? ' ★' : '';
    lines.push(`${s.rank}. ${s.team}${marker} — ${s.pts} PTS (${s.wlt}, ${s.gp} GP, ${s.streak})`);
  }
  const recent = (d.results || []).slice(0, 8);
  if (recent.length) {
    lines.push('', 'RECENT RESULTS:');
    for (const g of recent) {
      lines.push(`${g.isoDate}: ${g.awayTeam} ${g.awayScore} - ${g.homeScore} ${g.homeTeam}`);
    }
  }
  return lines.join('\n');
}

async function fetchData() {
  try {
    const res = await fetch('/api/data');
    const json = await res.json();
    if (json.nextRefreshAt) {
      els.nextRefresh.textContent = `Auto-refresh ${formatDateTime(json.nextRefreshAt)}`;
    }
    if (json.lastError) {
      els.errorBanner.textContent = `Last refresh had an issue: ${json.lastError}`;
      els.errorBanner.classList.remove('hidden');
    } else {
      els.errorBanner.classList.add('hidden');
    }
    if (json.data) {
      state.data = json.data;
      populateTeamFilter();
      renderSummary();
      renderGames();
      renderUpcoming();
      renderStandings();
    } else if (json.isRefreshing) {
      els.gamesList.innerHTML = `<div class="loading-state">Fetching latest GTHL U10 A West data…</div>`;
      setTimeout(fetchData, 2000);
    }
  } catch (err) {
    els.errorBanner.textContent = `Unable to load data: ${err.message}`;
    els.errorBanner.classList.remove('hidden');
  }
}

// Tab switching
document.querySelectorAll('.tab-btn').forEach(btn => {
  btn.addEventListener('click', () => {
    const tab = btn.dataset.tab;
    state.activeTab = tab;
    document.querySelectorAll('.tab-btn').forEach(b => {
      const isActive = b.dataset.tab === tab;
      b.classList.toggle('active', isActive);
      b.setAttribute('aria-selected', String(isActive));
    });
    document.querySelectorAll('.tab-panel').forEach(p => {
      p.classList.toggle('active', p.id === `panel-${tab}`);
    });
  });
});

// Results filter segmented control
document.querySelectorAll('[data-results-filter]').forEach(btn => {
  btn.addEventListener('click', () => {
    state.resultsFilter = btn.dataset.resultsFilter;
    document.querySelectorAll('[data-results-filter]').forEach(b => b.classList.toggle('active', b === btn));
    if (state.resultsFilter === 'eagles') {
      state.teamFilter = 'ALL';
      els.teamFilter.value = 'ALL';
    }
    renderGames();
  });
});

els.teamFilter.addEventListener('change', () => {
  state.teamFilter = els.teamFilter.value;
  if (state.teamFilter !== 'ALL' && state.resultsFilter === 'eagles') {
    state.resultsFilter = 'all';
    document.querySelectorAll('[data-results-filter]').forEach(b =>
      b.classList.toggle('active', b.dataset.resultsFilter === 'all')
    );
  }
  renderGames();
});

// Upcoming schedule filter segmented control
document.querySelectorAll('[data-upcoming-filter]').forEach(btn => {
  btn.addEventListener('click', () => {
    state.upcomingFilter = btn.dataset.upcomingFilter;
    document.querySelectorAll('[data-upcoming-filter]').forEach(b => b.classList.toggle('active', b === btn));
    if (state.upcomingFilter === 'eagles') {
      state.upcomingTeamFilter = 'ALL';
      els.upcomingTeamFilter.value = 'ALL';
    }
    renderUpcoming();
  });
});

els.upcomingTeamFilter.addEventListener('change', () => {
  state.upcomingTeamFilter = els.upcomingTeamFilter.value;
  if (state.upcomingTeamFilter !== 'ALL' && state.upcomingFilter === 'eagles') {
    state.upcomingFilter = 'all';
    document.querySelectorAll('[data-upcoming-filter]').forEach(b =>
      b.classList.toggle('active', b.dataset.upcomingFilter === 'all')
    );
  }
  renderUpcoming();
});

// Standings column sorting
document.querySelectorAll('#standings-table thead th[data-sort]').forEach(th => {
  th.addEventListener('click', () => {
    const key = th.dataset.sort;
    if (state.sortKey === key) {
      state.sortDir = state.sortDir === 'desc' ? 'asc' : 'desc';
    } else {
      state.sortKey = key;
      state.sortDir = key === 'gaa' ? 'asc' : 'desc';
    }
    renderStandings();
  });
});

// Manual refresh button
els.refreshBtn.addEventListener('click', async () => {
  els.refreshBtn.disabled = true;
  els.refreshBtn.classList.add('spinning');
  try {
    const res = await fetch('/api/refresh', { method: 'POST' });
    const json = await res.json();
    if (!res.ok || !json.ok) {
      throw new Error(json.error || 'Refresh failed');
    }
    state.data = json.data;
    els.errorBanner.classList.add('hidden');
    populateTeamFilter();
    renderSummary();
    renderGames();
    renderUpcoming();
    renderStandings();
    showToast('Refreshed from GTHL!');
  } catch (err) {
    showToast(`Refresh failed: ${err.message}`);
  } finally {
    els.refreshBtn.disabled = false;
    els.refreshBtn.classList.remove('spinning');
  }
});

// Copy summary button
els.copyBtn.addEventListener('click', async () => {
  const summary = buildTextSummary();
  if (!summary) return;
  try {
    await navigator.clipboard.writeText(summary);
    showToast('Summary copied for WhatsApp / TeamSnap!');
  } catch {
    showToast('Could not copy to clipboard');
  }
});

fetchData();
