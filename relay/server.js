// 윈터돔 문자·푸시 중계 서버 (고정 IP 서버에서 실행)
// 환경변수: RELAY_KEY, SOLAPI_KEY, SOLAPI_SECRET, SMS_FROM, VAPID_PUBLIC, VAPID_PRIVATE, VAPID_SUBJECT(mailto:...), PORT
// 알림톡(선택): TALK_PFID, TALK_TEMPLATE_READY(조리 완료), TALK_TEMPLATE_RECEIVED(접수)
const http = require('http');
const https = require('https');
const crypto = require('crypto');
const webpush = require('web-push');

const E = process.env;
const PORT = Number(E.PORT || 8080);
if (E.VAPID_PUBLIC && E.VAPID_PRIVATE) {
  webpush.setVapidDetails(E.VAPID_SUBJECT || 'mailto:admin@example.com', E.VAPID_PUBLIC, E.VAPID_PRIVATE);
}

function send(res, code, obj) {
  res.writeHead(code, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify(obj));
}

function solapiSend(to, text) {
  return new Promise((resolve) => {
    const date = new Date().toISOString();
    const salt = crypto.randomBytes(16).toString('hex');
    const sig = crypto.createHmac('sha256', E.SOLAPI_SECRET).update(date + salt).digest('hex');
    const body = JSON.stringify({ message: { to: String(to).replace(/\D/g, ''), from: String(E.SMS_FROM).replace(/\D/g, ''), text } });
    const r = https.request({
      hostname: 'api.solapi.com', path: '/messages/v4/send', method: 'POST',
      headers: {
        'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(body),
        Authorization: `HMAC-SHA256 apiKey=${E.SOLAPI_KEY}, date=${date}, salt=${salt}, signature=${sig}`
      }
    }, (resp) => {
      let b = '';
      resp.on('data', (c) => (b += c));
      resp.on('end', () => {
        let j = {}; try { j = JSON.parse(b); } catch (e) {}
        if (resp.statusCode >= 200 && resp.statusCode < 300 && (!j.statusCode || j.statusCode === '2000')) resolve({ ok: true });
        else resolve({ ok: false, error: j.errorMessage || j.statusMessage || ('HTTP ' + resp.statusCode) });
      });
    });
    r.on('error', (e) => resolve({ ok: false, error: e.message }));
    r.write(body); r.end();
  });
}

// 카카오 알림톡(솔라피 ATA). TALK_PFID, TALK_TEMPLATE_READY 가 없으면 꺼진 상태.
function solapiTalk(to, templateId, variables) {
  return new Promise((resolve) => {
    if (!E.SOLAPI_KEY || !E.SOLAPI_SECRET || !E.TALK_PFID || !templateId) return resolve({ ok: false, error: 'talk not configured' });
    const date = new Date().toISOString();
    const salt = crypto.randomBytes(16).toString('hex');
    const sig = crypto.createHmac('sha256', E.SOLAPI_SECRET).update(date + salt).digest('hex');
    const msg = { to: String(to).replace(/\D/g, ''), type: 'ATA', kakaoOptions: { pfId: E.TALK_PFID, templateId: templateId, disableSms: true, variables: variables || {} } };
    if (E.SMS_FROM) msg.from = String(E.SMS_FROM).replace(/\D/g, '');
    const body = JSON.stringify({ message: msg });
    const r = https.request({
      hostname: 'api.solapi.com', path: '/messages/v4/send', method: 'POST',
      headers: {
        'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(body),
        Authorization: `HMAC-SHA256 apiKey=${E.SOLAPI_KEY}, date=${date}, salt=${salt}, signature=${sig}`
      }
    }, (resp) => {
      let b = '';
      resp.on('data', (c) => (b += c));
      resp.on('end', () => {
        let j = {}; try { j = JSON.parse(b); } catch (e) {}
        if (resp.statusCode >= 200 && resp.statusCode < 300 && (!j.statusCode || j.statusCode === '2000')) resolve({ ok: true });
        else resolve({ ok: false, error: j.errorMessage || j.statusMessage || ('HTTP ' + resp.statusCode) });
      });
    });
    r.on('error', (e) => resolve({ ok: false, error: e.message }));
    r.write(body); r.end();
  });
}

const repeats = new Map(); // tag -> timer (조리 완료 알림 반복)
function stopRepeat(tag) { const t = repeats.get(tag); if (t) { clearInterval(t); repeats.delete(tag); } }

