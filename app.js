// 安装成 App、图片存在手机本地（离线也能看）
(function () {
  if (!('serviceWorker' in navigator)) return;
  navigator.serviceWorker.register('sw.js').then(() => navigator.serviceWorker.ready).then(async (reg) => {
    try { if (navigator.storage && navigator.storage.persist) await navigator.storage.persist(); } catch (e) {}
    // 图库原图：后台一张张存进手机（已经存过的跳过）
    let n = 0; try { const d = await (await fetch('data.json', { cache: 'no-cache' })).json(); n = (d.sprites || []).length; } catch (e) {}
    const urls = []; for (let i = 0; i < n; i++) urls.push(new URL('s/' + String(i).padStart(3, '0') + '.jpg', location.href).href);
    const saveData = navigator.connection && navigator.connection.saveData; // 手机开了“省流量”就不自动下载整套图
    if (reg.active && urls.length && !saveData) reg.active.postMessage({ warm: urls });
  }).catch(() => {});
})();
