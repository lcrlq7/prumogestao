-- Avisos de movimento (empresa com movimento): lista compartilhada, visível para todo mundo (não é de um
-- departamento só). Qualquer pessoa autenticada do sistema pode ver (o filtro de quem cria/resolve é na tela);
-- mesmo padrão de tabela "documento" usado em pendências/certificados/eventos (id + doc jsonb).
create table if not exists public.mov_alerts (
  id text primary key,
  doc jsonb not null,
  updated_at timestamptz not null default now()
);
alter table public.mov_alerts enable row level security;
revoke all on public.mov_alerts from anon;
grant select, insert, update, delete on public.mov_alerts to authenticated;

drop policy if exists mov_select on public.mov_alerts;
drop policy if exists mov_insert on public.mov_alerts;
drop policy if exists mov_update on public.mov_alerts;
drop policy if exists mov_delete on public.mov_alerts;
create policy mov_select on public.mov_alerts for select to authenticated using ((select public.is_member()));
create policy mov_insert on public.mov_alerts for insert to authenticated with check ((select public.is_member()));
create policy mov_update on public.mov_alerts for update to authenticated using ((select public.is_member())) with check ((select public.is_member()));
create policy mov_delete on public.mov_alerts for delete to authenticated using ((select public.is_member()));

alter publication supabase_realtime add table public.mov_alerts;
