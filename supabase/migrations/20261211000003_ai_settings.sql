-- Configurações de provedores de IA por usuário.

create table if not exists public.ai_settings (
  id          uuid primary key default gen_random_uuid(),
  user_id     text not null default (auth.jwt()->>'sub'),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  provider    text not null check (provider in ('gemini', 'openai', 'anthropic', 'openai_compatible')),
  label       text not null check (length(trim(label)) > 0),
  model       text not null check (length(trim(model)) > 0),
  api_key     text,
  base_url    text,
  is_active   boolean not null default false
);

create index if not exists idx_ai_settings_user on public.ai_settings (user_id, is_active desc, created_at desc);

alter table public.ai_settings enable row level security;

drop policy if exists "own_select" on public.ai_settings;
drop policy if exists "own_insert" on public.ai_settings;
drop policy if exists "own_update" on public.ai_settings;
drop policy if exists "own_delete" on public.ai_settings;

create policy "own_select" on public.ai_settings for select to authenticated using (user_id = (select auth.jwt()->>'sub'));
create policy "own_insert" on public.ai_settings for insert to authenticated with check (user_id = (select auth.jwt()->>'sub'));
create policy "own_update" on public.ai_settings for update to authenticated using (user_id = (select auth.jwt()->>'sub')) with check (user_id = (select auth.jwt()->>'sub'));
create policy "own_delete" on public.ai_settings for delete to authenticated using (user_id = (select auth.jwt()->>'sub'));
