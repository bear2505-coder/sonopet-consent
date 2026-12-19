/* SONO PET Lucky Draw — 추첨 화면 */
var EV = evParam(), PIN = sessionStorage.getItem('pickPin') || '';
var $ = function (id) { return document.getElementById(id); };
var ENT = {}, ORDER = [], MAXSEQ = 0, BUSY = false, WINS = [];
var CFG = { hosts: [], host: '', prize: '', items: DEFAULT_ITEMS.slice() };
var GAME = localStorage.getItem('pickGame') || 'spot', SOUND = localStorage.getItem('pickSnd') !== 'off';
var DPR = Math.min(window.devicePixelRatio || 1, 2);
var GAMES = [
  { id: 'spot', name: '스포트라이트', en: 'THE SPOTLIGHT', desc: '벽에 걸린 액자 사이를 조명이 옮겨 다녀요' },
  { id: 'reel', name: '필름 릴', en: 'THE REEL', desc: '액자가 빠르게 지나가다 천천히 멈춰요' },
  { id: 'cards', name: '카드 셔플', en: 'THE CARDS', desc: '후보 카드를 섞은 뒤 한 장을 뒤집어요' },
  { id: 'globe', name: '추첨기', en: 'THE GLOBE', desc: '유리 추첨기에서 공 하나가 올라와요' },
  { id: 'slot', name: '빠칭코', en: 'THE JACKPOT', desc: '릴 3개가 돌다가 같은 아이로 맞춰져요' },
  { id: 'pin', name: '핀볼', en: 'THE PINBALL', desc: '황동 핀 사이로 공이 굴러 행운의 칸에 들어가요' },
  { id: 'random', name: '매번 다르게', en: '', desc: '추첨할 때마다 게임이 바뀌어요' }
];
function gameOf(id) { return GAMES.filter(function (g) { return g.id === id; })[0] || GAMES[0]; }
function esc(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
function sleep(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }
function rnd(n) { var a = new Uint32Array(1); crypto.getRandomValues(a); return a[0] % n; }
function shuffle(a) { a = a.slice(); for (var i = a.length - 1; i > 0; i--) { var j = rnd(i + 1), t = a[i]; a[i] = a[j]; a[j] = t; } return a; }
function nextFrame() { return new Promise(function (r) { requestAnimationFrame(function () { requestAnimationFrame(r); }); }); }

/* ---------- 배경 사진 좌표 → 화면 좌표 (생성 사진 1536x864 기준, cover) ---------- */
var IMG = { w: 1536, h: 864 }, WALL = { x0: 300, x1: 1505, y0: 128, y1: 598 }, PILLAR = { x0: 22, x1: 262, y0: 150, y1: 640 };
function map(x, y) { var s = Math.max(innerWidth / IMG.w, innerHeight / IMG.h), ox = (innerWidth - IMG.w * s) / 2, oy = (innerHeight - IMG.h * s) / 2; return [ox + x * s, oy + y * s, s]; }
function place() {
  var a = map(WALL.x0, WALL.y0), b = map(WALL.x1, WALL.y1), w = $('wall');
  w.style.left = a[0] + 'px'; w.style.top = a[1] + 'px'; w.style.width = (b[0] - a[0]) + 'px'; w.style.height = (b[1] - a[1]) + 'px';
  var p = map(PILLAR.x0, PILLAR.y0), q = map(PILLAR.x1, PILLAR.y1), qc = $('qrc'), qw = Math.min(q[0] - p[0], innerHeight * .26);
  qc.style.width = qw + 'px'; qc.style.left = (p[0] + (q[0] - p[0] - qw) / 2) + 'px'; qc.style.top = (p[1] + (q[1] - p[1]) * .5) + 'px'; qc.style.transform = 'translateY(-50%)';
  layout();
}

/* ---------- QR ---------- */
function drawQR() {
  var base = location.href.replace(/stage\.html.*$/, '');
  var ps = []; if (/[?&]ev=/.test(location.search)) ps.push('ev=' + EV); if (DEMO && PICK_API) ps.push('demo=1');
  var url = base + (ps.length ? '?' + ps.join('&') : '');
  var q = qrcode(0, 'M'); q.addData(url); q.make();
  var n = q.getModuleCount(), c = $('qr'), px = 10, m = 1;
  c.width = c.height = (n + m * 2) * px;
  var x = c.getContext('2d'); x.fillStyle = '#F4F3F1'; x.fillRect(0, 0, c.width, c.height); x.fillStyle = '#2A2622';
  for (var r = 0; r < n; r++) for (var k = 0; k < n; k++) if (q.isDark(r, k)) x.fillRect((k + m) * px, (r + m) * px, px, px);
  c.title = url;
}

/* ---------- 소리 (WebAudio 합성: 종·나무·바람·카드) ---------- */
var AC = null, OUT = null, NB = null;
function ac() { if (!AC) { try { AC = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) {} } if (AC && AC.state === 'suspended') AC.resume(); return AC; }
function out() { var a = ac(); if (!OUT) { OUT = a.createGain(); OUT.gain.value = .8; var c = a.createDynamicsCompressor(); OUT.connect(c); c.connect(a.destination); } return OUT; }
function noiseBuf() { var a = ac(); if (!NB) { NB = a.createBuffer(1, a.sampleRate * 2, a.sampleRate); var d = NB.getChannelData(0); for (var i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; } return NB; }
function partial(f, t0, dur, vol, type) {
  var a = ac(); if (!a || !SOUND) return;
  var o = a.createOscillator(), g = a.createGain(), t = a.currentTime + t0;
  o.type = type || 'sine'; o.frequency.value = f;
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + .008); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g); g.connect(out()); o.start(t); o.stop(t + dur + .05);
}
function noise(t0, dur, f, q, vol, f2) {
  var a = ac(); if (!a || !SOUND) return;
  var s = a.createBufferSource(), bp = a.createBiquadFilter(), g = a.createGain(), t = a.currentTime + t0;
  s.buffer = noiseBuf(); s.loop = true; bp.type = 'bandpass'; bp.frequency.setValueAtTime(f, t); bp.Q.value = q;
  if (f2) bp.frequency.exponentialRampToValueAtTime(f2, t + dur);
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + Math.min(.4, dur * .3)); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  s.connect(bp); bp.connect(g); g.connect(out()); s.start(t); s.stop(t + dur + .05);
}
function bell(f, t0, v) { v = v || .12; [[1, 1, 3.2], [2.01, .45, 2.2], [3.02, .22, 1.4], [4.17, .12, .9], [5.43, .06, .6]].forEach(function (p) { partial(f * p[0], t0, p[2], v * p[1]); }); }
function tock(v) { partial(1250, 0, .07, v || .08); partial(620, 0, .1, (v || .08) * .7, 'triangle'); }
function swish(v) { noise(0, .16, 2600, 1.2, v || .12, 5200); }
function whoosh(sec) { noise(0, sec, 300, .7, .22, 900); noise(.2, sec - .2, 1200, 1.5, .06, 2400); }
function boom() { partial(55, 0, 1.6, .35); partial(110, 0, .9, .12); }
function chime() { bell(1568, 0, .05); bell(2093, .09, .04); }
function fanfare() { [523.25, 659.25, 783.99, 1046.5].forEach(function (f, i) { bell(f, i * .13, .09); }); bell(1318.5, .62, .07); partial(130.8, 0, 3.5, .06, 'triangle'); partial(196, .1, 3.5, .04, 'triangle'); }

/* ---------- 갤러리 액자 배치 ---------- */
var AR = 1.15;
function fit(n, W, H) {
  var best = { w: 0 };
  for (var c = 1; c <= Math.max(1, n); c++) {
    var r = Math.ceil(n / c), g = Math.max(8, H * (n > 40 ? .035 : .06));
    var w = Math.min((W - g * (c - 1)) / c, (H - g * (r - 1)) / r / AR);
    if (w > best.w) best = { w: w, c: c, r: r, g: g };
  }
  best.w = Math.min(best.w, H * .62 / AR);
  return best;
}
function layout() {
  var wall = $('wall'), W = wall.clientWidth, H = wall.clientHeight, ids = ORDER, em = wall.querySelector('.empty');
  if (!ids.length) { if (!em) { var d = document.createElement('div'); d.className = 'empty'; d.innerHTML = '<div class="sy"><i></i></div><div class="k">Waiting for the first guest</div><p>첫 번째 주인공을 기다리고 있어요</p>'; wall.appendChild(d); } return; }
  if (em) em.remove();
  var f = fit(ids.length, W, H), th = f.w * AR, totalH = f.r * th + (f.r - 1) * f.g, oy = (H - totalH) / 2;
  ids.forEach(function (id, i) {
    var el = ENT[id].el, row = Math.floor(i / f.c), col = i % f.c;
    var inRow = row === f.r - 1 ? ids.length - row * f.c : f.c, rx = (W - (inRow * f.w + (inRow - 1) * f.g)) / 2;
    el.style.left = (rx + col * (f.w + f.g)) + 'px'; el.style.top = (oy + row * (th + f.g)) + 'px';
    el.style.width = f.w + 'px'; el.style.height = th + 'px'; el.style.setProperty('--fp', (f.w * .045) + 'px');
    var b = el.querySelector('b'), inner = f.w * .91 * .81; b.style.fontSize = Math.max(8, f.w * .085) + 'px'; b.style.lineHeight = (th * .91 - f.w * .91 * .095 - inner) + 'px';
  });
}
function makeFrame(e) {
  var el = document.createElement('div'); el.className = 'fr';
  el.innerHTML = '<div class="mt"><i></i><b></b></div>';
  el.querySelector('i').style.backgroundImage = 'url("' + e.img + '")'; el.querySelector('b').textContent = e.dog;
  return el;
}

/* ---------- 데이터 ---------- */
function addEntry(it, fresh) {
  var e = { id: it.id, dog: it.dog, owner: it.owner || '', img: it.img, win: it.win || 0, im: new Image() };
  e.im.src = it.img;
  e.el = makeFrame(e); if (e.win) e.el.classList.add('won'); if (fresh) e.el.classList.add('new');
  $('wall').appendChild(e.el);
  ENT[e.id] = e; ORDER.push(e.id); MAXSEQ = Math.max(MAXSEQ, e.id);
  if (fresh) toast(e);
}
function removeEntry(id) { var e = ENT[id]; if (!e) return; e.el.remove(); delete ENT[id]; ORDER.splice(ORDER.indexOf(id), 1); }
function toast(e) { chime(); $('toast').innerHTML = '<div class="toast"><i style="background-image:url(\'' + e.img + '\')"></i><span><b>' + esc(e.dog) + '</b>방금 참가했어요</span></div>'; }
var first = true, polling = false;
function poll() {
  if (polling || !PIN || BUSY) return; polling = true;
  pickApi('list', { pin: PIN, ev: EV, after: MAXSEQ }).then(function (r) {
    polling = false; if (BUSY) return;
    var keep = {}; r.ids.forEach(function (id) { keep[id] = 1; });
    ORDER.slice().forEach(function (id) { if (!keep[id]) removeEntry(id); });
    r.items.forEach(function (it) { if (!ENT[it.id]) addEntry(it, !first); });
    WINS = r.wins || [];
    WINS.forEach(function (w) { var e = ENT[w[0]]; if (e && !e.win) { e.win = w[1]; e.el.classList.add('won'); } });
    first = false; $('cnt').textContent = ORDER.length; layout();
    if (r.items.length && r.ids.length > ORDER.length) poll();
  }).catch(function (e) { polling = false; if (/PIN/.test(e.message)) askPin(e.message); });
}

