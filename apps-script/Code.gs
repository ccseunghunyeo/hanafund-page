/**
 * Order form -> Google Sheet.
 * Paste this whole file into the Sheet's Apps Script editor (확장 프로그램 → Apps Script)
 * and deploy it as a web app. See README.md in this folder.
 *
 * Each order becomes one row on the "주문" tab: name, phone, then one quantity column per product.
 * A "상품별 합계" tab adds up the quantities per product (all / paid / picked up).
 * The total is recalculated here from PRICES, so nobody can send in a different price.
 */

const SHEET_NAME = '주문';
const SUMMARY_NAME = '상품별 합계';

// must match ORDER_OPTIONS in js/main.js (same ids and prices); each becomes its own column
const PRICES = {
  'isup-1': { name: '아이에스업 소식 (낱개)', price: 20000 },
  'isup-2': { name: '아이에스업 소식 (2개 세트)', price: 30000 },
  'set2':   { name: '2종 세트', price: 30000 },
  'set3':   { name: '3종 세트', price: 50000 },
  'onion':  { name: '양파 장아찌', price: 6000 },
};
const IDS = Object.keys(PRICES);

// 접수 시각 | 주문 번호 | 이름 | 연락처 | one column per product (quantity) | 합계 | 입금자명 | 메모 | 입금 확인 | 수령 완료
const HEADERS = ['접수 시각', '주문 번호', '이름', '연락처']
  .concat(IDS.map(function (id) { return PRICES[id].name; }))
  .concat(['합계(원)', '입금자명', '메모', '입금 확인', '수령 완료']);
const FIRST_PRODUCT_COL = 5;                                   // column E
const TOTAL_COL = FIRST_PRODUCT_COL + IDS.length;              // 합계
const PAID_COL = HEADERS.length - 1;                           // 입금 확인
const PICKED_COL = HEADERS.length;                             // 수령 완료

function doPost(e) {
  const p = (e && e.parameter) || {};
  if (p.website) return reply_({ ok: true });            // spam trap filled in: ignore quietly

  // rebuild the order from known items only; quantities go in their product's column
  let items = [];
  try { items = JSON.parse(p.items || '[]'); } catch (err) { items = []; }
  const qty = {};
  IDS.forEach(function (id) { qty[id] = 0; });
  items.forEach(function (it) {
    const id = it && it.id;
    if (!PRICES[id]) return;
    qty[id] = Math.max(0, Math.min(20, qty[id] + Math.floor(Number(it.qty) || 0)));
  });
  const total = IDS.reduce(function (s, id) { return s + PRICES[id].price * qty[id]; }, 0);
  const name = clean_(p.name, 40);
  const phone = clean_(p.phone, 20);
  if (!total || !name || !phone) return reply_({ ok: false, error: 'missing fields' });

  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    const sheet = sheet_();
    sheet.appendRow(
      [new Date(), clean_(p.orderId, 20), name, phone]
        .concat(IDS.map(function (id) { return qty[id] || ''; }))   // empty instead of 0: easier to read
        .concat([total, clean_(p.payer, 40) || name, clean_(p.note, 500), false, false])
    );
    sheet.getRange(sheet.getLastRow(), PAID_COL, 1, 2).insertCheckboxes();
    summary_();
  } finally {
    lock.releaseLock();
  }
  return reply_({ ok: true });
}

// open the web-app URL in a browser to check it is live
function doGet() {
  return reply_({ ok: true, message: '주문 접수 서버가 작동 중입니다.' });
}

// the 주문 tab: created on the first order; if it exists with old headers and no orders yet, the headers are updated
function sheet_() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sheet = ss.getSheetByName(SHEET_NAME);
  if (!sheet) sheet = ss.insertSheet(SHEET_NAME, 0);
  const current = sheet.getLastColumn() ? sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0] : [];
  if (current.join('|') !== HEADERS.join('|') && sheet.getLastRow() <= 1) {
    sheet.clear();
    sheet.getRange(1, 1, 1, HEADERS.length).setValues([HEADERS])
      .setFontWeight('bold').setBackground('#f3f3f1').setWrap(true).setVerticalAlignment('middle');
    sheet.setFrozenRows(1);
    sheet.setFrozenColumns(3);                                   // 이름 stays in view while scrolling sideways
    sheet.getRange('A:A').setNumberFormat('yyyy-mm-dd hh:mm');
    sheet.getRange('D:D').setNumberFormat('@');                 // keep the leading 0 of phone numbers
    sheet.getRange(1, FIRST_PRODUCT_COL, sheet.getMaxRows(), IDS.length).setHorizontalAlignment('center');
    sheet.getRange(1, TOTAL_COL, sheet.getMaxRows(), 1).setNumberFormat('#,##0');
    sheet.setColumnWidths(1, HEADERS.length, 110);
    sheet.setColumnWidth(TOTAL_COL + 2, 260);                   // 메모
  }
  return sheet;
}

// the 상품별 합계 tab: totals per product, kept up to date by formulas
function summary_() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  if (ss.getSheetByName(SUMMARY_NAME)) return;
  const sh = ss.insertSheet(SUMMARY_NAME);
  const q = "'" + SHEET_NAME + "'!";
  const col = function (n) { return q + letter_(n) + '2:' + letter_(n); };
  const rows = [['상품', '주문 수량', '입금 확인된 수량', '수령 완료 수량', '주문 금액(원)']];
  IDS.forEach(function (id, i) {
    const c = col(FIRST_PRODUCT_COL + i);
    rows.push([
      PRICES[id].name,
      '=SUM(' + c + ')',
      '=SUMIF(' + col(PAID_COL) + ',TRUE,' + c + ')',
      '=SUMIF(' + col(PICKED_COL) + ',TRUE,' + c + ')',
      '=SUM(' + c + ')*' + PRICES[id].price,
    ]);
  });
  const n = rows.length;
  rows.push(['합계', '=SUM(B2:B' + n + ')', '=SUM(C2:C' + n + ')', '=SUM(D2:D' + n + ')', '=SUM(E2:E' + n + ')']);
  rows.push(['주문 건수', '=COUNTA(' + col(3) + ')', '=COUNTIF(' + col(PAID_COL) + ',TRUE)', '=COUNTIF(' + col(PICKED_COL) + ',TRUE)', '']);
  sh.getRange(1, 1, rows.length, 5).setValues(rows);
  sh.getRange(1, 1, 1, 5).setFontWeight('bold').setBackground('#f3f3f1');
  sh.getRange(n + 1, 1, 2, 5).setFontWeight('bold');
  sh.getRange(2, 5, rows.length, 1).setNumberFormat('#,##0');
  sh.setColumnWidth(1, 220);
  sh.setColumnWidths(2, 4, 130);
  sh.setFrozenRows(1);
}

function letter_(n) {
  let s = '';
  while (n > 0) { const m = (n - 1) % 26; s = String.fromCharCode(65 + m) + s; n = Math.floor((n - 1) / 26); }
  return s;
}

// trim, shorten, and stop text that starts with = + - @ from being read as a formula
function clean_(v, max) {
  let s = String(v == null ? '' : v).trim().slice(0, max);
  if (/^[=+\-@]/.test(s)) s = "'" + s;
  return s;
}

function reply_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}
