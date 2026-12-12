-- 家有老墨 B · 独立版 数据库设置
-- 用法：Supabase 后台 → SQL Editor → New query → 把这整段粘进去 → Run。只需要运行一次（重复运行也没关系）。
-- 运行前把下面 OWNER_EMAIL 换成你（老板）登录网站要用的邮箱。

-- ========== 0. 老板邮箱 ==========
create table if not exists public.settings (k text primary key, v text not null);
insert into public.settings (k, v) values ('owner_email', lower(trim('OWNER_EMAIL')))
  on conflict (k) do update set v = excluded.v;

-- ========== 1. 人员表 ==========
-- 每个注册的人一行。is_owner：老板（邮箱是上面那个的人）。perms：老板给他勾的权限（一项一项独立）。
-- 权限：ord 开单 / ordok 确认出库 / ohist 看已开的单 / stock 看库存 / po 订货 / rcv 入库 / move 调货 / ck 盘点
--       srec 看仓库记录 / up 上传新款 / edit 改商品 / apv 审批 / ledger 账本 / audit 改动记录
create table if not exists public.members (
  uid uuid primary key references auth.users (id) on delete cascade,
  email text not null default '',
  name text not null default '',
  is_owner boolean not null default false,
  perms text[] not null default '{}',
  at timestamptz not null default now()
);
alter table public.members add column if not exists is_owner boolean not null default false;
alter table public.members add column if not exists perms text[] not null default '{}';

create or replace function public.all_perms() returns text[] language sql immutable as $$
  select array['ord','ordok','ohist','stock','po','rcv','move','ck','srec','up','edit','apv','ledger','audit']::text[];
$$;
create or replace function public.write_perms() returns text[] language sql immutable as $$
  select array['ord','ordok','rcv','move','ck','po','up','edit','apv']::text[];
$$;
-- 我有哪些权限（老板全部都有；没登录、没权限的是空的）
create or replace function public.my_perms() returns text[]
language sql stable security definer set search_path = public as $$
  select coalesce((select case when m.is_owner then public.all_perms() || array['owner'] else m.perms end
                   from public.members m where m.uid = auth.uid()), '{}'::text[]);
$$;

-- 新注册的人自动进人员表；邮箱是老板邮箱的就是老板
create or replace function public.on_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.members (uid, email, name, is_owner)
  values (new.id, coalesce(new.email, ''), left(coalesce(new.raw_user_meta_data ->> 'name', new.raw_user_meta_data ->> 'full_name', ''), 20),
          lower(coalesce(new.email, '')) = (select v from public.settings where k = 'owner_email'))
  on conflict (uid) do nothing;
  return new;
end $$;
drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users for each row execute function public.on_new_user();
insert into public.members (uid, email, is_owner)
  select u.id, coalesce(u.email, ''), lower(coalesce(u.email, '')) = (select v from public.settings where k = 'owner_email')
  from auth.users u on conflict (uid) do nothing;
update public.members set is_owner = (lower(email) = (select v from public.settings where k = 'owner_email'));

alter table public.members enable row level security;
drop policy if exists members_read on public.members;
create policy members_read on public.members for select using (uid = auth.uid() or 'owner' = any(public.my_perms()) or 'ohist' = any(public.my_perms()) or 'ordok' = any(public.my_perms()) or 'srec' = any(public.my_perms()));

-- 老板给别人设权限（整组换掉）
create or replace function public.set_perms(p_uid uuid, p_perms text[]) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not ('owner' = any(public.my_perms())) then raise exception 'only owner'; end if;
  if p_uid = auth.uid() then raise exception 'cannot change yourself'; end if;
  update public.members
     set perms = coalesce((select array_agg(distinct x) from unnest(coalesce(p_perms, '{}')) x where x = any(public.all_perms())), '{}')
   where uid = p_uid and not is_owner;
end $$;
-- 每个人改自己的名字
create or replace function public.set_my_name(p_name text) returns void
language sql security definer set search_path = public as $$
  update public.members set name = left(trim(coalesce(p_name, '')), 20) where uid = auth.uid();
$$;
drop function if exists public.set_member(uuid, text, boolean);
drop function if exists public.remove_member(uuid);
revoke all on function public.set_perms(uuid, text[]) from public, anon;
revoke all on function public.set_my_name(text) from public, anon;
grant execute on function public.set_perms(uuid, text[]) to authenticated;
grant execute on function public.set_my_name(text) to authenticated;
grant execute on function public.my_perms() to anon, authenticated;

-- ========== 2. 数据表（所有库存、开单、账本……都在这里） ==========
create table if not exists public.docs (
  ns text not null default 'shop',
  col text not null,
  id text not null,
  data jsonb not null,
  upd timestamptz not null default now(),
  primary key (ns, col, id)
);
alter table public.docs replica identity full;

