-- 聊天、群組、搜尋、封鎖、通知：執行過 schema.sql（和 schema-2-photo.sql）之後，再執行這段一次
begin;
-- 設了 ID 才搜尋得到
alter table public.profiles add column handle text unique check (handle ~ '^[a-z0-9_.]{3,20}$');
alter table public.likes add column created_at timestamptz not null default now();
revoke insert on public.likes from authenticated;
grant insert (post_user, post_id, user_id) on public.likes to authenticated;

create table public.blocks (
  user_id uuid not null references auth.users on delete cascade,
  other uuid not null references auth.users on delete cascade,
  primary key (user_id, other)
);
create table public.groups (id uuid primary key default gen_random_uuid(), name text not null check (char_length(btrim(name)) between 1 and 30));
-- 最早加入的人是群主
create table public.members (
  group_id uuid not null references public.groups on delete cascade,
  user_id uuid not null references auth.users on delete cascade,
  joined_at timestamptz not null default clock_timestamp(),
  since bigint not null default 0, seen bigint not null default 0,
  primary key (group_id, user_id)
);
create index members_user on public.members (user_id);
create table public.messages (
  id bigint generated always as identity primary key,
  from_user uuid not null default auth.uid() references auth.users on delete cascade,
  to_user uuid references auth.users on delete cascade,
  group_id uuid references public.groups on delete cascade,
  body text not null check (char_length(btrim(body)) between 1 and 1000),
  data jsonb check (jsonb_typeof(data) = 'object' and pg_column_size(data) < 4000),
  created_at timestamptz not null default now(),
  seen boolean not null default false,
  check (num_nonnulls(to_user, group_id) = 1)
);
create index messages_pair on public.messages (least(from_user, to_user), greatest(from_user, to_user), id desc) where to_user is not null;
create index messages_group on public.messages (group_id, id desc) where group_id is not null;
create index messages_unread on public.messages (to_user) where not seen;
create index messages_rate on public.messages (from_user, created_at desc);

create function public.is_blocked(u uuid) returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.blocks where (user_id = auth.uid() and other = u) or (user_id = u and other = auth.uid())) $$;
create function public.can_read(g uuid, m bigint) returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.members where group_id = g and user_id = auth.uid() and since < m) $$;
create function public.is_member(g uuid) returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.members where group_id = g and user_id = auth.uid()) $$;
create function public.is_host(g uuid) returns boolean language sql stable security definer set search_path = '' as $$
  select auth.uid() = (select user_id from public.members where group_id = g order by joined_at, user_id limit 1) $$;
-- 同群組的人也看得到彼此的個人檔案
create or replace function public.linked(u uuid) returns boolean language sql stable security definer set search_path = '' as $$
  select u = auth.uid() or exists (select 1 from public.friends f where f.a = least(u, auth.uid()) and f.b = greatest(u, auth.uid()))
    or (not public.is_blocked(u) and exists (select 1 from public.members x join public.members y using (group_id) where x.user_id = auth.uid() and y.user_id = u)) $$;

create function public.ask(u uuid) returns text language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid(); f public.friends;
begin
  if me is null or not exists (select 1 from public.profiles where id = me) then raise exception 'no profile'; end if;
  if u = me then return 'self'; end if;
  if u is null or public.is_blocked(u) then return 'none'; end if;
  perform pg_advisory_xact_lock(hashtext(me::text));
  select * into f from public.friends where a = least(u, me) and b = greatest(u, me);
  if f.a is null then
    if (select count(*) from public.friends where asker = me and not ok) >= 50 then raise exception 'too many'; end if;
    insert into public.friends (a, b, asker) values (least(u, me), greatest(u, me), me) on conflict do nothing;
    select * into f from public.friends where a = least(u, me) and b = greatest(u, me);
  end if;
  if not f.ok and f.asker = u then update public.friends set ok = true where a = f.a and b = f.b; return 'friend'; end if;
  return case when f.ok then 'friend' else 'sent' end;
end $$;
create or replace function public.add_friend(c text) returns text language sql security definer set search_path = '' as $$
  select public.ask((select user_id from public.invites where code = c)) $$;
create function public.add_friend_id(u uuid) returns text language sql security definer set search_path = '' as $$
  select public.ask((select id from public.profiles where id = u and (handle is not null or public.linked(u)))) $$;
