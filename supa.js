// 家有老墨 B · 独立版：用 Supabase 实现原来网页用的 window.claude.use(...)，原来的程序基本不用改。
// 需要先有 window.SUPA_CFG = {url, key}（config.js）和 supabase-js；页面用 window.APP_NS 区分 'shop' / 'ledger'。
(function () {
  'use strict';
  // 有的设备不在本机留资料：只留登录、语言、几样设置，别的只放在内存里，关掉就没了（记号 lite；没有记号的设备一切照旧）
  const LITE = (() => {
    const KEEP = /^(sb-|sk\||lite$|lang$|prnHost$|prnDev$|prnW$|booting$|bootfail$|scgeo$|sczoom|camid$|camlab$|gemUntil$|gemFails$)/, SP = window.Storage && Storage.prototype, M = new Map();
    let on = false, set = false; try { on = localStorage.getItem('lite') === '1'; } catch (e) {}
    const G = SP && SP.getItem, P = SP && SP.setItem, D = SP && SP.removeItem, mine = (t) => { try { return on && t === window.localStorage; } catch (e) { return false; } };
    const hook = () => { if (set || !SP) return; set = true;
      SP.getItem = function (k) { return mine(this) && !KEEP.test(k) ? (M.has(String(k)) ? M.get(String(k)) : null) : G.call(this, k); };
      SP.setItem = function (k, v) { if (mine(this) && !KEEP.test(k)) M.set(String(k), String(v)); else P.call(this, k, v); };
      SP.removeItem = function (k) { if (mine(this)) M.delete(String(k)); D.call(this, k); }; };
    const wipe = (keep) => { // 已经存下的清掉；keep = 正开着的这一次还要用，先搬进内存
      try { for (const k of Object.keys(localStorage)) if (!KEEP.test(k)) { if (keep && !M.has(k)) M.set(k, G.call(localStorage, k)); D.call(localStorage, k); } } catch (e) {}
      try { if (window.caches) caches.open('lite').then(() => { try { const c = navigator.serviceWorker && navigator.serviceWorker.controller; if (c) c.postMessage({ lite: 1 }); } catch (e) {} return Promise.all(['blobs-v1', 'imgs-v1'].map((n) => caches.delete(n)).concat(caches.keys().then((ks) => Promise.all(ks.filter((n) => n.startsWith('shell-')).map((n) => caches.open(n).then((c) => c.keys().then((qs) => Promise.all(qs.filter((q) => /\/(data|tags|who)\.json$/.test(new URL(q.url).pathname)).map((q) => c.delete(q)))))))))); }).catch(() => {}); } catch (e) {}
      try { IDB.wipe(); } catch (e) {} };
    if (on) { hook(); setTimeout(() => { wipe(false); }, 0); setTimeout(() => wipe(false), 8000); }
    return { get on() { return on; }, set(v) { v = !!v; if (v === on) return; if (v && !navigator.onLine) return; // 没网时先不动，可能有还没传上去的
      if (v) { on = true; hook(); try { P.call(localStorage, 'lite', '1'); } catch (e) {} wipe(true); setTimeout(() => wipe(true), 8000); }
      else { on = false; try { D.call(localStorage, 'lite'); } catch (e) {} for (const [k, x] of M) try { P.call(localStorage, k, x); } catch (e) {} M.clear(); try { caches.delete('lite').then(() => { const c = navigator.serviceWorker && navigator.serviceWorker.controller; if (c) c.postMessage({ lite: 0 }); }).catch(() => {}); } catch (e) {} } } };
  })();
  window.__lite = LITE;
  const CFG = window.SUPA_CFG || {};
  const NS = window.APP_NS || 'shop';
  // 暂停使用：后台回 423 = 现在不开放。盖住整页，隔一会儿再问；放开了自己恢复，手机里没传完的都还在（这期间一律当没网）
  const MT = (() => {
    const RE = /\/(rest|storage|functions)\/v1\//, LSG = (k) => { try { return localStorage.getItem(k); } catch (e) { return null; } };
    let wj = null, wp = null, on = false, okd = false, hurt = false, busy = null, tm = 0, pt = 0, pl = 0, el = null, had = !!LSG('mt');
    const arm = () => { wp = new Promise((q, j) => { wj = j; }); wp.catch(() => {}); }; arm();
    const M = { tok: null, get wait() { return wp; }, back: null, RE, get on() { return on; }, hurt() { if (on) hurt = true; }, ok() { okd = true; if (!on && had) over(); }, set, ask, ping };
    function show() {
      if (!el) {
        const es = LSG('lang') === 'es'; el = document.createElement('div'); el.id = 'mtp'; el.className = 'noi18n'; el.setAttribute('role', 'alert');
        el.style.cssText = 'position:fixed;inset:0;z-index:2147483647;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:10px;padding:24px;text-align:center;background:#f3f3f5;color:#111;font:400 17px/1.5 system-ui,sans-serif;touch-action:none;user-select:none';
        const a = document.createElement('b'), b = document.createElement('div'); a.style.cssText = 'font-size:26px;font-weight:700'; b.style.color = '#666'; a.textContent = es ? 'En mantenimiento' : '维护中'; b.textContent = es ? 'Espera un momento, por favor' : '请等待'; el.append(a, b);
      }
      if (!el.isConnected) document.documentElement.appendChild(el);
      try { localStorage.removeItem('booting'); } catch (e) {} // 停着的时候关掉再开，不算“上次没打开成功”
      try { if (document.activeElement && document.activeElement.blur) document.activeElement.blur(); document.body.inert = true; } catch (e) {}
    }
    function hide() { if (el) el.remove(); try { document.body.inert = false; } catch (e) {} }
    function over() { // 停了多久，排着队等打印的就顺延多久
      const ms = Date.now() - (Number(LSG('mt')) || Date.now()); had = false;
      for (const k of ['prn_pend', 'prn_watch']) try { const a = JSON.parse(LSG(k) || 'null'); if (Array.isArray(a) && ms > 0) localStorage.setItem(k, JSON.stringify(a.map((x) => (x && x.at ? Object.assign({}, x, { at: new Date(Date.parse(x.at) + ms).toISOString() }) : x)))); } catch (e) {}
      try { localStorage.removeItem('mt'); sessionStorage.removeItem('skr'); } catch (e) {}
    }
    const next = () => { clearTimeout(tm); if (on) tm = setTimeout(() => { if (document.visibilityState === 'hidden') next(); else ask().then(next); }, 15000 + Math.random() * 3000); };
    function set(v) {
      if (v) { if (on) return; on = true; if (!had) { had = true; try { localStorage.setItem('mt', String(Date.now())); } catch (e) {} } if (!okd) hurt = true; wj(new TypeError('Failed to fetch')); show(); next(); return; }
      okd = true; if (had) over(); if (!on) return; on = false; arm(); clearTimeout(tm);
      if (hurt) { location.reload(); return; } // 打开的时候就锁着，资料没读全：重新打开一次
      hide(); window.dispatchEvent(new Event('online')); if (M.back) M.back();
    }
    function ask() { // true 还没开放，false 开放了，null 没问到
      return busy || (busy = (async () => {
        const c = new AbortController(), k = setTimeout(() => c.abort(), 8000);
        try {
          const t = M.tok ? await M.tok() : ''; if (t === null) return null;
          const r = await fetch(CFG.url + '/rest/v1/docs?select=id&limit=1', { headers: { apikey: CFG.key, Authorization: 'Bearer ' + (t || CFG.key) }, cache: 'no-store', signal: c.signal });
          if (r.status === 423) { set(true); return true; } if (r.ok) { set(false); return false; } return null;
        } catch (e) { return null; } finally { clearTimeout(k); busy = null; }
      })());
    }
    function ping() { clearTimeout(pt); pt = setTimeout(() => { pl = Date.now(); ask().then(() => { try { window.dispatchEvent(new Event('mtping')); } catch (e) {} }); }, Math.max(100 + Math.random() * 700, pl + 3000 - Date.now())); } // 后台说有变化：自己去问一次才算数
    M.first = async () => { if (!on) return; const r = await ask(); if (r === null) { on = false; clearTimeout(tm); hide(); } else if (r) hurt = true; }; // 上次关掉时还没开放：打开先盖着，问清楚
    if (had) { on = true; show(); next(); }
    document.addEventListener('visibilitychange', () => { if (on && document.visibilityState === 'visible') ask(); });
    window.addEventListener('online', () => { if (on) ask(); });
    window.__MT = M; return M;
  })();
  const ALL = ['ord', 'ordok', 'ohist', 'stock', 'po', 'rcv', 'move', 'ck', 'srec', 'up', 'edit', 'apv', 'ledger', 'audit', 'prn', 'prt', 'scr'];
  const WR = ['ord', 'ordok', 'rcv', 'move', 'ck', 'po', 'up', 'edit', 'apv'];
  window.BLOB = (CFG.url || '') + '/storage/v1/object/public/assets/';
  const GCID = '1073094206351-mt2rjel8i2tjdb3rbsaj15126ll7gc8i.apps.googleusercontent.com'; // Google 登录用的公开编号（网页那个）

  // ---------- 后端接口（测试时可以用 window.__SB_API 换掉） ----------
  function realAPI() {
    // 登录着、凭证刚好到期还没续上：不用“没登录”的身份去问（读回来会是空的）；先等续上，续不上就当没网
    const askF = async (u, o) => {
      const url = String((u && u.url) || u), api = MT.RE.test(url); if (api && MT.on) throw new TypeError('Failed to fetch'); o = LITE.on ? Object.assign({}, o, { cache: 'no-store' }) : o;
      if (SESSION && !OUTING && url.includes('/rest/v1/')) {
        const h = new Headers((o && o.headers) || {}), t = h.get('Authorization');
        if (!t || t === 'Bearer ' + CFG.key) {
          let k = '';
          for (let i = 0; i < 2 && !k; i++) { if (i) await new Promise((r) => setTimeout(r, 700)); try { const r = await Promise.race([sb.auth.getSession(), new Promise((q) => setTimeout(() => q(null), 6000))]); const s = r && r.data && r.data.session; if (s && s.user && s.user.id === SESSION.uid) k = s.access_token; } catch (e) {} }
          if (!k) throw new TypeError('Failed to fetch: login renewing');
          h.set('Authorization', 'Bearer ' + k); o = Object.assign({}, o, { headers: h });
        }
      }
      const wr = !/^(GET|HEAD)$/i.test((o && o.method) || (u && u.method) || 'GET'); let r; // 正在写的有几件（换新版前要等它写完）
      if (wr) window.__wr = (window.__wr || 0) + 1; try { r = await fetch(u, o); } finally { if (wr) window.__wr--; }
      if (r.status >= 400 && r.status < 500 && url.includes('grant_type=refresh_token')) { let j = null; try { j = await r.clone().json(); } catch (e) {} if (j && (j.error_code || j.code) === 'user_banned') await goneMe(); }
      if (api) {
        if (r.status === 423) { MT.set(true); throw new TypeError('Failed to fetch'); }
        if (r.ok) { if (url.includes('/rest/v1/')) MT.ok(); } else if (/40[013]/.test(r.status) && !url.includes('/rest/v1/') && (await MT.ask())) throw new TypeError('Failed to fetch'); // 图片、小程序不会回 423：被拒了就去问一下是不是暂停了
      }
      return r;
    };
    const sb = window.supabase.createClient(CFG.url, CFG.key, { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true }, global: { fetch: askF } });
    const chk = (r) => { if (r.error) throw r.error; return r.data; };
    MT.tok = async () => { const r = await Promise.race([sb.auth.getSession(), new Promise((q) => setTimeout(() => q(null), 6000))]), s = r && r.data && r.data.session; return s ? s.access_token : r && !SESSION ? '' : null; };
    return {
      // 打开时网慢、登录凭证正好要续期：以前会当成“没登录”（其实没掉）。现在多等几次；还是连不上，就先按手机里记着的账号显示，网通了自动刷新
      async session() {
        const KEY = 'sb-' + String(CFG.url || '').replace(/^https?:\/\//, '').split('.')[0] + '-auth-token';
        const stored = () => { try { const v = JSON.parse(localStorage.getItem(KEY) || 'null'); return v && v.refresh_token ? v : null; } catch (e) { return null; } };
        for (let i = 0; i < 3; i++) {
          let r = null;
          try { r = await Promise.race([sb.auth.getSession(), new Promise((res) => setTimeout(() => res('slow'), 8000))]); } catch (e) { r = null; }
          const u = r && r !== 'slow' && r.data && r.data.session && r.data.session.user;
          if (u) return { uid: u.id, email: u.email || '' };
          if (!stored()) return null; // 真的没登录 / 已经退出
          if (r === 'slow') break;
          await new Promise((res) => setTimeout(res, 1200 * (i + 1)));
        }
        const v = stored(); let u = v && v.user;
        if (!u) { try { u = JSON.parse(localStorage.getItem(KEY + '-user') || 'null'); u = u && (u.user || u); } catch (e) { u = null; } }
        return u && u.id ? { uid: u.id, email: u.email || '', stale: true } : null;
      },
      async renew() { const r = await sb.auth.refreshSession(); if (r.error) throw r.error; }, // 登录还算不算数，问一次后台
      onAuth(cb) { sb.auth.onAuthStateChange((ev) => cb(ev)); },
      // 后台小程序（Edge Function），比如用 Google 模型读手写单
      async fn(name, body) { const { data, error } = await sb.functions.invoke(name, { body }); if (error) { let st = 0, code = ''; try { st = (error.context && error.context.status) || 0; } catch (e) {} try { const j = await error.context.json(); code = j && j.error || ''; } catch (e) {} throw { status: st, code: code || (st ? 'http' + st : 'net'), message: error.message }; } return data; },
      async me(uid) { return chk(await sb.from('members').select('uid,name,is_owner,perms,at').eq('uid', uid).maybeSingle()); },
      async listCol(ns, col) {
        const out = [];
        for (let from = 0; ; from += 1000) {
          const d = chk(await sb.from('docs').select('id,data').eq('ns', ns).eq('col', col).order('id').range(from, from + 999));
          out.push(...d); if (d.length < 1000) break;
        }
        return out;
      },
      // 每套资料的“指纹”（col_sig，照现有权限规则算，只回指纹不回资料）：回到网页时先比指纹，变了才整套重下
      // 每条资料的指纹（col_rows，照权限规则；按编号排好，每次最多 1000 条，分页拿）
      async rowSigs(ns, col) {
        const out = [];
        for (let from = 0; ; from += 1000) {
          const d = chk(await sb.rpc('col_rows', { p_ns: ns, p_col: col }).range(from, from + 999)) || [];
          out.push(...d); if (d.length < 1000) break;
        }
        return out;
      },
      async getMany(ns, col, ids) { const out = []; for (let i = 0; i < ids.length; i += 100) out.push(...(chk(await sb.from('docs').select('id,data').eq('ns', ns).eq('col', col).in('id', ids.slice(i, i + 100))) || [])); return out; },
      async sigs(ns, cols) { const d = chk(await sb.rpc('col_sig', { p_ns: ns, p_cols: cols })); const m = new Map(); for (const r of d || []) m.set(r.col, r.sig); return m; },
      async getDoc(ns, col, id) { const d = chk(await sb.from('docs').select('data').eq('ns', ns).eq('col', col).eq('id', id).maybeSingle()); return d ? d.data : null; },
      async put(ns, col, id, data) { chk(await sb.from('docs').upsert({ ns, col, id, data, upd: new Date().toISOString() })); },
      async swap(ns, col, id, data, k, v) { const d = chk(await sb.from('docs').update({ data, upd: new Date().toISOString() }).eq('ns', ns).eq('col', col).eq('id', id).eq('data->>' + k, v).select('id')); return !!(d && d.length); }, // 那一格还是 v 才写
      async del(ns, col, id) { chk(await sb.from('docs').delete().eq('ns', ns).eq('col', col).eq('id', id)); },
      subscribe(ns, cb, onStatus) {
        const h = (p) => {
          if (p.eventType === 'DELETE') { const o = p.old || {}; if (o.ns && o.ns !== ns) return; cb({ type: 'del', col: o.col, id: o.id }); return; }
          const r = p.new || {}; if (r.ns !== ns) return; cb({ type: 'put', col: r.col, id: r.id, data: r.data });
        };
        const f = { schema: 'public', table: 'docs', filter: 'ns=eq.' + ns };
        sb.channel('docs-' + ns) // 删除事件不能按条件筛，单独订阅、自己看是不是这个空间的
          .on('postgres_changes', Object.assign({ event: 'INSERT' }, f), h)
          .on('postgres_changes', Object.assign({ event: 'UPDATE' }, f), h)
          .on('postgres_changes', { event: 'DELETE', schema: 'public', table: 'docs' }, h)
          .on('broadcast', { event: 'mt' }, () => cb({ type: 'mt' }))
          .on('broadcast', { event: 'me' }, (m) => cb({ type: 'me', h: m && m.payload && m.payload.h }))
          .subscribe((st) => onStatus && onStatus(st));
      },
      async putMany(ns, rows) { for (let i = 0; i < rows.length; i += 200) chk(await sb.from('docs').upsert(rows.slice(i, i + 200).map((r) => ({ ns, col: r.col, id: r.id, data: r.data, upd: new Date().toISOString() })))); },
      async uploadAs(name, blob) { const r = await sb.storage.from('assets').upload(name, blob, { contentType: blob.type || 'image/jpeg', cacheControl: '31536000', upsert: false }); if (r.error && !/exist|duplicate|409/i.test(String(r.error.message || '') + ' ' + String(r.error.statusCode || r.error.status || ''))) throw r.error; }, // 已经传过的同一张照片就跳过
      async ping() { const c = new AbortController(), t = setTimeout(() => c.abort(), 5000); try { const r = await sb.from('docs').select('id').limit(1).abortSignal(c.signal); if (r.error && /fetch|network|abort/i.test(String(r.error.message))) throw r.error; } finally { clearTimeout(t); } },
      async members() { const r = await sb.rpc('members_full'); if (!r.error && Array.isArray(r.data) && r.data.length) return r.data; return chk(await sb.from('members').select('uid,name,is_owner,perms,at').order('at')) || []; }, // 邮箱只有老板拿得到
      async rpc(name, args) { return chk(await sb.rpc(name, args)); },
      async tok() { const r = await sb.auth.getSession(); return (r && r.data && r.data.session && r.data.session.access_token) || ''; },
      async upload(name, blob) { chk(await sb.storage.from('assets').upload(name, blob, { contentType: blob.type || 'application/octet-stream', cacheControl: '31536000', upsert: false })); },
      async removeAsset(name) { try { await sb.storage.from('assets').remove([name]); } catch (e) {} },
      async signIn(email, pw) { chk(await sb.auth.signInWithPassword({ email, password: pw })); },
      async signInGoogle() {
        // 安卓 App 里：Google 不让在 App 里面的网页登录，交给手机浏览器的小窗，登好自动跳回 App（1.0.16 起）
        const C = window.Capacitor, P = C && C.isNativePlatform && C.isNativePlatform() ? (C.Plugins && C.Plugins.JylOcr) || window.__jylNative : null;
        if (P) {
          // 1.0.21 起：直接用手机上的 Google 账号（不跳网页）；不行再走浏览器小窗
          try {
            const raw = rid() + rid();
            const h = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(raw))), (b) => b.toString(16).padStart(2, '0')).join('');
            const r = await P.googleSignIn({ clientId: GCID, nonce: h });
            if (r && r.idToken) { chk(await sb.auth.signInWithIdToken({ provider: 'google', token: r.idToken, nonce: raw })); return 'native'; }
          } catch (e) {
            if (e && e.code === 'cancel') { const x = new Error('cancel'); x.code = 'cancel'; throw x; }
            try { console.warn('native google sign-in', e && e.message); } catch (x) {}
          }
          const d = chk(await sb.auth.signInWithOAuth({ provider: 'google', options: { redirectTo: 'mx.jiayoulaomo.app://login', skipBrowserRedirect: true } }));
          try { await P.openAuth({ url: d.url }); } catch (e) { const x = new Error('needupdate'); x.code = 'needupdate'; throw x; }
          return 'app';
        }
        chk(await sb.auth.signInWithOAuth({ provider: 'google', options: { redirectTo: location.origin + location.pathname } }));
      },
      async signUp(email, pw, name) { return chk(await sb.auth.signUp({ email, password: pw, options: { data: { name } } })); },
      async verify(email, token, type) { return chk(await sb.auth.verifyOtp({ email, token, type })); },
      async resend(email) { chk(await sb.auth.resend({ type: 'signup', email })); },
      async resetPw(email) { chk(await sb.auth.resetPasswordForEmail(email)); },
      async updatePw(pw) { chk(await sb.auth.updateUser({ password: pw })); },
      async signOut() { OUTING = true; await Promise.race([sb.auth.signOut({ scope: 'local' }), new Promise((r) => setTimeout(r, 5000))]); }, // 只退这台设备（默认 global 会把这个账号在所有设备上都退掉）
    };
  }

  const errOf = (e) => {
    const m = String((e && (e.message || e.msg)) || e || '');
    const code = e && (e.code === '42501' || /row-level security|permission denied|violates/i.test(m)) ? 'invalid_argument'
      : /fetch|network|timeout|Failed/i.test(m) ? 'unavailable' : 'invalid_argument';
    return { code, message: m };
  };
  const clone = (v) => (v === undefined || v === null ? v : JSON.parse(JSON.stringify(v)));
  const SEG = /^[A-Za-z0-9_\-.~:@+]+$/;
  function segs(p) { const s = String(p || '').split('/').filter((x) => x !== ''); for (const x of s) if (!SEG.test(x) || x === '.' || x === '..') throw new TypeError('bad path segment: ' + x); return s; }
  const rid = () => { const a = new Uint8Array(10); crypto.getRandomValues(a); return Array.from(a, (b) => b.toString(16).padStart(2, '0')).join(''); };

  let API = null, SESSION = null, ME_ROW = null, booted = null, OUTING = false; // OUTING：自己点了退出，等后台注销完再刷新（不然刷新会把注销请求打断）
  function boot() {
    if (booted) return booted;
    booted = (async () => {
      API = window.__SB_API || (window.supabase && CFG.url ? realAPI() : null);
      if (!API) { if (CFG.url) MT.ask(); return; }
      try { SESSION = await API.session(); } catch (e) { SESSION = null; }
      if (!window.__SB_API) await MT.first();
      if (SESSION) { // 自己的权限：联网时记一份，没网时用记下的
        const k = 'me|' + SESSION.uid;
        let old = null; try { old = JSON.parse(localStorage.getItem(k) || 'null'); } catch (x) { old = null; }
        const keep = (row) => { try { localStorage.setItem(k, JSON.stringify(row)); } catch (e) {} }, lost = (row) => !!(API.renew && old && (old.perms || []).length && !((row && row.perms) || []).length); // lost：原来有、现在一样都没有
        const fetchMe = API.me(SESSION.uid).then((row) => { if (!lost(row)) keep(row); return row; });
        const seen = (row) => { const sig = (r) => JSON.stringify(r ? [!!r.is_owner, (r.perms || []).slice().sort()] : null); if (sig(row) !== sig(old)) { const back = () => { keep(row); location.reload(); }; if (lost(row)) API.renew().then(back, () => { // 没问成（多半是刷新打断的）：先不记，再来一次；还不成就照旧
              let n = 1; try { n = +sessionStorage.getItem('mr') || 0; sessionStorage.setItem('mr', n ? '' : '1'); } catch (e) {} if (n) back(); else location.reload(); }); else back(); } else ME_ROW = row; };
        MT.back = () => API.me(SESSION.uid).then((row) => { old = ME_ROW; seen(row); }).catch(() => {}); // 放开以后再核对一次权限
        if (old) { // 手机里记着上次的权限：先用它马上打开，后台再核对；权限变了就重新打开一次
          ME_ROW = old; fetchMe.then(seen).catch(() => {});
        } else {
          try { ME_ROW = await fetchMe; } catch (e) { ME_ROW = null; }
        }
      }
      if (API.onAuth) API.onAuth((ev) => { if ((ev === 'SIGNED_IN' || ev === 'TOKEN_REFRESHED') && SESSION && SESSION.stale) { SESSION.stale = false; location.reload(); return; } if (ev === 'SIGNED_IN' && !SESSION) location.reload(); if (ev === 'SIGNED_OUT' && SESSION && !OUTING) location.reload(); });
      startRealtime();
    })();
    return booted;
  }
  // 这个账号的登录不算数了：这台设备上存着的（登录、资料、没交的单）全部清掉，回到没登录的样子
  let GONE = null;
  function goneMe() {
    return GONE || (GONE = (async () => {
      OUTING = true; const SP = window.Storage && Storage.prototype, rm = SP && SP.removeItem;
      const wipe = () => { try { for (const k of Object.keys(localStorage)) if (k !== 'lang' && k !== 'lite') rm.call(localStorage, k); } catch (e) {} try { sessionStorage.clear(); } catch (e) {} };
      if (SP) SP.setItem = function () {}; // 刷新之前别再存回去
      await Promise.race([Promise.all([IDB.clear(), window.caches ? caches.delete('share-v1').catch(() => {}) : 0]), new Promise((r) => setTimeout(r, 3000))]);
      wipe(); location.reload(); // 登录最后才清：中途被别的刷新打断的话，下次打开会从头再来一遍
    })());
  }
  let meT = 0;
  async function askMe(h) { // 后台说“某个账号有变动”：是自己的才去问，一分钟最多一次
    if (!SESSION || !API.renew || !h || Date.now() - meT < 60000) return;
    try { const d = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(SESSION.uid))); if (Array.from(d, (b) => b.toString(16).padStart(2, '0')).join('').slice(0, 24) !== h) return; meT = Date.now(); await API.renew(); } catch (e) {}
  }
  const isOwner = () => !!(ME_ROW && ME_ROW.is_owner);
  const perms = () => (isOwner() ? ALL.slice() : ((ME_ROW && ME_ROW.perms) || []).filter((k) => ALL.includes(k)));
  const has = (k) => isOwner() || perms().includes(k);
  const anyW = () => isOwner() || WR.some(has);

  // ---------- 离线：上次的数据存在手机里，没网时先显示旧的 ----------
  const IDB = (() => {
    let p = null;
    const open = () => p || (p = new Promise((res, rej) => { const r = indexedDB.open('laomo-cache', 1); r.onupgradeneeded = () => r.result.createObjectStore('cols'); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); }));
    const tx = async (mode, fn) => { const d = await open(); return new Promise((res, rej) => { const t = d.transaction('cols', mode), st = t.objectStore('cols'), r = fn(st); t.oncomplete = () => res(r && r.result); t.onerror = () => rej(t.error); }); };
    return { get: (k) => (LITE.on ? Promise.resolve(null) : tx('readonly', (st) => st.get(k)).catch(() => null)), put: (k, v) => (LITE.on ? Promise.resolve() : tx('readwrite', (st) => (GONE ? null : st.put(v, k))).catch(() => {})), wipe: () => tx('readwrite', (st) => st.clear()).catch(() => {}), clear: () => tx('readwrite', (st) => st.clear()).catch(() => {}), del: (k) => tx('readwrite', (st) => st.delete(k)).catch(() => {}) };
  })();
  const ckey = (col) => (SESSION ? SESSION.uid : 'anon') + '|' + NS + '|' + col;
  const saveT = new Map();
  function saveCache(col) { clearTimeout(saveT.get(col)); saveT.set(col, setTimeout(() => { const st = COLS.get(col); if (st && st.ready && !st.cachedAt) IDB.put(ckey(col), { at: new Date().toISOString(), rows: [...st.map], v: 2, sig: st.sig || '', rh: st.rh ? [...st.rh] : null }); }, 1500)); }
  let offAt = '';
  function offBar() {
    let b = document.getElementById('offbar');
    const stale = [...COLS.values()].some((st) => st.cachedAt);
    if (!stale) { if (b) b.remove(); offAt = ''; return; }
    if (!b) { b = document.createElement('div'); b.id = 'offbar'; b.style.cssText = 'position:fixed;left:0;right:0;bottom:0;z-index:70;background:#8a4b00;color:#fff;font:600 14px system-ui;padding:8px 12px calc(8px + env(safe-area-inset-bottom,0px));text-align:center'; document.body.appendChild(b); }
    const t = offAt ? new Date(offAt).toLocaleString('zh-CN', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' }) : '';
    b.textContent = `没网：显示的是 ${t || '上次'} 的数据，联网后会自动更新。`;
  }
  let retryT = 0;
  function refreshAll() {
    clearTimeout(retryT);
    recheck([...COLS].filter(([, st]) => st.ready || st.cachedAt).map(([col]) => col));
  }
  window.addEventListener('online', () => setTimeout(refreshAll, 800));

  // ---------- 数据：每个集合在本地有一份，实时同步 ----------
  const COLS = new Map();
  function colSt(col) {
    let st = COLS.get(col);
    if (!st) { st = { map: new Map(), ready: false, loading: null, subs: new Set(), t: 0, sig: '', ev: 0, rh: null }; COLS.set(col, st); }
    return st;
  }
  function load(col, knownSig, evAt) {
    const st = colSt(col);
    if (!st.loading) {
      let fresh = false; const ev0 = evAt !== undefined ? evAt : st.ev; // 拿指纹以后本地这套有过任何改动（推送、自己改），这次的指纹就不算数
      if (!st.ready) IDB.get(ckey(col)).then((c) => { // 先拿手机里存的显示出来，不用等网；网上的到了再换成最新的
        if (fresh || st.ready || !c || !c.rows) return;
        st.map = new Map(c.rows); st.ready = true; st.early = true; emit(col);
      }).catch(() => {});
      st.loading = (async () => {
        let sig = knownSig; // 先拿指纹再拿资料：中间有人改了，下次核对会发现不一样，再补一次（不会漏）
        if (sig === undefined && API.sigs) { try { sig = (await API.sigs(NS, [col])).get(col); } catch (e) { sig = undefined; } }
        // 手头有哪份“知道每条指纹”的资料：网页里这份，或者（刚打开网页时）手机里存的那份
        let base = null;
        if (sig && API.rowSigs && API.getMany) {
          if (st.ready && !st.early && !st.cachedAt && st.rh) base = { map: st.map, rh: st.rh, sig: st.sig };
          else { const c = await IDB.get(ckey(col)); if (c && c.v === 2 && c.rows && c.rh) base = { map: new Map(c.rows), rh: new Map(c.rh), sig: c.sig || '' }; }
        }
        if (base && base.sig && base.sig === sig) return { map: new Map(base.map), rh: new Map(base.rh), sig }; // 跟手机里这份一样：一条都不用下
        const want = sig ? Number(String(sig).split(':')[0]) : -1;
        if (base) {
          try { // 只下改了的那几条：先拿每条的指纹，跟手机里的比；不一样的、新加的才下，服务器上没有的删掉
            const list = await API.rowSigs(NS, col);
            if (list.length !== want) throw new Error('count mismatch'); // 条数对不上（被截断或刚好在改）：不冒险，整套重下
            const map = new Map(base.map), rh = new Map(base.rh), seen = new Set(), need = [];
            for (const r of list) { seen.add(r.id); if (rh.get(r.id) !== r.h || !map.has(r.id)) need.push(r.id); rh.set(r.id, r.h); }
            for (const id of [...map.keys()]) if (!seen.has(id)) { map.delete(id); rh.delete(id); }
            for (const id of [...rh.keys()]) if (!seen.has(id)) rh.delete(id);
            if (need.length) {
              const got = new Map((await API.getMany(NS, col, need)).map((r) => [r.id, r.data]));
              for (const id of need) { if (got.has(id)) map.set(id, got.get(id)); else { map.delete(id); rh.delete(id); } }
            }
            return { map, rh, sig };
          } catch (e) { /* 出错就退回整套重下 */ }
        }
        // 整套重下：先拿每条指纹再拿资料（指纹只会比资料旧，旧了下次会补，不会漏）
        let rh = null;
        if (sig && API.rowSigs) { try { const l = await API.rowSigs(NS, col); if (l.length === want) rh = new Map(l.map((r) => [r.id, r.h])); } catch (e) { rh = null; } }
        const rows = await API.listCol(NS, col);
        return { map: new Map(rows.map((r) => [r.id, r.data])), rh, sig };
      })().then(({ map, rh, sig }) => {
      fresh = true; st.early = false;
      st.map = map; st.rh = rh; st.ready = true; st.cachedAt = ''; st.sig = sig && st.ev === ev0 ? sig : '';
      if (LITE.on) st.got = new Date().toISOString();
      saveCache(col); if (offAt) offBar();
    }).catch(async (e) => {
      st.loading = null;
      const m = String((e && e.message) || e || '');
      if (!/fetch|network|Failed|timeout|abort|load/i.test(m) && navigator.onLine) { // 不是没网，是别的错（比如没权限）：存的旧数据也不能再给人看
        fresh = true; if (st.early) { st.early = false; st.ready = false; st.map = new Map(); } IDB.del(ckey(col)); throw e;
      }
      fresh = true; st.early = false;
      const c = LITE.on ? (st.ready && st.got ? { at: st.got, rows: [...st.map] } : null) : await IDB.get(ckey(col));
      if (!c) { MT.hurt(); throw e; }
      st.map = new Map(c.rows); st.ready = true; st.cachedAt = c.at; if (!offAt || c.at < offAt) offAt = c.at; offBar();
      clearTimeout(retryT); retryT = setTimeout(refreshAll, 20000);
    });
    }
    return st.loading;
  }
  // 有两样记录单独存一份、只有看得到的人拿得到；这里并回原来那条，网页照旧用。存的时候带个记号，后台再分开放
  const XK = ['ph', 'rv'], XR = ALL.filter((k) => !['ord', 'up', 'prn', 'prt', 'scr'].includes(k));
  const isX = (col) => NS === 'shop' && col === 'edits' && XR.some(has);
  const xSt = () => { const x = COLS.get('iph'); return x && x.ready ? x : null; };
  function xMix(col, id, d) {
    if (!d || !isX(col)) return d;
    const x = xSt(), m = x && x.map.get(id), o = Object.assign({}, d);
    for (const k of XK) { if (k in d) { if (d[k] === null) delete o[k]; } else if (m && m[k] !== undefined && m[k] !== null) o[k] = clone(m[k]); }
    return o;
  }
  const xOut = (col, body) => { const x = isX(col) && xSt(); return x && !x.early && !x.cachedAt ? Object.assign({}, body, { _h: 1 }) : body; }; // 那一份没读全就不带记号，后台只加不减
  const mkDoc = (id, d) => ({ id, exists: d !== undefined && d !== null, data: () => (d === undefined || d === null ? undefined : clone(d)), metadata: { fromCache: false, hasPendingWrites: false } });
  function emit(col) {
    if (col === 'iph' && isX('edits')) emit('edits');
    const st = COLS.get(col); if (!st || !st.ready || !st.subs.size) return;
    clearTimeout(st.t);
    st.t = setTimeout(() => {
      const docs = [...st.map].map(([id, d]) => mkDoc(id, xMix(col, id, d)));
      const snap = { docs, size: docs.length, empty: !docs.length, metadata: { fromCache: !!(st.cachedAt || st.early), hasPendingWrites: false }, docChanges: () => [] };
      for (const f of [...st.subs]) { try { f(snap); } catch (e) { console.error(e); } }
      if (!st.cachedAt && !st.early) saveCache(col);
    }, 20);
  }
  let rtFirst = true;
  function startRealtime() {
    if (!API.subscribe) return;
    API.subscribe(NS, (ev) => {
      if (ev.type === 'me') { askMe(ev.h); return; } if (ev.type === 'mt') { MT.ping(); return; }
      const st = COLS.get(ev.col); if (!st) return;
      st.sig = ''; st.ev++; if (st.rh) st.rh.delete(ev.id); // 下载中途收到的推送也记一笔：这套的指纹作废、这一条下次一定重下
      if (!st.ready) return;
      if (ev.type === 'del') st.map.delete(ev.id); else st.map.set(ev.id, ev.data);
      emit(ev.col);
    }, (status) => {
      if (status !== 'SUBSCRIBED') return;
      if (rtFirst) { rtFirst = false; return; }
      recheck([...COLS].filter(([, st]) => st.ready).map(([col]) => col)); // 断线重连后补上漏掉的：先比指纹，变了的才整套重下
    });
  }
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible' || !API) return;
    recheck([...COLS].filter(([, st]) => st.ready && st.subs.size).map(([col]) => col));
  });
  // 回到网页 / 重连 / 联网时：先问每套资料的指纹，跟手机里这套比；一样就不下，不一样（或本地改过、没网存的、没拿到指纹）才整套重下
  const ckWant = new Set(); let ckT = 0;
  function recheck(cols) { for (const c of cols) ckWant.add(c); clearTimeout(ckT); ckT = setTimeout(runCheck, 300); }
  async function runCheck() {
    const cols = [...ckWant].filter((c) => { const st = COLS.get(c); return st && (st.ready || st.cachedAt); }); ckWant.clear();
    if (!cols.length || !API) return;
    const evAt = new Map(cols.map((c) => [c, COLS.get(c).ev])); // 先记下问指纹前的改动次数
    let sg = null;
    if (API.sigs) { try { sg = await API.sigs(NS, cols); } catch (e) { sg = null; } } // 拿不到指纹（没网、函数不在）：跟以前一样整套重下
    for (const col of cols) {
      const st = COLS.get(col); if (!st) continue;
      const now = sg ? sg.get(col) : undefined;
      if (now && st.ready && !st.cachedAt && !st.early && st.sig && now === st.sig) continue;
      st.loading = null; load(col, now, evAt.get(col)).then(() => emit(col)).catch(() => {});
    }
  }

  function docRef(colPath, id) {
    const path = colPath + '/' + id;
    const ref = {
      id, path,
      async get() {
        await boot(); const st = COLS.get(colPath);
        if (st && st.ready && !st.early) return mkDoc(id, xMix(colPath, id, st.map.get(id)));
        try { return mkDoc(id, await API.getDoc(NS, colPath, id)); } catch (e) { throw errOf(e); }
      },
      async set(data) {
        if (!data || typeof data !== 'object' || Array.isArray(data)) throw { code: 'invalid_argument', message: 'body must be an object' };
        await boot(); const body = clone(data), st = COLS.get(colPath), had = st && st.ready ? st.map.get(id) : undefined;
        if (st && st.ready) { st.map.set(id, isX(colPath) ? Object.assign({ ph: null, rv: null }, body) : body); st.sig = ''; st.ev++; if (st.rh) st.rh.delete(id); emit(colPath); }
        try { await API.put(NS, colPath, id, xOut(colPath, body)); }
        catch (e) { if (st && st.ready) { if (had === undefined) st.map.delete(id); else st.map.set(id, had); st.sig = ''; st.ev++; if (st.rh) st.rh.delete(id); emit(colPath); } throw errOf(e); }
      },
      async swap(data, k, v) { // 后台还是我看到的那一版才写，写成了回 true
        await boot(); if (!API.swap) { await ref.set(data); return true; } const body = clone(data); let ok = false;
        try { ok = await API.swap(NS, colPath, id, body, k, v); } catch (e) { const x = errOf(e); if (x.code === 'unavailable' || (e && e.code === '42501') || /row-level security|permission denied/i.test(x.message)) throw x; await ref.set(data); return true; } // 后台不认这种写法：照旧直接写
        const st = COLS.get(colPath), now = st && st.ready ? st.map.get(id) : null; if (ok && st && st.ready && !(now && String(now[k]) > String(body[k]))) { st.map.set(id, body); st.sig = ''; st.ev++; if (st.rh) st.rh.delete(id); emit(colPath); }
        return ok;
      },
      async fresh() { await boot(); try { return mkDoc(id, await API.getDoc(NS, colPath, id)); } catch (e) { throw errOf(e); } },
      async update(patch) {
        const cur = await ref.get(); if (!cur.exists) throw { code: 'invalid_argument', message: 'document does not exist' };
        const merge = (a, b) => { const o = Object.assign({}, a); for (const [k, v] of Object.entries(b || {})) o[k] = v && typeof v === 'object' && !Array.isArray(v) && o[k] && typeof o[k] === 'object' && !Array.isArray(o[k]) ? merge(o[k], v) : v; return o; };
        return ref.set(merge(cur.data(), patch));
      },
      async delete() {
        await boot(); const st = COLS.get(colPath), had = st && st.ready ? st.map.get(id) : undefined;
        if (st && st.ready) { st.map.delete(id); st.sig = ''; st.ev++; if (st.rh) st.rh.delete(id); emit(colPath); }
        try { await API.del(NS, colPath, id); }
        catch (e) { if (st && st.ready && had !== undefined) { st.map.set(id, had); st.sig = ''; st.ev++; if (st.rh) st.rh.delete(id); emit(colPath); } throw errOf(e); }
      },
      onSnapshot(next, error) {
        return colRef(colPath).onSnapshot((snap) => { const d = snap.docs.find((x) => x.id === id); next(d || mkDoc(id, undefined)); }, error);
      },
      collection(sub) { return colRef(path + '/' + sub); },
      async acquire() { return { acquired: true }; },
    };
    return ref;
  }
  function colRef(path, q) {
    const s = segs(path); if (s.length % 2 !== 1) throw new TypeError('collection path needs an odd number of segments: ' + path);
    const col = s.join('/'); q = q || { w: [], o: null, l: 0 };
    const apply = (docs) => {
      let out = docs.filter((d) => q.w.every(([f, op, v]) => { const x = (d.data() || {})[f]; switch (op) { case '==': return x === v; case '!=': return x !== v; case '<': return x < v; case '<=': return x <= v; case '>': return x > v; case '>=': return x >= v; case 'in': return Array.isArray(v) && v.includes(x); case 'not-in': return Array.isArray(v) && !v.includes(x); case 'array-contains': return Array.isArray(x) && x.includes(v); default: return true; } }));
      if (q.o) { const [f, dir] = q.o; out.sort((a, b) => { const x = (a.data() || {})[f], y = (b.data() || {})[f]; if (x === y) return 0; if (x === undefined) return 1; if (y === undefined) return -1; return (x < y ? -1 : 1) * (dir === 'desc' ? -1 : 1); }); }
      if (q.l) out = out.slice(0, q.l);
      return out;
    };
    const wrap = (snap) => { const docs = apply(snap.docs); return Object.assign({}, snap, { docs, size: docs.length, empty: !docs.length }); };
    return {
      path: col,
      doc(id) { if (id === undefined) id = rid(); segs(id); if (String(id).includes('/')) throw new TypeError('doc id cannot contain /'); return docRef(col, String(id)); },
      async add(data) { const r = this.doc(); await r.set(data); return r; },
      where(f, op, v) { return colRef(col, { w: q.w.concat([[f, op, v]]), o: q.o, l: q.l }); },
      orderBy(f, dir) { return colRef(col, { w: q.w, o: [f, dir || 'asc'], l: q.l }); },
      limit(n) { return colRef(col, { w: q.w, o: q.o, l: n }); },
      async get() {
        await boot(); const st = colSt(col);
        try { if (isX(col)) await load('iph').catch(() => {}); if (!st.ready || st.early) await load(col); } catch (e) { throw errOf(e); }
        const docs = [...st.map].map(([id, d]) => mkDoc(id, xMix(col, id, d)));
        return wrap({ docs, size: docs.length, empty: !docs.length, metadata: { fromCache: false, hasPendingWrites: false }, docChanges: () => [] });
      },
      onSnapshot(next, error) {
        let alive = true; const fn = (snap) => { if (alive) next(wrap(snap)); };
        boot().then(() => { if (isX(col)) load('iph').then(() => emit('iph')).catch(() => {}); const st = colSt(col); st.subs.add(fn); if (st.ready) emit(col); else load(col).then(() => emit(col)).catch((e) => { if (alive && error) error(errOf(e)); }); });
        return () => { alive = false; const st = COLS.get(col); if (st) st.subs.delete(fn); };
      },
    };
  }
  const DB = {
    // 重新从服务器拉一遍这个集合（实时推送偶尔会断，打印队列靠它兜底）
    async refresh(p) { await boot(); const st = colSt(p); st.loading = null; await load(p, null); emit(p); }, // 打印队列每几秒刷一次：不另外问指纹（下次核对照样整套下这套）
    collection: (p) => colRef(p),
    doc: (p) => { const s = segs(p); if (s.length % 2 !== 0) throw new TypeError('document path needs an even number of segments: ' + p); return docRef(s.slice(0, -1).join('/'), s[s.length - 1]); },
  };

  // ---------- 用户 ----------
  const USER = {
    async isOwner() { await boot(); return NS === 'ledger' ? has('ledger') : isOwner(); },
    async canEdit() { await boot(); return NS === 'ledger' ? has('ledger') : has('ordok'); },
    async can(what) { await boot(); return NS === 'ledger' ? has('ledger') : anyW(); },
    async perms() { await boot(); return perms(); },
    async id() { await boot(); return SESSION ? SESSION.uid : null; },
    // App 通知：登记 / 取消这台手机的暗号（notify.sql）
    async notifReg(tok) { await boot(); if (!SESSION || NS !== 'shop') throw new Error('not signed in'); await API.rpc('notif_register', { p_tok: tok }); },
    async notifUnreg(tok) { await boot(); if (!API) return; await API.rpc('notif_unregister', { p_tok: tok }); },
    async prnReg(tok) { await boot(); if (!SESSION || NS !== 'shop') throw new Error('not signed in'); await API.rpc('prn_register', { p_tok: tok }); },
    async prnUnreg(tok) { await boot(); if (!API) return; await API.rpc('prn_unregister', { p_tok: tok }); },
    // 开单大厅（hall-pubp.sql）：看能不能改、改别人的单、申请、同意、大厅里的人名
    async hall(name, args) { await boot(); if (!/^(hall|ord)_[a-z]{2,8}$/.test(name)) throw new Error('bad call'); if (!SESSION || NS !== 'shop') throw new Error('not signed in'); return API.rpc(name, args || {}); },
    async profiles(ids) {
      await boot(); const out = {};
      try { const ms = await API.members(); for (const m of ms) if (!ids || ids.includes(m.uid)) out[m.uid] = { name: m.name || (m.email ? String(m.email).split('@')[0] : '（没名字）') }; const o = ms.find((m) => m.is_owner); if (o && o.name) out.__owner = { name: String(o.name) }; } catch (e) {}
      return out;
    },
  };

  // ---------- 图片 ----------
  const ASSETS = {
    async upload(blob) {
      await boot(); if (!(blob instanceof Blob)) throw { code: 'invalid_argument', message: 'not a blob' };
      const ext = ({ 'image/jpeg': '.jpg', 'image/png': '.png', 'image/webp': '.webp', 'image/gif': '.gif', 'image/svg+xml': '.svg', 'application/pdf': '.pdf' })[blob.type] || '';
      const id = rid() + ext;
      try { await API.upload(id, blob); } catch (e) { throw errOf(e); }
      if (!LITE.on) try { const c = await caches.open('blobs-v1'); await c.put(window.BLOB + id, new Response(blob, { headers: { 'Content-Type': blob.type || 'application/octet-stream' } })); } catch (e) {} // 自己上传的图直接存本机
      return { id, url: window.BLOB + id, sizeBytes: blob.size, contentType: blob.type };
    },
    async delete(id) { await boot(); await API.removeAsset(String(id)); },
    async list() { return { assets: [], usage: {} }; },
  };

  // ---------- 下载 ----------
  const DOWNLOADS = {
    async save({ filename, data }) {
      const blob = data instanceof Blob ? data : new Blob([typeof data === 'string' ? data : JSON.stringify(data)], { type: 'application/octet-stream' });
      // 安卓 App 里网页下载不了文件（点了没反应），交给 App 存进手机的“下载”文件夹（图片存进相册）
      const N = window.__jylNative;
      if (N) {
        const b64 = await new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result)); r.onerror = rej; r.readAsDataURL(blob); });
        try { return await N.saveFile({ name: filename || 'file', mime: blob.type || 'application/octet-stream', data: b64 }); }
        catch (e) { const t = String((e && (e.code || e.message)) || e); const x = new Error(/UNIMPLEMENTED|not implemented/i.test(t) ? 'oldapp' : t); x.code = x.message; throw x; }
      }
      if (window.__jylInApp) { const x = new Error('oldapp'); x.code = 'oldapp'; throw x; }
      const u = URL.createObjectURL(blob), a = document.createElement('a'); a.href = u; a.download = filename || 'file'; document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(u), 30000);
    },
  };

  window.claude = {
    use: async (name) => {
      if (name === 'sample') return window.LOCAL_SAMPLE || null; // 本机识别（ocr.js）：没登录也能扫编码
      await boot();
      if (!API) return null;
      if (name === 'db') return NS === 'ledger' && !has('ledger') ? null : DB;
      if (name === 'user') return USER;
      if (name === 'assets') return anyW() && NS !== 'ledger' ? ASSETS : null;
      if (name === 'downloads') return DOWNLOADS;
      if (name === 'sample') return window.LOCAL_SAMPLE || null; // 本机识别（ocr.js）
      return null; // permissions 等：独立版没有
    },
  };

  // ---------- 账号：登录 / 注册 / 退出、老板管人员 ----------
  function forgetMe() { try { for (const k of Object.keys(localStorage)) if (k.startsWith('me|')) localStorage.removeItem(k); } catch (e) {} }
  async function online() { if (!navigator.onLine || MT.on) return false; try { await boot(); if (API.ping) await Promise.race([API.ping(), MT.wait]); return true; } catch (e) { return false; } }
  window.SBACC = { online, clearCache: () => { forgetMe(); return IDB.clear(); },
    boot, get session() { return SESSION; }, get me() { return ME_ROW; }, isOwner, perms, has, api: () => API };
})();