http.createServer((req, res) => {
  if (req.method === 'GET' && req.url === '/health') return send(res, 200, { ok: true, board: board.orders.size, boardAge: board.at ? Math.round((Date.now() - board.at) / 1000) : null, menuAge: menu.at ? Math.round((Date.now() - menu.at) / 1000) : null });
  if (req.method === 'OPTIONS') { res.writeHead(204, CORS); return res.end(); }
  if (req.method === 'GET' && req.url.indexOf('/api/') === 0) return edgeGet(req, res);
  if (req.method === 'POST' && req.url.indexOf('/kakao/diffuser') === 0) return kakaoDiffuser(req, res);
  if (req.method !== 'POST') return send(res, 404, { ok: false, error: 'not found' });
  if (!E.RELAY_KEY || req.headers['x-relay-key'] !== E.RELAY_KEY) { console.log('401 ' + req.url); return send(res, 401, { ok: false, error: 'unauthorized' }); }
  let raw = '';
  req.on('data', (c) => { raw += c; if (raw.length > 20000) req.destroy(); });
  req.on('end', async () => {
    let b = {};
    try { b = JSON.parse(raw); } catch (e) { return send(res, 400, { ok: false, error: 'bad json' }); }
    if (req.url === '/send') {
      if (!b.to || !b.text) return send(res, 400, { ok: false, error: 'to/text required' });
      return send(res, 200, await solapiSend(b.to, b.text));
    }
    if (req.url === '/talk') {
      if (!b.to) return send(res, 400, { ok: false, error: 'to required' });
      const tpl = b.kind === 'received' ? E.TALK_TEMPLATE_RECEIVED : E.TALK_TEMPLATE_READY;
      const r1 = await solapiTalk(b.to, tpl, { '#{주문번호}': String(b.no || ''), '#{수령장소}': String(b.place || '띵킹독'), '#{결제금액}': String(b.total || '0') });
      console.log('talk #' + (b.no || '') + ' ' + (r1.ok ? 'ok' : r1.error));
      return send(res, 200, r1);
    }
    if (req.url === '/board') { const r0 = b.row || {}; console.log('board #' + r0.no + ' ' + r0.status + ' ' + r0.date + (upsert(r0) ? '' : ' (skipped)')); return send(res, 200, { ok: true }); }
    if (req.url === '/menu-dirty') { if (b.delay !== undefined && menu.data && menu.data.cfg) menu.data.cfg.delay = Number(b.delay) || 0; menu.at = 0; refreshMenu(true); return send(res, 200, { ok: true }); }
    if (req.url === '/ack') { stopRepeat(String(b.tag || '')); return send(res, 200, { ok: true }); }
    if (req.url === '/push') {
      if (!b.subscription || !b.subscription.endpoint) return send(res, 400, { ok: false, error: 'subscription required' });
      try {
        const payload = JSON.stringify({
          title: b.title || '', body: b.body || '', tag: b.tag || 'order', ready: !!b.ready, url: b.url || ''
        });
        await webpush.sendNotification(b.subscription, payload, { TTL: 3600 });
        const tag = b.tag || 'order';
        stopRepeat(tag);
        if (b.repeat && b.repeat.count > 0) {
          let n = 0; const every = Math.max(10, Math.min(120, Number(b.repeat.everySec) || 20)) * 1000, max = Math.min(30, Number(b.repeat.count));
          const t = setInterval(async () => {
            n++;
            try { await webpush.sendNotification(b.subscription, payload, { TTL: 600 }); } catch (e) { stopRepeat(tag); return; }
            if (n >= max) stopRepeat(tag);
          }, every);
          repeats.set(tag, t);
        }
        return send(res, 200, { ok: true });
      } catch (e) {
        return send(res, 200, { ok: false, error: e.statusCode ? 'push ' + e.statusCode : e.message });
      }
    }
    return send(res, 404, { ok: false, error: 'not found' });
  });
}).listen(PORT, () => console.log('relay up on ' + PORT));

/* ───────────── 화면 대기 줄이기: 메뉴·오늘 주문 상태를 이 서버가 들고 있다가 바로 응답 ─────────────
   - 구글 스크립트는 주문·상태가 바뀔 때마다 /board 로 바뀐 주문을 보내 준다(즉시 반영).
   - 혹시 빠진 것을 막으려고 운영 시간에는 20초마다 오늘 주문 전체를, 60초마다 메뉴를 다시 받아 둔다.
   - 여기서 못 찾으면(어제 주문 등) 구글 스크립트에 그대로 물어본다. */
const GAS = E.GAS_URL || 'https://script.google.com/macros/s/AKfycbyyUqQ71oaUqdOKIEmjDuSkFfyZcG2Imois04hKPX2q-QxrWBlcs2g8uMhVyc4M1Gy4/exec';
const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Methods': 'GET, OPTIONS', 'Access-Control-Max-Age': '86400' };
const board = { date: '', at: 0, orders: new Map() }; // token -> 주문
const menu = { data: null, at: 0 };