/* ---------- 사회자·상품 설정 (서버에 저장, 여러 기기 공용) ---------- */
function loadCfg() { return pickApi('cfg', { pin: PIN }).then(function (c) { CFG = { hosts: c.hosts || [], host: c.host || '', prize: c.prize || '', items: c.items || DEFAULT_ITEMS.slice() }; showCfg(); }).catch(function () {}); }
function saveCfg() { showCfg(); return pickApi('cfgSet', { pin: PIN, hosts: CFG.hosts, host: CFG.host, prize: CFG.prize, items: CFG.items }).catch(function (e) { alert('설정 저장 실패: ' + e.message); }); }
function showCfg() {
  $('prizeLine').innerHTML = CFG.prize ? '상품<b>' + esc(CFG.prize) + '</b>' : '';
  var etc = CFG.prize && CFG.items.indexOf(CFG.prize) < 0;
  $('items').innerHTML = CFG.items.map(function (t) { return '<div class="t' + (t === CFG.prize ? ' on' : '') + '" data-t="' + esc(t) + '">' + esc(t) + '<i data-x="' + esc(t) + '">×</i></div>'; }).join('')
    + (etc ? '<div class="t on" data-t="' + esc(CFG.prize) + '">기타 · ' + esc(CFG.prize) + '</div>' : '');
  if (etc) $('prize').value = CFG.prize;
}
$('items').addEventListener('click', function (ev) {
  var x = ev.target.getAttribute('data-x');
  if (x) { if (!confirm(x + ' 을(를) 상품 목록에서 뺄까요?')) return; CFG.items = CFG.items.filter(function (t) { return t !== x; }); if (CFG.prize === x) CFG.prize = ''; return saveCfg(); }
  var t = ev.target.closest('.t'); if (!t) return;
  var v = t.getAttribute('data-t'); CFG.prize = CFG.prize === v ? '' : v; if (!CFG.prize) $('prize').value = ''; saveCfg();
});
function addItem() { var v = $('itemNew').value.trim(); if (!v) return; if (CFG.items.indexOf(v) < 0) CFG.items.push(v); $('itemNew').value = ''; saveCfg(); }
$('itemAdd').onclick = addItem;
$('itemNew').addEventListener('keydown', function (e) { e.stopPropagation(); if (e.key === 'Enter') addItem(); });
$('prize').addEventListener('keydown', function (e) { e.stopPropagation(); if (e.key === 'Enter') $('prizeSave').onclick(); });
$('prizeSave').onclick = function () { var v = $('prize').value.trim(); if (!v) return; CFG.prize = v; saveCfg(); this.textContent = '지정됨'; var b = this; setTimeout(function () { b.textContent = '기타로 지정'; }, 1200); };

/* ---------- 추첨 흐름 ---------- */
function pool() { var re = $('optRe').checked; return ORDER.map(function (id) { return ENT[id]; }).filter(function (e) { return re || !e.win; }); }
function nextNo() { var n = 0; for (var k in ENT) if (ENT[k].win) n++; return Math.max(n, WINS.length) + 1; }
function cap(s) { $('cap').textContent = s || ''; }
function scene(id, on) {
  var el = $(id);
  if (on) { el.classList.add('on'); return nextFrame().then(function () { el.classList.add('vis'); return sleep(900); }); }
  el.classList.remove('vis'); setTimeout(function () { el.classList.remove('on'); }, 900);
}
function draw() {
  if (BUSY) return;
  var list = pool();
  if (!list.length) { flash(ORDER.length ? '추첨할 아이가 남지 않았어요 · 관리에서 설정 확인' : '아직 참가한 아이가 없어요'); return; }
  BUSY = true; ac(); closeMenu();
  var w = list[rnd(list.length)], no = nextNo();
  var g = GAME === 'random' ? GAMES[rnd(6)].id : GAME, G = gameOf(g);
  $('hudGame').textContent = 'NO. ' + ('0' + no).slice(-2) + '  ·  ' + G.en;
  $('hudPrize').textContent = CFG.prize;
  document.body.classList.add('drawing'); document.body.setAttribute('data-g', g); cap('');
  var run = { spot: spotRun, reel: reelRun, cards: cardRun, globe: globeRun, pin: pinRun, slot: slotRun }[g];
  run(list, w).then(function (rect) { reveal(w, no, rect); }).catch(function (e) { console.error(e); reveal(w, no, null); });
}
function flash(s) { cap(s); document.body.classList.add('drawing'); $('hud').style.visibility = 'hidden'; setTimeout(function () { document.body.classList.remove('drawing'); $('hud').style.visibility = ''; }, 2600); }

/* 게임 1. 스포트라이트 */
function spotRun(list, w) {
  document.body.classList.add('spot');
  var hops = [], t = 50; while (t < 620) { hops.push(t); t *= 1.09; }
  var prev = null, i = 0;
  return sleep(1000).then(function () {
    cap('AND THE LUCKY ONE IS');
    return new Promise(function (done) {
      (function hop() {
        var last = i === hops.length - 1, e;
        if (last) e = w; else { do { e = list[rnd(list.length)]; } while (list.length > 2 && (e === prev || (i === hops.length - 2 && e === w))); }
        if (prev) prev.el.classList.remove('lit');
        e.el.classList.add('lit'); moveSpot(e.el); tock(.04 + .07 * i / hops.length); prev = e;
        if (!last) { setTimeout(hop, hops[i]); i++; return; }
        boom(); fxRect(w.el.getBoundingClientRect(), .5); setTimeout(function () { done(w.el.getBoundingClientRect()); }, 1600);
      })();
    });
  });
}
function moveSpot(el) { var r = el.getBoundingClientRect(); $('spot').style.left = (r.left + r.width / 2) + 'px'; $('spot').style.top = (r.top + r.height / 2) + 'px'; }

/* 게임 2. 필름 릴 */
function reelRun(list, w) {
  var N = 70, WI = 60, cards = [], st = $('strip');
  for (var i = 0; i < N; i++) cards.push(i === WI ? w : list[rnd(list.length)]);
  if (list.length > 1) [WI - 1, WI + 1].forEach(function (k) { while (cards[k] === w) cards[k] = list[rnd(list.length)]; });
  st.innerHTML = ''; st.style.transform = ''; cards.forEach(function (e) { st.appendChild(makeFrame(e)); });
  return scene('reel', true).then(function () {
    cap('AND THE LUCKY ONE IS');
    return new Promise(function (done) {
      var cw = st.children[0].offsetWidth, gap = parseFloat(getComputedStyle(st).columnGap) || 0, step = cw + gap, center = innerWidth / 2;
      var target = WI * step + cw / 2 - center, start = cw / 2 - center + step, dur = 7600, t0 = performance.now(), lastIdx = -1, lastX = start;
      (function go(now) {
        var p = Math.min(1, (now - t0) / dur), e = 1 - Math.pow(1 - p, 3.6), x = start + (target - start) * e;
        st.style.transform = 'translateX(' + (-x) + 'px)';
        var v = Math.abs(x - lastX); lastX = x; st.style.filter = v > 4 ? 'blur(' + Math.min(5, v / 12).toFixed(1) + 'px)' : '';
        var idx = Math.floor((x + center) / step); if (idx !== lastIdx) { lastIdx = idx; tock(.06); }
        if (p < 1) return requestAnimationFrame(go);
        st.style.filter = ''; boom(); fxRect(st.children[WI].getBoundingClientRect(), .5); fxShake($('reel')); setTimeout(function () { done(st.children[WI].getBoundingClientRect()); }, 1300);
      })(t0);
    });
  });
}

