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
  navigator.serviceWorker.register('sw.js').then(() => navigator.serviceWorker.ready).then(async (reg) => {
    try { if (navigator.storage && navigator.storage.persist) await navigator.storage.persist(); } catch (e) {}
    if (window.__lite && window.__lite.on) return; // 不留资料的设备：不存图
    // 图库原图：后台一张张存进手机（已经存过的跳过）
    let n = 0; try { const d = await (await fetch('data.json', { cache: 'no-cache' })).json(); n = (d.sprites || []).length; } catch (e) {}
    const urls = []; for (let i = 0; i < n; i++) urls.push(new URL('s/' + String(i).padStart(3, '0') + '.jpg', location.href).href);
    const saveData = navigator.connection && navigator.connection.saveData; // 手机开了“省流量”就不自动下载整套图
    if (reg.active && urls.length && !saveData) reg.active.postMessage({ warm: urls });
  }).catch(() => {});
})();
