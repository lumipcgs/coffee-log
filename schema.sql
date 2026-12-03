-- 咖啡手帳朋友圈：整段貼到 Supabase 的 SQL Editor 執行一次
begin;
create table public.profiles (
  id uuid primary key default auth.uid() references auth.users on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 20),
  color smallint not null default 0 check (color between 0 and 7),
  bio text not null default '' check (char_length(bio) <= 80),
  photo text check (char_length(photo) <= 40000 and photo ~ '^data:image/jpeg;base64,[A-Za-z0-9+/]+=*$'),
  auto_share boolean not null default false
);
create table public.invites (
  user_id uuid primary key references public.profiles on delete cascade,
  code text not null unique default replace(gen_random_uuid()::text, '-', '')
);
-- 一組朋友只有一列；a < b，asker 是提出邀請的人
create table public.friends (
  a uuid not null references auth.users on delete cascade,
  b uuid not null references auth.users on delete cascade,
  asker uuid not null, ok boolean not null default false,
  primary key (a, b), check (a < b), check (asker in (a, b))
);
create index friends_b on public.friends (b);
-- 私人備份：只有本人能讀寫
create table public.records (
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  kind text not null check (kind in ('brew', 'bean', 'cup', 'shops')),
  id text not null check (char_length(id) between 1 and 40),
  data jsonb, deleted boolean not null default false,
  updated_at timestamptz not null default clock_timestamp(),
  primary key (user_id, kind, id), check (pg_column_size(data) < 200000)
);
create index records_pull on public.records (user_id, updated_at);
-- 分享給朋友的版本（不含價錢）
create table public.posts (
  user_id uuid not null default auth.uid() references public.profiles on delete cascade,
  id text not null check (char_length(id) between 1 and 40),
  data jsonb not null check (jsonb_typeof(data) = 'object' and pg_column_size(data) < 20000),
  created_at timestamptz not null default now(),
  primary key (user_id, id)
);
create index posts_new on public.posts (created_at desc);
create table public.likes (
  post_user uuid not null, post_id text not null,
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  primary key (post_user, post_id, user_id),
  foreign key (post_user, post_id) references public.posts (user_id, id) on delete cascade
);
create table public.comments (
  id uuid primary key default gen_random_uuid(),
  post_user uuid not null, post_id text not null,
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  name text not null default '',
  body text not null check (char_length(btrim(body)) between 1 and 300),
  created_at timestamptz not null default now(),
  foreign key (post_user, post_id) references public.posts (user_id, id) on delete cascade
);
create index comments_post on public.comments (post_user, post_id);

create function public.is_friend(u uuid) returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.friends f where f.ok and f.a = least(u, auth.uid()) and f.b = greatest(u, auth.uid())) $$;
create function public.can_see(u uuid) returns boolean language sql stable security definer set search_path = '' as $$
  select u = auth.uid() or public.is_friend(u) $$;
create function public.linked(u uuid) returns boolean language sql stable security definer set search_path = '' as $$
  select u = auth.uid() or exists (select 1 from public.friends f where f.a = least(u, auth.uid()) and f.b = greatest(u, auth.uid())) $$;

-- 邀請碼 → 送出好友邀請；對方也邀過我就直接成為朋友
create function public.add_friend(c text) returns text language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid(); u uuid; f public.friends;
begin
  if me is null or not exists (select 1 from public.profiles where id = me) then raise exception 'no profile'; end if;
  select user_id into u from public.invites where code = c;
  if u is null then return 'none'; end if;
  if u = me then return 'self'; end if;
  insert into public.friends (a, b, asker) values (least(u, me), greatest(u, me), me) on conflict do nothing;
  select * into f from public.friends where a = least(u, me) and b = greatest(u, me);
  if not f.ok and f.asker = u then update public.friends set ok = true where a = f.a and b = f.b; return 'friend'; end if;
  return case when f.ok then 'friend' else 'sent' end;
