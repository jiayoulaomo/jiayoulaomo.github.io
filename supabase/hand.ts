// 家有老墨 · 手写单识别（Supabase Edge Function，名字：hand）
// 用 Google Gemini 读手写单（mode 不填）、读吊牌上的编码（mode: 'code'）。Gemini 的 key 存在 Supabase 的 Secrets 里（名字 GEMINI_API_KEY），网页上看不到。
// 只有网站里登录了、老板给过至少一个权限的人能用。
const KEY = Deno.env.get('GEMINI_API_KEY') ?? '';
let CORS: Record<string, string> = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type', 'Access-Control-Allow-Methods': 'POST, OPTIONS', 'Access-Control-Max-Age': '86400' };
const out = (o: unknown, s = 200) => new Response(JSON.stringify(o), { status: s, headers: { ...CORS, 'content-type': 'application/json' } });
const G = 'https://generativelanguage.googleapis.com/v1beta/';

// 设置放在网站上（hand-config.json），以后调提示词、换模型顺序，只改网站，不用再动这里的代码
let RC: any = null, RCAt = 0;
async function rc(): Promise<any> {
  if (RC && Date.now() - RCAt < 300000) return RC;
  try { const ac = new AbortController(), t = setTimeout(() => ac.abort(), 3000); const r = await fetch('https://jiayoulaomo.github.io/hand-config.json?t=' + Date.now(), { signal: ac.signal }); clearTimeout(t); if (r.ok) { RC = await r.json(); RCAt = Date.now(); } } catch (_e) {}
  return RC || {};
}
// 自动挑能用的 Flash 模型（Lite 优先、新的优先，不写死名字，Google 换代也不用改）
let MODELS: string[] | null = null;
async function models(): Promise<string[]> {
  const C = await rc(); if (Array.isArray(C.models) && C.models.length) return C.models.map(String); // 网站上指定了就照它的
  if (MODELS) return MODELS;
  const r = await fetch(G + 'models?pageSize=200', { headers: { 'x-goog-api-key': KEY } });
  const j = await r.json();
  const ver = (n: string) => parseFloat((n.match(/gemini-(\d+(?:\.\d+)?)/) || [])[1] || '0');
  const bad = (n: string) => /image|tts|audio|live|embed|robotics|computer|native/i.test(n);
  const list = (j.models || []).filter((m: any) => (m.supportedGenerationMethods || []).includes('generateContent') && /flash/i.test(m.name) && !bad(m.name)).map((m: any) => String(m.name).replace(/^models\//, ''));
  // Flash-Lite 先用（快、免费额度多），不行再换普通 Flash
  list.sort((a: string, b: string) => (+!/lite/.test(a)) - (+!/lite/.test(b)) || (+/preview|exp/.test(a)) - (+/preview|exp/.test(b)) || ver(b) - ver(a));
  MODELS = list.slice(0, 5);
  return MODELS;
}

const PROMPT = `This photo is a handwritten wholesale order note from a clothing shop. It may be rotated sideways or upside down, and may have two columns.
Read EVERY line that is not crossed out. A line can be:
- "qty x price" or "price x qty" (e.g. 50x53, 20x70)
- "qty x price = subtotal"
- "2x12x60" meaning 2 dozen (24 pieces) at 60 each
- an item code (letters and digits like YS44 or LZJ-31-012) next to the numbers
- an item code followed only by a quantity (e.g. "YS44 20", "YS44 x20", "J603R-1  12件"): set code and qty, leave price null
- just one amount (a line already totalled, e.g. 450)
A number written below a horizontal line, or with $, is usually the grand total of the note.
Quantities are usually round numbers (10, 12, 20, 24, 30, 50...). Handwritten 7 and 9 often have long tails; 1 may look like a bar.
Reply ONLY with JSON:
{"lines":[{"text":"the line exactly as written","code":"item code or empty","qty":number|null,"price":number|null,"sub":number|null,"amount":number|null,"sure":true|false}],"total":number|null}
- For a line that is only one amount (no code, no x) set amount and leave qty/price null.
- sub is the subtotal only if it is written on the note, else null.
- sure=false if any digit on that line is hard to read.
List lines in reading order (left column top to bottom, then right column).`;

const CODE_PROMPT = (ex: string) => `这是在服装店里拍的照片：可能是吊牌、标签、包装袋、海报，或衣服本身，可能是倒着或横着拍的。
找出照片上印的或手写的商品编码/款号（字母和数字组成的编号），原样抄写，最多 4 个，最清楚、最像款号的放第一个。
${ex ? '这家店的编码大概是这种样子：' + ex + '。\n' : ''}不算：条形码下面那一长串纯数字、尺码（S/M/L/XL、数字尺码）、价格、件数、品牌名。
只回复 JSON：{"codes":["F2603"]}；看不到编码就回复 {"codes":[]}。`;

Deno.serve(async (req) => {
  // 网页带什么请求头都放行（新版 supabase-js 会多带几个）
  const ask = req.headers.get('access-control-request-headers'); if (ask) CORS = { ...CORS, 'Access-Control-Allow-Headers': ask };
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  // 浏览器直接打开（GET）：只说后台在不在，不说用哪个模型、不显示 key
  if (req.method === 'GET') return out(KEY ? { ok: true } : { error: 'nokey' });
  if (req.method !== 'POST') return out({ error: 'method' }, 405);
  if (!KEY) return out({ error: 'nokey' }, 500);
  // 是不是网站里登录的人、在不在人员名单里
  const auth = req.headers.get('authorization') || '', apikey = req.headers.get('apikey') || '', base = Deno.env.get('SUPABASE_URL') || '';
  try {
    const u = await fetch(base + '/auth/v1/user', { headers: { authorization: auth, apikey } });
    if (!u.ok) return out({ error: 'login' }, 401);
    const uid = (await u.json()).id;
    const m = await fetch(base + '/rest/v1/members?select=uid,is_owner,perms&uid=eq.' + encodeURIComponent(uid), { headers: { authorization: auth, apikey } });
    const rows = m.ok ? await m.json() : [];
    // 自己注册的人也会进人员名单，所以还要老板给过至少一个权限才让用（免得陌生人把免费次数用光）
    const r0 = Array.isArray(rows) && rows[0];
    if (!r0 || !(r0.is_owner || (Array.isArray(r0.perms) && r0.perms.length))) return out({ error: 'member' }, 403);
  } catch (_e) { return out({ error: 'login' }, 401); }
  let img = '', mode = '', ex = '';
  try { const b = await req.json(); img = String(b.img || ''); mode = String(b.mode || ''); ex = String(b.ex || '').slice(0, 300); } catch (_e) {}
  if (!img || img.length > 8_000_000) return out({ error: 'img' }, 400);
  const C = await rc();
  const contents = [{ role: 'user', parts: [{ inline_data: { mime_type: 'image/jpeg', data: img } }, { text: mode === 'code' ? (C.code ? String(C.code).replace('{ex}', ex) : CODE_PROMPT(ex)) : (C.hand ? String(C.hand) : PROMPT) }] }];
  // 新的 Flash 默认会“想”很久：让它少想一点（读字用不着），不认这个设置的模型就不加
  const cfg = (think: boolean) => JSON.stringify({ contents, generationConfig: Object.assign({ temperature: 0, responseMimeType: 'application/json' }, think && C.think !== '' ? { thinkingConfig: { thinkingLevel: C.think || 'low' } } : {}) });
  const t0 = Date.now(), budget = mode === 'code' ? 20000 : 50000; // 整个最多等这么久（网页那边等 60 秒）
  let last = 'none';
  let ms: string[] = []; try { ms = await models(); } catch (_e) { return out({ error: 'models' }, 502); }
  if (!ms.length) return out({ error: 'nomodel' }, 502);
  for (const mdl of ms) {
    const left = budget - (Date.now() - t0); if (left < 4000) { last = last === 'none' ? 'slow' : last; break; }
    const call = async (think: boolean) => { const ac = new AbortController(), tm = setTimeout(() => ac.abort(), left); try { return await fetch(G + 'models/' + mdl + ':generateContent', { method: 'POST', headers: { 'content-type': 'application/json', 'x-goog-api-key': KEY }, body: cfg(think), signal: ac.signal }); } finally { clearTimeout(tm); } };
    let r: Response;
    try { r = await call(/gemini-[3-9]/.test(mdl)); if (r.status === 400) r = await call(false); } catch (_e) { last = 'slow'; continue; } // 太慢：换下一个模型
    if (r.status === 429) { last = 'quota'; continue; } // 这个模型今天的免费次数用完了，换下一个
    if (!r.ok) { last = 'http' + r.status + ' ' + mdl; continue; }
    const j = await r.json();
    const t = ((j.candidates || [])[0]?.content?.parts || []).filter((p: any) => !p.thought).map((p: any) => p.text || '').join('');
    try { const o = JSON.parse(t.replace(/^```(?:json)?\s*|\s*```$/g, '')); return out(mode === 'code' ? { ok: true, model: mdl, ms: Date.now() - t0, codes: Array.isArray(o.codes) ? o.codes : [] } : { ok: true, model: mdl, lines: o.lines || [], total: o.total ?? null }); }
    catch (_e) { last = 'parse'; continue; }
  }
  return out({ error: last }, last === 'quota' ? 429 : 502);
});