/* 게임 3. 카드 셔플 */
var PAD = { x0: 228, y0: 150, x1: 1310, y1: 676 };
function cardRun(list, w) {
  var deck = $('deck'), K = Math.min(list.length, 10);
  var cand = shuffle(list.filter(function (e) { return e !== w; })).slice(0, K - 1); cand.push(w); cand = shuffle(cand);
  deck.innerHTML = '';
  var H = innerHeight, cw = H * .17, ch = H * .238, a = map(PAD.x0, PAD.y0), b = map(PAD.x1, PAD.y1), cx = (a[0] + b[0]) / 2, cy = (a[1] + b[1]) / 2;
  var cards = cand.map(function (e, i) {
    var el = document.createElement('div'); el.className = 'cd';
    el.innerHTML = '<div class="in"><div class="fa"><i></i><b></b></div><div class="ba"><i class="s1"></i><i class="s2"></i><i class="sy"></i></div></div>';
    el.querySelector('i').style.backgroundImage = 'url("' + e.img + '")'; el.querySelector('.fa b').textContent = e.dog;
    deck.appendChild(el); return { e: e, el: el, x: cx, y: b[1] + ch, r: 0, s: 1, z: 0 };
  });
  function set(c, ms, ease) { c.el.style.transition = 'transform ' + ms + 'ms ' + (ease || 'cubic-bezier(.2,.8,.2,1)'); c.el.style.transform = 'translate3d(' + (c.x - cw / 2) + 'px,' + (c.y - ch / 2) + 'px,' + (c.z || 0) + 'px) rotate(' + c.r + 'deg) scale(' + c.s + ')'; }
  cards.forEach(function (c) { set(c, 0); });
  // 펼칠 자리 (1~2줄)
  var rows = K > 5 ? 2 : 1, per = Math.ceil(K / rows), gx = Math.min(cw * 1.28, (b[0] - a[0] - cw) / Math.max(1, per - 1)), gy = ch * 1.13;
  function grid(i) { var r = Math.floor(i / per), n = r === rows - 1 ? K - per * (rows - 1) : per, c = i - r * per; return [cx + (c - (n - 1) / 2) * gx, cy + (r - (rows - 1) / 2) * gy]; }
  return scene('cards', true).then(function () {
    cap('TODAY’S CANDIDATES');
    cards.forEach(function (c, i) { setTimeout(function () { var p = grid(i); c.x = p[0]; c.y = p[1]; c.r = (Math.random() - .5) * 4; set(c, 700); swish(.08); }, i * 110); });
    return sleep(K * 110 + 2000);
  }).then(function () {
    cap('');
    cards.forEach(function (c, i) { setTimeout(function () { c.el.classList.add('down'); swish(.05); }, i * 70); });
    return sleep(K * 70 + 900);
  }).then(function () {
    cards.forEach(function (c, i) { c.x = cx + (i - K / 2) * .6; c.y = cy - i * .6; c.r = (Math.random() - .5) * 3; c.el.style.zIndex = i; set(c, 650); });
    return sleep(800);
  }).then(function () {
    cap('SHUFFLING');
    var round = 0;
    return new Promise(function (done) {
      (function sh() {
        if (round++ >= 4) return done();
        cards.forEach(function (c, i) { var left = rnd(2) === 0; c.x = cx + (left ? -1 : 1) * cw * .72 + (Math.random() - .5) * 8; c.y = cy + (Math.random() - .5) * 10; c.r = (left ? -1 : 1) * (3 + Math.random() * 4); set(c, 260, 'ease-out'); });
        swish(.12);
        setTimeout(function () {
          var order = shuffle(cards); order.forEach(function (c, i) { c.el.style.zIndex = i; c.x = cx + (Math.random() - .5) * 6; c.y = cy - i * .6; c.r = (Math.random() - .5) * 3; set(c, 300, 'ease-in-out'); setTimeout(function () { tock(.025); }, 20 * i); });
          setTimeout(sh, 380);
        }, 300);
      })();
    });
  }).then(function () {
    var order = shuffle(cards), n = K, span = Math.min((b[0] - a[0]) - cw * 2.2, n * cw * 1.0), arc = n > 6 ? 12 : 6;
    order.forEach(function (c, i) {
      var t = n === 1 ? 0 : i / (n - 1) - .5; c.el.style.zIndex = i;
      c.x = cx + t * span; c.y = cy + Math.abs(t) * t * 0 + (t * t) * ch * .35; c.r = t * arc; c.s = 1; set(c, 800);
    });
    cards = order; swish(.1);
    return sleep(1300);
  }).then(function () {
    cap('AND THE LUCKY ONE IS');
    var hops = [], t = 70; while (t < 640) { hops.push(t); t *= 1.12; }
    var prev = null, wc = cards.filter(function (c) { return c.e === w; })[0];
    return new Promise(function (done) {
      var i = 0;
      (function hop() {
        var last = i === hops.length - 1, c;
        if (last) c = wc; else { do { c = cards[rnd(cards.length)]; } while (cards.length > 2 && (c === prev || (i === hops.length - 2 && c === wc))); }
        if (prev) { prev.y += ch * .12; prev.el.classList.remove('glow'); set(prev, 200); }
        c.y -= ch * .12; c.el.classList.add('glow'); set(c, 200); tock(.04 + .06 * i / hops.length); prev = c;
        if (!last) { setTimeout(hop, hops[i]); i++; return; }
        setTimeout(function () { done(wc); }, 700);
      })();
    });
  }).then(function (wc) {
    cards.forEach(function (c) { if (c !== wc) { c.y += ch * .4; c.el.style.opacity = '.35'; c.el.style.transition += ',opacity .6s'; set(c, 700); } });
    wc.el.style.zIndex = 99; wc.x = cx; wc.y = cy; wc.r = 0; wc.s = 1.7; wc.z = 60; set(wc, 900);
    return sleep(950).then(function () { wc.el.classList.remove('down'); swish(.12); return sleep(500); }).then(function () { boom(); fxRect(wc.el.querySelector('.fa').getBoundingClientRect(), .5); fxShake($('cards')); return sleep(1500); }).then(function () { return wc.el.querySelector('.fa').getBoundingClientRect(); });
  });
}

/* 게임 4. 유리 추첨기 (공 물리) */
var GL = { cx: 931, cy: 345, rx: 210, ry: 193, neckX: 933, neckY: 112 };
function ballSprite(e, r) {
  var s = Math.max(8, Math.ceil(r * 2 * DPR)), c = document.createElement('canvas'); c.width = c.height = s;
  var x = c.getContext('2d'), R = s / 2;
  x.save(); x.beginPath(); x.arc(R, R, R - .5, 0, 7); x.clip();
  if (e.im && e.im.complete && e.im.naturalWidth) { var iw = e.im.naturalWidth, ih = e.im.naturalHeight, m = Math.min(iw, ih); x.drawImage(e.im, (iw - m) / 2, (ih - m) / 2, m, m, 0, 0, s, s); } else { x.fillStyle = '#E8E2D6'; x.fillRect(0, 0, s, s); }
  var g = x.createRadialGradient(R * .7, R * .62, R * .1, R, R, R);
  g.addColorStop(0, 'rgba(255,250,240,.10)'); g.addColorStop(.55, 'rgba(0,0,0,0)'); g.addColorStop(.85, 'rgba(20,12,6,.35)'); g.addColorStop(1, 'rgba(10,6,3,.75)');
  x.fillStyle = g; x.fillRect(0, 0, s, s);
  var h = x.createRadialGradient(R * .62, R * .48, 0, R * .62, R * .48, R * .55);
  h.addColorStop(0, 'rgba(255,255,255,.65)'); h.addColorStop(.35, 'rgba(255,255,255,.18)'); h.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = h; x.fillRect(0, 0, s, s);
  var rl = x.createRadialGradient(R * 1.35, R * 1.45, R * .2, R * 1.2, R * 1.3, R * .9);
  rl.addColorStop(0, 'rgba(255,214,150,.28)'); rl.addColorStop(1, 'rgba(255,214,150,0)'); x.fillStyle = rl; x.fillRect(0, 0, s, s);
  x.restore();
  return c;
}
function globeRun(list, w) {
  var cv = $('gcv'), cx = cv.getContext('2d');
  cv.width = innerWidth * DPR; cv.height = innerHeight * DPR; cx.setTransform(DPR, 0, 0, DPR, 0, 0);
  var c0 = map(GL.cx, GL.cy), s = c0[2], X = c0[0], Y = c0[1], R = GL.rx * s, ky = GL.ry / GL.rx;
  var pick = list.length > 140 ? shuffle(list.filter(function (e) { return e !== w; })).slice(0, 139).concat([w]) : list.slice();
  var r = Math.max(R * .07, Math.min(R * .22, R * Math.sqrt(.34 / pick.length)));
  var balls = pick.map(function (e) { var a = Math.random() * Math.PI, d = Math.random() * (R - r); return { e: e, x: X + Math.cos(a) * d * .8, y: Y + Math.abs(Math.sin(a)) * d, vx: 0, vy: 0, ang: Math.random() * 6, spr: ballSprite(e, r) }; });
  var phase = 'rest', mixK = 0, outB = null, jetB = null, running = true, g = R * 3.4;
  // 목(출구) 위치: 배경 사진의 황동 목
  var nk0 = map(884, 92), nk1 = map(984, 158), NX = (nk0[0] + nk1[0]) / 2, NT = nk0[1], NB = nk1[1], NW = nk1[0] - nk0[0];
  function step(dt) {
    var n = balls.length, i, j, b, c;
    for (i = 0; i < n; i++) {
      b = balls[i]; if (b === outB) continue;
      if (b === jetB) { // 위쪽 출구로 빨려 올라가는 공: 공기 기둥에 실려 목 바로 아래로
        var tx = X, ty = Y - (R - r) * 1.0;
        b.vx += ((tx - b.x) * 60 - b.vx * 9) * dt; b.vy += ((ty - b.y) * 60 - b.vy * 9) * dt - R * 4 * dt;
        b.x += b.vx * dt; b.y += b.vy * dt; b.ang += b.vx / r * dt; continue;
      }
      b.vy += g * dt;
      if (phase === 'mix') {
        // 바닥 송풍구: 아래쪽 공을 하나씩 튀어 올림 (실제 에어 추첨기처럼)
        if (b.y > Y + R * .3 && Math.random() < 7 * dt * mixK) { b.vy = -R * (2.3 + Math.random() * 1.7); b.vx = (Math.random() - .5) * R * 2.6 + (X - b.x) * .8; }
        b.vx += (Math.random() - .5) * g * 2 * mixK * dt;
      }
      b.x += b.vx * dt; b.y += b.vy * dt; b.vx *= .998; b.ang += b.vx / r * dt;
    }
    for (i = 0; i < n; i++) {
      b = balls[i]; if (b === outB) continue;
      for (j = i + 1; j < n; j++) {
        c = balls[j]; if (c === outB) continue;
        var dx = c.x - b.x, dy = c.y - b.y, d2 = dx * dx + dy * dy, rr = 2 * r;
        if (d2 >= rr * rr || d2 === 0) continue;
        var d = Math.sqrt(d2), nx = dx / d, ny = dy / d, ov = (rr - d) / 2, wa = b === jetB ? .15 : c === jetB ? 1.85 : 1, wc = 2 - wa;
        b.x -= nx * ov * wa; b.y -= ny * ov * wa; c.x += nx * ov * wc; c.y += ny * ov * wc;
        var rv = (c.vx - b.vx) * nx + (c.vy - b.vy) * ny;
        if (rv < 0) { var im = -rv * .9; b.vx -= im * nx * wa; b.vy -= im * ny * wa; c.vx += im * nx * wc; c.vy += im * ny * wc; }
      }
      var ex = b.x - X, ey = b.y - Y, ed = Math.sqrt(ex * ex + ey * ey), lim = R - r;
      if (ed > lim) { var ux = ex / ed, uy = ey / ed; b.x = X + ux * lim; b.y = Y + uy * lim; var vn = b.vx * ux + b.vy * uy; if (vn > 0) { b.vx -= 1.75 * vn * ux; b.vy -= 1.75 * vn * uy; } b.vx *= .98; b.vy *= .98; }
    }
  }
  for (var k = 0; k < 240; k++) step(1 / 120);
  var gp = map(700, 120), gg = $('gGlass');
  gg.style.left = gp[0] + 'px'; gg.style.top = gp[1] + 'px'; gg.style.width = 462 * s + 'px'; gg.style.height = 440 * s + 'px';
  function render() {
    cx.clearRect(0, 0, innerWidth, innerHeight);
    if (false) {
      var ag = cx.createLinearGradient(0, Y + R * ky, 0, NB), aw = Math.min(NW * .9, r * 2.2);
      ag.addColorStop(0, 'rgba(255,240,215,0)'); ag.addColorStop(.6, 'rgba(255,240,215,.10)'); ag.addColorStop(1, 'rgba(255,240,215,.22)');
      cx.fillStyle = ag; cx.fillRect(X - aw / 2, NB, aw, Y + R * ky - NB);
    }
    var sorted = balls.slice().sort(function (a, b) { return a.y - b.y; });
    sorted.forEach(function (b) { if (b === outB) return; drawB(b, b.x, Y + (b.y - Y) * ky); });
    if (outB && outB.mode !== 'float') { // 목 안에서는 황동에 가려 보이지 않음
      cx.save(); cx.beginPath(); cx.rect(0, 0, innerWidth, innerHeight); cx.rect(nk0[0] - 2, NT, NW + 4, NB - NT); cx.clip('evenodd');
      drawB(outB, outB.px, outB.py, 1); cx.restore();
    } else if (outB) {
      var hr = r * outB.k * 2.6, hg = cx.createRadialGradient(outB.px, outB.py, r * outB.k * .8, outB.px, outB.py, hr);
      hg.addColorStop(0, 'rgba(255,232,190,' + (.55 * outB.glow) + ')'); hg.addColorStop(1, 'rgba(255,232,190,0)');
      cx.fillStyle = hg; cx.beginPath(); cx.arc(outB.px, outB.py, hr, 0, 7); cx.fill();
      drawB(outB, outB.px, outB.py, outB.k);
    }
  }
  function drawB(b, x, y, k) { var rr = r * (k || 1); cx.save(); cx.translate(x, y); cx.rotate(b.ang); cx.drawImage(b === outB && b.big ? b.big : b.spr, -rr, -rr, rr * 2, rr * 2); cx.restore(); }
  var last = performance.now();
  (function loop(now) {
    if (!running) return;
    var dt = Math.min(.033, (now - last) / 1000); last = now;
    step(dt / 2); step(dt / 2);
    if (jetB && !outB) { var sy2 = Y + (jetB.y - Y) * ky; if (Math.abs(jetB.x - X) < r * .5 && sy2 < Y - (R - r * 1.6) * ky || now - jetB.tj > 2600) { // 목 입구 도착 → 빨려 들어감
      outB = jetB; jetB = null; outB.mode = 'tube'; outB.sx = outB.x; outB.sy = sy2; outB.px = outB.sx; outB.py = outB.sy; outB.t1 = now; swish(.14); } }
    if (outB && outB.mode === 'tube') { // 목을 지나 위로 튀어나옴
      var q = Math.min(1, (now - outB.t1) / 520), eq = q * q;
      outB.px = outB.sx + (NX - outB.sx) * Math.min(1, q * 2); outB.py = outB.sy + (NT - r * 1.2 - outB.sy) * eq; outB.ang += .3;
      if (q >= 1) { outB.mode = 'pop'; outB.t2 = now; var hh = Math.max(r * .2, Math.min(R * .14, outB.py - r * 1.25)); outB.vy0 = -Math.sqrt(2 * R * 5.2 * hh); outB.py0 = outB.py; fxBurst(NX, NT, r * 1.6, 26); tock(.14); chime(); }
    } else if (outB && outB.mode === 'pop') { // 공중으로 솟았다가 멈칫
      var tq = (now - outB.t2) / 1000, gp2 = R * 5.2, top = outB.vy0 * tq + gp2 * tq * tq / 2;
      if (tq > -outB.vy0 / gp2) { outB.mode = 'float'; outB.sx = outB.px; outB.sy = outB.py; outB.t0 = now; outB.a0 = outB.ang % (Math.PI * 2); outB.k = 1; outB.glow = 0; }
      else { outB.py = outB.py0 + top; outB.ang += .12; }
    }
    if (outB && outB.mode === 'float') { // 당첨 공: 앞으로 내려와 멈춘 뒤, 빛을 내며 다가옴
      var p = Math.min(1, (now - outB.t0) / 1900), e = p < .5 ? 2 * p * p : 1 - Math.pow(-2 * p + 2, 2) / 2, ty = Y - R * .42;
      outB.px = outB.sx + (X - outB.sx) * e; outB.py = outB.sy + (ty - outB.sy) * e - Math.sin(e * Math.PI) * R * .25;
      outB.ang = outB.a0 * (1 - e) + Math.sin(now / 700) * .06 * e;
      var z = outB.tz ? Math.min(1, (now - outB.tz) / 1000) : 0, ez = 1 - Math.pow(1 - z, 3);
      outB.k = 1 + ez * (Math.min(R * .5, innerHeight * .16) / r - 1); outB.glow = Math.min(1, p * 1.5); }
    render(); requestAnimationFrame(loop);
  })(last);
  var wb = balls.filter(function (b) { return b.e === w; })[0];
  return scene('globe', true).then(function () { return sleep(500); }).then(function () {
    cap('MIXING'); phase = 'mix'; whoosh(6.4);
    var t0 = performance.now(); (function ramp() { mixK = Math.min(1, (performance.now() - t0) / 1200); if (mixK < 1) requestAnimationFrame(ramp); })();
    return sleep(4600);
  }).then(function () {
    // 섞이는 도중 공 하나가 위쪽 출구로 빨려 올라감 (나오기 전까지는 표시 없음)
    wb.big = ballSprite(wb.e, Math.min(R * .5, innerHeight * .16));
    jetB = wb; wb.tj = performance.now();
    return new Promise(function (res) { (function w8() { if ((outB && outB.mode !== 'tube') || !running) return res(); requestAnimationFrame(w8); })(); });
  }).then(function () {
    phase = 'rest'; mixK = 0; cap('LUCKY!');
    return new Promise(function (res) { (function w8() { if ((outB && outB.mode === 'float') || !running) return res(); requestAnimationFrame(w8); })(); });
  }).then(function () {
    cap('AND THE LUCKY ONE IS'); return sleep(1900);
  }).then(function () {
    chime(); wb.tz = performance.now(); return sleep(1100);
  }).then(function () {
    var rr = r * wb.k; boom(); fxBurst(wb.px, wb.py, rr * 1.1); fxShake($('globe')); return sleep(800);
  }).then(function () {
    running = false; var rr = r * wb.k;
    return { left: wb.px - rr, top: wb.py - rr, width: rr * 2, height: rr * 2 };
  });
}


