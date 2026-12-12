-- Material de estudo com PDFs e planos gerados por IA (estilo NotebookLM).

create table if not exists public.study_sources (
  id              uuid primary key default gen_random_uuid(),
  user_id         text not null default (auth.jwt()->>'sub'),
  created_at      timestamptz not null default now(),
  title           text not null check (length(trim(title)) > 0),
  file_name       text not null,
  file_size       integer not null check (file_size > 0),
  page_count      integer not null default 0 check (page_count >= 0),
  extracted_text  text not null,
  selected        boolean not null default true
);

create table if not exists public.study_ai_plans (
  id          uuid primary key default gen_random_uuid(),
  user_id     text not null default (auth.jwt()->>'sub'),
  created_at  timestamptz not null default now(),
  title       text not null,
  goal        text not null,
  source_ids  uuid[] not null default '{}',
  plan_json   jsonb not null
);

create table if not exists public.study_ai_messages (
  id             uuid primary key default gen_random_uuid(),
  user_id        text not null default (auth.jwt()->>'sub'),
  created_at     timestamptz not null default now(),
  role           text not null check (role in ('user', 'assistant')),
  content        text not null,
  source_titles  text[] not null default '{}'
);

create index if not exists idx_study_sources_user  on public.study_sources (user_id, created_at desc);
create index if not exists idx_study_ai_plans_user on public.study_ai_plans (user_id, created_at desc);
create index if not exists idx_study_ai_msgs_user  on public.study_ai_messages (user_id, created_at asc);

do $$
declare t text;
begin
  foreach t in array array['study_sources', 'study_ai_plans', 'study_ai_messages'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists "own_select" on public.%I', t);
    execute format('drop policy if exists "own_insert" on public.%I', t);
    execute format('drop policy if exists "own_update" on public.%I', t);
    execute format('drop policy if exists "own_delete" on public.%I', t);
    execute format('create policy "own_select" on public.%I for select to authenticated using (user_id = (select auth.jwt()->>''sub''))', t);
    execute format('create policy "own_insert" on public.%I for insert to authenticated with check (user_id = (select auth.jwt()->>''sub''))', t);
    execute format('create policy "own_update" on public.%I for update to authenticated using (user_id = (select auth.jwt()->>''sub'')) with check (user_id = (select auth.jwt()->>''sub''))', t);
    execute format('create policy "own_delete" on public.%I for delete to authenticated using (user_id = (select auth.jwt()->>''sub''))', t);
  end loop;
end $$;
