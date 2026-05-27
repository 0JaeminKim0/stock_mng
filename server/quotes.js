// Yahoo Finance 무인증 API를 사용한 종목 시세/ADR 자동 계산 모듈
//
// ADR 공식 (추세추종 표준):
//   ADR% = AVG( (High - Low) / Low ) over N days
//   기본 N = 20거래일

const DEFAULT_PERIOD_DAYS = 20;

// 한국 주식 자주 쓰이는 종목명 → 티커 매핑 (필요 시 사용자가 직접 티커 입력하면 됨)
// 한국 종목은 .KS (코스피) / .KQ (코스닥) 접미사 필요
const KR_NAME_MAP = {
  '삼성전자': '005930.KS',
  'SK하이닉스': '000660.KS',
  '카카오': '035720.KS',
  '네이버': '035420.KS',
  'NAVER': '035420.KS',
  'LG에너지솔루션': '373220.KS',
  '셀트리온': '068270.KS',
  '현대차': '005380.KS',
  '기아': '000270.KS',
  '포스코홀딩스': '005490.KS',
  'POSCO홀딩스': '005490.KS',
  'KB금융': '105560.KS',
  '신한지주': '055550.KS',
  '하나금융지주': '086790.KS',
  '심텍': '222800.KQ',
  '컨텍': '451760.KQ',
  'MK전자': '033160.KQ',
  '에코프로': '086520.KQ',
  '에코프로비엠': '247540.KQ',
  '엘앤에프': '066970.KQ',
  '알테오젠': '196170.KQ',
  '리노공업': '058470.KQ',
  'HLB': '028300.KQ',
  '레인보우로보틱스': '277810.KQ',
};

// 미국 주식 한글명 → 티커
const US_NAME_MAP = {
  '테슬라': 'TSLA',
  '엔비디아': 'NVDA',
  '애플': 'AAPL',
  '마이크로소프트': 'MSFT',
  '구글': 'GOOGL',
  '알파벳': 'GOOGL',
  '알파벳 A': 'GOOGL',
  '알파벳A': 'GOOGL',
  '알파벳 C': 'GOOG',
  '아마존': 'AMZN',
  '메타': 'META',
  '페이스북': 'META',
  '넷플릭스': 'NFLX',
  '버크셔해서웨이': 'BRK-B',
  'AMD': 'AMD',
  '인텔': 'INTC',
  '브로드컴': 'AVGO',
  '오라클': 'ORCL',
  '세일즈포스': 'CRM',
  '팔란티어': 'PLTR',
  '쿠팡': 'CPNG',
  '데스티니 테크': 'DXYZ',
  '데스티니테크': 'DXYZ',
  'BITU': 'BITU',
  '코인베이스': 'COIN',
  '마이크로스트래티지': 'MSTR',
  'SPY': 'SPY',
  'QQQ': 'QQQ',
};

/**
 * 종목명 또는 티커를 받아 Yahoo Finance용 심볼로 정규화
 * - 이미 티커 형태(영문 대문자 + 점 포함 가능)면 그대로
 * - 한글 이름이면 매핑 시도
 * - 6자리 숫자면 한국 종목으로 추정 → Yahoo Search로 KS/KQ 결정
 */
export async function resolveSymbol(input) {
  if (!input) return null;
  const q = String(input).trim();

  // 1. 이미 Yahoo 형식 (영문/.KS/.KQ/숫자 등)
  if (/^[A-Z0-9.\-=^]+$/i.test(q) && !/^[0-9]{4,6}$/.test(q)) {
    return { symbol: q.toUpperCase(), source: 'direct' };
  }

  // 2. 한국 종목 6자리 숫자
  if (/^[0-9]{6}$/.test(q)) {
    // Yahoo search로 KS/KQ 판별
    const found = await yahooSearch(q);
    if (found) return { symbol: found.symbol, source: 'search', name: found.name };
    // 폴백: 보통 KS
    return { symbol: `${q}.KS`, source: 'fallback' };
  }

  // 3. 한글 매핑 우선
  if (KR_NAME_MAP[q]) return { symbol: KR_NAME_MAP[q], source: 'map-kr', name: q };
  if (US_NAME_MAP[q]) return { symbol: US_NAME_MAP[q], source: 'map-us', name: q };

  // 4. Yahoo Search로 폴백
  const found = await yahooSearch(q);
  if (found) return { symbol: found.symbol, source: 'search', name: found.name };

  return null;
}

/**
 * Yahoo Finance Search API (무인증)
 */
