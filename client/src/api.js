// API 클라이언트 - 서버 PostgreSQL과 통신
const BASE = '/api';

async function req(path, opts = {}) {
  const r = await fetch(`${BASE}${path}`, {
    headers: { 'Content-Type': 'application/json', ...(opts.headers || {}) },
    ...opts,
  });
  if (!r.ok) {
    let msg = `${r.status} ${r.statusText}`;
    try {
      const j = await r.json();
      if (j.error) msg = j.error;
    } catch {}
    throw new Error(msg);
  }
  return r.json();
}

export const api = {
  health: () => req('/health'),

  // Settings
  getSettings: () => req('/settings'),
  updateSettings: (data) => req('/settings', { method: 'PUT', body: JSON.stringify(data) }),

  // Trades
  listTrades: () => req('/trades'),
  createTrade: (data) => req('/trades', { method: 'POST', body: JSON.stringify(data) }),
  updateTrade: (id, data) => req(`/trades/${id}`, { method: 'PUT', body: JSON.stringify(data) }),
  deleteTrade: (id) => req(`/trades/${id}`, { method: 'DELETE' }),
  clearAllTrades: () => req('/trades/clear-all', { method: 'POST' }),

  // 종목 시세 + ADR 자동 계산
  quote: (q) => req(`/quote?q=${encodeURIComponent(q)}`),

  // AI 스크린샷 분석
  analyzeScreenshot: async (file, { hint = '', autoSave = true } = {}) => {
    const form = new FormData();
    form.append('screenshot', file);
    if (hint) form.append('hint', hint);
    form.append('autoSave', String(autoSave));
    const r = await fetch(`${BASE}/ai/analyze-screenshot`, {
      method: 'POST',
      body: form,
    });
    if (!r.ok) {
      let msg = `${r.status} ${r.statusText}`;
      try {
        const j = await r.json();
        if (j.error) msg = j.error;
      } catch {}
      throw new Error(msg);
    }
    return r.json();
  },
};
