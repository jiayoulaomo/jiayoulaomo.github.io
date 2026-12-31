// 离线缓存：图库原图、上传的照片、识别程序存在手机里；网页本身优先拿最新的
const V = 'v115';
const IMG = 'imgs-v1', BLOBS = 'blobs-v1', LIB = 'lib-v1', SHELL = 'shell-' + V;
const SHELL_FILES = ['./', 'index.html', 'ledger.html', 'ledger.enc', 'index.enc', 'config.js', 'supa.js', 'ocr.js', 'vis.js', 'acct.js', 'app.js', 'ui.css', 'ui.js', 'i18n.js', 'i18n-es.js', 'data.json', 'tags.json', 'who.json', 'manifest.webmanifest', 'icons/icon-192.png', 'icons/icon-512.png'];
self.addEventListener('install', (e) => e.waitUntil((async () => {
  // 整套都下载好、对得上才换；断网、没下完就算了，继续用旧的那一套，下次再来
  const had = await caches.has(SHELL), c = await caches.open(SHELL), at = (f) => new URL(f, self.location.href).href;
  try {
    const lt = await lite();
    for (const f of SHELL_FILES) {
      if (lt && /^(data|tags|who)\.json$/.test(f)) continue;
      const r = await fetch(f, { cache: 'no-cache' });
      if (r.ok) await c.put(at(f), r); else if (r.status !== 404 || /^(index|config|supa|app|acct|ui|i18n)\b/.test(f)) throw new Error(f);
    }
    const m = /index\.enc\?v=([0-9a-f]+)/.exec(await (await c.match(at('index.html'))).text()), h = new Uint8Array(await crypto.subtle.digest('SHA-256', await (await c.match(at('index.enc'))).arrayBuffer()));
    if (m && !Array.from(h, (b) => b.toString(16).padStart(2, '0')).join('').startsWith(m[1])) throw new Error('mismatch');
  } catch (er) { if (!had) await caches.delete(SHELL); throw er; }
  await self.skipWaiting();
})()));
self.addEventListener('activate', (e) => e.waitUntil((async () => {
  for (const k of await caches.keys()) if (k.startsWith('shell-') && k !== SHELL) await caches.delete(k);
  await self.clients.claim();
})()));
const isBlob = (u) => /\/storage\/v1\/object\/public\/assets\//.test(u.pathname);
const isSprite = (u) => u.origin === self.location.origin && /\/s\/\d+\.jpg$/.test(u.pathname);
const isModel = (u) => u.origin === self.location.origin && /\/models\//.test(u.pathname);
const isLib = (u) => /cdn\.jsdelivr\.net|unpkg\.com|tessdata|projectnaptha|huggingface\.co|hf\.co/.test(u.host + u.pathname) || /fonts\.(googleapis|gstatic)\.com/.test(u.host);
// 有的设备不留资料（有个叫 lite 的空记号）：图、目录直接上网拿，不存
let LT = null; const lite = () => LT || (LT = caches.has('lite').catch(() => false));
async function cacheFirst(cname, req, url, cors) {
  if (cname !== LIB && await lite()) return fetch(new Request(url, { mode: cors ? 'cors' : 'same-origin', credentials: 'omit', cache: 'no-store' }));
  const c = await caches.open(cname), hit = await c.match(url);
  if (hit) return hit;
  const r = await fetch(cors ? new Request(url, { mode: 'cors', credentials: 'omit' }) : req);
  if (r.ok) c.put(url, r.clone()).catch(() => {});
  return r;
}
// 别的 App（WhatsApp 等）“分享”图片到这个网站：先存起来，打开网页后自动上传
self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method === 'POST' && new URL(req.url).pathname.endsWith('/share-target')) {
    e.respondWith((async () => {
      try {
        const fd = await req.formData(), fs = fd.getAll('img').filter((f) => f && f.size), c = await caches.open('share-v1');
        for (const k of await c.keys()) await c.delete(k);
        let i = 0; for (const f of fs) await c.put(new URL('share/' + (i++), self.location.href).href, new Response(f, { headers: { 'content-type': f.type || 'image/jpeg', 'x-name': encodeURIComponent(f.name || 'img.jpg') } }));
      } catch (er) {}
      return Response.redirect(new URL('index.html?share=1', self.location.href).href, 303);
    })());
    return;
  }
  if (req.method !== 'GET') return;
  const u = new URL(req.url);
  if (isBlob(u)) { e.respondWith(cacheFirst(BLOBS, req, u.href, true)); return; }
  if (isSprite(u)) { e.respondWith(cacheFirst(IMG, req, u.href, false)); return; }
  if (isModel(u)) { e.respondWith(cacheFirst(LIB, req, u.href, false)); return; }
  if (isLib(u)) { e.respondWith(cacheFirst(LIB, req, u.href, req.mode === 'cors')); return; }
  if (u.origin === self.location.origin) { // 网页、数据目录：先上网拿最新，没网用存的
    e.respondWith((async () => {
      // 图片目录、分类：手机里有就马上用，同时在后台下载新的，下次打开就是新的（不用每次进图库都等）
      if (/\/(data|tags|who)\.json$/.test(u.pathname)) {
        if (await lite()) return fetch(u.href, { cache: 'no-store' });
        const hit = await caches.match(req) || await caches.match(u.origin + u.pathname, { ignoreSearch: true });
        const upd = fetch(req).then((r) => { if (r.ok) { const r2 = r.clone(); caches.open(SHELL).then((c) => c.put(req, r2)).catch(() => {}); } return r; });
        if (hit) { e.waitUntil(upd.catch(() => {})); return hit; }
        return upd;
      }
      // 网慢的时候：最多等 6 秒，手机里存着旧的就先用旧的，新的下载好了下次打开再用
      const net = fetch(req).then((r) => { if (r.ok) { const r2 = r.clone(); caches.open(SHELL).then((c) => c.put(req, r2)).catch(() => {}); } return r; });
      try {
        const slow = new Promise((res) => setTimeout(() => res(null), 6000));
        const r = await Promise.race([net, slow]);
        if (r) return r;
        const hit = await caches.match(req) || await caches.match(u.origin + u.pathname, { ignoreSearch: true });
        if (hit) return hit;
        // 手机里也没存：再多等一会儿网，但不能一直等下去（以前会一直卡在“正在载入”）
        return await Promise.race([net, new Promise((res, rej) => setTimeout(() => rej(new Error('timeout')), 20000))]);
      }
      catch (er) { const hit = await caches.match(req) || await caches.match(u.origin + u.pathname, { ignoreSearch: true }) || (req.mode === 'navigate' ? await caches.match(new URL('index.html', self.location.href).href) : null); if (hit) return hit; throw er; }
    })());
  }
});
let warming = false;
self.addEventListener('message', (e) => {
  if (e.data && 'lite' in e.data) { LT = Promise.resolve(!!e.data.lite); return; }
  const urls = e.data && e.data.warm; if (!Array.isArray(urls) || warming) return; warming = true;
  e.waitUntil((async () => {
    if (await lite()) { warming = false; return; }
    const c = await caches.open(IMG);
    for (const url of urls) { try { if (!(await c.match(url))) { const r = await fetch(url); if (r.ok) await c.put(url, r); } } catch (er) {} }
    warming = false;
  })());
});
