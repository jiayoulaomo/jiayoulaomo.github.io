// 账号：右上角“登录 / 我的账号”。注册要邮箱验证码；老板在这里给每个人勾权限。
(function () {
  'use strict';
  const A = window.SBACC; if (!A) return;
  // 权限清单（顺序就是显示的顺序）；deps：勾上它时自动一起勾上（之后还能单独取消）
  const GROUPS = [
    ['商品', [['up', '上传新款', '上传后要有“审批”权限的人通过'], ['edit', '改商品', '价格、编码、牌子、换图片、二合一'], ['apv', '审批', '新款、换图、删除、调货、盘点的结果']]],
    ['开单', [['ord', '开单', '开的单进“待确认”'], ['ordok', '确认出库', '自己开的单直接出库，也能确认别人的单'], ['ohist', '看已开的单', '包括每单收了多少钱']]],
    ['仓库', [['stock', '看库存', '各款还剩多少'], ['po', '叫货', ''], ['rcv', '入库', ''], ['move', '调货', '花店 ↔ 16街'], ['ck', '盘点', ''], ['srec', '看仓库记录', '']]],
    ['敏感', [['ledger', '账本', '收款、欠账、进价'], ['audit', '改动记录', '']]],
  ];
  const DEPS = { po: ['stock'], rcv: ['stock'], move: ['stock'], ck: ['stock'], ordok: ['ord'] };
  const css = `
#acctbtn{font:600 14px var(--font-body,system-ui);padding:0 9px;min-height:38px;border-radius:99px;border:1px solid var(--line,#ddd);background:var(--panel,#fff);color:var(--fg,#111);cursor:pointer;white-space:nowrap;max-width:9em;overflow:hidden;text-overflow:ellipsis}
#acctbtn.out{background:var(--brand,#0f6656);color:var(--brand-fg,#fff);border-color:var(--brand,#0f6656)}
#acctp{position:fixed;inset:0;z-index:60;background:var(--bg,#f6f5f1);overflow:auto}
#acctp .in{max-width:560px;margin:0 auto;padding:16px;display:grid;gap:14px}
#acctp .bar{display:flex;align-items:center;gap:10px;position:sticky;top:0;z-index:1;background:var(--panel,#fff);padding:10px 16px;border-bottom:1px solid var(--line,#ddd)}
#acctp .bar b{font-size:18px}
#acctp,#acctp *{-webkit-tap-highlight-color:transparent}
#acctp .card{background:var(--panel,#fff);border:1px solid var(--line,#ddd);border-radius:14px;padding:14px;display:grid;gap:10px}
#acctp label.f{display:grid;gap:4px;font-size:14px;color:var(--muted,#666)}
#acctp .gbtn{width:100%;font-weight:700}#acctp .or{text-align:center;color:var(--muted,#666);font-size:13px;margin:12px 0 4px}#acctp input[type=email],#acctp input[type=password],#acctp input[type=text]{font:500 17px var(--font-body,system-ui);padding:10px 12px;border:1.5px solid var(--line,#ddd);border-radius:9px;background:var(--panel,#fff);color:var(--fg,#111)}
#acctp input.code{letter-spacing:.4em;font-size:22px;text-align:center}
#acctp .row{display:flex;gap:8px;flex-wrap:wrap;align-items:center}
#acctp .msg{font-size:14px;min-height:1.2em}
#acctp .msg.err{color:#b42318}
#acctp .mem{border:1px solid var(--line,#ddd);border-radius:12px;padding:10px 12px;display:grid;gap:6px}
#acctp .mem summary{cursor:pointer;display:flex;justify-content:space-between;gap:8px;align-items:center;list-style:none}
#acctp .mem summary::-webkit-details-marker{display:none}
#acctp .mem .nm{font-weight:600}
#acctp .mem .em{color:var(--muted,#666);font-size:13px;word-break:break-all}
#acctp .mem .cnt{font-size:12px;padding:2px 8px;border-radius:99px;background:#eee;color:#555;white-space:nowrap}
#acctp .mem .cnt.none{background:#fde7c7;color:#8a4b00}
#acctp .grp{font-size:13px;color:var(--muted,#666);margin-top:6px}
#acctp .pm{display:flex;gap:10px;align-items:flex-start;padding:6px 0;font-size:16px;color:var(--fg,#111)}
#acctp .pm input{width:22px;height:22px;margin:1px 0 0;flex:none;accent-color:var(--brand,#0f6656)}
#acctp .pm small{display:block;color:var(--muted,#666);font-size:13px}
#acctp .hint{color:var(--muted,#666);font-size:14px;margin:0}
#acctp .link{background:none;border:0;color:var(--brand,#0f6656);font:600 14px var(--font-body,system-ui);padding:4px 0;cursor:pointer;text-align:left}
#acctp{overflow-x:hidden}
#acctp .in,#acctp .card,#acctp label.f{grid-template-columns:minmax(0,1fr)}
#acctp input{box-sizing:border-box;width:100%;min-width:0;max-width:100%}
#acctp .pm input,#acctp input[type=checkbox]{width:22px}
#acctp .card>.btn,#acctp .row>.btn{white-space:normal;max-width:100%}
#acctp .msg,#acctp .hint,#acctp b{overflow-wrap:anywhere}
#acctp .bar b{min-width:0}`;
  const el = (t, cls, txt) => { const e = document.createElement(t); if (cls) e.className = cls; if (txt !== undefined) e.textContent = txt; return e; };
  const btn = (txt, cls, fn) => { const b = el('button', 'btn' + (cls ? ' ' + cls : ''), txt); b.type = 'button'; if (fn) b.addEventListener('click', fn); return b; };
  const field = (label, type, opts) => { const f = el('label', 'f', label), i = el('input'); i.type = type; Object.assign(i, opts || {}); f.appendChild(i); return [f, i]; };
  const errText = (er) => {
    const m = String((er && er.message) || er || '');
    if (/Invalid login/i.test(m)) return '邮箱或密码不对。';
    if (/already registered|already been registered/i.test(m)) return '这个邮箱已经注册过了，直接登录。';
    if (/not confirmed/i.test(m)) return '这个邮箱还没验证。';
    if (/expired|invalid.*(otp|token)|Token has expired/i.test(m)) return '验证码不对或过期了，点“重新发送”再试。';
    if (/rate|too many|seconds/i.test(m)) return '发得太频繁了，等一分钟再试。';
    if (/weak|at least/i.test(m)) return '密码太简单了，换一个长一点的。';
    if (/error sending|smtp|sending.*email|email.*not authorized/i.test(m)) return '邮件没发出去：网站的发信设置出了问题（不是你输错了），请告诉老板。（' + m + '）';
    return '没成功：' + m;
  };

  async function init() {
    await A.boot();
    const st = el('style'); st.textContent = css; document.head.appendChild(st);
    const b = el('button'); b.id = 'acctbtn'; b.type = 'button';
    const S = A.session, me = A.me;
    if (!A.api()) { b.textContent = '未连接'; b.disabled = true; }
    else if (!S) { b.textContent = '登录'; b.classList.add('out'); }
    else b.textContent = (me && me.name) || String(S.email || '').split('@')[0] || '我的账号';
    b.addEventListener('click', () => (A.session ? mine() : login()));
    const acts = document.querySelector('.acts'), lb = document.getElementById('langbtn'); if (acts) acts.insertBefore(b, lb && lb.parentNode === acts ? lb.nextSibling : acts.firstChild); else { b.style.cssText = 'position:fixed;top:8px;right:8px;z-index:50'; document.body.appendChild(b); }
  }

  let P = null;
  function shell(title) {
    if (P) P.remove();
    P = el('div'); P.id = 'acctp';
    const bar = el('div', 'bar'); bar.append(btn('返回', '', close), el('b', '', title));
    const inn = el('div', 'in'); P.append(bar, inn); document.body.appendChild(P); document.body.style.overflow = 'hidden';
    return inn;
  }
  function close() { if (P) { P.remove(); P = null; } document.body.style.overflow = ''; }

  // ---------- 登录 ----------
  // 用 Google 账号登录 / 注册（第一次用就是注册；名字用 Google 上的名字，以后可以改）
  function gBtn(say) {
    // 安卓 App 里 Google 不让登录（它不允许在 App 内嵌网页里登录）：提示用邮箱；用 Google 注册的人点“忘记密码”设一个密码就能登录
    const b = btn('用 Google 账号登录', 'gbtn', async () => {
      b.disabled = true; say('正在打开 Google…');
      try { if ((await A.api().signInGoogle()) === 'app') { b.disabled = false; say('在打开的页面里选你的 Google 账号，选好会自动回到 App。'); } }
      catch (er) { b.disabled = false; say(er && er.code === 'needupdate' ? 'App 要更新到 1.0.16 或更新的版本才能用 Google 登录。现在可以先用邮箱登录。' : /not enabled|provider/i.test(String(er && er.message)) ? 'Google 登录还没开通，先用邮箱登录。' : errText(er), true); }
    });
    return b;
  }
  function login(email) {
    const inn = shell('登录'), c = el('div', 'card');
    const [fE, iE] = field('邮箱', 'email', { autocomplete: 'email', value: email || '' });
    const [fP, iP] = field('密码', 'password', { autocomplete: 'current-password' });
    const msg = el('div', 'msg'), say = (t, err) => { msg.textContent = t; msg.classList.toggle('err', !!err); };
    const go = btn('登录', 'primary', async () => {
      const e = iE.value.trim(), p = iP.value;
      if (!/^\S+@\S+\.\S+$/.test(e)) { say('邮箱格式不对。', true); return; }
      if (!p) { say('请输入密码。', true); return; }
      go.disabled = true; say('正在登录…');
      try { await A.api().signIn(e, p); location.reload(); }
      catch (er) {
        if (/not confirmed/i.test(String(er && er.message))) { try { await A.api().resend(e); } catch (x) {} codeStep(e, '这个邮箱还没验证。新的验证码已经发到你的邮箱，填进来就行。'); return; }
        say(errText(er), true);
      }
      go.disabled = false;
    });
    iP.addEventListener('keydown', (ev) => { if (ev.key === 'Enter') go.click(); });
    c.append(fE, fP, go, msg, btn('忘记密码？', 'link', () => forgot(iE.value.trim())), el('div', 'or', '或者'), gBtn(say));
    const alt = el('div', 'card');
    alt.append(btn('第一次用？注册新账号', '', () => signup()), el('p', 'hint', '不登录也能看商品。注册后要等老板给你开权限，才能开单、看库存这些。'));
    inn.append(c, alt); (email ? iP : iE).focus();
  }

  // ---------- 注册：名字、邮箱、密码、再输一次密码 → 邮箱验证码 ----------
  function signup() {
    const inn = shell('注册新账号'), c = el('div', 'card');
    const [fN, iN] = field('名字（大家看到的，比如 妈妈、小王）', 'text', { maxLength: 20, autocomplete: 'nickname' });
    const [fE, iE] = field('邮箱（会收到验证码）', 'email', { autocomplete: 'email' });
    const [fP, iP] = field('密码（至少 8 位）', 'password', { autocomplete: 'new-password' });
    const [fP2, iP2] = field('再输一次密码', 'password', { autocomplete: 'new-password' });
    const msg = el('div', 'msg'), say = (t, err) => { msg.textContent = t; msg.classList.toggle('err', !!err); };
    const go = btn('注册，发验证码', 'primary', async () => {
      const n = iN.value.trim(), e = iE.value.trim(), p = iP.value;
      if (!n) { say('请填名字。', true); return; }
      if (!/^\S+@\S+\.\S+$/.test(e)) { say('邮箱格式不对。', true); return; }
      if (p.length < 8) { say('密码至少 8 位。', true); return; }
      if (p !== iP2.value) { say('两次输入的密码不一样。', true); return; }
      go.disabled = true; say('正在注册…');
      try {
        const r = await A.api().signUp(e, p, n);
        if (r && r.session) { location.reload(); return; }
        if (r && r.user && Array.isArray(r.user.identities) && !r.user.identities.length) { say('这个邮箱已经注册过了，直接登录。', true); go.disabled = false; return; }
        codeStep(e, '验证码已经发到 ' + e + '。没收到的话看看垃圾邮件。');
      } catch (er) { say(errText(er), true); go.disabled = false; }
    });
    c.append(gBtn(say), el('div', 'or', '或者用邮箱注册'), fN, fE, fP, fP2, go, msg);
    const alt = el('div', 'card'); alt.append(btn('已经有账号？去登录', '', () => login()));
    inn.append(c, alt); iN.focus();
  }
  function codeStep(email, note) {
    const inn = shell('填验证码'), c = el('div', 'card');
    c.appendChild(el('p', 'hint', note));
    const [fC, iC] = field('验证码', 'text', { inputMode: 'numeric', autocomplete: 'one-time-code', maxLength: 10, className: 'code' });
    const msg = el('div', 'msg'), say = (t, err) => { msg.textContent = t; msg.classList.toggle('err', !!err); };
    const go = btn('确认', 'primary', async () => {
      const t = iC.value.replace(/\s/g, ''); if (!/^\d{6,10}$/.test(t)) { say('验证码是邮件里的数字。', true); return; }
      go.disabled = true; say('正在确认…');
      try { await A.api().verify(email, t, 'signup'); say('注册好了！'); setTimeout(() => location.reload(), 500); }
      catch (er) { say(errText(er), true); go.disabled = false; }
    });
    let last = Date.now();
    const re = btn('重新发送验证码', '', async () => {
      const wait = 60 - Math.round((Date.now() - last) / 1000); if (wait > 0) { say(`等 ${wait} 秒再发。`, true); return; }
      try { await A.api().resend(email); last = Date.now(); say('又发了一封，看看邮箱。'); } catch (er) { say(errText(er), true); }
    });
    iC.addEventListener('keydown', (ev) => { if (ev.key === 'Enter') go.click(); });
    c.append(fC, go, re, msg); inn.appendChild(c); iC.focus();
  }

  // ---------- 忘记密码：发验证码 → 设新密码 ----------
  function forgot(email) {
    const inn = shell('重设密码'), c = el('div', 'card');
    const [fE, iE] = field('注册时的邮箱', 'email', { autocomplete: 'email', value: email || '' });
    const msg = el('div', 'msg'), say = (t, err) => { msg.textContent = t; msg.classList.toggle('err', !!err); };
    const box = el('div'); box.style.cssText = 'display:grid;gap:10px'; box.hidden = true;
    const [fC, iC] = field('邮件里的验证码', 'text', { inputMode: 'numeric', autocomplete: 'one-time-code', maxLength: 10, className: 'code' });
    const [fP, iP] = field('新密码（至少 8 位）', 'password', { autocomplete: 'new-password' });
    const [fP2, iP2] = field('再输一次新密码', 'password', { autocomplete: 'new-password' });
    const send = btn('发验证码', 'primary', async () => {
      const e = iE.value.trim(); if (!/^\S+@\S+\.\S+$/.test(e)) { say('邮箱格式不对。', true); return; }
      send.disabled = true;
      try { await A.api().resetPw(e); box.hidden = false; send.textContent = '重新发送'; say('验证码已经发到邮箱。'); iC.focus(); } catch (er) { say(errText(er), true); }
      send.disabled = false;
    });
    const ok = btn('设好新密码', 'primary', async () => {
      const e = iE.value.trim(), t = iC.value.replace(/\s/g, '');
      if (!/^\d{6,10}$/.test(t)) { say('验证码是邮件里的数字。', true); return; }
      if (iP.value.length < 8) { say('密码至少 8 位。', true); return; }
      if (iP.value !== iP2.value) { say('两次输入的密码不一样。', true); return; }
      ok.disabled = true;
      try { await A.api().verify(e, t, 'recovery'); await A.api().updatePw(iP.value); say('密码改好了，已经登录。'); setTimeout(() => location.reload(), 600); }
      catch (er) { say(errText(er), true); ok.disabled = false; }
    });
    box.append(fC, fP, fP2, ok);
    c.append(fE, send, box, msg, btn('想起来了，去登录', 'link', () => login(iE.value.trim())));
    inn.appendChild(c); iE.focus();
  }

  // ---------- 我的账号 ----------
  const LABEL = {}; for (const [, ps] of GROUPS) for (const [k, t] of ps) LABEL[k] = t;
  async function mine() {
    const inn = shell('我的账号'), S = A.session, me = A.me || {};
    const c = el('div', 'card');
    c.append(el('b', '', `${me.name || '（还没填名字）'}${A.isOwner() ? ' · 老板' : ''}`), el('div', 'hint', S.email || ''));
    const ps = A.isOwner() ? [] : A.perms();
    if (!A.isOwner()) c.appendChild(el('p', 'hint', ps.length ? '你的权限：' + ps.map((k) => LABEL[k] || k).join('、') : '老板还没给你开权限，现在只能看商品。'));
    const [fN, iN] = field('改名字', 'text', { maxLength: 20, value: me.name || '' });
    const msg = el('div', 'msg'), row = el('div', 'row');
    row.append(btn('保存名字', '', async () => { try { await A.api().rpc('set_my_name', { p_name: iN.value }); msg.textContent = '保存了。'; } catch (e) { msg.textContent = '没保存成。'; } }),
      btn('退出登录', '', async () => { try { await A.clearCache(); } catch (e) {} await A.api().signOut(); location.reload(); }));
    c.append(fN, row, msg); inn.appendChild(c);
    if (A.isOwner()) { await people(inn); importer(inn); }
  }

  // ---------- 老板：人员和权限 ----------
  async function people(inn) {
    const c = el('div', 'card'); c.appendChild(el('b', '', '人员和权限'));
    c.appendChild(el('p', 'hint', '每个人注册后都在这里，默认只能看商品。点开一个人，勾上就马上有这个权限，取消就马上没有。'));
    const list = el('div'); list.style.cssText = 'display:grid;gap:10px'; c.appendChild(list);
    const msg = el('div', 'msg'); c.appendChild(msg); inn.appendChild(c);
    const open = new Set();
    async function render() {
      let ms = [];
      try { ms = await A.api().members(); } catch (e) { msg.textContent = '读不到人员表。'; return; }
      list.textContent = '';
      ms = ms.filter((m) => !m.is_owner).sort((a, b) => ((a.perms || []).length === 0) - ((b.perms || []).length === 0) || String(b.at).localeCompare(String(a.at)));
      if (!ms.length) list.appendChild(el('p', 'hint', '还没有人注册。让大家打开网站，点右上角“登录” → “注册新账号”。'));
      for (const m of ms) {
        const have = new Set(m.perms || []);
        const d = el('details', 'mem'); d.open = open.has(m.uid); d.addEventListener('toggle', () => { if (d.open) open.add(m.uid); else open.delete(m.uid); });
        const sm = el('summary'), left = el('div');
        left.append(el('div', 'nm', m.name || String(m.email).split('@')[0]), el('div', 'em', m.email));
        sm.append(left, el('span', 'cnt' + (have.size ? '' : ' none'), have.size ? `${have.size} 项权限` : '只能看商品'));
        d.appendChild(sm);
        const save = async (next, note) => {
          try { await A.api().rpc('set_perms', { p_uid: m.uid, p_perms: [...next] }); msg.textContent = note; msg.classList.remove('err'); }
          catch (e) { msg.textContent = '没改成，请再试一次。'; msg.classList.add('err'); }
          render();
        };
        for (const [g, ps] of GROUPS) {
          d.appendChild(el('div', 'grp', g));
          for (const [k, t, sub] of ps) {
            const lab = el('label', 'pm'), cb = el('input'); cb.type = 'checkbox'; cb.checked = have.has(k);
            const tx = el('span', '', t); if (sub) tx.appendChild(el('small', '', sub));
            lab.append(cb, tx); d.appendChild(lab);
            cb.addEventListener('change', () => {
              const next = new Set(have), extra = [];
              if (cb.checked) { next.add(k); for (const x of DEPS[k] || []) if (!next.has(x)) { next.add(x); extra.push(LABEL[x]); } } else next.delete(k);
              const who = m.name || m.email;
              save(next, cb.checked ? `${who}：加上“${t}”${extra.length ? '，也一起加上“' + extra.join('、') + '”（不要的话可以取消）' : ''}。` : `${who}：去掉“${t}”。`);
            });
          }
        }
        if (have.size) {
          let arm = 0; const clr = btn('全部取消（变回只能看商品）', '');
          clr.addEventListener('click', () => { if (Date.now() - arm > 4000) { arm = Date.now(); clr.textContent = '再点一次确认'; return; } save(new Set(), `${m.name || m.email}：权限全部取消了。`); });
          d.appendChild(clr);
        }
        list.appendChild(d);
      }
    }
    await render();
  }

  // 老板：把旧网站（Claude 版）导出的资料包导进来（只在搬家时用一次）
  function importer(inn) {
    const c = el('div', 'card'); c.appendChild(el('b', '', '导入旧网站的资料'));
    c.appendChild(el('p', 'hint', '搬家时用一次：选 Claude 给你的资料包（.zip），库存、开单、账本、上传的照片会一起导进来。已经有的同一条会被覆盖。'));
    const inp = el('input'); inp.type = 'file'; inp.accept = '.zip,application/zip'; inp.hidden = true;
    const msg = el('div', 'msg');
    const go = btn('选资料包导入', '', () => inp.click());
    inp.addEventListener('change', async () => {
      const f = inp.files && inp.files[0]; inp.value = ''; if (!f) return;
      go.disabled = true; msg.textContent = '正在打开资料包…';
      try {
        if (!window.JSZip) await new Promise((res, rej) => { const s = document.createElement('script'); s.src = 'https://cdn.jsdelivr.net/npm/jszip@3.10.1/dist/jszip.min.js'; s.onload = res; s.onerror = () => rej(new Error('解压程序没下载成功')); document.head.appendChild(s); });
        const z = await window.JSZip.loadAsync(f), api = A.api();
        const dj = z.file('docs.json'); if (!dj) throw new Error('资料包里没有 docs.json');
        const D = JSON.parse(await dj.async('string'));
        let n = 0;
        for (const ns of Object.keys(D)) {
          const rows = []; for (const [col, docs] of Object.entries(D[ns])) for (const [id, data] of Object.entries(docs)) rows.push({ col, id, data });
          msg.textContent = `正在导入资料（${ns === 'ledger' ? '账本' : '店铺'}，${rows.length} 条）…`;
          await api.putMany(ns, rows); n += rows.length;
        }
        const files = Object.values(z.files).filter((x) => !x.dir && x.name.startsWith('assets/'));
        let k = 0;
        for (const x of files) {
          const name = x.name.slice(7), ext = (name.match(/\.(\w+)$/) || [])[1];
          const type = { png: 'image/png', webp: 'image/webp', gif: 'image/gif', pdf: 'application/pdf' }[ext] || 'image/jpeg';
          const blob = new Blob([await x.async('arraybuffer')], { type });
          await api.uploadAs(name.replace(/\.(jpg|jpeg|png|webp|gif|pdf)$/i, ''), blob); k++;
          if (k % 5 === 0) msg.textContent = `正在上传照片 ${k}/${files.length}…`;
        }
        msg.textContent = `导入好了：${n} 条资料、${k} 张照片。刷新页面就能看到。`;
      } catch (e) { msg.textContent = '没导入成功：' + ((e && e.message) || e) + '。可以再试一次（重复导入不会多出来）。'; msg.classList.add('err'); }
      go.disabled = false;
    });
    c.append(go, inp, msg); inn.appendChild(c);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
