-- Vincula automaticamente materiais (Livros) aos PDFs enviados em Material IA (study_sources).

alter table public.materials
  add column if not exists source_id uuid references public.study_sources (id) on delete cascade;

create unique index if not exists idx_materials_user_source
  on public.materials (user_id, source_id)
  where source_id is not null;

-- Importa os PDFs já existentes em study_sources para materials (sem duplicar títulos).
insert into public.materials (user_id, title, type, source_id)
select s.user_id, s.title, 'gramatica'::public.material_type, s.id
from public.study_sources s
on conflict (user_id, title) do update
  set source_id = excluded.source_id
  where public.materials.source_id is null;
