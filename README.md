# ARISU 1099 — Direct Ordering Web + Mobile App

ARISU 1099 Korean Restaurant (1099 E Butler Rd #101-A, Greenville, SC 29607 · (864) 349-1099)
전용 **자체 주문 웹 + 설치형 PWA + Capacitor iOS/Android 앱** 단일 코드베이스입니다.

백엔드(Square 결제 · Uber Direct / DoorDash Drive 배달 · Google Places 주소 자동완성 · 쿠폰 · Square 고객목록 동기화)는
`lee8352/Chef-jk-menu`에서 검증된 모듈을 그대로 이관했고, 매장 정보·메뉴·디자인은 Arisu 1099 전용으로 분리했습니다.

## 구조

```text
arisu1099-app/
├── worker.js                  # Cloudflare Worker: /api 라우팅 + CORS(Capacitor) + 정적 에셋 + immutable 캐시
├── wrangler.jsonc             # name: arisu1099-app
├── capacitor.config.json      # appId com.arisu1099.app · webDir public
├── package.json               # dev / deploy / check / cap:* 스크립트
├── scripts/check.mjs          # 오프라인 스모크 테스트 (문법 · 메뉴 · 서버가격 · 라우팅)
├── functions/api/
│   ├── _store-config.js       # ★ 매장 정보 단일 소스 (이름·주소·전화·좌표·영업시간)
│   ├── _menu-catalog.js       # 서버 가격 재계산 (public/data/menu.js 공유)
│   ├── pickup-checkout.js     # Square Orders + Payments (픽업/배달 통합)
│   ├── delivery-checkout.js   # 배달 체크아웃 alias
│   ├── delivery-quote.js      # Uber Direct vs DoorDash 최저가 자동 비교
│   ├── _uber-direct.js / _doordash-drive.js
│   ├── address-autocomplete.js# Google Places (New) — 매장 좌표 기준 바이어스
│   ├── _promo-codes.js / promo-validate.js
│   ├── _square-customers.js   # 무회원 고객목록 자동 저장 + 마케팅 수신 동의
│   ├── square-config.js       # 프론트 공개 설정
│   └── _apple-pay-domain.js   # (비어 있음 — Arisu Square 계정으로 새로 발급)
└── public/
    ├── index.html             # 앱 셸 + 하단 탭바 (Home · Menu · Cart · Orders)
    ├── manifest.webmanifest · sw.js
    ├── css/theme.css          # 디자인 토큰 (안 A: Warm Hanji & Indigo)
    ├── data/menu.js           # ★ 메뉴 단일 소스 (프론트 + 서버 공용)
    ├── js/app.js · cart.js · checkout.js · config.js · util.js
    └── assets/icons · assets/menu (새 음식 사진 WebP 위치)
```

## 로컬 실행 / 배포

```bash
npm install
npm run check          # 오프라인 스모크 테스트
npx wrangler dev       # http://localhost:8787
npx wrangler deploy    # https://arisu1099-app.<subdomain>.workers.dev
```

## Cloudflare 환경변수 (Settings → Variables and Secrets)

| 이름 | 필수 | 설명 |
| --- | --- | --- |
| `SQUARE_APP_ID` | ✅ | Square Web Payments SDK Application ID |
| `SQUARE_LOCATION_ID` | ✅ | Arisu 1099 매장 Location ID |
| `SQUARE_ACCESS_TOKEN` | ✅ (Secret) | Square Access Token |
| `SQUARE_ENV` | | `sandbox`(기본) / `production` |
| `SQUARE_TAX_RATE` | | 기본 `0.08` (SC 6% + Greenville 2% hospitality — 매장 위치 기준 재확인) |
| `PROMO_CODES` | | 쿠폰 JSON (예시는 `functions/api/_promo-codes.js` 상단) |
| `GOOGLE_PLACES_API_KEY` | | 배달 주소 자동완성 |
| `UBER_DIRECT_CUSTOMER_ID` / `UBER_DIRECT_CLIENT_ID` / `UBER_DIRECT_CLIENT_SECRET` | | Uber Direct |
| `UBER_DIRECT_SCOPE` / `UBER_DIRECT_ROBO_COURIER` | | Uber 옵션 / 샌드박스 로봇 기사 |
| `DOORDASH_DEVELOPER_ID` / `DOORDASH_KEY_ID` / `DOORDASH_SIGNING_SECRET` | | DoorDash Drive |
| `DELIVERY_QUOTE_SECRET` | | 배달 견적 서명 키 (미설정 시 다른 Secret으로 대체) |
| `DELIVERY_PREP_MINUTES` | | 조리 시간(기본 20분) |
| `DELIVERY_SERVICE_FEE_RATE` | | 기본 `0.029` |
| `PAUSE_PICKUP` / `PAUSE_DELIVERY` / `PAUSE_MESSAGE` | | 주문 일시중지 |
| `ALLOWED_ORIGINS` | | 추가 CORS 허용 Origin (쉼표 구분) |

> 배달 자격증명이 없으면 자동으로 **Simulation Mode**(데모 견적)로 동작합니다.

## 모바일 앱 (Capacitor)

```bash
npm run cap:add:ios        # macOS + Xcode 필요
npm run cap:add:android    # Android Studio 필요
npm run cap:sync           # public/ 변경사항을 네이티브 프로젝트에 반영
```

- 네이티브 앱은 `capacitor://localhost`에서 실행되므로 API는 `public/js/config.js`의 `productionApiBase`(배포된 Worker URL)로 호출되며, `worker.js`가 해당 Origin에 CORS를 허용합니다.
- App Store는 **식당 사장님 명의 Apple Developer 계정(연 \$99)**, Google Play는 \$25(1회) 권장.

자세한 다음 작업 목록은 [HANDOFF.md](./HANDOFF.md) 참고.
