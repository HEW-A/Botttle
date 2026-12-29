-- users.username の UNIQUE 制約を外す(Issue #74)。
--
-- username は画面に出す表示名で、ユーザーを見分けるのは主キーの user_id。
-- 同じ表示名のユーザーがいても困らないので、重複を許す。
--
-- 制約は初期スキーマで列に unique を付けて作ったもので、名前は通常 users_username_key になる。
-- Supabase 上で名前が違っていても外せるよう、username 列だけに付いている UNIQUE 制約を探して消す。

do $$
declare
  constraint_name text;
begin
  for constraint_name in
    select c.conname
    from pg_constraint c
    where c.conrelid = 'public.users'::regclass
      and c.contype = 'u'
      and c.conkey = array[
        (select a.attnum
         from pg_attribute a
         where a.attrelid = 'public.users'::regclass
           and a.attname = 'username')
      ]::smallint[]
  loop
    execute format('alter table public.users drop constraint %I', constraint_name);
  end loop;
end
$$;
