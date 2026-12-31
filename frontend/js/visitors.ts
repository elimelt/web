import '../css/live.css';
import '../css/components/visitors.css';
import '../css/components/visitor-map.css';
import { getVisitors, getVisitorsAnalytics, getWsVisitors, isApiAvailable, hideOfflineSection } from './api.js';
import { BASE_URL, PAGE_SIZE, RECONNECT } from './config.js';
import { createVisitorMap } from './visitor-maplibre.js';
import { toTimestampMs, debounce, getHumanReadableDateTimeString, visitorLabel } from './utils.js';

let visitorsInitialized = false;

let allVisitorEvents = [];

let activityMap = new Map();

const filterState = {
  time: '30d',
  search: '',
  searchInvert: false
};

const paginationState = {
  isLoadingMore: false,
  hasMoreEvents: true,
  nextBefore: null,
  totalEvents: null
};

const DEDUP_BUCKET_MS = 60 * 60 * 1000;

async function initVisitors() {
  if (visitorsInitialized) return;
  visitorsInitialized = true;

  const statsEl = (document.getElementById("visitor-stats") as HTMLDivElement);
  const analyticsEl = document.getElementById("visitor-analytics");
  const listEl = document.getElementById("visitor-list");
  const recentTitleEl = document.getElementById("recent-visitors-title");
  const recentListEl = document.getElementById("recent-visitor-list");
  const filterTimeEl = (document.getElementById("visitor-filter-time") as HTMLSelectElement);
  const filterSearchEl = (document.getElementById("visitor-filter-search") as HTMLInputElement);
  const filterStatsEl = (document.getElementById("visitor-filter-stats") as HTMLDivElement);
  const modalOverlay = (document.getElementById("visitor-modal-overlay") as HTMLDivElement);
  const modalTitle = document.getElementById("visitor-modal-title");
  const modalContent = (document.getElementById("visitor-modal-content") as HTMLDivElement);
  const modalClose = document.getElementById("visitor-modal-close");
  const visitorMap = createVisitorMap(showActivityModal);
  const section = document.getElementById('visitors');
  document.querySelectorAll<HTMLButtonElement>('[data-visitor-view]').forEach(button => {
    button.addEventListener('click', () => {
      section.dataset.view = button.dataset.visitorView;
      document.querySelectorAll<HTMLButtonElement>('[data-visitor-view]').forEach(other => {
        other.setAttribute('aria-pressed', String(other === button));
      });
    });
  });
  const windowStatus = document.getElementById('visitor-window-status');
  let windowRequest = null;

  async function loadTimeWindow() {
    windowRequest?.abort();
    const request = new AbortController();
    windowRequest = request;
    const durations = { '1h': 3600000, '24h': 86400000, '7d': 604800000, '30d': 2592000000 };
    const cutoff = Date.now() - (durations[filterState.time] || Infinity);
    const label = filterTimeEl.selectedOptions[0].textContent;
    windowStatus.textContent = `Loading ${label.toLowerCase()}…`;
    applyFilters();
    let before = null;
    try {
      while (!request.signal.aborted) {
        const { events, nextBefore } = await fetchPresenceEvents(before, request.signal);
        if (request.signal.aborted) return;
        allVisitorEvents = dedupeVisitorEvents([...allVisitorEvents, ...events]);
        buildActivityMap(allVisitorEvents);
        applyFilters();
        const oldest = events.length ? toTimestampMs(events[events.length - 1].timestamp) : null;
        if (!events.length || !nextBefore || nextBefore === before || (oldest != null && oldest <= cutoff)) break;
        before = nextBefore;
      }
      if (!request.signal.aborted) windowStatus.textContent = `${label} | All available visits in this window loaded`;
    } catch (error) {
      if (!request.signal.aborted) windowStatus.textContent = 'Could not finish loading this window. Showing partial results; select a window to retry.';
    }
  }

  if (!statsEl || !listEl) {
    visitorsInitialized = false;
    return;
  }

  if (!(await isApiAvailable())) {
    hideOfflineSection('visitors', 'nav:visitors');
    return;
  }

  let reconnectTimer = null;
  let currentWs = null;
  let retries = 0;
  let stopped = false;

  function normalizeVisitors(data) {
    if (!data) return [];
    let visitors = [];
    if (Array.isArray(data)) {
      visitors = data;
    } else if (Array.isArray(data.visitors)) {
      visitors = data.visitors;
    } else if (Array.isArray(data.active_visitors)) {
      visitors = data.active_visitors;
    } else if (data.visitors && typeof data.visitors === "object") {
      visitors = Object.values(data.visitors);
    } else if (Array.isArray(data.recent_visits)) {
      visitors = data.recent_visits;
    }
    const seen = new Set();
    return visitors.filter((v) => {
      const id = v?.id;
      if (!id || seen.has(id)) return false;
      seen.add(id);
      return true;
    });
  }

  function formatVisitor(visitor) {
    if (!visitor || typeof visitor !== "object") return "Unknown visitor";
    const id = visitor.id || "unknown";
    const city = visitor.location?.city || visitor.city;
    const country = visitor.location?.country || visitor.country;
    const ua = visitor.userAgent || visitor.ua;
    const parts = [];
    parts.push(visitorLabel(id));
    if (city || country) {
      parts.push(`— ${[city, country].filter(Boolean).join(", ")}`);
    }
    if (ua) {
      parts.push(`(${ua.split(" ").slice(0, 6).join(" ")}…)`);
    }
    return parts.join(" ");
  }

  function formatRecentVisit(visit) {
    if (!visit || typeof visit !== "object") return "Unknown visitor";
    const base = formatVisitor(visit);
    const ts = visit.timestamp || visit.connected_at;
    if (!ts) return base;
    const d = new Date(ts);
    if (isNaN(d.getTime())) return base;
    const when = d.toLocaleString(undefined, {
      month: "short",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit"
    });
    return `${base} — ${when}`;
  }

  function getVisitorId(visit) {
    if (!visit || typeof visit !== "object") return null;
    return visit.id || null;
  }

  function getEventDedupKey(event) {
    const id = getVisitorId(event) || "unknown";
    const tsMs = toTimestampMs(event?.timestamp ?? event?.connected_at);
    const bucket = tsMs == null ? "unknown" : Math.floor(tsMs / DEDUP_BUCKET_MS);
    const type = event.type || 'join';
    return `${id}:${bucket}:${type}`;
  }

  function dedupeVisitorEvents(events) {
    if (!Array.isArray(events) || events.length === 0) return [];
    const sorted = [...events].sort((a, b) => {
      const ta = toTimestampMs(a?.timestamp ?? a?.connected_at) ?? 0;
      const tb = toTimestampMs(b?.timestamp ?? b?.connected_at) ?? 0;
      return tb - ta;
    });
    const seen = new Set();
    const result = [];
    for (const event of sorted) {
      const key = getEventDedupKey(event);
      if (seen.has(key)) continue;
      seen.add(key);
      result.push(event);
    }
    return result;
  }

  function getEventSearchText(event) {
    const parts = [];
    const id = getVisitorId(event);
    if (id) parts.push(id, visitorLabel(id));

    const loc = event.location;
    if (loc) {
      if (loc.city) parts.push(loc.city);
      if (loc.region) parts.push(loc.region);
      if (loc.country) parts.push(loc.country);
    }
    if (event.city) parts.push(event.city);
    if (event.country) parts.push(event.country);

    return parts.join(' ').toLowerCase();
  }

  function filterEvents(events) {
    const now = Date.now();
    const timeRanges = {
      '1h': 60 * 60 * 1000,
      '24h': 24 * 60 * 60 * 1000,
      '7d': 7 * 24 * 60 * 60 * 1000,
      '30d': 30 * 24 * 60 * 60 * 1000,
      'all': Infinity
    };
    const timeLimit = timeRanges[filterState.time] || Infinity;
    const cutoff = now - timeLimit;

    let searchRegex = null;
    if (filterState.search) {
      try {
        searchRegex = new RegExp(filterState.search, 'i');
      } catch (e) {
        searchRegex = new RegExp(filterState.search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
      }
    }

    return events.filter(event => {
      const eventTime = toTimestampMs(event.timestamp || event.connected_at);
      if (eventTime && eventTime < cutoff) {
        return false;
      }

      if (searchRegex) {
        const searchText = getEventSearchText(event);
        const matches = searchRegex.test(searchText);
        if (filterState.searchInvert ? matches : !matches) {
          return false;
        }
      }

      return true;
    });
  }

  function buildActivityMap(events) {
    activityMap.clear();

    for (const event of events) {
      const id = getVisitorId(event);
      if (!id) continue;

      if (!activityMap.has(id)) {
        activityMap.set(id, {
          id,
          events: [],
          firstSeen: null,
          lastSeen: null,
          totalVisits: 0,
          location: event.location || { city: event.city, country: event.country },
          userAgent: event.userAgent || event.ua
        });
      }

      const activity = activityMap.get(id);
      const eventTime = toTimestampMs(event.timestamp || event.connected_at);

      activity.events.push({
        type: event.type || 'join',
        timestamp: eventTime,
        raw: event
      });

      if (event.type === 'join') {
        activity.totalVisits++;
      }

      if (eventTime) {
        if (!activity.firstSeen || eventTime < activity.firstSeen) {
          activity.firstSeen = eventTime;
        }
        if (!activity.lastSeen || eventTime > activity.lastSeen) {
          activity.lastSeen = eventTime;
        }
      }
    }

    for (const activity of activityMap.values()) {
      activity.events.sort((a, b) => (a.timestamp || 0) - (b.timestamp || 0));
    }
  }

  function formatTimestamp(ms) {
    if (!ms) return 'Unknown';
    return getHumanReadableDateTimeString(ms);
  }

  let analyticsCache = null;
  let analyticsFetchedAt = 0;
  const ANALYTICS_TTL_MS = 60 * 1000;

  async function getAnalyticsCached() {
    const now = Date.now();
    if (analyticsCache && (now - analyticsFetchedAt) < ANALYTICS_TTL_MS) {
      return analyticsCache;
    }
    const analytics = await getVisitorAnalytics();
    analyticsCache = analytics || null;
    analyticsFetchedAt = Date.now();
    return analyticsCache;
  }

  function formatDuration(seconds) {
    if (typeof seconds !== 'number' || !Number.isFinite(seconds) || seconds < 0) return '—';
    const s = Math.round(seconds);
    const h = Math.floor(s / 3600);
    const m = Math.floor((s % 3600) / 60);
    const rem = s % 60;
    if (h > 0) return `${h}h ${m}m`;
    if (m > 0) return `${m}m ${rem}s`;
    return `${rem}s`;
  }

  function showActivityModal(id) {
    const activity = activityMap.get(id);
    if (!activity) return;

    if (modalTitle) {
      modalTitle.textContent = `Activity for ${visitorLabel(id)}`;
    }

    if (modalContent) {
      modalContent.innerHTML = `
        <div class="visitor-modal-summary" id="visitor-analytics-summary">
          <div class="visitor-modal-stat" style="grid-column: 1 / -1;">
            <div class="visitor-modal-loading">Loading analytics…</div>
          </div>
        </div>
        <h4 class="visitor-modal-events-title">Event History</h4>
        <ul class="visitor-modal-events">
          ${activity.events.slice().reverse().map(event => `
            <li class="visitor-modal-event">
              <span class="visitor-modal-event-type ${event.type}">${event.type}</span>
              <span class="visitor-modal-event-time">${formatTimestamp(event.timestamp)}</span>
            </li>
          `).join('')}
        </ul>
      `;
    }

    if (modalOverlay) {
      modalOverlay.classList.add('active');
    }

    getAnalyticsCached()
      .then((analytics) => {
        const container = modalContent?.querySelector('#visitor-analytics-summary');
        if (!container) return;
        const perIp = (analytics?.visitors || []).find(v => v.id === id);
        if (!perIp) {
          container.innerHTML = `
            <div class="visitor-modal-stat" style="grid-column: 1 / -1;">
              <div class="visitor-modal-error">No analytics available for this visitor.</div>
            </div>
          `;
          return;
        }

        const totalTime = formatDuration(perIp.total_time_seconds);
        const avgSession = formatDuration(perIp.avg_session_duration_seconds);
        const recurring = perIp.is_recurring ? 'Yes' : 'No';
        const freq = perIp.visit_frequency_per_day != null ? String(perIp.visit_frequency_per_day) : '—';
        const city = perIp.location_city || 'Unknown';
        const country = perIp.location_country || 'Unknown';

        container.innerHTML = `
          <div class="visitor-modal-stat">
            <div class="visitor-modal-stat-label">Analytics Visits</div>
            <div class="visitor-modal-stat-value">${perIp.total_visits ?? '—'}</div>
          </div>
          <div class="visitor-modal-stat">
            <div class="visitor-modal-stat-label">Total Time</div>
            <div class="visitor-modal-stat-value">${totalTime}</div>
          </div>
          <div class="visitor-modal-stat">
            <div class="visitor-modal-stat-label">Avg Session</div>
            <div class="visitor-modal-stat-value">${avgSession}</div>
          </div>
          <div class="visitor-modal-stat">
            <div class="visitor-modal-stat-label">Recurring</div>
            <div class="visitor-modal-stat-value">${recurring}</div>
          </div>
          <div class="visitor-modal-stat">
            <div class="visitor-modal-stat-label">Visits/Day</div>
            <div class="visitor-modal-stat-value">${freq}</div>
          </div>
          <div class="visitor-modal-stat">
            <div class="visitor-modal-stat-label">Location</div>
            <div class="visitor-modal-stat-value">${city}, ${country}</div>
          </div>
        `;
      })
      .catch(() => {
        const container = modalContent?.querySelector('#visitor-analytics-summary');
        if (container) {
          container.innerHTML = `
            <div class="visitor-modal-stat" style="grid-column: 1 / -1;">
              <div class="visitor-modal-error">Failed to load analytics.</div>
            </div>
          `;
        }
      });
  }

  function closeModal() {
    if (modalOverlay) {
      modalOverlay.classList.remove('active');
    }
  }

  if (modalClose) {
    modalClose.addEventListener('click', closeModal);
  }
  if (modalOverlay) {
    modalOverlay.addEventListener('click', (e) => {
      if (e.target === modalOverlay) {
        closeModal();
      }
    });
  }
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      closeModal();
    }
  });

  function updateFilterStats() {
    if (!filterStatsEl) return;
    filterStatsEl.textContent = "";
  }

  function applyFilters() {
    const filtered = filterEvents(allVisitorEvents);
    renderRecentWithFilters(filtered);

    updateFilterStats();

  }

  if (filterTimeEl) {
    filterTimeEl.addEventListener('change', (e) => {
      filterState.time = (e.target as HTMLSelectElement).value;
      loadTimeWindow();
    });
  }

  if (filterSearchEl) {
    const handleSearchInput = debounce((e) => {
      let value = (e.target as HTMLSelectElement).value.trim();
      if (value.startsWith('!')) {
        filterState.searchInvert = true;
        value = value.slice(1);
      } else {
        filterState.searchInvert = false;
      }
      filterState.search = value;
      applyFilters();
    }, 150);
    filterSearchEl.addEventListener('input', handleSearchInput);
  }

  function createVisitorListItem(v) {
    const li = document.createElement("li");
    const id = getVisitorId(v);
    const eventType = v.type || 'join';
    const typeIndicator = eventType === 'join' ? '→' : '←';
    li.textContent = `${typeIndicator} ${formatRecentVisit(v)}`;
    li.dataset.visitorId = id;
    li.setAttribute('data-analytics', 'visitors.recent_item');
    if (id) {
      li.setAttribute('data-analytics-id', `visitor:${id}`);
      li.setAttribute('data-analytics-label', `Recent visitor ${visitorLabel(id)}`);
    }
    li.addEventListener('click', () => {
      if (id) {
        showActivityModal(id);
      }
    });
    return li;
  }

  function getLoadingIndicator() {
    let loader = recentListEl?.querySelector<HTMLElement>('.visitor-loader');
    if (!loader && recentListEl) {
      loader = document.createElement("li");
      loader.className = "visitor-loader";
      loader.textContent = "Loading more…";
      loader.style.opacity = "0.6";
      loader.style.textAlign = "center";
      loader.style.display = "none";
    }
    return loader;
  }

  function setLoading(loading) {
    paginationState.isLoadingMore = loading;
    const loader = getLoadingIndicator();
    if (loader) {
      loader.style.display = loading ? "block" : "none";
    }
  }

  function renderRecentWithFilters(visits, append = false) {
    visitorMap.update(visits || []);
    if (!recentListEl) return;

    if (!append) {
      recentListEl.innerHTML = "";
    }

    if (!Array.isArray(visits) || visits.length === 0) {
      if (!append) {
        const li = document.createElement("li");
        li.textContent = "No matching visitors.";
        li.style.opacity = "0.8";
        recentListEl.appendChild(li);
      }
      return;
    }

    const fragment = document.createDocumentFragment();
    visits.forEach((v) => {
      fragment.appendChild(createVisitorListItem(v));
    });
    recentListEl.appendChild(fragment);

    const existingLoader = recentListEl.querySelector<HTMLElement>('.visitor-loader');
    if (!existingLoader) {
      const loader = getLoadingIndicator();
      if (loader) {
        recentListEl.appendChild(loader);
      }
    }
  }

  function appendMoreEvents(events) {
    if (!recentListEl || !Array.isArray(events) || events.length === 0) return;

    const newEvents = events.map(v => ({
      ...v,
      type: v.type || 'join'
    }));
    allVisitorEvents = dedupeVisitorEvents([...allVisitorEvents, ...newEvents]);
    buildActivityMap(allVisitorEvents);

    const filtered = filterEvents(allVisitorEvents);
    renderRecentWithFilters(filtered);

    updateFilterStats();
  }

  function render(visitors, countOverride) {
    const count =
      typeof countOverride === "number" ? countOverride : visitors.length;
    statsEl.textContent = `${count} active ${count === 1 ? "visitor" : "visitors"
      }`;
    listEl.innerHTML = "";
    if (count === 0) {
      const li = document.createElement("li");
      li.textContent = "No active visitors right now.";
      li.style.opacity = "0.8";
      listEl.appendChild(li);
      return;
    }
    if (!visitors || visitors.length === 0) {
      const li = document.createElement("li");
      li.textContent = `${count} visitors active (details unavailable)`;
      listEl.appendChild(li);
      return;
    }
    visitors.forEach((v) => {
      const li = document.createElement("li");
      li.textContent = formatVisitor(v);
      listEl.appendChild(li);
    });
  }

  function renderRecent(recentVisits) {
    if (!recentListEl) return;
    if (recentTitleEl) {
      recentTitleEl.textContent = "Recent visitors";
    }

    const eventsWithType = (recentVisits || []).map(v => ({
      ...v,
      type: v.type || 'join'
    }));
    allVisitorEvents = dedupeVisitorEvents([...allVisitorEvents, ...eventsWithType]);
    buildActivityMap(allVisitorEvents);

    const filtered = filterEvents(allVisitorEvents);
    renderRecentWithFilters(filtered);

    updateFilterStats();
  }

  async function getVisitorAnalytics() {
    const analytics = await getVisitorsAnalytics();

    return analytics;
  }

  function renderVisitorAnalytics(analytics) {
    if (!analyticsEl) return;
    analyticsEl.innerHTML = `
      <h2>Visitor Analytics</h2>
      <table>
        <thead>
          <tr>
            <th>Visitor</th>
            <th>Total Visits</th>
            <th>Total Time</th>
          </tr>
        </thead>
        <tbody>
          ${analytics.visitors.map(visitor => `
            <tr>
              <td>${visitorLabel(visitor.id)}</td>
              <td>${visitor.total_visits}</td>
              <td>${visitor.total_time_seconds}</td>
            </tr>
          `).join('')}
        </tbody>
      </table>
    `;
  }

  async function fetchPresenceEvents(before = null, signal?: AbortSignal) {
    const params = new URLSearchParams({
      topic: "visitor_updates",
      limit: '500',
    });
    if (before) {
      params.set("before", before);
    }

    try {
      const res = await fetch(`${BASE_URL}/events?${params}`, { signal });
      if (!res.ok) throw new Error(`Visitor history returned ${res.status}`);
      const body = await res.json();

      const events = (body.events || []).map((e) => ({
        ...e,
        type: e.type,
        id: e.payload?.visitor?.id || e.payload?.id || e.visitor?.id,
        timestamp: e.timestamp || e.payload?.visitor?.connected_at,
        location: e.payload?.visitor?.location || e.visitor?.location || e.location,
        userAgent: e.payload?.visitor?.userAgent || e.visitor?.userAgent || e.userAgent || e.ua,
      }));

      const sortedEvents = events.sort((a, b) => {
        const ta = toTimestampMs(a.timestamp) || 0;
        const tb = toTimestampMs(b.timestamp) || 0;
        return tb - ta;
      });

      const total =
        typeof body.total === 'number' ? body.total
          : typeof body.total_count === 'number' ? body.total_count
            : typeof body.count === 'number' ? body.count
              : typeof body.events_total === 'number' ? body.events_total
                : null;

      return { events: sortedEvents, nextBefore: body.next_before || null, total };
    } catch (err) {
      console.error("Failed to fetch presence events:", err);
      throw err;
    }
  }

  async function fetchMoreEvents() {
    if (paginationState.isLoadingMore || !paginationState.hasMoreEvents) return false;

    setLoading(true);

    try {
      const { events, nextBefore, total } = await fetchPresenceEvents(paginationState.nextBefore);

      if (total != null) {
        paginationState.totalEvents = total;
      }

      if (events.length === 0) {
        paginationState.hasMoreEvents = false;
        return false;
      }

      paginationState.nextBefore = nextBefore;
      paginationState.hasMoreEvents = Boolean(nextBefore);

      const existingKeys = new Set(allVisitorEvents.map(getEventDedupKey));
      const newEvents = events.filter(e => !existingKeys.has(getEventDedupKey(e)));

      if (newEvents.length > 0) {
        appendMoreEvents(newEvents);
      }

      return true;
    } catch (err) {
      console.error("Failed to fetch more events:", err);
      return false;
    } finally {
      setLoading(false);
    }
  }

  function handleRecentListScroll() {
    if (!recentListEl) return;

    const { scrollTop, scrollHeight, clientHeight } = recentListEl;
    const nearBottom = scrollHeight - scrollTop - clientHeight < 50;

    if (nearBottom && !paginationState.isLoadingMore && paginationState.hasMoreEvents) {
      fetchMoreEvents();
    }
  }

  function isScrollable() {
    if (!recentListEl) return true;
    return recentListEl.scrollHeight > recentListEl.clientHeight;
  }

  async function ensureScrollable() {
    if (section?.dataset.view !== 'list') return;
    while (!isScrollable() && paginationState.hasMoreEvents && !paginationState.isLoadingMore) {
      const fetched = await fetchMoreEvents();
      if (!fetched) break;
    }
  }

  async function refreshVisitors() {
    try {
      const data = await getVisitors();
      const activeVisitors = normalizeVisitors(data);
      const activeCount =
        typeof data?.active_count === "number"
          ? data.active_count
          : activeVisitors.length;
      render(activeVisitors, activeCount);

      const recentVisits = Array.isArray(data?.recent_visits) ? data.recent_visits : [];

      const sortedEvents = [...recentVisits].sort((a, b) => {
        const ta = toTimestampMs(a.timestamp || a.connected_at) || 0;
        const tb = toTimestampMs(b.timestamp || b.connected_at) || 0;
        return tb - ta;
      });

      if (sortedEvents.length > 0) {
        const oldestEvent = sortedEvents[sortedEvents.length - 1];
        const oldestTimestamp = oldestEvent.timestamp || oldestEvent.connected_at;
        if (oldestTimestamp) {
          paginationState.nextBefore = oldestTimestamp;
          paginationState.hasMoreEvents = true;
        } else {
          paginationState.hasMoreEvents = false;
        }
      } else {
        paginationState.hasMoreEvents = false;
      }

      renderRecent(sortedEvents);

    } catch (err) {
      console.error("Failed to load visitors:", err);
      statsEl.textContent = "Failed to load visitors";
    }
  }

  function stopRetrying() {
    stopped = true;
    if (reconnectTimer) {
      clearTimeout(reconnectTimer);
      reconnectTimer = null;
    }
    if (currentWs) {
      currentWs.ws.onclose = null;
      currentWs.ws.onerror = null;
      currentWs.close();
      currentWs = null;
    }
    statsEl.textContent = "Connection failed — refresh page to retry";
  }

  function scheduleReconnect() {
    if (stopped) return;
    if (reconnectTimer) return;
    retries++;
    if (retries >= RECONNECT.maxRetries) {
      stopRetrying();
      return;
    }
    statsEl.textContent = `Disconnected — retry ${retries}/${RECONNECT.maxRetries}…`;
    reconnectTimer = setTimeout(initRealtime, RECONNECT.minDelay);
  }

  function initRealtime() {
    if (stopped) return;

    if (reconnectTimer) {
      clearTimeout(reconnectTimer);
      reconnectTimer = null;
    }

    if (currentWs) {
      currentWs.ws.onclose = null;
      currentWs.ws.onerror = null;
      currentWs.close();
      currentWs = null;
    }

    try {
      currentWs = getWsVisitors({
        onConnect: () => {
          if (stopped) return;
          retries = 0;
          statsEl.textContent = "Connected — updating…";
          refreshVisitors();
        },
        onVisitorJoin: () => {
          if (stopped) return;
          refreshVisitors();
        },
        onVisitorLeave: () => {
          if (stopped) return;
          refreshVisitors();
        },
        onUpdate: () => {
          if (stopped) return;
          refreshVisitors();
        },
        onError: () => {
          if (stopped) return;
          scheduleReconnect();
        },
        onDisconnect: () => {
          if (stopped) return;
          scheduleReconnect();
        },
      });
    } catch (e) {
      console.error("Failed to start realtime tracking:", e);
      scheduleReconnect();
    }
  }

  function cleanup() {
    windowRequest?.abort();
    stopRetrying();
  }

  window.addEventListener("beforeunload", cleanup);
  window.addEventListener("pagehide", cleanup);

  loadTimeWindow();
  refreshVisitors();
  initRealtime();
}



if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", initVisitors);
} else {
  initVisitors();
}
