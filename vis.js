// 按样子找衣服：在手机上跑一个看图的小模型（MobileCLIP，第一次下载约 50MB，以后存在手机里），
// 把每张图变成一串数字（“特征”），越像的衣服数字越接近。不用 AI 额度。
(function () {
  'use strict';
  const TFS = ['https://cdn.jsdelivr.net/npm/@huggingface/transformers@3/dist/transformers.min.js', 'https://cdn.jsdelivr.net/npm/@huggingface/transformers@3'];
  const MODELS = [['Xenova/mobileclip_s0', 'fp32'], ['Xenova/clip-vit-base-patch32', 'q8']];
  let P = null;
  function load() {
    if (!P) P = (async () => {
      let T = window.__TF; for (const u of TFS) { if (T) break; try { T = await import(u); } catch (e) {} } if (!T) throw new Error('lib'); try { T.env.allowLocalModels = false; } catch (e) {}
      let last = null;
      for (const [id, dtype] of MODELS) {
        try { const proc = await T.AutoProcessor.from_pretrained(id); const model = await T.CLIPVisionModelWithProjection.from_pretrained(id, { dtype }); return { T, proc, model, id }; }
        catch (e) { last = e; }
      }
      throw last || new Error('model');
    })().catch((e) => { P = null; throw e; });
    return P;
  }
  async function embedBlob(blob) {
    const { T, proc, model } = await load();
    const bm = await createImageBitmap(blob); const k = Math.min(1, 512 / Math.max(bm.width, bm.height));
    const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(bm.width * k)); c.height = Math.max(1, Math.round(bm.height * k));
    const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(bm, 0, 0, c.width, c.height); try { bm.close(); } catch (e) {}
    const d = g.getImageData(0, 0, c.width, c.height);
    let img = new T.RawImage(d.data, c.width, c.height, 4); if (img.rgb) img = img.rgb();
    const out = await model(await proc(img)); const src = (out.image_embeds || out.embeds || Object.values(out)[0]).data;
    const v = new Float32Array(src.length); let n = 0; for (let i = 0; i < src.length; i++) { v[i] = src[i]; n += src[i] * src[i]; } n = Math.sqrt(n) || 1; for (let i = 0; i < v.length; i++) v[i] /= n;
    return v;
  }
  // 存成 int8（每张图 512 字节），base64 放进数据库
  const toB64 = (u8) => { let s = ''; for (let i = 0; i < u8.length; i += 32768) s += String.fromCharCode.apply(null, u8.subarray(i, i + 32768)); return btoa(s); };
  const fromB64 = (b) => { const s = atob(b), u = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i); return new Int8Array(u.buffer); };
  const q8 = (v) => { const o = new Int8Array(v.length); for (let i = 0; i < v.length; i++) o[i] = Math.max(-127, Math.min(127, Math.round(v[i] * 127 / 0.35))); return o; };
  window.VIS = { load, embedBlob, toB64, fromB64, q8, model: () => (P ? P.then((x) => x.id) : Promise.resolve('')) };
})();