async function yahooSearch(query) {
  try {
    const url = `https://query1.finance.yahoo.com/v1/finance/search?q=${encodeURIComponent(query)}&quotesCount=5&newsCount=0`;
    const r = await fetch(url, {
      headers: { 'User-Agent': 'Mozilla/5.0 (compatible; TradingJournal/1.0)' },
    });
    if (!r.ok) return null;
    const j = await r.json();
    const quotes = j.quotes || [];
    if (quotes.length === 0) return null;

    // 우선순위: EQUITY > ETF > 기타
    const equity = quotes.find((q) => q.quoteType === 'EQUITY') || quotes[0];
    return {
      symbol: equity.symbol,
      name: equity.shortname || equity.longname || equity.symbol,
      exchange: equity.exchange,
    };
  } catch (e) {
    console.error('yahooSearch error:', e.message);
    return null;
  }
}

/**
 * Yahoo Finance Chart API로 일봉 데이터 가져오기
 * @param {string} symbol Yahoo 심볼 (예: AAPL, 005930.KS)
 * @param {number} days 영업일 기준 일수
 */
export async function fetchDailyOHLC(symbol, days = DEFAULT_PERIOD_DAYS) {
  // Yahoo는 range 파라미터를 사용. 여유롭게 3개월 가져와서 최근 N일만 사용
  const range = days <= 20 ? '3mo' : days <= 60 ? '6mo' : '1y';
  const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}?interval=1d&range=${range}`;

  const r = await fetch(url, {
    headers: { 'User-Agent': 'Mozilla/5.0 (compatible; TradingJournal/1.0)' },
  });
  if (!r.ok) throw new Error(`Yahoo API ${r.status}: ${symbol}`);
  const j = await r.json();

  const result = j.chart?.result?.[0];
  if (!result) throw new Error(`데이터 없음: ${symbol}`);

  const quote = result.indicators?.quote?.[0];
  const ts = result.timestamp || [];
  if (!quote || ts.length === 0) throw new Error(`OHLC 데이터 없음: ${symbol}`);

  const meta = result.meta || {};

  const bars = ts.map((t, i) => ({
    date: new Date(t * 1000).toISOString().slice(0, 10),
    open: quote.open?.[i],
    high: quote.high?.[i],
    low: quote.low?.[i],
    close: quote.close?.[i],
    volume: quote.volume?.[i],
  })).filter((b) => b.high != null && b.low != null && b.close != null);

  return {
    symbol,
    currency: meta.currency || (symbol.endsWith('.KS') || symbol.endsWith('.KQ') ? 'KRW' : 'USD'),
    exchangeName: meta.exchangeName,
    longName: meta.longName || meta.shortName,
    currentPrice: meta.regularMarketPrice ?? bars[bars.length - 1]?.close ?? null,
    bars,
  };
}

/**
 * ADR(Average Daily Range) 계산
 * ADR = AVG( (High - Low) / Low ) over N days
 */
export function calculateADR(bars, days = DEFAULT_PERIOD_DAYS) {
  if (!bars || bars.length === 0) return null;
  const recent = bars.slice(-days);
  if (recent.length === 0) return null;

  const sum = recent.reduce((acc, b) => {
    if (!b.high || !b.low || b.low === 0) return acc;
    return acc + (b.high - b.low) / b.low;
  }, 0);

  return {
    adr: sum / recent.length, // 소수 (0.0382 = 3.82%)
    daysUsed: recent.length,
    period: `${recent[0].date} ~ ${recent[recent.length - 1].date}`,
  };
}

/**
 * 종합: 종목 정보 + ADR 한번에 반환
 */
export async function getQuoteWithADR(input) {
  const resolved = await resolveSymbol(input);
  if (!resolved) throw new Error(`종목을 찾을 수 없습니다: ${input}`);

  const data = await fetchDailyOHLC(resolved.symbol, DEFAULT_PERIOD_DAYS);
  const adrResult = calculateADR(data.bars, DEFAULT_PERIOD_DAYS);

  return {
    input,
    symbol: data.symbol,
    name: data.longName || resolved.name || input,
    currency: data.currency,
    exchange: data.exchangeName,
    currentPrice: data.currentPrice,
    adr: adrResult?.adr ?? null,
    adrPercent: adrResult?.adr != null ? +(adrResult.adr * 100).toFixed(2) : null,
    daysUsed: adrResult?.daysUsed,
    period: adrResult?.period,
    resolveSource: resolved.source,
  };
}
