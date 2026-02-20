// ─── Configuration ────────────────────────────────────────────────────────────
const CONFIG = {
  // Auto-refresh interval (ms)
  refreshInterval: 60 * 1000,

  // Default chart range
  defaultChartRange: '3mo',

  // CORS proxy – prepend to Yahoo Finance URLs when direct fetch fails
  corsProxy: 'https://corsproxy.io/?',

  // Symbols shown in the large hero cards at the top
  heroSymbols: ['^GSPC', '^NDX', 'BTC-USD', 'GC=F', '^TNX', 'DX-Y.NYB'],

  // All tracked assets
  assets: [
    // US Equities
    { symbol: '^GSPC',   name: 'S&P 500',       category: 'US Equities' },
    { symbol: '^NDX',    name: 'Nasdaq 100',     category: 'US Equities' },
    { symbol: '^DJI',    name: 'Dow Jones',      category: 'US Equities' },
    { symbol: '^RUT',    name: 'Russell 2000',   category: 'US Equities' },
    { symbol: '^VIX',    name: 'VIX',            category: 'US Equities' },

    // International
    { symbol: '^FTSE',   name: 'FTSE 100',       category: 'International' },
    { symbol: '^N225',   name: 'Nikkei 225',     category: 'International' },
    { symbol: '^GDAXI',  name: 'DAX',            category: 'International' },
    { symbol: '^HSI',    name: 'Hang Seng',      category: 'International' },
    { symbol: '^AXJO',   name: 'ASX 200',        category: 'International' },

    // Fixed Income
    { symbol: '^IRX',    name: '3M T-Bill',      category: 'Fixed Income', isYield: true },
    { symbol: '^FVX',    name: '5Y UST Yield',   category: 'Fixed Income', isYield: true },
    { symbol: '^TNX',    name: '10Y UST Yield',  category: 'Fixed Income', isYield: true },
    { symbol: '^TYX',    name: '30Y UST Yield',  category: 'Fixed Income', isYield: true },

    // Commodities
    { symbol: 'GC=F',    name: 'Gold',           category: 'Commodities' },
    { symbol: 'SI=F',    name: 'Silver',         category: 'Commodities' },
    { symbol: 'CL=F',    name: 'WTI Crude',      category: 'Commodities' },
    { symbol: 'NG=F',    name: 'Natural Gas',    category: 'Commodities' },
    { symbol: 'HG=F',    name: 'Copper',         category: 'Commodities' },

    // FX
    { symbol: 'DX-Y.NYB', name: 'DXY',          category: 'FX' },
    { symbol: 'EURUSD=X', name: 'EUR/USD',       category: 'FX' },
    { symbol: 'USDJPY=X', name: 'USD/JPY',       category: 'FX' },
    { symbol: 'GBPUSD=X', name: 'GBP/USD',       category: 'FX' },
    { symbol: 'USDCNY=X', name: 'USD/CNY',       category: 'FX' },

    // Crypto
    { symbol: 'BTC-USD',  name: 'Bitcoin',       category: 'Crypto' },
    { symbol: 'ETH-USD',  name: 'Ethereum',      category: 'Crypto' },
    { symbol: 'SOL-USD',  name: 'Solana',        category: 'Crypto' },
  ],

  // Category accent colors
  categoryColors: {
    'US Equities':  '#3b82f6',
    'International':'#8b5cf6',
    'Fixed Income': '#f59e0b',
    'Commodities':  '#10b981',
    'FX':           '#06b6d4',
    'Crypto':       '#f97316',
  },
};
