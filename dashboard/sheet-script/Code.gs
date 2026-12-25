/**
 * 소노펫 대시보드 편집용 시트: 파일 넣기
 * 메뉴 [대시보드] > [포케스팅 파일 넣기]: 사내 시스템의 Forecasting현황 파일로 Forecast 탭을 채운다.
 * 메뉴 [대시보드] > [회의록 파일 넣기]: 주간회의 회의록 엑셀을 지난회의록 탭에 쌓는다.
 * 이 시트에만 접근한다(@OnlyCurrentDoc).
 * @OnlyCurrentDoc
 */
var FORECAST_GID = 31;   // Forecast 탭
var MINUTES_GID = 70;    // 지난회의록 탭
var AGENDA_GIDS = [10, 80]; // 주간회의록(이번 주), 지난안건 탭
var MAX_ROWS = 50;       // 대시보드가 읽는 범위 A1:CB60 안에 들어가는 크기
var MAX_COLS = 80;
var HEAD = ['No', '예약', '지역', '동', '평형', '객실타입', '총객실수', '총운영수'];

function onOpen() {
  SpreadsheetApp.getUi().createMenu('대시보드')
    .addItem('포케스팅 파일 넣기', 'openForecast')
    .addItem('회의록 파일 넣기', 'openMinutes')
    .addToUi();
}

function openForecast() { openUpload('포케스팅 파일 넣기'); }
function openMinutes() { openUpload('회의록 파일 넣기'); }
function openUpload(title) {
  SpreadsheetApp.getUi().showModalDialog(HtmlService.createHtmlOutputFromFile('Upload').setWidth(560).setHeight(470), title);
}

function tabByGid(gid, name) {
  var sheet = SpreadsheetApp.getActive().getSheets().filter(function (s) { return s.getSheetId() === gid; })[0];
  if (!sheet) throw new Error(name + ' 탭 없음');
  return sheet;
}

/**
 * 회의록 한 건을 지난회의록 탭에 넣는다. 같은 회의일의 줄이 있으면 새 내용으로 바꾼다.
 * @param {{date: string, week: string, place: string, people: string, items: Array<Array<string>>}} p items는 [구분, 내용, 일정·담당]
 * @return {{added: number, replaced: number}}
 */
function saveMinutes(p) {
  var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(p && p.date || ''), items = p && p.items;
  if (!m || !items || !items.length || items.length > 200) throw new Error('회의록 내용 없음');
  var day = new Date(+m[1], +m[2] - 1, +m[3]);
  var text = function (v) { v = String(v == null ? '' : v).slice(0, 2000); return /^[=+]/.test(v) ? "'" + v : v; };

  var titles = agendaTitles(p.week), unlinked = [], added = 0;

  var lock = LockService.getDocumentLock();
  if (!lock.tryLock(15000)) throw new Error('다른 사람이 넣는 중. 잠시 뒤 다시 시도 필요');
  try {
    var sheet = tabByGid(MINUTES_GID, '지난회의록'), all = sheet.getRange(1, 1, Math.max(sheet.getLastRow(), 1), 1).getValues(), head = 0, at = 0, old = [];
    var ymd = function (d) { return d.getFullYear() * 10000 + d.getMonth() * 100 + d.getDate(); };
    all.forEach(function (r, i) {
      if (!head) { if (String(r[0]).trim() === '회의일') head = at = i + 1; return; }
      if (Object.prototype.toString.call(r[0]) !== '[object Date]') return;
      if (ymd(r[0]) === ymd(day)) old.push(i + 1);
      if (ymd(r[0]) > ymd(day)) at = i + 1;
    });
    if (!head) throw new Error("지난회의록 탭 A열에 '회의일' 제목 없음");
    // 같은 회의일을 다시 넣을 때는 H열에 적혀 있던 안건 연결(비워 둔 것 포함)을 그대로 쓴다.
    // 한 구분 안에서도 줄마다 안건이 다를 수 있어 구분+내용으로 먼저 찾고, 새 줄은 그 구분의 연결이 하나뿐일 때만 따라간다.
    var byLine = {}, byTopic = {};
    old.forEach(function (i) {
      var r = sheet.getRange(i, 5, 1, 4).getValues()[0], k = flatName(r[0]), link = String(r[3] || '');
      byLine[k + '|' + flatName(r[1])] = link;
      (byTopic[k] = byTopic[k] || {})[link] = 1;
    });
    var rows = items.map(function (x) {
      var k = flatName(x[0]), line = k + '|' + flatName(x[1]), had = byTopic[k] && Object.keys(byTopic[k]);
      var link = byLine.hasOwnProperty(line) ? byLine[line] : had ? (had.length === 1 ? had[0] : '') : matchTitle(x[0], titles);
      if (!link && unlinked.indexOf(String(x[0])) < 0) unlinked.push(String(x[0]));
      return [day, text(p.week), text(p.place), text(p.people), text(x[0]), text(x[1]), text(x[2]), text(link)];
    });
    added = rows.length;
    // 최근 회의가 위에 오도록 자리를 찾아 새 줄을 먼저 넣고 나서 예전 줄을 지운다. 중간에 실패해도 내용이 사라지지 않는다.
    sheet.insertRowsAfter(at, rows.length);
    var to = sheet.getRange(at + 1, 1, rows.length, 8);
    sheet.getRange(at + 1, 2, rows.length, 7).setNumberFormat('@');
    to.setBackground(null).setFontColor('#2F2B27').setFontWeight('normal').setVerticalAlignment('top').setWrap(true);
    sheet.getRange(at + 1, 1, rows.length, 1).setNumberFormat('yyyy-mm-dd');
    to.setValues(rows);
    old.reverse().forEach(function (r) { sheet.deleteRow(r > at ? r + rows.length : r); });
    SpreadsheetApp.flush();
  } finally {
    lock.releaseLock();
  }
  return { added: added, replaced: old.length, unlinked: unlinked };
}

