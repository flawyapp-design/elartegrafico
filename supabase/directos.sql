-- Directos de Nicolás: aviso al celular cuando está en vivo (solo a quien lo activó) y estado "en vivo" en los charts.
-- Correr ANTES de volver a publicar la función send-push (la función nueva lee profiles.live_alerts).

-- 1) quién quiere el aviso de los directos
alter table public.profiles add column if not exists live_alerts boolean not null default false;

create or replace function public.set_live_alerts(p_on boolean) returns boolean
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'Inicia sesión para activar el aviso de los directos'; end if;
  update public.profiles set live_alerts = coalesce(p_on, false) where id = auth.uid();
  return coalesce(p_on, false);
end $$;
grant execute on function public.set_live_alerts(boolean) to authenticated;

create or replace function public.my_live_alerts() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select live_alerts from public.profiles where id = auth.uid()), false)
$$;
grant execute on function public.my_live_alerts() to authenticated;

-- 2) estado del directo (una sola fila)
create table if not exists public.live_status (
  id          int primary key default 1 check (id = 1),
  is_live     boolean not null default false,
  title       text not null default '',
  tiktok_url  text not null default 'https://www.tiktok.com/@el_arte_grafico/live',
  youtube_url text not null default '',
  started_at  timestamptz,
  updated_at  timestamptz not null default now()
);
insert into public.live_status (id) values (1) on conflict (id) do nothing;
alter table public.live_status enable row level security;
drop policy if exists live_status_read on public.live_status;
create policy live_status_read on public.live_status for select using (true);
grant select on public.live_status to anon, authenticated;

-- solo el administrador lo cambia
create or replace function public.admin_set_live(p_on boolean, p_title text default '', p_tiktok text default null, p_youtube text default null)
returns public.live_status
language plpgsql security definer set search_path = public as $$
declare r public.live_status;
begin
  if not public.is_admin() then raise exception 'Solo el administrador puede marcar el directo'; end if;
  if p_tiktok is not null and p_tiktok <> '' and p_tiktok !~* '^https://(www\.|m\.|vm\.)?tiktok\.com/' then raise exception 'El enlace de TikTok no es válido'; end if;
  if p_youtube is not null and p_youtube <> '' and p_youtube !~* '^https://(www\.|m\.)?(youtube\.com|youtu\.be)/' then raise exception 'El enlace de YouTube no es válido'; end if;
  update public.live_status set
    is_live     = coalesce(p_on, false),
    title       = left(coalesce(p_title, ''), 120),
    tiktok_url  = case when p_tiktok is null or p_tiktok = '' then tiktok_url else p_tiktok end,
    youtube_url = case when p_on then coalesce(p_youtube, '') else youtube_url end,
    started_at  = case when p_on and not is_live then now() when not p_on then null else started_at end,
    updated_at  = now()
  where id = 1
  returning * into r;
  return r;
end $$;
grant execute on function public.admin_set_live(boolean, text, text, text) to authenticated;

-- cuántos tienen el aviso activado (para el admin)
create or replace function public.admin_live_alerts_count() returns int
language sql stable security definer set search_path = public as $$
  select case when public.is_admin() then (select count(*)::int from public.profiles where live_alerts and not banned) else 0 end
$$;
grant execute on function public.admin_live_alerts_count() to authenticated;

select 'listo' as directos, (select count(*) from public.profiles where live_alerts) as con_aviso;
