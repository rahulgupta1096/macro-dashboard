// ─── Dashboard ───────────────────────────────────────────────────────────────
class Dashboard {
  constructor() {
    this.data         = new Map();   // symbol -> processed data
    this.category     = 'All';
    this.sortKey      = 'daily';
    this.sortDir      = -1;          // -1 = desc, 1 = asc
    this._refreshTimer  = null;
    this._countdownTimer = null;
    this._nextRefresh   = 0;
  }

  // ── Boot ──────────────────────────────────────────────────────────────────
  async init() {
    chartMgr.init();
    await this._loadAll();
    this._startAutoRefresh();
  }

  // ── Load all assets ───────────────────────────────────────────────────────
  async _loadAll() {
    document.getElementById('overlay').style.display = 'flex';

    const { results, errors } = await api.fetchAll(CONFIG.assets, {
      onProgress: (done, total) => {
        document.getElementById('overlayProgress').textContent =
          `${done} / ${total} assets`;
      },
      onAsset: (symbol, data) => {
        if (data) {
          this.data.set(symbol, data);
          this._updateHeroCard(symbol, data);
          this._upsertTableRow(symbol, data);
          this._updateHeatmap(symbol, data);
        }
      },
    });

    document.getElementById('overlay').style.display = 'none';

    // First-time full render (fills in any gaps)
    this._renderHeroCards();
    this._renderTable();
    this._renderHeatmap();
    this._updateMeta();

    if (errors.size) this.toast(`${errors.size} asset(s) failed to load`);

    // Auto-load default chart
    const defaultSym = CONFIG.heroSymbols[0];
    if (this.data.has(defaultSym)) {
      this._selectAsset(defaultSym);
    }
  }

  // ── Manual refresh ────────────────────────────────────────────────────────
  async refresh() {
    const btn = document.getElementById('refreshBtn');
    btn.disabled = true;
    btn.textContent = '⟳ Loading…';
    api.clearCache();
    await this._loadAll();
    this._resetCountdown();
    btn.disabled = false;
    btn.textContent = '⟳ Refresh';
  }

  // ── Auto-refresh with countdown ───────────────────────────────────────────
  _startAutoRefresh() {
    clearInterval(this._refreshTimer);
    clearInterval(this._countdownTimer);

    this._nextRefresh = Date.now() + CONFIG.refreshInterval;

    this._refreshTimer = setInterval(() => {
      api.clearCache();
      this._loadAll();
      this._resetCountdown();
    }, CONFIG.refreshInterval);

    this._countdownTimer = setInterval(() => {
      const secs = Math.max(0, Math.ceil((this._nextRefresh - Date.now()) / 1000));
      document.getElementById('countdown').textContent = `(${secs}s)`;
    }, 1000);
  }

  _resetCountdown() {
    this._nextRefresh = Date.now() + CONFIG.refreshInterval;
  }

  // ── Hero Cards ────────────────────────────────────────────────────────────
  _renderHeroCards() {
    const grid = document.getElementById('heroGrid');
    grid.innerHTML = CONFIG.heroSymbols.map(sym => {
      const d = this.data.get(sym);
      return d ? this._heroCardHTML(d) : this._heroCardSkeleton(sym);
    }).join('');
  }

  _updateHeroCard(symbol, data) {
    const el = document.querySelector(`.hero-card[data-sym="${symbol}"]`);
    if (el) {
      el.outerHTML = this._heroCardHTML(data);
    }
    // else: grid not rendered yet, will be done in _renderHeroCards
  }

  _heroCardHTML(d) {
    const daily = d.dailyRet;
    const sign  = daily != null ? (daily >= 0 ? '+' : '') : '';
    const cls   = daily != null ? (daily >= 0 ? 'positive' : 'negative') : '';
    const arrow = daily != null ? (daily >= 0 ? '▲' : '▼') : '';
    const isActive = chartMgr.activeSymbol === d.symbol;

    return `
      <div class="hero-card ${cls} ${isActive ? 'selected' : ''}"
           data-sym="${d.symbol}"
           onclick="dashboard._selectAsset('${d.symbol}')">
        <div class="hero-name">${d.name}</div>
        <div class="hero-symbol">${d.symbol}</div>
        <div class="hero-price">${this._fmtPrice(d)}</div>
        <div class="hero-daily ${cls}">${arrow} ${sign}${daily != null ? daily.toFixed(2) : '—'}%</div>
        <div class="hero-subs">
          <span class="hero-sub">MTD <span class="${this._cls(d.mtdRet)}">${this._fmtRet(d.mtdRet)}</span></span>
          <span class="hero-sub">YTD <span class="${this._cls(d.ytdRet)}">${this._fmtRet(d.ytdRet)}</span></span>
        </div>
      </div>`;
  }

  _heroCardSkeleton(sym) {
    const cfg = CONFIG.assets.find(a => a.symbol === sym);
    return `
      <div class="hero-card skeleton" data-sym="${sym}">
        <div class="hero-name">${cfg?.name ?? sym}</div>
        <div class="hero-symbol">${sym}</div>
        <div class="hero-price">—</div>
        <div class="hero-daily">—</div>
      </div>`;
  }

