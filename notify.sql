-- 家有老墨 · App 通知（App 关着也能提醒老板：新上传等确认、待审批、待确认删除）
-- 用法：Supabase 后台 → SQL Editor → New query → 把这整段粘进去 → Run。只需要运行一次（重复运行也没关系）。
-- 原理：手机打开“通知”时生成一串随机暗号，登录的人把暗号登记在这里；App 关着时，手机每隔一会儿拿暗号来问
--       “现在有几条等我处理”，只回答几个数字，不回答任何商品、价格、人名。

create table if not exists public.notif_dev (
  tok text primary key,                 -- 暗号的指纹（sha256），不存暗号本身
  uid uuid not null references auth.users (id) on delete cascade,
  at timestamptz not null default now()
);
alter table public.notif_dev enable row level security;
revoke all on public.notif_dev from anon, authenticated;

-- 登录的人登记自己手机的暗号
create or replace function public.notif_register(p_tok text) returns void
language plpgsql volatile security definer set search_path = public as $$
begin
  if auth.uid() is null or length(coalesce(p_tok, '')) < 32 then raise exception 'bad request'; end if;
  insert into public.notif_dev (tok, uid) values (encode(sha256(convert_to(p_tok, 'UTF8')), 'hex'), auth.uid())
    on conflict (tok) do update set uid = excluded.uid, at = now();
end $$;

-- 关掉通知：删掉这个暗号
create or replace function public.notif_unregister(p_tok text) returns void
language sql volatile security definer set search_path = public as $$
  delete from public.notif_dev where tok = encode(sha256(convert_to(coalesce(p_tok, ''), 'UTF8')), 'hex');
$$;

-- 手机拿暗号来问：现在有几条等我处理（别人做的才算，自己做的不算）
create or replace function public.notif_check(p_tok text) returns json
language plpgsql volatile security definer set search_path = public as $$
declare
  h text := encode(sha256(convert_to(coalesce(p_tok, ''), 'UTF8')), 'hex');
  u uuid; m record; me text; boss boolean;
  n_apv int := 0; n_up int := 0; n_del int := 0; x int;
begin
  select d.uid into u from public.notif_dev d where d.tok = h;
  if u is null then return json_build_object('ok', false); end if;
  select mm.is_owner, mm.perms into m from public.members mm where mm.uid = u;
  if not found then return json_build_object('ok', false); end if;
  update public.notif_dev set at = now() where tok = h;
  me := u::text;
  boss := m.is_owner or 'apv' = any(m.perms);
  if boss then
    -- 待审批：开单 / 入库 / 调货 / 盘点（按单算），改动和上传的款，订货单
    select count(distinct (case when mv ? 'ord' then 'o' || (mv->>'ord') when mv ? 'rcv' then 'r' || (mv->>'rcv') else 'n' || coalesce(mv->>'n', mv->>'id', '') end) || '|' || coalesce(mv->>'who', ''))
      into x
      from public.docs d, jsonb_array_elements(case when jsonb_typeof(d.data->'moves') = 'array' then d.data->'moves' else '[]'::jsonb end) mv
      where d.ns = 'shop' and d.col = 'stock'
        and mv->'rv' is not null and mv->'rv' not in ('null'::jsonb, 'false'::jsonb, '0'::jsonb, '""'::jsonb)
        and coalesce(mv->>'who', '') <> me;
    n_apv := n_apv + coalesce(x, 0);
    select count(*) into x from public.docs d
      where d.ns = 'shop' and d.col in ('items', 'edits') and jsonb_typeof(d.data->'rv') = 'object'
        and coalesce(d.data->>'confirmed', '') <> 'false' and coalesce(d.data->'rv'->>'who', '') <> me;
    n_apv := n_apv + coalesce(x, 0);
    select count(*) into x from public.docs d
      where d.ns = 'shop' and d.col = 'po' and d.data->'rv' is not null
        and d.data->'rv' not in ('null'::jsonb, 'false'::jsonb, '0'::jsonb, '""'::jsonb) and coalesce(d.data->>'rvw', '') <> me;
    n_apv := n_apv + coalesce(x, 0);
    -- 别人新上传、还没确认的图片
    select count(*) into n_up from public.docs d
      where d.ns = 'shop' and d.col = 'items' and d.data->>'confirmed' = 'false' and coalesce(d.data->>'deleted', '') <> 'true'
        and jsonb_typeof(d.data->'rv') = 'object' and coalesce(d.data->'rv'->>'who', '') <> me;
  end if;
  if m.is_owner then
    -- 有人申请删除开单 / 入库单
    select count(*) into n_del
      from public.docs d, jsonb_array_elements(case when jsonb_typeof(d.data->'moves') = 'array' then d.data->'moves' else '[]'::jsonb end) mv
      where d.ns = 'shop' and d.col = 'stock'
        and jsonb_typeof(mv->'del') = 'object' and (mv ? 'ord' or mv ? 'rcv')
        and coalesce(mv->'del'->>'who', '') <> me;
  end if;
  return json_build_object('ok', true, 'apv', n_apv, 'up', n_up, 'del', n_del);
end $$;

revoke all on function public.notif_register(text) from public, anon;
grant execute on function public.notif_register(text) to authenticated;
grant execute on function public.notif_unregister(text) to anon, authenticated;
grant execute on function public.notif_check(text) to anon, authenticated;
