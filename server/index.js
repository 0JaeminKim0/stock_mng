import express from 'express';
import cors from 'cors';
import multer from 'multer';
import path from 'path';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';
import { pool, initDb, rowToTrade, rowToSettings } from './db.js';
import { extractTradesFromImage } from './llm.js';
import { getQuoteWithADR, resolveSymbol } from './quotes.js';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = process.env.PORT || 3000;

app.use(cors());
app.use(express.json({ limit: '10mb' }));

// Multer: 메모리 저장 (이미지를 곧바로 OpenAI로 전송, 디스크에 저장 안 함)
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 15 * 1024 * 1024 }, // 15MB
  fileFilter: (req, file, cb) => {
    if (file.mimetype.startsWith('image/')) cb(null, true);
    else cb(new Error('이미지 파일만 업로드 가능합니다.'));
  },
});

// DB 가용성 체크 (요청별로 한번씩만 캐싱하지 않고 가볍게)
async function isDbAvailable() {
  if (!process.env.DATABASE_URL) return false;
  try {
    await pool.query('SELECT 1');
    return true;
  } catch {
    return false;
  }
}

// ============== Health ==============
app.get('/api/health', async (req, res) => {
  const db = await isDbAvailable();
  res.json({
    ok: db,
    db,
    openai: !!process.env.OPENAI_API_KEY,
    hasDbUrl: !!process.env.DATABASE_URL,
    time: new Date().toISOString(),
  });
});

// DB 미연결 시 사용할 가드 미들웨어
function requireDb(req, res, next) {
  if (!process.env.DATABASE_URL) {
    return res.status(503).json({
      error: 'DATABASE_URL이 설정되지 않았습니다. Railway에서 PostgreSQL 플러그인을 추가하세요.',
    });
  }
  next();
}

// ============== Settings ==============
app.get('/api/settings', async (req, res) => {
  const DEFAULT = { totalAsset: 0, exchangeRate: 1400, targetRisk: 0.0075, maxWeight: 0.2 };
  if (!process.env.DATABASE_URL) return res.json(DEFAULT);
  try {
    const { rows } = await pool.query('SELECT * FROM settings WHERE id = 1');
    res.json(rowToSettings(rows[0]) || DEFAULT);
  } catch (e) {
    // DB 일시 장애 시에도 기본값으로 응답
    console.error('GET /api/settings error:', e.message);
    res.json(DEFAULT);
  }
});

