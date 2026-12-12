-- Fase 1 a 4 do Portal de Aprendizagem: páginas por PDF e exercícios/atividades gerados por IA.

alter table public.study_sources
  add column if not exists pages_json jsonb;

create table if not exists public.study_exercises (
  id              uuid primary key default gen_random_uuid(),
  user_id         text not null default (auth.jwt()->>'sub'),
  created_at      timestamptz not null default now(),
  title           text not null check (length(trim(title)) > 0),
  mode            text not null check (mode in ('qcm', 'co', 'ee', 'eo')),
  level           public.cefr_level not null default 'A2',
  skill           public.skill not null,
  source_ids      uuid[] not null default '{}',
  page_range      text,
  content_json    jsonb not null,
  submission_json jsonb,
  score           numeric(5,2),
  completed_at    timestamptz
);

create index if not exists idx_study_exercises_user on public.study_exercises (user_id, created_at desc);

alter table public.study_exercises enable row level security;

drop policy if exists "own_select" on public.study_exercises;
drop policy if exists "own_insert" on public.study_exercises;
drop policy if exists "own_update" on public.study_exercises;
drop policy if exists "own_delete" on public.study_exercises;

create policy "own_select" on public.study_exercises for select to authenticated using (user_id = (select auth.jwt()->>'sub'));
create policy "own_insert" on public.study_exercises for insert to authenticated with check (user_id = (select auth.jwt()->>'sub'));
create policy "own_update" on public.study_exercises for update to authenticated using (user_id = (select auth.jwt()->>'sub')) with check (user_id = (select auth.jwt()->>'sub'));
create policy "own_delete" on public.study_exercises for delete to authenticated using (user_id = (select auth.jwt()->>'sub'));
