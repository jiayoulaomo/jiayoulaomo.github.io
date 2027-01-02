// 中文 / Español：右上角切换。西语时，把网页上显示的中文按字典换成西语（不改原来的程序）。
(function () {
  'use strict';
  const KEY = 'lang';
  let LANG = 'zh'; try { LANG = localStorage.getItem(KEY) === 'es' ? 'es' : 'zh'; } catch (e) {}
  window.APP_LANG = LANG;
  const HAN = /[一-鿿]/;

  function addToggle() {
    const acts = document.querySelector('.acts');
    const b = document.createElement('button'); b.id = 'langbtn'; b.type = 'button';
    b.textContent = LANG === 'es' ? '中文' : 'ES';
    b.setAttribute('aria-label', LANG === 'es' ? '切换到中文' : 'Cambiar a español');
    b.style.cssText = 'font:700 14px var(--font-body,system-ui);min-height:38px;min-width:40px;padding:0 8px;border-radius:99px;border:1px solid var(--line,#ddd);background:var(--panel,#fff);color:var(--fg,#111);cursor:pointer';
    b.classList.add('noi18n');
    b.addEventListener('click', () => { try { localStorage.setItem(KEY, LANG === 'es' ? 'zh' : 'es'); } catch (e) {} location.reload(); });
    if (acts) acts.insertBefore(b, acts.firstChild); else { b.style.position = 'fixed'; b.style.top = '8px'; b.style.left = '8px'; b.style.zIndex = '50'; document.body.appendChild(b); }
  }
  if (LANG !== 'es') { if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', addToggle); else addToggle(); return; }
  document.documentElement.lang = 'es-MX';

  // ---------- 字典 ----------
  const norm = (s) => s.replace(/\s+/g, ' ').trim();
  const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  let EXACT = null, TPL = [], FRAG_RE = null, FRAG = null;
  function build(rows) {
    EXACT = new Map(); const frags = new Map();
    for (const [k, zh, es] of rows) {
      const z = norm(zh);
      if (k === 'lit') { if (!EXACT.has(z)) EXACT.set(z, es); if (z.length >= 2 && HAN.test(z) && !frags.has(z)) frags.set(z, es); continue; }
      const parts = z.split(/\{(\d+)\}/), idx = []; let re = '^', lead = '';
      for (let i = 0; i < parts.length; i++) { if (i % 2) { re += '([\\s\\S]*?)'; idx.push(Number(parts[i])); } else { re += esc(parts[i]); if (!lead && HAN.test(parts[i])) lead = parts[i]; } }
      try { TPL.push({ re: new RegExp(re + '$'), idx, es, lead, n: z.length }); } catch (e) {}
    }
    TPL.sort((a, b) => b.n - a.n);
    const keys = [...frags.keys()].sort((a, b) => b.length - a.length);
    FRAG = frags; FRAG_RE = keys.length ? new RegExp(keys.map(esc).join('|'), 'g') : null;
  }
  // 拼起来的句子：字典里没有整句时，剩下的量词和标点也换掉（2 款 → 2 modelos）
  const UNITS = [[/(\d+)\s*号/g, '#$1'], [/(\d+)\s*张图/g, '$1 fotos'], [/(\d+)\s*款/g, '$1 modelos'], [/(\d+)\s*件/g, '$1 uds.'], [/(\d+)\s*行/g, '$1 líneas'], [/(\d+)\s*张/g, '$1 fotos'], [/(\d+)\s*单/g, '$1 notas'], [/(\d+)\s*条/g, '$1'], [/(\d+)\s*天/g, '$1 días'], [/(\d+)\s*个/g, '$1']];
  const WORDS = [['、共', ', total'], ['，共', ', total'], ['共 ', 'total '], ['，收 ', ', cobro '], ['收 $', 'cobro $'], ['，付 ', ', pago '], ['合计', 'total'], ['其中', 'de eso']];
  const PUNCT = [['，', ', '], ['。', '. '], ['？', '? '], ['！', '! '], ['；', '; '], ['：', ': '], ['、', ', '], ['（', ' ('], ['）', ') '], ['“', '“'], ['”', '”']];
  function tidy(s) {
    if (!HAN.test(s) && !/[，。？；：、（）]/.test(s)) return s;
    for (const [a, b] of WORDS) s = s.split(a).join(b);
    for (const [re, b] of UNITS) s = s.replace(re, b);
    for (const [a, b] of PUNCT) s = s.split(a).join(b);
    return s.replace(/uds\.\./g, 'uds.').replace(/ {2,}/g, ' ').replace(/ ([,.?;:)])/g, '$1').replace(/\( /g, '(').trim();
  }
  const memo = new Map();
  function tr(s, depth) {
    if (!s || !HAN.test(s)) return s;
    const m0 = s.match(/^(\s*)([\s\S]*?)(\s*)$/), pre = m0[1], core = norm(m0[2]), post = m0[3];
    if (memo.has(core)) return pre + memo.get(core) + post;
    let out = EXACT.get(core);
    if (out === undefined && (depth || 0) < 3) {
      for (const t of TPL) {
        if (t.lead && !core.includes(t.lead)) continue;
        const m = t.re.exec(core); if (!m) continue;
        const caps = {}; t.idx.forEach((n, i) => { caps[n] = tr(m[i + 1], (depth || 0) + 1); });
        out = t.es.replace(/\{(\d+)\}/g, (x, n) => (caps[n] !== undefined ? caps[n] : ''));
        break;
      }
    }
    if (out === undefined) out = tidy(FRAG_RE ? core.replace(FRAG_RE, (x) => FRAG.get(x)) : core);
    if (memo.size > 5000) memo.clear();
    memo.set(core, out);
    return pre + out + post;
  }
  window.__tr = (s) => (EXACT ? tr(s) : s);

  // ---------- 网页 ----------
  const SKIP = new Set(['SCRIPT', 'STYLE', 'TEXTAREA', 'INPUT', 'NOSCRIPT', 'CODE']);
  const ATTRS = ['placeholder', 'title', 'aria-label', 'alt'];
  const done = new WeakMap();
  function skipEl(el) { for (let e = el; e && e !== document.body; e = e.parentElement) { if (SKIP.has(e.tagName) || e.isContentEditable || (e.classList && e.classList.contains('noi18n'))) return true; } return false; }
  function doText(n) {
    const v = n.nodeValue; if (!v || !HAN.test(v) || done.get(n) === v) return;
    if (n.parentElement && skipEl(n.parentElement)) return;
    const t = tr(v); done.set(n, t); if (t !== v) n.nodeValue = t;
  }
  function doAttrs(el) {
    if (el.nodeType !== 1 || (el.classList && el.classList.contains('noi18n'))) return;
    for (const a of ATTRS) { const v = el.getAttribute(a); if (v && HAN.test(v)) { const t = tr(v); if (t !== v) el.setAttribute(a, t); } }
    if (el.tagName === 'INPUT' && (el.type === 'button' || el.type === 'submit') && HAN.test(el.value)) el.value = tr(el.value);
  }
  function walk(root) {
    if (!root) return;
    if (root.nodeType === 3) { doText(root); return; }
    if (root.nodeType !== 1 || SKIP.has(root.tagName)) return;
    doAttrs(root);
    const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT);
    let n; while ((n = w.nextNode())) { if (n.nodeType === 3) doText(n); else doAttrs(n); }
  }
  function fixTitle() { const v = document.title; if (!HAN.test(v)) return; const t = tr(v); if (t !== v) document.title = t; } // 只在真的变了才改，免得自己触发自己
  let pending = new Set(), sched = false;
  function flush() { sched = false; const ns = pending; pending = new Set(); for (const n of ns) if (n.isConnected) walk(n); fixTitle(); }
  // 万一页面上有程序跟翻译来回改同一段字，别让它卡死：一秒里翻太多次就改成慢慢翻
  let burst = 0, burstAt = 0;
  function queue(n) { pending.add(n); if (sched) return; sched = true; const now = Date.now(); if (now - burstAt > 1000) { burstAt = now; burst = 0; } if (++burst > 300) setTimeout(flush, 50); else Promise.resolve().then(flush); }
  function start() {
    addToggle();
    const go = () => {
      build((window.I18N_ES || []).concat(window.I18N_ES_X || []));
      walk(document.body); fixTitle();
      new MutationObserver((ms) => {
        for (const m of ms) {
          if (m.type === 'characterData') queue(m.target);
          else if (m.type === 'attributes') { if (m.target.nodeType === 1) doAttrs(m.target); }
          else for (const n of m.addedNodes) queue(n);
        }
      }).observe(document.body, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ATTRS });
    };
    if (window.I18N_ES) go();
    else { const s = document.createElement('script'); s.src = 'i18n-es.js?v=' + (window.APP_VER || '1'); s.onload = go; s.onerror = () => {}; document.head.appendChild(s); }
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();
