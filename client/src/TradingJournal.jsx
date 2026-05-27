import { useState, useEffect, useMemo, useCallback, useRef } from "react";
import {
  LineChart, Line, BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip,
  ResponsiveContainer, PieChart, Pie, Cell, Legend, AreaChart, Area
} from "recharts";
import { api } from "./api.js";

const DEFAULT_SETTINGS = { totalAsset: 0, exchangeRate: 1400, targetRisk: 0.0075, maxWeight: 0.2 };

const TABS = [
  { id: "dashboard", label: "대시보드", icon: "◈" },
  { id: "trades", label: "매매일지", icon: "◎" },
  { id: "ai", label: "AI 입력", icon: "✦" },
  { id: "calculator", label: "계산기", icon: "🧮" },
  { id: "review", label: "복기노트", icon: "◇" },
  { id: "report", label: "성과분석", icon: "▣" },
  { id: "settings", label: "설정", icon: "⚙" },
];

const fmt = (n, dec = 0) => {
  if (n == null || isNaN(n)) return "-";
  const abs = Math.abs(n);
  const str = abs.toLocaleString("ko-KR", { minimumFractionDigits: dec, maximumFractionDigits: dec });
  return n < 0 ? `-${str}` : str;
};
const pct = (n) => (n == null ? "-" : `${(n * 100).toFixed(1)}%`);
const todayStr = () => new Date().toISOString().slice(0, 10);

const COLORS = ["#3b82f6", "#10b981", "#f59e0b", "#ef4444", "#8b5cf6", "#06b6d4", "#ec4899", "#84cc16"];

