# HANDOFF — 새 Antigravity 프로젝트에서 이어서 할 일

## 현재 상태 (v0.1 스타터)

- ✅ Chef JK 백엔드 API 전체 이관 + 매장 정보 `_store-config.js`로 중앙화 (Chef JK 문자열/주소/좌표 0건)
- ✅ 서버 가격 검증을 **공유 메뉴 파일**(`public/data/menu.js`) 기반으로 일반화 (옵션 `options` = 가격 변동, `choices` = 무료 선택)
- ✅ PWA 앱 셸: 하단 탭바, 메뉴·카테고리 칩, 아이템 바텀시트, 장바구니(localStorage), 주문내역, 영업중/마감 표시
- ✅ 픽업 체크아웃: Square 카드 결제 + 팁 + 쿠폰 + 마케팅 수신 동의 → `/api/pickup-checkout`
- ✅ `manifest.webmanifest`, `sw.js`(API는 캐시 안 함), 임시 앱 아이콘, Capacitor 설정
- ✅ `npm run check` 오프라인 테스트 통과

## 다음 작업 (권장 순서)

1. **메뉴 확정** — `public/data/menu.js`
   - P05 Hot Pot / P06 Lunch Special / P07 Lunch Stew / P08 Catering / P09 Drinks / P10 Dessert 채우기
   - 현재 가격은 Uber Eats·Seamless 기준(마크업 가능성) → **사장님 매장 가격으로 교체**
   - 맵기·프로틴 등 필수 옵션은 `choices` / `options`로 추가
2. **디자인 확정** — `public/css/theme.css` 토큰 (안 A Warm Hanji & Indigo / 안 B Deep River Slate & Celadon)
3. **음식 사진** — `public/assets/menu/*.webp` (가로 1200px 이하, 100–150KB 이하) → 각 아이템 `image` 필드
4. **체크아웃 확장** (Chef JK `public/index.html` 참고)
   - 배달 모드: `/api/address-autocomplete` → `/api/delivery-quote` → `/api/delivery-checkout` (기사 팁 % + Custom, 2.9% Delivery Service Fee 표시)
   - Apple Pay / Google Pay (`payments.applePay()`, `payments.googlePay()`) + Apple Pay 도메인 인증 파일 발급
   - 예약 픽업 시간, 고객 정보 자동 기억, 1클릭 재주문, 필수 옵션 가드
5. **PWA 설치 유도 UI** — iOS "공유 → 홈 화면에 추가" 안내 배너 + Android `beforeinstallprompt`
6. **관리자 Edit Mode** (Chef JK `?admin=` 방식) — 품절/가격 수정
7. **Capacitor 네이티브** — `cap add ios/android`, 스플래시/아이콘(`@capacitor/assets`), 푸시 알림(`@capacitor/push-notifications` + FCM/APNs)
8. **배포** — `npx wrangler deploy` 후 `public/js/config.js`의 `productionApiBase`를 실제 URL로 확인

## 새 프로젝트 첫 메시지 (복사해서 붙여넣기)

```markdown
이 리포지토리(lee8352/arisu1099-app)는 ARISU 1099 Korean Restaurant (Greenville, SC)의
자체 주문 웹 + PWA + Capacitor 앱 스타터야. README.md와 HANDOFF.md를 먼저 읽고 현재 구조를 파악해 줘.
(참고용으로 lee8352/Chef-jk-menu 리포의 public/index.html 체크아웃 기능을 계승할 거야.)

[매장 정보]
- 1099 E Butler Rd #101-A, Greenville, SC 29607 · (864) 349-1099 · https://arisu1099.com/
- Mon–Thu 11:00 AM–9:00 PM, Fri–Sat 11:00 AM–10:00 PM, Sun 11:30 AM–8:00 PM · Google 4.8★ (380+)
- 컨셉: Arisu(아리수, 한강의 옛 이름) · The Flow of Tradition and Innovation

[이번 목표]
1. 디자인 방향 확정(안 A Warm Hanji & Indigo 추천)과 홈/메뉴/장바구니/체크아웃 화면 고급화
2. 메뉴 P01–P10 완성 + 음식 사진 새로 통일감 있게 제작·최적화(WebP)
3. Chef JK와 동일 수준 체크아웃: 배달(Uber Direct/DoorDash 최저가), Apple Pay/Google Pay, 기사 팁, 쿠폰, 재주문
4. PWA 설치 유도 → Capacitor iOS/Android 빌드 + 푸시 알림 준비

HANDOFF.md의 "다음 작업" 순서대로 진행 계획부터 정리해 줘.
```