/* 게임 5. 핀볼 (황동 핀 보드, 가운데 행운의 칸) */
var padImg = new Image(); padImg.src = 'bg-table.jpg';
var starImg = new Image(); starImg.src = 'star-y.png';
function pinRun(list, w) {
  var cv = $('pcv'), X = cv.getContext('2d'), Wd = innerWidth, Ht = innerHeight;
  cv.style.transition = 'none'; cv.style.transform = '';
  cv.width = Wd * DPR; cv.height = Ht * DPR; X.setTransform(DPR, 0, 0, DPR, 0, 0);
  var bh = Ht * .86, bw = bh * .6, bx = (Wd - bw) / 2 - Wd * .02, by = Ht * .07, fr = bw * .045;
  var others = shuffle(list.filter(function (e) { return e !== w; })).slice(0, 29), n = others.length + 1;
  var r = bw * (n <= 8 ? .05 : n <= 16 ? .045 : .04);
  // 보드 안쪽 좌표 (0,0 = 안쪽 왼쪽 위)
  var iw = bw - fr * 2, ih = bh - fr * 2, ox = bx + fr, oy = by + fr;
  var pegs = [], pr = iw * .011, sx = Math.max(iw * .118, r * 3.1), need = (2 * r + 2 * pr) * 1.3, sy = Math.max(iw * .1, Math.sqrt(Math.max(0, need * need - sx * sx / 4)));
  for (var row = 0, y = ih * .2; y < ih * .7; row++, y += sy) {
    for (var x = (row % 2 ? sx / 2 : sx) ; x < iw - sx * .4; x += sx) if (x > r * 2.6 && x < iw - r * 2.6) pegs.push({ x: x, y: y, r: pr });
  }
  var bumpers = [{ x: iw * .25, y: ih * .13, r: iw * .045, b: 1 }, { x: iw * .75, y: ih * .13, r: iw * .045, b: 1 }];
  var pw = Math.max(r * 2.9, iw * .17), pcx = iw / 2, pTop = ih * .8, floor = ih - r * .15;
  // 칸막이(선분)
  var segs = [], dv = [pcx - pw / 2, pcx + pw / 2];
  [iw * .14, iw * .28, iw * .72, iw * .86].forEach(function (x) { dv.push(x); });
  dv.forEach(function (x) { segs.push({ x1: x, y1: pTop + (Math.abs(x - pcx) < pw ? 0 : ih * .04), x2: x, y2: ih, t: iw * .008 }); });
  // 가운데 칸 지붕(^): 당첨 공만 통과
  var roof = [{ x1: pcx - pw / 2 - r * .3, y1: pTop, x2: pcx, y2: pTop - pw * .32, t: iw * .009, roof: 1 }, { x1: pcx, y1: pTop - pw * .32, x2: pcx + pw / 2 + r * .3, y2: pTop, t: iw * .009, roof: 1 }];
  segs = segs.concat(roof);
  // 위쪽 모서리 경사
  segs.push({ x1: 0, y1: ih * .05, x2: iw * .12, y2: 0, t: 2 }, { x1: iw, y1: ih * .05, x2: iw * .88, y2: 0, t: 2 });
  var queue = others.slice(), wi = queue.length;   // 마지막 공이 문을 두드리면, 그다음 공(당첨)이 열린 문으로
  queue.splice(wi, 0, w);
  var trigE = wi > 0 ? queue[wi - 1] : null, trig = null, opened = 0, tapped = null, misses = [];   // 바로 앞 공이 문을 두드림
  var balls = [], gateOpen = 0, gateT = 0, gatePassed = false, gateSnd = false, wb = null, t0 = 0, done = null, settleT = 0, lastTock = 0;
  var ts = 1, focus = 0, slowSnd = false, landed = 0, landFx = false;
  var g = ih * 1.25, running = true;
  // 정적 레이어
  var st = document.createElement('canvas'); st.width = Wd * DPR; st.height = Ht * DPR; var S = st.getContext('2d'); S.setTransform(DPR, 0, 0, DPR, 0, 0);
  function rr(c, x, y, w2, h2, k) { c.beginPath(); c.moveTo(x + k, y); c.arcTo(x + w2, y, x + w2, y + h2, k); c.arcTo(x + w2, y + h2, x, y + h2, k); c.arcTo(x, y + h2, x, y, k); c.arcTo(x, y, x + w2, y, k); c.closePath(); }
  function brass(c, x, y, rad) {
    var gr = c.createRadialGradient(x - rad * .35, y - rad * .4, rad * .1, x, y, rad);
    gr.addColorStop(0, '#FBEFCF'); gr.addColorStop(.35, '#D6B57A'); gr.addColorStop(.8, '#8C6A3A'); gr.addColorStop(1, '#4E3A20');
    c.fillStyle = gr; c.beginPath(); c.arc(x, y, rad, 0, 7); c.fill();
  }
  function drawStatic() {
    S.save(); S.shadowColor = 'rgba(0,0,0,.65)'; S.shadowBlur = Ht * .05; S.shadowOffsetY = Ht * .02;
    var wd = S.createLinearGradient(bx, by, bx + bw, by + bh); wd.addColorStop(0, '#3A2A1E'); wd.addColorStop(.5, '#231811'); wd.addColorStop(1, '#140D09');
    S.fillStyle = wd; rr(S, bx, by, bw, bh, fr * .7); S.fill(); S.restore();
    // 황동 테
    S.strokeStyle = 'rgba(214,181,122,.85)'; S.lineWidth = Math.max(1, fr * .08); rr(S, ox - fr * .25, oy - fr * .25, iw + fr * .5, ih + fr * .5, fr * .35); S.stroke();
    // 가죽 판
    S.save(); rr(S, ox, oy, iw, ih, fr * .25); S.clip();
    if (padImg.complete && padImg.naturalWidth) { var k = padImg.naturalWidth / 1536; S.drawImage(padImg, 420 * k, 230 * k, 700 * k, 380 * k, ox - ih * .3, oy, iw + ih * .6, ih); }
    else { S.fillStyle = '#6B5F52'; S.fillRect(ox, oy, iw, ih); }
    S.fillStyle = 'rgba(30,22,16,.28)'; S.fillRect(ox, oy, iw, ih);
    var vg = S.createRadialGradient(ox + iw / 2, oy + ih * .35, ih * .1, ox + iw / 2, oy + ih * .5, ih * .75); vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, 'rgba(0,0,0,.55)');
    S.fillStyle = vg; S.fillRect(ox, oy, iw, ih);
    // 행운의 칸 바닥 빛
    var lg = S.createRadialGradient(ox + pcx, oy + ih * .93, 0, ox + pcx, oy + ih * .93, pw * .9); lg.addColorStop(0, 'rgba(255,220,150,.38)'); lg.addColorStop(1, 'rgba(255,220,150,0)');
    S.fillStyle = lg; S.fillRect(ox + pcx - pw, oy + pTop, pw * 2, ih - pTop);
    S.restore();
    S.font = '500 ' + (iw * .03) + 'px Cormorant, serif'; S.textAlign = 'center'; S.fillStyle = 'rgba(232,217,184,.85)';
    if (S.letterSpacing !== undefined) S.letterSpacing = (iw * .012) + 'px';
    S.fillText('LUCKY', ox + pcx, oy + ih * .975);
    S.fillStyle = 'rgba(232,217,184,.45)'; S.font = '500 ' + (iw * .022) + 'px Cormorant, serif';
    S.fillText('VIVALDI PARK · SONO PET', ox + iw / 2, oy + ih * .045);
    if (starImg.complete) S.drawImage(starImg, ox + pcx - iw * .03, oy + ih * .87, iw * .06, iw * .06);
    // 핀·범퍼·칸막이
    pegs.forEach(function (p) { S.fillStyle = 'rgba(0,0,0,.45)'; S.beginPath(); S.arc(ox + p.x + p.r * .4, oy + p.y + p.r * .7, p.r * 1.05, 0, 7); S.fill(); brass(S, ox + p.x, oy + p.y, p.r); });
    bumpers.forEach(function (b) { S.fillStyle = 'rgba(0,0,0,.45)'; S.beginPath(); S.arc(ox + b.x + 3, oy + b.y + 6, b.r, 0, 7); S.fill(); brass(S, ox + b.x, oy + b.y, b.r); S.fillStyle = 'rgba(40,30,20,.55)'; S.beginPath(); S.arc(ox + b.x, oy + b.y, b.r * .55, 0, 7); S.fill(); if (starImg.complete) S.drawImage(starImg, ox + b.x - b.r * .45, oy + b.y - b.r * .45, b.r * .9, b.r * .9); });
    segs.forEach(function (s) { if (s.roof) return; S.strokeStyle = '#B8935A'; S.lineCap = 'round'; S.lineWidth = s.t * 2; S.beginPath(); S.moveTo(ox + s.x1, oy + s.y1); S.lineTo(ox + s.x2, oy + s.y2); S.stroke(); });
  }
  function hitCircle(b, c, bounce) {
    var dx = b.x - c.x, dy = b.y - c.y, d2 = dx * dx + dy * dy, R = r + c.r;
    if (d2 >= R * R || d2 === 0) return false;
    var d = Math.sqrt(d2), nx = dx / d, ny = dy / d; b.x = c.x + nx * R; b.y = c.y + ny * R;
    var vn = b.vx * nx + b.vy * ny; if (vn < 0) { var e = 1 + bounce; b.vx -= e * vn * nx; b.vy -= e * vn * ny; b.vx += (Math.random() - .5) * iw * .06; }
    return true;
  }
  function hitSeg(b, s) {
    var ax = s.x2 - s.x1, ay = s.y2 - s.y1, L = ax * ax + ay * ay, t = L ? ((b.x - s.x1) * ax + (b.y - s.y1) * ay) / L : 0; t = Math.max(0, Math.min(1, t));
    return hitCircle(b, { x: s.x1 + ax * t, y: s.y1 + ay * t, r: s.t }, .35);
  }
  function step(dt, now) {
    for (var i = 0; i < balls.length; i++) {
      var b = balls[i];
      b.vy += g * dt;
      if (b === trig && !opened && b.y > ih * .18) { b.vx += (pcx - b.x) * 16 * dt; b.vx *= 1 - 2.5 * dt; }   // 문 꼭대기로
      if (opened && !gatePassed && b !== wb && b.y > pTop - pw * .55 && b.y < pTop + r && Math.abs(b.x - pcx) < pw * .5 + r) b.vx += (b.x >= pcx ? 1 : -1) * iw * 6 * dt;   // 열린 문 앞에서 다른 공은 튕겨 나감
      if (b !== wb && !b.miss && now - b.t0 > 600 && b.y > pTop + r * .5 && Math.abs(b.x - pcx) > pw / 2 && Math.abs(b.vy) < ih * .06) { b.miss = now; misses.push({ x: b.x, y: b.y - r * 1.1, t: now }); }
      if (b === wb) {
        var age = (now - b.t0) / 1000;
        if (b.y > ih * .42) { b.vx += (pcx - b.x) * 9 * dt; b.vx *= 1 - 1.2 * dt; }
        if (opened && b.y > ih * .3) { b.vx += (pcx - b.x) * 14 * dt; b.vx *= 1 - 2 * dt; }
        if (age > 6) { b.vx += (pcx - b.x) * 30 * dt; b.vx *= 1 - 3 * dt; }
        if (!landed && b.y > pTop && b.y >= floor - r - 1 && Math.abs(b.x - pcx) < pw / 2) landed = now;
      }
      b.x += b.vx * dt; b.y += b.vy * dt; b.ang += b.vx / r * dt;
      var hit = false;
      pegs.forEach(function (p) { if (hitCircle(b, p, .55)) hit = true; });
      bumpers.forEach(function (p) { if (hitCircle(b, p, 1.05)) { hit = true; if (now - lastTock > 90) { chime(); lastTock = now; } } });
      segs.forEach(function (s) {
        if (!s.roof) return hitSeg(b, s);
        if (opened && b === wb) return;
        if (hitSeg(b, s) && !opened && !tapped && (b === trig || b === wb)) tapped = b;
      });
      if (b.x < r) { b.x = r; b.vx = Math.abs(b.vx) * .5; } if (b.x > iw - r) { b.x = iw - r; b.vx = -Math.abs(b.vx) * .5; }
      if (b.y > floor - r) { b.y = floor - r; if (b.vy > 0) b.vy *= -.25; b.vx *= .9; }
      if (b.y < r) { b.y = r; b.vy = Math.abs(b.vy); }
      var sp = Math.abs(b.vx) + Math.abs(b.vy);
      if (b.y < pTop - r * 2 && sp < ih * .06) { b.still = (b.still || 0) + dt; if (b.still > .5) { b.vx = (b.x < iw / 2 ? 1 : -1) * iw * (.4 + Math.random() * .4); b.vy = -ih * .15; b.still = 0; } } else b.still = 0;
      if (hit && now - lastTock > 45 && Math.abs(b.vy) > ih * .05) { tock(.025); lastTock = now; }
    }
    for (i = 0; i < balls.length; i++) for (var k2 = i + 1; k2 < balls.length; k2++) {
      var a = balls[i], c = balls[k2], dx = c.x - a.x, dy = c.y - a.y, d2 = dx * dx + dy * dy, R2 = 2 * r;
      if (d2 >= R2 * R2 || d2 === 0) continue;
      var d = Math.sqrt(d2), nx = dx / d, ny = dy / d, ov = (R2 - d) / 2;
      var wa = a === wb ? .1 : 1, wc = c === wb ? .1 : 1;   // 당첨 공은 덜 밀림
      a.x -= nx * ov * wa; a.y -= ny * ov * wa; c.x += nx * ov * wc; c.y += ny * ov * wc;
      var rv = (c.vx - a.vx) * nx + (c.vy - a.vy) * ny; if (rv < 0) { var im = -rv * .8; a.vx -= im * nx * wa; a.vy -= im * ny * wa; c.vx += im * nx * wc; c.vy += im * ny * wc; }
    }
  }
  function render(now) {
    X.clearRect(0, 0, Wd, Ht); X.drawImage(st, 0, 0, Wd, Ht);
    // 행운의 칸: 당첨 공이 들어오면 불이 들어옴
    if (landed) {
      var la = (now - landed) / 1000, pul = la < 1.6 ? .55 + .45 * Math.sin(la * 22) : .7;
      var pg = X.createLinearGradient(0, oy + pTop, 0, oy + ih); pg.addColorStop(0, 'rgba(255,214,140,0)'); pg.addColorStop(1, 'rgba(255,214,140,' + (.42 * pul) + ')');
      X.fillStyle = pg; X.fillRect(ox + pcx - pw / 2, oy + pTop - pw * .3, pw, ih - pTop + pw * .3);
      X.save(); X.strokeStyle = 'rgba(255,226,170,' + (.9 * pul) + ')'; X.shadowColor = 'rgba(255,200,110,.9)'; X.shadowBlur = r * 1.2; X.lineCap = 'round'; X.lineWidth = segs[0].t * 2.2;
      [segs[0], segs[1]].forEach(function (sg) { X.beginPath(); X.moveTo(ox + sg.x1, oy + sg.y1); X.lineTo(ox + sg.x2, oy + sg.y2); X.stroke(); });
      X.restore();
    }
    // 지붕 = 경첩 달린 문 두 짝: 당첨 공이 오면 바깥쪽 경첩을 축으로 위로 열리고, 지나가면 닫힘
    var ge = gateOpen < .5 ? 2 * gateOpen * gateOpen : 1 - Math.pow(-2 * gateOpen + 2, 2) / 2;
    [[roof[0].x1, roof[0].y1, -1.45], [roof[1].x2, roof[1].y2, -1.69]].forEach(function (h) {
      var tx = roof[0].x2 - h[0], ty = roof[0].y2 - h[1], L = Math.sqrt(tx * tx + ty * ty), a0 = Math.atan2(ty, tx), a = a0 + (h[2] - a0) * ge;
      X.save(); X.strokeStyle = landed ? '#F1DDAE' : '#D6B57A'; X.lineCap = 'round'; X.lineWidth = roof[0].t * 2; X.shadowColor = 'rgba(0,0,0,.5)'; X.shadowBlur = r * .3; X.shadowOffsetY = r * .1;
      X.beginPath(); X.moveTo(ox + h[0], oy + h[1]); X.lineTo(ox + h[0] + Math.cos(a) * L, oy + h[1] + Math.sin(a) * L); X.stroke(); X.restore();
      brass(X, ox + h[0], oy + h[1], roof[0].t * 1.7);
    });
    balls.forEach(function (b) {
      if (b === wb && done) { var gl = X.createRadialGradient(ox + b.x, oy + b.y, r * .8, ox + b.x, oy + b.y, r * 3); gl.addColorStop(0, 'rgba(255,232,190,.6)'); gl.addColorStop(1, 'rgba(255,232,190,0)'); X.fillStyle = gl; X.beginPath(); X.arc(ox + b.x, oy + b.y, r * 3, 0, 7); X.fill(); }
      X.save(); X.translate(ox + b.x, oy + b.y); X.rotate(b.ang); X.drawImage(b.spr, -r, -r, r * 2, r * 2); X.restore();
    });
    // 문 양옆 램프: 열리면 켜짐
    [segs[0], segs[1]].forEach(function (sg) {
      var lx2 = ox + sg.x1, ly2 = oy + sg.y1, on = opened && !gateT ? .6 + .4 * Math.sin((now - opened) / 70) : landed ? 1 : 0;
      if (on > 0) { var lg2 = X.createRadialGradient(lx2, ly2, 0, lx2, ly2, r * 1.6); lg2.addColorStop(0, 'rgba(255,220,140,' + (.8 * on) + ')'); lg2.addColorStop(1, 'rgba(255,220,140,0)'); X.fillStyle = lg2; X.beginPath(); X.arc(lx2, ly2, r * 1.6, 0, 7); X.fill(); }
      brass(X, lx2, ly2, segs[0].t * 2.1);
    });
    // 꽝
    misses = misses.filter(function (m) { return now - m.t < 1300; });
    if (misses.length) {
      X.save(); X.textAlign = 'center'; X.font = '800 ' + Math.round(r * 1.05) + 'px ' + getComputedStyle(document.body).getPropertyValue('--ko') ;
      misses.forEach(function (m) { var a = (now - m.t) / 1300; X.globalAlpha = a < .15 ? a / .15 : 1 - Math.pow((a - .15) / .85, 2); X.lineWidth = r * .22; X.strokeStyle = 'rgba(20,14,10,.85)'; X.fillStyle = '#E8D9B8'; var yy = oy + m.y - a * r * 1.6; X.strokeText('꽝', ox + m.x, yy); X.fillText('꽝', ox + m.x, yy); });
      X.restore();
    }
    // 슬로모션 순간: 당첨 공 주변만 밝게
    if (focus > .01 && wb) {
      var fxp = ox + wb.x, fyp = oy + wb.y, vg2 = X.createRadialGradient(fxp, fyp, r * 2.2, fxp, fyp, r * 9);
      vg2.addColorStop(0, 'rgba(8,6,4,0)'); vg2.addColorStop(1, 'rgba(8,6,4,' + (.62 * focus) + ')');
      X.fillStyle = vg2; X.fillRect(bx, by, bw, bh);
      var hl = X.createRadialGradient(fxp, fyp, r * .9, fxp, fyp, r * 2.4); hl.addColorStop(0, 'rgba(255,232,190,' + (.35 * focus) + ')'); hl.addColorStop(1, 'rgba(255,232,190,0)');
      X.fillStyle = hl; X.beginPath(); X.arc(fxp, fyp, r * 2.4, 0, 7); X.fill();
      X.save(); X.translate(fxp, fyp); X.rotate(wb.ang); X.drawImage(wb.spr, -r, -r, r * 2, r * 2); X.restore();
    }
    // 유리 반사
    var gs = X.createLinearGradient(ox, oy, ox + iw, oy + ih); gs.addColorStop(0, 'rgba(255,255,255,.07)'); gs.addColorStop(.3, 'rgba(255,255,255,0)'); gs.addColorStop(.62, 'rgba(255,255,255,0)'); gs.addColorStop(.68, 'rgba(255,255,255,.05)'); gs.addColorStop(.74, 'rgba(255,255,255,0)');
    X.fillStyle = gs; X.fillRect(ox, oy, iw, ih);
  }
  var resolveFn;
  var finished = new Promise(function (res) { resolveFn = res; });
  var last = 0, rel = 0;
  function loop(now) {
    if (!running) return;
    var dt = Math.min(.03, (now - (last || now)) / 1000); last = now;
    var holdW = queue[0] === w && trigE && !(opened && now - opened > 700) && !(trig && (trig.miss || now - trig.t0 > 9000));
    if (t0 && queue.length && !holdW && now - rel > 130) {
      rel = now; var e = queue.shift();
      var b = { e: e, x: iw * (.35 + Math.random() * .3), y: r * 1.2, vx: (Math.random() - .5) * iw * .9, vy: ih * .05, ang: Math.random() * 6, spr: ballSprite(e, r), t0: now };
      balls.push(b); if (e === w) wb = b; if (e === trigE) trig = b; swish(.03);
    }
    // 슬로모션: 당첨 공이 행운의 칸 위에 오면 시간이 느려짐
    // 들어가기 전엔 아무 표시 없음. 칸에 들어간 뒤에만 그 공을 비춤
    focus += ((landed ? 1 : 0) - focus) * Math.min(1, dt * 3);
    for (var s = 0; s < 3; s++) step(dt * ts / 3, now);
    // 문: 다가오면 열리고, 지나가면 '딸깍' 닫힘
    if (wb) {
      if (opened && wb.y > pTop + r * 1.4 && Math.abs(wb.x - pcx) < pw / 2) gatePassed = true;
      var gt = opened && !gatePassed ? 1 : 0;
      gateOpen += (gt - gateOpen) * Math.min(1, dt * (gt ? 16 : 5));
      if (gatePassed && gateOpen < .03 && !gateT) { gateT = now; gateOpen = 0; tock(.12); }
    }
    if (tapped && !opened) { // '딩' → 문 열림
      opened = now; var kx = ox + pcx, ky2 = oy + pTop - pw * .32;
      bell(1760, 0, .12); bell(2637, .06, .06); fxBurst(kx, ky2, r * 1.3, 16); cap('OPEN');
      if (tapped !== wb) { tapped.vx = (tapped.x >= pcx ? 1 : -1) * iw * (.7 + Math.random() * .3); tapped.vy = -ih * .32; }
      else { tapped.vy = -ih * .22; }
    }
    if (landed && !landFx) {
      landFx = true; var lx = ox + wb.x, ly = oy + wb.y;
      fxBurst(lx, ly, r * 2.4); fxShake($('pinb')); boom(); bell(1318.5, 0, .1); bell(1568, .1, .08); cap('LUCKY!');
    }
    if (wb && !done && wb.y > pTop + r && Math.abs(wb.x - pcx) < pw / 2 && Math.abs(wb.vy) < ih * .08 && wb.y > floor - r * 1.6) {
      settleT += dt; if (settleT > .25) { done = now; resolveFn(); }
    }
    render(now); requestAnimationFrame(loop);
  }
  var startDraw = function () { drawStatic(); requestAnimationFrame(loop); };
  if (padImg.complete) startDraw(); else { padImg.onload = startDraw; setTimeout(function () { if (!last) startDraw(); }, 800); }
  return scene('pinb', true).then(function () {
    cap('DROP'); t0 = performance.now(); rel = 0;
    return Promise.race([finished, sleep(20000)]);
  }).then(function () {
    if (!landFx) { landFx = true; fxBurst(ox + wb.x, oy + wb.y, r * 2.4); boom(); cap('LUCKY!'); }
    return sleep(700);
  }).then(function () {
    // 카메라가 행운의 칸으로 다가감
    var Z = Math.min(2.6, Ht * .2 / r), px = ox + wb.x, py = oy + wb.y;
    cv.style.transformOrigin = px + 'px ' + py + 'px'; cv.style.transition = 'transform 1.3s cubic-bezier(.4,0,.2,1)'; cv.style.transform = 'scale(' + Z + ')';
    swish(.08);
    return sleep(1400).then(function () { running = false; return { left: px - r * Z, top: py - r * Z, width: r * 2 * Z, height: r * 2 * Z }; });
  });
}