create function public.search_users(q text) returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(to_jsonb(x)), '[]') from (
    select p.id, p.name, p.handle, p.color, p.bio, p.photo from public.profiles p
    where auth.uid() is not null and exists (select 1 from public.profiles where id = auth.uid())
      and char_length(btrim(q)) between 2 and 20 and p.handle is not null and p.id <> auth.uid() and not public.is_blocked(p.id)
      and (starts_with(p.handle, ltrim(lower(btrim(q)), '@')) or starts_with(lower(p.name), lower(btrim(q))))
    order by p.handle limit 10) x $$;
create function public.block_user(u uuid) returns void language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null or u is null or u = auth.uid() then return; end if;
  insert into public.blocks values (auth.uid(), u) on conflict do nothing;
  delete from public.friends where a = least(u, auth.uid()) and b = greatest(u, auth.uid());
end $$;
create function public.unblock_user(u uuid) returns void language sql security definer set search_path = '' as $$
  delete from public.blocks where user_id = auth.uid() and other = u $$;
create function public.my_blocks() returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'name', p.name)), '[]') from public.blocks b join public.profiles p on p.id = b.other where b.user_id = auth.uid() $$;

create function public.group_add(g uuid, ids uuid[]) returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_member(g) then raise exception 'not member'; end if;
  perform 1 from public.groups where id = g for update;
  insert into public.members (group_id, user_id, since, seen)
    select g, u, coalesce((select max(id) from public.messages), 0), coalesce((select max(id) from public.messages), 0)
    from (select distinct unnest(ids) as u) t where public.is_friend(u) on conflict do nothing;
  if (select count(*) from public.members where group_id = g) > 30 then raise exception 'full'; end if;
end $$;
create function public.group_new(n text, ids uuid[]) returns uuid language plpgsql security definer set search_path = '' as $$
declare g uuid;
begin
  if not exists (select 1 from public.profiles where id = auth.uid()) then raise exception 'no profile'; end if;
  perform pg_advisory_xact_lock(hashtext(auth.uid()::text));
  if (select count(*) from public.members where user_id = auth.uid()) >= 50 then raise exception 'too many'; end if;
  insert into public.groups (name) values (btrim(n)) returning id into g;
  insert into public.members (group_id, user_id) values (g, auth.uid());
  perform public.group_add(g, ids); return g;
end $$;
create function public.group_rename(g uuid, n text) returns void language plpgsql security definer set search_path = '' as $$
begin if not public.is_host(g) then raise exception 'not host'; end if; update public.groups set name = btrim(n) where id = g; end $$;
-- 自己退出，或群主移除成員
create function public.group_drop(g uuid, u uuid) returns void language plpgsql security definer set search_path = '' as $$
begin if auth.uid() is null or not (u = auth.uid() or public.is_host(g)) then raise exception 'not host'; end if; delete from public.members where group_id = g and user_id = u; end $$;
create function public.t_member() returns trigger language plpgsql security definer set search_path = '' as $$
begin delete from public.groups where id = old.group_id and not exists (select 1 from public.members where group_id = old.group_id); return null; end $$;
create trigger t_member after delete on public.members for each row execute function public.t_member();
create function public.group_info(g uuid) returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('id', r.id, 'name', r.name, 'host', public.is_host(g), 'members',
    (select coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'name', p.name, 'color', p.color, 'photo', p.photo) order by m.joined_at, m.user_id), '[]') from public.members m join public.profiles p on p.id = m.user_id where m.group_id = g))
  from public.groups r where r.id = g and public.is_member(g) $$;

create function public.t_message() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  perform pg_advisory_xact_lock(hashtext(new.from_user::text));
  if (select count(*) from public.messages where from_user = new.from_user and created_at > now() - interval '1 minute') >= 40 then raise exception 'slow'; end if;
  new.created_at := now(); new.seen := false; return new;
end $$;
create trigger t_message before insert on public.messages for each row execute function public.t_message();

-- u、g 擇一
create function public.chat_msgs(u uuid default null, g uuid default null, after bigint default 0, before bigint default null) returns jsonb language sql stable set search_path = '' as $$
  select coalesce(jsonb_agg(to_jsonb(x) order by x.id), '[]') from (
    select m.id, m.from_user, m.body, m.data, m.created_at from public.messages m
    where ((g is null and least(m.from_user, m.to_user) = least(u, auth.uid()) and greatest(m.from_user, m.to_user) = greatest(u, auth.uid())) or (g is not null and m.group_id = g))
      and m.id > after and (before is null or m.id < before) order by m.id desc limit 50) x $$;
