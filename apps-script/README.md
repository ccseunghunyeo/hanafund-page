# Connecting the order form to your Google Sheet

The order form on the site sends each order to a small Google Apps Script that you run
from your own Google account. No database, no server, no cost. The script keeps two tabs:

- **주문**: one row per order: 접수 시각, 주문 번호, 이름, 연락처, then **one column per product
  with the quantity**, 합계, 입금자명, 메모, and 입금 확인 / 수령 완료 checkboxes.
- **상품별 합계**: total quantity of each product (all orders, paid, picked up), filled in by formulas.

## One-time setup (about 5 minutes)

1. Open your Google Sheet.
2. Menu **확장 프로그램 → Apps Script** (Extensions → Apps Script).
3. Delete everything in the editor, paste in the whole of `Code.gs` from this folder, and save (💾).
4. Click **배포 → 새 배포** (Deploy → New deployment).
   - Click the ⚙️ next to "유형 선택" and choose **웹 앱** (Web app).
   - 설명: `주문 접수` (anything)
   - **다음 사용자 인증 정보로 실행 (Execute as): 나 (Me)**
   - **액세스 권한이 있는 사용자 (Who has access): 모든 사용자 (Anyone)**
   - Click **배포**.
5. Google asks for permission: **액세스 승인** → choose your account → if it says the app
   isn't verified, click **고급 → (프로젝트 이름)(으)로 이동 (안전하지 않음)** → **허용**.
   (It is your own script, so this is expected.)
6. Copy the **웹 앱 URL** (it ends in `/exec`).
7. Put it in `js/main.js`: `const ORDER_ENDPOINT = "https://script.google.com/macros/s/…/exec";`

Check: opening the URL in a browser shows `{"ok":true,"message":"주문 접수 서버가 작동 중입니다."}`.

## Privacy

"Anyone" on the web app only means anyone can *send* an order to it. Nobody can read the Sheet
through it. Keep the Sheet itself private: **공유 → 일반 액세스 → 제한됨** (Restricted).

## Changing products or prices

Change both `ORDER_OPTIONS` in `js/main.js` and `PRICES` in `Code.gs` (same ids and prices).
After editing `Code.gs`: **배포 → 배포 관리 → ✏️ → 버전: 새 버전 → 배포**, so the URL stays the same.
