// ─── Market API ──────────────────────────────────────────────────────────────
// Data from Yahoo Finance v8 chart endpoint.
// Attempts direct fetch first; falls back to a CORS proxy on failure.
class MarketAPI {
  constructor() {
    // cache: symbol_range -> { ts, data }
    this._cache = new Map();
    this._cacheTTL = 55 * 1000; // 55 s
  }

  // ── Low-level fetch with CORS-proxy fallback ───────────────────────────────
  async _get(url) {
    const timeout = (ms) => {
      const ctrl = new AbortController();
      setTimeout(() => ctrl.abort(), ms);
      return ctrl.signal;
    };

    // 1) Direct
    try {
      const r = await fetch(url, { headers: { Accept: 'application/json' }, signal: timeout(8000) });
      if (r.ok) return r.json();
    } catch (_) { /* fall through to proxy */ }

    // 2) CORS proxy
    const proxyUrl = CONFIG.corsProxy + encodeURIComponent(url);
    const r2 = await fetch(proxyUrl, { signal: timeout(15000) });
    if (!r2.ok) throw new Error(`HTTP ${r2.status} for ${url}`);
    return r2.json();
  }

  // ── Fetch + process chart data ─────────────────────────────────────────────
  async fetchChart(symbol, range = '1y') {
    const key = `${symbol}::${range}`;
    const hit = this._cache.get(key);
    if (hit && Date.now() - hit.ts < this._cacheTTL) return hit.data;

    // interval: use 5m for 5-day view, otherwise daily
    const interval = range === '5d' ? '5m' : '1d';
    const url =
      `https://query1.finance.yahoo.com/v8/finance/chart/` +
      `${encodeURIComponent(symbol)}?interval=${interval}&range=${range}` +
      `&includePrePost=false&events=div%7Csplit`;

    const raw = await this._get(url);

    if (!raw?.chart?.result?.[0]) {
      throw new Error(`No chart result for ${symbol}`);
    }

    const data = this._processChart(raw, symbol);
    this._cache.set(key, { ts: Date.now(), data });
    return data;
  }

  // ── Process raw Yahoo chart response ──────────────────────────────────────
  _processChart(raw, symbol) {
    const res  = raw.chart.result[0];
    const meta = res.meta;
    const ts   = res.timestamp ?? [];
    const q    = res.indicators.quote[0] ?? {};
    const closes  = q.close  ?? [];
    const highs   = q.high   ?? [];
    const lows    = q.low    ?? [];
    const opens   = q.open   ?? [];
    const volumes = q.volume ?? [];

    // Build point array, filter nulls
    const pts = ts
      .map((t, i) => ({
        date:   new Date(t * 1000),
        close:  closes[i],
        high:   highs[i],
        low:    lows[i],
        open:   opens[i],
        volume: volumes[i],
      }))
      .filter(p => p.close != null && isFinite(p.close));

    if (!pts.length) throw new Error(`Empty data for ${symbol}`);

    const latest = pts[pts.length - 1];
    const prev   = pts.length > 1 ? pts[pts.length - 2] : null;

    // Reference dates
    const now           = new Date();
    const startOfYear   = new Date(now.getFullYear(), 0, 1);
    const startOfMonth  = new Date(now.getFullYear(), now.getMonth(), 1);

    // Find last close before start-of-year and start-of-month
    const ytdBase = [...pts].reverse().find(p => p.date < startOfYear);
    const mtdBase = [...pts].reverse().find(p => p.date < startOfMonth);

    const dailyRet = prev   ? (latest.close / prev.close   - 1) * 100 : null;
    const mtdRet   = mtdBase? (latest.close / mtdBase.close - 1) * 100 : null;
    const ytdRet   = ytdBase? (latest.close / ytdBase.close - 1) * 100 : null;

    // 30-day realised volatility (annualised)
    const last31   = pts.slice(-31);
    let realVol    = null;
    if (last31.length >= 5) {
      const logR = [];
      for (let i = 1; i < last31.length; i++) {
        logR.push(Math.log(last31[i].close / last31[i - 1].close));
      }
      const n    = logR.length;
      const mean = logR.reduce((a, b) => a + b, 0) / n;
      const var_ = logR.reduce((a, b) => a + (b - mean) ** 2, 0) / Math.max(n - 1, 1);
      realVol    = Math.sqrt(var_ * 252) * 100;
    }

    // 52-week high/low from the dataset we have
    const validH = highs.filter(v => v != null && isFinite(v));
    const validL = lows.filter(v  => v != null && isFinite(v));
    const h52    = validH.length ? Math.max(...validH) : null;
    const l52    = validL.length ? Math.min(...validL) : null;
    const pct52  = h52 && l52 && h52 !== l52
      ? Math.max(0, Math.min(100, (latest.close - l52) / (h52 - l52) * 100))
      : 50;

    // Max drawdown (peak-to-trough) over the period
    let maxDD  = null;
    let peak   = -Infinity;
    let maxDDv = 0;
    for (const p of pts) {
      if (p.close > peak) peak = p.close;
      const dd = (peak - p.close) / peak * 100;
      if (dd > maxDDv) maxDDv = dd;
    }
    if (pts.length > 1) maxDD = maxDDv;

    // Average daily volume (last 30 days)
    const vol30 = volumes.slice(-30).filter(v => v != null && v > 0);
    const avgVol = vol30.length ? vol30.reduce((a, b) => a + b, 0) / vol30.length : null;

    // Sharpe-like ratio: annualised return / realised vol (rough)
    const annRet = ytdRet != null
      ? ytdRet / ((now - startOfYear) / (365.25 * 24 * 3600 * 1000)) // annualise YTD
      : null;
    const sharpe = annRet != null && realVol && realVol > 0
      ? (annRet / realVol).toFixed(2)
      : null;

    const cfg = CONFIG.assets.find(a => a.symbol === symbol) ?? {};

    return {
      symbol,
      name:       meta.shortName || meta.longName || symbol,
      longName:   meta.longName  || '',
      category:   cfg.category   || 'Other',
      isYield:    cfg.isYield    || false,
      price:      latest.close,
      prevClose:  meta.previousClose || meta.chartPreviousClose || prev?.close,
      currency:   meta.currency  || 'USD',
      exchange:   meta.exchangeName || '',
      marketState:meta.marketState  || 'CLOSED',
      lastDate:   latest.date,
      dailyRet,
      mtdRet,
      ytdRet,
      realVol,
      h52, l52, pct52,
      maxDD,
      avgVol,
      sharpe,
      pts,       // full point array for charting
    };
  }

  // ── Fetch all assets with progress callback ───────────────────────────────
  async fetchAll(assets, { onProgress, onAsset } = {}) {
    const results = new Map();
    const errors  = new Map();
    const BATCH   = 4;
    const DELAY   = 150; // ms between batches

    for (let i = 0; i < assets.length; i += BATCH) {
      const batch = assets.slice(i, i + BATCH);
      await Promise.all(
        batch.map(async (asset) => {
          try {
            const data = await this.fetchChart(asset.symbol, '1y');
            results.set(asset.symbol, data);
            onAsset?.(asset.symbol, data);
          } catch (err) {
            console.warn(`[API] ${asset.symbol}:`, err.message);
            errors.set(asset.symbol, err.message);
            onAsset?.(asset.symbol, null);
          }
          onProgress?.(results.size + errors.size, assets.length);
        })
      );
      if (i + BATCH < assets.length) await _delay(DELAY);
    }

    return { results, errors };
  }

  clearCache() { this._cache.clear(); }
}

function _delay(ms) { return new Promise(r => setTimeout(r, ms)); }

const api = new MarketAPI();
