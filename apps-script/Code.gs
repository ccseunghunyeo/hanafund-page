/**
 * Order form -> Google Sheet.
 * Paste this whole file into the Sheet's Apps Script editor (확장 프로그램 → Apps Script)
 * and deploy it as a web app. See README.md in this folder.
 *
 * Each order becomes one row on the "주문" tab (created automatically on the first order).
 * The total is recalculated here from PRICES, so nobody can send in a different price.
 */

const SHEET_NAME = '주문';

// must match ORDER_OPTIONS in js/main.js
const PRICES = {
  'isup-1': { name: '아이에스업 소식 · 낱개', price: 20000 },
  'isup-2': { name: '아이에스업 소식 · 2개 세트', price: 30000 },
  'set2':   { name: '2종 세트', price: 30000 },
  'set3':   { name: '3종 세트', price: 50000 },
  'onion':  { name: '양파 장아찌', price: 6000 },
};

const HEADERS = ['접수 시각', '주문 번호', '이름', '연락처', '주문 내역', '합계(원)', '입금자명', '메모', '입금 확인', '수령 완료'];

function doPost(e) {
  const p = (e && e.parameter) || {};
  if (p.website) return reply_({ ok: true });            // spam trap filled in: ignore quietly

  // rebuild the order from known items only
  let items = [];
  try { items = JSON.parse(p.items || '[]'); } catch (err) { items = []; }
  const lines = [];
  let total = 0;
  items.forEach(function (it) {
    const opt = PRICES[it && it.id];
    const qty = Math.max(0, Math.min(20, Math.floor(Number(it && it.qty) || 0)));
    if (!opt || !qty) return;
    lines.push(opt.name + ' × ' + qty);
    total += opt.price * qty;
  });
  const name = clean_(p.name, 40);
  const phone = clean_(p.phone, 20);
  if (!lines.length || !name || !phone) return reply_({ ok: false, error: 'missing fields' });

  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    const sheet = sheet_();
    sheet.appendRow([
      new Date(),
      clean_(p.orderId, 20),
      name,
      phone,
      lines.join('\n'),
      total,
      clean_(p.payer, 40) || name,
      clean_(p.note, 500),
      false,
      false,
    ]);
    const row = sheet.getLastRow();
    sheet.getRange(row, 9, 1, 2).insertCheckboxes();      // 입금 확인 / 수령 완료
  } finally {
    lock.releaseLock();
  }
  return reply_({ ok: true });
}

// open the web-app URL in a browser to check it is live
function doGet() {
  return reply_({ ok: true, message: '주문 접수 서버가 작동 중입니다.' });
}

function sheet_() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sheet = ss.getSheetByName(SHEET_NAME);
  if (!sheet) {
    sheet = ss.insertSheet(SHEET_NAME);
    sheet.appendRow(HEADERS);
    sheet.setFrozenRows(1);
    sheet.getRange(1, 1, 1, HEADERS.length).setFontWeight('bold').setBackground('#f3f3f1');
    sheet.getRange('A:A').setNumberFormat('yyyy-mm-dd hh:mm');
    sheet.getRange('F:F').setNumberFormat('#,##0');
    sheet.getRange('D:D').setNumberFormat('@');              // keep the leading 0 of phone numbers
    sheet.setColumnWidths(1, HEADERS.length, 130);
    sheet.setColumnWidth(5, 260);
    sheet.setColumnWidth(8, 260);
  }
  return sheet;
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
