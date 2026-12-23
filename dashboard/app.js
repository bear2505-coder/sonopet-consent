// 소노펫 대시보드: 편집용 구글 시트를 읽어 화면에 보여 준다. 이 화면에서는 아무것도 저장하지 않는다.
(function () {
'use strict';
// 저장소가 공개라서 시트 ID는 코드에 적지 않는다. 주소의 # 뒤에서 받는다: #<시트 ID>/<화면>
var KEY = '';
var SOURCES = {
  notice: { gid: 50, range: 'B4:B4' },
  meetingId: { gid: 50, range: 'B5:B5' },
  schedId: { gid: 50, range: 'B9:B9' },
  meeting: { gid: 10, range: 'A4:G23' },
  schedTab: { gid: 20, range: 'A3:A3' },
  schedule: { gid: 20, range: 'A5:AH120' },
  fcStart: { gid: 31, range: 'C3:C3' },
  forecast: { gid: 31, range: 'A5:CB40' },
  notes: { gid: 40, range: 'A5:F300' }
};
var DOW = ['일', '월', '화', '수', '목', '금', '토'];
var TABS = ['today', 'meeting', 'schedule', 'forecast', 'notes'];
var D = {}, ERR = {}, loadedAt = 0, loading = false;
var S = { mtPart: '', mtWeek: 'all', scMode: 'day', scDay: 0, scPart: '', scName: '', fcMonth: '', fcSize: '', ntMonth: '', ntKind: '' };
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
function one(k) { return ((D[k] || [])[0] || [])[0] || ''; }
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
  if (!KEY) { $('main').innerHTML = state('이 주소만으로는 내용을 볼 수 없습니다. 전달받은 링크를 다시 눌러 들어와 주세요.'); return; }
  loading = true; $('stamp').textContent = '불러오는 중';
  var keys = Object.keys(SOURCES);
  Promise.all(keys.map(function (k) {
    return fetchRange(SOURCES[k]).then(function (r) { D[k] = r; delete ERR[k]; }, function (e) { ERR[k] = e.message; });
  })).then(function () {
    loading = false; loadedAt = Date.now();
    var n = kst(), bad = Object.keys(ERR).length;
    $('stamp').textContent = bad ? '일부 내용을 불러오지 못했습니다. 새로고침을 눌러 주세요.' : n.m + '/' + n.d + ' ' + two(n.hh) + ':' + two(n.mm) + ' 기준';
    render();
  });
}

/* ---------- 데이터 정리 ---------- */
function meeting() {
  var rows = D.meeting; if (!rows) return null;
  var h = -1; rows.forEach(function (r, i) { if (h < 0 && /^구\s*분$/.test(String(r[0]).trim())) h = i; });
  if (h < 0) return { error: String((rows[0] || [])[0] || '') };
  var today = kst().day, y = kst().y, cols = [];
  rows[h].forEach(function (t, c) {
    var m = /(\d{1,2})\s*\/\s*(\d{1,2})\s*~\s*(\d{1,2})\s*\/\s*(\d{1,2})/.exec(t); if (!m) return;
    var best = null;
    [y - 1, y, y + 1].forEach(function (yy) { var a = dayOf(yy, +m[1], +m[2]); if (best === null || Math.abs(a - today) < Math.abs(best - today)) best = a; });
    var e = dayOf(parts(best).y, +m[3], +m[4]); if (e < best) e = dayOf(parts(best).y + 1, +m[3], +m[4]);
    cols.push({ c: c, a: best, b: e });
  });
  cols.forEach(function (k) {
    k.cur = k.a <= today && today <= k.b;
    var wk = Math.round((k.a - (today - (kst().w + 6) % 7)) / 7);
    k.name = k.cur ? '이번 주' : wk === 1 ? '다음 주' : wk === -1 ? '지난주' : md(k.a) + ' 주';
    k.parts = [];
    rows.slice(h + 1).forEach(function (r) {
      var name = String(r[0]).trim(); if (!name) return;
      var items = parseItems(r[k.c]), when = String(r[k.c + 1] || '').split('\n').map(function (s) { return s.trim(); }).filter(Boolean);
      if (items.length === when.length) { items.forEach(function (it, i) { it.when = when[i]; }); when = []; }
      if (items.length) k.parts.push({ name: name, items: items, when: when });
    });
  });
  return { cols: cols };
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
function schedule() {
  var rows = D.schedule; if (!rows || !rows.length) return null;
  var m = /(\d{2})년\s*(\d{1,2})월/.exec(one('schedTab'));
  if (!m || !/구분/.test(rows[0][0])) return { error: 1 };
  var y = 2000 + +m[1], mo = +m[2], len = new Date(Date.UTC(y, mo, 0)).getUTCDate(), people = [];
  rows.slice(2).forEach(function (r) {
    var name = String(r[1] || '').trim(); if (!name) return;
    people.push({ part: String(r[0] || '기타').trim(), name: name, days: r.slice(2, 2 + len).map(shift) });
  });
  return { y: y, m: mo, len: len, people: people, partNames: uniq(people.map(function (p) { return p.part; })) };
}
function shift(v) {
  v = String(v || '').trim(); if (!v) return null;
  if (v === '휴무') return { off: 1 };
  var m = /^(\d{2}):(\d{2})~(\d{2}):(\d{2})$/.exec(v);
  if (m) return { a: +m[1] + m[2] / 60, b: +m[3] + m[4] / 60, t: v };
  return { etc: /^(교육|출장|반차)$/.test(v) ? v : '근무코드 ' + v, raw: v };
}
function uniq(a) { return a.filter(function (x, i) { return a.indexOf(x) === i; }); }
function dayStaff(sc, d) {
  var on = [], off = [];
  sc.people.forEach(function (p) { var s = p.days[d - 1]; if (!s) return; (s.off ? off : on).push({ p: p, s: s }); });
  return { on: on, off: off };
}
function forecast() {
  var rows = D.forecast; if (!rows || rows.length < 2) return null;
  var head = rows[0], n = 0; while (typeof head[8 + n] === 'number') n++;
  if (!n) return { error: '붙여 넣은 표에서 날짜 줄을 찾지 못했습니다.' };
  var start = cellDay(one('fcStart')), warn = '', today = kst().day;
  if (start === null || parts(start).d !== head[8]) {
    var g = today; while (parts(g).d !== head[8]) g--;
    start = g; warn = '편집용 시트의 조회 시작일이 표의 첫 날짜(' + head[8] + '일)와 다릅니다. ' + md(g) + '부터로 보고 표시했습니다.';
  }
  var days = []; for (var i = 0; i < n; i++) days.push(start + i);
  if (days.some(function (d, i) { return parts(d).d !== head[8 + i]; })) warn = '표의 날짜가 이어지지 않습니다. 편집용 시트를 확인해 주세요.';
  var types = [], total = null;
  rows.slice(1).forEach(function (r) {
    var v = r.slice(8, 8 + n).map(function (x) { return +x || 0; });
    if (String(r[3]).trim() === '합계') total = { cap: +r[7] || 0, v: v };
    else if (r[5]) types.push({ size: String(r[4]).replace('평형', '평'), name: String(r[5]).replace(/^Pet Club\s*/, '').replace(/\s*\/\s*/g, ', ').replace(/, 침대$/, ''), cap: +r[7] || 0, v: v });
  });
  if (!total) total = { cap: types.reduce(function (a, t) { return a + t.cap; }, 0), v: days.map(function (_, i) { return types.reduce(function (a, t) { return a + t.v[i]; }, 0); }) };
  return { days: days, start: start, types: types, total: total, warn: warn };
}
function notes() {
  if (!D.notes) return null;
  return D.notes.filter(function (r) { return r[3]; }).map(function (r) {
    var a = cellDay(r[0]), b = cellDay(r[1]);
    return { a: a, b: b === null || b < a ? a : b, kind: String(r[2] || '기타'), t: String(r[3]), d: String(r[4] || ''), who: String(r[5] || '') };
  }).sort(function (x, y) { return (x.a === null ? 1e9 : x.a) - (y.a === null ? 1e9 : y.a); });
}
function span(n) { return n.a === null ? '날짜 미정' : n.b > n.a ? md(n.a) + '~' + md(n.b) : mdw(n.a); }

/* ---------- 조각 ---------- */
function state(msg) { return '<p class="state">' + msg + '</p>'; }
function missing(key, what) { return ERR[key] ? state(what + '을 불러오지 못했습니다. 아래 새로고침을 눌러 주세요.') : state('내용을 불러오는 중입니다.'); }
function opts(key, list, one) {
  return '<div class="opts' + (one ? ' one' : '') + '">' + list.map(function (o) {
    return '<button type="button" data-set="' + key + '" data-v="' + esc(o[0]) + '" aria-pressed="' + (String(S[key]) === String(o[0])) + '">' + esc(o[1]) + '</button>';
  }).join('') + '</div>';
}
function gantt(list, live) {
  var n = kst(), A = 8, B = 23, W = B - A, h = '<div class="gantt"><div class="g-axis"><span></span><div>';
  for (var t = A; t <= B; t += 1) if ((t - A) % 2 === 0 || t === B) h += '<i style="left:' + (t - A) / W * 100 + '%">' + (t === B ? '' : t + '시') + '</i>';
  h += '</div></div>';
  uniq(list.map(function (x) { return x.p.part; })).forEach(function (part) {
    var g = list.filter(function (x) { return x.p.part === part; }).sort(function (x, y) { return (x.s.a || 99) - (y.s.a || 99) || (x.s.b || 99) - (y.s.b || 99); });
    h += '<div class="g-part">' + esc(part) + ' <span>' + g.length + '명</span></div>';
    g.forEach(function (x) {
      var s = x.s, on = live && s.t && s.a <= n.h && n.h < s.b;
      h += '<div class="g-row"><span class="g-name">' + esc(x.p.name) + '</span><div class="g-track">';
      if (s.t) {
        var a = Math.max(s.a, A), b = Math.min(s.b, B);
        h += '<div class="g-bar' + (on ? ' on' : '') + '" style="left:' + (a - A) / W * 100 + '%;width:' + Math.max(b - a, 0.5) / W * 100 + '%">' + s.t.replace('~', ' ~ ') + '</div>';
      } else h += '<div class="g-code">' + esc(s.etc) + '</div>';
      if (live && n.h >= A && n.h <= B) h += '<div class="g-now" style="left:' + (n.h - A) / W * 100 + '%"></div>';
      h += '</div></div>';
    });
  });
  return h + '</div>';
}
function offLine(off) { return off.length ? '<p class="off"><b>휴무 ' + off.length + '명</b>' + off.map(function (x) { return esc(x.p.name); }).join(', ') + '</p>' : ''; }

/* ---------- 오늘 ---------- */
function viewToday() {
  var n = kst(), sc = schedule(), fc = forecast(), mt = meeting(), nt = notes(), h = '';
  var ok = sc && !sc.error && sc.y === n.y && sc.m === n.m, st = ok ? dayStaff(sc, n.d) : null;
  var fi = fc && !fc.error ? fc.days.indexOf(n.day) : -1, sum = [];
  if (st) sum.push('근무 <b>' + st.on.length + '명</b>', '지금 근무 중 <b>' + st.on.filter(function (x) { return x.s.t && x.s.a <= n.h && n.h < x.s.b; }).length + '명</b>');
  if (fi >= 0) sum.push('예약 객실 <b>' + fc.total.v[fi] + '실</b> (점유율 ' + pct(fc.total.v[fi], fc.total.cap) + ')');
  h += '<div class="today"><section class="hero"><img src="sonyar.png" alt="" width="72" height="104"><div class="hero-top"><div><h1>' + n.m + '월 ' + n.d + '일 ' + DOW[n.w] + '요일</h1><p class="sum">' + sum.join(', ') + '</p></div></div>';
  if (st) h += gantt(st.on, true) + offLine(st.off);
  else h += sc ? '<p class="warn" style="margin-top:16px">이번 달 스케줄을 찾지 못했습니다. 편집용 시트의 설정 탭에서 스케줄 탭 이름을 확인해 주세요.</p>' : missing('schedule', '스케줄');
  h += '</section><div class="stack">';

  h += '<section class="panel"><h2>다가오는 일정 <a href="' + to('notes') + '">월간 특이사항 보기</a></h2>';
  if (nt) {
    var up = nt.filter(function (x) { return x.a !== null && x.a >= n.day && x.a <= n.day + 14; }), run = nt.filter(function (x) { return x.a !== null && x.a < n.day && x.b >= n.day; });
    h += up.length ? '<ul class="up">' + up.slice(0, 8).map(function (x) { return '<li><time' + (x.a === n.day ? ' class="t"' : '') + '>' + (x.a === n.day ? '오늘' : mdw(x.a)) + '</time><span>' + esc(x.t) + '</span></li>'; }).join('') + '</ul>' : '<p>2주 안에 예정된 일정이 없습니다.</p>';
    if (up.length > 8 || run.length) h += '<p class="off">' + [up.length > 8 ? '이 밖에 예정 ' + (up.length - 8) + '건' : '', run.length ? '기간 진행 중 ' + run.length + '건: ' + run.map(function (x) { return esc(x.t); }).join(', ') : ''].filter(Boolean).join('. ') + '</p>';
  } else h += missing('notes', '특이사항');
  h += '</section>';

  h += '<section class="panel"><h2>앞으로 7일 예약 객실 <a href="' + to('forecast') + '">포케스팅 보기</a></h2>';
  if (fi >= 0) {
    h += '<div class="week7">';
    for (var i = fi; i < Math.min(fi + 7, fc.days.length); i++) {
      var v = fc.total.v[i], over = v > fc.total.cap;
      h += '<div class="' + (i === fi ? 'now' : '') + (over ? ' full' : '') + '"><div class="b"><i style="height:' + Math.min(v / fc.total.cap * 100, 100) + '%"></i></div><em>' + v + '실</em><small>' + (i === fi ? '오늘' : '<span>' + mdw(fc.days[i]).replace(' ', '</span><wbr><span>') + '</span>') + '</small></div>';
    }
    h += '</div><p class="off">운영 객실 ' + comma(fc.total.cap) + '실 기준</p>';
  } else h += fc ? '<p>오늘 날짜가 포함된 포케스팅 자료가 없습니다.</p>' : missing('forecast', '포케스팅');
  h += '</section>';

  h += '<section class="panel"><h2>이번 주 회의 내용 <a href="' + to('meeting') + '">회의록 보기</a></h2>';
  if (mt && mt.cols) {
    var cur = mt.cols.filter(function (c) { return c.cur; })[0];
    h += cur && cur.parts.length ? '<dl class="brief">' + cur.parts.map(function (p) { return '<dt>' + esc(p.name) + '</dt>' + p.items.map(function (it) { return '<dd>' + esc(it.t) + (it.when ? ' <span>' + esc(it.when) + '</span>' : '') + '</dd>'; }).join(''); }).join('') + '</dl>' : '<p>이번 주 회의록이 아직 올라오지 않았습니다.</p>';
  } else h += mt ? '<p>' + esc(mt.error || '회의록을 읽지 못했습니다.') + '</p>' : missing('meeting', '회의록');
  return { main: h + '</section></div></div>' };
}

/* ---------- 주간회의록 ---------- */
function viewMeeting() {
  var mt = meeting(); if (!mt) return { main: missing('meeting', '회의록') };
  var link = srcLink('meetingId', '원본 시트에서 지난 회의록 보기');
  if (!mt.cols) return { main: state(esc(mt.error || '회의록을 읽지 못했습니다.')), side: '<section>' + link + '</section>' };
  var names = [], hasCur = mt.cols.some(function (c) { return c.cur; });
  mt.cols.forEach(function (c) { c.parts.forEach(function (p) { if (names.indexOf(p.name) < 0) names.push(p.name); }); });
  if (S.mtWeek !== 'all' && !mt.cols.some(function (c) { return String(c.a) === S.mtWeek; })) S.mtWeek = 'all';
  var show = mt.cols.filter(function (c) { return S.mtWeek === 'all' || String(c.a) === S.mtWeek; });
  var h = '<div class="head"><h1>주간회의록</h1></div>' + (hasCur ? '' : '<p class="warn">이번 주 회의록이 아직 올라오지 않아 가장 최근 회의록을 보여 줍니다.</p>');
  h += '<div class="mt-cols" style="--n:' + show.length + '">' + show.map(function (c) {
    var ps = c.parts.filter(function (p) { return !S.mtPart || p.name === S.mtPart; });
    return '<section class="panel mt' + (c.cur ? ' cur' : '') + '" style="margin:0"><h2>' + c.name + ' <small>' + md(c.a) + '~' + md(c.b) + '</small></h2>' + (ps.length ? ps.map(function (p) {
      return '<h3>' + esc(p.name) + '</h3>' + (p.when.length ? '<p class="when">일정 ' + p.when.map(esc).join(', ') + '</p>' : '') + p.items.map(function (it) {
        return '<div class="it"><b>' + esc(it.t) + (it.when ? '<span>' + esc(it.when) + '</span>' : '') + '</b>' + it.d.map(function (d) { return '<p>' + esc(d) + '</p>'; }).join('') + '</div>';
      }).join('');
    }).join('') : '<p class="state">적힌 내용이 없습니다.</p>') + '</section>';
  }).join('') + '</div>';
  return { main: h, side: '<section><h2>구분</h2>' + opts('mtPart', [['', '전체']].concat(names.map(function (n) { return [n, n]; }))) + '</section><section><h2>주차</h2>' + opts('mtWeek', [['all', '전체']].concat(mt.cols.map(function (c) { return [c.a, c.name + ' ' + md(c.a) + '~' + md(c.b)]; })), 1) + '</section><section class="memo"><p>원본 시트를 고치면 이 화면에도 반영됩니다.</p>' + link + '</section>' };
}

/* ---------- 스케줄 ---------- */
function viewSchedule() {
  var sc = schedule(), n = kst(); if (!sc) return { main: missing('schedule', '스케줄') };
  var link = srcLink('schedId', '스케줄 원본 시트 열기');
  if (sc.error) return { main: state('이번 달 스케줄을 찾지 못했습니다. 편집용 시트의 설정 탭에서 스케줄 탭 이름을 확인해 주세요.'), side: '<section>' + link + '</section>' };
  var isNow = sc.y === n.y && sc.m === n.m;
  if (!S.scDay || S.scDay > sc.len) S.scDay = isNow ? n.d : 1;
  var q = S.scName.trim(), pass = function (p) { return (!S.scPart || p.part === S.scPart) && (!q || p.name.indexOf(q) >= 0); };
  var h = isNow ? '' : '<p class="warn">불러온 스케줄이 ' + sc.y + '년 ' + sc.m + '월입니다. 편집용 시트의 설정 탭을 확인해 주세요.</p>';
  if (S.scMode === 'day') {
    var st = dayStaff(sc, S.scDay), dn = dayOf(sc.y, sc.m, S.scDay), on = st.on.filter(function (x) { return pass(x.p); }), off = st.off.filter(function (x) { return pass(x.p); });
    h += '<div class="head"><div><h1>' + sc.m + '월 ' + S.scDay + '일 ' + DOW[parts(dn).w] + '요일</h1><p>근무 ' + on.length + '명, 휴무 ' + off.length + '명</p></div><div class="daynav"><button type="button" data-day="-1"' + (S.scDay < 2 ? ' disabled' : '') + '>전날</button>' + (isNow ? '<button type="button" data-day="0">오늘</button>' : '') + '<button type="button" data-day="1"' + (S.scDay >= sc.len ? ' disabled' : '') + '>다음 날</button></div></div>';
    h += '<section class="panel">' + (on.length ? gantt(on, isNow && S.scDay === n.d).replace('class="gantt"', 'class="gantt" style="margin-top:0"') : state('조건에 맞는 근무자가 없습니다.')) + offLine(off) + '</section>';
  } else {
    h += '<div class="head"><h1>' + sc.y + '년 ' + sc.m + '월 근무표</h1></div><div class="scroll"><table class="month"><thead><tr><th scope="col">이름</th>';
    for (var d = 1; d <= sc.len; d++) { var w = parts(dayOf(sc.y, sc.m, d)).w; h += '<th scope="col" class="' + (isNow && d === n.d ? 'td' : w === 0 || w === 6 ? 'we' : '') + '">' + d + '<small>' + DOW[w] + '</small></th>'; }
    h += '</tr></thead><tbody>';
    sc.partNames.forEach(function (part) {
      var ps = sc.people.filter(function (p) { return p.part === part && pass(p); }); if (!ps.length) return;
      h += '<tr class="grp"><th scope="rowgroup">' + esc(part) + '</th><td colspan="' + sc.len + '"></td></tr>';
      ps.forEach(function (p) {
        h += '<tr><th scope="row">' + esc(p.name) + '</th>';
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
  return { main: h, side: '<section><h2>보기</h2>' + opts('scMode', [['day', '하루'], ['month', '한 달']]) + '</section><section><h2>파트</h2>' + opts('scPart', [['', '전체']].concat(sc.partNames.map(function (p) { return [p, p]; }))) + '</section><section><h2><label for="nm">이름 찾기</label></h2><input id="nm" type="search" autocomplete="off" value="' + esc(S.scName) + '"></section><section class="memo"><p>연차, 주휴 등은 모두 휴무로 표시합니다. \'근무코드\'로 보이는 칸은 시간이 등록되지 않은 코드입니다.</p>' + link + '</section>' };
}

/* ---------- 포케스팅 ---------- */
function viewForecast() {
  var fc = forecast(); if (!fc) return { main: D.forecast ? state('아직 붙여 넣은 포케스팅 자료가 없습니다.') : missing('forecast', '포케스팅') };
  if (fc.error) return { main: state(esc(fc.error)) };
  var n = kst(), key = function (d) { var p = parts(d); return p.y + '-' + p.m; }, ms = uniq(fc.days.map(key)), cap = fc.total.cap;
  if (S.fcMonth && ms.indexOf(S.fcMonth) < 0) S.fcMonth = '';
  var idx = fc.days.map(function (_, i) { return i; }).filter(function (i) { return !S.fcMonth || key(fc.days[i]) === S.fcMonth; });
  var h = '<div class="head"><div><h1>포케스팅</h1><p>' + mdw(fc.start) + ' 조회 자료, 운영 객실 ' + comma(cap) + '실 기준</p></div></div>' + (fc.warn ? '<p class="warn">' + esc(fc.warn) + '</p>' : '');
  if (n.day - fc.start > 7) h += '<p class="warn">조회한 지 ' + (n.day - fc.start) + '일 지난 자료입니다.</p>';
  h += '<section class="panel"><div class="months">' + ms.map(function (m) {
    var ii = fc.days.map(function (_, i) { return i; }).filter(function (i) { return key(fc.days[i]) === m; }), s = ii.reduce(function (a, i) { return a + fc.total.v[i]; }, 0);
    return '<div><span>' + m.split('-')[1] + '월 평균 점유율</span><b>' + pct(s, cap * ii.length) + '</b><small>' + md(fc.days[ii[0]]) + '~' + md(fc.days[ii[ii.length - 1]]) + ', 예약 ' + comma(s) + '실</small></div>';
  }).join('') + '</div>';
  var top = Math.max(cap, Math.max.apply(null, fc.total.v)) * 1.02, peak = {};
  ms.forEach(function (m) { var b = -1; idx.forEach(function (i) { if (key(fc.days[i]) === m && (b < 0 || fc.total.v[i] > fc.total.v[b])) b = i; }); if (b >= 0) peak[b] = 1; });
  h += '<h2>날짜별 예약 객실</h2><div class="chart"><div class="plot"><div class="cap" style="bottom:calc((100% - 22px)*' + cap / top + ')"><span>운영 ' + cap + '실</span></div>' + idx.map(function (i) {
    var v = fc.total.v[i], w = parts(fc.days[i]).w, y = v / top;
    var tip = mdw(fc.days[i]) + '  예약 ' + v + '실, 점유율 ' + pct(v, cap) + (v > cap ? ', 운영 객실보다 ' + (v - cap) + '실 많음' : '');
    return '<button type="button" class="' + (v > cap ? 'full' : w === 5 || w === 6 ? 'we' : '') + '" data-tip="' + esc(tip) + '" aria-label="' + esc(tip) + '"><i style="height:' + y * 100 + '%"></i>' + (peak[i] ? '<em style="bottom:calc(' + y * 100 + '% + 3px)">' + v + '</em>' : '') + '</button>';
  }).join('') + '</div><div class="xaxis">' + idx.map(function (i, k) { var p = parts(fc.days[i]), first = k === 0 || p.d === 1, few = idx.length < 35; return '<span>' + (few || p.d % 5 === 0 || first ? p.d : '&nbsp;') + (first ? '<b>' + p.m + '월</b>' : '') + '</span>'; }).join('') + '</div></div>';
  h += '<div class="key"><span><i style="background:var(--ci)"></i>금·토</span><span><i style="background:var(--ci-m)"></i>일~목</span>' + (idx.some(function (i) { return fc.total.v[i] > cap; }) ? '<span><i style="background:var(--red)"></i>운영 객실 초과</span>' : '') + '</div></section>';

  var sizes = uniq(fc.types.map(function (t) { return t.size; })), types = fc.types.filter(function (t) { return !S.fcSize || t.size === S.fcSize; });
  h += '<div class="scroll" style="margin-top:14px"><table class="fc"><thead><tr><th scope="col">객실 타입</th>' + idx.map(function (i) { var p = parts(fc.days[i]); return '<th scope="col" class="' + (fc.days[i] === n.day ? 'td' : p.w === 0 || p.w === 6 ? 'we' : '') + '">' + (p.d === 1 || i === idx[0] ? p.m + '/' : '') + p.d + '<small>' + DOW[p.w] + '</small></th>'; }).join('') + '</tr></thead><tbody>';
  if (!S.fcSize) {
    h += '<tr class="tot"><th scope="row">전체</th>' + idx.map(function (i) { return '<td class="' + (fc.total.v[i] > cap ? 'over' : '') + '">' + fc.total.v[i] + '</td>'; }).join('') + '</tr><tr class="tot"><th scope="row">점유율(%)</th>' + idx.map(function (i) { return '<td>' + Math.round(fc.total.v[i] / cap * 100) + '</td>'; }).join('') + '</tr>';
  }
  h += types.map(function (t) { return '<tr><th scope="row">' + esc(t.size + ' ' + t.name) + '</th>' + idx.map(function (i) { return '<td class="' + (t.v[i] ? '' : 'z') + '">' + t.v[i] + '</td>'; }).join('') + '</tr>'; }).join('') + '</tbody></table></div>';
  return { main: h, side: '<section><h2>월</h2>' + opts('fcMonth', [['', '전체']].concat(ms.map(function (m) { return [m, m.split('-')[1] + '월']; }))) + '</section><section><h2>평형 (아래 표)</h2>' + opts('fcSize', [['', '전체']].concat(sizes.map(function (s) { return [s, s]; }))) + '</section><section class="memo"><p>사내 시스템 Forecasting현황의 예약 객실 수입니다. 점유율은 예약 객실을 총운영수로 나눈 값입니다.</p></section>' };
}

/* ---------- 월간 특이사항 ---------- */
function viewNotes() {
  var nt = notes(), n = kst(); if (!nt) return { main: missing('notes', '특이사항') };
  var ym = function (y, m) { return y * 12 + m - 1; }, cur = ym(n.y, n.m), months = [cur - 1, cur, cur + 1, cur + 2];
  if (S.ntMonth === '') S.ntMonth = cur;
  var sel = +S.ntMonth, y = Math.floor(sel / 12), m = sel % 12 + 1, first = dayOf(y, m, 1), last = first + new Date(Date.UTC(y, m, 0)).getUTCDate() - 1;
  var kinds = uniq(nt.map(function (x) { return x.kind; }));
  var list = nt.filter(function (x) { return (x.a === null ? sel === cur : x.a <= last && x.b >= first) && (!S.ntKind || x.kind === S.ntKind); });
  var onCal = nt.filter(function (x) { return !S.ntKind || x.kind === S.ntKind; });
  var h = '<div class="head"><h1>' + y + '년 ' + m + '월 특이사항</h1></div><div class="notes"><div class="cal-wrap"><div class="cal">' + DOW.map(function (d) { return '<div class="wd">' + d + '</div>'; }).join('');
  for (var d = first - parts(first).w, end = last + 6 - parts(last).w; d <= end; d++) {
    var out = d < first || d > last;
    h += '<div class="d' + (out ? ' x' : '') + (d === n.day ? ' now' : '') + '"><b>' + parts(d).d + '</b>' + onCal.filter(function (x) { return x.a === d; }).map(function (x) { return '<p' + (x.b > x.a ? ' class="r"' : '') + '>' + esc(x.t) + (x.b > x.a ? ' ~' + md(x.b) : '') + ((x.d.match(/^\d{1,2}:\d{2}(~\d{1,2}:\d{2})?/) || [''])[0].replace(/^(?=.)/, ' ')) + '</p>'; }).join('') + '</div>';
  }
  h += '</div><div class="key"><span><i style="background:var(--yel)"></i>기간 일정은 시작일에 표시</span></div></div><div class="stack">';
  var groups = [['예정', list.filter(function (x) { return x.a === null || x.a > n.day; })], ['진행 중', list.filter(function (x) { return x.a !== null && x.a <= n.day && x.b >= n.day; })], ['지난 일', list.filter(function (x) { return x.a !== null && x.b < n.day; })]];
  if (!list.length) h += '<section class="panel">' + state('이 달에 등록된 특이사항이 없습니다.') + '</section>';
  groups.forEach(function (g) {
    if (!g[1].length) return;
    h += '<section class="panel list"><h2>' + g[0] + ' ' + g[1].length + '건</h2>' + g[1].map(function (x) {
      return '<article' + (g[0] === '지난 일' ? ' class="past"' : '') + '><time>' + (x.b > x.a ? md(x.a) + '<small>~' + md(x.b) + '</small>' : span(x)) + '</time><div><h3>' + esc(x.t) + '<span>' + esc(x.kind) + '</span></h3>' + (x.d ? '<p>' + esc(x.d) + '</p>' : '') + (x.who ? '<p>담당 ' + esc(x.who) + '</p>' : '') + '</div></article>';
    }).join('') + '</section>';
  });
  return { main: h + '</div></div>', side: '<section><h2>월</h2>' + opts('ntMonth', months.map(function (k) { return [k, (k % 12 + 1) + '월']; })) + '</section><section><h2>구분</h2>' + opts('ntKind', [['', '전체']].concat(kinds.map(function (k) { return [k, k]; }))) + '</section>' };
}

/* ---------- 그리기 ---------- */
var VIEWS = { today: viewToday, meeting: viewMeeting, schedule: viewSchedule, forecast: viewForecast, notes: viewNotes }, lastTab = '';
function tab() { var t = location.hash.slice(1).split('/').pop(); return TABS.indexOf(t) < 0 ? 'today' : t; }
function render() {
  if (!loadedAt) return;
  var t = tab(), main = $('main'), side = $('side'), top = main.scrollTop, v;
  var sx = main.querySelector('.scroll'), sl = sx ? sx.scrollLeft : null, st = sx ? sx.scrollTop : 0;
  try { v = VIEWS[t](); } catch (e) { console.error(e); v = { main: state('시트 내용을 읽는 중 문제가 생겼습니다. 편집용 시트의 표 모양이 바뀌었는지 확인해 주세요.') }; }
  main.innerHTML = v.main; side.hidden = !v.side; side.innerHTML = v.side || '';
  document.querySelectorAll('[data-tab]').forEach(function (a) { a.href = to(a.dataset.tab); if (!a.closest('.tabs')) return; if (a.dataset.tab === t) { a.setAttribute('aria-current', 'page'); if (t !== lastTab) a.scrollIntoView({ block: 'nearest', inline: 'center' }); } else a.removeAttribute('aria-current'); });
  sx = main.querySelector('.scroll');
  if (t === lastTab) { main.scrollTop = top; if (sx && sl !== null) { sx.scrollLeft = sl; sx.scrollTop = st; } else seekToday(sx); }
  else { main.scrollTop = 0; seekToday(sx); }
  lastTab = t; $('tip').hidden = true;
  var msg = String(one('notice')).trim(); $('notice').hidden = !msg; $('notice').textContent = msg;
}
function seekToday(sx) { var c = sx && sx.querySelector('thead th.td'), f = sx && sx.querySelector('thead th'); if (c) sx.scrollLeft = c.offsetLeft - f.offsetWidth - 60; }
function tick() { var n = kst(); $('clock').textContent = n.y + '-' + two(n.m) + '-' + two(n.d) + ' (' + DOW[n.w] + ') ' + two(n.hh) + ':' + two(n.mm); }

document.addEventListener('click', function (e) {
  var b = e.target.closest('button'); if (!b) return;
  if (b.id === 'reload') { load(); return; }
  if (b.dataset.set) { var k = b.dataset.set, v = b.dataset.v; S[k] = b.dataset.v; render(); var f = document.querySelector('[data-set="' + k + '"][aria-pressed=true]'); if (f) f.focus({ preventScroll: true }); }
  if (b.dataset.day) { var d = +b.dataset.day; S.scDay = d ? S.scDay + d : kst().d; render(); var r = document.querySelector('[data-day="' + d + '"]'); if (r) r.focus({ preventScroll: true }); }
});
document.addEventListener('input', function (e) {
  if (e.target.id !== 'nm' || e.isComposing) return;
  nameChanged(e.target);
});
document.addEventListener('compositionend', function (e) { if (e.target.id === 'nm') nameChanged(e.target); });
function nameChanged(el) { S.scName = el.value; var pos = el.selectionStart; render(); var x = $('nm'); x.focus({ preventScroll: true }); try { x.setSelectionRange(pos, pos); } catch (_) {} }
function tip(e) {
  var b = e.target.closest && e.target.closest('[data-tip]'), t = $('tip'); if (!b) { t.hidden = true; return; }
  t.textContent = b.dataset.tip; t.hidden = false;
  var r = b.getBoundingClientRect(), w = t.offsetWidth; t.style.left = Math.max(8, Math.min(r.left + r.width / 2 - w / 2, innerWidth - w - 8)) + 'px'; t.style.top = Math.max(8, r.top - 14) + 'px';
}
document.addEventListener('mouseover', tip); document.addEventListener('focusin', tip);
window.addEventListener('hashchange', function () { if (readHash()) { D = {}; start(); } else render(); });
document.addEventListener('visibilitychange', function () { if (!document.hidden && Date.now() - loadedAt > 12e4) load(); });
setInterval(function () { tick(); if (!document.hidden && Date.now() - loadedAt > 3e5) load(); }, 3e4);
function start() { $('editLink').hidden = !KEY; $('editLink').href = sheetUrl(KEY); loading = false; load(); }
readHash(); tick(); start();
})();
