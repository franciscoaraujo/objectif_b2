-- Suporte a autenticação via Clerk (Third-Party Auth no Supabase).
-- O sub do JWT do Clerk (ex.: "user_2abc...") é text, não uuid de auth.users.

do $$
declare
  t text;
  fk record;
  tables text[] := array[
    'profiles','phases','materials','chapters','study_sessions','weekly_blocks',
    'block_completions','checkpoints','mock_exams','error_log','vocabulary'
  ];
begin
  -- 1. Remove políticas RLS que dependem do tipo atual de user_id.
  foreach t in array tables loop
    execute format('drop policy if exists "own_select" on public.%I', t);
    execute format('drop policy if exists "own_insert" on public.%I', t);
    execute format('drop policy if exists "own_update" on public.%I', t);
    execute format('drop policy if exists "own_delete" on public.%I', t);
  end loop;

  -- 2. Remove FKs para auth.users e converte user_id para text com default do JWT do Clerk.
  foreach t in array tables loop
    for fk in
      select c.conname
      from pg_constraint c
      join pg_class r on r.oid = c.conrelid
      join pg_namespace n on n.oid = r.relnamespace
      where n.nspname = 'public'
        and r.relname = t
        and c.contype = 'f'
        and c.confrelid = 'auth.users'::regclass
    loop
      execute format('alter table public.%I drop constraint %I', t, fk.conname);
    end loop;

    execute format('alter table public.%I alter column user_id drop default', t);
    execute format('alter table public.%I alter column user_id type text using user_id::text', t);
    execute format('alter table public.%I alter column user_id set default (auth.jwt()->>''sub'')', t);

    -- 3. Recria políticas RLS comparando com o sub do JWT.
    execute format(
      'create policy "own_select" on public.%I for select to authenticated using (user_id = (select auth.jwt()->>''sub''))',
      t
    );
    execute format(
      'create policy "own_insert" on public.%I for insert to authenticated with check (user_id = (select auth.jwt()->>''sub''))',
      t
    );
    execute format(
      'create policy "own_update" on public.%I for update to authenticated using (user_id = (select auth.jwt()->>''sub'')) with check (user_id = (select auth.jwt()->>''sub''))',
      t
    );
    execute format(
      'create policy "own_delete" on public.%I for delete to authenticated using (user_id = (select auth.jwt()->>''sub''))',
      t
    );
  end loop;
end $$;

-- 4. Atualiza funções RPC para ler auth.jwt()->>'sub' como text.
create or replace function public.seed_user_data(
  p_plan_start date,
  p_exam_date date default null,
  p_weekly_goal_min integer default 1200
)
returns boolean
language plpgsql
security invoker
set search_path = public
as $$
declare
  uid text := auth.jwt()->>'sub';
  plan_start date := p_plan_start;
