// 소노펫 대시보드: 편집용 구글 시트를 읽어 화면에 보여 준다. 이 화면에서는 아무것도 저장하지 않는다.
(function () {
'use strict';
// 저장소가 공개라서 시트 ID는 코드에 적지 않는다. 주소의 # 뒤에서 받는다: #<시트 ID>/<화면>
var KEY = '';
// 편집하는 사람이 줄을 넣거나 지워도 되도록, 탭 전체를 읽고 제목 글자로 위치를 찾는다.
var SOURCES = {
  config: { gid: 50, range: 'A1:B40' },
  meeting: { gid: 10, range: 'A1:G40' },
  agenda: { gid: 80, range: 'A1:G400' },
  past: { gid: 70, range: 'A1:H2000' },
  schedule: { gid: 20, range: 'A1:AH130' },
  fcStart: { gid: 31, range: 'C1:C4' },
  forecast: { gid: 31, range: 'A1:CB60' },
  notes: { gid: 40, range: 'A1:F400' }
};
var LABEL = { notice: '화면 상단 공지', meetingId: '주간회의 원본 시트 ID', schedId: '스케줄 원본 시트 ID' };
var DOW = ['일', '월', '화', '수', '목', '금', '토'];
var TABS = ['today', 'meeting', 'schedule', 'forecast', 'notes'];
var D = {}, ERR = {}, loadedAt = 0, loading = false;
var S = { mtPart: '', mtWeek: '', scMode: 'day', scDay: 0, scPart: '', fcMonth: '', fcSize: '', ntMonth: '', ntKind: '' };
var $ = function (id) { return document.getElementById(id); };

/* ---------- 공통 ---------- */
function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
function kst() { var t = new Date(Date.now() + 9 * 36e5); return { y: t.getUTCFullYear(), m: t.getUTCMonth() + 1, d: t.getUTCDate(), w: t.getUTCDay(), h: t.getUTCHours() + t.getUTCMinutes() / 60, hh: t.getUTCHours(), mm: t.getUTCMinutes(), day: Math.floor(t.getTime() / 864e5) }; }
// 날짜는 1970-01-01부터의 일수로 다룬다.
function dayOf(y, m, d) { return Math.round(Date.UTC(y, m - 1, d) / 864e5); }
function parts(n) { var t = new Date(n * 864e5); return { y: t.getUTCFullYear(), m: t.getUTCMonth() + 1, d: t.getUTCDate(), w: t.getUTCDay() }; }
function md(n) { var p = parts(n); return p.m + '/' + p.d; }
function mdw(n) { var p = parts(n); return p.m + '/' + p.d + ' (' + DOW[p.w] + ')'; }
function two(n) { return (n < 10 ? '0' : '') + n; }
function comma(n) { return String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ','); }
function pct(a, b) { return b ? (a / b * 100).toFixed(1) + '%' : ''; }
function cellDay(v) { var m = /^Date\((\d+),(\d+),(\d+)/.exec(v || ''); return m ? dayOf(+m[1], +m[2] + 1, +m[3]) : null; }

function sheetUrl(id) { return 'https://docs.google.com/spreadsheets/d/' + encodeURIComponent(id) + '/edit'; }
function srcLink(k, text) { var id = one(k); return id ? '<a class="go" href="' + sheetUrl(id) + '" target="_blank" rel="noopener">' + text + '</a>' : ''; }
function one(k) { var r = (D.config || []).filter(function (r) { return String(r[0]).trim() === LABEL[k]; })[0]; return r ? r[1] || '' : ''; }
function findRow(rows, test) { for (var i = 0; i < rows.length; i++) if (test(rows[i])) return i; return -1; }
function isHead(r) { return /^구\s*분$/.test(String(r[0]).trim()); }
function to(t) { return '#' + KEY + '/' + t; }
function readHash() {
  var p = location.hash.slice(1).split('/');
  if (/^[\w-]{30,}$/.test(p[0])) { if (p[0] !== KEY) { KEY = p[0]; try { localStorage.setItem('dashKey', KEY); } catch (e) {} return true; } }
  else if (!KEY) { try { KEY = localStorage.getItem('dashKey') || ''; } catch (e) {} return !!KEY; }
  return false;
}

/* ---------- 시트 읽기 ---------- */
var seq = 0;
function fetchRange(src) {
  return new Promise(function (ok, no) {
    var cb = '__sp' + (++seq), s = document.createElement('script');
    var timer = setTimeout(function () { done(); no(new Error('시간 초과')); }, 25000);
    function done() { clearTimeout(timer); s.remove(); window[cb] = function () {}; }
    window[cb] = function (r) {
      done();
      if (!r || r.status === 'error') { no(new Error((r && r.errors && r.errors[0] && r.errors[0].detailed_message) || '읽기 실패')); return; }
      ok(r.table.rows.map(function (row) { return (row.c || []).map(function (c) { return c && c.v != null ? c.v : ''; }); }));
    };
    s.onerror = function () { done(); no(new Error('연결 실패')); };
    s.src = 'https://docs.google.com/spreadsheets/d/' + KEY + '/gviz/tq?gid=' + src.gid + '&range=' + src.range + '&headers=0&tqx=out:json;responseHandler:' + cb + '&_=' + Date.now();
    document.head.appendChild(s);
  });
}
function load() {
  if (loading) return;
  if (!KEY) { $('main').innerHTML = state('이 주소만으로는 내용 확인 불가. 전달받은 링크로 다시 접속'); return; }
  loading = true; $('stamp').textContent = '불러오는 중';
  var keys = Object.keys(SOURCES);
  Promise.all(keys.map(function (k) {
    return fetchRange(SOURCES[k]).then(function (r) { D[k] = r; delete ERR[k]; }, function (e) { ERR[k] = e.message; });
  })).then(function () {
    loading = false; loadedAt = Date.now();
    var n = kst(), bad = Object.keys(ERR).length;
    $('stamp').textContent = bad ? '일부 내용 불러오기 실패. 새로고침 필요' : n.m + '/' + n.d + ' ' + two(n.hh) + ':' + two(n.mm) + ' 기준';
    render();
  });
}

/* ---------- 데이터 정리 ---------- */
function meeting() {
  var rows = D.meeting; if (!rows) return null;
  var h = findRow(rows, isHead);
  if (h < 0) { var e = findRow(rows, function (r) { return /^회의록 탭 없음/.test(r[0]); }); return { error: e < 0 ? '' : rows[e][0] }; }
  return { cols: agendaCols(rows, h) };
}
// 'n/n ~ n/n'에서 기준일과 가장 가까운 해의 시작일과 끝일을 구한다.
function weekSpan(t, near) {
  var m = /(\d{1,2})\s*\/\s*(\d{1,2})\s*~\s*(\d{1,2})\s*\/\s*(\d{1,2})/.exec(t); if (!m) return null;
  var y = parts(near).y, a = null;
  [y - 1, y, y + 1].forEach(function (yy) { var d = dayOf(yy, +m[1], +m[2]); if (a === null || Math.abs(d - near) < Math.abs(a - near)) a = d; });
  var b = dayOf(parts(a).y, +m[3], +m[4]); if (b < a) b = dayOf(parts(a).y + 1, +m[3], +m[4]);
  return { a: a, b: b };
}
function monday(n) { return n - (parts(n).w + 6) % 7; }
function newWeek(a, b) {
  var today = kst().day;
  return { a: a, b: b, cur: a <= today && today <= b, parts: [], minutes: [], extra: [] };
}
// 제목 줄(구분, 금주, 차주)부터 다음 제목 줄 앞까지 주차별 안건을 읽는다.
function agendaCols(rows, h) {
  var end = findRow(rows.slice(h + 1), isHead), body = rows.slice(h + 1, end < 0 ? rows.length : h + 1 + end), cols = [];
  rows[h].forEach(function (t, c) {
    var w = weekSpan(t, kst().day); if (!w) return;
    var k = newWeek(w.a, w.b); cols.push(k);
    body.forEach(function (r) {
      var name = String(r[0]).trim(); if (!name) return;
      var items = parseItems(r[c]), when = String(r[c + 1] || '').split('\n').map(function (s) { return s.trim(); }).filter(Boolean);
      if (items.length === when.length) { items.forEach(function (it, i) { it.when = when[i]; }); when = []; }
      if (items.length) k.parts.push({ name: name, items: items, when: when });
    });
  });
  return cols;
}
// 주차마다 회의 전 안건과 그 안건을 다룬 회의록을 묶는다. 최근 주차가 앞에 온다.
function weeks() {
  var mt = meeting(), live = (mt && mt.cols) || [], list = live.slice(), rows = D.agenda || [], i;
  var at = function (a) { return list.filter(function (w) { return w.a === a; })[0]; };
  // 같은 주차가 두 탭에 있으면 나중에 만든 탭의 내용을 쓴다.
  for (i = rows.length - 1; i >= 0; i--) if (isHead(rows[i])) agendaCols(rows, i).forEach(function (w) {
    if (at(w.a) || !w.parts.length) return;
    list.push(w);
    // 원본에 다음 주차 탭이 미리 만들어져 있으면 이전 주차가 아니라 주차 버튼에 넣는다.
    if (live.length && w.a > kst().day) live.push(w);
  });
  live.sort(function (x, y) { return x.a - y.a; });
  past().forEach(function (c) {
    // 회의록에 대상 주차가 없으면 회의한 주의 다다음 주로 본다.
    var sp = weekSpan(c.week, c.a) || { a: monday(c.a) + 14, b: monday(c.a) + 20 }, w = at(sp.a);
    if (!w) list.push(w = newWeek(sp.a, sp.b));
    w.minutes.push(c);
    c.parts.forEach(function (p) {
      var rest = { name: p.name, items: [], when: [], ref: dref('past', c.a, p.name) };
      p.lines.forEach(function (l) {
        var o = l.link && linked(w, l.link);
        if (o) { o.it.min = (o.it.min || []).concat({ t: l.it ? [l.it.t].concat(l.it.d) : [p.name], when: l.when }); l.ref = dref('meet', w.a, o.p.name, o.k); }
        else if (l.it) { l.ref = rest.ref; rest.items.push(l.it); }
        else rest.when.push(l.when);
      });
      if (rest.items.length || rest.when.length) w.extra.push(rest);
    });
  });
  return { error: mt && mt.error, ready: !!mt, live: live, list: list.sort(function (x, y) { return y.a - x.a; }) };
}
function norm(t) { return String(t).toLowerCase().replace(/[^0-9a-z가-힣①-⑳]/g, ''); }
// 원본에서 안건 제목 뒤가 조금 바뀌어도(예: '협의 및 진행' -> '협의') 연결이 끊기지 않게 앞부분이 같으면 같은 안건으로 본다.
function linked(w, title) {
  var n = norm(title), all = agendaList(w), same = all.filter(function (y) { return norm(y.it.t) === n; })[0];
  if (same || n.length < 8) return same;
  var near = all.filter(function (y) { var t = norm(y.it.t); return t.length >= 8 && (t.indexOf(n) === 0 || n.indexOf(t) === 0); });
  return near.length === 1 ? near[0] : undefined;
}
// 안건에 이미 적힌 문장은 빼고 회의에서 새로 나온 내용만 남긴다.
function fresh(p, it) {
  var had = norm([it.t].concat(it.d).join(' ')), whens = norm([it.when || ''].concat(p.when).join(' '));
  return (it.min || []).map(function (m) {
    var t = m.t.filter(function (x) { return norm(x).length < 4 || had.indexOf(norm(x)) < 0; });
    return { t: t, when: m.when && (t.length || whens.indexOf(norm(m.when)) < 0) ? m.when : '' };
  }).filter(function (m) { return m.t.length || m.when; });
}
function parseItems(text) {
  var out = [];
  String(text || '').split('\n').forEach(function (line) {
    var s = line.replace(/\s+/g, ' ').trim(); if (!s) return;
    var m = /^(\d{1,2})\s*\.\s*(?!\d)(.+)$/.exec(s);
    if (m) out.push({ t: m[2], d: [] });
    else { s = s.replace(/^[└ㄴ\-·∙]\s*/, ''); if (out.length) out[out.length - 1].d.push(s); else out.push({ t: s, d: [] }); }
  });
  return out;
}
// 지난회의록 탭은 한 줄에 내용 하나. 회의일이 같은 줄을 한 회의로 묶는다. H열 '주차 안건'이 있으면 그 안건의 내용으로 본다.
function past() {
  var rows = D.past || [], h = findRow(rows, function (r) { return String(r[4]).trim() === '구분'; }), list = [];
  if (h < 0) return list;
  var split = function (v) { return String(v || '').split('\n').map(function (t) { return t.replace(/\s+/g, ' ').replace(/^ ?↳/, '').trim(); }).filter(Boolean); };
  rows.slice(h + 1).forEach(function (r) {
    var a = cellDay(r[0]), name = String(r[4] || '').trim(); if (a === null || !name) return;
    var c = list.filter(function (k) { return k.a === a; })[0]; if (!c) list.push(c = { a: a, parts: [] });
    ['week', 'place', 'people'].forEach(function (k, i) { c[k] = c[k] || String(r[i + 1] || '').trim(); });
    var p = c.parts.filter(function (k) { return k.name === name; })[0]; if (!p) c.parts.push(p = { name: name, items: [], when: [], lines: [] });
    var text = split(r[5]), when = split(r[6]), it = text.length ? { t: text[0], d: text.slice(1), when: when.join(', ') } : null;
    if (it) p.items.push(it); else p.when = p.when.concat(when);
    p.lines.push({ it: it, when: when.join(', '), link: String(r[7] || '').trim() });
  });
  return list.sort(function (x, y) { return y.a - x.a; });
}
function schedule() {
  var rows = D.schedule; if (!rows || !rows.length) return null;
  var h = findRow(rows, isHead), t = findRow(rows, function (r) { return /^불러온 탭/.test(r[0]); });
  var m = t < 0 ? null : /(\d{2})년\s*(\d{1,2})월/.exec(rows[t][0]);
  if (!m || h < 0) return { error: 1 };
  var y = 2000 + +m[1], mo = +m[2], len = new Date(Date.UTC(y, mo, 0)).getUTCDate(), people = [];
  rows.slice(h + 2).forEach(function (r) {
    var name = String(r[1] || '').trim(); if (!name) return;
    people.push({ part: String(r[0] || '기타').trim(), name: name, days: r.slice(2, 2 + len).map(shift) });
  });
  // 원본 스케줄표는 팀의 선임 순서다. 시간이나 이름으로 다시 정렬하지 않고, 떨어져 있는 같은 파트만 모은다.
  var names = uniq(people.map(function (p) { return p.part; }));
  people = [].concat.apply([], names.map(function (t) { return people.filter(function (p) { return p.part === t; }); }));
  return { y: y, m: mo, len: len, people: people, partNames: names };
}
function shift(v) {
  v = String(v || '').trim(); if (!v) return null;
  if (v === '휴무') return { off: 1 };
  var m = /^(\d{2}):(\d{2})~(\d{2}):(\d{2})$/.exec(v);
  if (m) {
    var min = ((+m[3] * 60 + +m[4]) - (+m[1] * 60 + +m[2]) + 1440) % 1440;
    // 휴게시간 포함 9시간이 정상 근무. 10시간은 탄력근무, 10시간 초과는 연장 근무
    return { a: +m[1] + m[2] / 60, b: +m[3] + m[4] / 60, t: v, x: min > 600 ? 'x2' : min === 600 ? 'x1' : '' };
  }
  return { etc: /^(교육|출장|반차)$/.test(v) ? v : '근무코드 ' + v, raw: v };
}
function uniq(a) { return a.filter(function (x, i) { return a.indexOf(x) === i; }); }
function dayStaff(sc, d) {
  var on = [], off = [];
  sc.people.forEach(function (p) { var s = p.days[d - 1]; if (!s) return; (s.off ? off : on).push({ p: p, s: s }); });
  return { on: on, off: off };
}
function forecast() {
  var rows = D.forecast; if (!rows || !rows.length) return null;
  var h = findRow(rows, function (r) { return String(r[5]).trim() === '객실타입'; }), head = rows[h] || [], n = 0;
  while (head[8 + n] >= 1 && head[8 + n] <= 31) n++;
  if (!n) return { error: '붙여 넣은 표에 날짜 줄 없음. 편집용 시트 Forecast 탭 확인 필요' };
  var start = null, warn = '', today = kst().day;
  (D.fcStart || []).forEach(function (r) { if (start === null) start = cellDay(r[0]); });
  if (start === null || parts(start).d !== head[8]) {
    var g = today; for (var k = 0; k < 62 && parts(g).d !== head[8]; k++) g--;
    start = g; warn = '편집용 시트의 조회 시작일과 표의 첫 날짜(' + head[8] + '일)가 다름. ' + md(g) + '부터로 보고 표시함';
  }
  var days = []; for (var i = 0; i < n; i++) days.push(start + i);
  if (days.some(function (d, i) { return parts(d).d !== head[8 + i]; })) warn = '표의 날짜가 이어지지 않음. 편집용 시트 확인 필요';
  var types = [], total = null;
  rows.slice(h + 1).forEach(function (r) {
    var v = r.slice(8, 8 + n).map(function (x) { return +x || 0; });
    if (String(r[3]).trim() === '합계') total = { cap: +r[7] || 0, v: v };
    else if (r[5]) types.push({ size: String(r[4]).replace('평형', '평'), name: String(r[5]).replace(/^Pet Club\s*/, '').replace(/\s*\/\s*/g, ', ').replace(/, 침대$/, ''), rooms: +r[6] || 0, cap: +r[7] || 0, v: v });
  });
  if (!total) total = { cap: types.reduce(function (a, t) { return a + t.cap; }, 0), v: days.map(function (_, i) { return types.reduce(function (a, t) { return a + t.v[i]; }, 0); }) };
  return { days: days, start: start, types: types, total: total, warn: warn };
}
function notes() {
  if (!D.notes) return null;
  return D.notes.filter(function (r) { return r[3] && r[3] !== '제목'; }).map(function (r) {
    var a = cellDay(r[0]), b = cellDay(r[1]);
    return { a: a, b: b === null || b < a ? a : b, kind: String(r[2] || '기타'), t: String(r[3]), d: String(r[4] || ''), who: String(r[5] || '') };
  }).sort(function (x, y) { return (x.a === null ? 1e9 : x.a) - (y.a === null ? 1e9 : y.a); });
}
function span(n) { return n.a === null ? '날짜 미정' : n.b > n.a ? md(n.a) + '~' + md(n.b) : mdw(n.a); }

/* ---------- 조각 ---------- */
// 누르면 그 내용으로 화면이 바뀌는 항목은 data-d="종류|값|값"을 갖는다.
function dref() { return Array.prototype.map.call(arguments, encodeURIComponent).join('|'); }
function pick() { return ' data-d="' + dref.apply(null, arguments) + '" role="button" tabindex="0"'; }
function pickNote(x) { return pick('note', x.a === null ? '' : x.a, x.t); }
function state(msg) { return '<p class="state">' + msg + '</p>'; }
function missing(key, what) { return ERR[key] ? state(what + ' 불러오기 실패. 아래 새로고침 필요') : state('내용 불러오는 중'); }
function opts(key, list, one, now) {
  if (now === undefined) now = S[key];
  return '<div class="opts' + (one ? ' ' + (one === 1 ? 'one' : one) : '') + '">' + list.map(function (o) {
    return '<button type="button" data-set="' + key + '" data-v="' + esc(o[0]) + '" aria-pressed="' + (String(now) === String(o[0])) + '">' + esc(o[1]) + (o[2] ? '<small>' + esc(o[2]) + '</small>' : '') + '</button>';
  }).join('') + '</div>';
}
// 오른쪽 칸의 고르기 버튼. list의 한 칸은 [data-d 값, 이름]이다.
function picks(cls, list) {
  return '<div class="opts ' + cls + '">' + list.map(function (o) {
    return '<button type="button" data-d="' + o[0] + '" title="' + esc(o[1]) + '" aria-pressed="' + (o[0] === SEL) + '"><span>' + esc(o[1]) + '</span></button>';
  }).join('') + '</div>';
}
// 달력 모양 날짜 버튼. at은 날짜별로 { attr: 버튼 속성, on: 선택 여부, no: 누를 수 없음, mark: 밑줄 }을 돌려준다.
function dayPick(y, m, at) {
  var first = dayOf(y, m, 1), len = new Date(Date.UTC(y, m, 0)).getUTCDate(), now = kst().day, h = '<div class="opts days">' + DOW.map(function (w) { return '<i>' + w + '</i>'; }).join('');
  for (var k = 0; k < parts(first).w; k++) h += '<span></span>';
  for (var n = first; n < first + len; n++) {
    var o = at(n);
    h += '<button type="button" ' + o.attr + ' aria-label="' + dateTitle(n) + '" aria-pressed="' + !!o.on + '" class="' + (n === now ? 'now' : '') + (o.mark ? ' mk' : '') + '"' + (o.no ? ' disabled' : '') + '>' + parts(n).d + '<small>' + DOW[parts(n).w] + '</small></button>';
  }
  return h + '</div>';
}
function dayRef(n) { var r = dref('day', n); return { attr: 'data-d="' + r + '"', on: r === SEL }; }
// 파트마다 근무자와 시간만 두 줄로 놓는다. 시간 막대는 파트를 골랐을 때 나온다.
function roster(sc, on, off, live) {
  var n = kst();
  return sc.partNames.map(function (part) {
    var mine = function (x) { return x.p.part === part; }, a = on.filter(mine), b = off.filter(mine); if (!a.length && !b.length) return '';
    return group(part, '근무 ' + a.length + '명', (a.length ? '<ul class="who">' + a.map(function (x) {
      var s = x.s, now = live && s.t && s.a <= n.h && n.h < s.b;
      return '<li' + (now ? ' class="on"' : '') + pick('person', part, x.p.name) + '><span>' + esc(x.p.name) + '</span><small>' + (s.t ? s.t.replace('~', ' ~ ') : esc(s.etc)) + '</small></li>';
    }).join('') + '</ul>' : '') + (b.length ? '<p class="rest"><b>휴무</b>' + b.map(function (x) { return '<span' + pick('person', part, x.p.name) + '>' + esc(x.p.name) + '</span>'; }).join(', ') + '</p>' : ''));
  }).join('');
}
function gantt(list, live) {
  var n = kst(), A = 8, B = 23, W = B - A, h = '<div class="gantt"><div class="g-axis"><div>';
  for (var t = A; t <= B; t += 1) if ((t - A) % 2 === 0 || t === B) h += '<i style="left:' + (t - A) / W * 100 + '%">' + (t === B ? '' : t + '시') + '</i>';
  h += '</div></div>';
  uniq(list.map(function (x) { return x.p.part; })).forEach(function (part) {
    var g = list.filter(function (x) { return x.p.part === part; });
    h += '<div class="g-part">' + esc(part) + ' <span>' + g.length + '명</span></div>';
    g.forEach(function (x) {
      var s = x.s, on = live && s.t && s.a <= n.h && n.h < s.b;
      h += '<div class="g-row' + (on ? ' on' : '') + '"' + pick('person', x.p.part, x.p.name) + '><span class="g-name">' + esc(x.p.name) + '</span><span class="g-time">' + (s.t ? s.t.replace('~', ' ~ ') : esc(s.etc)) + '</span><div class="g-track">';
      if (s.t) {
        var a = Math.max(s.a, A), b = Math.min(s.b, B);
        h += '<div class="g-bar' + (on ? ' on' : '') + '" style="left:' + (a - A) / W * 100 + '%;width:' + Math.max(b - a, 0.5) / W * 100 + '%"></div>';
      }
      if (live && n.h >= A && n.h <= B) h += '<div class="g-now" style="left:' + (n.h - A) / W * 100 + '%"></div>';
      h += '</div></div>';
    });
  });
  return h + '</div>';
}
function offLine(off) { return off.length ? '<p class="off"><b>휴무 ' + off.length + '명</b>' + off.map(function (x) { return '<span' + pick('person', x.p.part, x.p.name) + '>' + esc(x.p.name) + '</span>'; }).join(', ') + '</p>' : ''; }

/* ---------- 오늘 ---------- */
function viewToday() {
  var n = kst(), sc = schedule(), fc = forecast(), mt = meeting(), nt = notes(), h = '';
  var ok = sc && !sc.error && sc.y === n.y && sc.m === n.m, st = ok ? dayStaff(sc, n.d) : null;
  var fi = fc && !fc.error ? fc.days.indexOf(n.day) : -1, sum = [];
  if (st) sum.push(['근무', st.on.length + '명'], ['지금 근무 중', st.on.filter(function (x) { return x.s.t && x.s.a <= n.h && n.h < x.s.b; }).length + '명'], ['휴무', st.off.length + '명']);
  if (fi >= 0) sum.push(['예약 객실', fc.total.v[fi] + '실'], ['점유율', pct(fc.total.v[fi], fc.total.cap)]);
  h += '<div class="today"><section class="hero"><img src="sonyar.png" alt="" width="72" height="104"><div class="hero-top"><div><h1>' + n.m + '월 ' + n.d + '일 ' + DOW[n.w] + '요일</h1><p class="hint">이름, 날짜, 일정, 안건을 누르면 해당 내용 바로 표시</p></div></div><dl class="stats">' + sum.map(function (x) { return '<div><dt>' + x[0] + '</dt><dd>' + x[1] + '</dd></div>'; }).join('') + '</dl>';
  if (st) h += gantt(st.on, true) + offLine(st.off);
  else h += sc ? '<p class="warn" style="margin-top:16px">이번 달 스케줄 없음. 편집용 시트 설정 탭에서 스케줄 탭 이름 확인 필요</p>' : missing('schedule', '스케줄');
  h += '</section><div class="stack">';

  h += '<section class="panel"><h2>다가오는 일정 <a href="' + to('notes') + '">월간 특이사항 보기</a></h2>';
  if (nt) {
    var up = nt.filter(function (x) { return x.a !== null && x.a >= n.day && x.a <= n.day + 14; }), run = nt.filter(function (x) { return x.a !== null && x.a < n.day && x.b >= n.day; });
    h += up.length ? '<ul class="up">' + up.slice(0, 8).map(function (x) { return '<li' + pickNote(x) + '><time' + (x.a === n.day ? ' class="t"' : '') + '>' + (x.a === n.day ? '오늘' : mdw(x.a)) + '</time><span>' + esc(x.t) + '</span></li>'; }).join('') + '</ul>' : '<p>2주 내 예정된 일정 없음</p>';
    if (up.length > 8) h += '<p class="more">이 밖에 2주 내 예정 ' + (up.length - 8) + '건</p>';
    if (run.length) h += '<h3>진행 중</h3><ul class="up">' + run.map(function (x) { return '<li' + pickNote(x) + '><time class="r">~' + md(x.b) + '</time><span>' + esc(x.t) + '</span></li>'; }).join('') + '</ul>';
  } else h += missing('notes', '특이사항');
  h += '</section>';

  h += '<section class="panel"><h2>앞으로 7일 예약 객실 <a href="' + to('forecast') + '">포케스팅 보기</a></h2>';
  if (fi >= 0) {
    h += '<div class="week7">';
    for (var i = fi; i < Math.min(fi + 7, fc.days.length); i++) {
      var v = fc.total.v[i], over = v > fc.total.cap;
      h += '<div class="' + (i === fi ? 'now' : '') + (over ? ' full' : '') + '"' + pick('day', fc.days[i]) + '><div class="b"><i style="height:' + Math.min(v / fc.total.cap * 100, 100) + '%"></i></div><em>' + v + '실</em><small>' + (i === fi ? '오늘' : '<span>' + mdw(fc.days[i]).replace(' ', '</span><wbr><span>') + '</span>') + '</small></div>';
    }
    h += '</div><p class="off">운영 객실 ' + comma(fc.total.cap) + '실 기준</p>';
  } else h += fc ? '<p>오늘 날짜가 포함된 포케스팅 자료 없음</p>' : missing('forecast', '포케스팅');
  h += '</section>';

  h += '<section class="panel"><h2>이번 주 회의 내용 <a href="' + to('meeting') + '">회의록 보기</a></h2>';
  if (mt && mt.cols) {
    var cur = mt.cols.filter(function (c) { return c.cur; })[0];
    h += cur && cur.parts.length ? '<dl class="brief">' + cur.parts.map(function (p) { return '<dt>' + esc(p.name) + '</dt>' + p.items.map(function (it, i) { return '<dd' + pick('meet', cur.a, p.name, i) + '>' + esc(it.t) + (it.when ? ' <span>' + esc(it.when) + '</span>' : '') + '</dd>'; }).join(''); }).join('') + '</dl>' : '<p>이번 주 회의록 등록 전</p>';
  } else h += mt ? '<p>' + esc(mt.error || '회의록 읽기 실패') + '</p>' : missing('meeting', '회의록');
  return { main: h + '</section></div></div>' };
}

/* ---------- 주간회의록 ---------- */
var EXTRA = '회의 추가 내용';
function viewMeeting() {
  // 기본은 가장 최근에 회의한 일정. 회의록이 하나도 없으면 오늘과 가장 가까운 일정.
  var ws = weeks(), last = ws.list.filter(function (w) { return w.minutes.length; }).sort(function (x, y) { return y.minutes[0].a - x.minutes[0].a; })[0]
    || ws.list.slice().sort(function (x, y) { return Math.abs(x.a - kst().day) - Math.abs(y.a - kst().day); })[0];
  // 안건을 골라 둔 상태면 일정 버튼과 안건 목록도 그 안건의 일정에 맞춘다.
  var picked = SEL && ws.list.filter(function (w) { return weekItems(w).some(function (y) { return y.ref === SEL; }); })[0];
  if (picked) S.mtWeek = picked === last ? '' : String(picked.a);
  var one = picked || ws.list.filter(function (w) { return String(w.a) === S.mtWeek; })[0] || last;
  var names = one ? uniq(one.parts.filter(function (p) { return p.items.length; }).map(function (p) { return p.name; })) : [];
  if (one && one.extra.length) names.push(EXTRA);
  if (names.indexOf(S.mtPart) < 0 || picked && !partItems(picked).some(function (y) { return y.ref === SEL; })) S.mtPart = '';
  var h = one && !ws.error ? '' : '<div class="head"><h1>주간회의록</h1></div>';
  if (one && ws.error) h += '<p class="warn">' + esc(ws.error) + '</p>';
  h += one ? weekPanel(one) : ws.ready ? state(esc(ws.error || '회의록 읽기 실패')) : missing('meeting', '회의록');
  return { main: h, side: meetSide(ws, names, one, last) };
}
// 그 주차 안건을 다룬 회의 날짜. 보통 하나지만 회의록이 둘이면 이어 쓴다.
function metOn(w, f) { return w.minutes.map(function (c) { return f(c.a); }).join(', '); }
function ymdw(n) { return parts(n).y + '. ' + mdw(n).replace('/', '. '); }
function period(w) { return md(w.a) + '~' + md(w.b); }
// 두 달에 걸친 일정은 날짜가 더 많은 달에 넣는다. 원본의 '(12월 1주) 11/30 ~ 12/6' 표기와 같다.
function monthOf(w) { var p = parts(Math.floor((w.a + w.b) / 2)); return p.y * 100 + p.m; }
function extraName(w) { return w.parts.length ? EXTRA : '회의 내용'; }
function weekPanel(w) {
  var ps = w.parts.filter(function (p) { return p.items.length && (!S.mtPart || p.name === S.mtPart); }), ex = !S.mtPart || S.mtPart === EXTRA ? w.extra : [];
  // 제목은 일정 기간, 그 아래에 회의한 날과 장소, 참석자.
  var h = '<section class="panel mt"><h1>' + period(w) + '</h1>' + metas(w, []);
  if (!ps.length && !ex.length) return h + '<p class="state">등록된 내용 없음</p></section>';
  return h + ps.map(function (p) { return group(p.name, p.items.length + '건', agenda(w, p)); }).join('') + (ex.length ? group(extraName(w), ex.length + '건', ex.map(extraPart).join('')) : '') + '</section>';
}
function metas(w, first) {
  var row = function (list) { return '<dl class="meta">' + list.filter(function (r) { return r[1]; }).map(function (r) { return '<div><dt>' + r[0] + '</dt><dd>' + esc(r[1]) + '</dd></div>'; }).join('') + '</dl>'; };
  if (w.minutes.length) return w.minutes.map(function (c) { return row(first.concat([['회의일자', ymdw(c.a)], ['장소', c.place], ['참석자', c.people]])); }).join('');
  return (first.length ? row(first) : '') + '<p class="meta">' + (ERR.past ? '회의록 불러오기 실패. 새로고침 필요' : '회의록 등록 전. 회의 전 안건만 표시') + '</p>';
}
// 구분 이름은 왼쪽 칸, 그 구분의 안건은 오른쪽 칸.
function group(name, n, html, cls) { return '<div class="gp' + (cls || '') + '"><h3>' + esc(name) + (n ? '<small>' + n + '</small>' : '') + '</h3><div>' + html + '</div></div>'; }
function whenLine(label, list) { return list.length ? '<p class="when">' + label + ' ' + list.map(esc).join(', ') + '</p>' : ''; }
// '판매 기간 : …'처럼 적힌 줄은 항목 이름과 내용으로 나누어 줄을 맞춘다. 이름이 없는 줄은 내용 칸에 이어 쓴다.
function lines(d, when) {
  var rows = d.map(function (t) { var m = /^([가-힣A-Za-z][가-힣A-Za-z ·&]{0,9}?)\s+:\s*(\S.*)$/.exec(t); return m ? [m[1], m[2]] : ['', t]; });
  if (when) rows.unshift([rows.some(function (r) { return r[0] === '일정'; }) ? '날짜' : '일정', when]);
  if (!rows.length) return '';
  return '<dl class="ln' + (rows.some(function (r) { return r[0]; }) ? '' : ' plain') + '">' + rows.map(function (r) { return '<div><dt>' + esc(r[0]) + '</dt><dd>' + esc(r[1]) + '</dd></div>'; }).join('') + '</dl>';
}
function agenda(w, p) {
  return whenLine('일정', p.when) + p.items.map(function (it, i) {
    return '<div class="it"' + pick('meet', w.a, p.name, i) + '><b>' + esc(it.t) + '</b>' + lines(it.d, it.when) + minList(w, p, it) + '</div>';
  }).join('');
}
function said(t, when) { return '<li><span>' + t + '</span>' + (when ? '<small>' + esc(when) + '</small>' : '') + '</li>'; }
function minList(w, p, it) {
  if (!it.min) return '';
  var f = fresh(p, it);
  return '<div class="min"><strong>회의 내용</strong>' + (f.length ? '<ul>' + f.map(function (m) { return said(m.t.length ? m.t.map(esc).join('<br>') : '일정·담당', m.when); }).join('') + '</ul>' : '<p>안건과 같음</p>') + '</div>';
}
function extraPart(p) {
  return '<div class="xp" data-d="' + p.ref + '" role="button" tabindex="0"><h4>' + esc(p.name) + '</h4><div>' + whenLine('일정·담당', p.when) + p.items.map(function (it) {
    return '<div class="xl"><p>' + esc(it.t) + it.d.map(function (d) { return '<br>' + esc(d); }).join('') + '</p>' + (it.when ? '<small>' + esc(it.when) + '</small>' : '') + '</div>';
  }).join('') + '</div></div>';
}
function partItems(w) { return weekItems(w).filter(function (y) { return !S.mtPart || (y.extra ? S.mtPart === EXTRA : y.part === S.mtPart); }); }
function meetSide(ws, names, one, last) {
  var h = '';
  if (one) {
    var top = monthOf(ws.list[0]), now = one === last ? '' : one.a, m = monthOf(one), val = function (w) { return w === last ? '' : w.a; };
    // 달을 누르면 그 달에서 가장 최근에 회의한 일정이 열린다. 지금 보는 달은 다시 눌러도 그대로다. 1년 넘게 지난 달에는 해를 붙인다.
    var months = uniq(ws.list.map(monthOf)).map(function (k) {
      var in1 = ws.list.filter(function (w) { return monthOf(w) === k; }), old = top - k >= 100;
      return [k === m ? now : val(in1.filter(function (w) { return w.minutes.length; })[0] || in1[0]), (old ? Math.floor(k / 100) % 100 + '년 ' : '') + k % 100 + '월'];
    });
    h += '<section class="wks"><h2>일정</h2>' + opts('mtWeek', months, 'mon', now) + opts('mtWeek', ws.list.filter(function (w) { return monthOf(w) === m; }).map(function (w) { return [val(w), period(w)]; }), 'wk', now) + '</section>';
  }
  if (names.length) {
    var all = weekItems(one), of = function (n) { return all.filter(function (y) { return n === EXTRA ? y.extra : !y.extra && y.part === n; }); };
    // 전체일 때는 모든 구분을 펼치고, 구분을 고르면 그 구분의 안건만 펼친다.
    h += '<section class="ags"><h2>안건</h2><div class="opts-x"><div class="ag">' + agHead('mtPart', '', '전체', all.length) + '</div>' + names.map(function (n) {
      return '<div class="ag">' + agHead('mtPart', n, n === EXTRA ? extraName(one) : n, of(n).length) + (!S.mtPart || S.mtPart === n ? picks('line', of(n).map(function (y) { return [y.ref, y.t]; })) : '') + '</div>';
    }).join('') + '</div></section>';
  }
  if (ERR.past || ERR.agenda) h += '<section><h2>알림</h2><p>일부 내용 불러오기 실패. 새로고침 필요</p></section>';
  return h + '<section class="memo"><p>안건은 원본 주간회의 시트, 회의 내용은 편집용 시트의 지난회의록 탭 표시</p>' + srcLink('meetingId', '원본 주간회의 시트 열기') + '</section>';
}

/* ---------- 스케줄 ---------- */
function viewSchedule() {
  var sc = schedule(), n = kst(); if (!sc) return { main: missing('schedule', '스케줄') };
  var link = srcLink('schedId', '스케줄 원본 시트 열기');
  if (sc.error) return { main: state('이번 달 스케줄 없음. 편집용 시트 설정 탭에서 스케줄 탭 이름 확인 필요'), side: '<section>' + link + '</section>' };
  var isNow = sc.y === n.y && sc.m === n.m;
  if (!S.scDay || S.scDay > sc.len) S.scDay = isNow ? n.d : 1;
  var who = SEL.split('|').map(decodeURIComponent); if (who[0] === 'person' && who[1] !== S.scPart) S.scPart = '';
  var pass = function (p) { return !S.scPart || p.part === S.scPart; };
  var h = isNow ? '' : '<p class="warn">불러온 스케줄이 ' + sc.y + '년 ' + sc.m + '월분임. 편집용 시트 설정 탭 확인 필요</p>';
  if (S.scMode === 'day') {
    var st = dayStaff(sc, S.scDay), dn = dayOf(sc.y, sc.m, S.scDay), on = st.on.filter(function (x) { return pass(x.p); }), off = st.off.filter(function (x) { return pass(x.p); }), live = isNow && S.scDay === n.d;
    h += '<div class="head"><div><h1>' + sc.m + '월 ' + S.scDay + '일 ' + DOW[parts(dn).w] + '요일</h1><p>근무 ' + on.length + '명, 휴무 ' + off.length + '명' + (live ? ', <span class="nowkey">지금 근무 중 ' + on.filter(function (x) { return x.s.t && x.s.a <= n.h && n.h < x.s.b; }).length + '명</span>' : '') + '</p></div><div class="daynav"><button type="button" data-day="-1"' + (S.scDay < 2 ? ' disabled' : '') + '>전날</button>' + (isNow ? '<button type="button" data-day="0">오늘</button>' : '') + '<button type="button" data-day="1"' + (S.scDay >= sc.len ? ' disabled' : '') + '>다음 날</button></div></div>';
    h += !S.scPart && on.length ? '<section class="panel mt one day">' + roster(sc, on, off, live) + '</section>' : '<section class="panel">' + (on.length ? gantt(on, live).replace('class="gantt"', 'class="gantt" style="margin-top:0"') : state('조건에 맞는 근무자 없음')) + offLine(off) + '</section>';
  } else {
    h += '<div class="head"><div><h1>' + sc.y + '년 ' + sc.m + '월 근무표</h1><p>이름을 누르면 개인별 근무, 날짜를 누르면 그날 근무자 표시</p></div></div><div class="scroll"><table class="month"><thead><tr><th scope="col">이름</th>';
    for (var d = 1; d <= sc.len; d++) { var w = parts(dayOf(sc.y, sc.m, d)).w; h += '<th scope="col" class="' + (isNow && d === n.d ? 'td' : w === 0 || w === 6 ? 'we' : '') + '"><span' + pick('day', dayOf(sc.y, sc.m, d)) + '>' + d + '<small>' + DOW[w] + '</small></span></th>'; }
    h += '</tr></thead><tbody>';
    sc.partNames.forEach(function (part) {
      var ps = sc.people.filter(function (p) { return p.part === part && pass(p); }); if (!ps.length) return;
      h += '<tr class="grp"><th scope="rowgroup">' + esc(part) + '</th><td colspan="' + sc.len + '"></td></tr>';
      ps.forEach(function (p) {
        h += '<tr><th scope="row"><span' + pick('person', p.part, p.name) + '>' + esc(p.name) + '</span></th>';
        for (var d = 1; d <= sc.len; d++) {
          var s = p.days[d - 1], c = isNow && d === n.d ? 'td ' : '', t = '';
          if (s && s.off) { c += 'off0'; t = '휴무'; } else if (s && s.t) { c += s.a < 10 ? 's1' : s.a < 12 ? 's2' : 's3'; t = s.t.slice(0, 5) + '<br>' + s.t.slice(6); } else if (s) t = esc(s.raw);
          h += '<td class="' + c + '">' + t + '</td>';
        }
        h += '</tr>';
      });
    });
    h += '</tbody></table></div><div class="key"><span><i style="background:#F4F3F2"></i>10시 전 출근</span><span><i style="background:#E1DFDD"></i>10시~11시 30분 출근</span><span><i style="background:#C9C5C0"></i>12시 이후 출근</span></div>';
  }
  var side = '<section><h2>보기</h2>' + opts('scMode', [['day', '하루'], ['month', '한 달']], 0, SEL ? '' : S.scMode) + '</section>';
  side += '<section><h2>' + sc.m + '월</h2>' + dayPick(sc.y, sc.m, function (k) { var d = parts(k).d; return { attr: 'data-set="scDay" data-v="' + d + '"', on: !SEL && S.scMode === 'day' && S.scDay === d }; }) + '</section>';
  // 이름은 파트를 골랐을 때만 펼친다. 전체 보기에서 사람을 고르면 그 사람의 파트를 펼친다.
  var open = S.scPart || (who[0] === 'person' ? who[1] : '');
  side += '<section class="ags"><h2>파트</h2><div class="opts-x"><div class="ag">' + agHead('scPart', '', '전체', sc.people.length + '명') + '</div>' + sc.partNames.map(function (t) {
    var ps = sc.people.filter(function (p) { return p.part === t; });
    return '<div class="ag">' + agHead('scPart', t, t, ps.length + '명') + (t === open ? picks('line duo', ps.map(function (p) { return [dref('person', p.part, p.name), p.name]; })) : '') + '</div>';
  }).join('') + '</div></section>';
  return { main: h, side: side + '<section class="memo"><p>연차, 주휴 등은 모두 휴무로 표시. \'근무코드\'로 보이는 칸은 시간 미등록 코드</p>' + link + '</section>' };
}

/* ---------- 포케스팅 ---------- */
function viewForecast() {
  var fc = forecast(); if (!fc) return { main: D.forecast ? state('등록된 포케스팅 자료 없음') : missing('forecast', '포케스팅') };
  if (fc.error) return { main: state(esc(fc.error)) };
  var n = kst(), key = function (d) { var p = parts(d); return p.y + '-' + p.m; }, ms = uniq(fc.days.map(key)), cap = fc.total.cap;
  if (S.fcMonth && ms.indexOf(S.fcMonth) < 0) S.fcMonth = '';
  var day = /^day\|/.test(SEL) ? key(+SEL.split('|')[1]) : ''; if (S.fcMonth && ms.indexOf(day) >= 0) S.fcMonth = day;
  var idx = fc.days.map(function (_, i) { return i; }).filter(function (i) { return !S.fcMonth || key(fc.days[i]) === S.fcMonth; });
  var h = '<div class="head"><div><h1>포케스팅</h1><p>' + mdw(fc.start) + ' 조회 자료, 운영 객실 ' + comma(cap) + '실 기준. 날짜나 객실 타입을 누르면 그 내용만 표시</p></div></div>' + (fc.warn ? '<p class="warn">' + esc(fc.warn) + '</p>' : '');
  if (n.day - fc.start > 7) h += '<p class="warn">조회한 지 ' + (n.day - fc.start) + '일 지난 자료</p>';
  h += '<section class="panel"><div class="months">' + ms.map(function (m) {
    var ii = fc.days.map(function (_, i) { return i; }).filter(function (i) { return key(fc.days[i]) === m; }), s = ii.reduce(function (a, i) { return a + fc.total.v[i]; }, 0);
    return '<div><span>' + m.split('-')[1] + '월 평균 점유율</span><b>' + pct(s, cap * ii.length) + '</b><small>' + md(fc.days[ii[0]]) + '~' + md(fc.days[ii[ii.length - 1]]) + ', 예약 ' + comma(s) + '실</small></div>';
  }).join('') + '</div>';
  var top = Math.max(cap, Math.max.apply(null, fc.total.v)) * 1.02, peak = {};
  ms.forEach(function (m) { var b = -1; idx.forEach(function (i) { if (key(fc.days[i]) === m && (b < 0 || fc.total.v[i] > fc.total.v[b])) b = i; }); if (b >= 0) peak[b] = 1; });
  h += '<h2>날짜별 예약 객실</h2><div class="chart"><div class="plot"><div class="cap" style="bottom:calc((100% - 22px)*' + cap / top + ')"><span>운영 ' + cap + '실</span></div>' + idx.map(function (i) {
    var v = fc.total.v[i], w = parts(fc.days[i]).w, y = v / top;
    var tip = mdw(fc.days[i]) + '  예약 ' + v + '실, 점유율 ' + pct(v, cap) + (v > cap ? ', 운영 객실보다 ' + (v - cap) + '실 많음' : '');
    return '<button type="button" class="' + (v > cap ? 'full' : w === 5 || w === 6 ? 'we' : '') + '" data-d="' + dref('day', fc.days[i]) + '" data-tip="' + esc(tip) + '" aria-label="' + esc(tip) + '"><i style="height:' + y * 100 + '%"></i>' + (peak[i] ? '<em style="bottom:calc(' + y * 100 + '% + 3px)">' + v + '</em>' : '') + '</button>';
  }).join('') + '</div><div class="xaxis">' + idx.map(function (i, k) { var p = parts(fc.days[i]), first = k === 0 || p.d === 1, few = idx.length < 35; return '<span>' + (few || p.d % 5 === 0 || first ? p.d : '&nbsp;') + (first ? '<b>' + p.m + '월</b>' : '') + '</span>'; }).join('') + '</div></div>';
  h += '<div class="key"><span><i style="background:var(--ci)"></i>금·토</span><span><i style="background:var(--ci-m)"></i>일~목</span>' + (idx.some(function (i) { return fc.total.v[i] > cap; }) ? '<span><i style="background:var(--red)"></i>운영 객실 초과</span>' : '') + '</div></section>';

  var sizes = uniq(fc.types.map(function (t) { return t.size; })), types = fc.types.filter(function (t) { return !S.fcSize || t.size === S.fcSize; });
  h += '<div class="scroll" style="margin-top:14px"><table class="fc"><thead><tr><th scope="col">객실 타입</th>' + idx.map(function (i) { var p = parts(fc.days[i]); return '<th scope="col" class="' + (fc.days[i] === n.day ? 'td' : p.w === 0 || p.w === 6 ? 'we' : '') + '"><span' + pick('day', fc.days[i]) + '>' + (p.d === 1 || i === idx[0] ? p.m + '/' : '') + p.d + '<small>' + DOW[p.w] + '</small></span></th>'; }).join('') + '</tr></thead><tbody>';
  if (!S.fcSize) {
    h += '<tr class="tot"><th scope="row">전체</th>' + idx.map(function (i) { return '<td class="' + (fc.total.v[i] > cap ? 'over' : '') + '">' + fc.total.v[i] + '</td>'; }).join('') + '</tr><tr class="tot"><th scope="row">점유율(%)</th>' + idx.map(function (i) { var r = fc.total.v[i] / cap; return '<td class="' + (r >= 0.9 ? 'hi' : r >= 0.7 ? 'mid' : '') + '">' + Math.round(r * 100) + '</td>'; }).join('') + '</tr>';
  }
  h += types.map(function (t) { return '<tr><th scope="row"><span' + pick('type', t.size, t.name) + '>' + esc(t.size + ' ' + t.name) + '</span></th>' + idx.map(function (i) { return '<td class="' + (t.v[i] ? '' : 'z') + '">' + t.v[i] + '</td>'; }).join('') + '</tr>'; }).join('') + '</tbody></table></div>' + (S.fcSize ? '' : '<div class="key"><span><i style="background:var(--yel)"></i>점유율 90% 이상</span><span><i style="background:var(--yel-l)"></i>70% 이상</span></div>');
  var cm = (ms.indexOf(day) >= 0 ? day : S.fcMonth || (ms.indexOf(n.y + '-' + n.m) >= 0 ? n.y + '-' + n.m : ms[0])).split('-');
  var side = '<section><h2>월</h2>' + opts('fcMonth', [['', '전체']].concat(ms.map(function (m) { return [m, m.split('-')[1] + '월']; })), 'c4') + '</section>';
  side += '<section><h2>' + cm[1] + '월 날짜</h2>' + dayPick(+cm[0], +cm[1], function (k) { var o = dayRef(k); o.no = fc.days.indexOf(k) < 0; return o; }) + '</section>';
  side += '<section><h2>객실 타입</h2>' + picks('one line', types.map(function (t) { return [dref('type', t.size, t.name), t.size + ' ' + t.name]; })) + '</section>';
  side += '<section><h2>평형</h2>' + opts('fcSize', [['', '전체']].concat(sizes.map(function (s) { return [s, s]; })), 'c3') + '</section>';
  return { main: h, side: side + '<section class="memo"><p>평형은 객실 타입 버튼과 표에 적용. 사내 시스템 Forecasting현황의 예약 객실 수 기준이며, 점유율은 총운영수 대비 예약 객실 비율</p><a class="go" href="' + sheetUrl(KEY) + '#gid=31" target="_blank" rel="noopener">새 포케스팅 파일 넣기</a><p>편집용 시트 상단 메뉴 [대시보드]에서 진행. 편집 권한 필요</p></section>' };
}

/* ---------- 월간 특이사항 ---------- */
function viewNotes() {
  var nt = notes(), n = kst(); if (!nt) return { main: missing('notes', '특이사항') };
  var ym = function (y, m) { return y * 12 + m - 1; }, cur = ym(n.y, n.m), months = [cur - 1, cur, cur + 1, cur + 2];
  if (S.ntMonth === '') S.ntMonth = cur;
  // 고른 날짜나 일정이 다른 달이면 그 달로 옮긴다.
  var on = /^(day|note)\|(\d+)/.exec(SEL), op = on && parts(+on[2]); if (op && months.indexOf(ym(op.y, op.m)) >= 0) S.ntMonth = ym(op.y, op.m);
  var sel = +S.ntMonth, y = Math.floor(sel / 12), m = sel % 12 + 1, first = dayOf(y, m, 1), last = first + new Date(Date.UTC(y, m, 0)).getUTCDate() - 1;
  var kinds = uniq(nt.map(function (x) { return x.kind; }));
  var list = nt.filter(function (x) { return (x.a === null ? sel === cur : x.a <= last && x.b >= first) && (!S.ntKind || x.kind === S.ntKind); });
  var onCal = nt.filter(function (x) { return !S.ntKind || x.kind === S.ntKind; });
  var h = '<div class="head"><div><h1>' + y + '년 ' + m + '월 특이사항</h1><p>날짜나 일정을 누르면 그 내용만 표시</p></div></div><div class="notes"><div class="cal-wrap"><div class="cal">' + DOW.map(function (d) { return '<div class="wd">' + d + '</div>'; }).join('');
  for (var d = first - parts(first).w, end = last + 6 - parts(last).w; d <= end; d++) {
    var out = d < first || d > last;
    h += '<div class="d' + (out ? ' x' : '') + (d === n.day ? ' now' : d < n.day ? ' old' : '') + '"><b' + pick('day', d) + '>' + parts(d).d + '</b>' + onCal.filter(function (x) { return x.a === d; }).map(function (x) { return '<p' + (x.b > x.a ? ' class="r"' : '') + pickNote(x) + '>' + esc(x.t) + [x.b > x.a ? '~' + md(x.b) : '', (x.d.match(/^\d{1,2}:\d{2}(~\d{1,2}:\d{2})?/) || [''])[0]].filter(Boolean).map(function (t) { return '<small>' + t + '</small>'; }).join('') + '</p>'; }).join('') + '</div>';
  }
  h += '</div><div class="key"><span><i style="background:var(--yel)"></i>기간 일정은 시작일에 표시</span></div></div><div class="stack">';
  var groups = [['예정', list.filter(function (x) { return x.a === null || x.a > n.day; })], ['진행 중', list.filter(function (x) { return x.a !== null && x.a <= n.day && x.b >= n.day; })], ['지난 일', list.filter(function (x) { return x.a !== null && x.b < n.day; })]];
  if (!list.length) h += '<section class="panel">' + state('이 달에 등록된 특이사항 없음') + '</section>';
  groups.forEach(function (g) {
    if (!g[1].length) return;
    h += '<section class="panel list"><h2>' + g[0] + ' ' + g[1].length + '건</h2>' + g[1].map(function (x) {
      return '<article' + (g[0] === '지난 일' ? ' class="past"' : '') + pickNote(x) + '><time>' + (x.b > x.a ? md(x.a) + '<small>~' + md(x.b) + '</small>' : span(x)) + '</time><div><h3>' + esc(x.t) + '<span>' + esc(x.kind) + '</span></h3>' + (x.d ? '<p>' + esc(x.d) + '</p>' : '') + (x.who ? '<p>담당 ' + esc(x.who) + '</p>' : '') + '</div></article>';
    }).join('') + '</section>';
  });
  return { main: h + '</div></div>', side: '<section><h2>월</h2>' + opts('ntMonth', months.map(function (k) { return [k, (k % 12 + 1) + '월']; }), 'c4') + '</section><section><h2>' + m + '월 날짜</h2>' + dayPick(y, m, function (k) { var o = dayRef(k); o.mark = onCal.some(function (x) { return x.a !== null && x.a <= k && k <= x.b && x.b - x.a < 7; }); return o; }) + '</section><section><h2>구분</h2>' + opts('ntKind', [['', '전체']].concat(kinds.map(function (k) { return [k, k]; })), 'c3') + '</section><section class="memo"><p>밑줄 있는 날짜는 일정 있는 날. 7일 넘는 기간 일정은 밑줄에서 제외</p></section>' };
}

/* ---------- 고른 내용 ---------- */
// 고른 내용은 왼쪽(a)과 오른쪽(b) 두 칸으로 나누어 돌려준다.
// 오른쪽 목록의 묶음 제목. 누르면 그 묶음만 본다.
function agHead(key, v, name, n) { return '<button type="button" data-set="' + key + '" data-v="' + esc(v) + '" aria-pressed="' + (S[key] === v) + '"><span>' + esc(name) + '</span><small>' + n + '</small></button>'; }
function sec(title, html) { return '<section>' + (title ? '<h2>' + title + '</h2>' : '') + html + '</section>'; }
function none(msg) { return '<p class="none">' + msg + '</p>'; }
function facts(rows) { return '<dl class="facts">' + rows.filter(function (r) { return r[1]; }).map(function (r) { return '<dt>' + r[0] + '</dt><dd>' + r[1] + '</dd>'; }).join('') + '</dl>'; }
function dateTitle(n) { var p = parts(n); return p.m + '월 ' + p.d + '일 ' + DOW[p.w] + '요일'; }
function away(n) { var k = n - kst().day; return k === 0 ? '오늘' : k > 0 ? k + '일 뒤' : -k + '일 전'; }
function noteList(list) {
  return '<ul class="rows">' + list.map(function (x) { return '<li' + pickNote(x) + '><span>' + esc(x.t) + '</span><small>' + (x.b > x.a || x.a === null ? span(x) : esc(x.kind)) + '</small></li>'; }).join('') + '</ul>';
}
// 앞뒤 항목: 목록에서 지금 항목의 이웃을 찾는다.
function around(list, i, ref) { return { prev: i > 0 ? ref(list[i - 1], i - 1) : '', next: i < list.length - 1 ? ref(list[i + 1], i + 1) : '' }; }

function detailDay(v) {
  var n = +v, nt = notes(), fc = forecast(), sc = schedule(), p = parts(n), h = '', b = '';
  var ev = (nt || []).filter(function (x) { return x.a !== null && x.a <= n && n <= x.b; });
  var plan = sec('일정', ev.length ? noteList(ev) : none('등록된 일정 없음'));
  var fi = fc && !fc.error ? fc.days.indexOf(n) : -1;
  if (fi >= 0) {
    var tv = fc.total.v[fi], cap = fc.total.cap;
    h += sec('예약 객실', '<p class="lead"><b>' + tv + '실</b>점유율 ' + pct(tv, cap) + ', 운영 ' + comma(cap) + '실' + (tv > cap ? '보다 ' + (tv - cap) + '실 많음' : ' 중') + '</p><ul class="bars">' + fc.types.map(function (t) {
      var full = Math.max(t.cap, t.rooms), odd = t.rooms !== t.cap;
      return '<li' + pick('type', t.size, t.name) + '><span>' + esc(t.size + ' ' + t.name) + '</span><div><i class="' + (!odd && t.v[fi] > t.cap ? 'over' : '') + '" style="width:' + (full ? Math.min(t.v[fi] / full * 100, 100) : 0) + '%"></i></div><small>' + (odd ? t.v[fi] + '실' : t.v[fi] + ' / ' + t.cap) + '</small></li>';
    }).join('') + '</ul>' + (fc.types.some(function (t) { return t.rooms !== t.cap; }) ? '<p class="foot2">예약 수만 적힌 타입은 총객실수와 총운영수가 서로 다른 타입</p>' : ''));
  } else h += sec('예약 객실', none('포케스팅 자료에 없는 날짜'));
  h = tab() === 'forecast' ? h + plan : plan + h;
  if (sc && !sc.error && sc.y === p.y && sc.m === p.m) {
    var st = dayStaff(sc, p.d);
    b += sec('근무 ' + st.on.length + '명', st.on.length ? '<div class="staff">' + uniq(st.on.map(function (x) { return x.p.part; })).map(function (part) {
      return '<div><h3>' + esc(part) + '</h3><ul class="rows">' + st.on.filter(function (x) { return x.p.part === part; }).map(function (x) {
        return '<li' + pick('person', part, x.p.name) + '><span>' + esc(x.p.name) + '</span><small>' + esc(x.s.t ? x.s.t.replace('~', ' ~ ') : x.s.etc) + '</small></li>';
      }).join('') + '</ul></div>';
    }).join('') + '</div>' : none('등록된 근무 없음'));
    if (st.off.length) b += sec('휴무 ' + st.off.length + '명', '<p class="names">' + st.off.map(function (x) { return '<span' + pick('person', x.p.part, x.p.name) + '>' + esc(x.p.name) + '</span>'; }).join(', ') + '</p>');
  } else b += sec('근무', none(sc && !sc.error ? sc.m + '월 스케줄만 표시 가능' : '스케줄 없음'));
  return { title: dateTitle(n), sub: away(n), a: h, b: b, prev: dref('day', n - 1), next: dref('day', n + 1), names: ['전날', '다음 날'] };
}

function detailPerson(part, name) {
  var sc = schedule(); if (!sc || sc.error) return null;
  var p = sc.people.filter(function (q) { return q.part === part && q.name === name; })[0]; if (!p) return null;
  var n = kst(), isNow = sc.y === n.y && sc.m === n.m, on = 0, off = 0, blank = 0, long = { x1: 0, x2: 0 }, kinds = {}, h = '';
  for (var d = 0; d < sc.len; d++) { var s = p.days[d]; if (!s) blank++; else if (s.off) off++; else { on++; if (s.x) long[s.x]++; var k = s.t ? s.t.replace('~', ' ~ ') : s.etc; kinds[k] = (kinds[k] || 0) + 1; } }
  var say = function (s) { return !s ? '미등록' : s.off ? '휴무' : s.t ? s.t.replace('~', ' ~ ') : esc(s.etc); }, nextOff = -1;
  if (isNow) for (d = n.d; d < sc.len && nextOff < 0; d++) if (p.days[d] && p.days[d].off) nextOff = d + 1;
  var b = sec('', facts([['오늘', isNow ? say(p.days[n.d - 1]) : ''], ['내일', isNow && n.d < sc.len ? say(p.days[n.d]) : ''], ['다음 휴무', nextOff > 0 ? mdw(dayOf(sc.y, sc.m, nextOff)) : ''], [sc.m + '월', '근무 ' + on + '일, 휴무 ' + off + '일' + (blank ? ', 미등록 ' + blank + '일' : '')], ['탄력근무', long.x1 + '일'], ['연장근무', long.x2 + '일']]));
  var first = dayOf(sc.y, sc.m, 1), g = '<div class="mcal">' + DOW.map(function (w) { return '<b>' + w + '</b>'; }).join('');
  for (d = 0; d < parts(first).w; d++) g += '<span></span>';
  for (d = 1; d <= sc.len; d++) {
    s = p.days[d - 1];
    g += '<div class="' + (!s ? '' : s.off ? 'o' : !s.t ? 's2' : s.x ? s.x : s.a < 10 ? 's1' : s.a < 12 ? 's2' : 's3') + (isNow && d === n.d ? ' now' : '') + '"' + pick('day', first + d - 1) + '><em>' + d + '</em>' + (!s ? '' : s.off ? '휴무' : s.t ? s.t.slice(0, 5) + '<br>' + s.t.slice(6) : esc(s.raw)) + '</div>';
  }
  h += sec(sc.m + '월 근무', g + '</div><p class="mkey"><span><i class="x1"></i>탄력근무 (10시간)</span><span><i class="x2"></i>연장근무 (10시간 초과)</span></p>');
  var ks = Object.keys(kinds).sort(function (a, b) { return kinds[b] - kinds[a]; });
  if (ks.length) b += sec('근무 시간별 일수', '<ul class="rows">' + ks.map(function (k) { return '<li><span>' + esc(k) + '</span><small>' + kinds[k] + '일</small></li>'; }).join('') + '</ul>');
  var a = around(sc.people, sc.people.indexOf(p), function (q) { return dref('person', q.part, q.name); });
  return { title: esc(name), sub: esc(part), a: h, b: b, prev: a.prev, next: a.next, names: ['이전 사람', '다음 사람'] };
}

function detailNote(a, t) {
  var nt = notes(); if (!nt) return null;
  var i = -1; nt.forEach(function (x, k) { if (i < 0 && x.t === t && String(x.a === null ? '' : x.a) === a) i = k; }); if (i < 0) return null;
  var x = nt[i], today = kst().day, long = x.b > x.a, h = '', b = '';
  var when = x.a === null ? '' : x.a > today ? away(x.a) + (long ? ' 시작' : '') : x.b < today ? (long ? '종료' : away(x.a)) : long ? '진행 중, ' + (x.b === today ? '오늘 종료' : (x.b - today) + '일 남음') : '오늘';
  h += sec('', facts([['날짜', long ? mdw(x.a) + ' ~ ' + mdw(x.b) + ', ' + (x.b - x.a + 1) + '일간' : span(x)], ['상태', when], ['구분', esc(x.kind)], ['담당', esc(x.who)]]));
  h += sec('내용', x.d ? '<p>' + esc(x.d).replace(/\n/g, '<br>') + '</p>' : none('등록된 세부 내용 없음'));
  if (x.a !== null) {
    var same = nt.filter(function (y) { return y !== x && y.a !== null && y.a <= x.b && y.b >= x.a; });
    if (same.length) b += sec(long ? '기간이 겹치는 일정' : '같은 날 일정', noteList(same));
    b += '<button type="button" class="go2" data-d="' + dref('day', x.a) + '">' + mdw(x.a) + ' 예약과 근무자 보기</button>';
  }
  var r = around(nt, i, function (y) { return dref('note', y.a === null ? '' : y.a, y.t); });
  return { title: esc(x.t), sub: '', a: h, b: b, prev: r.prev, next: r.next, names: ['이전 일정', '다음 일정'] };
}

function agendaList(c) {
  var all = [];
  c.parts.forEach(function (p) { p.items.forEach(function (it, k) { all.push({ p: p, it: it, k: k }); }); });
  return all;
}
function rowsOf(list) { return '<ul class="rows">' + list.map(function (y) { return '<li data-d="' + y.ref + '" role="button" tabindex="0"><span>' + esc(y.t) + '</span><small>' + esc(y.when || '') + '</small></li>'; }).join('') + '</ul>'; }
// 한 주차의 안건과 추가 내용을 화면에 나온 순서로 늘어놓는다. 추가 내용은 구분 하나가 한 칸이다. 이전, 다음 버튼이 이 순서를 따른다.
function weekItems(w) {
  return agendaList(w).map(function (y) { return { p: y.p, it: y.it, t: y.it.t, when: y.it.when, part: y.p.name, ref: dref('meet', w.a, y.p.name, y.k) }; })
    .concat(w.extra.map(function (p) { return { p: p, t: p.name, when: p.when.join(', '), part: p.name, ref: p.ref, extra: true }; }));
}
function openItem(w, ref) {
  var all = weekItems(w), i = findRow(all, function (y) { return y.ref === ref; }); if (i < 0) return null;
  var o = all[i], r = around(all, i, function (y) { return y.ref; });
  return { o: o, same: all.filter(function (y) { return y !== o && y.extra === o.extra && y.part === o.part; }), end: function (part, h) { return { title: esc(o.t), page: { part: esc(part), html: metas(w, [['일정', period(w)]]) + h }, prev: r.prev, next: r.next, names: ['이전 안건', '다음 안건'] }; } };
}
function saidList(list) { return '<ul class="rows">' + list.map(function (m) { return '<li><span>' + m.t.map(esc).join('<br>') + '</span><small>' + esc(m.when) + '</small></li>'; }).join('') + '</ul>'; }
function detailMeet(a, part, idx) {
  var ws = weeks(), w = ws.list.filter(function (k) { return String(k.a) === a; })[0], x = w && openItem(w, dref('meet', a, part, idx)); if (!x) return null;
  var it = x.o.it, when = it.when || x.o.p.when.join(', ');
  var h = group('회의 전 안건', '', it.d.length || when ? lines(it.d, when) : none('등록된 세부 내용 없음'));
  // 고른 화면에서는 안건과 겹치는 문장도 회의록에 적힌 그대로 보여 준다.
  h += group('회의 내용', '', it.min ? saidList(it.min) : none(w.minutes.length ? '회의록에 이 안건의 내용 없음' : '회의록 등록 전'));
  // 휴대폰에서는 안건 버튼이 없으므로 아래에서 옮겨 갈 수 있게 한다.
  if (x.same.length) h += group('같은 구분의 다른 안건', '', rowsOf(x.same), ' same');
  return x.end(part, h);
}

// 회의록마다 'T/D'와 'TD', '보딩 & P/G'와 'P/G & 보딩'처럼 다르게 적힌 구분을 같은 것으로 본다.
function partKey(name) { return name.split('&').map(function (t) { return t.replace(/[\s\/]/g, '').toLowerCase(); }).sort().join('&'); }
function detailPast(a, part) {
  var ref = dref('past', a, part), ws = weeks(), w = ws.list.filter(function (k) { return k.minutes.some(function (c) { return String(c.a) === a; }); })[0], x = w && openItem(w, ref); if (!x) return null;
  var p = x.o.p, own = p.when.join(', ');
  var h = group('회의 내용', '', (p.items.length ? saidList(p.items.map(function (it) { return { t: [it.t].concat(it.d), when: it.when }; })) : '') + (own ? facts([['일정·담당', esc(own)]]) : ''));
  ws.list.forEach(function (k) {
    if (k !== w) k.minutes.forEach(function (c) {
      var list = [], name = '';
      c.parts.forEach(function (q) { if (partKey(q.name) === partKey(part)) { name = q.name; q.lines.forEach(function (l) { if (l.it && l.ref) list.push({ t: l.it.t, when: l.when, ref: l.ref }); }); } });
      if (list.length) h += group(mdw(c.a) + ' 회의', name, rowsOf(list));
    });
  });
  return x.end(extraName(w), h);
}

function detailType(size, name) {
  var fc = forecast(); if (!fc || fc.error) return null;
  var i = -1; fc.types.forEach(function (t, k) { if (t.size === size && t.name === name) i = k; }); if (i < 0) return null;
  var t = fc.types[i], odd = t.rooms !== t.cap, rate = function (a, b) { return odd ? '' : ', 점유율 ' + pct(a, b); }, ym = function (d) { var p = parts(d); return p.y * 12 + p.m; }, ti = fc.days.indexOf(kst().day), top = Math.max(t.cap, Math.max.apply(null, t.v)) || 1;
  var b = '', h = sec('', facts([['총객실수', t.rooms + '실'], ['총운영수', t.cap + '실'], ['오늘 예약', ti >= 0 ? t.v[ti] + '실' + rate(t.v[ti], t.cap) : ''], ['최다 예약', Math.max.apply(null, t.v) + '실, ' + mdw(fc.days[t.v.indexOf(Math.max.apply(null, t.v))])]]) + (odd ? '<p class="foot2">총객실수와 총운영수가 달라 점유율은 계산하지 않음</p>' : ''));
  h += sec('날짜별 예약', '<div class="spark">' + t.v.map(function (v, k) {
    return '<span data-d="' + dref('day', fc.days[k]) + '" data-tip="' + mdw(fc.days[k]) + '  ' + v + '실"><i class="' + (odd ? '' : v > t.cap ? 'over' : v === t.cap ? 'full' : '') + '" style="height:' + v / top * 100 + '%"></i></span>';
  }).join('') + '</div><p class="ends"><span>' + md(fc.days[0]) + '</span><span>' + md(fc.days[fc.days.length - 1]) + '</span></p>');
  b += sec('월별 평균', '<ul class="rows">' + uniq(fc.days.map(ym)).map(function (m) {
    var ii = fc.days.map(function (_, k) { return k; }).filter(function (k) { return ym(fc.days[k]) === m; }), s = ii.reduce(function (a, k) { return a + t.v[k]; }, 0);
    return '<li><span>' + ((m - 1) % 12 + 1) + '월 (' + md(fc.days[ii[0]]) + '~' + md(fc.days[ii[ii.length - 1]]) + ')</span><small>하루 ' + (s / ii.length).toFixed(1) + '실' + rate(s, t.cap * ii.length) + '</small></li>';
  }).join('') + '</ul>');
  var full = fc.days.filter(function (_, k) { return t.cap && t.v[k] >= t.cap; });
  if (!odd) b += sec('예약이 총운영수 이상인 날 ' + full.length + '일', full.length ? '<p class="chips">' + full.map(function (d) { return '<span' + pick('day', d) + '>' + mdw(d) + '</span>'; }).join('') + '</p>' : none('해당 날짜 없음'));
  var r = around(fc.types, i, function (y) { return dref('type', y.size, y.name); });
  return { title: esc(size + ' ' + name), sub: '', a: h, b: b, prev: r.prev, next: r.next, names: ['이전 타입', '다음 타입'] };
}

var DETAIL = { day: detailDay, person: detailPerson, note: detailNote, meet: detailMeet, past: detailPast, type: detailType };
// 고른 내용은 가운데 화면에 바로 표시한다. 종류마다 속한 화면이 있고, 날짜는 날짜 버튼이 있는 화면이면 그 자리에서 연다.
var HOME = { person: 'schedule', note: 'notes', meet: 'meeting', past: 'meeting', type: 'forecast' };
// quiet: 화면이 바뀌면 막대 위치도 바뀌므로, 커서를 다시 움직일 때까지 말풍선을 띄우지 않는다.
var SEL = '', lastSel = '', quiet = false, back = null, focusTo = '', PHONE = window.matchMedia('(max-width:760px)');
function readSel() { SEL = (history.state && history.state.sel) || ''; }
// how: 'side'는 오른쪽 버튼, 'p'와 'n'은 이전·다음 버튼, 비어 있으면 가운데 화면의 항목.
// history.state.up은 같은 화면의 전체 보기까지 뒤로 갈 횟수. 다른 화면에서 넘어왔으면 0.
function openDetail(k, how) {
  if (k === SEL) { if (how === 'side') closeDetail(); return; }
  var t = tab(), a = k.split('|'), home = a[0] === 'day' ? (t === 'schedule' || t === 'notes' ? t : 'forecast') : HOME[a[0]];
  quiet = true; $('tip').hidden = true;
  if (a[0] === 'day' && t === 'schedule') { S.scMode = 'day'; S.scDay = parts(+a[1]).d; focusTo = '[data-set="scDay"][aria-pressed=true]'; closeDetail(); return; }
  var u = (history.state && history.state.up) || 0, swap = !!(SEL && how), up = home !== t ? 0 : !SEL ? 1 : !u ? 0 : swap ? u : u + 1;
  if (!SEL) back = { t: t, top: $('main').scrollTop, y: window.scrollY };
  history[swap ? 'replaceState' : 'pushState']({ sel: k, up: up }, '', to(home));
  SEL = k; focusTo = how === 'side' ? '#side [aria-pressed=true][data-d]' : how ? '[data-step="' + how + '"]:not([disabled])' : '#dtTitle';
  render();
  if (PHONE.matches && !how) $('main').scrollIntoView();
}
function closeDetail() {
  var u = SEL && history.state && history.state.up;
  quiet = true; $('tip').hidden = true;
  if (u) history.go(-u); else { history.replaceState(null, ''); SEL = ''; render(); }
}
function detailPage() {
  var a = SEL.split('|').map(decodeURIComponent), v = null;
  try { v = DETAIL[a[0]] ? DETAIL[a[0]].apply(null, a.slice(1)) : null; } catch (e) { console.error(e); }
  if (!v) v = { title: '내용 없음', a: sec('', none('시트에서 빠졌거나 이름이 바뀐 항목. 다른 항목 선택 필요')) };
  var btn = function (k, name, w) { return '<button type="button" data-step="' + w + '" data-d="' + k + '"' + (k ? '' : ' disabled') + '>' + name + '</button>'; };
  var h1 = '<h1 id="dtTitle" tabindex="-1">' + v.title + '</h1>', nav = '<div class="daynav">' + (v.names ? btn(v.prev, v.names[0], 'p') + btn(v.next, v.names[1], 'n') : '') + '<button type="button" id="dtClose">전체 보기</button></div>';
  if (v.page) return '<section class="panel mt one"><div class="bar"><b>' + v.page.part + '</b>' + nav + '</div>' + h1 + v.page.html + '</section>';
  return '<div class="head"><div>' + h1 + (v.sub ? '<p>' + v.sub + '</p>' : '') + '</div>' + nav + '</div>'
    + '<div class="info ' + a[0] + '"><div>' + v.a + '</div>' + (v.b ? '<div>' + v.b + '</div>' : '') + '</div>';
}

/* ---------- 그리기 ---------- */
var ROWS = '.opts,.opts-x';
var VIEWS = { today: viewToday, meeting: viewMeeting, schedule: viewSchedule, forecast: viewForecast, notes: viewNotes }, lastTab = '';
function tab() { var t = location.hash.slice(1).split('/').pop(); return TABS.indexOf(t) < 0 ? 'today' : t; }
function render() {
  if (!loadedAt) return;
  var t = tab(), main = $('main'), side = $('side'), top = main.scrollTop, moved = t !== lastTab, same = !moved && SEL === lastSel, v;
  var sx = main.querySelector('.scroll'), sl = sx ? sx.scrollLeft : null, st = sx ? sx.scrollTop : 0;
  var sideTop = side.scrollTop, rows = [].map.call(side.querySelectorAll(ROWS), function (o) { return o.scrollLeft; });
  try { v = VIEWS[t](); } catch (e) { console.error(e); v = { main: state('시트 내용 읽기 오류. 편집용 시트의 표 모양 변경 여부 확인 필요') }; }
  main.innerHTML = SEL ? detailPage() : v.main; side.hidden = !v.side; side.innerHTML = v.side || '';
  document.querySelectorAll('[data-tab]').forEach(function (a) { a.href = to(a.dataset.tab); if (!a.closest('.tabs')) return; if (a.dataset.tab === t) { a.setAttribute('aria-current', 'page'); if (moved) a.scrollIntoView({ block: 'nearest', inline: 'center' }); } else a.removeAttribute('aria-current'); });
  side.scrollTop = moved ? 0 : sideTop;
  // 휴대폰에서는 버튼이 옆으로 밀리므로, 고른 버튼이 보이지 않을 때만 그 자리로 옮긴다.
  side.querySelectorAll(ROWS).forEach(function (o, i) {
    if (o.scrollWidth <= o.clientWidth) return;
    var b = o.querySelector('[aria-pressed=true]') || (moved && o.querySelector('.now')); o.scrollLeft = moved ? 0 : rows[i] || 0;
    if (b && (b.offsetLeft - o.offsetLeft < o.scrollLeft || b.offsetLeft - o.offsetLeft + b.offsetWidth > o.scrollLeft + o.clientWidth)) o.scrollLeft = b.offsetLeft - o.offsetLeft - 40;
  });
  sx = main.querySelector('.scroll');
  if (same) { main.scrollTop = top; if (sx && sl !== null) { sx.scrollLeft = sl; sx.scrollTop = st; } else seekToday(sx); }
  else {
    // 전체 보기로 돌아오면 보던 자리로 되돌린다.
    var was = !SEL && lastSel && back && back.t === t ? back : null;
    main.scrollTop = was ? was.top : 0; if (was || moved) window.scrollTo(0, was ? was.y : 0); seekToday(sx);
  }
  lastTab = t; lastSel = SEL; $('tip').hidden = true;
  var f = focusTo && document.querySelector(focusTo) || focusTo && $('dtTitle'); focusTo = ''; if (f) f.focus({ preventScroll: true });
  var msg = String(one('notice')).trim(); $('notice').hidden = !msg; $('notice').textContent = msg;
}
function seekToday(sx) {
  var c = sx && sx.querySelector('thead th.td'), f = sx && sx.querySelector('thead th'), p = c && c.previousElementSibling;
  if (!p || p === f) return;
  sx.scrollLeft = 0;
  sx.scrollLeft = Math.round(p.getBoundingClientRect().left - f.getBoundingClientRect().right);
}
function tick() { var n = kst(); $('clock').textContent = n.y + '-' + two(n.m) + '-' + two(n.d) + ' (' + DOW[n.w] + ') ' + two(n.hh) + ':' + two(n.mm); }

document.addEventListener('click', function (e) {
  var a = e.target.closest('.tabs [data-tab]'); if (a && SEL && a.dataset.tab === tab()) { e.preventDefault(); closeDetail(); return; }
  var o = e.target.closest('[data-d]'); if (o) { if (o.dataset.d) openDetail(o.dataset.d, o.closest('#side') ? 'side' : o.dataset.step); return; }
  var b = e.target.closest('button'); if (!b) return;
  if (b.id === 'dtClose') { closeDetail(); return; }
  if (b.id === 'reload') { load(); return; }
  if (b.dataset.set) {
    var k = b.dataset.set, nav = b.dataset.nav; S[k] = b.dataset.v;
    if (k === 'scDay') { S.scDay = +S.scDay; S.scMode = 'day'; }
    focusTo = (nav ? '[data-nav="' + nav + '"]:not([disabled]),' : '') + '#side ' + (b.closest('.wk') ? '.wk ' : '') + '[data-set="' + k + '"][aria-pressed=true]';
    if (SEL) closeDetail(); else render();
    if (k === 'mtWeek' || k === 'mtPart') $('main').scrollTop = 0;
  }
  if (b.dataset.day) { var d = +b.dataset.day; S.scDay = d ? S.scDay + d : kst().d; focusTo = '[data-day="' + d + '"]:not([disabled])'; render(); }
});
document.addEventListener('keydown', function (e) {
  if (e.key === 'Escape' && SEL) { closeDetail(); return; }
  if ((e.key === 'Enter' || e.key === ' ') && e.target.matches('[data-d][role=button]')) { e.preventDefault(); openDetail(e.target.dataset.d); }
});
// 화면(주소)이 함께 바뀐 경우에는 hashchange에서 그린다.
window.addEventListener('popstate', function () { readSel(); if (tab() === lastTab) render(); });
function tip(e) {
  var b = e.target.closest && e.target.closest('[data-tip]'), t = $('tip'); if (!b || quiet) { t.hidden = true; return; }
  t.textContent = b.dataset.tip; t.hidden = false;
  var r = b.getBoundingClientRect(), w = t.offsetWidth; t.style.left = Math.max(8, Math.min(r.left + r.width / 2 - w / 2, innerWidth - w - 8)) + 'px'; t.style.top = Math.max(8, r.top - 14) + 'px';
}
document.addEventListener('mousemove', function (e) { if (quiet) { quiet = false; tip(e); } });
document.addEventListener('mouseover', tip); document.addEventListener('focusin', tip);
window.addEventListener('hashchange', function () { readSel(); if (readHash()) { D = {}; start(); } else render(); });
document.addEventListener('visibilitychange', function () { if (!document.hidden && Date.now() - loadedAt > 12e4) load(); });
setInterval(function () { tick(); if (!document.hidden && Date.now() - loadedAt > 3e5) load(); }, 3e4);
function start() { $('editLink').hidden = !KEY; $('editLink').href = sheetUrl(KEY); loading = false; load(); }
readHash(); readSel(); tick(); start();
})();
