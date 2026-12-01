-- Central de pendências cadastrais (Legalização): lista compartilhada do departamento.
-- Qualquer pessoa autenticada do sistema pode ver, criar e resolver (o filtro por departamento é feito na tela);
-- mesmo padrão de tabela "documento" usado em certificados/eventos (id + doc jsonb).
create table if not exists public.pendencias (
  id text primary key,
  doc jsonb not null,
  updated_at timestamptz not null default now()
);
alter table public.pendencias enable row level security;
revoke all on public.pendencias from anon;
grant select, insert, update, delete on public.pendencias to authenticated;

drop policy if exists pend_select on public.pendencias;
drop policy if exists pend_insert on public.pendencias;
drop policy if exists pend_update on public.pendencias;
drop policy if exists pend_delete on public.pendencias;
create policy pend_select on public.pendencias for select to authenticated using ((select public.is_member()));
create policy pend_insert on public.pendencias for insert to authenticated with check ((select public.is_member()));
create policy pend_update on public.pendencias for update to authenticated using ((select public.is_member())) with check ((select public.is_member()));
create policy pend_delete on public.pendencias for delete to authenticated using ((select public.is_member()));

alter publication supabase_realtime add table public.pendencias;
