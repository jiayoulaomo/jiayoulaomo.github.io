// 安装成 App、图片存在手机本地（离线也能看）
(function () {
  if (!('serviceWorker' in navigator)) return;
  // 1.0.15 及更早的 App：后台小帮手会挡住网页和手机自带功能的连接（扫描、查版本都会失灵），先拿掉，刷新一次就好；1.0.16 起 App 自己处理好了
  const UA = navigator.userAgent;
  if (/; wv\)/.test(UA) && !/JylApp\/\d+/.test(UA)) {
    navigator.serviceWorker.getRegistrations().then(async (rs) => {
      if (!rs.length) return;
      await Promise.all(rs.map((r) => r.unregister()));
      if (!sessionStorage.getItem('swoff')) { sessionStorage.setItem('swoff', '1'); location.reload(); }
    }).catch(() => {});
    return;
  }
  // 1.0.16 起的 App：万一后台小帮手还是挡住了手机自带功能（网页里没有 Capacitor），也先拿掉，刷新一次
  if (/JylApp\/\d+/.test(UA) && !window.Capacitor) {
    navigator.serviceWorker.getRegistrations().then(async (rs) => {
      if (!rs.length) return;
      await Promise.all(rs.map((r) => r.unregister()));
      if (!sessionStorage.getItem('swoff2')) { sessionStorage.setItem('swoff2', '1'); location.reload(); }
    }).catch(() => {});
    return;
  }
  // 有新版：没人在用的时候自己换过去。查新版只问一个小文件；网页说现在不行（window.__rest）就等下一次再看
  function renew(reg) {
    if (typeof window.__rest !== 'function' || !window.caches) return;
    const SS = (v) => { try { if (v === undefined) return JSON.parse(sessionStorage.getItem('upd') || 'null') || {}; sessionStorage.setItem('upd', JSON.stringify(v)); return true; } catch (e) { return v === undefined ? {} : false; } };
    const MIN = 60e3; let touch = Date.now(), asked = Date.now(), wait = 0, seen = '', want = '', first = null, going = false;
    for (const t of ['pointerdown', 'touchstart', 'keydown', 'wheel', 'input']) document.addEventListener(t, () => { touch = Date.now(); }, { capture: true, passive: true });
    // 手机里存好的那一份（整套下载完、对过才会换上去）是不是比开着的新
    async function look() {
      const ks = (await caches.keys()).filter((k) => k.startsWith('shell-')); if (ks.length !== 1 || ks[0] === seen) return;
      const r = await (await caches.open(ks[0])).match(new URL('index.html', location.href.split(/[?#]/)[0]).href), m = r && /index\.enc\?v=([0-9a-f]+)/.exec(await r.text()); if (!m) return;
      const id = m[1], lm = Date.parse(r.headers.get('last-modified') || '') || 0; if (first === null) first = id; seen = ks[0];
      want = window.__bv && id !== window.__bv && (id !== first || (lm && window.__lm && lm > window.__lm + 1000)) ? id : '';
    }
    const ok = () => { const n = window.__rest(), d = Date.now() - touch; return n >= 0 && d >= n && document.visibilityState === 'visible' && navigator.onLine !== false; };
    async function go(back) {
      const now = Date.now(), s = SS(); if (s.at && now - s.at < 10 * MIN && now >= s.at) return; if (s.id === want && s.n >= 2) return; // 同一版最多试两次，不会一直刷新
      going = true; wait = now + 2 * MIN;
      try {
        const c = new AbortController(), k = setTimeout(() => c.abort(), 3000); let r = null; // 网是通的、不慢才换
        try { r = await fetch('sw.js', { method: 'HEAD', cache: 'no-store', signal: c.signal }); } finally { clearTimeout(k); }
        if (!r || !r.ok) return;
        if (window.__lite && window.__lite.on && window.SBACC && !(await window.SBACC.online())) return; // 不存资料的机器：后台也要通
        if (!back) await new Promise((q) => setTimeout(q, 1500)); if (!ok()) return; // 再看一次，两次都没事才换；刚回到 Ora 的那一下要快，不等
        if (!SS({ id: want, n: s.id === want ? s.n + 1 : 1, at: Date.now(), p: window.__restAt ? window.__restAt() : [] })) return;
        location.reload();
      } catch (e) {} finally { setTimeout(() => { going = false; }, 20000); }
    }
    async function tick(back) {
      if (going || document.visibilityState !== 'visible') return;
      try {
        await look(); const now = Date.now();
        if (want && now >= wait && ok()) { await go(back === true); return; }
        if (!want && navigator.onLine !== false && Math.abs(now - asked) > (back ? 10 : 30) * MIN) { asked = now; await reg.update(); }
      } catch (e) {}
    }
    setInterval(tick, 30000); tick();
    navigator.serviceWorker.addEventListener('controllerchange', () => setTimeout(tick, 1000));
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') setTimeout(() => tick(true), 250); });
    window.addEventListener('online', () => setTimeout(tick, 3000));
    // 刚换完：打开回原来那一页
    const s = SS(); if (s.p) { const p = s.p; delete s.p; SS(s); if (p.length && Math.abs(Date.now() - s.at) < 2 * MIN && window.__restTo) window.__restTo(p); }
  }
  navigator.serviceWorker.register('sw.js').then(() => navigator.serviceWorker.ready).then(async (reg) => {
    try { renew(reg); } catch (e) {}
    try { if (navigator.storage && navigator.storage.persist) await navigator.storage.persist(); } catch (e) {}
    if (window.__lite && window.__lite.on) return; // 不留资料的设备：不存图
    // 图库原图：后台一张张存进手机（已经存过的跳过）
    let n = 0; try { const d = await (await fetch('data.json', { cache: 'no-cache' })).json(); n = (d.sprites || []).length; } catch (e) {}
    const urls = []; for (let i = 0; i < n; i++) urls.push(new URL('s/' + String(i).padStart(3, '0') + '.jpg', location.href).href);
    const saveData = navigator.connection && navigator.connection.saveData; // 手机开了“省流量”就不自动下载整套图
    if (reg.active && urls.length && !saveData) reg.active.postMessage({ warm: urls });
  }).catch(() => {});
})();
