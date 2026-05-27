# To1000억 - AI 매매일지

> GPT-4o 기반 자동 매매일지 작성 시스템. 증권사 계좌 스크린샷을 업로드하면 AI가 자동으로 보유 종목/매수가/수량을 인식해 매매일지를 작성합니다.

## 프로젝트 개요

- **이름**: To1000억 (Trading Journal)
- **목표**: AI 자동 매매일지 + 손익/리스크 추적
- **주요 기능**:
  - 📸 증권사 계좌 스크린샷 → GPT-4o vision으로 종목 자동 추출
  - 🧮 매매 사이즈 계산기 (리스크 비율 고정 / 추세추종) + 종목명 입력 시 ADR/현재가 자동 계산
  - 💾 PostgreSQL(Railway 플러그인) 영구 저장
  - 📊 대시보드 / 매매일지 / AI 입력 / 계산기 / 복기노트 / 성과분석 / 설정 (7개 탭)
  - 📈 Recharts 기반 비중·월별 손익·누적 손익 시각화
  - 🌒 다크 테마 + 그라데이션 UI

## 기술 스택

| 영역 | 기술 |
|---|---|
| 프론트엔드 | React 18, Vite 5, Recharts 2 |
| 백엔드 | Node.js 20, Express 4 |
| DB | Railway PostgreSQL (`pg` 드라이버) |
| AI | OpenAI GPT-4o (Vision) |
| 이미지 처리 | Multer (memory storage → base64 → OpenAI) |
| 배포 | Railway (Nixpacks 자동 빌드) |

## 디렉토리 구조

```
webapp/
├── server/
│   ├── index.js       # Express 서버 + API 라우트 + 정적 파일 서빙
│   ├── db.js          # PostgreSQL 연결 + 스키마 마이그레이션
│   └── llm.js         # OpenAI GPT-4o vision 호출 모듈
├── client/
│   ├── index.html
│   └── src/
│       ├── main.jsx
│       ├── api.js          # /api 클라이언트
│       └── TradingJournal.jsx  # 메인 React 컴포넌트 (모든 탭)
├── dist/              # 클라이언트 빌드 결과물 (npm run build)
├── railway.json       # Railway 배포 설정
├── nixpacks.toml      # Nixpacks 빌드 설정
├── Dockerfile         # 백업용 Docker 빌드
├── package.json
└── vite.config.js
```

## API 엔드포인트

### Health
- `GET /api/health` — DB·OpenAI 연결 상태 확인

### Settings (단일 row, id=1)
- `GET /api/settings` — 총자산/환율/손절리스크/최대비중 조회 (DB 없으면 기본값 반환)
- `PUT /api/settings` — 설정 업데이트

### Trades (CRUD)
- `GET /api/trades` — 전체 거래 목록 (날짜 내림차순)
- `POST /api/trades` — 거래 추가
- `PUT /api/trades/:id` — 거래 수정 (부분 업데이트)
- `DELETE /api/trades/:id` — 거래 삭제
- `POST /api/trades/clear-all` — 전체 데이터 초기화

### AI
- `POST /api/ai/analyze-screenshot` — 멀티파트 폼 (`screenshot` 파일 + `hint` 텍스트)
  - GPT-4o vision으로 분석 → DB에 자동 삽입 → 결과 반환

### Quote (시세 + ADR)
- `GET /api/quote?q=<종목명/티커>` — Yahoo Finance 무인증 API 활용
  - 입력 예: `테슬라`, `TSLA`, `005930`, `삼성전자`, `심텍`
  - 응답: 심볼, 한글/영문명, 통화, 현재가, ADR(%) 20일 평균
  - 5분 캐시 (Yahoo API 호출 절약)

## 데이터 모델

### `settings`
| 컬럼 | 타입 | 설명 |
|---|---|---|
| id | INTEGER PK (=1) | 싱글톤 |
| total_asset | BIGINT | 총 자산 (KRW) |
| exchange_rate | NUMERIC(10,2) | USD→KRW 환율 |
| target_risk | NUMERIC(6,4) | 목표 손절 리스크 비율 (예: 0.0075) |
| max_weight | NUMERIC(6,4) | 종목당 최대 비중 (예: 0.2) |

### `trades`
| 컬럼 | 타입 | 설명 |
|---|---|---|
| id | SERIAL PK | |
| date | DATE | 매수일자 |
| name | TEXT | 종목명 |
| currency | TEXT | 'KRW' \| 'USD' |
| buy_price / sell_price / current_price | NUMERIC | 가격들 |
| shares | NUMERIC | 수량 |
| total_buy | NUMERIC | 매수 총액 (KRW 환산) |
| stop_loss_price / stop_loss_per_share | NUMERIC | 손절 정보 |
| weight | NUMERIC | 비중 |
| adr / target_3adr / adr_break | | ADR(Average Daily Range) 추세추종 지표 |
| strategy | TEXT | 전략명 |
| sold | BOOLEAN | 매도 완료 여부 |
| pnl | NUMERIC | 실현손익 (KRW) |
| review_note | TEXT | 복기 노트 |
| source | TEXT | 'manual' \| 'ai-screenshot' |

