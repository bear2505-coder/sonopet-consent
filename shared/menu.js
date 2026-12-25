/* 호텔 메뉴판형 메뉴 화면 (dome·order 공용). 페이지는 menuIntro()·menuOutro()와 S·CFG·esc·photoSrc·find·defOpt·unitP·cartLines를 둔다 */
var GROUPS=[
  {k:'togo',ko:'To-Go',sub:'포장',en:'To-Go',cats:['투고 전용']},
  {k:'meal',ko:'식사',en:'Meals',cats:['세트 & 페어링','식사 & 스프','샌드위치']},
  {k:'pet',ko:'펫 메뉴',en:'Pet',cats:['펫 코스','펫 파스타','펫 볼','펫 레이어드','펫 스프','펫 죽','펫 음료','펫 메뉴']},
  {k:'plate',ko:'단품',en:'Bites',cats:['사이드 메뉴','샐러드','안주류']},
  {k:'drink',ko:'음료',en:'Drinks',cats:['커피','논커피','티·주스','아이스크림']},
  {k:'bar',ko:'주류',en:'Bar',cats:['맥주','위스키','와인']}];
function isEn(){return typeof LANG!=='undefined'&&LANG==='en'}
function L(ko,en){return isEn()?en:ko}
function T(s){return typeof tx==='function'?tx(s):s}
function TO(s){return typeof tOpt==='function'?tOpt(s):s}
function TG(s){return typeof tOrg==='function'?tOrg(s):s}
function won(n){return Number(n).toLocaleString('ko-KR')}
function grpOf(m){for(var i=0;i<GROUPS.length;i++)if(GROUPS[i].cats.indexOf(m.cat)>=0)return GROUPS[i].k;
  if(m.alc)return 'bar';if(CFG.drinkCats&&CFG.drinkCats.indexOf(m.cat)>=0)return 'drink';return 'plate'}
function canOrder(m){return m&&!m.closed&&!m.early}
function hereOk(m){return !m.only||!m.only.length||m.only.indexOf(S.dome)>=0}
function prepMenu(){S.menu=S.menu.filter(hereOk);
}
function grpCats(k){var c=[];S.menu.forEach(function(m){if(grpOf(m)===k&&c.indexOf(m.cat)<0)c.push(m.cat)});
  var on=function(x){return S.menu.some(function(m){return m.cat===x&&canOrder(m)})};
  return c.filter(on).concat(c.filter(function(x){return !on(x)}))}
function liveGroups(){return GROUPS.filter(function(g){return S.menu.some(function(m){return grpOf(m)===g.k})})}
/* 가격 높은 순. 같은 가격이면 펫 페어링(강아지 메뉴 포함)을 세트보다 먼저 */
function isPair(m){return /페어링/.test(m.name)?1:0}
function catItems(c){return S.menu.filter(function(m){return m.cat===c}).sort(function(a,b){return b.price-a.price||isPair(b)-isPair(a)||a.id-b.id})}
var CAT_FALLBACK={'맥주':'BEER [맥주]','와인':'WINE [와인]','투고 전용':'To-Go Menu [To-Go 메뉴]','펫 메뉴':'Pet Menu [펫 메뉴]','펫 코스':'Pet Steak Course [펫 스테이크 코스]','펫 파스타':'Pet Pasta [펫 파스타]','펫 볼':'Pet Bowl [펫 볼]','펫 레이어드':'Pet Layered [펫 레이어드]','펫 스프':'Pet Soup [펫 스프]','펫 죽':'Pet Porridge [펫 죽]','펫 음료':'Pet Beverage [펫 음료]'};
function catTitle(c){
  if(isEn())return {e:'',k:(typeof tCat==='function'?tCat(c):c)};
  var t=(CFG.cats&&CFG.cats[c])||CAT_FALLBACK[c]||c,x=/^(.*?)\s*\[(.+)\]\s*$/.exec(t);
  return x?{e:tcase(x[1]),k:x[2]}:{e:'',k:t}}
