/* 당첨자 뽑기 — 서버 연결 (PICK_API가 비어 있거나 ?demo=1 이면 시험 모드: 이 브라우저 안에만 저장) */
var DEMO = !PICK_API || /[?&]demo=1/.test(location.search);
function todayEv() { var d = new Date(); return d.getFullYear() + ('0' + (d.getMonth() + 1)).slice(-2) + ('0' + d.getDate()).slice(-2); }
function evParam() { var m = location.search.match(/[?&]ev=([0-9A-Za-z_-]{1,30})/); return m ? m[1] : todayEv(); }

function pickApi(api, body) {
  body = body || {}; body.api = api;
  if (DEMO) return Promise.resolve().then(function () { return demoApi(body); });
  if (api === 'count') return fetch(PICK_API + '?api=count&ev=' + encodeURIComponent(body.ev)).then(function (r) { return r.json(); });
  return fetch(PICK_API, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(body) })
    .then(function (r) { return r.json(); })
    .then(function (r) { if (r && r.err) throw new Error(r.err); return r; });
}

/* ---- 시험 모드 ---- */
var DKEY = 'sonopet_pick_demo_v1';
function dLoad() { try { return JSON.parse(localStorage.getItem(DKEY)) || { seq: 0, rows: [] }; } catch (e) { return { seq: 0, rows: [] }; } }
function dSave(d) { localStorage.setItem(DKEY, JSON.stringify(d)); }
function demoApi(b) {
  var d = dLoad(), ev = b.ev || 'default';
  var live = d.rows.filter(function (r) { return r.ev === ev && r.st === 'ok'; });
  if (b.api !== 'register' && b.api !== 'count' && String(b.pin) !== '0000') throw new Error('PIN이 맞지 않습니다 (시험 모드 PIN 0000)');
  switch (b.api) {
    case 'count': return { n: live.length };
    case 'check': return { ok: true };
    case 'register':
      var dup = live.filter(function (r) { return r.dog === b.dog && r.tail === b.tail; })[0];
      if (dup) return { ok: true, no: dup.id, dup: true };
      d.seq++; d.rows.push({ id: d.seq, ev: ev, dog: b.dog, tail: b.tail, img: b.photo, st: 'ok', win: 0 });
      try { dSave(d); } catch (e) { throw new Error('시험 모드 저장 공간이 찼습니다'); }
      return { ok: true, no: d.seq, count: live.length + 1 };
    case 'list':
      return { ids: live.map(function (r) { return r.id; }),
               wins: live.filter(function (r) { return r.win; }).map(function (r) { return [r.id, r.win, r.host || '', r.prize || '']; }),
               items: live.filter(function (r) { return r.id > (b.after || 0); }).map(function (r) { return { id: r.id, dog: r.dog, tail: r.tail, img: r.img, win: r.win }; }) };
    case 'win': d.rows.forEach(function (r) { if (r.id === b.id) { r.win = b.round || 1; r.host = b.host || ''; r.prize = b.prize || ''; } }); dSave(d); return { ok: true };
    case 'cfg': return d.cfg || { hosts: [], host: '', prize: '' };
    case 'cfgSet': d.cfg = { hosts: (b.hosts || []).slice(0, 20), host: b.host || '', prize: b.prize || '' }; dSave(d); return { ok: true };
    case 'hide': d.rows.forEach(function (r) { if (r.id === b.id) r.st = 'del'; }); dSave(d); return { ok: true };
    case 'purge': var n = 0; d.rows.forEach(function (r) { if (r.ev === ev && r.st === 'ok') { r.st = 'del'; n++; } }); d.rows = d.rows.filter(function (r) { return r.st === 'ok'; }); dSave(d); return { ok: true, n: n };
  }
  throw new Error('알 수 없는 요청');
}
