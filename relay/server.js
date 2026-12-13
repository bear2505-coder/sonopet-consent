// 윈터돔 문자·푸시 중계 서버 (고정 IP 서버에서 실행)
// 환경변수: RELAY_KEY, SOLAPI_KEY, SOLAPI_SECRET, SMS_FROM, VAPID_PUBLIC, VAPID_PRIVATE, VAPID_SUBJECT(mailto:...), PORT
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

const repeats = new Map(); // tag -> timer (조리 완료 알림 반복)
function stopRepeat(tag) { const t = repeats.get(tag); if (t) { clearInterval(t); repeats.delete(tag); } }

http.createServer((req, res) => {
  if (req.method === 'GET' && req.url === '/health') return send(res, 200, { ok: true });
  if (req.method !== 'POST') return send(res, 404, { ok: false, error: 'not found' });
  if (!E.RELAY_KEY || req.headers['x-relay-key'] !== E.RELAY_KEY) return send(res, 401, { ok: false, error: 'unauthorized' });
  let raw = '';
  req.on('data', (c) => { raw += c; if (raw.length > 20000) req.destroy(); });
  req.on('end', async () => {
    let b = {};
    try { b = JSON.parse(raw); } catch (e) { return send(res, 400, { ok: false, error: 'bad json' }); }
    if (req.url === '/send') {
      if (!b.to || !b.text) return send(res, 400, { ok: false, error: 'to/text required' });
      return send(res, 200, await solapiSend(b.to, b.text));
    }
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

// 구글 스크립트가 오래 쉬면 첫 응답이 느려지므로, 운영 시간(08:50~22:00, 한국 시각)에 5분마다 메뉴를 한 번 불러 깨워 둔다.
const WARM_URL = E.WARM_URL || 'https://script.google.com/macros/s/AKfycbyyUqQ71oaUqdOKIEmjDuSkFfyZcG2Imois04hKPX2q-QxrWBlcs2g8uMhVyc4M1Gy4/exec?api=menu';
function warm(url, hops) {
  https.get(url, (r) => {
    if (r.statusCode >= 300 && r.statusCode < 400 && r.headers.location && (hops || 0) < 3) { r.resume(); return warm(r.headers.location, (hops || 0) + 1); }
    r.resume();
  }).on('error', () => {});
}
setInterval(() => {
  const k = new Date(Date.now() + 9 * 3600 * 1000); const m = k.getUTCHours() * 60 + k.getUTCMinutes();
  if (m >= 530 && m <= 1320) warm(WARM_URL);
}, 5 * 60 * 1000);
