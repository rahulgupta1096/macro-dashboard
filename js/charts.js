// ─── Chart Manager ───────────────────────────────────────────────────────────
class ChartManager {
  constructor() {
    this.chart       = null;
    this.activeSymbol = null;
    this.activeRange  = CONFIG.defaultChartRange;
  }

  // ── Initialise Chart.js instance ─────────────────────────────────────────
  init() {
    Chart.defaults.color          = '#4e6480';
    Chart.defaults.font.family    = "'Menlo','Consolas','Courier New',monospace";
    Chart.defaults.font.size      = 11;

    const ctx = document.getElementById('priceChart').getContext('2d');
    this.chart = new Chart(ctx, {
      type: 'line',
      data: {
        labels:   [],
        datasets: [
          {
            label:                  'Price',
            data:                   [],
            borderColor:            '#3b82f6',
            backgroundColor:        'rgba(59,130,246,.06)',
            borderWidth:            1.5,
            fill:                   true,
            tension:                0.1,
            pointRadius:            0,
            pointHoverRadius:       4,
            pointHoverBackgroundColor: '#3b82f6',
            pointHoverBorderColor:  '#fff',
            pointHoverBorderWidth:  1,
          },
        ],
      },
      options: {
        responsive:          true,
        maintainAspectRatio: false,
        animation:           { duration: 300 },
        interaction: { mode: 'index', intersect: false },
        plugins: {
          legend: { display: false },
          tooltip: {
            backgroundColor:  '#0d1525',
            borderColor:      '#1c2e4a',
            borderWidth:      1,
            titleColor:       '#8aa0bc',
            bodyColor:        '#dde6f0',
            padding:          10,
            caretSize:        5,
            callbacks: {
              title: (items) => items[0].label,
              label: (item)  => {
                const v = item.parsed.y;
                return '  ' + this._fmtPrice(v, this._activeCurrency);
              },
              afterLabel: (item) => {
                if (!this._startPrice) return '';
                const ret = (item.parsed.y / this._startPrice - 1) * 100;
                return '  ' + (ret >= 0 ? '+' : '') + ret.toFixed(2) + '%';
              },
            },
          },
        },
        scales: {
          x: {
            grid:   { color: 'rgba(28,46,74,.4)', drawTicks: false },
            border: { color: 'transparent' },
            ticks:  { maxTicksLimit: 7, maxRotation: 0, color: '#4e6480' },
          },
          y: {
            position: 'right',
            grid:   { color: 'rgba(28,46,74,.4)', drawTicks: false },
            border: { color: 'transparent' },
            ticks:  {
              color: '#4e6480',
              callback: (v) => this._fmtPrice(v, this._activeCurrency, true),
            },
          },
        },
      },
    });
  }

  // ── Load and render a chart ───────────────────────────────────────────────
  async loadChart(symbol, range) {
    this.activeSymbol   = symbol;
    this.activeRange    = range ?? this.activeRange;

    // Show loader, hide placeholder
    document.getElementById('chartPlaceholder').style.display = 'none';
    document.getElementById('chartLoader').style.display      = 'flex';

    try {
      const data = await api.fetchChart(symbol, this.activeRange);
      this._renderChart(data);
      this._renderStats(data);
    } catch (err) {
      console.error('[Charts]', err);
      dashboard?.toast(`Chart error: ${err.message}`);
    } finally {
      document.getElementById('chartLoader').style.display = 'none';
    }
  }