-- 规则：路径 → 读、写最低等级（跟原来 Claude 网站里的规则一样）
-- 规则：路径 → 谁能读、谁能写。all 所有人（包括没登录的）/ w 有任何一项“会改东西”的权限 / owner 只有老板 / 其他：列出的权限有一项就行
drop table if exists public.rules;
create table public.rules (ns text not null, path text not null, rd text not null, wr text not null, primary key (ns, path));
insert into public.rules (ns, path, rd, wr) values
  ('shop', '', 'all', 'w'),
  ('shop', 'edits', 'all', 'edit|apv'),
  ('shop', 'stock', 'stock|ord|ordok|rcv|move|ck|srec|apv', 'ord|ordok|rcv|move|ck|apv'),
  ('shop', 'po', 'po|rcv|stock|srec|apv', 'po|rcv|apv'),
  ('shop', 'ohist', 'ohist|ordok|apv', 'ordok|apv'),
  ('shop', 'sales', 'w|srec|ohist|stock', 'w'),
  ('shop', 'seen', 'owner', 'w'),
  ('shop', 'drop', 'w', 'w'),
  ('shop', 'perm', 'w', 'owner'),
  ('shop', 'cost', 'ledger', 'ledger'),
  ('shop', 'acct', 'ledger', 'ledger'),
  ('shop', 'debt', 'ledger', 'ledger'),
  ('shop', 'cfix', 'ledger', 'ledger'),
  ('shop', 'pfix', 'ledger', 'ledger'),
  ('shop', 'audit', 'audit', 'w'),
  ('shop', 'inbox', 'owner', 'owner'),
  ('shop', 'inbox/{self}', 'w', 'w'),
  ('shop', 'oshare', 'ordok', 'ordok'),
  ('shop', 'opend', 'ordok', 'ordok'),
  ('shop', 'opend/{self}', 'ord', 'ord'),
  ('shop', 'prq', 'w', 'w'),
  ('ledger', '', 'ledger', 'ledger');

-- 这一条路径，我能不能读（r）/写（w）
create or replace function public.allowed(p_ns text, p_path text, p_act text) returns boolean
language plpgsql stable security definer set search_path = public as $$
declare r record; best int := -1; v text := null; rp text; me text := coalesce(auth.uid()::text, '~'); mine text[] := public.my_perms();
begin
  for r in select * from public.rules where ns = p_ns loop
    rp := replace(r.path, '{self}', me);
    if rp = '' or p_path = rp or left(p_path, length(rp) + 1) = rp || '/' then
      if length(rp) > best then best := length(rp); v := case when p_act = 'r' then r.rd else r.wr end; end if;
    end if;
  end loop;
  if v is null then return false; end if;
  if v = 'all' then return true; end if;
  if 'owner' = any(mine) then return true; end if;
  if v = 'owner' then return false; end if;
  if v = 'w' then return mine && public.write_perms(); end if;
  return mine && string_to_array(v, '|');
end $$;
grant execute on function public.allowed(text, text, text) to anon, authenticated;
grant execute on function public.all_perms() to anon, authenticated;
grant execute on function public.write_perms() to anon, authenticated;

alter table public.docs enable row level security;
drop policy if exists docs_read on public.docs;
drop policy if exists docs_ins on public.docs;
drop policy if exists docs_upd on public.docs;
drop policy if exists docs_del on public.docs;
create policy docs_read on public.docs for select using (public.allowed(ns, col || '/' || id, 'r'));
create policy docs_ins on public.docs for insert with check (public.allowed(ns, col || '/' || id, 'w'));
create policy docs_upd on public.docs for update using (public.allowed(ns, col || '/' || id, 'w')) with check (public.allowed(ns, col || '/' || id, 'w'));
create policy docs_del on public.docs for delete using (public.allowed(ns, col || '/' || id, 'w'));
grant select on public.docs to anon;
grant select, insert, update, delete on public.docs to authenticated;
-- 邮箱只有老板能看（别人只看到名字）
revoke select on public.members from authenticated;
grant select (uid, name, is_owner, perms, at) on public.members to authenticated;
create or replace function public.members_full() returns setof public.members
language sql stable security definer set search_path = public as $$
  select * from public.members where 'owner' = any(public.my_perms()) order by at;
$$;
revoke all on function public.members_full() from public, anon;
grant execute on function public.members_full() to authenticated;

-- 实时同步（别人改了，你的手机马上更新）
do $$ begin
  alter publication supabase_realtime add table public.docs;
exception when duplicate_object then null; end $$;

-- 设置表、规则表、人员表：网页这边不能直接改（只能通过上面的函数）
alter table public.settings enable row level security;
alter table public.rules enable row level security;
revoke all on public.settings from anon, authenticated;
revoke all on public.rules from anon, authenticated;
revoke insert, update, delete, truncate on public.members from anon, authenticated;
revoke all on public.members from anon;
revoke insert, update, delete, truncate on public.docs from anon;

-- ========== 3. 图片（新上传的照片，原图不压缩） ==========
insert into storage.buckets (id, name, public) values ('assets', 'assets', true)
  on conflict (id) do update set public = true;
drop policy if exists assets_read on storage.objects;
drop policy if exists assets_upd on storage.objects;
create policy assets_read on storage.objects for select using (bucket_id = 'assets');
create policy assets_upd on storage.objects for update to authenticated
  using (bucket_id = 'assets' and (public.my_perms() && public.write_perms() or 'owner' = any(public.my_perms())))
  with check (bucket_id = 'assets' and (public.my_perms() && public.write_perms() or 'owner' = any(public.my_perms())));
drop policy if exists assets_up on storage.objects;
drop policy if exists assets_del on storage.objects;
create policy assets_up on storage.objects for insert to authenticated
  with check (bucket_id = 'assets' and (public.my_perms() && public.write_perms() or 'owner' = any(public.my_perms())));
create policy assets_del on storage.objects for delete to authenticated
  using (bucket_id = 'assets' and ('owner' = any(public.my_perms()) or 'apv' = any(public.my_perms())));

-- ========== 4. App 通知（内容和 notify.sql 一样） ==========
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