function kst() { return new Date(Date.now() + 9 * 3600 * 1000); }
function todayKst() { return kst().toISOString().slice(0, 10); }
function hmKst() { return kst().toISOString().slice(11, 16); }
function inHours() { const k = kst(); const m = k.getUTCHours() * 60 + k.getUTCMinutes(); return m >= 530 && m <= 1330; } // 08:50~22:10

function sendJ(res, code, obj) {
  res.writeHead(code, Object.assign({ 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }, CORS));
  res.end(JSON.stringify(obj));
}
async function gas(opts, ms) {
  const r = await fetch(GAS + (opts.query || ''), {
    method: opts.body ? 'POST' : 'GET', redirect: 'follow', signal: AbortSignal.timeout(ms || 15000),
    headers: opts.body ? { 'Content-Type': 'text/plain;charset=utf-8' } : undefined,
    body: opts.body ? JSON.stringify(opts.body) : undefined
  });
  return r.json();
}

function upsert(row) {
  if (!row || !row.token) return false;
  const today = todayKst();
  if (row.date && row.date !== today) return false;
  if (board.date !== today) { board.date = today; board.orders = new Map(); }
  const old = board.orders.get(row.token);
  if (row.push === undefined && old) row.push = old.push;
  board.orders.set(row.token, row);
  return true;
}
let boardJob = null, boardTried = 0;
function refreshBoard() {
  if (boardJob) return boardJob;
  boardTried = Date.now();
  boardJob = (async () => {
    try {
      const r = await gas({ body: { api: 'board', args: [E.RELAY_KEY || ''] } });
      if (r && r.ok) {
        const m = new Map();
        (r.orders || []).forEach((o) => { const old = board.orders.get(o.token); if (o.push === undefined && old) o.push = old.push; m.set(o.token, o); });
        board.orders = m; board.date = r.date || todayKst(); board.at = Date.now();
      }
    } catch (e) { }
    boardJob = null;
  })();
  return boardJob;
}
let menuJob = null, menuAgain = false;
function refreshMenu(again) {
  if (menuJob) { if (again) menuAgain = true; return menuJob; } // 받는 중에 바뀌었다는 알림이 오면 끝난 뒤 한 번 더 받음
  menuJob = (async () => {
    try { const r = await gas({ query: '?api=menu' }); if (r && r.ok) { menu.data = r; menu.at = Date.now(); } } catch (e) { }
    menuJob = null;
    if (menuAgain) { menuAgain = false; refreshMenu(); }
  })();
  return menuJob;
}
function curDelay() { return menu.data && menu.data.cfg ? Number(menu.data.cfg.delay) || 0 : 0; }
function guestView(o) {
  const g = Object.assign({}, o);
  ['tel', 'smsText', 'startText', 'hasPhone', 'push', 'date'].forEach((k) => delete g[k]);
  return g;
}
function staffKey() { return crypto.createHmac('sha256', E.RELAY_KEY || '').update('staff:' + todayKst()).digest('hex'); }
function boardFresh() { return board.at && board.date === todayKst() && Date.now() - board.at < 60000; }

async function edgeGet(req, res) {
  const u = new URL(req.url, 'http://x');
  try {
    if (u.pathname === '/api/menu') {
      const age = menu.at ? Date.now() - menu.at : Infinity;
      if (age > 10 * 60000) await refreshMenu(); else if (age > 60000) refreshMenu();
      if (menu.data) return sendJ(res, 200, menu.data);
      return sendJ(res, 200, await gas({ query: '?api=menu' }));
    }
    if (u.pathname === '/api/status') {
      const t = String(u.searchParams.get('t') || '').split(',').filter(Boolean).slice(0, 10);
      if (!boardFresh()) await refreshBoard();
      let miss = t.filter((x) => !board.orders.has(x));
      if (miss.length && Date.now() - boardTried > 3000) { await refreshBoard(); miss = t.filter((x) => !board.orders.has(x)); }
      if (miss.length) return sendJ(res, 200, await gas({ query: '?api=status&t=' + encodeURIComponent(t.join(',')) }));
      return sendJ(res, 200, { ok: true, orders: t.map((x) => board.orders.get(x)).filter((o) => o.status !== '삭제').map(guestView), delay: curDelay() });
    }
    if (u.pathname === '/api/lookup') {
      const no = parseInt(u.searchParams.get('no'), 10);
      if (!boardFresh()) await refreshBoard();
      const list = [...board.orders.values()].filter((o) => Number(o.no) === no && o.status !== '삭제').sort((a, b) => b.ts - a.ts);
      if (list.length) { const o = list[0]; return sendJ(res, 200, { ok: true, order: { no: o.no, status: o.status, at: o.at, total: o.total, lines: o.lines } }); }
      return sendJ(res, 200, await gas({ query: '?api=lookup&no=' + encodeURIComponent(String(u.searchParams.get('no') || '')) }));
    }
    if (u.pathname === '/api/staff') {
      const k = String(u.searchParams.get('k') || '');
      const want = staffKey();
      if (!E.RELAY_KEY || k.length !== want.length || !crypto.timingSafeEqual(Buffer.from(k), Buffer.from(want))) return sendJ(res, 401, { ok: false, error: 'edge key' });
      if (!boardFresh()) await refreshBoard();
      if (!board.at) return sendJ(res, 503, { ok: false, error: 'board not ready' });
      const orders = [...board.orders.values()].filter((o) => o.status !== '삭제').sort((a, b) => a.ts - b.ts).map((o) => Object.assign({}, o, { hasPhone: !!o.tel, phone: !!o.tel }));
      return sendJ(res, 200, { ok: true, orders, now: hmKst(), edge: k, delay: curDelay() });
    }
    return sendJ(res, 404, { ok: false, error: 'not found' });
  } catch (e) {
    return sendJ(res, 502, { ok: false, error: 'upstream' });
  }
}

