-- =====================================================================
-- Ingresar / crear cuenta con Google (y se mantiene lo de Discord)
-- Quien entra con Google queda con: nombre de usuario sacado de su nombre de Google
-- (sin tildes ni espacios) y su foto de Google. Se puede correr varias veces.
-- Corre este archivo en Supabase → SQL Editor DESPUÉS de login_discord.sql.
-- =====================================================================
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
declare u text; m jsonb := coalesce(new.raw_user_meta_data, '{}'::jsonb);
  prov text := coalesce(new.raw_app_meta_data->>'provider', ''); did text; dname text; av text;
begin
  u := nullif(m->>'username', '');
  if prov = 'discord' then
    did := nullif(m->>'provider_id', '');
    dname := coalesce(nullif(m->'custom_claims'->>'global_name', ''), nullif(m->>'full_name', ''), nullif(m->>'name', ''));
    av := nullif(m->>'avatar_url', '');
    if u is null then u := coalesce(nullif(m->>'full_name', ''), nullif(m->>'name', ''), dname); end if;
    if did is not null and exists (select 1 from public.profiles where discord_id = did) then did := null; end if;
  elsif prov = 'google' then
    av := coalesce(nullif(m->>'avatar_url', ''), nullif(m->>'picture', ''));
    if u is null then
      u := coalesce(nullif(m->>'full_name', ''), nullif(m->>'name', ''), split_part(coalesce(new.email, ''), '@', 1));
      u := translate(u, 'áéíóúÁÉÍÓÚñÑüÜàèìòùÀÈÌÒÙçÇ', 'aeiouAEIOUnNuUaeiouAEIOUcC');
    end if;
  end if;
  -- el nombre de usuario solo acepta letras, números, punto y guion bajo (3 a 24)
  u := left(regexp_replace(coalesce(u, ''), '[^A-Za-z0-9_.]', '', 'g'), 20);
  if char_length(u) < 3 then u := 'alumno_' || substr(new.id::text, 1, 8); end if;
  if exists (select 1 from public.profiles where lower(username) = lower(u)) then
    u := left(u, 19) || '_' || substr(new.id::text, 1, 4);
  end if;
  insert into public.profiles(id, username, avatar_url, discord_id, discord_name)
  values (new.id, u, av, did, case when did is not null then dname end);
  return new;
end $$;
drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- La foto de Google también se acepta al guardar el perfil
create or replace function public.update_my_profile(p_avatar text, p_bio text, p_country text) returns void
language plpgsql volatile security definer set search_path = public as $$
declare cur text;
begin
  if auth.uid() is null then raise exception 'Inicia sesión'; end if;
  select avatar_url into cur from public.profiles where id = auth.uid();
  if p_avatar is not null and p_avatar <> ''
     and p_avatar is distinct from cur
     and p_avatar not like '%/storage/v1/object/public/avatars/' || auth.uid()::text || '/%'
     and p_avatar !~ '^https://cdn\.discordapp\.com/(avatars|embed/avatars)/[0-9A-Za-z/_.-]+$'
     and p_avatar !~ '^https://lh[0-9]\.googleusercontent\.com/[0-9A-Za-z/_.=-]+$' then
    raise exception 'Foto no válida';
  end if;
  update public.profiles set avatar_url = nullif(p_avatar, ''), bio = left(coalesce(p_bio, ''), 160), country = left(coalesce(p_country, ''), 40)
   where id = auth.uid();
end $$;
grant execute on function public.update_my_profile(text, text, text) to authenticated;
