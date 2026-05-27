import pg from 'pg';
const { Pool } = pg;

// Railway는 DATABASE_URL 환경변수를 자동으로 주입
const connectionString = process.env.DATABASE_URL;

if (!connectionString) {
  console.warn('⚠️  DATABASE_URL이 설정되지 않았습니다. Railway PostgreSQL 플러그인을 추가하세요.');
}

export const pool = new Pool({
  connectionString,
  // Railway 내부 네트워크가 아니면 SSL 필요
  ssl: connectionString && connectionString.includes('railway')
    ? { rejectUnauthorized: false }
    : false,
});

export async function initDb() {
  if (!connectionString) {
    throw new Error('DATABASE_URL이 필요합니다.');
  }

  // settings 테이블 - 단일 row (id=1)
  await pool.query(`
    CREATE TABLE IF NOT EXISTS settings (
      id INTEGER PRIMARY KEY DEFAULT 1,
      total_asset BIGINT NOT NULL DEFAULT 0,
      exchange_rate NUMERIC(10,2) NOT NULL DEFAULT 1400,
      target_risk NUMERIC(6,4) NOT NULL DEFAULT 0.0075,
      max_weight NUMERIC(6,4) NOT NULL DEFAULT 0.2,
      updated_at TIMESTAMPTZ DEFAULT NOW(),
      CONSTRAINT singleton CHECK (id = 1)
    );
  `);

  // trades 테이블
  await pool.query(`
    CREATE TABLE IF NOT EXISTS trades (
      id SERIAL PRIMARY KEY,
      date DATE NOT NULL,
      name TEXT NOT NULL,
      currency TEXT NOT NULL DEFAULT 'KRW',
      buy_price NUMERIC(18,4),
      sell_price NUMERIC(18,4),
      current_price NUMERIC(18,4),
      exchange_rate NUMERIC(10,2),
      adr NUMERIC(10,6),
      stop_loss_per_share NUMERIC(18,4),
      shares NUMERIC(18,4),
      weight NUMERIC(10,6),
      adr_break BOOLEAN DEFAULT false,
      total_buy NUMERIC(18,2),
      stop_loss_price NUMERIC(18,4),
      target_3adr NUMERIC(18,4),
      strategy TEXT,
      sold BOOLEAN DEFAULT false,
      pnl NUMERIC(18,2),
      review_note TEXT DEFAULT '',
      source TEXT DEFAULT 'manual',
      created_at TIMESTAMPTZ DEFAULT NOW(),
      updated_at TIMESTAMPTZ DEFAULT NOW()
    );
  `);

  // 빈 settings 기본값 삽입 (id=1 row가 없으면)
  await pool.query(`
    INSERT INTO settings (id, total_asset, exchange_rate, target_risk, max_weight)
    VALUES (1, 0, 1400, 0.0075, 0.2)
    ON CONFLICT (id) DO NOTHING;
  `);

  console.log('✅ DB 스키마 초기화 완료');
}

// JS 객체 ↔ DB row 변환 헬퍼
export function rowToTrade(r) {
  if (!r) return null;
  return {
    id: r.id,
    date: r.date instanceof Date ? r.date.toISOString().slice(0, 10) : r.date,
    name: r.name,
    currency: r.currency,
    buyPrice: r.buy_price !== null ? Number(r.buy_price) : null,
    sellPrice: r.sell_price !== null ? Number(r.sell_price) : null,
    currentPrice: r.current_price !== null ? Number(r.current_price) : null,
    exchangeRate: r.exchange_rate !== null ? Number(r.exchange_rate) : null,
    adr: r.adr !== null ? Number(r.adr) : null,
    stopLossPerShare: r.stop_loss_per_share !== null ? Number(r.stop_loss_per_share) : null,
    shares: r.shares !== null ? Number(r.shares) : null,
    weight: r.weight !== null ? Number(r.weight) : null,
    adrBreak: r.adr_break,
    totalBuy: r.total_buy !== null ? Number(r.total_buy) : null,
    stopLossPrice: r.stop_loss_price !== null ? Number(r.stop_loss_price) : null,
    target3adr: r.target_3adr !== null ? Number(r.target_3adr) : null,
    strategy: r.strategy,
    sold: r.sold,
    pnl: r.pnl !== null ? Number(r.pnl) : null,
    reviewNote: r.review_note || '',
    source: r.source || 'manual',
  };
}

export function rowToSettings(r) {
  if (!r) return null;
  return {
    totalAsset: Number(r.total_asset),
    exchangeRate: Number(r.exchange_rate),
    targetRisk: Number(r.target_risk),
    maxWeight: Number(r.max_weight),
  };
}