begin
  if uid is null or length(trim(uid)) = 0 then
    raise exception 'Usuário não autenticado';
  end if;
  if p_plan_start is null then
    raise exception 'Informe a data de início do plano';
  end if;

  if exists (select 1 from profiles where user_id = uid) then
    return false;
  end if;

  insert into profiles (user_id, plan_start, exam_date, weekly_goal_min)
  values (uid, p_plan_start, p_exam_date, coalesce(p_weekly_goal_min, 1200));

  insert into phases (user_id, name, level, week_start, week_end, start_date, end_date, goals) values
    (uid, 'Fundamentos A1', 'A1', 1, 4,
      plan_start, plan_start + (4*7 - 1),
      array['Alfabeto, pronúncia e números','Presente dos verbos essenciais','Apresentar-se e vocabulário do dia a dia']),
    (uid, 'Consolidação A2', 'A2', 5, 10,
      plan_start + 4*7, plan_start + (10*7 - 1),
      array['Passé composé e imparfait','Pronomes e preposições','Compreender textos e áudios curtos']),
    (uid, 'Construção B1', 'B1', 11, 18,
      plan_start + 10*7, plan_start + (18*7 - 1),
      array['Subjonctif e condicional','Argumentar e expressar opinião','Escrita de e-mails e textos de 120 palavras']),
    (uid, 'B2 / Preparação TCF', 'B2', 19, 26,
      plan_start + 18*7, plan_start + (26*7 - 1),
      array['Simulados completos cronometrados','Escrita e fala no formato TCF','Revisão dos erros recorrentes']);

  insert into materials (user_id, title, type, level) values
    (uid, 'Grammaire progressive du français A2-B1', 'gramatica', 'A2'),
    (uid, 'Les 500 exercices A1', 'exercicios', 'A1'),
    (uid, 'Les 500 exercices A2', 'exercicios', 'A2'),
    (uid, 'Les 500 exercices B1', 'exercicios', 'B1'),
    (uid, 'Défi 1', 'metodo', 'A1'),
    (uid, 'Défi 2', 'metodo', 'A2'),
    (uid, 'TV5Monde (áudios)', 'audio', null),
    (uid, 'RFI (áudios)', 'audio', null),
    (uid, 'Simulados TCF', 'simulado', 'B2');

  insert into checkpoints (user_id, week, date, type, title) values
    (uid, 4,  plan_start + (4*7 - 1),  'fim_de_fase', 'Teste de fim da fase A1'),
    (uid, 10, plan_start + (10*7 - 1), 'fim_de_fase', 'Teste de fim da fase A2'),
    (uid, 14, plan_start + (14*7 - 1), 'inscricao',   'Inscrição no TCF Canada'),
    (uid, 18, plan_start + (18*7 - 1), 'fim_de_fase', 'Teste de fim da fase B1'),
    (uid, 20, plan_start + (20*7 - 1), 'simulado',    'Simulado TCF 1'),
    (uid, 22, plan_start + (22*7 - 1), 'simulado',    'Simulado TCF 2'),
    (uid, 24, plan_start + (24*7 - 1), 'simulado',    'Simulado TCF 3'),
    (uid, 26, plan_start + (26*7 - 1), 'simulado',    'Simulado TCF 4');

  insert into weekly_blocks (user_id, weekday, position, skill, duration_min, description)
  select uid, d, 1, 'grammaire'::skill, 60, 'Grammaire progressive' from generate_series(1,5) d
  union all
  select uid, d, 2, 'vocabulaire'::skill, 30, 'Vocabulário e flashcards' from generate_series(1,5) d
  union all
  select uid, d, 3, 'CO'::skill, 60, 'TV5Monde / RFI' from generate_series(1,5) d;

  insert into weekly_blocks (user_id, weekday, position, skill, duration_min, description) values
    (uid, 6, 1, 'CE', 90, 'Leitura de textos e questões'),
    (uid, 6, 2, 'EE', 60, 'Redação com correção'),
    (uid, 6, 3, 'EO', 60, 'Fala gravada e autoavaliação'),
    (uid, 7, 1, 'CE', 60, 'Leitura de revisão'),
    (uid, 7, 2, 'CO', 60, 'Áudio longo com transcrição'),
    (uid, 7, 3, 'EE', 60, 'Reescrita dos textos'),
    (uid, 7, 4, 'EO', 60, 'Conversação / shadowing');

  return true;
end;
$$;

grant execute on function public.seed_user_data(date, date, integer) to authenticated;

create or replace function public.update_plan(
  p_plan_start date,
  p_exam_date date,
  p_weekly_goal_min integer
)
returns void
language plpgsql
security invoker
set search_path = public
as $$
declare
  uid text := auth.jwt()->>'sub';
  delta integer;
begin
  if uid is null or length(trim(uid)) = 0 then
    raise exception 'Usuário não autenticado';
  end if;
  select p_plan_start - p.plan_start into delta from profiles p where p.user_id = uid;
  if delta is null then
    raise exception 'Plano ainda não configurado';
  end if;

  update profiles
     set plan_start = p_plan_start,
         exam_date = p_exam_date,
         weekly_goal_min = p_weekly_goal_min,
         updated_at = now()
   where user_id = uid;

  if delta <> 0 then
    update phases set start_date = start_date + delta, end_date = end_date + delta where user_id = uid;
    update checkpoints set date = date + delta where user_id = uid;
  end if;
end;
$$;

grant execute on function public.update_plan(date, date, integer) to authenticated;