app.put('/api/settings', requireDb, async (req, res) => {
  try {
    const { totalAsset = 0, exchangeRate = 1400, targetRisk = 0.0075, maxWeight = 0.2 } = req.body || {};
    const { rows } = await pool.query(
      `UPDATE settings
       SET total_asset = $1, exchange_rate = $2, target_risk = $3, max_weight = $4, updated_at = NOW()
       WHERE id = 1
       RETURNING *`,
      [totalAsset, exchangeRate, targetRisk, maxWeight]
    );
    res.json(rowToSettings(rows[0]));
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

// ============== Trades ==============
app.get('/api/trades', async (req, res) => {
  if (!process.env.DATABASE_URL) return res.json([]);
  try {
    const { rows } = await pool.query('SELECT * FROM trades ORDER BY date DESC, id DESC');
    res.json(rows.map(rowToTrade));
  } catch (e) {
    console.error('GET /api/trades error:', e.message);
    res.json([]);
  }
});

const TRADE_COLUMNS = [
  ['date', 'date'],
  ['name', 'name'],
  ['currency', 'currency'],
  ['buyPrice', 'buy_price'],
  ['sellPrice', 'sell_price'],
  ['currentPrice', 'current_price'],
  ['exchangeRate', 'exchange_rate'],
  ['adr', 'adr'],
  ['stopLossPerShare', 'stop_loss_per_share'],
  ['shares', 'shares'],
  ['weight', 'weight'],
  ['adrBreak', 'adr_break'],
  ['totalBuy', 'total_buy'],
  ['stopLossPrice', 'stop_loss_price'],
  ['target3adr', 'target_3adr'],
  ['strategy', 'strategy'],
  ['sold', 'sold'],
  ['pnl', 'pnl'],
  ['reviewNote', 'review_note'],
  ['source', 'source'],
];

function buildInsertParams(body) {
  const cols = [];
  const placeholders = [];
  const values = [];
  let i = 1;
  for (const [jsKey, dbCol] of TRADE_COLUMNS) {
    if (body[jsKey] !== undefined) {
      cols.push(dbCol);
      placeholders.push(`$${i++}`);
      values.push(body[jsKey] === '' ? null : body[jsKey]);
    }
  }
  return { cols, placeholders, values };
}

app.post('/api/trades', requireDb, async (req, res) => {
  try {
    const body = req.body || {};
    if (!body.date) body.date = new Date().toISOString().slice(0, 10);
    if (!body.name) return res.status(400).json({ error: '종목명은 필수입니다.' });
    if (!body.currency) body.currency = 'KRW';

    const { cols, placeholders, values } = buildInsertParams(body);
    const sql = `INSERT INTO trades (${cols.join(',')}) VALUES (${placeholders.join(',')}) RETURNING *`;
    const { rows } = await pool.query(sql, values);
    res.json(rowToTrade(rows[0]));
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

app.put('/api/trades/:id', requireDb, async (req, res) => {
  try {
    const id = parseInt(req.params.id, 10);
    const body = req.body || {};
    const sets = [];
    const values = [];
    let i = 1;
    for (const [jsKey, dbCol] of TRADE_COLUMNS) {
      if (body[jsKey] !== undefined) {
        sets.push(`${dbCol} = $${i++}`);
        values.push(body[jsKey] === '' ? null : body[jsKey]);
      }
    }
    if (sets.length === 0) return res.status(400).json({ error: '수정할 필드가 없습니다.' });
    sets.push(`updated_at = NOW()`);
    values.push(id);
    const sql = `UPDATE trades SET ${sets.join(',')} WHERE id = $${i} RETURNING *`;
    const { rows } = await pool.query(sql, values);
    if (rows.length === 0) return res.status(404).json({ error: '거래를 찾을 수 없습니다.' });
    res.json(rowToTrade(rows[0]));
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

app.delete('/api/trades/:id', requireDb, async (req, res) => {
  try {
    const id = parseInt(req.params.id, 10);
    await pool.query('DELETE FROM trades WHERE id = $1', [id]);
    res.json({ ok: true });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

// 전체 데이터 삭제 (초기화용)
app.post('/api/trades/clear-all', requireDb, async (req, res) => {
  try {
    await pool.query('TRUNCATE trades RESTART IDENTITY');
    res.json({ ok: true });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

// ============== LLM 이미지 분석 ==============
// 스크린샷 업로드 → LLM 분석 → DB에 trades 자동 삽입
app.post('/api/ai/analyze-screenshot', requireDb, upload.single('screenshot'), async (req, res) => {
  try {
    if (!req.file) return res.status(400).json({ error: '이미지 파일이 필요합니다.' });
    if (!process.env.OPENAI_API_KEY) {
      return res.status(500).json({ error: 'OPENAI_API_KEY가 설정되지 않았습니다. Railway Variables를 확인하세요.' });
    }

    const userHint = req.body?.hint || '';
    const autoSave = req.body?.autoSave !== 'false'; // 기본 true

    const result = await extractTradesFromImage(req.file.buffer, req.file.mimetype, userHint);

    // settings에서 환율 가져오기 (USD totalBuy 계산용)
    const { rows: settingsRows } = await pool.query('SELECT * FROM settings WHERE id = 1');
    const settings = rowToSettings(settingsRows[0]) || { exchangeRate: 1400 };

    let inserted = [];
    if (autoSave && result.trades.length > 0) {
      for (const t of result.trades) {
        // totalBuy 자동 계산 (없으면)
        let totalBuy = t.totalBuy;
        if (totalBuy == null && t.buyPrice && t.shares) {
          const rate = t.currency === 'USD' ? settings.exchangeRate : 1;
          totalBuy = Math.round(t.buyPrice * t.shares * rate);
        }

        const body = {
          date: t.date || new Date().toISOString().slice(0, 10),
          name: t.name || '미상',
          currency: t.currency || 'KRW',
          buyPrice: t.buyPrice ?? null,
          currentPrice: t.currentPrice ?? null,
          shares: t.shares ?? null,
          totalBuy: totalBuy ?? null,
          exchangeRate: t.currency === 'USD' ? settings.exchangeRate : null,
          strategy: t.strategy || '추세추종',
          sold: !!t.sold,
          pnl: t.pnl ?? null,
          source: 'ai-screenshot',
        };
        const { cols, placeholders, values } = buildInsertParams(body);
        const sql = `INSERT INTO trades (${cols.join(',')}) VALUES (${placeholders.join(',')}) RETURNING *`;
        const { rows } = await pool.query(sql, values);
        inserted.push(rowToTrade(rows[0]));
      }
    }

    res.json({
      ok: true,
      extracted: result.trades,
      summary: result.summary,
      warnings: result.warnings,
      inserted,
      insertedCount: inserted.length,
    });
  } catch (e) {
    console.error('AI 분석 오류:', e);
    res.status(500).json({ error: e.message });
  }
});

// ============== 종목 시세 + ADR 자동 계산 ==============
// 5분 캐시 (Yahoo 호출 줄이기)
const quoteCache = new Map();
const QUOTE_TTL = 5 * 60 * 1000;

app.get('/api/quote', async (req, res) => {
  try {
    const q = req.query.q;
    if (!q) return res.status(400).json({ error: '종목명 또는 티커가 필요합니다.' });

    const cacheKey = String(q).trim().toLowerCase();
    const cached = quoteCache.get(cacheKey);
    if (cached && Date.now() - cached.t < QUOTE_TTL) {
      return res.json({ ...cached.data, cached: true });
    }

    const data = await getQuoteWithADR(q);
    quoteCache.set(cacheKey, { t: Date.now(), data });
    res.json(data);
  } catch (e) {
    console.error('/api/quote error:', e.message);
    res.status(404).json({ error: e.message });
  }
});

// ============== 정적 파일 (프로덕션) ==============
const clientDistPath = path.resolve(__dirname, '..', 'dist');
app.use(express.static(clientDistPath));

// SPA 폴백
app.get(/^(?!\/api\/).*/, (req, res) => {
  res.sendFile(path.join(clientDistPath, 'index.html'), (err) => {
    if (err) res.status(404).send('Not Found - 클라이언트 빌드가 없습니다. npm run build 실행하세요.');
  });
});

// ============== 시작 ==============
(async () => {
  // DB 초기화는 best-effort: 실패해도 서버는 시작
  if (process.env.DATABASE_URL) {
    try {
      await initDb();
    } catch (e) {
      console.error('⚠️  DB 초기화 실패 (서버는 계속 실행):', e.message);
    }
  } else {
    console.warn('⚠️  DATABASE_URL 없음 - DB 기능 비활성화');
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`🚀 서버 실행: http://0.0.0.0:${PORT}`);
    console.log(`   OpenAI: ${process.env.OPENAI_API_KEY ? '✅' : '❌ (스크린샷 분석 비활성화)'}`);
    console.log(`   DB:     ${process.env.DATABASE_URL ? '✅' : '❌'}`);
  });
})();
