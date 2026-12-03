-- 咖啡社對戰：執行過前面的 schema 之後，再執行這段一次
begin;
create table public.battles (
  id uuid primary key default gen_random_uuid(),
  by_user uuid not null references public.profiles on delete cascade,
  vs_user uuid references public.profiles on delete cascade, -- 空的＝向全社下戰帖
  say text not null default '' check (char_length(say) <= 60),
  a jsonb not null check (jsonb_typeof(a) = 'object' and pg_column_size(a) < 4000),
  b jsonb check (jsonb_typeof(b) = 'object' and pg_column_size(b) < 4000),
  created_at timestamptz not null default now(),
  ends_at timestamptz,
  check (by_user is distinct from vs_user), check ((b is null) = (ends_at is null)), check (b is null or vs_user is not null)
);
create index battles_new on public.battles (created_at desc);
create index battles_by on public.battles (by_user, created_at desc);
create table public.battle_votes (
  battle_id uuid not null references public.battles on delete cascade,
  user_id uuid not null references public.profiles on delete cascade,
  side text not null check (side in ('a', 'b')),
  primary key (battle_id, user_id)
);

-- 戰帖 3 天沒人應就失效；應戰後投票 24 小時
create function public.battle_new(vs uuid, data jsonb, say text) returns uuid language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid(); r uuid;
begin
  if me is null or not exists (select 1 from public.profiles where id = me) then raise exception 'no profile'; end if;
  if vs is not null and not public.is_friend(vs) then raise exception 'not friend'; end if;
  perform pg_advisory_xact_lock(hashtext(me::text));
  if (select count(*) from public.battles where by_user = me and created_at > now() - interval '1 day') >= 20
    or (select count(*) from public.battles where by_user = me and b is null and created_at > now() - interval '3 days') >= 5 then raise exception 'quota'; end if;
  insert into public.battles (by_user, vs_user, a, say) values (me, vs, data, btrim(coalesce(battle_new.say, ''))) returning id into r; return r;
end $$;
create function public.battle_answer(bid uuid, data jsonb) returns void language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid(); x public.battles;
begin
  if me is null or not exists (select 1 from public.profiles where id = me) then raise exception 'no profile'; end if;
  select * into x from public.battles where battles.id = bid for update;
  if x.id is null or x.b is not null or x.by_user = me or x.created_at <= now() - interval '3 days' or (x.vs_user is not null and x.vs_user <> me) or public.is_blocked(x.by_user) then raise exception 'closed'; end if;
  if data is null then
    if x.vs_user = me then delete from public.battles where battles.id = bid; return; end if; raise exception 'closed';
  end if;
  update public.battles set b = data, vs_user = me, ends_at = now() + interval '24 hours' where battles.id = bid;
end $$;
create function public.battle_vote(bid uuid, side text) returns void language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid(); x public.battles;
begin
  if me is null or not exists (select 1 from public.profiles where id = me) then raise exception 'no profile'; end if;
  select * into x from public.battles where battles.id = bid for share;
  if x.id is null or x.ends_at is null or x.ends_at <= now() or me in (x.by_user, x.vs_user) or public.is_blocked(x.by_user) or public.is_blocked(x.vs_user) then raise exception 'closed'; end if;
  insert into public.battle_votes values (bid, me, battle_vote.side) on conflict do nothing; -- 投了不能改
end $$;
create function public.battle_drop(bid uuid) returns void language sql security definer set search_path = '' as $$
  delete from public.battles where id = bid and by_user = auth.uid() and b is null $$;
-- 投過票、對戰雙方或結束後才看得到票數。沒登入的人也能看，但拿不到帳號編號
create function public.battle_list() returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(to_jsonb(x) order by x.created_at desc), '[]') from (
    select t.id, case when auth.uid() is null then md5(t.by_user::text) else t.by_user::text end as by_user, case when auth.uid() is null then md5(t.vs_user::text) else t.vs_user::text end as vs_user, pa.name as by_name, pa.color as by_color, pb.name as vs_name, pb.color as vs_color, t.say, t.a, t.b, t.created_at, t.ends_at, (t.ends_at <= now()) as done, t.mine,
      case when t.open then t.na end as na, case when t.open then t.nb end as nb
    from (
      select q.*, v.side as mine, (q.ends_at <= now() or v.side is not null or auth.uid() in (q.by_user, q.vs_user)) as open,
        (select count(*) from public.battle_votes z where z.battle_id = q.id and z.side = 'a') as na, (select count(*) from public.battle_votes z where z.battle_id = q.id and z.side = 'b') as nb
      from public.battles q left join public.battle_votes v on v.battle_id = q.id and v.user_id = auth.uid()
      where (q.b is not null or (q.created_at > now() - interval '3 days' and (q.vs_user is null or auth.uid() in (q.by_user, q.vs_user))))
        and not public.is_blocked(q.by_user) and (q.vs_user is null or not public.is_blocked(q.vs_user))
      order by q.created_at desc limit 60) t
    join public.profiles pa on pa.id = t.by_user left join public.profiles pb on pb.id = t.vs_user) x $$;

alter table public.battles enable row level security;
alter table public.battle_votes enable row level security;
revoke all on public.battles, public.battle_votes from anon, authenticated;
revoke execute on function public.battle_new(uuid, jsonb, text), public.battle_answer(uuid, jsonb), public.battle_vote(uuid, text), public.battle_drop(uuid), public.battle_list() from public, anon, authenticated;
grant execute on function public.battle_new(uuid, jsonb, text), public.battle_answer(uuid, jsonb), public.battle_vote(uuid, text), public.battle_drop(uuid), public.battle_list() to authenticated;
grant execute on function public.battle_list() to anon;
commit;
notify pgrst, 'reload schema';