  // ── Asset Table ───────────────────────────────────────────────────────────
  _renderTable() {
    const tbody = document.getElementById('tableBody');
    const assets = CONFIG.assets.filter(a =>
      this.category === 'All' || a.category === this.category
    );

    // Group by category
    const groups = {};
    for (const a of assets) {
      (groups[a.category] ??= []).push(a);
    }

    let html = '';
    for (const [cat, items] of Object.entries(groups)) {
      const color = CONFIG.categoryColors[cat] ?? '#4e6480';

      // Sort items within category
      const sorted = [...items].sort((a, b) => {
        const da = this.data.get(a.symbol);
        const db = this.data.get(b.symbol);
        const va = da?.[this._sortField()] ?? -Infinity;
        const vb = db?.[this._sortField()] ?? -Infinity;
        return (vb - va) * this.sortDir;  // sortDir -1 = desc
      });

      html += `
        <tr class="cat-row">
          <td colspan="8">
            <span class="cat-label">
              <span class="cat-dot" style="background:${color}"></span>
              ${cat}
            </span>
          </td>
        </tr>`;

      for (const item of sorted) {
        const d = this.data.get(item.symbol);
        html += this._rowHTML(item, d);
      }
    }

    tbody.innerHTML = html || '<tr><td colspan="8" class="table-loading">No data</td></tr>';
  }

  // Partial update – replace a single row if it already exists
  _upsertTableRow(symbol, data) {
    const existing = document.querySelector(`tr.asset-row[data-sym="${symbol}"]`);
    const cfg = CONFIG.assets.find(a => a.symbol === symbol);
    if (existing && cfg) {
      existing.outerHTML = this._rowHTML(cfg, data);
    }
  }

  _rowHTML(cfg, d) {
    const isActive = chartMgr.activeSymbol === cfg.symbol;
    const has = !!d;

    const price = has ? this._fmtPrice(d) : '<span class="loading-dots"></span>';
    const daily = has ? this._retCell(d.dailyRet) : '<span class="loading-dots"></span>';
    const mtd   = has ? this._retCell(d.mtdRet)   : '<span class="loading-dots"></span>';
    const ytd   = has ? this._retCell(d.ytdRet)   : '<span class="loading-dots"></span>';
    const rvol  = has && d.realVol ? d.realVol.toFixed(1) + '%' : '—';
    const range52 = has && d.h52 && d.l52 ? this._rangeBar(d) : '—';

    return `
      <tr class="asset-row ${isActive ? 'selected' : ''}" data-sym="${cfg.symbol}"
          onclick="dashboard._selectAsset('${cfg.symbol}')">
        <td class="col-name">
          <div class="asset-info">
            <span class="asset-name">${d?.name ?? cfg.name}</span>
            <span class="asset-sym">${cfg.symbol}</span>
          </div>
        </td>
        <td class="col-price">${price}</td>
        <td class="col-ret">${daily}</td>
        <td class="col-ret">${mtd}</td>
        <td class="col-ret">${ytd}</td>
        <td class="col-vol">${rvol}</td>
        <td class="col-range">${range52}</td>
        <td class="col-chart">
          <button class="chart-icon-btn"
            onclick="event.stopPropagation(); dashboard._selectAsset('${cfg.symbol}')">
            ▦
          </button>
        </td>
      </tr>`;
  }

  _rangeBar(d) {
    const pct = d.pct52.toFixed(1);
    return `
      <div class="range-wrap" title="52W: ${this._fmtNum(d.l52)} – ${this._fmtNum(d.h52)}">
        <div class="range-bar">
          <div class="range-fill" style="width:100%"></div>
          <div class="range-pin"  style="left:${pct}%"></div>
        </div>
        <div class="range-lbl">
          <span>${this._fmtNum(d.l52)}</span>
          <span>${this._fmtNum(d.h52)}</span>
        </div>
      </div>`;
  }

  _retCell(v) {
    if (v == null) return '<span style="color:#4e6480">—</span>';
    const cls  = v >= 0 ? 'positive' : 'negative';
    const sign = v >= 0 ? '+' : '';
    return `<span class="${cls}">${sign}${v.toFixed(2)}%</span>`;
  }

  // ── Heatmap ───────────────────────────────────────────────────────────────
  _renderHeatmap() {
    const grid = document.getElementById('heatmapGrid');
    const cells = CONFIG.assets
      .map(a => ({ cfg: a, d: this.data.get(a.symbol) }))
      .filter(({ d }) => d?.ytdRet != null);

    if (!cells.length) { grid.innerHTML = ''; return; }

    // Colour mapping: -20% → red, 0 → neutral grey, +20% → green
    const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
    const lerp  = (a, b, t)   => a + (b - a) * t;

    grid.innerHTML = cells.map(({ cfg, d }) => {
      const ret = d.ytdRet;
      const t   = clamp((ret + 25) / 50, 0, 1);  // -25%=0  +25%=1
      const r   = Math.round(lerp(244, 34,  t));
      const g   = Math.round(lerp(63,  197, t));
      const b   = Math.round(lerp(94,  94,  t));
      const bg  = `rgba(${r},${g},${b},0.55)`;
      const sign = ret >= 0 ? '+' : '';

      return `
        <div class="hmap-cell" style="background:${bg}"
             title="${cfg.name}: ${sign}${ret.toFixed(2)}%"
             onclick="dashboard._selectAsset('${cfg.symbol}')">
          <span class="hmap-name">${cfg.name.split(' ')[0]}</span>
          <span class="hmap-ret">${sign}${ret.toFixed(1)}%</span>
        </div>`;
    }).join('');
  }

