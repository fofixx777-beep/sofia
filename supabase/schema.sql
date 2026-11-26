-- GreenAir AI - Esquema SQL para Supabase (PostgreSQL)
-- Nota: Supabase utiliza PostgreSQL internamente. Este script crea la tabla
-- principal del catálogo de parques urbanos, plazas y espacios recreativos,
-- junto con políticas de seguridad (RLS) para controlar los permisos de escritura.

create table if not exists public.spaces (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  category text not null default 'Parque urbano',
  address text not null,
  contact text not null default 'Sin contacto',
  latitude double precision not null,
  longitude double precision not null,
  hours text not null default '06:00 - 21:00',
  activities text[] not null default '{}',
  accessibility text[] not null default '{}',
  services text[] not null default '{}',
  description text not null default '',
  place_id text,
  source text not null default 'Google Places API',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_spaces_category on public.spaces (category);
create index if not exists idx_spaces_activities on public.spaces using gin (activities);
create index if not exists idx_spaces_accessibility on public.spaces using gin (accessibility);

-- Trigger para actualizar updated_at automáticamente
create or replace function public.set_updated_at()
returns trigger as $$
begin
  new.updated_at = now();
  return new;
end;
$$ language plpgsql;

drop trigger if exists trg_spaces_updated_at on public.spaces;
create trigger trg_spaces_updated_at
  before update on public.spaces
  for each row
  execute function public.set_updated_at();

-- Seguridad a nivel de filas (Row Level Security)
-- Lectura pública para el catálogo; escrituras restringidas al rol de servicio del servidor.
alter table public.spaces enable row level security;

drop policy if exists "Lectura publica de espacios" on public.spaces;
create policy "Lectura publica de espacios"
  on public.spaces
  for select
  using (true);
