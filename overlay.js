/**
 * =============================================================================
 * Twitch Extension — Video Overlay Controller (overlay.js)
 * Hover-Zone Event-Driven UI & Guild Run Database Integration
 * =============================================================================
 */

// Configuration: Active backend infrastructure URL ('cloudflare' or 'supabase')
const BACKEND_CONFIG = {
  activeBackend: 'supabase', // Change to 'supabase' to target Supabase Edge Functions
  cloudflareUrl: 'https://twitch-local-game-data-bridge.kalani-ehu-kai.workers.dev',
  supabaseUrl: 'https://xikiyonkixttbmdagehh.supabase.co/functions/v1/bridge',
  get activeUrl() {
    return this.activeBackend === 'supabase' ? this.supabaseUrl : this.cloudflareUrl;
  }
};

const WORKER_URL = BACKEND_CONFIG.activeUrl;

// State management
const state = {
  channelId: null,
  database: window.GUILD_RUN_DATABASE || { relics: {}, heroes: {} },
  lastPayloadStr: null,
  activeHoverZone: null,
  isFetching: false,
};

const $ = (id) => document.getElementById(id);

function escapeHtml(str) {
  if (str === null || str === undefined) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

// Live Global CDN Remote Database Hot-Reload Configuration (jsDelivr via GitHub)
const REMOTE_DB_CONFIG = {
  versionUrl: 'https://cdn.jsdelivr.net/gh/KalaniEhuKai/GuildRunDataDisplayTwitchExtension@main/version.json',
  databaseUrl: 'https://cdn.jsdelivr.net/gh/KalaniEhuKai/GuildRunDataDisplayTwitchExtension@main/guildrundatabase.json',
  storageKey: 'guild_run_db_cache'
};

function initDatabaseCacheAndRemoteSync() {
  // 1. First, check browser localStorage cache for previously downloaded database
  try {
    const cachedStr = localStorage.getItem(REMOTE_DB_CONFIG.storageKey);
    if (cachedStr) {
      const cachedDb = JSON.parse(cachedStr);
      if (cachedDb && cachedDb.relics) {
        state.database = cachedDb;
        console.log(`[GuildRunExt] Loaded cached database from localStorage (v${cachedDb.metadata?.version || '1.0.0'}).`);
      }
    }
  } catch (err) {
    console.warn('[GuildRunExt] Could not parse localStorage database cache:', err);
  }

  // 2. Non-blocking async check for remote R2 version updates
  syncRemoteDatabase();
}

function updateVersionBadgeUI(text, statusClass = '') {
  const badge = $('db-version-badge');
  if (!badge) return;
  badge.textContent = text;
  badge.className = `db-version-badge ${statusClass}`.strip ? `db-version-badge ${statusClass}`.strip() : `db-version-badge ${statusClass}`.trim();
}

async function syncRemoteDatabase() {
  const currentVersion = state.database?.metadata?.version || '1.0.0';
  updateVersionBadgeUI(`v${currentVersion}`);

  try {
    const verRes = await fetch(REMOTE_DB_CONFIG.versionUrl, { cache: 'no-cache' });
    if (!verRes.ok) return;
    
    const verData = await verRes.json();
    const currentUpdated = state.database?.metadata?.updated || '';

    if (verData.version !== currentVersion || verData.updated !== currentUpdated) {
      console.log(`[GuildRunExt] New game balance patch detected (v${verData.version}). Fetching updated database from R2...`);
      updateVersionBadgeUI(`Syncing v${verData.version}...`, 'syncing');

      const dbRes = await fetch(REMOTE_DB_CONFIG.databaseUrl);
      if (dbRes.ok) {
        const freshDb = await dbRes.json();
        if (freshDb && freshDb.relics) {
          state.database = freshDb;
          try {
            localStorage.setItem(REMOTE_DB_CONFIG.storageKey, JSON.stringify(freshDb));
          } catch (e) {
            console.warn('[GuildRunExt] Storage full, using RAM database reference.');
          }
          console.log(`[GuildRunExt] Successfully hot-reloaded database to patch v${verData.version}!`);
          updateVersionBadgeUI(`Updated to v${verData.version}`, 'updated');
          
          setTimeout(() => {
            updateVersionBadgeUI(`v${verData.version}`);
          }, 2500);
        }
      }
    } else {
      console.log(`[GuildRunExt] Database is up to date (v${currentVersion}). Zero network fetch required.`);
    }
  } catch (err) {
    console.warn('[GuildRunExt] Remote database sync skipped:', err);
  }
}

function initOverlay() {
  // 1. Ensure database reference is bound (local cache or packed default)
  if (window.GUILD_RUN_DATABASE) {
    state.database = window.GUILD_RUN_DATABASE;
  }
  
  // Initialize local storage cache and check remote R2 version
  initDatabaseCacheAndRemoteSync();

  // 2. Listen for Twitch Extension authorization helper
  if (window.Twitch && window.Twitch.ext) {
    window.Twitch.ext.onAuthorized((auth) => {
      state.channelId = auth.channelId;
    });
  }

  // Fallback for standalone browser testing: check ?channelId=... in URL query string (case-insensitive)
  const params = new URLSearchParams(window.location.search);
  const queryChannelId = params.get('channelId') || params.get('channelID') || params.get('channelid') || params.get('cid') || params.get('channel');
  if (queryChannelId && !state.channelId) {
    state.channelId = queryChannelId;
  }

  // 3. Attach hover zone event listeners for event-driven fetching
  setupHoverZones();

  // 4. Attach idle mouse & edge detection for zone border auto-hide
  setupIdleBorderDetection();
}

let idleBorderTimer = null;
const IDLE_TIMEOUT_MS = 2500; // Hide zone borders after 2.5 seconds of mouse inactivity
const EDGE_MARGIN_PX = 10;    // Hide immediately if cursor is within 10px of screen edges

function setupIdleBorderDetection() {
  const container = $('overlay-container');
  if (!container) return;

  function showBorders() {
    container.classList.remove('zones-hidden');
  }

  function hideBorders() {
    if (!state.activeHoverZone) {
      container.classList.add('zones-hidden');
    }
  }

  function resetTimer() {
    showBorders();
    clearTimeout(idleBorderTimer);
    idleBorderTimer = setTimeout(() => {
      hideBorders();
    }, IDLE_TIMEOUT_MS);
  }

  document.addEventListener('mousemove', (e) => {
    // Hide borders immediately if mouse is on or near the edge(s) of the screen
    const isAtEdge =
      e.clientX <= EDGE_MARGIN_PX ||
      e.clientY <= EDGE_MARGIN_PX ||
      e.clientX >= (window.innerWidth - EDGE_MARGIN_PX) ||
      e.clientY >= (window.innerHeight - EDGE_MARGIN_PX);

    if (isAtEdge) {
      clearTimeout(idleBorderTimer);
      hideBorders();
      return;
    }

    // If mouse is inside an active hover zone area, keep borders visible
    if (state.activeHoverZone) {
      showBorders();
      clearTimeout(idleBorderTimer);
      return;
    }

    resetTimer();
  });

  document.addEventListener('mouseleave', () => {
    clearTimeout(idleBorderTimer);
    hideBorders();
  });

  // Initial timer start on load
  resetTimer();
}

function setupHoverZones() {
  const zoneTopLeft = $('zone-top-left');
  const zoneMiddleRight = $('zone-middle-right');

  if (zoneTopLeft) {
    zoneTopLeft.addEventListener('mouseenter', () => onZoneMouseEnter('top-left'));
    zoneTopLeft.addEventListener('mouseleave', () => onZoneMouseLeave('top-left'));
  }

  if (zoneMiddleRight) {
    zoneMiddleRight.addEventListener('mouseenter', () => onZoneMouseEnter('middle-right'));
    zoneMiddleRight.addEventListener('mouseleave', () => onZoneMouseLeave('middle-right'));
  }
}

async function onZoneMouseEnter(zoneId) {
  state.activeHoverZone = zoneId;

  const container = $('overlay-container');
  if (container) {
    container.classList.remove('zones-hidden');
  }
  clearTimeout(idleBorderTimer);

  // Show corresponding popover panel
  const panelId = zoneId === 'top-left' ? 'panel-top-left' : 'panel-middle-right';
  const panel = $(panelId);
  if (panel) {
    panel.classList.remove('hidden');
  }

  // EVENT-DRIVEN FETCH: Fetch fresh data from data bridge on mouseenter
  await fetchLiveGameData();
}

function onZoneMouseLeave(zoneId) {
  if (state.activeHoverZone === zoneId) {
    state.activeHoverZone = null;
  }

  // Hide popover panel smoothly
  const panelId = zoneId === 'top-left' ? 'panel-top-left' : 'panel-middle-right';
  const panel = $(panelId);
  if (panel) {
    panel.classList.add('hidden');
  }

  // Restart idle border timer when leaving zone
  const container = $('overlay-container');
  if (container) {
    clearTimeout(idleBorderTimer);
    idleBorderTimer = setTimeout(() => {
      if (!state.activeHoverZone) {
        container.classList.add('zones-hidden');
      }
    }, IDLE_TIMEOUT_MS);
  }
}

async function fetchLiveGameData() {
  if (!state.channelId || state.isFetching) return;
  state.isFetching = true;

  try {
    const url = `${WORKER_URL}/data/${encodeURIComponent(state.channelId)}/guild-run/data`;
    const res = await fetch(url);

    if (res.status === 404) {
      renderNoRunState('No data uploaded yet');
      return;
    }

    if (!res.ok) {
      renderOfflineState();
      return;
    }

    const payloadText = await res.text();
    // Only re-render if payload content changed
    if (payloadText === state.lastPayloadStr) {
      state.isFetching = false;
      return;
    }
    state.lastPayloadStr = payloadText;

    let data;
    try {
      data = JSON.parse(payloadText);
    } catch {
      renderOfflineState();
      return;
    }

    // NOTE FOR FUTURE MAINTAINERS & DEVELOPERS:
    // 1. SCHEMA VERSIONING: data.BridgeSchemaVersion (e.g. '1.1.0') declares the uploaded payload schema version.
    //    Use BridgeSchemaVersion checks to handle backwards-incompatible changes or new payload structures.
    // 2. FUTURE STATUS MIGRATION: In the future, once this v1.1.0+ overlay is 100% deployed to all production viewers,
    //    the dashboard can switch status to "no_active_run" (Profile found, no Run file). We support both "no_file_found"
    //    and "no_active_run" here to maintain 100% seamless transition.
    if (data.status === 'no_file_found' || data.status === 'no_active_run') {
      renderNoRunState('No active run', data);
      return;
    }

    renderActiveRunState(data);
  } catch (err) {
    console.warn('[GuildRunExt] Data fetch error:', err);
    renderOfflineState();
  } finally {
    state.isFetching = false;
  }
}

function renderNoRunState(subMsg = 'No active run', data = null) {
  // Update Relics badge count
  if ($('relics-count-badge')) $('relics-count-badge').textContent = '0';
  if ($('relics-header-count')) $('relics-header-count').textContent = '0 Relics';

  // Toggle views
  if ($('active-challenge-view')) $('active-challenge-view').hidden = true;
  if ($('no-challenge-view')) $('no-challenge-view').hidden = false;
  if ($('relics-list')) $('relics-list').innerHTML = '';
  if ($('relics-empty-view')) $('relics-empty-view').hidden = false;

  // Render Profile DTO Stats (Win Streak & Best Streak) on No Active Run view
  const profile = (data && typeof data === 'object') ? data.ProfileDto : null;
  const currentStreak = (profile && typeof profile.CurrentStreak === 'number') ? profile.CurrentStreak : '?';
  const bestStreak = (profile && typeof profile.BestStreak === 'number') ? profile.BestStreak : '?';

  if ($('val-no-run-streak')) $('val-no-run-streak').textContent = currentStreak;
  if ($('val-no-run-best-streak')) $('val-no-run-best-streak').textContent = bestStreak;
}

function renderOfflineState() {
  renderNoRunState('Offline');
}

function renderActiveRunState(data) {
  const session = data.RunSessionDto || {};

  // CurrentAct is 0-indexed in RunSessionDto (0 = Act 1, 1 = Act 2...)
  const rawAct = session.CurrentAct ?? session.Act ?? data.Act;
  const act = (typeof rawAct === 'number') ? (rawAct + 1) : (rawAct || 1);

  // CurrentFight/CurrentFloor is 0-indexed in RunSessionDto (0 = Fight 1, 1 = Fight 2...)
  const rawFight = session.CurrentFight ?? session.CurrentFloor ?? session.Fight ?? session.Floor ?? data.Fight ?? data.Floor;
  const fight = (typeof rawFight === 'number') ? (rawFight + 1) : (rawFight || 1);

  const deaths = calculateHeroDeaths(data);

  // Show active challenge view, hide empty state
  if ($('active-challenge-view')) $('active-challenge-view').hidden = false;
  if ($('no-challenge-view')) $('no-challenge-view').hidden = true;

  // Update Challenge Stats Box
  if ($('val-act')) $('val-act').textContent = act;
  if ($('val-fight')) $('val-fight').textContent = fight;
  if ($('val-floor')) $('val-floor').textContent = fight;
  if ($('val-deaths')) $('val-deaths').textContent = deaths;

  // Render Profile DTO Stats (Win Streak & Best Streak)
  const profile = data.ProfileDto;
  const currentStreak = (profile && typeof profile.CurrentStreak === 'number') ? profile.CurrentStreak : '?';
  const bestStreak = (profile && typeof profile.BestStreak === 'number') ? profile.BestStreak : '?';

  if ($('val-streak')) $('val-streak').textContent = currentStreak;
  if ($('val-best-streak')) $('val-best-streak').textContent = bestStreak;

  // Render Relics (Top-Left Zone)
  const relicsMap = data.PlayerDataDto?.ActiveRelics || data.ActiveRelics || {};
  renderRelics(relicsMap);
}

function calculateHeroDeaths(data) {
  if (typeof window.calculateHeroDeathsCustom === 'function') {
    return window.calculateHeroDeathsCustom(data);
  }
  const challenges = data.ChallengeDto?.Challenges || data.Challenges;
  if (Array.isArray(challenges)) {
    const deathChallenge = challenges.find(c => c && Number(c.Type ?? c.type) === 4);
    if (deathChallenge && deathChallenge.Progress !== undefined) {
      return deathChallenge.Progress;
    }
  }
  return 0;
}

function renderRelics(relicsMap) {
  const container = $('relics-list');
  const emptyView = $('relics-empty-view');
  if (!container) return;

  const entries = Object.entries(relicsMap);
  const count = entries.length;

  if ($('relics-count-badge')) $('relics-count-badge').textContent = count;
  if ($('relics-header-count')) $('relics-header-count').textContent = `${count} Relic${count === 1 ? '' : 's'}`;

  if (count === 0) {
    container.innerHTML = '';
    if (emptyView) emptyView.hidden = false;
    return;
  }

  if (emptyView) emptyView.hidden = true;

  container.innerHTML = entries.map(([idKey, relic]) => {
    // Resolve candidates: e.g. "Relic_900", "900", "Relic_GoldenShield"
    const rawVal = (typeof relic === 'object' && relic !== null)
      ? (relic.RelicSequentialId ?? relic.RelicId ?? relic.Id ?? relic.id ?? idKey)
      : (relic ?? idKey);
    
    const strVal = String(rawVal).trim();
    const numId = strVal.replace(/^Relic_/i, '');
    
    const candidates = [
      `Relic_${numId}`,
      numId,
      strVal,
      `Relic_${strVal}`
    ];

    let dbEntry = null;
    if (state.database && state.database.relics) {
      for (const key of candidates) {
        if (state.database.relics[key]) {
          dbEntry = state.database.relics[key];
          break;
        }
      }
    }

    const name = dbEntry?.name || 'Unknown Relic';
    const description = dbEntry?.description || `${numId} is not in the database`;
    const rarity = (dbEntry?.rarity || 'common').toLowerCase();
    return `
      <div class="relic-card rarity-${rarity}" title="${escapeHtml(name)} — ${escapeHtml(description)}">
        <div class="relic-info">
          <div class="relic-header-line">
            <span class="relic-name">${escapeHtml(name)}</span>
            ${dbEntry?.rarity ? `<span class="relic-rarity-badge rarity-${rarity}">${escapeHtml(dbEntry.rarity)}</span>` : ''}
          </div>
          <div class="relic-desc">${escapeHtml(description)}</div>
        </div>
      </div>
    `;
  }).join('');
}

function renderHeroes(heroesMap) {
  const container = $('party-list');
  if (!container) return;

  const heroList = Array.isArray(heroesMap) ? heroesMap : Object.values(heroesMap);
  if ($('party-count')) $('party-count').textContent = heroList.length;

  if (heroList.length === 0) {
    container.innerHTML = `<div class="empty-subtext">No heroes currently in party</div>`;
    return;
  }

  container.innerHTML = heroList.map(hero => {
    const rawHeroId = hero.HeroId || hero.Id;
    const dbHero = state.database.heroes?.[rawHeroId] || {};
    const name = hero.Name || dbHero.name || rawHeroId || 'Hero';
    const hp = hero.CurrentHp !== undefined ? hero.CurrentHp : 100;
    const maxHp = hero.MaxHp || 100;
    const level = hero.Level || 1;
    const hpPercent = Math.min(100, Math.max(0, Math.round((hp / maxHp) * 100)));

    return `
      <div class="hero-card">
        <div class="hero-header">
          <span class="hero-name">${escapeHtml(name)}</span>
          <span class="hero-level">Lvl ${level}</span>
        </div>
        <div class="hp-bar-bg">
          <div class="hp-bar-fill" style="width: ${hpPercent}%;"></div>
        </div>
        <div class="hp-text">${hp} / ${maxHp} HP</div>
      </div>
    `;
  }).join('');
}

function formatRelicName(idStr) {
  if (!idStr) return 'Relic';
  return String(idStr)
    .replace(/^Relic_/i, '')
    .replace(/([A-Z])/g, ' $1')
    .trim();
}

function escapeHtml(str) {
  if (!str) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

document.addEventListener('DOMContentLoaded', initOverlay);