function flatName(v) { return String(v == null ? '' : v).toLowerCase().replace(/[^0-9a-z가-힣]/g, ''); }

/** 대상 주차('(1월 1주) 1/4 ~ 1/10')에 해당하는 주간회의 안건 제목을 모은다. */
function agendaTitles(week) {
  var start = /(\d{1,2})\s*\/\s*(\d{1,2})\s*~/.exec(String(week || '')), out = [];
  if (!start) return out;
  AGENDA_GIDS.forEach(function (gid) {
    var sheet = SpreadsheetApp.getActive().getSheets().filter(function (s) { return s.getSheetId() === gid; })[0];
    if (!sheet) return;
    var cols = [];
    sheet.getDataRange().getDisplayValues().forEach(function (r) {
      if (/^구\s*분$/.test(String(r[0]).trim())) {
        cols = [];
        r.forEach(function (v, c) { var m = /(\d{1,2})\s*\/\s*(\d{1,2})\s*~/.exec(v); if (m && +m[1] === +start[1] && +m[2] === +start[2]) cols.push(c); });
        return;
      }
      cols.forEach(function (c) {
        String(r[c] || '').split('\n').forEach(function (line) {
          var m = /^(\d{1,2})\s*\.\s*(?!\d)(.+)$/.exec(line.replace(/\s+/g, ' ').trim());
          if (m && out.indexOf(m[2]) < 0) out.push(m[2]);
        });
      });
    });
  });
  return out;
}

/** 구분 이름과 글자가 가장 많이 겹치는 안건을 고른다. 애매하면 연결하지 않는다. */
function matchTitle(topic, titles) {
  var pairs = function (v) { var s = flatName(v), o = {}; for (var i = 0; i < s.length - 1; i++) o[s.substr(i, 2)] = 1; return Object.keys(o); };
  var a = pairs(topic), best = '', top = 0, second = 0;
  if (a.length < 3) return '';
  titles.forEach(function (t) {
    var b = pairs(t), hit = a.filter(function (x) { return b.indexOf(x) >= 0; }).length;
    if (b.length < 3) return;
    var score = 0.7 * hit / Math.min(a.length, b.length) + 0.3 * 2 * hit / (a.length + b.length);
    if (score > top) { second = top; top = score; best = t; } else if (score > second) second = score;
  });
  return top >= 0.6 && top - second >= 0.08 ? best : '';
}

/**
 * 화면에서 정리한 표를 Forecast 탭에 쓴다.
 * @param {{start: string, rows: Array<Array>}} p start는 'yyyy-mm-dd', rows의 첫 줄은 제목 줄
 */
function saveForecast(p) {
  var rows = p && p.rows, m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(p && p.start || '');
  if (!m || !rows || rows.length < 3) throw new Error('표 내용 없음');
  var cols = rows[0].length;
  if (rows.length > MAX_ROWS || cols > MAX_COLS || cols <= HEAD.length) throw new Error('표 크기가 정해진 범위를 벗어남');
  HEAD.forEach(function (h, i) { if (rows[0][i] !== h) throw new Error('제목 줄이 다름: ' + h); });
  var start = new Date(+m[1], +m[2] - 1, +m[3]);
  rows.forEach(function (r, y) {
    if (r.length !== cols) throw new Error((y + 1) + '번째 줄의 칸 수가 다름');
    for (var x = HEAD.length; x < cols; x++) {
      if (typeof r[x] !== 'number' || !isFinite(r[x])) throw new Error((y + 1) + '번째 줄에 숫자가 아닌 값 있음');
      if (y === 0 && new Date(start.getFullYear(), start.getMonth(), start.getDate() + x - HEAD.length).getDate() !== r[x]) throw new Error('조회 시작일과 표의 날짜가 다름');
    }
    // 글자가 수식으로 바뀌지 않게 막는다.
    for (x = 0; x < HEAD.length; x++) if (typeof r[x] === 'string' && /^[=+]/.test(r[x])) r[x] = "'" + r[x];
  });

  var lock = LockService.getDocumentLock();
  if (!lock.tryLock(15000)) throw new Error('다른 사람이 넣는 중. 잠시 뒤 다시 시도 필요');
  try {
    var sheet = tabByGid(FORECAST_GID, 'Forecast');
    // 줄을 넣거나 지웠을 수 있으므로 제목 글자로 위치를 찾는다.
    var top = sheet.getRange(1, 1, 10, 6).getValues(), first = 0, dateRow = 0;
    top.forEach(function (r, i) {
      if (!first && String(r[5]).trim() === '객실타입') first = i + 1;
      if (!dateRow && String(r[0]).trim() === '조회 시작일') dateRow = i + 1;
    });
    if (!dateRow) throw new Error("Forecast 탭 A열에 '조회 시작일' 칸 없음");
    if (!first) first = dateRow + 2;
    var need = first + rows.length - 1;
    if (sheet.getMaxRows() < need) sheet.insertRowsAfter(sheet.getMaxRows(), need - sheet.getMaxRows());
    if (sheet.getMaxColumns() < cols) sheet.insertColumnsAfter(sheet.getMaxColumns(), cols - sheet.getMaxColumns());
    sheet.getRange(first, 1, sheet.getMaxRows() - first + 1, sheet.getMaxColumns()).clearContent();
    sheet.getRange(first, 1, rows.length, cols).setValues(rows);
    sheet.getRange(dateRow, 3).setValue(start);
    SpreadsheetApp.flush();
  } finally {
    lock.releaseLock();
  }
  return { rows: rows.length - 2, days: cols - HEAD.length };
}
