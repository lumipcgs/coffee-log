-- 大頭貼：已經執行過 schema.sql 的專案，再執行這段一次
alter table public.profiles add column if not exists photo text
  check (char_length(photo) <= 40000 and photo ~ '^data:image/jpeg;base64,[A-Za-z0-9+/]+=*$');
notify pgrst, 'reload schema';