  // ── Build Chart.js dataset from processed data ────────────────────────────
  _renderChart(data) {
    const { pts, isYield, currency } = data;
    this._activeCurrency = isYield ? '%' : currency;
    this._startPrice     = pts[0]?.close;

    const labels = pts.map(p => this._fmtDate(p.date, this.activeRange));
    const prices = pts.map(p => p.close);

    const isPos = prices[prices.length - 1] >= prices[0];
    const lineColor = isPos ? '#22c55e' : '#f43f5e';
    const fillColor = isPos ? 'rgba(34,197,94,.05)' : 'rgba(244,63,94,.05)';

    this.chart.data.labels                                    = labels;
    this.chart.data.datasets[0].data                          = prices;
    this.chart.data.datasets[0].borderColor                   = lineColor;
    this.chart.data.datasets[0].backgroundColor               = fillColor;
    this.chart.data.datasets[0].pointHoverBackgroundColor     = lineColor;

    this.chart.options.scales.y.ticks.callback = (v) =>
      this._fmtPrice(v, this._activeCurrency, true);
    this.chart.options.plugins.tooltip.callbacks.label = (item) =>
      '  ' + this._fmtPrice(item.parsed.y, this._activeCurrency);

    this.chart.update('active');

    // Header
    const cfg = CONFIG.assets.find(a => a.symbol === data.symbol);
    document.getElementById('chartTitle').textContent = cfg?.name ?? data.symbol;
    document.getElementById('chartMeta').textContent  =
      `${data.symbol}  ·  ${data.exchange}  ·  ${data.currency}`;
  }

  // ── Stats row below chart ──────────────────────────────────────────────────
  _renderStats(data) {
    const row = document.getElementById('chartStatsRow');
    const sfx = data.isYield ? '' : '';

    const stats = [
      { label: 'Price',    value: this._fmtPrice(data.price, data.isYield ? '%' : data.currency) },
      { label: 'Daily',    value: this._fmtRet(data.dailyRet), cls: this._cls(data.dailyRet) },
      { label: 'MTD',      value: this._fmtRet(data.mtdRet),   cls: this._cls(data.mtdRet)   },
      { label: 'YTD',      value: this._fmtRet(data.ytdRet),   cls: this._cls(data.ytdRet)   },
      { label: 'RVol 30D', value: data.realVol ? data.realVol.toFixed(1) + '%' : '—', cls: '' },
      { label: 'Max DD',   value: data.maxDD   ? '-' + data.maxDD.toFixed(1) + '%' : '—',
                           cls: data.maxDD ? 'negative' : '' },
      { label: 'Sharpe',   value: data.sharpe  ?? '—', cls: '' },
      { label: '52W H',    value: data.h52  ? this._fmtNum(data.h52)  : '—', cls: '' },
      { label: '52W L',    value: data.l52  ? this._fmtNum(data.l52)  : '—', cls: '' },
    ];

    row.innerHTML = stats.map(s => `
      <div class="cstat">
        <span class="cstat-label">${s.label}</span>
        <span class="cstat-value ${s.cls || ''}">${s.value}</span>
      </div>
    `).join('');
  }

  // ── Helpers ────────────────────────────────────────────────────────────────
  _fmtDate(date, range) {
    if (range === '5d') {
      return date.toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
    }
    if (['1mo', '3mo'].includes(range)) {
      return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
    }
    return date.toLocaleDateString('en-US', { year: '2-digit', month: 'short', day: 'numeric' });
  }

  _fmtPrice(v, currency, compact = false) {
    if (v == null || !isFinite(v)) return '—';
    if (currency === '%') return v.toFixed(2) + '%';
    const sym = { USD: '$', EUR: '€', GBP: '£', JPY: '¥' }[currency] || '';
    return sym + this._fmtNum(v, compact);
  }

  _fmtNum(v, compact = false) {
    if (v == null) return '—';
    const abs = Math.abs(v);
    if (compact && abs >= 1_000_000) return (v / 1_000_000).toFixed(2) + 'M';
    if (compact && abs >= 1_000)     return (v / 1_000).toFixed(2) + 'K';
    if (abs >= 10000)  return v.toLocaleString('en-US', { maximumFractionDigits: 0 });
    if (abs >= 1000)   return v.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    if (abs >= 100)    return v.toFixed(2);
    if (abs >= 1)      return v.toFixed(4);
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

const chartMgr = new ChartManager();