export default function TradingJournal() {
  const [tab, setTab] = useState("dashboard");
  const [settings, setSettings] = useState(DEFAULT_SETTINGS);
  const [trades, setTrades] = useState([]);
  const [loading, setLoading] = useState(true);
  const [serverStatus, setServerStatus] = useState({ db: false, openai: false });
  const [editingTrade, setEditingTrade] = useState(null);
  const [showAddTrade, setShowAddTrade] = useState(false);
  const [reviewTrade, setReviewTrade] = useState(null);
  const [toast, setToast] = useState(null);

  const showToast = useCallback((msg, type = "info") => {
    setToast({ msg, type });
    setTimeout(() => setToast(null), 3500);
  }, []);

  const refresh = useCallback(async () => {
    try {
      const [s, t, h] = await Promise.all([api.getSettings(), api.listTrades(), api.health().catch(() => ({}))]);
      setSettings(s);
      setTrades(t);
      setServerStatus({ db: !!h.db, openai: !!h.openai });
    } catch (e) {
      showToast("데이터 로딩 실패: " + e.message, "error");
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  useEffect(() => { refresh(); }, [refresh]);

  // ============== 통계 ==============
  const stats = useMemo(() => {
    const holding = trades.filter((t) => !t.sold && t.name);
    const closed = trades.filter((t) => t.sold);
    const wins = closed.filter((t) => (t.pnl || 0) > 0);
    const losses = closed.filter((t) => (t.pnl || 0) < 0);
    const totalPnl = closed.reduce((s, t) => s + (t.pnl || 0), 0);
    const totalBuy = holding.reduce((s, t) => s + (t.totalBuy || 0), 0);
    const investRatio = settings.totalAsset > 0 ? totalBuy / settings.totalAsset : 0;
    const unrealizedPnl = holding.reduce((s, t) => {
      if (!t.currentPrice || !t.buyPrice || !t.shares) return s;
      const rate = t.currency === "USD" ? (t.exchangeRate || settings.exchangeRate) : 1;
      return s + (t.currentPrice - t.buyPrice) * t.shares * rate;
    }, 0);
    const stopBudgetKRW = settings.totalAsset * settings.targetRisk;
    const winRate = closed.length > 0 ? wins.length / closed.length : 0;
    const avgWin = wins.length > 0 ? wins.reduce((s, t) => s + (t.pnl || 0), 0) / wins.length : 0;
    const avgLoss = losses.length > 0 ? losses.reduce((s, t) => s + (t.pnl || 0), 0) / losses.length : 0;
    return { holding, closed, wins, losses, totalPnl, totalBuy, investRatio, stopBudgetKRW, winRate, avgWin, avgLoss, unrealizedPnl, totalTrades: trades.length };
  }, [trades, settings]);

  // ============== 핸들러 ==============
  const handleSaveSettings = async (next) => {
    try {
      const saved = await api.updateSettings(next);
      setSettings(saved);
      showToast("설정 저장 완료", "success");
    } catch (e) {
      showToast("저장 실패: " + e.message, "error");
    }
  };

  const handleAddTrade = async (trade) => {
    try {
      await api.createTrade(trade);
      await refresh();
      setShowAddTrade(false);
      showToast("거래 추가 완료", "success");
    } catch (e) {
      showToast("추가 실패: " + e.message, "error");
    }
  };

  const handleUpdateTrade = async (id, patch) => {
    try {
      await api.updateTrade(id, patch);
      await refresh();
      setEditingTrade(null);
      setReviewTrade(null);
      showToast("저장 완료", "success");
    } catch (e) {
      showToast("저장 실패: " + e.message, "error");
    }
  };

  const handleDeleteTrade = async (id) => {
    if (!confirm("이 거래를 삭제하시겠습니까?")) return;
    try {
      await api.deleteTrade(id);
      await refresh();
      showToast("삭제 완료", "success");
    } catch (e) {
      showToast("삭제 실패: " + e.message, "error");
    }
  };

  const handleClearAll = async () => {
    if (!confirm("⚠️ 모든 거래를 삭제합니다. 정말 진행하시겠습니까?")) return;
    if (!confirm("정말로 모든 데이터를 초기화하시겠습니까? 복구 불가능합니다.")) return;
    try {
      await api.clearAllTrades();
      await refresh();
      showToast("전체 초기화 완료", "success");
    } catch (e) {
      showToast("초기화 실패: " + e.message, "error");
    }
  };

  return (
    <div className="app-root">
      <style>{GLOBAL_CSS}</style>

      {/* 토스트 */}
      {toast && (
        <div className={`toast toast-${toast.type}`} role="status">
          {toast.msg}
        </div>
      )}

      {/* 헤더 */}
      <header className="header">
        <div className="header-inner">
          <div className="brand">
            <div className="brand-logo">📈</div>
            <div>
              <h1 className="brand-title">To1000억</h1>
              <p className="brand-sub">AI 기반 매매일지 시스템</p>
            </div>
          </div>
          <div className="header-status">
            <span className={`status-dot ${serverStatus.db ? "ok" : "bad"}`} title="DB 연결" />
            <span className="status-label">DB</span>
            <span className={`status-dot ${serverStatus.openai ? "ok" : "bad"}`} title="OpenAI API" />
            <span className="status-label">AI</span>
          </div>
        </div>
        <nav className="tabs">
          {TABS.map((t) => (
            <button
              key={t.id}
              id={`tab-${t.id}`}
              className={`tab-btn ${tab === t.id ? "active" : ""}`}
              onClick={() => setTab(t.id)}
            >
              <span className="tab-icon">{t.icon}</span>
              <span>{t.label}</span>
            </button>
          ))}
        </nav>
      </header>

      <main className="main">
        {loading ? (
          <div className="empty-state">
            <div className="spinner" />
            <p>데이터 불러오는 중...</p>
          </div>
        ) : (
          <>
            {tab === "dashboard" && <Dashboard stats={stats} settings={settings} trades={trades} />}
            {tab === "trades" && (
              <TradesTab
                trades={trades}
                settings={settings}
                onAdd={() => setShowAddTrade(true)}
                onEdit={setEditingTrade}
                onDelete={handleDeleteTrade}
                onReview={setReviewTrade}
              />
            )}
            {tab === "ai" && (
              <AITab
                openaiAvailable={serverStatus.openai}
                onComplete={async (result) => {
                  await refresh();
                  showToast(`AI 분석 완료: ${result.insertedCount}건 추가됨`, "success");
                }}
              />
            )}
            {tab === "calculator" && (
              <CalculatorTab settings={settings} onSaveTrade={handleAddTrade} />
            )}
            {tab === "review" && (
              <ReviewTab trades={trades} onReview={setReviewTrade} />
            )}
            {tab === "report" && <ReportTab trades={trades} stats={stats} />}
            {tab === "settings" && (
              <SettingsTab
                settings={settings}
                onSave={handleSaveSettings}
                onClearAll={handleClearAll}
              />
            )}
          </>
        )}
      </main>

      {/* 모달 */}
      {showAddTrade && (
        <TradeModal
          settings={settings}
          onClose={() => setShowAddTrade(false)}
          onSave={handleAddTrade}
        />
      )}
      {editingTrade && (
        <TradeModal
          trade={editingTrade}
          settings={settings}
          onClose={() => setEditingTrade(null)}
          onSave={(data) => handleUpdateTrade(editingTrade.id, data)}
        />
      )}
      {reviewTrade && (
        <ReviewModal
          trade={reviewTrade}
          onClose={() => setReviewTrade(null)}
          onSave={(note) => handleUpdateTrade(reviewTrade.id, { reviewNote: note })}
        />
      )}
    </div>
  );
}

// ============================================================================
// 대시보드
// ============================================================================
function Dashboard({ stats, settings, trades }) {
  const totalRealized = stats.totalPnl;
  const totalReturn = settings.totalAsset > 0
    ? ((totalRealized + stats.unrealizedPnl) / settings.totalAsset)
    : 0;

  // 비중 차트 데이터
  const weightData = stats.holding.map((t, i) => ({
    name: t.name,
    value: t.totalBuy || 0,
    color: COLORS[i % COLORS.length],
  }));

  // 월별 손익
  const monthlyPnl = useMemo(() => {
    const map = {};
    stats.closed.forEach((t) => {
      const m = (t.date || "").slice(0, 7);
      if (!m) return;
      map[m] = (map[m] || 0) + (t.pnl || 0);
    });
    return Object.entries(map)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([month, pnl]) => ({ month, pnl }));
  }, [stats.closed]);

  return (
    <div className="dashboard">
      {/* 상단 KPI */}
      <section className="kpi-grid">
        <KpiCard
          label="총 자산"
          value={`₩${fmt(settings.totalAsset)}`}
          sub="설정값"
          accent="#3b82f6"
        />
        <KpiCard
          label="실현손익"
          value={`${totalRealized >= 0 ? "+" : ""}₩${fmt(totalRealized)}`}
          sub={`${stats.closed.length}건 매도`}
          accent={totalRealized >= 0 ? "#10b981" : "#ef4444"}
        />
        <KpiCard
          label="평가손익"
          value={`${stats.unrealizedPnl >= 0 ? "+" : ""}₩${fmt(stats.unrealizedPnl)}`}
          sub={`${stats.holding.length}종목 보유`}
          accent={stats.unrealizedPnl >= 0 ? "#10b981" : "#ef4444"}
        />
        <KpiCard
          label="총 수익률"
          value={pct(totalReturn)}
          sub={`승률 ${pct(stats.winRate)}`}
          accent={totalReturn >= 0 ? "#10b981" : "#ef4444"}
        />
        <KpiCard
          label="투자 비중"
          value={pct(stats.investRatio)}
          sub={`매수 ₩${fmt(stats.totalBuy)}`}
          accent="#8b5cf6"
        />
        <KpiCard
          label="손절 예산"
          value={`₩${fmt(stats.stopBudgetKRW)}`}
          sub={`자산의 ${pct(settings.targetRisk)}`}
          accent="#f59e0b"
        />
      </section>

      {trades.length === 0 ? (
        <div className="card empty-state-card">
          <div className="empty-icon">✨</div>
          <h3>아직 거래 데이터가 없습니다</h3>
          <p>「AI 입력」 탭에서 증권사 계좌 스크린샷을 업로드하면<br />GPT-4o가 자동으로 매매일지를 작성해드립니다.</p>
        </div>
      ) : (
        <>
          {/* 보유 종목 */}
          <section className="card section-card">
            <h2 className="section-title">보유 종목</h2>
            {stats.holding.length === 0 ? (
              <p className="muted">현재 보유 종목이 없습니다.</p>
            ) : (
              <div className="holding-grid">
                {stats.holding.map((t) => {
                  const pnlPerShare = t.currentPrice && t.buyPrice ? t.currentPrice - t.buyPrice : null;
                  const pnlPct = pnlPerShare && t.buyPrice ? pnlPerShare / t.buyPrice : null;
                  return (
                    <div key={t.id} className="holding-card">
                      <div className="holding-head">
                        <span className="holding-name">{t.name}</span>
                        <span className={`badge ${t.currency === "USD" ? "badge-usd" : "badge-krw"}`}>
                          {t.currency}
                        </span>
                      </div>
                      <div className="holding-price">
                        {fmt(t.buyPrice, t.currency === "USD" ? 2 : 0)}
                        <span className="muted small"> × {t.shares}</span>
                      </div>
                      <div className="holding-total">₩{fmt(t.totalBuy)}</div>
                      {pnlPct !== null && (
                        <div className={`holding-pnl ${pnlPct >= 0 ? "pos" : "neg"}`}>
                          {pnlPct >= 0 ? "▲" : "▼"} {pct(Math.abs(pnlPct))}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          <div className="chart-grid">
            {/* 비중 파이 */}
            {weightData.length > 0 && (
              <section className="card section-card">
                <h2 className="section-title">종목별 비중</h2>
                <ResponsiveContainer width="100%" height={280}>
                  <PieChart>
                    <Pie data={weightData} dataKey="value" nameKey="name" cx="50%" cy="50%" outerRadius={90} label={(d) => d.name}>
                      {weightData.map((d, i) => <Cell key={i} fill={d.color} />)}
                    </Pie>
                    <Tooltip
                      contentStyle={{ background: "#0f172a", border: "1px solid #334155", borderRadius: 8 }}
                      formatter={(v) => `₩${fmt(v)}`}
                    />
                  </PieChart>
                </ResponsiveContainer>
              </section>
            )}

            {/* 월별 손익 */}
            {monthlyPnl.length > 0 && (
              <section className="card section-card">
                <h2 className="section-title">월별 실현손익</h2>
                <ResponsiveContainer width="100%" height={280}>
                  <BarChart data={monthlyPnl}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                    <XAxis dataKey="month" stroke="#64748b" />
                    <YAxis stroke="#64748b" tickFormatter={(v) => `${(v / 10000).toFixed(0)}만`} />
                    <Tooltip
                      contentStyle={{ background: "#0f172a", border: "1px solid #334155", borderRadius: 8 }}
                      formatter={(v) => `₩${fmt(v)}`}
                    />
                    <Bar dataKey="pnl">
                      {monthlyPnl.map((d, i) => (
                        <Cell key={i} fill={d.pnl >= 0 ? "#10b981" : "#ef4444"} />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </section>
            )}
          </div>
        </>
      )}
    </div>
  );
}

function KpiCard({ label, value, sub, accent }) {
  return (
    <div className="card stat-card kpi-card" style={{ borderTopColor: accent }}>
      <div className="kpi-label">{label}</div>
      <div className="kpi-value">{value}</div>
      <div className="kpi-sub">{sub}</div>
    </div>
  );
}

// ============================================================================
// 매매일지 탭
// ============================================================================
function TradesTab({ trades, settings, onAdd, onEdit, onDelete, onReview }) {
  const [filter, setFilter] = useState("all"); // all | holding | closed
  const filtered = trades.filter((t) => {
    if (filter === "holding") return !t.sold;
    if (filter === "closed") return t.sold;
    return true;
  });

  return (
    <section className="card section-card">
      <div className="section-header">
        <h2 className="section-title">매매일지</h2>
        <div className="section-actions">
          <div className="filter-tabs">
            {[
              { id: "all", label: `전체 ${trades.length}` },
              { id: "holding", label: `보유 ${trades.filter((t) => !t.sold).length}` },
              { id: "closed", label: `매도 ${trades.filter((t) => t.sold).length}` },
            ].map((f) => (
              <button
                key={f.id}
                className={`filter-btn ${filter === f.id ? "active" : ""}`}
                onClick={() => setFilter(f.id)}
              >
                {f.label}
              </button>
            ))}
          </div>
          <button className="btn btn-primary" onClick={onAdd}>+ 거래 추가</button>
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="empty-state-inner">
          <p>표시할 거래가 없습니다.</p>
        </div>
      ) : (
        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>날짜</th>
                <th>종목</th>
                <th>통화</th>
                <th>매수가</th>
                <th>수량</th>
                <th>매수액</th>
                <th>현재가</th>
                <th>매도가</th>
                <th>손익</th>
                <th>상태</th>
                <th>작업</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((t) => (
                <tr key={t.id} className={t.sold ? "row-sold" : ""}>
                  <td>{t.date}</td>
                  <td>
                    <strong>{t.name}</strong>
                    {t.source === "ai-screenshot" && <span className="badge-ai" title="AI 자동 생성">AI</span>}
                  </td>
                  <td><span className={`badge ${t.currency === "USD" ? "badge-usd" : "badge-krw"}`}>{t.currency}</span></td>
                  <td>{fmt(t.buyPrice, t.currency === "USD" ? 2 : 0)}</td>
                  <td>{fmt(t.shares)}</td>
                  <td>₩{fmt(t.totalBuy)}</td>
                  <td>{fmt(t.currentPrice, t.currency === "USD" ? 2 : 0)}</td>
                  <td>{fmt(t.sellPrice, t.currency === "USD" ? 2 : 0)}</td>
                  <td className={t.pnl >= 0 ? "pos" : t.pnl < 0 ? "neg" : ""}>
                    {t.pnl != null ? `₩${fmt(t.pnl)}` : "-"}
                  </td>
                  <td>
                    {t.sold
                      ? <span className="status-chip status-closed">매도</span>
                      : <span className="status-chip status-holding">보유</span>}
                  </td>
                  <td>
                    <div className="row-actions">
                      <button className="icon-btn" title="복기" onClick={() => onReview(t)}>◇</button>
                      <button className="icon-btn" title="수정" onClick={() => onEdit(t)}>✎</button>
                      <button className="icon-btn danger" title="삭제" onClick={() => onDelete(t.id)}>×</button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

// ============================================================================
// AI 입력 탭 (스크린샷 업로드)
// ============================================================================
function AITab({ openaiAvailable, onComplete }) {
  const fileRef = useRef(null);
  const [preview, setPreview] = useState(null);
  const [file, setFile] = useState(null);
  const [hint, setHint] = useState("");
  const [analyzing, setAnalyzing] = useState(false);
  const [result, setResult] = useState(null);
  const [error, setError] = useState(null);

  const handlePick = (f) => {
    if (!f) return;
    if (!f.type.startsWith("image/")) {
      setError("이미지 파일만 가능합니다.");
      return;
    }
    setFile(f);
    setError(null);
    setResult(null);
    const reader = new FileReader();
    reader.onload = (e) => setPreview(e.target.result);
    reader.readAsDataURL(f);
  };

  const handleDrop = (e) => {
    e.preventDefault();
    const f = e.dataTransfer.files?.[0];
    handlePick(f);
  };

  const handleAnalyze = async () => {
    if (!file) {
      setError("이미지를 먼저 선택하세요.");
      return;
    }
    setAnalyzing(true);
    setError(null);
    setResult(null);
    try {
      const r = await api.analyzeScreenshot(file, { hint, autoSave: true });
      setResult(r);
      onComplete?.(r);
    } catch (e) {
      setError(e.message);
    } finally {
      setAnalyzing(false);
    }
  };

  const reset = () => {
    setFile(null);
    setPreview(null);
    setResult(null);
    setError(null);
    setHint("");
    if (fileRef.current) fileRef.current.value = "";
  };

  return (
    <section className="ai-tab">
      <div className="card section-card">
        <h2 className="section-title">
          <span>✦</span> AI 스크린샷 매매일지 작성
        </h2>
        <p className="muted" style={{ marginBottom: 16 }}>
          증권사(토스, 키움, 미래에셋 등) 보유종목 화면을 스크린샷 찍어 업로드하면
          GPT-4o가 자동으로 종목/수량/매수가를 인식하여 매매일지에 추가합니다.
        </p>

        {!openaiAvailable && (
          <div className="alert alert-warn">
            ⚠️ <strong>OPENAI_API_KEY가 설정되지 않았습니다.</strong> Railway 대시보드 → Variables에서 추가하세요.
          </div>
        )}

        <div className="ai-grid">
          {/* 좌측: 업로드 영역 */}
          <div>
            <div
              className={`drop-zone ${preview ? "has-image" : ""}`}
              onClick={() => fileRef.current?.click()}
              onDrop={handleDrop}
              onDragOver={(e) => e.preventDefault()}
            >
              {preview ? (
                <img src={preview} alt="미리보기" className="preview-img" />
              ) : (
                <div className="drop-placeholder">
                  <div className="drop-icon">📷</div>
                  <p><strong>클릭하거나 드래그</strong>하여 스크린샷 업로드</p>
                  <p className="muted small">PNG, JPG · 최대 15MB</p>
                </div>
              )}
            </div>
            <input
              ref={fileRef}
              type="file"
              accept="image/*"
              hidden
              onChange={(e) => handlePick(e.target.files?.[0])}
            />

            <div style={{ marginTop: 16 }}>
              <label className="form-label">추가 메모 (선택)</label>
              <textarea
                className="input"
                rows={2}
                placeholder="예: 미국주식만 추출해줘 / 매도된 종목은 제외해줘"
                value={hint}
                onChange={(e) => setHint(e.target.value)}
              />
            </div>

            <div className="ai-actions">
              <button
                className="btn btn-primary"
                onClick={handleAnalyze}
                disabled={!file || analyzing || !openaiAvailable}
              >
                {analyzing ? "분석 중..." : "✦ AI 분석 시작"}
              </button>
              {(file || result) && (
                <button className="btn btn-ghost" onClick={reset} disabled={analyzing}>초기화</button>
              )}
            </div>
          </div>

          {/* 우측: 결과 */}
          <div className="ai-result-wrap">
            {analyzing && (
              <div className="loading-card">
                <div className="spinner" />
                <p>GPT-4o가 이미지를 분석 중입니다... (10~20초 소요)</p>
              </div>
            )}

            {error && (
              <div className="alert alert-error">
                <strong>오류:</strong> {error}
              </div>
            )}

            {result && (
              <div className="result-card">
                <div className="result-header">
                  <h3>✓ 분석 완료</h3>
                  <span className="badge badge-success">{result.insertedCount}건 추가됨</span>
                </div>

                {result.summary && (
                  <p className="muted" style={{ marginBottom: 12 }}>{result.summary}</p>
                )}

                {result.warnings?.length > 0 && (
                  <div className="alert alert-warn small">
                    {result.warnings.map((w, i) => <div key={i}>⚠ {w}</div>)}
                  </div>
                )}

                <h4 style={{ margin: "12px 0 8px", fontSize: 14, color: "#94a3b8" }}>추출된 종목</h4>
                {result.extracted.length === 0 ? (
                  <p className="muted small">이미지에서 종목을 추출하지 못했습니다.</p>
                ) : (
                  <div className="extracted-list">
                    {result.extracted.map((t, i) => (
                      <div key={i} className="extracted-item">
                        <div className="extracted-main">
                          <strong>{t.name}</strong>
                          <span className={`badge ${t.currency === "USD" ? "badge-usd" : "badge-krw"}`}>
                            {t.currency}
                          </span>
                        </div>
                        <div className="extracted-detail muted small">
                          {fmt(t.buyPrice, t.currency === "USD" ? 2 : 0)} × {fmt(t.shares)}주
                          {t.totalBuy && ` = ₩${fmt(t.totalBuy)}`}
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                <p className="muted small" style={{ marginTop: 12 }}>
                  「매매일지」 탭에서 확인 및 추가 정보 입력이 가능합니다.
                </p>
              </div>
            )}

            {!analyzing && !error && !result && (
              <div className="placeholder-card">
                <p className="muted">
                  이미지를 업로드하고 「AI 분석 시작」을 누르면<br />
                  여기에 결과가 표시됩니다.
                </p>
                <ul className="muted small" style={{ marginTop: 12, paddingLeft: 18 }}>
                  <li>한국 증권사: 종목명/수량/평균단가 인식</li>
                  <li>미국 주식: USD 통화 자동 인식</li>
                  <li>여러 종목 한 번에 추출</li>
                  <li>총자산 설정 시 비중 자동 계산</li>
                </ul>
              </div>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}

// ============================================================================
// 복기 탭
// ============================================================================
function ReviewTab({ trades, onReview }) {
  const list = trades.filter((t) => t.sold || t.reviewNote);
  return (
    <section className="card section-card">
      <h2 className="section-title">복기 노트</h2>
      {list.length === 0 ? (
        <div className="empty-state-inner">
          <p>아직 복기할 거래가 없습니다. 매도 완료된 종목이 자동으로 표시됩니다.</p>
        </div>
      ) : (
        <div className="review-list">
          {list.map((t) => (
            <div key={t.id} className="review-item" onClick={() => onReview(t)}>
              <div className="review-head">
                <strong>{t.name}</strong>
                <span className="muted small">{t.date}</span>
                {t.pnl != null && (
                  <span className={t.pnl >= 0 ? "pos" : "neg"}>₩{fmt(t.pnl)}</span>
                )}
              </div>
              <p className="review-note">
                {t.reviewNote || <span className="muted">— 복기 노트가 비어있습니다. 클릭하여 작성하세요.</span>}
              </p>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}

// ============================================================================
// 계산기 탭 (리스크 비율 고정 / 추세추종)
// ============================================================================
function CalculatorTab({ settings, onSaveTrade }) {
  // 입력 상태
  const [capital, setCapital] = useState(settings.totalAsset || 0);
  const [capitalEdited, setCapitalEdited] = useState(false);
  const [riskPct, setRiskPct] = useState(1.5); // %
  const [exchangeRate, setExchangeRate] = useState(settings.exchangeRate || 1400);
  const [maxWeightPct, setMaxWeightPct] = useState((settings.maxWeight || 0.2) * 100);

  const [symbolInput, setSymbolInput] = useState("");
  const [currency, setCurrency] = useState("USD");
  const [pricePerShare, setPricePerShare] = useState(0);
  const [adrPct, setAdrPct] = useState(0); // %

  // 종목 조회 상태
  const [quoteLoading, setQuoteLoading] = useState(false);
  const [quoteError, setQuoteError] = useState(null);
  const [quoteInfo, setQuoteInfo] = useState(null);

  // 설정값이 바뀌면 자동 동기화 (단, 사용자가 직접 수정한 적 없다면)
  useEffect(() => {
    if (!capitalEdited) setCapital(settings.totalAsset || 0);
    setExchangeRate(settings.exchangeRate || 1400);
    setMaxWeightPct((settings.maxWeight || 0.2) * 100);
  }, [settings, capitalEdited]);

  const handleQuoteFetch = useCallback(async () => {
    const q = symbolInput.trim();
    if (!q) {
      setQuoteError("종목명 또는 티커를 입력하세요.");
      return;
    }
    setQuoteLoading(true);
    setQuoteError(null);
    setQuoteInfo(null);
    try {
      const data = await api.quote(q);
      setQuoteInfo(data);
      setCurrency(data.currency || "USD");
      if (data.currentPrice != null) setPricePerShare(data.currentPrice);
      if (data.adrPercent != null) setAdrPct(data.adrPercent);
    } catch (e) {
      setQuoteError(e.message);
    } finally {
      setQuoteLoading(false);
    }
  }, [symbolInput]);

  // ====== 계산 ======
  const calc = useMemo(() => {
    const cap = Number(capital) || 0;
    const riskRatio = (Number(riskPct) || 0) / 100;
    const adr = (Number(adrPct) || 0) / 100;
    const price = Number(pricePerShare) || 0;
    const fx = Number(exchangeRate) || 1400;
    const maxW = (Number(maxWeightPct) || 0) / 100;

    // 매매자금 양 통화 환산
    const capitalKRW = cap;
    const capitalUSD = cap / fx;
    const showCapital = currency === "USD" ? capitalUSD : capitalKRW;
    const showCapitalOther = currency === "USD" ? capitalKRW : capitalUSD;

    // 손절 예산
    const riskBudgetKRW = cap * riskRatio;
    const riskBudgetUSD = riskBudgetKRW / fx;
    const showRisk = currency === "USD" ? riskBudgetUSD : riskBudgetKRW;
    const showRiskOther = currency === "USD" ? riskBudgetKRW : riskBudgetUSD;

    // 매매 대상
    const priceOther = currency === "USD" ? price * fx : price / fx; // 다른 통화 환산
    const stopLossPrice = price * (1 - adr);
    const stopLossPerShare = price - stopLossPrice; // = price * adr

    // 매매 주 수 = 손절 예산(같은 통화) / 주당 손실
    const shares = stopLossPerShare > 0 ? Math.floor(showRisk / stopLossPerShare) : 0;

    // 매수 총액
    const totalBuy = shares * price; // 종목 통화 기준
    const totalBuyKRW = currency === "USD" ? totalBuy * fx : totalBuy;
    const totalBuyOther = currency === "USD" ? totalBuyKRW : totalBuy / fx;

    // ADR 목표
    const target1ADR = price * (1 + adr);
    const target3ADR = price * (1 + 3 * adr);

    // 자산 중 비중 (KRW 기준)
    const weight = cap > 0 ? totalBuyKRW / cap : 0;

    // 최대 비중 초과 체크
    const overMaxWeight = weight > maxW;
    // 최대 비중 도달 시 추가 매수 가능액 (0이면 이미 초과)
    const maxAllowedTotalBuy = cap * maxW; // KRW
    const remainingCapacity = Math.max(0, maxAllowedTotalBuy - totalBuyKRW);

    return {
      capital: showCapital,
      capitalOther: showCapitalOther,
      riskBudget: showRisk,
      riskBudgetOther: showRiskOther,
      price,
      priceOther,
      stopLossPrice,
      stopLossPerShare,
      shares,
      totalBuy,
      totalBuyOther,
      totalBuyKRW,
      target1ADR,
      target3ADR,
      weight,
      maxW,
      overMaxWeight,
      remainingCapacity,
    };
  }, [capital, riskPct, adrPct, pricePerShare, currency, exchangeRate, maxWeightPct]);

  const handleSaveAsTrade = async () => {
    if (!symbolInput.trim() || calc.shares <= 0) {
      alert("종목명과 유효한 계산 결과가 필요합니다.");
      return;
    }
    if (!confirm(`'${quoteInfo?.name || symbolInput}'을(를) ${calc.shares}주 매수 거래로 매매일지에 추가하시겠습니까?`)) return;

    await onSaveTrade({
      date: new Date().toISOString().slice(0, 10),
      name: quoteInfo?.name || symbolInput.trim(),
      currency,
      buyPrice: calc.price,
      shares: calc.shares,
      totalBuy: Math.round(calc.totalBuyKRW),
      stopLossPrice: +calc.stopLossPrice.toFixed(currency === "USD" ? 2 : 0),
      stopLossPerShare: +calc.stopLossPerShare.toFixed(currency === "USD" ? 4 : 2),
      adr: +(adrPct / 100).toFixed(6),
      target3adr: +calc.target3ADR.toFixed(currency === "USD" ? 2 : 0),
      weight: +calc.weight.toFixed(6),
      exchangeRate: currency === "USD" ? Number(exchangeRate) : null,
      strategy: "추세추종",
      sold: false,
      source: "calculator",
    });
  };

  // 통화별 포맷팅 헬퍼
  const symKRW = "₩";
  const symUSD = "$";
  const primarySymbol = currency === "USD" ? symUSD : symKRW;
  const secondarySymbol = currency === "USD" ? symKRW : symUSD;
  const priceDec = currency === "USD" ? 2 : 0;
  const secondaryDec = currency === "USD" ? 0 : 2;

  return (
    <div className="calc-tab">
      <section className="card section-card">
        <div className="calc-header">
          <h2 className="section-title">🧮 매매 사이즈 계산기</h2>
          <span className="calc-badge">리스크 비율 고정 (추세추종)</span>
        </div>
        <p className="muted small" style={{ marginBottom: 20 }}>
          매매자금과 목표 손절 리스크 비율을 기준으로 매수 주 수를 자동 계산합니다.
          종목명을 입력하면 ADR과 현재가가 Yahoo Finance에서 자동으로 채워집니다.
        </p>

        <div className="calc-grid">
          {/* ============== 좌측: 입력 ============== */}
          <div className="calc-inputs">
            <div className="calc-section">
              <h3 className="calc-section-title">매매자금</h3>
              <div className="calc-row">
                <label>매매자금 (KRW)</label>
                <input
                  className="input"
                  type="number"
                  value={capital}
                  onChange={(e) => { setCapital(e.target.value); setCapitalEdited(true); }}
                  placeholder="설정값에서 자동 로드"
                />
              </div>
              <div className="calc-row">
                <label>리스크 비율 (%)</label>
                <input
                  className="input"
                  type="number"
                  step="0.01"
                  value={riskPct}
                  onChange={(e) => setRiskPct(e.target.value)}
                />
              </div>
              <div className="calc-row-2col">
                <div>
                  <label>환율 (USD→KRW)</label>
                  <input
                    className="input"
                    type="number"
                    step="0.01"
                    value={exchangeRate}
                    onChange={(e) => setExchangeRate(e.target.value)}
                  />
                </div>
                <div>
                  <label>최대 비중 (%)</label>
                  <input
                    className="input"
                    type="number"
                    step="0.1"
                    value={maxWeightPct}
                    onChange={(e) => setMaxWeightPct(e.target.value)}
                  />
                </div>
              </div>
            </div>

            <div className="calc-section">
              <h3 className="calc-section-title">매매 대상</h3>
              <div className="calc-row">
                <label>종목명 / 티커</label>
                <div className="quote-input-row">
                  <input
                    className="input"
                    type="text"
                    value={symbolInput}
                    onChange={(e) => setSymbolInput(e.target.value)}
                    onKeyDown={(e) => { if (e.key === "Enter") handleQuoteFetch(); }}
                    placeholder="예: 테슬라 / TSLA / 005930 / 삼성전자"
                  />
                  <button
                    className="btn btn-primary"
                    onClick={handleQuoteFetch}
                    disabled={quoteLoading}
                    style={{ whiteSpace: "nowrap" }}
                  >
                    {quoteLoading ? "조회 중..." : "🔍 조회"}
                  </button>
                </div>
                {quoteError && <div className="quote-msg quote-error">⚠ {quoteError}</div>}
                {quoteInfo && (
                  <div className="quote-msg quote-success">
                    ✓ <strong>{quoteInfo.name}</strong> ({quoteInfo.symbol}) ·
                    현재가 {primarySymbol}{fmt(quoteInfo.currentPrice, quoteInfo.currency === "USD" ? 2 : 0)} ·
                    ADR {quoteInfo.adrPercent}% ({quoteInfo.daysUsed}일 기준)
                  </div>
                )}
              </div>

              <div className="calc-row-2col">
                <div>
                  <label>통화</label>
                  <select className="input" value={currency} onChange={(e) => setCurrency(e.target.value)}>
                    <option value="USD">USD ($)</option>
                    <option value="KRW">KRW (₩)</option>
                  </select>
                </div>
                <div>
                  <label>주당가격 ({primarySymbol})</label>
                  <input
                    className="input"
                    type="number"
                    step="any"
                    value={pricePerShare}
                    onChange={(e) => setPricePerShare(e.target.value)}
                  />
                </div>
              </div>

              <div className="calc-row">
                <label>
                  ADR (%) {quoteInfo?.adrPercent != null && (
                    <span className="muted small">· 자동: {quoteInfo.adrPercent}%</span>
                  )}
                </label>
                <input
                  className="input"
                  type="number"
                  step="0.01"
                  value={adrPct}
                  onChange={(e) => setAdrPct(e.target.value)}
                  placeholder="예: 3.82"
                />
              </div>
            </div>

            <div className="calc-actions">
              <button
                className="btn btn-primary"
                onClick={handleSaveAsTrade}
                disabled={!symbolInput.trim() || calc.shares <= 0}
              >
                ＋ 매매일지에 추가
              </button>
            </div>
          </div>

          {/* ============== 우측: 결과 (스프레드시트 스타일) ============== */}
          <div className="calc-results">
            <table className="calc-table">
              <colgroup>
                <col style={{ width: "44%" }} />
                <col style={{ width: "28%" }} />
                <col style={{ width: "28%" }} />
              </colgroup>
              <tbody>
                <tr className="calc-section-row">
                  <td colSpan={3}>매매자금</td>
                </tr>
                <tr>
                  <td>매매자금</td>
                  <td className="calc-cell-primary">{primarySymbol}{fmt(calc.capital, priceDec)}</td>
                  <td className="calc-cell-secondary">{secondarySymbol}{fmt(calc.capitalOther, secondaryDec)}</td>
                </tr>
                <tr>
                  <td>{Number(riskPct).toFixed(2)}%</td>
                  <td className="calc-cell-primary">{primarySymbol}{fmt(calc.riskBudget, priceDec)}</td>
                  <td className="calc-cell-secondary">{secondarySymbol}{fmt(calc.riskBudgetOther, secondaryDec)}</td>
                </tr>

                <tr className="calc-section-row">
                  <td colSpan={3}>매매 대상</td>
                </tr>
                <tr>
                  <td>주당가격</td>
                  <td className="calc-cell-primary">{primarySymbol}{fmt(calc.price, priceDec)}</td>
                  <td className="calc-cell-secondary">{secondarySymbol}{fmt(calc.priceOther, secondaryDec)}</td>
                </tr>
                <tr>
                  <td>ADR</td>
                  <td className="calc-cell-primary">{Number(adrPct).toFixed(2)}%</td>
                  <td></td>
                </tr>
                <tr>
                  <td>손절가</td>
                  <td className="calc-cell-primary neg">{primarySymbol}{fmt(calc.stopLossPrice, priceDec)}</td>
                  <td></td>
                </tr>
                <tr>
                  <td>주당 최대 손절</td>
                  <td className="calc-cell-primary neg">{primarySymbol}{fmt(calc.stopLossPerShare, currency === "USD" ? 2 : 0)}</td>
                  <td></td>
                </tr>
                <tr className="calc-highlight-row">
                  <td><strong>매매 주 수</strong></td>
                  <td className="calc-cell-primary"><strong>{fmt(calc.shares)} 주</strong></td>
                  <td></td>
                </tr>
                <tr className="calc-highlight-row">
                  <td><strong>매수 총액</strong></td>
                  <td className="calc-cell-primary"><strong>{primarySymbol}{fmt(calc.totalBuy, priceDec)}</strong></td>
                  <td className="calc-cell-secondary"><strong>{secondarySymbol}{fmt(calc.totalBuyOther, secondaryDec)}</strong></td>
                </tr>
                <tr>
                  <td>1ADR 목표</td>
                  <td className="calc-cell-primary pos">{primarySymbol}{fmt(calc.target1ADR, priceDec)}</td>
                  <td></td>
                </tr>
                <tr>
                  <td>3ADR 목표</td>
                  <td className="calc-cell-primary pos">{primarySymbol}{fmt(calc.target3ADR, priceDec)}</td>
                  <td></td>
                </tr>
                <tr>
                  <td>자산 중 비중</td>
                  <td className={`calc-cell-primary ${calc.overMaxWeight ? "neg" : ""}`}>
                    {pct(calc.weight)}
                  </td>
                  <td></td>
                </tr>
                <tr>
                  <td>최대 비중</td>
                  <td className="calc-cell-primary">{pct(calc.maxW)}</td>
                  <td className="calc-cell-secondary">
                    {calc.overMaxWeight
                      ? <span className="neg">⚠ 초과</span>
                      : <span className="muted small">여유 ₩{fmt(calc.remainingCapacity)}</span>}
                  </td>
                </tr>
              </tbody>
            </table>

            {calc.shares <= 0 && pricePerShare > 0 && adrPct > 0 && (
              <div className="alert alert-warn small" style={{ marginTop: 12 }}>
                ⚠ 손절 예산보다 주당 손절액이 크거나 입력값이 부족합니다. 매수 주 수를 계산할 수 없습니다.
              </div>
            )}
            {calc.overMaxWeight && (
              <div className="alert alert-warn small" style={{ marginTop: 12 }}>
                ⚠ 종목당 최대 비중({pct(calc.maxW)})을 초과합니다. 주 수를 줄이거나 자금을 늘리세요.
              </div>
            )}
          </div>
        </div>
      </section>
    </div>
  );
}

// ============================================================================
// 성과분석 탭
// ============================================================================
function ReportTab({ trades, stats }) {
  // 누적 손익 곡선
  const cumulative = useMemo(() => {
    const sorted = [...stats.closed].sort((a, b) => (a.date || "").localeCompare(b.date || ""));
    let sum = 0;
    return sorted.map((t) => {
      sum += t.pnl || 0;
      return { date: t.date, cumulative: sum, pnl: t.pnl };
    });
  }, [stats.closed]);

  const profitFactor = useMemo(() => {
    const gross = stats.wins.reduce((s, t) => s + (t.pnl || 0), 0);
    const loss = Math.abs(stats.losses.reduce((s, t) => s + (t.pnl || 0), 0));
    return loss > 0 ? (gross / loss).toFixed(2) : "∞";
  }, [stats.wins, stats.losses]);

  return (
    <div className="report-tab">
      <section className="card section-card">
        <h2 className="section-title">성과 분석</h2>
        <div className="kpi-grid">
          <KpiCard label="총 거래" value={String(stats.totalTrades)} sub={`매도 ${stats.closed.length}건`} accent="#3b82f6" />
          <KpiCard label="승률" value={pct(stats.winRate)} sub={`${stats.wins.length}승 / ${stats.losses.length}패`} accent="#10b981" />
          <KpiCard label="평균 익절" value={`₩${fmt(stats.avgWin)}`} sub={`${stats.wins.length}건`} accent="#10b981" />
          <KpiCard label="평균 손절" value={`₩${fmt(stats.avgLoss)}`} sub={`${stats.losses.length}건`} accent="#ef4444" />
          <KpiCard label="손익비" value={String(profitFactor)} sub="익절 / 손절" accent="#8b5cf6" />
          <KpiCard label="총 실현손익" value={`₩${fmt(stats.totalPnl)}`} sub="누적" accent={stats.totalPnl >= 0 ? "#10b981" : "#ef4444"} />
        </div>
      </section>

      {cumulative.length > 0 && (
        <section className="card section-card">
          <h2 className="section-title">누적 손익 곡선</h2>
          <ResponsiveContainer width="100%" height={320}>
            <AreaChart data={cumulative}>
              <defs>
                <linearGradient id="pnlGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#3b82f6" stopOpacity={0.4} />
                  <stop offset="100%" stopColor="#3b82f6" stopOpacity={0} />
                </linearGradient>
              </defs>
              <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
              <XAxis dataKey="date" stroke="#64748b" />
              <YAxis stroke="#64748b" tickFormatter={(v) => `${(v / 10000).toFixed(0)}만`} />
              <Tooltip
                contentStyle={{ background: "#0f172a", border: "1px solid #334155", borderRadius: 8 }}
                formatter={(v) => `₩${fmt(v)}`}
              />
              <Area type="monotone" dataKey="cumulative" stroke="#3b82f6" fill="url(#pnlGrad)" />
            </AreaChart>
          </ResponsiveContainer>
        </section>
      )}
    </div>
  );
}

// ============================================================================
// 설정 탭
// ============================================================================
function SettingsTab({ settings, onSave, onClearAll }) {
  const [form, setForm] = useState(settings);
  useEffect(() => { setForm(settings); }, [settings]);

  const update = (k, v) => setForm((p) => ({ ...p, [k]: v }));

  const handleSubmit = (e) => {
    e.preventDefault();
    onSave({
      totalAsset: Number(form.totalAsset) || 0,
      exchangeRate: Number(form.exchangeRate) || 1400,
      targetRisk: Number(form.targetRisk) || 0.0075,
      maxWeight: Number(form.maxWeight) || 0.2,
    });
  };

  return (
    <section className="card section-card">
      <h2 className="section-title">⚙ 설정</h2>
      <form onSubmit={handleSubmit} className="settings-form">
        <div className="form-row">
          <label className="form-label">총 자산 (KRW)</label>
          <input className="input" type="number" value={form.totalAsset}
            onChange={(e) => update("totalAsset", e.target.value)} placeholder="예: 150000000" />
        </div>
        <div className="form-row">
          <label className="form-label">환율 (USD → KRW)</label>
          <input className="input" type="number" step="0.01" value={form.exchangeRate}
            onChange={(e) => update("exchangeRate", e.target.value)} placeholder="예: 1400" />
        </div>
        <div className="form-row">
          <label className="form-label">목표 손절 리스크 비율</label>
          <input className="input" type="number" step="0.0001" value={form.targetRisk}
            onChange={(e) => update("targetRisk", e.target.value)} placeholder="예: 0.0075 (0.75%)" />
        </div>
        <div className="form-row">
          <label className="form-label">종목당 최대 비중</label>
          <input className="input" type="number" step="0.01" value={form.maxWeight}
            onChange={(e) => update("maxWeight", e.target.value)} placeholder="예: 0.2 (20%)" />
        </div>

        <div className="form-actions">
          <button type="submit" className="btn btn-primary">저장</button>
        </div>
      </form>

      <hr className="divider" />

      <h3 className="section-title">위험 영역</h3>
      <p className="muted small">아래 작업은 되돌릴 수 없습니다.</p>
      <button className="btn btn-danger" onClick={onClearAll} style={{ marginTop: 12 }}>
        ⚠ 모든 거래 데이터 삭제
      </button>
    </section>
  );
}

// ============================================================================
// 거래 추가/수정 모달
// ============================================================================
function TradeModal({ trade, settings, onClose, onSave }) {
  const isEdit = !!trade;
  const [form, setForm] = useState(trade || {
    date: todayStr(),
    name: "",
    currency: "KRW",
    buyPrice: "",
    sellPrice: "",
    currentPrice: "",
    shares: "",
    totalBuy: "",
    stopLossPrice: "",
    strategy: "추세추종",
    sold: false,
    pnl: "",
    exchangeRate: settings.exchangeRate,
  });

  const update = (k, v) => setForm((p) => ({ ...p, [k]: v }));

  const handleSubmit = (e) => {
    e.preventDefault();
    // 빈 숫자값 정리
    const clean = { ...form };
    const numericKeys = ["buyPrice", "sellPrice", "currentPrice", "shares", "totalBuy", "stopLossPrice", "pnl", "exchangeRate"];
    numericKeys.forEach((k) => {
      if (clean[k] === "" || clean[k] == null) clean[k] = null;
      else clean[k] = Number(clean[k]);
    });
    // totalBuy 자동 계산
    if (!clean.totalBuy && clean.buyPrice && clean.shares) {
      const rate = clean.currency === "USD" ? (clean.exchangeRate || settings.exchangeRate) : 1;
      clean.totalBuy = Math.round(clean.buyPrice * clean.shares * rate);
    }
    onSave(clean);
  };

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h3>{isEdit ? "거래 수정" : "거래 추가"}</h3>
          <button className="icon-btn" onClick={onClose}>×</button>
        </div>
        <form onSubmit={handleSubmit} className="modal-body">
          <div className="form-grid">
            <div className="form-row">
              <label className="form-label">날짜</label>
              <input className="input" type="date" value={form.date || ""} onChange={(e) => update("date", e.target.value)} required />
            </div>
            <div className="form-row">
              <label className="form-label">종목명 *</label>
              <input className="input" value={form.name || ""} onChange={(e) => update("name", e.target.value)} required />
            </div>
            <div className="form-row">
              <label className="form-label">통화</label>
              <select className="input" value={form.currency} onChange={(e) => update("currency", e.target.value)}>
                <option value="KRW">KRW (원화)</option>
                <option value="USD">USD (달러)</option>
              </select>
            </div>
            <div className="form-row">
              <label className="form-label">전략</label>
              <input className="input" value={form.strategy || ""} onChange={(e) => update("strategy", e.target.value)} />
            </div>
            <div className="form-row">
              <label className="form-label">매수가</label>
              <input className="input" type="number" step="any" value={form.buyPrice ?? ""} onChange={(e) => update("buyPrice", e.target.value)} />
            </div>
            <div className="form-row">
              <label className="form-label">수량</label>
              <input className="input" type="number" step="any" value={form.shares ?? ""} onChange={(e) => update("shares", e.target.value)} />
            </div>
            <div className="form-row">
              <label className="form-label">현재가</label>
              <input className="input" type="number" step="any" value={form.currentPrice ?? ""} onChange={(e) => update("currentPrice", e.target.value)} />
            </div>
            <div className="form-row">
              <label className="form-label">손절가</label>
              <input className="input" type="number" step="any" value={form.stopLossPrice ?? ""} onChange={(e) => update("stopLossPrice", e.target.value)} />
            </div>
            <div className="form-row">
              <label className="form-label">매수 총액 (KRW, 비우면 자동계산)</label>
              <input className="input" type="number" value={form.totalBuy ?? ""} onChange={(e) => update("totalBuy", e.target.value)} />
            </div>
            {form.currency === "USD" && (
              <div className="form-row">
                <label className="form-label">매수시 환율</label>
                <input className="input" type="number" step="0.01" value={form.exchangeRate ?? ""} onChange={(e) => update("exchangeRate", e.target.value)} />
              </div>
            )}
            <div className="form-row form-row-checkbox">
              <label className="form-label">
                <input type="checkbox" checked={!!form.sold} onChange={(e) => update("sold", e.target.checked)} />
                {" "}매도 완료
              </label>
            </div>
            {form.sold && (
              <>
                <div className="form-row">
                  <label className="form-label">매도가</label>
                  <input className="input" type="number" step="any" value={form.sellPrice ?? ""} onChange={(e) => update("sellPrice", e.target.value)} />
                </div>
                <div className="form-row">
                  <label className="form-label">실현손익 (KRW)</label>
                  <input className="input" type="number" value={form.pnl ?? ""} onChange={(e) => update("pnl", e.target.value)} />
                </div>
              </>
            )}
          </div>
          <div className="modal-footer">
            <button type="button" className="btn btn-ghost" onClick={onClose}>취소</button>
            <button type="submit" className="btn btn-primary">{isEdit ? "수정" : "추가"}</button>
          </div>
        </form>
      </div>
    </div>
  );
}

// ============================================================================
// 복기 모달
// ============================================================================
function ReviewModal({ trade, onClose, onSave }) {
  const [note, setNote] = useState(trade.reviewNote || "");
  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h3>복기 노트 — {trade.name}</h3>
          <button className="icon-btn" onClick={onClose}>×</button>
        </div>
        <div className="modal-body">
          <div className="review-meta">
            <span>📅 {trade.date}</span>
            <span>매수 {fmt(trade.buyPrice, trade.currency === "USD" ? 2 : 0)} {trade.currency}</span>
            {trade.sellPrice && <span>매도 {fmt(trade.sellPrice, trade.currency === "USD" ? 2 : 0)}</span>}
            {trade.pnl != null && <span className={trade.pnl >= 0 ? "pos" : "neg"}>손익 ₩{fmt(trade.pnl)}</span>}
          </div>
          <textarea
            className="input"
            rows={12}
            placeholder="이 거래에서 잘한 점, 아쉬운 점, 다음에 개선할 점을 기록하세요..."
            value={note}
            onChange={(e) => setNote(e.target.value)}
            style={{ marginTop: 12, fontFamily: "inherit", lineHeight: 1.6 }}
          />
        </div>
        <div className="modal-footer">
          <button type="button" className="btn btn-ghost" onClick={onClose}>취소</button>
          <button type="button" className="btn btn-primary" onClick={() => onSave(note)}>저장</button>
        </div>
      </div>
    </div>
  );
}

// ============================================================================
// 글로벌 CSS
// ============================================================================
const GLOBAL_CSS = `
@import url('https://cdn.jsdelivr.net/gh/orioncactus/pretendard/dist/web/static/pretendard.css');
* { box-sizing: border-box; margin: 0; padding: 0; }
html, body, #root { height: 100%; }
body {
  background: linear-gradient(145deg, #0a0e17 0%, #111927 40%, #0d1520 100%);
  color: #e2e8f0;
  font-family: 'Pretendard', 'Noto Sans KR', -apple-system, sans-serif;
  min-height: 100vh;
}
::-webkit-scrollbar { width: 6px; height: 6px; }
::-webkit-scrollbar-track { background: transparent; }
::-webkit-scrollbar-thumb { background: #334155; border-radius: 3px; }
input, select, textarea, button { font-family: inherit; }

@keyframes fadeUp { from { opacity: 0; transform: translateY(16px); } to { opacity: 1; transform: translateY(0); } }
@keyframes spin { to { transform: rotate(360deg); } }

.app-root { min-height: 100vh; }

/* 헤더 */
.header {
  background: rgba(10,14,23,0.85);
  backdrop-filter: blur(20px);
  border-bottom: 1px solid rgba(148,163,184,0.08);
  position: sticky;
  top: 0;
  z-index: 50;
}
.header-inner {
  max-width: 1400px;
  margin: 0 auto;
  padding: 16px 24px;
  display: flex;
  justify-content: space-between;
  align-items: center;
}
.brand { display: flex; align-items: center; gap: 12px; }
.brand-logo { font-size: 32px; }
.brand-title { font-size: 22px; font-weight: 800; background: linear-gradient(135deg, #60a5fa, #a78bfa); -webkit-background-clip: text; background-clip: text; -webkit-text-fill-color: transparent; }
.brand-sub { font-size: 12px; color: #64748b; margin-top: 2px; }

.header-status { display: flex; align-items: center; gap: 8px; }
.status-dot { display: inline-block; width: 8px; height: 8px; border-radius: 50%; }
.status-dot.ok { background: #10b981; box-shadow: 0 0 8px #10b981; }
.status-dot.bad { background: #ef4444; }
.status-label { font-size: 12px; color: #64748b; margin-right: 8px; }

.tabs {
  max-width: 1400px;
  margin: 0 auto;
  padding: 0 24px 12px;
  display: flex;
  gap: 4px;
  overflow-x: auto;
}
.tab-btn {
  padding: 10px 16px;
  background: transparent;
  border: 1px solid transparent;
  border-radius: 10px;
  color: #94a3b8;
  cursor: pointer;
  font-size: 14px;
  font-weight: 600;
  white-space: nowrap;
  display: flex;
  align-items: center;
  gap: 6px;
  transition: all 0.2s;
}
.tab-btn:hover { color: #e2e8f0; background: rgba(148,163,184,0.05); }
.tab-btn.active { color: #60a5fa; background: rgba(59,130,246,0.1); border-color: rgba(59,130,246,0.25); }
.tab-icon { font-size: 14px; }

/* 메인 */
.main {
  max-width: 1400px;
  margin: 0 auto;
  padding: 24px;
}

/* 카드 */
.card {
  background: linear-gradient(135deg, rgba(30,41,59,0.7) 0%, rgba(15,23,42,0.9) 100%);
  border: 1px solid rgba(148,163,184,0.08);
  border-radius: 16px;
  backdrop-filter: blur(20px);
  padding: 20px;
}
.section-card { margin-bottom: 20px; animation: fadeUp 0.4s ease both; }
.section-header { display: flex; justify-content: space-between; align-items: center; margin-bottom: 16px; flex-wrap: wrap; gap: 12px; }
.section-actions { display: flex; gap: 12px; align-items: center; flex-wrap: wrap; }
.section-title { font-size: 16px; font-weight: 700; color: #e2e8f0; margin-bottom: 12px; display: flex; align-items: center; gap: 8px; }

/* KPI */
.kpi-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(180px, 1fr));
  gap: 12px;
  margin-bottom: 20px;
}
.kpi-card {
  padding: 16px;
  border-top: 3px solid #3b82f6;
  animation: fadeUp 0.5s ease both;
}
.kpi-label { font-size: 12px; color: #64748b; font-weight: 600; margin-bottom: 8px; }
.kpi-value { font-size: 22px; font-weight: 800; color: #f1f5f9; margin-bottom: 4px; }
.kpi-sub { font-size: 11px; color: #64748b; }

/* 차트 그리드 */
.chart-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 16px;
}
@media (max-width: 900px) { .chart-grid { grid-template-columns: 1fr; } }

/* 보유 카드 */
.holding-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(180px, 1fr));
  gap: 12px;
}
.holding-card {
  background: rgba(15,23,42,0.5);
  border: 1px solid rgba(148,163,184,0.1);
  border-radius: 12px;
  padding: 14px;
  transition: all 0.2s;
}
.holding-card:hover { border-color: rgba(59,130,246,0.3); transform: translateY(-2px); }
.holding-head { display: flex; justify-content: space-between; align-items: center; margin-bottom: 8px; }
.holding-name { font-weight: 700; font-size: 14px; }
.holding-price { font-size: 13px; color: #94a3b8; }
.holding-total { font-size: 16px; font-weight: 700; color: #f1f5f9; margin-top: 4px; }
.holding-pnl { font-size: 13px; font-weight: 600; margin-top: 6px; }
.holding-pnl.pos { color: #10b981; }
.holding-pnl.neg { color: #ef4444; }

/* 버튼 */
.btn { padding: 10px 18px; border-radius: 10px; border: none; cursor: pointer; font-weight: 600; font-size: 14px; transition: all 0.2s; }
.btn:disabled { opacity: 0.5; cursor: not-allowed; }
.btn-primary { background: linear-gradient(135deg, #3b82f6 0%, #2563eb 100%); color: white; }
.btn-primary:hover:not(:disabled) { transform: translateY(-1px); box-shadow: 0 8px 25px rgba(59,130,246,0.3); }
.btn-ghost { background: rgba(148,163,184,0.1); color: #94a3b8; border: 1px solid rgba(148,163,184,0.15); }
.btn-ghost:hover:not(:disabled) { background: rgba(148,163,184,0.15); color: #e2e8f0; }
.btn-danger { background: rgba(239,68,68,0.15); color: #f87171; border: 1px solid rgba(239,68,68,0.2); }
.btn-danger:hover:not(:disabled) { background: rgba(239,68,68,0.25); }

.icon-btn {
  background: transparent;
  border: 1px solid rgba(148,163,184,0.15);
  color: #94a3b8;
  width: 30px; height: 30px;
  border-radius: 8px;
  cursor: pointer;
  font-size: 14px;
  transition: all 0.2s;
}
.icon-btn:hover { background: rgba(148,163,184,0.1); color: #e2e8f0; }
.icon-btn.danger:hover { background: rgba(239,68,68,0.15); color: #f87171; border-color: rgba(239,68,68,0.3); }

.row-actions { display: flex; gap: 6px; }

/* 필터 */
.filter-tabs { display: flex; gap: 4px; background: rgba(15,23,42,0.5); padding: 4px; border-radius: 10px; }
.filter-btn {
  padding: 6px 14px;
  border: none;
  background: transparent;
  color: #94a3b8;
  font-size: 13px;
  font-weight: 600;
  cursor: pointer;
  border-radius: 8px;
  transition: all 0.2s;
}
.filter-btn.active { background: rgba(59,130,246,0.2); color: #60a5fa; }

/* 입력 */
.input {
  width: 100%;
  padding: 10px 14px;
  border-radius: 10px;
  border: 1px solid rgba(148,163,184,0.15);
  background: rgba(15,23,42,0.8);
  color: #e2e8f0;
  font-size: 14px;
  outline: none;
  transition: border-color 0.2s;
}
.input:focus { border-color: #3b82f6; }
.form-label { display: block; font-size: 12px; color: #94a3b8; margin-bottom: 6px; font-weight: 600; }
.form-row { margin-bottom: 12px; }
.form-row-checkbox { display: flex; align-items: center; gap: 8px; }

/* 테이블 */
.table-wrap { overflow-x: auto; }
.data-table { width: 100%; border-collapse: collapse; font-size: 13px; }
.data-table th, .data-table td { padding: 10px 12px; text-align: left; border-bottom: 1px solid rgba(148,163,184,0.08); }
.data-table th { color: #64748b; font-weight: 600; font-size: 12px; text-transform: uppercase; letter-spacing: 0.5px; background: rgba(15,23,42,0.4); }
.data-table tr:hover { background: rgba(59,130,246,0.04); }
.row-sold { opacity: 0.7; }
.pos { color: #10b981; font-weight: 600; }
.neg { color: #ef4444; font-weight: 600; }

/* 뱃지 */
.badge { display: inline-block; padding: 2px 8px; border-radius: 6px; font-size: 11px; font-weight: 700; }
.badge-krw { background: rgba(16,185,129,0.15); color: #34d399; }
.badge-usd { background: rgba(59,130,246,0.15); color: #60a5fa; }
.badge-success { background: rgba(16,185,129,0.2); color: #34d399; padding: 4px 10px; }
.badge-ai {
  display: inline-block;
  margin-left: 6px;
  padding: 1px 6px;
  border-radius: 4px;
  font-size: 10px;
  font-weight: 800;
  background: linear-gradient(135deg, #8b5cf6, #ec4899);
  color: white;
}
.status-chip { padding: 3px 10px; border-radius: 8px; font-size: 11px; font-weight: 600; }
.status-holding { background: rgba(59,130,246,0.15); color: #60a5fa; }
.status-closed { background: rgba(148,163,184,0.15); color: #94a3b8; }

/* 모달 */
.modal-overlay {
  position: fixed; inset: 0;
  background: rgba(0,0,0,0.7);
  backdrop-filter: blur(8px);
  display: flex; align-items: center; justify-content: center;
  z-index: 100;
  padding: 16px;
  animation: fadeUp 0.2s ease;
}
.modal {
  background: linear-gradient(135deg, #1e293b 0%, #0f172a 100%);
  border: 1px solid rgba(148,163,184,0.15);
  border-radius: 16px;
  width: 100%;
  max-width: 720px;
  max-height: 90vh;
  overflow: auto;
}
.modal-header {
  padding: 18px 22px;
  border-bottom: 1px solid rgba(148,163,184,0.1);
  display: flex; justify-content: space-between; align-items: center;
  position: sticky; top: 0;
  background: inherit;
}
.modal-header h3 { font-size: 16px; font-weight: 700; }
.modal-body { padding: 22px; }
.modal-footer {
  padding: 16px 22px;
  border-top: 1px solid rgba(148,163,184,0.1);
  display: flex; justify-content: flex-end; gap: 10px;
}
.form-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 14px;
}
@media (max-width: 600px) { .form-grid { grid-template-columns: 1fr; } }

/* AI 탭 */
.ai-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 20px;
}
@media (max-width: 900px) { .ai-grid { grid-template-columns: 1fr; } }

.drop-zone {
  border: 2px dashed rgba(148,163,184,0.25);
  border-radius: 12px;
  min-height: 280px;
  display: flex; align-items: center; justify-content: center;
  cursor: pointer;
  transition: all 0.2s;
  background: rgba(15,23,42,0.4);
  padding: 16px;
}
.drop-zone:hover { border-color: rgba(59,130,246,0.5); background: rgba(59,130,246,0.05); }
.drop-zone.has-image { border-style: solid; padding: 8px; }
.drop-placeholder { text-align: center; }
.drop-icon { font-size: 48px; margin-bottom: 12px; }
.preview-img { max-width: 100%; max-height: 380px; border-radius: 8px; }

.ai-actions { display: flex; gap: 12px; margin-top: 16px; }

.ai-result-wrap { min-height: 280px; }
.loading-card, .placeholder-card, .result-card {
  background: rgba(15,23,42,0.5);
  border: 1px solid rgba(148,163,184,0.1);
  border-radius: 12px;
  padding: 20px;
  height: 100%;
}
.loading-card { display: flex; flex-direction: column; align-items: center; justify-content: center; text-align: center; }
.result-header { display: flex; justify-content: space-between; align-items: center; margin-bottom: 12px; }
.result-header h3 { font-size: 16px; color: #34d399; }

.extracted-list { display: flex; flex-direction: column; gap: 8px; }
.extracted-item {
  background: rgba(15,23,42,0.6);
  border: 1px solid rgba(148,163,184,0.08);
  border-radius: 8px;
  padding: 10px 12px;
}
.extracted-main { display: flex; align-items: center; gap: 8px; margin-bottom: 4px; }
.extracted-detail { font-size: 12px; }

/* Alert */
.alert {
  padding: 12px 16px;
  border-radius: 10px;
  margin-bottom: 16px;
  font-size: 14px;
}
.alert-warn { background: rgba(245,158,11,0.1); border: 1px solid rgba(245,158,11,0.3); color: #fbbf24; }
.alert-error { background: rgba(239,68,68,0.1); border: 1px solid rgba(239,68,68,0.3); color: #f87171; }
.alert.small { font-size: 12px; padding: 8px 12px; }

/* Empty */
.empty-state, .empty-state-inner, .empty-state-card {
  text-align: center;
  padding: 48px 24px;
  color: #64748b;
}
.empty-state-card .empty-icon { font-size: 48px; margin-bottom: 16px; }
.empty-state-card h3 { color: #e2e8f0; margin-bottom: 8px; font-size: 18px; }
.empty-state-card p { font-size: 14px; line-height: 1.6; }
.muted { color: #64748b; }
.small { font-size: 12px; }

/* 복기 */
.review-list { display: flex; flex-direction: column; gap: 10px; }
.review-item {
  background: rgba(15,23,42,0.5);
  border: 1px solid rgba(148,163,184,0.1);
  border-radius: 10px;
  padding: 14px;
  cursor: pointer;
  transition: all 0.2s;
}
.review-item:hover { border-color: rgba(59,130,246,0.3); }
.review-head { display: flex; gap: 12px; align-items: center; margin-bottom: 6px; flex-wrap: wrap; }
.review-note { font-size: 13px; color: #94a3b8; line-height: 1.6; white-space: pre-wrap; }
.review-meta { display: flex; gap: 16px; flex-wrap: wrap; font-size: 13px; color: #94a3b8; }

/* 설정 폼 */
.settings-form { max-width: 500px; }
.form-actions { margin-top: 16px; }
.divider { border: none; border-top: 1px solid rgba(148,163,184,0.1); margin: 32px 0 20px; }

/* 스피너 */
.spinner {
  width: 32px; height: 32px;
  border: 3px solid rgba(148,163,184,0.2);
  border-top-color: #60a5fa;
  border-radius: 50%;
  animation: spin 0.8s linear infinite;
  margin: 0 auto 12px;
}

/* 계산기 */
.calc-tab { animation: fadeUp 0.4s ease both; }
.calc-header { display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 12px; margin-bottom: 6px; }
.calc-badge {
  display: inline-block;
  padding: 4px 12px;
  border-radius: 999px;
  background: linear-gradient(135deg, rgba(139,92,246,0.15), rgba(236,72,153,0.15));
  border: 1px solid rgba(139,92,246,0.3);
  color: #a78bfa;
  font-size: 12px;
  font-weight: 700;
}
.calc-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 20px;
}
@media (max-width: 1000px) { .calc-grid { grid-template-columns: 1fr; } }

.calc-section {
  background: rgba(15,23,42,0.4);
  border: 1px solid rgba(148,163,184,0.08);
  border-radius: 12px;
  padding: 16px;
  margin-bottom: 14px;
}
.calc-section-title {
  font-size: 13px;
  font-weight: 700;
  color: #60a5fa;
  margin-bottom: 14px;
  padding-bottom: 8px;
  border-bottom: 1px solid rgba(96,165,250,0.15);
  display: flex; align-items: center; gap: 6px;
}
.calc-row { margin-bottom: 12px; }
.calc-row label, .calc-row-2col label {
  display: block;
  font-size: 12px;
  color: #94a3b8;
  margin-bottom: 6px;
  font-weight: 600;
}
.calc-row-2col {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 12px;
  margin-bottom: 12px;
}

.quote-input-row { display: flex; gap: 8px; }
.quote-input-row .input { flex: 1; }
.quote-msg {
  margin-top: 8px;
  padding: 8px 12px;
  border-radius: 8px;
  font-size: 12px;
  line-height: 1.5;
}
.quote-error { background: rgba(239,68,68,0.1); border: 1px solid rgba(239,68,68,0.25); color: #f87171; }
.quote-success { background: rgba(16,185,129,0.1); border: 1px solid rgba(16,185,129,0.25); color: #34d399; }

.calc-actions { margin-top: 8px; }

.calc-results {
  background: linear-gradient(135deg, rgba(30,41,59,0.5), rgba(15,23,42,0.7));
  border: 1px solid rgba(148,163,184,0.1);
  border-radius: 12px;
  padding: 16px;
  height: fit-content;
}
.calc-table {
  width: 100%;
  border-collapse: collapse;
  font-size: 13px;
}
.calc-table tr { transition: background 0.15s; }
.calc-table tbody tr:hover { background: rgba(96,165,250,0.04); }
.calc-table td {
  padding: 10px 12px;
  border-bottom: 1px solid rgba(148,163,184,0.06);
  color: #cbd5e1;
}
.calc-table td:first-child { color: #94a3b8; font-weight: 500; }
.calc-cell-primary { text-align: right; font-variant-numeric: tabular-nums; font-weight: 600; color: #e2e8f0; }
.calc-cell-secondary { text-align: right; font-variant-numeric: tabular-nums; color: #64748b; font-size: 12px; }
.calc-section-row td {
  background: rgba(59,130,246,0.08);
  color: #60a5fa !important;
  font-weight: 700;
  font-size: 12px;
  text-transform: uppercase;
  letter-spacing: 0.5px;
  padding: 8px 12px;
}
.calc-highlight-row td {
  background: rgba(245,158,11,0.06);
  border-top: 1px solid rgba(245,158,11,0.2);
  border-bottom: 1px solid rgba(245,158,11,0.2);
}
.calc-highlight-row .calc-cell-primary { color: #fbbf24; }

/* 토스트 */
.toast {
  position: fixed;
  top: 24px;
  right: 24px;
  padding: 14px 22px;
  border-radius: 10px;
  font-size: 14px;
  font-weight: 600;
  z-index: 200;
  animation: fadeUp 0.3s ease;
  backdrop-filter: blur(20px);
  box-shadow: 0 10px 40px rgba(0,0,0,0.4);
}
.toast-info { background: rgba(59,130,246,0.95); color: white; }
.toast-success { background: rgba(16,185,129,0.95); color: white; }
.toast-error { background: rgba(239,68,68,0.95); color: white; }
`;