/* 게임 7. 빠칭코(잭팟): 릴 3개, 셋 다 당첨견에 멈춤 */
var BULB = null;
function bulbs(mode) {
  var box = $('bulbs');
  if (!box.children.length) {
    var W = box.clientWidth, H = box.clientHeight, per = 2 * (W + H), n = Math.round(per / (innerHeight * .035)), html = '';
    for (var i = 0; i < n; i++) { var d = i / n * per, x, y; if (d < W) { x = d; y = 0; } else if (d < W + H) { x = W; y = d - W; } else if (d < 2 * W + H) { x = W - (d - W - H); y = H; } else { x = 0; y = H - (d - 2 * W - H); } html += '<i style="left:' + x + 'px;top:' + y + 'px"></i>'; }
    box.innerHTML = html;
  }
  clearInterval(BULB); var bs = box.children, k = 0;
  if (!mode) { for (var i2 = 0; i2 < bs.length; i2++) bs[i2].className = ''; return; }
  BULB = setInterval(function () {
    k++;
    for (var i = 0; i < bs.length; i++) bs[i].className = mode === 'chase' ? ((i + k) % 4 === 0 ? 'on' : '') : mode === 'flash' ? (k % 2 ? 'on' : '') : (i % 2 === k % 2 ? 'on' : '');
  }, mode === 'chase' ? 70 : mode === 'flash' ? 110 : 260);
}
function slotRun(list, w) {
  var rls = document.querySelectorAll('#cab .rl'), N = 46, WI = 40;
  var strips = [].map.call(rls, function (rl, ri) {
    var sp = rl.querySelector('.sp'), cells = []; rl.classList.remove('hit');
    for (var i = 0; i < N; i++) cells.push(i === WI ? w : list[rnd(list.length)]);
    if (list.length > 1) [WI - 1, WI + 1].forEach(function (k) { while (cells[k] === w) cells[k] = list[rnd(list.length)]; });
    sp.innerHTML = cells.map(function (e) { return '<div class="cl"><i style="background-image:url(\'' + e.img + '\')"></i><b>' + esc(e.dog) + '</b></div>'; }).join('');
    sp.style.transform = 'translateY(0)'; sp.style.filter = '';
    return { rl: rl, sp: sp };
  });
  return scene('slotb', true).then(function () {
    bulbs('alt'); var chH = strips[0].sp.children[0].offsetHeight, winH = strips[0].rl.clientHeight, target = WI * chH - (winH - chH) / 2;
    cap('SPIN'); bulbs('chase'); whoosh(2.5);
    var t0 = performance.now(), durs = [3600, 4700, 9200], done = [false, false, false], reach = false;
    return new Promise(function (res) {
      (function go(now) {
        var all = true;
        strips.forEach(function (s, i) {
          if (done[i]) return;
          var p = Math.min(1, (now - t0) / durs[i]), e = i < 2 ? 1 - Math.pow(1 - p, 3) : 1 - Math.pow(1 - p, 5.5), y = target * e;
          s.sp.style.transform = 'translateY(' + (-y) + 'px)';
          var v = (s.ly === undefined ? 0 : y - s.ly); s.ly = y; s.sp.style.filter = v > chH * .25 ? 'blur(' + Math.min(6, v / chH * 8).toFixed(1) + 'px)' : '';
          var idx = Math.floor(y / chH); if (idx !== s.li) { s.li = idx; if (v < chH * .5) tock(.05); }
          if (p >= 1) { done[i] = true; s.sp.style.filter = ''; s.rl.classList.add('hit'); bell(i === 2 ? 1046.5 : 784, 0, .07); }
          else all = false;
        });
        if (done[0] && done[1] && !reach) { reach = true; cap('REACH!'); document.body.classList.add('reach'); bulbs('flash'); }
        if (!all) return requestAnimationFrame(go);
        res();
      })(t0);
    });
  }).then(function () {
    cap('JACKPOT'); bulbs('flash'); boom(); document.body.classList.remove('reach'); fxRect(strips[1].sp.children[WI].querySelector('i').getBoundingClientRect(), .7); fxShake($('slotb'));
    return sleep(1600);
  }).then(function () {
    bulbs(null);
    var r = strips[1].sp.children[WI].querySelector('i').getBoundingClientRect(); return r;
  });
}