function tcase(s){return String(s).toLowerCase().replace(/(^|[\s&\/(-])([a-z])/g,function(m,a,b){return a+b.toUpperCase()}).replace(/'S\b/g,"'s")}
function isNight(c){var f=S.menu.filter(function(m){return m.cat===c})[0];return !!f&&parseInt(f.start,10)>=17}
function timeOf(c){var f=S.menu.filter(function(m){return m.cat===c})[0];return f?f.start+' – '+f.last:''}
function stateTxt(m){if(m.early)return L(m.start+'부터 주문 가능','Available from '+m.start);if(m.closed)return L(m.last+' 주문 마감','Order closed ('+m.last+')');return ''}

function pickHtml(){
  var ps=S.menu.filter(function(m){return m.pick});if(!ps.length)return '';
  ps.sort(function(a,b){return canOrder(b)-canOrder(a)||b.price-a.price});
  return ps.map(function(m){
    var k=S.cart[m.id],src=photoSrc(m),off=!canOrder(m),b;
    if(off)b='<span class="ps">'+esc(stateTxt(m))+'</span>';
    else if(k&&k.qty)b='<button class="addb fill" onclick="jump('+m.id+')">'+L('담김 ','Added ')+k.qty+'</button>';
    else b='<button class="addb" onclick="add('+m.id+',1)">'+L('담기','Add')+'</button>';
    return '<div class="pc'+(off?' off':'')+'">'+(src?'<img loading="lazy" decoding="async" src="'+esc(src)+'" onclick="jump('+m.id+')" onerror="this.style.visibility=\'hidden\'" alt="">':'')+
      '<div class="pb"><div class="pn" onclick="jump('+m.id+')">'+esc(T(m.name))+'</div><div class="pf"><span class="pp">'+won(m.price)+'</span>'+b+'</div></div></div>';
  }).join('');
}
function itemHtml(m){
  var k=S.cart[m.id]||{qty:0,opt:defOpt(m)},off=!canOrder(m),src=photoSrc(m);
  var h='<div class="it'+(off?' off':'')+'" id="it_'+m.id+'"><div class="tx">';
  h+=(m.togo?'<div class="tg">'+L('To-Go 전용','To-Go Only')+'</div>':m.dine?'<div class="tg">'+L('매장 전용','Dine-in Only')+'</div>':'')+'<div class="nm">'+esc(T(m.name))+'</div>';
  if(m.desc)h+='<div class="ds">'+esc(T(m.desc))+'</div>';
  if(m.origin)h+='<div class="og">'+esc(T('원산지: '))+esc(TG(m.origin))+'</div>';
  var pr='<span class="pr">'+won(m.price)+'</span>';
  if(off)h+='<div class="act">'+pr+'<span class="state">'+esc(stateTxt(m))+'</span></div>';
  else if(k.qty){
    m.opts.forEach(function(g,gi){h+=(g.label?'<div class="ogl">'+esc(TO(g.label))+'</div>':'')+'<div class="opts">'+g.items.map(function(o,oi){return '<button class="'+(o===k.opt[gi]?'on':'')+'" onclick="setOpt('+m.id+','+gi+','+oi+')">'+esc(TO(o))+'</button>'}).join('')+'</div>'});
    h+='<div class="act">'+pr+'<div class="step"><button onclick="chg('+m.id+',-1)">−</button><span id="q_'+m.id+'">'+k.qty+'</span><button onclick="chg('+m.id+',1)">+</button></div></div>';
    var p=pairFor(m);if(p)h+='<div class="pair"><span>'+L('곁들이기 좋은 메뉴','Pairs well with')+' · '+esc(T(p.name))+' '+won(p.price)+'</span><button class="addb" onclick="add('+p.id+',1)">'+L('추가','Add')+'</button></div>';
  } else h+='<div class="act">'+pr+'<button class="addb" onclick="add('+m.id+',1)">'+L('담기','Add')+'</button></div>';
  h+='</div>'+(src?'<img class="th" loading="lazy" decoding="async" src="'+esc(src)+'" onerror="this.remove()" alt="">':'')+'</div>';
  return h;
}
function barHtml(){
  var gs=liveGroups(),cs=grpCats(S.grp);
  return '<div class="gt">'+gs.map(function(g){return '<button class="'+(g.k===S.grp?'on':'')+'" onclick="setGrp(\''+g.k+'\')">'+(isEn()?esc(g.en):esc(g.ko)+'<small>'+esc(g.sub||tcase(g.en))+'</small>')+'</button>'}).join('')+'</div>'+
    (cs.length>1?'<div class="ch">'+cs.map(function(c,i){return '<button onclick="goCat('+i+')">'+esc(catTitle(c).k)+'</button>'}).join('')+'</div>':'');
}
function listHtml(){
  var cs=grpCats(S.grp),h='';
  if(S.grp==='drink'&&CFG.drinkNote)h+='<div class="info" style="margin-top:16px">'+esc(T(CFG.drinkNote))+'</div>';
  cs.forEach(function(c,i){var t=catTitle(c);
    h+='<div class="cg'+(isNight(c)?' night':'')+'" id="cg_'+i+'"><div class="chd">'+(t.e?'<div class="e">'+esc(t.e)+'</div>':'')+'<div class="k">'+esc(t.k)+'</div><div class="tm">'+esc(timeOf(c))+'</div></div>';
    h+=catItems(c).map(itemHtml).join('')+'</div>'});
  var gs=liveGroups(),i=gs.map(function(g){return g.k}).indexOf(S.grp),nav='';
  if(i>0)nav+='<button onclick="setGrp(\''+gs[i-1].k+'\')">‹ '+esc(L(gs[i-1].ko,gs[i-1].en))+'</button>';
  if(i<gs.length-1)nav+='<button onclick="setGrp(\''+gs[i+1].k+'\')">'+esc(L(gs[i+1].ko,gs[i+1].en))+' ›</button>';
  return h+(nav?'<div class="gnav">'+nav+'</div>':'');
}
function delayBanner(){var n=Number(CFG.delay)||0;if(!n)return '';return '<div class="delay">'+L('현재 주문이 많아 조리가 약 '+n+'분 지연될 수 있습니다.','We are busy right now. Your order may take about '+n+' minutes longer.')+'</div>'}
function showMenu(){
  if(!S.open){$('app').innerHTML='<div class="closed"><b>'+esc(T('지금은 주문 가능 시간이 아닙니다.'))+'</b><br>'+esc(T('주문 가능'))+' '+esc(CFG.open)+' ~ '+esc(CFG.last)+'</div>';return}
  prepMenu();
  var gs=liveGroups();
  if(!S.grp||!gs.some(function(g){return g.k===S.grp})){S.grp=gs.length?gs[0].k:'';for(var i=0;i<gs.length;i++)if(S.menu.some(function(m){return grpOf(m)===gs[i].k&&canOrder(m)})){S.grp=gs[i].k;break}}
  var h=delayBanner()+menuIntro();
  h+='<div id="gtop"></div><div class="gbar" id="gbar">'+barHtml()+'</div><div class="glist" id="glist">'+listHtml()+'</div>';
  h+=menuOutro()+'<div class="bar" id="mbar"></div>';
  var y=window.scrollY,pl=$('pk')?$('pk').scrollLeft:0;$('app').innerHTML=h;if($('pk'))$('pk').scrollLeft=pl;updBar();swipe();window.scrollTo(0,y);
}
function setGrp(k){if(!k||k===S.grp)return;S.grp=k;$('gbar').innerHTML=barHtml();$('glist').innerHTML=listHtml();
  var t=$('gtop');if(t&&window.scrollY>t.offsetTop)window.scrollTo(0,t.offsetTop)}
function goCat(i){var e=$('cg_'+i),b=$('gbar');if(!e)return;window.scrollTo({top:e.getBoundingClientRect().top+window.scrollY-(b?b.offsetHeight:0)+8,behavior:'smooth'})}
function swipe(){var g=$('glist');if(!g)return;var x0=null,y0=0;
  g.addEventListener('touchstart',function(e){var t=e.touches[0];x0=t.clientX;y0=t.clientY},{passive:true});
  g.addEventListener('touchend',function(e){if(x0===null)return;var t=e.changedTouches[0],dx=t.clientX-x0,dy=t.clientY-y0;x0=null;
    if(Math.abs(dx)<70||Math.abs(dx)<Math.abs(dy)*2)return;
    if(e.target.closest&&e.target.closest('.opts,.ch'))return;
    var gs=liveGroups().map(function(g){return g.k}),i=gs.indexOf(S.grp)+(dx<0?1:-1);if(i>=0&&i<gs.length)setGrp(gs[i])},{passive:true})}
function jump(id){var m=find(id);if(!m)return;var k=grpOf(m);if(k!==S.grp)setGrp(k);var e=$('it_'+id),b=$('gbar');if(!e)return;
  window.scrollTo({top:e.getBoundingClientRect().top+window.scrollY-(b?b.offsetHeight:0)-6,behavior:'smooth'});e.style.background='var(--soft)';setTimeout(function(){e.style.transition='background 1s';e.style.background=''},700)}
function reItem(id){var e=$('it_'+id),m=find(id);if(e&&m)e.outerHTML=itemHtml(m)}
function rePicks(){var p=$('pk');if(p){var l=p.scrollLeft;p.innerHTML=pickHtml();p.scrollLeft=l}}
function chg(id,d){var m=find(id);if(!m)return;var k=S.cart[id]||{qty:0,opt:defOpt(m)},was=k.qty;k.qty=Math.max(0,Math.min(20,k.qty+d));S.cart[id]=k;if(!k.qty)delete S.cart[id];
  if(!!was!==!!k.qty){reItem(id);Object.keys(S.cart).forEach(function(j){if(String(j)!==String(id)&&S.cart[j].qty)reItem(j)})}else{var q=$('q_'+id);if(q)q.textContent=k.qty}updBar();rePicks()}
function add(id,n){var m=find(id);if(!canOrder(m))return;chg(id,n||1);if(m.opts.length&&$('it_'+id)&&!$('sheet').classList.contains('show'))jump(id);else if(typeof toast==='function')toast(L('담았습니다','Added'))}
function setOpt(id,gi,oi){var m=find(id);var k=S.cart[id]||{qty:0,opt:defOpt(m)};k.opt[gi]=m.opts[gi].items[oi];S.cart[id]=k;var g=document.querySelectorAll('#it_'+id+' .opts')[gi];if(g){for(var j=0;j<g.children.length;j++)g.children[j].className=j===oi?'on':''}}
function updBar(){var b=$('mbar');if(!b)return;var n=0,t=0;Object.keys(S.cart).forEach(function(id){var m=find(id);if(m){n+=S.cart[id].qty;t+=S.cart[id].qty*unitP(m,S.cart[id].opt)}});
  b.innerHTML='<button class="btn" '+(n?'':'disabled')+' onclick="confirmSheet()">'+(n?L(n+'개 · 합계 '+won(t)+' · 주문 확인',n+(n>1?' items':' item')+' · '+won(t)+' · Review Order'):esc(T('메뉴를 선택해 주세요')))+'</button>'}

/* 곁들임 추천: 주문 기록(CFG.pairs) 우선, 없으면 기본 규칙. 메인 메뉴를 담으면 바로 아래 한 줄로 보여 줌 */
var PAIR_RULE={'세트 & 페어링':['트러플 감자튀김','아이스 감튀 콤보'],'식사 & 스프':['트러플 감자튀김','보코치니 샐러드'],'샌드위치':['트러플 포르치니 크림스프','트러플 감자튀김'],
  '안주류':['와일드 터키 81','트러플 감자튀김'],'사이드 메뉴':['유자 에이드','콜라'],'샐러드':['유자 에이드','복숭아아이스티']};
var SUGGEST=false; /* 12-13 정원기: 주문 데이터가 쌓인 뒤 켜기로 함 */
function pairFor(m){if(!SUGGEST)return null;var byName={};S.menu.forEach(function(x){byName[x.name]=x});
  var c=((CFG.pairs||{})[m.name]||[]).concat(PAIR_RULE[m.cat]||[]);
  for(var i=0;i<c.length;i++){var p=byName[c[i]];if(p&&p.id!==m.id&&canOrder(p)&&!(S.cart[p.id]&&S.cart[p.id].qty))return p}return null}
/* 장바구니 추천 */
function sugList(){
  var ls=cartLines();if(!ls.length)return null;
  var inCart={},byName={},gs={},cs={};ls.forEach(function(l){inCart[l.m.id]=1;gs[grpOf(l.m)]=1;cs[l.m.cat]=1});
  S.menu.forEach(function(m){byName[m.name]=m});
  var ok=function(m){return m&&!inCart[m.id]&&canOrder(m)},out=[],P=CFG.pairs||{};
  var put=function(m){if(ok(m)&&out.indexOf(m)<0)out.push(m)};
  ls.forEach(function(l){(P[l.m.name]||[]).forEach(function(n){put(byName[n])})});
  if(out.length)return {t:L('함께 많이 주문하는 메뉴','Frequently ordered together'),items:out.slice(0,3)};
  var food=gs.meal||gs.plate,names=[];
  if(cs['안주류']&&!gs.bar)names.push('와일드 터키 81');
  if(gs.meal)names.push('트러플 감자튀김','아이스 감튀 콤보');
  if(food&&!gs.drink)names.push('아메리카노','유자 에이드','복숭아아이스티');
  if(!food)names.push('트러플 감자튀김','아이스 감튀 콤보','청도 홍시찹쌀떡(2ea)');
  names.push('트러플 감자튀김','아이스 감튀 콤보','밀크 아이스크림(콘/컵)');
  names.forEach(function(n){put(byName[n])});
  return out.length?{t:L('함께 곁들이기 좋은 메뉴','Goes well with your order'),items:out.slice(0,3)}:null;
}
function sugBlock(){if(!SUGGEST)return '';var s=sugList();if(!s)return '';
  return '<div class="sug"><div class="st2">'+esc(s.t)+'</div>'+s.items.map(function(m){var src=photoSrc(m);
    return '<div class="sg">'+(src?'<img src="'+esc(src)+'" onerror="this.remove()" alt="">':'')+'<div class="sn">'+esc(T(m.name))+'<small>'+won(m.price)+(m.opts.length?' · '+esc(L('기본 옵션','default option'))+' '+esc(TO(m.opts.map(function(g){return g.items[0]}).join(', ').replace(/\(\+\d+\)/g,''))):'')+'</small></div><button class="addb" onclick="sugAdd('+m.id+')">'+L('추가','Add')+'</button></div>'}).join('')+'</div>'}
function sugAdd(id){var keep={};['memo','ph'].forEach(function(k){if($(k))keep[k]=$(k).value});var ag=$('ag')?$('ag').checked:null;
  chg(id,1);confirmSheet();Object.keys(keep).forEach(function(k){if($(k))$(k).value=keep[k]});if(ag!==null&&$('ag'))$('ag').checked=ag;if(typeof toast==='function')toast(L('추가되었습니다','Added'))}
