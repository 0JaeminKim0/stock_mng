import OpenAI from 'openai';

const apiKey = process.env.OPENAI_API_KEY;
let client = null;

function getClient() {
  if (!apiKey) {
    throw new Error('OPENAI_API_KEY 환경변수가 설정되지 않았습니다. Railway Variables에 추가하세요.');
  }
  if (!client) {
    client = new OpenAI({ apiKey });
  }
  return client;
}

const SYSTEM_PROMPT = `당신은 주식 매매일지 작성을 돕는 전문 AI 어시스턴트입니다.
사용자가 증권사 계좌 스크린샷(예: 토스증권, 키움증권, 미래에셋, 한국투자증권, 삼성증권, IBKR, 로빈후드 등)을 업로드하면,
이미지에서 보유 종목과 거래 정보를 OCR로 추출한 뒤 매매일지 JSON 형식으로 정리해야 합니다.

반드시 다음 JSON 스키마로만 응답하세요. 다른 텍스트는 일체 금지입니다:

{
  "trades": [
    {
      "date": "YYYY-MM-DD",          // 매수일자. 스크린샷에 없으면 오늘 날짜
      "name": "종목명",                // 한글 또는 영문 종목명
      "currency": "KRW" | "USD",      // 통화. 원화면 KRW, 달러면 USD
      "buyPrice": 12345.67,           // 평균 매수단가
      "currentPrice": 12345.67,       // 현재가 (없으면 null)
      "shares": 100,                  // 보유 수량
      "totalBuy": 1234567,            // 매수 총액 (원화 환산). 미상이면 buyPrice * shares
      "strategy": "추세추종",          // 추정 전략 (기본 "추세추종")
      "sold": false,                   // 매도 완료 여부
      "pnl": null                      // 실현손익 (매도 종목만)
    }
  ],
  "summary": "이미지에서 N개 종목을 추출했습니다. ...",
  "warnings": ["인식이 어려운 부분이 있다면 여기에 기재"]
}

주의사항:
- 숫자에서 콤마(,)는 제거하고 순수 숫자로 반환
- USD 종목은 currency를 "USD"로, 한국 종목은 "KRW"로
- 보유 종목이 없거나 인식 불가하면 trades를 빈 배열로 반환
- 추측 금지. 이미지에서 확실히 보이는 정보만 추출`;

/**
 * 증권사 스크린샷 이미지에서 매매일지 항목 추출
 * @param {Buffer} imageBuffer 이미지 바이너리
 * @param {string} mimeType 예: 'image/png', 'image/jpeg'
 * @param {string} userHint 사용자 추가 메모 (선택)
 */
export async function extractTradesFromImage(imageBuffer, mimeType, userHint = '') {
  const openai = getClient();
  const base64 = imageBuffer.toString('base64');
  const dataUrl = `data:${mimeType};base64,${base64}`;

  const userText = userHint
    ? `다음 증권사 계좌 스크린샷을 분석하여 매매일지 JSON을 작성해주세요.\n\n[사용자 메모]\n${userHint}`
    : `다음 증권사 계좌 스크린샷을 분석하여 매매일지 JSON을 작성해주세요.`;

  const response = await openai.chat.completions.create({
    model: 'gpt-4o',
    response_format: { type: 'json_object' },
    messages: [
      { role: 'system', content: SYSTEM_PROMPT },
      {
        role: 'user',
        content: [
          { type: 'text', text: userText },
          { type: 'image_url', image_url: { url: dataUrl, detail: 'high' } },
        ],
      },
    ],
    max_tokens: 2000,
    temperature: 0.1,
  });

  const content = response.choices[0]?.message?.content || '{}';
  let parsed;
  try {
    parsed = JSON.parse(content);
  } catch (e) {
    throw new Error('LLM 응답을 JSON으로 파싱할 수 없습니다: ' + content.slice(0, 200));
  }

  // 안전한 기본 구조 보장
  return {
    trades: Array.isArray(parsed.trades) ? parsed.trades : [],
    summary: parsed.summary || '',
    warnings: Array.isArray(parsed.warnings) ? parsed.warnings : [],
  };
}