/* ---------- 결정 순간 효과: 빛 터짐·충격파·불꽃·별·흔들림 ---------- */
var FX = [], fxOn = false, fxLast = 0;
function fxCtx() { var c = $('fx'); if (c.width !== Math.round(innerWidth * DPR) || c.height !== Math.round(innerHeight * DPR)) { c.width = Math.round(innerWidth * DPR); c.height = Math.round(innerHeight * DPR); } var x = c.getContext('2d'); x.setTransform(DPR, 0, 0, DPR, 0, 0); return x; }
function fxBurst(x, y, s, n) {
  fxCtx(); var now = performance.now(); n = n || 46;
  FX.push({ k: 'flash', x: x, y: y, s: s, t0: now, d: 520 });
  FX.push({ k: 'ring', x: x, y: y, s: s, t0: now, d: 950 });
  FX.push({ k: 'ring', x: x, y: y, s: s * .65, t0: now + 140, d: 900 });
  for (var i = 0; i < n; i++) {
    var a = Math.random() * Math.PI * 2, v = s * (2.4 + Math.random() * 3.4);
    FX.push({ k: i % 3 === 0 ? 'star' : 'spark', x: x, y: y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - s * 1.4, g: s * 5.5, t0: now, d: 850 + Math.random() * 750, rot: Math.random() * 6, vr: (Math.random() - .5) * 9, sz: s * (.07 + Math.random() * .09) });
  }
  if (!fxOn) { fxOn = true; fxLast = now; requestAnimationFrame(fxFrame); }
}
function fxFrame(now) {
  var x = fxCtx(), dt = Math.min(.05, (now - fxLast) / 1000); fxLast = now;
  x.clearRect(0, 0, innerWidth, innerHeight);
  FX = FX.filter(function (p) { return now - p.t0 < p.d; });
  x.save(); x.globalCompositeOperation = 'lighter';
  FX.forEach(function (p) {
    var a = (now - p.t0) / p.d; if (a < 0) return;
    if (p.k === 'flash') { var rad = p.s * (1.2 + a * 2.2), gr = x.createRadialGradient(p.x, p.y, 0, p.x, p.y, rad); gr.addColorStop(0, 'rgba(255,248,230,' + (.95 * (1 - a) * (1 - a)) + ')'); gr.addColorStop(.35, 'rgba(255,214,140,' + (.5 * (1 - a)) + ')'); gr.addColorStop(1, 'rgba(255,200,120,0)'); x.fillStyle = gr; x.beginPath(); x.arc(p.x, p.y, rad, 0, 7); x.fill(); return; }
    if (p.k === 'ring') { var e = 1 - Math.pow(1 - a, 3); x.strokeStyle = 'rgba(255,226,170,' + (.85 * (1 - a)) + ')'; x.lineWidth = Math.max(1, p.s * .1 * (1 - a)); x.beginPath(); x.arc(p.x, p.y, p.s * (.4 + e * 2.8), 0, 7); x.stroke(); return; }
    p.vy += p.g * dt; p.vx *= 1 - 1.4 * dt; p.vy *= 1 - .6 * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.rot += p.vr * dt;
    var al = Math.min(1, (1 - a) * 1.6);
    if (p.k === 'star' && starImg.complete) { x.globalAlpha = al; x.save(); x.translate(p.x, p.y); x.rotate(p.rot); x.drawImage(starImg, -p.sz, -p.sz, p.sz * 2, p.sz * 2); x.restore(); x.globalAlpha = 1; return; }
    var gr2 = x.createRadialGradient(p.x, p.y, 0, p.x, p.y, p.sz * .9); gr2.addColorStop(0, 'rgba(255,246,220,' + al + ')'); gr2.addColorStop(1, 'rgba(255,190,90,0)'); x.fillStyle = gr2; x.beginPath(); x.arc(p.x, p.y, p.sz * .9, 0, 7); x.fill();
  });
  x.restore();
  if (FX.length) requestAnimationFrame(fxFrame); else { fxOn = false; x.clearRect(0, 0, innerWidth, innerHeight); }
}
function fxShake(el, amp) {
  amp = amp || innerHeight * .008; var k = [];
  for (var i = 0; i <= 8; i++) { var f = (1 - i / 8) * amp; k.push({ transform: 'translate(' + ((i % 2 ? -1 : 1) * f).toFixed(1) + 'px,' + ((i % 3 - 1) * f * .6).toFixed(1) + 'px)' }); }
  el.animate(k, { duration: 480, easing: 'ease-out' });
}
function fxRect(r, k) { fxBurst(r.left + r.width / 2, r.top + r.height / 2, Math.max(r.width, r.height) * (k || .55)); }