create function public.chat_list() returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(to_jsonb(x)), '[]') from (
    (select distinct on (p.peer) 'u:' || p.peer as key, null::text as name, null::int as size, p.id, p.body, p.created_at, p.from_user = auth.uid() as mine, null::text as who,
      (select count(*) from public.messages n where n.to_user = auth.uid() and n.from_user = p.peer and not n.seen) as unread
    from (select m.*, case when m.from_user = auth.uid() then m.to_user else m.from_user end as peer from public.messages m where m.to_user is not null and auth.uid() in (m.from_user, m.to_user)) p
    order by p.peer, p.id desc)
    union all
    select 'g:' || r.id, r.name, (select count(*)::int from public.members where group_id = r.id), l.id, l.body, l.created_at, l.from_user = auth.uid(), (select name from public.profiles where id = l.from_user),
      (select count(*) from public.messages n where n.group_id = r.id and n.id > greatest(me.seen, me.since) and n.from_user <> auth.uid())
    from public.members me join public.groups r on r.id = me.group_id
      left join lateral (select * from public.messages m where m.group_id = r.id and m.id > me.since order by m.id desc limit 1) l on true
    where me.user_id = auth.uid()) x $$;
create function public.mark_seen(upto bigint, u uuid default null, g uuid default null) returns void language plpgsql security definer set search_path = '' as $$
begin
  if g is not null then update public.members set seen = greatest(seen, upto) where group_id = g and user_id = auth.uid();
  else update public.messages set seen = true where to_user = auth.uid() and from_user = u and id <= upto and not seen; end if;
end $$;
create function public.activity() returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(to_jsonb(x) order by x.created_at desc), '[]') from (
    select * from (
      select 'like' as kind, l.user_id, p.name, l.post_id, o.data->>'title' as title, null::text as body, l.created_at
        from public.likes l join public.posts o on o.user_id = l.post_user and o.id = l.post_id join public.profiles p on p.id = l.user_id where l.post_user = auth.uid() and l.user_id <> auth.uid()
      union all
      select 'comment', c.user_id, c.name, c.post_id, o.data->>'title', c.body, c.created_at
        from public.comments c join public.posts o on o.user_id = c.post_user and o.id = c.post_id where c.post_user = auth.uid() and c.user_id <> auth.uid()) a
    where not public.is_blocked(a.user_id) order by created_at desc limit 50) x $$;

alter table public.blocks enable row level security;
alter table public.groups enable row level security;
alter table public.members enable row level security;
alter table public.messages enable row level security;
revoke all on public.blocks, public.groups, public.members, public.messages from anon, authenticated;
grant select, delete on public.messages to authenticated;
grant insert (to_user, group_id, body, data) on public.messages to authenticated;
create policy m_r on public.messages for select to authenticated using ((select auth.uid()) in (from_user, to_user) or (group_id is not null and public.can_read(group_id, id)));
create policy m_i on public.messages for insert to authenticated with check (from_user = (select auth.uid()) and ((to_user is not null and public.is_friend(to_user)) or (group_id is not null and public.is_member(group_id))));
create policy m_d on public.messages for delete to authenticated using (from_user = (select auth.uid()));
revoke execute on all functions in schema public from public, anon, authenticated;
grant execute on function public.is_friend(uuid), public.can_see(uuid), public.linked(uuid), public.add_friend(text), public.accept_friend(uuid), public.my_code(boolean), public.delete_me(),
  public.can_read(uuid, bigint), public.is_member(uuid), public.add_friend_id(uuid), public.search_users(text), public.block_user(uuid), public.unblock_user(uuid), public.my_blocks(),
  public.group_add(uuid, uuid[]), public.group_new(text, uuid[]), public.group_rename(uuid, text), public.group_drop(uuid, uuid), public.group_info(uuid),
  public.chat_msgs(uuid, uuid, bigint, bigint), public.chat_list(), public.mark_seen(bigint, uuid, uuid), public.activity() to authenticated;
commit;
notify pgrst, 'reload schema';
