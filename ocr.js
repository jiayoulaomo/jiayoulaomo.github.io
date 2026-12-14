// 本机文字识别（不用 AI 额度）：读吊牌/海报上的编码和价格。先用 PaddleOCR（百度开源，准很多），不行再用 Tesseract。第一次用会下载识别程序（十几 MB），以后存在手机里。
// 原来网页调用 Claude 的地方（sample.json）在这里换成本机识别，返回同样格式的结果。
(function () {
  'use strict';
  const LIB = 'https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/tesseract.min.js';
  const STOP = new Set(['PKGS', 'PKG', 'PAQUETE', 'PAQUETES', 'PZS', 'PZAS', 'PCS', 'PC', 'PZ', 'SIZE', 'SIZES', 'TALLA', 'TALLAS', 'UNITALLA', 'BULTO', 'BULTOS', 'CAJA', 'CAJAS', 'TIPO', 'TIPOS', 'SET', 'SETS', 'COLOR', 'COLORES', 'COLORS', 'MODELO', 'PRECIO', 'OFERTA', 'MAYOREO', 'DOCENA', 'XL', 'XXL', 'XXXL', 'XS', 'ML', 'LXL', 'SM', 'UNI', 'TIRO', 'ALTO', 'HIGH', 'WAIST', 'INVIERNO', 'NEW', 'YORK', 'COLLECTION', 'CM', 'KG', 'MX', 'USD', 'MXN']);
  const QTY_RE = /^\d+(P|PZ|PZS|PZAS|PCS|PC|PGS|BCS|PSC|PSZ|ORCS|RCS|PS|SET|SETS|COLOR|COLORS|TIPO|TIPOS)$/;
  const SIZE_RE = /^(\d{1,2}\/\d{1,2}|[SMLX]{1,4}(\/[SMLX]{1,4})?|\d{1,2}[-~]\d{1,2}(Y|AÑOS|T)?|\d{1,2}T|\d{1,2}Y)$/i;

  // ---------- 分析（纯函数，测试用得到） ----------
  function clean(t) { return String(t || '').replace(/[“”"'‘’`´,;:!?()[\]{}<>|_~*=]+/g, '').replace(/^[.\-]+|[.\-]+$/g, '').trim(); }
  function analyze(words) {
    const ws = words.map((w) => ({ t: clean(w.text), h: Math.max(1, w.h || 1), c: w.conf == null ? 60 : w.conf, x: w.x || 0, y: w.y || 0 })).filter((w) => w.t);
    // 大字的价格常被拆开：“$” “9” “9” → “$99”
    for (let i = 0; i < ws.length; i++) {
      if (!/^\$\d{0,3}$/.test(ws[i].t)) continue;
      let t = ws[i].t, j = i + 1;
      while (j < ws.length && /^\d{1,3}$/.test(ws[j].t) && Math.abs(ws[j].y - ws[i].y) < ws[i].h * 0.6 && t.length < 5) { t += ws[j].t; ws[j].t = ''; j++; }
      ws[i].t = t;
    }
    for (let i = ws.length - 1; i >= 0; i--) if (!ws[i].t) ws.splice(i, 1);
    const maxH = Math.max(1, ...ws.map((w) => w.h));
    const prices = [], codes = new Map();
    for (let i = 0; i < ws.length; i++) {
      const w = ws[i], up = w.t.toUpperCase();
      // 价格：$130、$ 130、130$
      let m = up.match(/^\$\s?(\d{2,4})(\.\d{1,2})?$/) || up.match(/^(\d{2,4})\$$/);
      if (!m && up === '$' && ws[i + 1] && /^\d{2,4}$/.test(ws[i + 1].t)) { m = [0, ws[i + 1].t]; }
      if (m) { const v = Number(m[1]); if (v >= 10 && v < 5000) prices.push({ v, h: w.h, dollar: true }); continue; }
      if (/^\d{2,3}$/.test(up)) { const v = Number(up); if (v >= 20 && v < 1000) prices.push({ v, h: w.h, dollar: false }); }
      // 编码
      let up2 = up.replace(/^(MODELO|MODEL|CODIGO|COD|ESTILO|STYLE|REF|ART)[:.]?(?=[A-Z0-9#][A-Z0-9#\-]{2,})/, '');
      up2 = up2.replace(/^[A-Z]{5,}-(?=[A-Z]{0,5}\d)/, '').replace(/^NO\.?(?=\d{3,})/, '').replace(/(\d)O(?=\d|$)/g, '$10');
      if (up2 !== up && /\d/.test(up2)) { ws[i].t = up2; }
      const cu = up2;
      if (cu.length < 3 || cu.length > 16) continue;
      if (cu.includes('/') && cu.split('/').some((x) => !x || QTY_RE.test(x) || SIZE_RE.test(x) || STOP.has(x.replace(/[^A-Z]/g, '')) || /^\d+$/.test(x))) continue;
      if (QTY_RE.test(cu) || QTY_RE.test(cu.replace(/^(\d+)O/, '$10')) || /^PQT/.test(cu)) continue;
      if (!/\d/.test(cu)) continue;
      if (!/^#?[A-Z0-9][A-Z0-9\-.\/#]*$/.test(cu)) continue;
      if (SIZE_RE.test(cu) || /^\d+\/\d+$/.test(cu)) continue;
      const alpha = cu.replace(/[^A-Z]/g, '');
      if (alpha && STOP.has(alpha)) continue;
      if (/^(PKGS|PAQUETE|PZS|PCS|CAJA|BULTO|TALLA|SIZE)/.test(cu)) continue;
      if (/^\d{8,}$/.test(cu)) continue; // 条码数字
      if (/\d(PZS?|PCS|SET)$/.test(cu)) continue; // 10PCS、96PZ
      if (/(PZS?|PCS|BUL|CAJA)/.test(cu) && /\d/.test(cu.replace(/^[A-Z]+/, ''))) { if (/(PZ|PCS|BUL|CAJA)\W*\d|\d\W*(PZ|PCS|BUL|CAJA)/.test(cu)) continue; }
      let s = (w.h / maxH) * 60 + Math.min(40, w.c / 2.5);
      if (/[A-Z]/.test(cu) && /\d/.test(cu)) s += 25;
      if (cu.startsWith('#') || cu.endsWith('#')) s += 15;
      if (/^\d{2,3}$/.test(cu)) s -= 40; // 两三位纯数字多半是价格或件数
      if (/^\d{4}$/.test(cu)) s -= 10;
      if ((cu.match(/\d/g) || []).length < 2) s -= 25; // 只有一个数字的多半是认错的字
      const k = cu.replace(/\.$/, '');
      if (!codes.has(k) || codes.get(k) < s) codes.set(k, s);
    }
    const codeList = [...codes.entries()].sort((a, b) => b[1] - a[1]).map((e) => e[0]);
    // 价格：先看带 $ 的，取字最大的；两个明显的价格写成 “a / b”
    let pool = prices.filter((p) => p.dollar);
    if (!pool.length) pool = prices.filter((p) => !p.dollar && p.h >= maxH * 0.6 && !codeList.slice(0, 1).some((c) => c.includes(String(p.v))));
    pool.sort((a, b) => b.h - a.h);
    const top = [];
    for (const p of pool) { if (top.length >= 2) break; if (top.some((q) => q.v === p.v)) continue; if (top.length && p.h < top[0].h * 0.55) break; top.push(p); }
    const price = top.length === 0 ? 9999 : top.length === 1 ? top[0].v : top.map((p) => p.v).join(' / ');
    return { codes: codeList, price };
  }

  // ---------- Tesseract ----------
  let wP = null;
  function loadLib() {
    return new Promise((res, rej) => {
      if (window.Tesseract) return res();
      const s = document.createElement('script'); s.src = LIB; s.onload = () => res(); s.onerror = () => rej({ code: 'unavailable', message: '识别程序没下载成功，请检查网络' });
      document.head.appendChild(s);
    });
  }
  function worker() {
    if (!wP) wP = (async () => { await loadLib(); const w = await window.Tesseract.createWorker('eng', 1); await w.setParameters({ tessedit_pageseg_mode: '11' }); return w; })().catch((e) => { wP = null; throw e; });
    return wP;
  }
  async function canvasOf(img, inv) {
    const bm = await createImageBitmap(img);
    const big = Math.max(bm.width, bm.height), k = big > 1800 ? 1800 / big : big < 1100 ? Math.min(2.5, 1100 / big) : 1;
    const c = document.createElement('canvas'); c.width = Math.round(bm.width * k); c.height = Math.round(bm.height * k);
    const g = c.getContext('2d'); g.filter = 'grayscale(1) contrast(1.4)' + (inv ? ' invert(1)' : ''); g.drawImage(bm, 0, 0, c.width, c.height);
    try { bm.close(); } catch (e) {}
    return c;
  }
  function wordsOf(d) {
    let ws = d && Array.isArray(d.words) ? d.words : [];
    if (!ws.length && d && Array.isArray(d.blocks)) for (const b of d.blocks) for (const p of b.paragraphs || []) for (const l of p.lines || []) ws = ws.concat(l.words || []);
    return ws.map((w) => ({ text: w.text, conf: w.confidence, h: w.bbox ? w.bbox.y1 - w.bbox.y0 : 1, x: w.bbox ? w.bbox.x0 : 0, y: w.bbox ? w.bbox.y0 : 0 }));
  }
  // ---------- PaddleOCR（更准；放在网站 models/ 里，约 11MB，第一次下载后存在手机里） ----------
  const ORT = 'https://cdn.jsdelivr.net/npm/onnxruntime-web@1.17.3/dist/';
  let ppP = null;
  function loadScript(src) {
    return new Promise((res, rej) => { const s = document.createElement('script'); s.src = src; s.onload = () => res(); s.onerror = () => rej(new Error('load ' + src)); document.head.appendChild(s); });
  }
  function pp() {
    if (!ppP) ppP = (async () => {
      const t0 = performance.now();
      if (!window.ort) await loadScript(ORT + 'ort.min.js');
      const ort = window.ort; try { ort.env.wasm.wasmPaths = ORT; ort.env.wasm.numThreads = 1; } catch (e) {}
      const base = new URL('models/', document.baseURI).href, o = { executionProviders: ['wasm'] };
      const [det, rec, dict] = await Promise.all([ort.InferenceSession.create(base + 'det.onnx', o), ort.InferenceSession.create(base + 'rec.onnx', o), fetch(base + 'en_dict.txt').then((r) => { if (!r.ok) throw new Error('dict'); return r.text(); })]);
      const lines = dict.split('\n').map((l) => l.replace(/\r$/, '')); if (lines.length && lines[lines.length - 1] === '') lines.pop();
      window.__ppMs = Math.round(performance.now() - t0); // 扫描计时里显示：识别模型加载用了多久
      return { ort, det, rec, ch: [''].concat(lines, [' ']) };
    })().catch((e) => { ppP = null; throw e; });
    return ppP;
  }
  const cv = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
  async function ppDet(P, src, dmax) {
    const W = src.width, H = src.height, big = Math.max(W, H), DM = dmax || 960;
    let r = big > DM ? DM / big : 1; if (big * r < 640) r = 640 / big;
    const w = Math.max(32, Math.round(W * r / 32) * 32), h = Math.max(32, Math.round(H * r / 32) * 32);
    const c = cv(w, h), g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(src, 0, 0, w, h);
    const px = g.getImageData(0, 0, w, h).data, n = w * h, x = new Float32Array(3 * n);
    for (let i = 0; i < n; i++) { const R = px[i * 4] / 255, G = px[i * 4 + 1] / 255, B = px[i * 4 + 2] / 255; x[i] = (B - 0.485) / 0.229; x[n + i] = (G - 0.456) / 0.224; x[2 * n + i] = (R - 0.406) / 0.225; }
    const out = await P.det.run({ [P.det.inputNames[0]]: new P.ort.Tensor('float32', x, [1, 3, h, w]) });
    const p = out[P.det.outputNames[0]].data, lab = new Int32Array(n), boxes = [], st = new Int32Array(n);
    let k = 0;
    for (let i0 = 0; i0 < n; i0++) {
      if (lab[i0] || p[i0] <= 0.3) continue;
      k++; let top = 0, x0 = w, y0 = h, x1 = -1, y1 = -1, sum = 0, cnt = 0; st[top++] = i0; lab[i0] = k;
      while (top) {
        const i = st[--top], yy = (i / w) | 0, xx = i - yy * w; sum += p[i]; cnt++;
        if (xx < x0) x0 = xx; if (xx > x1) x1 = xx; if (yy < y0) y0 = yy; if (yy > y1) y1 = yy;
        for (let dy = -1; dy <= 1; dy++) { const ny = yy + dy; if (ny < 0 || ny >= h) continue; for (let dx = -1; dx <= 1; dx++) { const nx = xx + dx; if (nx < 0 || nx >= w) continue; const j = ny * w + nx; if (!lab[j] && p[j] > 0.3) { lab[j] = k; st[top++] = j; } } }
      }
      const bw = x1 - x0 + 1, bh = y1 - y0 + 1; if (Math.min(bw, bh) < 3 || sum / cnt < 0.5) continue;
      const d = bw * bh * 1.6 / (2 * (bw + bh));
      boxes.push([Math.max(0, (x0 - d) * W / w), Math.max(0, (y0 - d) * H / h), Math.min(W, (x1 + 1 + d) * W / w), Math.min(H, (y1 + 1 + d) * H / h)]);
    }
    boxes.sort((a, b) => Math.round(a[1] / 10) - Math.round(b[1] / 10) || a[0] - b[0]);
    return boxes;
  }
  async function ppRec(P, src, b, allow) {
    const x0 = Math.round(b[0]), y0 = Math.round(b[1]), cw = Math.round(b[2]) - x0, ch = Math.round(b[3]) - y0;
    if (cw < 2 || ch < 2) return null;
    const rot = ch > cw * 1.5, ow = rot ? ch : cw, oh = rot ? cw : ch;
    const tw = Math.max(16, Math.min(1280, Math.ceil(48 * ow / oh)));
    const c = cv(tw, 48), g = c.getContext('2d', { willReadFrequently: true });
    if (rot) { g.translate(0, 48); g.rotate(-Math.PI / 2); g.drawImage(src, x0, y0, cw, ch, 0, 0, 48, tw); } else g.drawImage(src, x0, y0, cw, ch, 0, 0, tw, 48);
    const px = g.getImageData(0, 0, tw, 48).data, n = tw * 48, x = new Float32Array(3 * n);
    for (let i = 0; i < n; i++) { x[i] = px[i * 4 + 2] / 127.5 - 1; x[n + i] = px[i * 4 + 1] / 127.5 - 1; x[2 * n + i] = px[i * 4] / 127.5 - 1; }
    const o = (await P.rec.run({ [P.rec.inputNames[0]]: new P.ort.Tensor('float32', x, [1, 3, 48, tw]) }))[P.rec.outputNames[0]];
    const T = o.dims[1], C = o.dims[2], d = o.data; let prev = -1, t = '', ps = 0, pn = 0, prevN = -1, tn = '';
    const ok = allow ? (P.allow && P.allow.s === allow ? P.allow.ix : (P.allow = { s: allow, ix: [0].concat(P.ch.map((c, j) => (j && c && allow.includes(c) ? j : -1)).filter((j) => j > 0)) }).ix) : null;
    for (let i = 0; i < T; i++) {
      let bk = 0, bv = -1; for (let j = 0; j < C; j++) { const v = d[i * C + j]; if (v > bv) { bv = v; bk = j; } }
      if (bk !== prev && bk !== 0) { t += P.ch[bk] || ''; ps += bv; pn++; }
      prev = bk;
      // 只准出现这些字（比如手写单只有数字和 x）：同一次识别里挑这些字中最像的
      if (ok) { let nk = 0, nv = -1; for (const j of ok) { const v = d[i * C + j]; if (v > nv) { nv = v; nk = j; } } if (nk !== prevN && nk !== 0) tn += P.ch[nk] || ''; prevN = nk; }
    }
    return { t: ok ? tn : t, c: pn ? ps / pn : 0, raw: t };
  }
  async function ppWords(img, signal, quick, dmax, allow) {
    const P = await pp(); const bm = await createImageBitmap(img);
    const big = Math.max(bm.width, bm.height), k = big > 1600 ? 1600 / big : 1;
    const src = cv(Math.round(bm.width * k), Math.round(bm.height * k)); src.getContext('2d').drawImage(bm, 0, 0, src.width, src.height); try { bm.close(); } catch (e) {}
    let boxes = await ppDet(P, src, dmax);
    if (boxes.length > (quick ? 30 : 60)) { const keep = new Set(boxes.slice().sort((a, b) => (b[2] - b[0]) * (b[3] - b[1]) - (a[2] - a[0]) * (a[3] - a[1])).slice(0, quick ? 30 : 60)); boxes = boxes.filter((b) => keep.has(b)); }
    const ws = [], rws = [];
    for (const b of boxes) {
      if (signal && signal.aborted) throw { code: 'cancelled' };
      const r = await ppRec(P, src, b, allow); if (!r || !r.t.trim()) continue;
      const t = r.t, h = b[3] - b[1];
      const cut = (t, arr) => { const L = Math.max(1, t.length); let pos = 0; for (const part of t.split(/\s+/).filter(Boolean)) { const i = t.indexOf(part, pos); pos = i + part.length; arr.push({ text: part, conf: r.c * 100, h, x: b[0] + (b[2] - b[0]) * i / L, y: b[1], w: (b[2] - b[0]) * part.length / L, raw: r.raw }); } };
      cut(t, ws); if (allow) cut(r.raw, rws);
    }
    if (allow) ws.raw = rws; // 限字读的放在 ws，同一次不限字读的放在 ws.raw
    return ws;
  }
  let ppBad = false;
  async function read(img, opts) {
    if (!ppBad) {
      try { return analyze(await ppWords(img, opts && opts.signal, opts && opts.quick)); }
      catch (e) { if (e && e.code === 'cancelled') throw e; ppBad = true; try { console.warn('PaddleOCR 用不了，改用 Tesseract', e); } catch (x) {} }
    }
    return readTess(img, opts);
  }
  window.__ppWords = ppWords;
  // 快读：不跑最慢的“找字”模型，用简单的明暗变化找出框里的一两行字，每行直接认。窄框对准编码那一行时，比整套快好几倍
  function quickLines(src) {
    const W = 400, k = W / src.width, H = Math.max(8, Math.round(src.height * k)), c = cv(W, H), g = c.getContext('2d', { willReadFrequently: true });
    g.drawImage(src, 0, 0, W, H); const px = g.getImageData(0, 0, W, H).data, gr = new Float32Array(W * H);
    for (let i = 0; i < W * H; i++) gr[i] = px[i * 4] * 0.299 + px[i * 4 + 1] * 0.587 + px[i * 4 + 2] * 0.114;
    const E = new Uint8Array((W - 1) * H), e = new Float32Array(H); let em = 0;
    for (let y = 0; y < H; y++) { let s = 0; for (let x = 0; x < W - 1; x++) { const v = Math.abs(gr[y * W + x + 1] - gr[y * W + x]) > 18 ? 1 : 0; E[y * (W - 1) + x] = v; s += v; } e[y] = s / (W - 1); if (e[y] > em) em = e[y]; }
    const th = Math.max(0.02, em * 0.25), on = Array.from(e, (v) => v > th), runs = [];
    for (let i = 0; i < H; i++) if (on[i]) { let j = i; while (j < H && (on[j] || (j + 1 < H && on[j + 1]))) j++; runs.push([i, j]); i = j; }
    // 两行字挨得近、连成一段时：从中间最淡的那一行切开
    const split = (a, b, d) => { const h = b - a; if (d > 2 || h < 8) return [[a, b]]; let mx = 0, mi = -1, mv = 1e9; for (let y = a; y < b; y++) mx = Math.max(mx, e[y]); for (let y = a + Math.ceil(h * 0.25); y < b - Math.ceil(h * 0.25); y++) if (e[y] < mv) { mv = e[y]; mi = y; } return mi > 0 && mv < mx * 0.45 ? split(a, mi, d + 1).concat(split(mi + 1, b, d + 1)) : [[a, b]]; };
    runs.splice(0, runs.length, ...runs.flatMap(([a, b]) => split(a, b, 0)));
    const out = [];
    for (const [a, b] of runs) {
      const h = b - a; if (h < Math.max(3, H * 0.08)) continue;
      const cols = new Float32Array(W - 1); let cm = 0; for (let x = 0; x < W - 1; x++) { let s = 0; for (let y = a; y < b; y++) s += E[y * (W - 1) + x]; cols[x] = s / h; if (cols[x] > cm) cm = cols[x]; }
      const ct = Math.max(0.06, cm * 0.15), segs = [];
      for (let x = 0; x < W - 1; x++) if (cols[x] > ct) { const L = segs[segs.length - 1]; if (L && x - L[1] <= Math.max(4, h * 1.5)) L[1] = x; else segs.push([x, x]); }
      if (!segs.length) continue;
      let best = null, bs = -1; for (const sg of segs) { let s = 0; for (let x = sg[0]; x <= sg[1]; x++) s += cols[x]; if (s > bs) { bs = s; best = sg; } }
      const pad = h * 0.35;
      out.push({ b: [Math.max(0, (best[0] - h * 0.6) / k), Math.max(0, (a - pad) / k), Math.min(src.width, (best[1] + h * 0.6) / k), Math.min(src.height, (b + pad) / k)], s: bs });
    }
    return out.sort((p, q) => q.s - p.s).slice(0, 3).map((o) => o.b);
  }
  // img：图片 Blob 或 ImageBitmap。返回每一行认到的字（一行一组）
  window.__ppLine = async (img) => {
    const P = await pp(); const bm = img instanceof Blob ? await createImageBitmap(img) : img;
    const k = Math.min(1, 1600 / Math.max(bm.width, bm.height)), src = cv(Math.round(bm.width * k), Math.round(bm.height * k));
    src.getContext('2d').drawImage(bm, 0, 0, src.width, src.height); if (img instanceof Blob) try { bm.close(); } catch (e) {}
    const rows = [];
    for (const b of quickLines(src)) {
      const r = await ppRec(P, src, b); if (!r || !r.t.trim()) continue;
      const t = r.t, L = Math.max(1, t.length), ws = [], w0 = b[2] - b[0], h = b[3] - b[1]; let pos = 0;
      for (const part of t.split(/\s+/).filter(Boolean)) { const i = t.indexOf(part, pos); pos = i + part.length; ws.push({ text: part, conf: r.c * 100, h, x: b[0] + w0 * i / L, y: b[1], w: w0 * part.length / L }); }
      rows.push(ws);
    }
    return rows;
  };
  window.__ppBoxes = async (img, dmax) => { const P = await pp(); const bm = await createImageBitmap(img); const big = Math.max(bm.width, bm.height), k = big > 1600 ? 1600 / big : 1; const src = cv(Math.round(bm.width * k), Math.round(bm.height * k)); src.getContext('2d').drawImage(bm, 0, 0, src.width, src.height); try { bm.close(); } catch (e) {} return ppDet(P, src, dmax); };
  window.__ocrWarm = () => { if (!ppBad) pp().catch(() => {}); };

  async function readTess(img, opts) {
    const w = await worker(); let all = [];
    for (const inv of opts && opts.quick ? [false] : [false, true]) {
      if (opts && opts.signal && opts.signal.aborted) throw { code: 'cancelled' };
      const r = await w.recognize(await canvasOf(img, inv), {}, { blocks: true, text: true });
      all = all.concat(wordsOf(r.data));
    }
    if (opts && opts.quick) { const a = analyze(all); if (!a.codes.length) { const r = await w.recognize(await canvasOf(img, true), {}, { blocks: true, text: true }); all = all.concat(wordsOf(r.data)); } }
    return analyze(all);
  }

  // ---------- 冒充原来的 sample.json：按问题内容回答 ----------
  const LOCAL = {
    local: true,
    async limits() { return { images: { maxCount: 1 } }; },
    async json(prompt, opts) {
      const p = String(Array.isArray(prompt) ? prompt.map((m) => m.content).join('\n') : prompt), imgs = (opts && opts.images) || [];
      if (/red grid|候选款式/.test(p) || !imgs.length) throw { code: 'unsupported', message: '本机识别不做这个' };
      if (/整理批发衣服海报/.test(p)) {
        const out = [];
        for (let i = 0; i < imgs.length; i++) {
          const a = await read(imgs[i], opts);
          out.push({ i: i + 1, code: a.codes[0] || '', price: a.price, brand: '', desc: '', note: ['本机自动识别，请核对', a.codes[0] ? '' : '没认出编码', a.price === 9999 ? '没认出价格' : ''].filter(Boolean).join('，') });
        }
        return out;
      }
      const a = await read(imgs[0], { quick: true, signal: opts && opts.signal });
      return { codes: a.codes.slice(0, 6), desc: '' };
    },
  };
  window.LOCAL_SAMPLE = LOCAL;
  window.__ocrAnalyze = analyze;
})();
