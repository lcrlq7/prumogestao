-- Avisos com a mascote: um aviso rápido que sacode a tela de quem recebe (uma pessoa ou todo mundo),
-- em tempo real, com a capivara aparecendo e um balão. Mesmo padrão de tabela "documento" (id + doc jsonb)
-- usado em avisos de movimento (mov_alerts).
create table if not exists public.mascote_avisos (
  id text primary key,
  doc jsonb not null,
  updated_at timestamptz not null default now()
);
alter table public.mascote_avisos enable row level security;
revoke all on public.mascote_avisos from anon;
grant select, insert, update, delete on public.mascote_avisos to authenticated;

drop policy if exists masc_select on public.mascote_avisos;
drop policy if exists masc_insert on public.mascote_avisos;
drop policy if exists masc_update on public.mascote_avisos;
drop policy if exists masc_delete on public.mascote_avisos;
create policy masc_select on public.mascote_avisos for select to authenticated using ((select public.is_member()));
create policy masc_insert on public.mascote_avisos for insert to authenticated with check ((select public.is_member()));
create policy masc_update on public.mascote_avisos for update to authenticated using ((select public.is_member())) with check ((select public.is_member()));
create policy masc_delete on public.mascote_avisos for delete to authenticated using ((select public.is_member()));

alter publication supabase_realtime add table public.mascote_avisos;