/* ---------- 발표 ---------- */
function reveal(w, no, r) {
  w.win = no; WINS.push([w.id, no, '', CFG.prize]);
  var H = innerHeight, fw = H * .5, fh = fw * 1.04, fx = innerWidth * .36 - fw / 2, fy = H * .43 - fh / 2;
  var fr = $('rvFr'); fr.style.left = fx + 'px'; fr.style.top = fy + 'px'; fr.style.width = fw + 'px'; fr.style.height = fh + 'px'; fr.style.setProperty('--fp', (fw * .04) + 'px');
  var lp = $('rvLamp'); lp.style.left = (fx + fw / 2 - H * .35) + 'px'; lp.style.top = (fy - H * .22) + 'px';
  var sy = $('rvSy'); sy.style.left = (fx + fw - H * .055) + 'px'; sy.style.top = (fy + fh - H * .12) + 'px';
  $('rvImg').style.backgroundImage = 'url("' + w.img + '")';
  $('rName').textContent = w.dog; $('rOwner').textContent = w.owner; $('rNo').textContent = 'NO. ' + ('0' + no).slice(-2);
  $('rPrize').textContent = CFG.prize; $('rPz').classList.toggle('none', !CFG.prize);
  var rv = $('rv'); rv.classList.remove('show'); rv.classList.add('on');
  if (!r) r = { left: fx + fw / 2 - 20, top: fy + fh / 2 - 20, width: 40, height: 40 };
  fr.animate([{ transform: 'translate(' + (r.left - fx) + 'px,' + (r.top - fy) + 'px) scale(' + (r.width / fw) + ',' + (r.height / fh) + ')', transformOrigin: '0 0', opacity: .6 }, { transform: 'none', transformOrigin: '0 0', opacity: 1 }], { duration: 1400, easing: 'cubic-bezier(.2,.8,.15,1)' });
  $('rvBg').animate([{ opacity: 0 }, { opacity: 1 }], { duration: 800 });
  lp.animate([{ opacity: 0 }, { opacity: 0, offset: .5 }, { opacity: 1 }], { duration: 1600 });
  setTimeout(function () { rv.classList.add('show'); fanfare(); dust(); }, 1000);
  pickApi('win', { pin: PIN, ev: EV, id: w.id, round: no, prize: CFG.prize }).catch(function () {});
  $('bDraw').textContent = '확인';
}
function closeReveal() {
  var rv = $('rv');
  ['reel', 'cards', 'globe', 'pinb', 'slotb'].forEach(function (id) { if ($(id).classList.contains('on')) scene(id, false); });
  rv.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 700 }).onfinish = function () { rv.classList.remove('on', 'show'); };
  document.body.classList.remove('drawing', 'spot'); document.body.removeAttribute('data-g'); cap('');
  for (var k in ENT) { ENT[k].el.classList.remove('lit'); ENT[k].el.classList.toggle('won', !!ENT[k].win); }
  setTimeout(function () { BUSY = false; poll(); }, 900);
  $('bDraw').textContent = '추첨하기';
}
var DUST = [], dc = $('dust'), dx = dc.getContext('2d'), dRun = false, dLast = 0;
function dust() {
  dc.width = innerWidth * DPR; dc.height = innerHeight * DPR; dx.setTransform(DPR, 0, 0, DPR, 0, 0);
  DUST = []; for (var i = 0; i < 150; i++) DUST.push(mk(true));
  if (!dRun) { dRun = true; requestAnimationFrame(dFrame); }
}
function mk(init) { var big = Math.random() < .12, star = Math.random() < .22; return { star: star, rot: Math.random() * 6, vr: (Math.random() - .5) * 2, sz: 1.2 + Math.random() * 1.6, x: Math.random() * innerWidth, y: init ? Math.random() * innerHeight : innerHeight + 20, r: big ? 6 + Math.random() * 14 : .6 + Math.random() * 1.8, vy: -(8 + Math.random() * 26), vx: (Math.random() - .5) * 8, a: 0, ta: big ? .07 + Math.random() * .09 : .3 + Math.random() * .5, ph: Math.random() * 6, big: big }; }
function dFrame(now) {
  var dt = Math.min(.05, (now - (dLast || now)) / 1000); dLast = now;
  dx.clearRect(0, 0, innerWidth, innerHeight);
  if (!$('rv').classList.contains('on')) { dRun = false; dLast = 0; return; }
  DUST.forEach(function (p, i) {
    p.y += p.vy * dt; p.x += p.vx * dt + Math.sin(now / 900 + p.ph) * .15; p.a += (p.ta - p.a) * dt * .8;
    dx.globalAlpha = p.a * (p.big ? 1 : .6 + .4 * Math.sin(now / 300 + p.ph));
    if (p.star && starImg.complete) { p.rot += p.vr * dt; var s2 = innerHeight * .012 * p.sz; dx.globalAlpha = Math.min(1, p.a * 2.2); dx.save(); dx.translate(p.x, p.y); dx.rotate(p.rot); dx.drawImage(starImg, -s2, -s2, s2 * 2, s2 * 2); dx.restore(); if (p.y < -30) DUST[i] = mk(false); return; }
    if (p.big) { var g = dx.createRadialGradient(p.x, p.y, 0, p.x, p.y, p.r); g.addColorStop(0, 'rgba(232,217,184,.9)'); g.addColorStop(1, 'rgba(232,217,184,0)'); dx.fillStyle = g; } else dx.fillStyle = '#F3E6C8';
    dx.beginPath(); dx.arc(p.x, p.y, p.r, 0, 7); dx.fill();
    if (p.y < -30) DUST[i] = mk(false);
  });
  dx.globalAlpha = 1; requestAnimationFrame(dFrame);
}

