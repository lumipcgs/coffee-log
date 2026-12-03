-- 朋友的位置：執行過前面的 schema 之後，再執行這段一次
begin;
-- 每人只留最後一次的行政區名稱，不存座標、不留歷史
create table public.whereabouts (
  user_id uuid primary key default auth.uid() references public.profiles on delete cascade,
  place text not null check (char_length(btrim(place)) between 1 and 60),
  wx text not null default '' check (char_length(wx) <= 40),
  at timestamptz not null default now()
);
create function public.t_where() returns trigger language plpgsql security definer set search_path = '' as $$
begin new.at := now(); return new; end $$;
create trigger t_where before insert or update on public.whereabouts for each row execute function public.t_where();
alter table public.whereabouts enable row level security;
revoke all on public.whereabouts from anon, authenticated;
grant select, delete on public.whereabouts to authenticated;
grant insert (user_id, place, wx), update (user_id, place, wx) on public.whereabouts to authenticated;
-- 只有好友看得到，而且超過 24 小時就看不到
create policy w_r on public.whereabouts for select to authenticated using (user_id = (select auth.uid()) or (at > now() - interval '24 hours' and public.is_friend(user_id)));
create policy w_i on public.whereabouts for insert to authenticated with check (user_id = (select auth.uid()));
create policy w_u on public.whereabouts for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy w_d on public.whereabouts for delete to authenticated using (user_id = (select auth.uid()));
revoke execute on function public.t_where() from public, anon, authenticated;
commit;