// 시작할 때 한 번, 운영 시간에는 주기적으로 받아 둔다(구글 스크립트도 이 덕분에 깨어 있다).
refreshBoard(); refreshMenu();
setInterval(() => { if (inHours()) refreshBoard(); }, 20 * 1000);
setInterval(() => { if (inHours()) refreshMenu(); }, 60 * 1000);

/* ───────────── 카카오 챗봇 스킬: 디퓨저 주문 조회 ─────────────
   카카오 오픈빌더 스킬 서버로 쓴다(주소 끝에 ?k=KAKAO_SKILL_KEY). 고객이 보낸 말을 디퓨저 시트 스크립트에 그대로 넘기고,
   주문번호+휴대폰 뒤 4자리가 맞을 때만 상태 문구를 돌려받아 답한다. 카카오 응답 제한(5초)에 맞춰 4초 안에 못 받으면 안내만 보낸다. */
const KAKAO_GAS = E.DIFFUSER_GAS_URL || '';
function kakaoText(text) {
  return { version: '2.0', template: { outputs: [{ simpleText: { text: String(text).slice(0, 1000) } }],
    quickReplies: [{ label: '주문 확인하기', action: 'message', messageText: '주문 확인' }] } };
}
function kakaoDiffuser(req, res) {
  const u = new URL(req.url, 'http://x');
  const want = E.KAKAO_SKILL_KEY || '';
  const k = String(u.searchParams.get('k') || '');
  if (!want || k.length !== want.length || !crypto.timingSafeEqual(Buffer.from(k), Buffer.from(want))) return send(res, 401, { ok: false });
  let raw = '';
  req.on('data', (c) => { raw += c; if (raw.length > 20000) req.destroy(); });
  req.on('end', async () => {
    let b = {};
    try { b = JSON.parse(raw); } catch (e) { return sendJ(res, 200, kakaoText('잠시 후 다시 시도해 주세요.')); }
    const utter = String((b.userRequest && b.userRequest.utterance) || '').slice(0, 80);
    if (!KAKAO_GAS || !E.DIFFUSER_BOT_KEY) return sendJ(res, 200, kakaoText('주문 조회 기능을 준비 중입니다. 이 대화에 문의 내용을 남겨 주세요.'));
    try {
      const r = await fetch(KAKAO_GAS, { method: 'POST', redirect: 'follow', signal: AbortSignal.timeout(4000),
        headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ api: 'botLookup', key: E.DIFFUSER_BOT_KEY, text: utter }) });
      const j = await r.json();
      // 폴백 블록(?m=fb)에서 주문 조회 형식이 아닌 말이 오면 조회 안내 대신 문의 접수 안내만 보낸다.
      if (u.searchParams.get('m') === 'fb' && j && j.ask) return sendJ(res, 200, kakaoText('문의 내용을 남겨 주셨습니다. 직원이 확인 후 답변드립니다.\n디퓨저 주문 확인은 아래 \'주문 확인하기\'를 눌러 주세요.'));
      return sendJ(res, 200, kakaoText(j && j.text ? j.text : '주문을 확인하지 못했습니다. 이 대화에 문의 내용을 남겨 주세요.'));
    } catch (e) {
      return sendJ(res, 200, kakaoText('지금 확인이 지연되고 있습니다. 잠시 후 다시 보내 주시거나, 이 대화에 문의 내용을 남겨 주세요.'));
    }
  });
}