  _updateHeatmap(symbol, data) {
    // Full re-render is cheap, just redo it
    this._renderHeatmap();
  }

  // ── Select asset for chart ────────────────────────────────────────────────
  _selectAsset(symbol) {
    // Highlight table row
    document.querySelectorAll('tr.asset-row').forEach(r =>
      r.classList.toggle('selected', r.dataset.sym === symbol));

    // Highlight hero card
    document.querySelectorAll('.hero-card').forEach(c =>
      c.classList.toggle('selected', c.dataset.sym === symbol));

    chartMgr.loadChart(symbol, chartMgr.activeRange);
  }

  // ── Category filter ───────────────────────────────────────────────────────
  setCategory(btn) {
    this.category = btn.dataset.cat;
    document.querySelectorAll('.filter-bar .tab').forEach(t =>
      t.classList.toggle('active', t === btn));
    this._renderTable();
  }

  // ── Sort ──────────────────────────────────────────────────────────────────
  sortBy(th) {
    const key = th.dataset.sort;
    if (this.sortKey === key) {
      this.sortDir *= -1;
    } else {
      this.sortKey = key;
      this.sortDir = -1;
    }
    document.querySelectorAll('th.sortable').forEach(t => t.classList.remove('sort-active'));
    th.classList.add('sort-active');
    th.textContent = ({
      daily: 'Daily',
      mtd:   'MTD',
      ytd:   'YTD',
    }[key] ?? key) + (this.sortDir === -1 ? ' ▾' : ' ▴');
    this._renderTable();
  }

  _sortField() {
    return { daily: 'dailyRet', mtd: 'mtdRet', ytd: 'ytdRet' }[this.sortKey] ?? 'dailyRet';
  }

  // ── Chart range button ────────────────────────────────────────────────────
  setRange(btn) {
    document.querySelectorAll('.range-btn').forEach(b => b.classList.remove('active'));
    btn.classList.add('active');
    if (chartMgr.activeSymbol) {
      chartMgr.loadChart(chartMgr.activeSymbol, btn.dataset.range);
    }
  }

  // ── Meta / header ─────────────────────────────────────────────────────────
  _updateMeta() {
    document.getElementById('lastUpdated').textContent =
      new Date().toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', second: '2-digit' });

    const sp = this.data.get('^GSPC');
    const dot  = document.getElementById('statusDot');
    const txt  = document.getElementById('statusText');

    const state = sp?.marketState ?? 'UNKNOWN';
    const map   = {
      REGULAR: ['open',   'US Market Open'],
      POST:    ['post',   'After Hours'],
      PRE:     ['pre',    'Pre-Market'],
      CLOSED:  ['closed', 'US Market Closed'],
    };
    const [cls, label] = map[state] ?? ['closed', state];
    dot.className  = `status-dot ${cls}`;
    txt.textContent = label;
  }

  // ── Toast ─────────────────────────────────────────────────────────────────
  toast(msg, ms = 3500) {
    const el = document.getElementById('toast');
    document.getElementById('toastMsg').textContent = msg;
    el.classList.add('show');
    setTimeout(() => el.classList.remove('show'), ms);
  }

  // ── Formatting helpers ────────────────────────────────────────────────────
  _fmtPrice(d) {
    const v = d.price;
    if (v == null || !isFinite(v)) return '—';
    if (d.isYield) return v.toFixed(3) + '%';
    const sym = { USD: '$', EUR: '€', GBP: '£', JPY: '¥' }[d.currency] || '';
    // For indices (symbol starts with ^) don't prefix $
    const prefix = (d.symbol.startsWith('^') || d.symbol.endsWith('=X') || d.symbol === 'DX-Y.NYB')
      ? '' : sym;
    return prefix + this._fmtNum(v);
  }

  _fmtNum(v) {
    if (v == null || !isFinite(v)) return '—';
    const abs = Math.abs(v);
    if (abs >= 10000) return v.toLocaleString('en-US', { maximumFractionDigits: 0 });
    if (abs >= 1000)  return v.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    if (abs >= 100)   return v.toFixed(2);
    if (abs >= 1)     return v.toFixed(4);
    return v.toFixed(6);
  }

  _fmtRet(v) {
    if (v == null) return '—';
    return (v >= 0 ? '+' : '') + v.toFixed(2) + '%';
  }

  _cls(v) {
    if (v == null) return '';
    return v >= 0 ? 'positive' : 'negative';
  }
}

// ── Boot ─────────────────────────────────────────────────────────────────────
const dashboard = new Dashboard();
document.addEventListener('DOMContentLoaded', () => dashboard.init());
