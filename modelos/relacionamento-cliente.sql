-- Relacionamento com o Cliente (Legalização): acompanhamento de onboarding das empresas que entram na Consultec.
-- Mesmo padrão de tabela "documento" usado em pendências/certificados/eventos (id + doc jsonb).
create table if not exists public.client_onboarding (
  id text primary key,
  doc jsonb not null,
  updated_at timestamptz not null default now()
);
alter table public.client_onboarding enable row level security;
revoke all on public.client_onboarding from anon;
grant select, insert, update, delete on public.client_onboarding to authenticated;

drop policy if exists relac_select on public.client_onboarding;
drop policy if exists relac_insert on public.client_onboarding;
drop policy if exists relac_update on public.client_onboarding;
drop policy if exists relac_delete on public.client_onboarding;
create policy relac_select on public.client_onboarding for select to authenticated using ((select public.is_member()));
create policy relac_insert on public.client_onboarding for insert to authenticated with check ((select public.is_member()));
create policy relac_update on public.client_onboarding for update to authenticated using ((select public.is_member())) with check ((select public.is_member()));
create policy relac_delete on public.client_onboarding for delete to authenticated using ((select public.is_member()));

alter publication supabase_realtime add table public.client_onboarding;