## Railway 배포 가이드

### 1. GitHub 저장소 푸시
```bash
cd /home/user/webapp
git push origin main
```

### 2. Railway 프로젝트 생성
1. [railway.app](https://railway.app) 로그인 → **New Project**
2. **Deploy from GitHub repo** → 위 리포지토리 선택
3. Railway가 자동으로 `nixpacks.toml`을 감지하고 빌드 시작

### 3. PostgreSQL 플러그인 추가
1. 프로젝트 페이지에서 **+ New** → **Database** → **Add PostgreSQL**
2. Railway가 자동으로 `DATABASE_URL` 환경변수를 앱 서비스에 주입
3. 앱이 자동으로 재배포되고 DB 스키마가 자동 마이그레이션됨

### 4. OpenAI API 키 추가
1. 앱 서비스 → **Variables** 탭
2. **+ New Variable** → `OPENAI_API_KEY` = `sk-...` (본인 키)
3. 자동 재배포

### 5. 도메인 활성화
1. 앱 서비스 → **Settings** → **Networking**
2. **Generate Domain** 클릭 → `xxx.up.railway.app` 생성

### 6. 동작 확인
```
GET https://xxx.up.railway.app/api/health
→ { "ok": true, "db": true, "openai": true }
```

## 사용자 가이드

1. **첫 접속 시** — 모든 데이터가 비어있습니다.
2. **「⚙ 설정」 탭** — 총자산, 환율, 손절리스크 비율 입력 후 저장
3. **「✦ AI 입력」 탭** — 증권사(토스, 키움 등) 계좌 화면 스크린샷 업로드 → **AI 분석 시작**
   - GPT-4o가 10~20초간 종목/수량/매수가 인식
   - 자동으로 매매일지에 추가됨
4. **「🧮 계산기」 탭** — 매매자금/리스크비율 기준 자동 사이즈 계산
   - 종목명/티커 입력 후 **🔍 조회** 클릭 → ADR과 현재가 자동 채워짐
   - 매매 주 수, 매수 총액, 손절가, 1ADR/3ADR 목표가, 자산 비중 자동 계산
   - **＋ 매매일지에 추가** 버튼으로 한 번에 매매일지 저장
5. **「◎ 매매일지」 탭** — AI/계산기로 추가한 거래의 정보 수정 / 삭제
6. **「◈ 대시보드」 탭** — 보유 종목 카드, 비중 파이차트, 월별 손익 바차트
7. **「◇ 복기노트」 탭** — 매도 완료 거래에 복기 노트 작성
8. **「▣ 성과분석」 탭** — 승률, 손익비, 누적 손익 곡선

### 계산기 사용 팁
- 매매자금은 **설정의 총자산이 자동 로드**되며, 시뮬레이션을 위해 수정해도 설정값은 변경되지 않음
- ADR 자동 계산은 **Yahoo Finance 최근 20영업일** 평균 (`(High − Low) / Low`의 평균)
- 한국 종목: `005930` 또는 `삼성전자` / 미국 종목: `TSLA` 또는 `테슬라`
- 매매 주 수는 **보수적으로 내림(floor)** 처리 (손절 예산 초과 방지)

## 로컬 개발

```bash
# 의존성 설치
npm install

# 로컬 PostgreSQL 환경변수 설정 (예: docker-compose 또는 Railway DB 사용)
export DATABASE_URL="postgresql://user:pass@localhost:5432/trading"
export OPENAI_API_KEY="sk-..."

# 개발 모드 (서버 + Vite HMR 동시 실행)
npm run dev

# 프로덕션 빌드 + 단일 서버 실행
npm run build
npm start
```

## 환경변수

| 변수 | 필수 | 설명 |
|---|---|---|
| `DATABASE_URL` | 권장 | Railway PostgreSQL 플러그인이 자동 주입. 없으면 모든 데이터가 비어있는 상태로 동작 (저장 불가) |
| `OPENAI_API_KEY` | AI 기능 필수 | GPT-4o 호출용. 없으면 AI 탭 비활성화 |
| `PORT` | - | Railway가 자동 주입. 로컬 기본 3000 |

## 보안 / 주의사항

- ✅ OpenAI API 키는 **백엔드에서만** 사용. 프론트엔드에 노출되지 않음
- ✅ 이미지는 **메모리에서 처리** 후 즉시 폐기 (디스크 저장 X)
- ✅ 모든 환경변수는 Railway Variables에서 관리
- ⚠️ 현재 인증 기능이 없으므로 **단일 사용자 전용**. 다중 사용자 운영 시 인증 추가 필요

## 향후 개선 아이디어

- 사용자 인증 (Clerk / Auth0)
- 종목별 현재가 자동 업데이트 (한국투자 API / Yahoo Finance)
- 매도 시 손익 자동 계산
- AI 복기 자동 작성 (거래 패턴 분석)
- 백테스트 / 시뮬레이션 모듈
- CSV / Excel export

## 배포 상태

- **플랫폼**: Railway
- **상태**: 배포 대기 (사용자가 Railway 대시보드에서 진행)
- **마지막 업데이트**: 2026-05-27
