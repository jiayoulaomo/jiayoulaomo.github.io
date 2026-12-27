// 新外观（样板 A）：底部栏、我的页、顶部按钮、筛选面板。只搬原来的按钮，不改它们原来的功能。
(function () {
  'use strict';
  const $ = (id) => document.getElementById(id);
  const el = (t, c, h) => { const e = document.createElement(t); if (c) e.className = c; if (h != null) e.innerHTML = h; return e; };
  const P = {
    grid: '<rect x="4" y="4" width="7" height="7" rx="1.5"/><rect x="13" y="4" width="7" height="7" rx="1.5"/><rect x="4" y="13" width="7" height="7" rx="1.5"/><rect x="13" y="13" width="7" height="7" rx="1.5"/>',
    bag: '<path d="M6 8h12l-1 12H7L6 8Z"/><path d="M9 8V6a3 3 0 0 1 6 0v2"/>',
    user: '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>',
    box: '<path d="M3 8l9-5 9 5v8l-9 5-9-5V8Z"/><path d="M3 8l9 5 9-5M12 13v8"/>',
    book: '<path d="M5 4h11a3 3 0 0 1 3 3v13H8a3 3 0 0 1-3-3V4Z"/><path d="M5 17a3 3 0 0 1 3-3h11"/>',
    list: '<path d="M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01"/>',
    print: '<path d="M7 9V4h10v5M7 17H4v-7h16v7h-3M7 14h10v6H7z"/>',
    qr: '<rect x="4" y="4" width="6" height="6" rx="1"/><rect x="14" y="4" width="6" height="6" rx="1"/><rect x="4" y="14" width="6" height="6" rx="1"/><path d="M14 14h2v2h-2zM18 18h2v2h-2zM18 14h2M14 18v2"/>',
    check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
    trash: '<path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/>',
    hist: '<path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5M12 8v4l3 2"/>',
    sync: '<path d="M20 11a8 8 0 0 0-14.5-4.5L4 8M4 13a8 8 0 0 0 14.5 4.5L20 16"/><path d="M4 4v4h4M20 20v-4h-4"/>',
    globe: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18"/>',
    bell: '<path d="M6 16V11a6 6 0 0 1 12 0v5l2 2H4l2-2Z"/><path d="M10 21h4"/>',
    users: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20a6.5 6.5 0 0 1 13 0M16 4.5a3.5 3.5 0 0 1 0 7M18 14a6 6 0 0 1 3.5 6"/>',
    shield: '<path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6l8-3Z"/>',
    tin: '<path d="M4 14v5h16v-5"/><path d="M12 3v11M8 10l4 4 4-4"/>',
    swap: '<path d="M4 8h14l-3.5-3.5M20 16H6l3.5 3.5"/>',
    clip: '<rect x="5" y="4" width="14" height="17" rx="2"/><path d="M9 4h6v3H9zM9 13l2 2 4-4"/>',
    cart: '<path d="M4 5h2l2 10h10l2-7H7.2"/><circle cx="10" cy="19" r="1.4"/><circle cx="17" cy="19" r="1.4"/>',
    android: '<rect x="5" y="9" width="14" height="10" rx="2"/><path d="M8 9a4 4 0 0 1 8 0M9 6 7.5 4M15 6l1.5-2M9 13h.01M15 13h.01"/>',
  };
  const svg = (n, s, w) => `<svg viewBox="0 0 24 24" width="${s || 23}" height="${s || 23}" fill="none" stroke="currentColor" stroke-width="${w || 1.8}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${P[n]}</svg>`;
  const mask = (n) => `url("data:image/svg+xml,${encodeURIComponent(`<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='1.8' stroke-linecap='round' stroke-linejoin='round'>${P[n]}</svg>`)}")`;
  const EMOJI = /^[\s\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0F}]+/u;

  function start() {
    if (!$('rolebar') || !$('grid') || document.body.classList.contains('ledger')) return;
    document.body.classList.add('ui');
    header(); filters(); mePage(); nav(); ordUI(); whTiles();
  }

  // ---------- 顶部：扫描 / 拍照识衣 两个按钮写上字 ----------
  function header() {
    const s = $('scanbtn'), f = $('find');
    if (s) s.textContent = '扫描';
    if (f) f.textContent = '拍照识衣';
  }

  // ---------- 筛选 ----------
  let fbtn = null, ftags = null;
  const optText = (o) => String(o ? o.textContent : '').replace(/\s*[（(]\d+[)）]\s*$/, '');
  function filters() {
    const chips = $('chips'), cat = $('catSel'), br = $('brandSel'), sort = $('sortSel'), cnt = $('count');
    if (!chips || !cat || !br) return;
    const bar = el('div', 'uifbar'); chips.parentNode.insertBefore(bar, chips);
    fbtn = el('button', 'uifbtn'); fbtn.type = 'button'; fbtn.addEventListener('click', openFilter);
    bar.append(fbtn, chips);
    if (cnt && sort) {
      const row = el('div', 'uicnt'); cnt.parentNode.insertBefore(row, cnt);
      ftags = el('span'); ftags.style.display = 'contents';
      const lab = el('label', 'uisort'); const sp = el('span'); lab.append(sp, sort);
      row.append(cnt, ftags, lab);
      const st = () => { sp.textContent = optText(sort.options[sort.selectedIndex]) || '默认排序'; };
      sort.addEventListener('change', st); st();
      new MutationObserver(st).observe(sort, { childList: true, subtree: true, attributes: true });
    }
    const W = window.WHO_UI;
    const upd = () => {
      const wk = W ? W.get() : [];
      const n = (wk.length ? 1 : 0) + (cat.value ? 1 : 0) + (br.value ? 1 : 0);
      fbtn.innerHTML = `<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M4 6h16M7 12h10M10 18h4"/></svg><span>筛选</span>` + (n ? `<b>${n}</b>` : '');
      fbtn.classList.toggle('on', n > 0);
      if (ftags) {
        ftags.textContent = '';
        if (wk.length) {
          const t = el('button', 'uiftag'); t.type = 'button'; t.textContent = W.list().filter(([k]) => wk.includes(k)).map(([, l]) => l).join('+');
          t.setAttribute('aria-label', '去掉 ' + t.textContent);
          t.addEventListener('click', () => { W.set([]); upd(); });
          ftags.appendChild(t);
        }
        for (const s of [cat, br]) if (s.value) {
          const t = el('button', 'uiftag'); t.type = 'button'; t.textContent = optText(s.options[s.selectedIndex]);
          t.setAttribute('aria-label', '去掉 ' + t.textContent);
          t.addEventListener('click', () => { s.value = ''; s.dispatchEvent(new Event('change')); upd(); });
          ftags.appendChild(t);
        }
      }
    };
    for (const s of [cat, br]) { s.addEventListener('change', upd); new MutationObserver(upd).observe(s, { childList: true }); }
    document.addEventListener('whochange', upd);
    upd();
  }
  function openFilter() {
    const cat = $('catSel'), br = $('brandSel');
    let pc = cat.value, pb = br.value;
    const W = window.WHO_UI; let pw = new Set(W ? W.get() : []);
    const bg = el('div', 'uish-bg'), sh = el('div', 'uish'); sh.setAttribute('role', 'dialog'); sh.setAttribute('aria-label', '筛选');
    const close = () => { bg.remove(); sh.remove(); document.removeEventListener('keydown', esc, true); };
    const esc = (e) => { if (e.key === 'Escape') { e.stopPropagation(); close(); } };
    const draw = () => {
      sh.innerHTML = '<div class="grab"></div><div class="hh"><h3>筛选</h3><button class="lk" type="button" data-k="clr">清空</button></div>';
      const group = (title, sub, s, cur, set, cls) => {
        if (s.options.length <= 1) return;
        const h = el('div', 'fs'); h.append(el('b', '', ''), el('small', '', '')); h.firstChild.textContent = title; h.lastChild.textContent = sub; sh.appendChild(h);
        const w = el('div', 'pw' + (cls ? ' ' + cls : ''));
        for (const o of s.options) {
          const b = el('button'); b.type = 'button'; b.textContent = o.textContent; b.setAttribute('aria-pressed', String(o.value === cur));
          b.addEventListener('click', () => { set(o.value); draw(); }); w.appendChild(b);
        }
        sh.appendChild(w);
      };
      if (W) { // 男士 / 女士 / 小孩：可以多选，不选就是全部
        const h = el('div', 'fs'); h.append(el('b', '', ''), el('small', '', '')); h.firstChild.textContent = '男士 / 女士 / 小孩'; h.lastChild.textContent = '可以多选，不选就是全部'; sh.appendChild(h);
        const w = el('div', 'pw');
        for (const [k, l] of W.list()) { const b = el('button'); b.type = 'button'; b.textContent = l; b.setAttribute('aria-pressed', String(pw.has(k))); b.addEventListener('click', () => { if (pw.has(k)) pw.delete(k); else pw.add(k); draw(); }); w.appendChild(b); }
        sh.appendChild(w);
      }
      group('分类', '按衣服种类', cat, pc, (v) => { pc = v; });
      group('牌子', '按牌子', br, pb, (v) => { pb = v; }, 'bl');
      const go = el('button', 'go'); go.type = 'button'; go.textContent = '看结果';
      go.addEventListener('click', () => {
        if (W && [...pw].sort().join() !== W.get().sort().join()) W.set([...pw]);
        if (cat.value !== pc) { cat.value = pc; cat.dispatchEvent(new Event('change')); }
        if (br.value !== pb) { br.value = pb; br.dispatchEvent(new Event('change')); }
        close();
      });
      sh.appendChild(go);
      sh.querySelector('[data-k="clr"]').addEventListener('click', () => { pc = ''; pb = ''; pw = new Set(); draw(); });
    };
    draw(); bg.addEventListener('click', close);
    document.body.append(bg, sh); document.addEventListener('keydown', esc, true);
  }

  // ---------- 我的 ----------
  let mep = null;
  const ROWS = {
    recbtn: 'box', accbtn: 'book', uiohrow: 'list', plbtn: 'print', qrbtn: 'qr', qrtop: 'qr',
    apvbtn: 'check', delbtn: 'trash', audbtn: 'hist', syncbtn: 'sync',
    setlang: 'globe', notibtn: 'bell', pplbtn: 'users', bakbtn: 'shield', apkbtn: 'android',
  };
  const GROUPS = [
    ['店里', ['recbtn', 'accbtn', 'uiohrow', 'plbtn', 'qrbtn', 'qrtop']],
    ['等你处理', ['apvbtn', 'delbtn', 'audbtn', 'syncbtn']],
    ['这台平板', ['prnset']],
    ['设置', ['setlang', 'notibtn', 'pplbtn', 'bakbtn', 'apkbtn']],
  ];
  function mePage() {
    mep = el('div', 'finder'); mep.id = 'mep'; mep.hidden = true;
    mep.innerHTML = '<div class="mh"><h2>我的</h2></div>';
    const body = el('div', 'finder-body'); mep.appendChild(body);
    // 头像、名字、登录/账号、改名字
    const prof = el('div', 'prof'); prof.innerHTML = '<span class="av"></span><div class="pn"><b></b></div>';
    const who = $('whoami'); if (who) prof.querySelector('.pn').appendChild(who);
    for (const id of ['nickbtn', 'nickedit']) if ($(id)) prof.appendChild($(id));
    body.appendChild(prof);
    // 开单记录：原来在开单页右上角，这里放一个一样作用的入口
    const oh = el('button'); oh.type = 'button'; oh.id = 'uiohrow'; oh.textContent = '开单记录'; oh.hidden = true;
    oh.addEventListener('click', () => { const b = $('ohbtn'); if (b) b.click(); });
    for (const [title, ids] of GROUPS) {
      const h = el('div', 'msec'); h.textContent = title; const box = el('div', 'ml');
      for (const id of ids) {
        const b = id === 'uiohrow' ? oh : $(id); if (!b) continue;
        if (ROWS[id]) { b.style.setProperty('--mi', mask(ROWS[id])); if (!b.querySelector(':scope > .chev')) b.appendChild(el('i', 'chev')); }
        if (id === 'qrtop') { b.classList.add('mr'); b.textContent = '加群二维码'; b.appendChild(el('i', 'chev')); }
        box.appendChild(b);
      }
      body.append(h, box);
    }
    const main = document.querySelector('main'); main.parentNode.insertBefore(mep, main.nextSibling);
    // 账号按钮由 acct.js 晚一点放到右上角，挪进来
    const grab = () => { const a = $('acctbtn'); if (a && a.parentNode !== prof) { prof.appendChild(a); prof.insertBefore(a, $('nickedit') || null); } refreshMe(); };
    new MutationObserver(grab).observe(document.body, { childList: true, subtree: true });
    new MutationObserver(refreshMe).observe(mep, { attributes: true, attributeFilter: ['hidden'], subtree: true, childList: true, characterData: true });
    for (const id of ['ohbtn', 'qrbtn', 'whoami']) { const x = $(id); if (x) new MutationObserver(refreshMe).observe(x, { attributes: true, childList: true, characterData: true, subtree: true }); }
    grab();
  }
  let busy = false;
  function refreshMe() {
    if (busy || !mep) return; busy = true;
    try {
      const ohb = $('ohbtn'), oh = $('uiohrow');
      if (oh && ohb) { if (oh.hidden !== ohb.hidden) oh.hidden = ohb.hidden; }
      const qt = $('qrtop'), qb = $('qrbtn');
      if (qt && qb && !qb.hidden && !qt.hidden) qt.hidden = true;
      // 去掉按钮字前面的小图（左边已经有图标了）
      for (const id of Object.keys(ROWS)) {
        const b = $(id); if (!b) continue;
        const t = b.firstChild; if (t && t.nodeType === 3 && EMOJI.test(t.data)) { const v = t.data.replace(EMOJI, ''); if (v !== t.data) t.data = v; }
        if (!b.querySelector(':scope > .chev')) b.appendChild(el('i', 'chev'));
      }
      // 分组里一个都看不到就把标题也藏起来
      for (const box of mep.querySelectorAll('.ml')) {
        const any = [...box.children].some((c) => !c.hidden);
        if (box.hidden === any) box.hidden = !any;
        const h = box.previousElementSibling; if (h && h.hidden === any) h.hidden = !any;
      }
      // 名字：登录的显示用户名
      const a = $('acctbtn'), nm = mep.querySelector('.prof .pn > b'), av = mep.querySelector('.prof .av');
      let name = '';
      if (a && !a.classList.contains('out') && !a.disabled) name = a.textContent.trim();
      const show = name || (window.__tr ? window.__tr('没登录') : '没登录'); // 西语时直接放翻好的字，不然这里和翻译来回改、页面卡死
      if (nm.textContent !== show) nm.textContent = show;
      const ch = name ? Array.from(name)[0].toUpperCase() : '?';
      if (av.textContent !== ch) av.textContent = ch;
      const wh = $('whoami'); if (wh) { const off = !name; if (wh.classList.contains('uioff') !== off) wh.classList.toggle('uioff', off); }
      if (a) { const want = a.classList.contains('out') ? '登录' : '账号'; if (a.dataset.lab !== want) { a.dataset.lab = want; a.setAttribute('aria-label', want); } }
      navBadges();
    } finally { busy = false; }
  }

  // ---------- 底部栏 ----------
  let nb = null;
  function nav() {
    nb = el('nav'); nb.id = 'uinav'; nb.setAttribute('aria-label', '主菜单');
    nb.innerHTML = `<div><button type="button" data-k="home">${svg('grid')}<span>图库</span></button><button type="button" class="mid" data-k="ord"><span>${svg('bag', 28, 2)}</span><em>开单</em></button><button type="button" data-k="me">${svg('user')}<span>我的</span></button></div>`;
    nb.querySelector('.mid em').style.fontStyle = 'normal';
    nb.addEventListener('click', (e) => {
      const b = e.target.closest('button'); if (!b) return;
      const k = b.dataset.k;
      if (k === 'home') { if (mep.hidden) window.scrollTo({ top: 0, behavior: 'smooth' }); showMe(false); }
      else if (k === 'me') showMe(true);
      else if (k === 'ord') { const o = $('ordbtn'); if (o && !o.hidden) { showMe(false); o.click(); } }
    });
    document.body.appendChild(nb);
    const o = $('ordbtn'); if (o) new MutationObserver(navBadges).observe(o, { attributes: true, childList: true, characterData: true, subtree: true });
    for (const id of ['apvbtn', 'delbtn']) { const x = $(id); if (x) new MutationObserver(navBadges).observe(x, { attributes: true, childList: true, characterData: true, subtree: true }); }
    navBadges();
  }
  function showMe(on) {
    if (!mep) return;
    if (on) { try { const u = window.__ui; if (u) { u.menuDot(); u.prnHostUI(); } } catch (e) {} refreshMe(); }
    mep.hidden = !on; if (on) mep.scrollTop = 0;
    navBadges();
  }
  const num = (b) => { if (!b || b.hidden) return 0; const m = String(b.textContent).match(/(\d+)/); return m ? +m[1] : 0; };
  function navBadges() {
    if (!nb) return;
    const [h, mid, me] = nb.querySelectorAll('button');
    const onMe = mep && !mep.hidden;
    h.setAttribute('aria-current', String(!onMe)); me.setAttribute('aria-current', String(onMe));
    const o = $('ordbtn'); mid.disabled = !o || o.hidden;
    if (nb.classList.contains('noord') !== mid.disabled) nb.classList.toggle('noord', mid.disabled); // 没开单权限（或没登录）就不显示“开单”
    const n = o ? num(o) : 0;
    const set = (b, v) => { let i = b.querySelector('.bd'); if (!v) { if (i) i.remove(); return; } if (!i) { i = el('i', 'bd'); b.appendChild(i); } if (i.textContent !== String(v)) i.textContent = v; };
    set(mid, n);
    set(me, num($('apvbtn')) + num($('delbtn')));
  }

  // ---------- 六个格子 ----------
  function whTiles() {
    const t = $('whtabs'); if (!t) return;
    t.classList.add('uitiles');
    const ic = { stock: 'box', po: 'cart', in: 'tin', mv: 'swap', ck: 'clip', rec: 'hist' };
    for (const b of t.querySelectorAll('button[data-t]')) {
      if (b.querySelector('.uiti')) continue;
      const i = el('span', 'uiti', svg(ic[b.dataset.t] || 'box', 26)); b.insertBefore(i, b.firstChild);
    }
  }

  // ---------- 开单：去掉按钮前的小图、确认出库点两下看得见、往左滑删除 ----------
  function ordUI() {
    const ord = $('ord'), ol = $('olines'), ook = $('ook'), st = $('ostat');
    if (!ord || !ol || !ook || !st) return;
    // “大厅”和“记录”放到最上面一排
    { const bar = ord.querySelector('.sheet-bar'), olb = $('olbtn'), ohb = $('ohbtn'); if (bar && olb && ohb && olb.parentNode !== bar) bar.insertBefore(olb, ohb); }
    const clean = (root) => {
      for (const b of root.querySelectorAll('button, summary')) {
        const t = b.firstChild; if (!t || t.nodeType !== 3 || !EMOJI.test(t.data)) continue;
        const v = t.data.replace(EMOJI, ''); if (v.trim() && v !== t.data) t.data = v;
      }
    };
    // 各个页面里的按钮都去掉前面的小图
    for (const root of document.querySelectorAll('.finder')) {
      let cq = false;
      new MutationObserver(() => { if (cq) return; cq = true; Promise.resolve().then(() => { cq = false; clean(root); }); }).observe(root, { childList: true, subtree: true, characterData: true });
      clean(root);
    }
    // 确认出库：第一下以后按钮变色写“再点一次确认”，5 秒内再点才出库
    let armT = 0;
    const arm = (on) => { clearTimeout(armT); if (ook.classList.contains('arm') !== on) ook.classList.toggle('arm', on); if (on) armT = setTimeout(() => arm(false), 5000); };
    new MutationObserver(() => arm(/再点一次确认。$/.test(st.textContent.trim()))).observe(st, { childList: true, characterData: true, subtree: true });
    // 往左滑一款衣服，右边露出“删除”，再点它才删
    let s = null, opened = null;
    const shut = (li) => { if (li) { li.classList.remove('swo'); li.style.removeProperty('--sx'); } if (opened === li) opened = null; };
    const delBtn = (li) => {
      let d = li.querySelector(':scope > .uisdel');
      if (!d) { d = el('button', 'uisdel', svg('trash', 20) + '<span>删除</span>'); d.type = 'button'; d.setAttribute('aria-label', '删掉这一款');
        d.addEventListener('click', (e) => { e.stopPropagation(); const k = li.dataset.k; shut(li); try { window.__ui.ordDel(k); } catch (x) {} });
        li.appendChild(d); }
    };
    ol.addEventListener('pointerdown', (e) => {
      const li = e.target.closest('li.oline.ordl');
      if (opened && opened !== li) shut(opened);
      if (!li || e.button > 0 || e.target.closest('input, select, textarea, .grip, .uisdel')) { s = null; return; }
      s = { li, x: e.clientX, y: e.clientY, id: e.pointerId, base: li.classList.contains('swo') ? -96 : 0, dx: 0, go: false };
    });
    ol.addEventListener('pointermove', (e) => {
      if (!s || e.pointerId !== s.id) return;
      const dx = e.clientX - s.x, dy = e.clientY - s.y;
      if (!s.go) {
        if (Math.abs(dy) > 12 && Math.abs(dy) > Math.abs(dx)) { s = null; return; }
        if (Math.abs(dx) < 12 || Math.abs(dx) < Math.abs(dy)) return;
        s.go = true; delBtn(s.li); s.li.classList.add('swg'); try { s.li.setPointerCapture(e.pointerId); } catch (x) {}
      }
      s.dx = Math.min(0, Math.max(-130, s.base + dx)); s.li.style.setProperty('--sx', s.dx + 'px');
    });
    const end = (e) => {
      if (!s || e.pointerId !== s.id) return;
      const t = s; s = null; if (!t.go) return;
      t.li.classList.remove('swg'); t.li.style.removeProperty('--sx');
      const open = t.dx < -48; t.li.classList.toggle('swo', open); opened = open ? t.li : null;
      const stop = (ev) => { ev.stopPropagation(); ev.preventDefault(); };
      t.li.addEventListener('click', stop, { capture: true, once: true }); setTimeout(() => t.li.removeEventListener('click', stop, { capture: true }), 350);
    };
    ol.addEventListener('pointerup', end); ol.addEventListener('pointercancel', end);
    document.addEventListener('pointerdown', (e) => { if (opened && !opened.contains(e.target)) shut(opened); }, true);
  }

  window.uiShowMe = showMe;
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();