/* ---------- 관리 ---------- */
function admOpen() {
  closeMenu(); showCfg(); renderGames();
  $('admInfo').textContent = ORDER.length + '마리 · 행사 코드 ' + EV;
  $('admList').innerHTML = ORDER.slice().reverse().map(function (id) { var e = ENT[id]; return '<div class="it"><i style="background-image:url(\'' + e.img + '\')"></i><span>' + id + '. ' + esc(e.dog) + ' · 보호자 ' + esc(e.owner) + (e.win ? '<em>WINNER ' + e.win + '</em>' : '') + '</span><button data-del="' + id + '">삭제</button></div>'; }).join('') || '<div class="it"><span>아직 참가한 아이가 없어요</span></div>';
  var ws = WINS.slice().sort(function (a, b) { return a[1] - b[1]; });
  $('winList').innerHTML = ws.map(function (x) { var e = ENT[x[0]]; return '<div class="it"><span><em>NO. ' + x[1] + '</em> ' + (e ? esc(e.dog) + ' · 보호자 ' + esc(e.owner) : '삭제된 참가자') + (x[3] ? ' · ' + esc(x[3]) : '') + '' + '</span></div>'; }).join('') || '<div class="it"><span>아직 당첨자가 없어요</span></div>';
  $('mAdm').classList.add('on');
}
function renderGames() { $('games').innerHTML = GAMES.map(function (g) { return '<div class="g' + (g.id === GAME ? ' on' : '') + '" data-g="' + g.id + '">' + g.name + '</div>'; }).join(''); }
$('games').addEventListener('click', function (ev) { var g = ev.target.getAttribute('data-g'); if (g) { setGame(g); renderGames(); } });
$('admList').addEventListener('click', function (ev) {
  var id = Number(ev.target.getAttribute('data-del')); if (!id) return;
  if (!confirm(ENT[id].dog + ' 등록을 삭제할까요?')) return;
  pickApi('hide', { pin: PIN, ev: EV, id: id }).then(function () { removeEntry(id); $('cnt').textContent = ORDER.length; layout(); admOpen(); }).catch(function (e) { alert(e.message); });
});
$('bPurge').onclick = function () {
  if (!confirm('행사를 마치고 이 행사(' + EV + ')의 사진·이름·보호자 성함·당첨 기록을 모두 파기합니다. 되돌릴 수 없어요. 진행할까요?')) return;
  pickApi('purge', { pin: PIN, ev: EV }).then(function (r) { ORDER.slice().forEach(removeEntry); MAXSEQ = 0; WINS = []; $('cnt').textContent = 0; layout(); admOpen(); alert((r.n || 0) + '건 파기했어요'); }).catch(function (e) { alert(e.message); });
};
$('admClose').onclick = function () { $('mAdm').classList.remove('on'); };
$('optRe').checked = localStorage.getItem('pickRe') === '1';
$('optRe').onchange = function () { localStorage.setItem('pickRe', this.checked ? '1' : ''); };

/* ---------- 게임 메뉴 ---------- */
function setGame(g) { GAME = g; localStorage.setItem('pickGame', g); $('bGame').textContent = '게임 · ' + gameOf(g).name; }
function closeMenu() { $('gmenu').classList.remove('on'); }
$('bGame').onclick = function (e) {
  e.stopPropagation(); if (BUSY) return;
  var m = $('gmenu'); if (m.classList.contains('on')) return closeMenu();
  m.innerHTML = GAMES.map(function (g) { return '<button data-g="' + g.id + '" class="' + (g.id === GAME ? 'on' : '') + '">' + g.name + '<small>' + g.desc + '</small></button>'; }).join('');
  m.classList.add('on');
};
$('gmenu').addEventListener('click', function (ev) { var b = ev.target.closest('button'); if (b) { setGame(b.getAttribute('data-g')); closeMenu(); } });
document.addEventListener('click', function (e) { if (!e.target.closest('#gmenu')) closeMenu(); });

/* ---------- PIN ---------- */
function askPin(msg) { $('pinMsg').textContent = msg || (DEMO ? '시험 모드 PIN은 0000' : ''); $('mPin').classList.add('on'); setTimeout(function () { $('pin').focus(); }, 50); }
function tryPin() {
  var p = $('pin').value; $('pinMsg').textContent = '확인 중…';
  pickApi('check', { pin: p }).then(function () { PIN = p; sessionStorage.setItem('pickPin', p); $('mPin').classList.remove('on'); poll(); loadCfg(); })
    .catch(function (e) { $('pinMsg').textContent = e.message || '연결 실패'; });
}
$('pinGo').onclick = tryPin;
$('pin').addEventListener('keydown', function (e) { if (e.key === 'Enter') tryPin(); e.stopPropagation(); });

/* ---------- 조작 ---------- */
function mainBtn() { if ($('rv').classList.contains('show')) closeReveal(); else draw(); }
$('bDraw').onclick = mainBtn;
function setSnd() { $('bSnd').textContent = SOUND ? '소리 켬' : '소리 끔'; }
$('bSnd').onclick = function () { SOUND = !SOUND; localStorage.setItem('pickSnd', SOUND ? 'on' : 'off'); setSnd(); ac(); };
$('bFs').onclick = function () { if (document.fullscreenElement) document.exitFullscreen(); else document.documentElement.requestFullscreen().catch(function () {}); };
$('bAdm').onclick = admOpen;
document.addEventListener('keydown', function (e) {
  if ($('mPin').classList.contains('on') || $('mAdm').classList.contains('on')) { if (e.key === 'Escape') $('mAdm').classList.remove('on'); return; }
  if (e.code === 'Space' || e.key === 'Enter') { e.preventDefault(); mainBtn(); }
  else if (e.key === 'f' || e.key === 'F') $('bFs').onclick();
  else if (!BUSY && e.key >= '1' && e.key <= '7') setGame(GAMES[+e.key - 1].id);
});
var hideT = null;
function showCtl() { $('ctl').classList.remove('hide'); document.body.style.cursor = ''; clearTimeout(hideT); hideT = setTimeout(function () { if ($('gmenu').classList.contains('on')) return showCtl(); $('ctl').classList.add('hide'); document.body.style.cursor = 'none'; }, 3500); }
document.addEventListener('mousemove', showCtl); document.addEventListener('touchstart', showCtl);
addEventListener('resize', place);

/* ---------- 시험용 참가자 (?demo=1&seed=24): 공개 강아지 사진 API, 실패 시 그림 ---------- */
var OWNERS = ['김민지', '이서준', '박지은', '최도윤', '정하린', '강예준', '조수아', '윤시우', '장유나', '임지호', '한소율', '오현우', '서지아', '신우진', '권나연', '황민재', '안채원', '송태윤', '전다은', '홍준서', '유하은', '고은찬', '문서연', '양지훈', '손예린', '배건우', '백수빈', '허재원', '노윤아', '남도현'];
var NAMES = ['코코', '보리', '두부', '몽이', '콩이', '초코', '루이', '하루', '별이', '모카', '쿠키', '라떼', '봄이', '호두', '구름', '밤이', '뭉치', '탄이', '감자', '망고', '치즈', '마루', '설기', '단추', '보송', '똘이', '나비', '도치', '해피', '사랑'];
function fakeDog(i) {
  var c = document.createElement('canvas'); c.width = c.height = 320; var x = c.getContext('2d');
  var bgs = ['#E9E2D6', '#D9D5CF', '#EFE7DA', '#CFC8BE'], furs = ['#B9844E', '#EADBC2', '#4E3F33', '#D8B98A', '#F4F0E8', '#8E6038'];
  x.fillStyle = bgs[i % 4]; x.fillRect(0, 0, 320, 320); x.fillStyle = furs[i % 6];
  x.beginPath(); x.ellipse(160, 190, 105, 98, 0, 0, 7); x.fill();
  x.beginPath(); x.ellipse(82, 120, 34, 70, -.4, 0, 7); x.ellipse(238, 120, 34, 70, .4, 0, 7); x.fill();
  x.fillStyle = '#1D1B1A'; [[122, 175], [198, 175]].forEach(function (p) { x.beginPath(); x.arc(p[0], p[1], 11, 0, 7); x.fill(); });
  x.beginPath(); x.ellipse(160, 218, 16, 11, 0, 0, 7); x.fill();
  return c.toDataURL('image/jpeg', .85);
}
function seedDemo(n) {
  var d = dLoad(); if (d.rows.some(function (r) { return r.ev === EV; })) return Promise.resolve();
  return fetch('https://dog.ceo/api/breeds/image/random/' + Math.min(50, n)).then(function (r) { return r.json(); }).then(function (j) { return j.message || []; }).catch(function () { return []; }).then(function (urls) {
    for (var i = 0; i < n; i++) d.rows.push({ id: ++d.seq, ev: EV, dog: NAMES[i % NAMES.length] + (i >= NAMES.length ? Math.floor(i / NAMES.length) + 1 : ''), owner: OWNERS[i % OWNERS.length], img: urls[i % (urls.length || 1)] || fakeDog(i), st: 'ok', win: 0 });
    if (!d.cfg) d.cfg = { hosts: [], host: '', prize: '소냐르 인형 옐로우', items: DEFAULT_ITEMS.slice() };
    dSave(d);
  });
}

/* ---------- 시작 ---------- */
drawQR(); setSnd(); setGame(GAME); place();
var ready = Promise.resolve();
if (DEMO) { var dm = document.createElement('div'); dm.className = 'demo'; dm.textContent = 'DEMO'; document.body.appendChild(dm); var sm = location.search.match(/seed=(\d+)/); if (sm) ready = seedDemo(Math.min(120, +sm[1])); if (!PIN) PIN = '0000'; }
ready.then(function () { if (PIN) pickApi('check', { pin: PIN }).then(function () { poll(); loadCfg(); }).catch(function () { askPin(); }); else askPin(); });
setInterval(poll, 3000);
showCtl();