end $$;
create function public.accept_friend(u uuid) returns void language sql security definer set search_path = '' as $$
  update public.friends set ok = true where a = least(u, auth.uid()) and b = greatest(u, auth.uid()) and asker = u and u <> auth.uid() $$;
create function public.my_code(renew boolean default false) returns text language plpgsql security definer set search_path = '' as $$
declare r text;
begin
  insert into public.invites (user_id) values (auth.uid()) on conflict do nothing;
  if renew then update public.invites set code = replace(gen_random_uuid()::text, '-', '') where user_id = auth.uid(); end if;
  select code into r from public.invites where user_id = auth.uid(); return r;
end $$;
create function public.delete_me() returns void language sql security definer set search_path = '' as $$
  delete from auth.users where id = auth.uid() $$;

create function public.t_record() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  new.updated_at := clock_timestamp();
  if tg_op = 'INSERT' and (select count(*) from public.records where user_id = new.user_id) >= 20000 then raise exception 'quota'; end if;
  return new;
end $$;
create trigger t_record before insert or update on public.records for each row execute function public.t_record();
create function public.t_post() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if (select count(*) from public.posts where user_id = new.user_id) >= 5000 then raise exception 'quota'; end if;
  new.created_at := now(); return new;
end $$;
create trigger t_post before insert on public.posts for each row execute function public.t_post();
create function public.t_comment() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if (select count(*) from public.comments where user_id = new.user_id) >= 10000 then raise exception 'quota'; end if;
  select p.name into new.name from public.profiles p where p.id = new.user_id; if new.name is null then raise exception 'no profile'; end if;
  new.created_at := now(); return new;
end $$;
create trigger t_comment before insert on public.comments for each row execute function public.t_comment();

alter table public.profiles enable row level security;
alter table public.invites enable row level security;
alter table public.friends enable row level security;
alter table public.records enable row level security;
alter table public.posts enable row level security;
alter table public.likes enable row level security;
alter table public.comments enable row level security;
revoke all on public.profiles, public.invites, public.friends, public.records, public.posts, public.likes, public.comments from anon, authenticated;
grant select, insert, update on public.profiles, public.records to authenticated;
grant select, delete on public.friends to authenticated;
grant select, insert, delete on public.posts, public.likes, public.comments to authenticated;
grant update (user_id, id, data) on public.posts to authenticated;

create policy p_r on public.profiles for select to authenticated using (public.linked(id));
create policy p_i on public.profiles for insert to authenticated with check (id = (select auth.uid()));
create policy p_u on public.profiles for update to authenticated using (id = (select auth.uid())) with check (id = (select auth.uid()));
create policy f_r on public.friends for select to authenticated using ((select auth.uid()) in (a, b));
create policy f_d on public.friends for delete to authenticated using ((select auth.uid()) in (a, b));
create policy r_all on public.records for all to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy o_r on public.posts for select to authenticated using (public.can_see(user_id));
create policy o_i on public.posts for insert to authenticated with check (user_id = (select auth.uid()));
create policy o_u on public.posts for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy o_d on public.posts for delete to authenticated using (user_id = (select auth.uid()));
create policy l_r on public.likes for select to authenticated using (public.can_see(post_user));
create policy l_i on public.likes for insert to authenticated with check (user_id = (select auth.uid()) and public.can_see(post_user));
create policy l_d on public.likes for delete to authenticated using (user_id = (select auth.uid()));
create policy c_r on public.comments for select to authenticated using (public.can_see(post_user));
create policy c_i on public.comments for insert to authenticated with check (user_id = (select auth.uid()) and public.can_see(post_user));
create policy c_d on public.comments for delete to authenticated using ((select auth.uid()) in (user_id, post_user));

revoke execute on all functions in schema public from public, anon;
grant execute on function public.is_friend(uuid), public.can_see(uuid), public.linked(uuid), public.add_friend(text), public.accept_friend(uuid), public.my_code(boolean), public.delete_me() to authenticated;
commit;
