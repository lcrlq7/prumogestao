-- Painel de notícias contábeis e fiscais: lista compartilhada, visível para todos os departamentos.
-- Mesmo padrão de tabela "documento" usado em pendências/relacionamento (id + doc jsonb).
-- "noticias" guarda cada notícia coletada; "noticias_config" guarda as palavras-chave por setor e os
-- termos de alerta, editáveis pela equipe pela própria tela (linha única, id fixo 'cfg').
create table if not exists public.noticias (
  id text primary key,
  doc jsonb not null,
  updated_at timestamptz not null default now()
);
alter table public.noticias enable row level security;
revoke all on public.noticias from anon;
grant select, insert, update, delete on public.noticias to authenticated;

drop policy if exists noticias_select on public.noticias;
drop policy if exists noticias_insert on public.noticias;
drop policy if exists noticias_update on public.noticias;
drop policy if exists noticias_delete on public.noticias;
create policy noticias_select on public.noticias for select to authenticated using ((select public.is_member()));
create policy noticias_insert on public.noticias for insert to authenticated with check ((select public.is_member()));
create policy noticias_update on public.noticias for update to authenticated using ((select public.is_member())) with check ((select public.is_member()));
create policy noticias_delete on public.noticias for delete to authenticated using ((select public.is_member()));

alter publication supabase_realtime add table public.noticias;

create table if not exists public.noticias_config (
  id text primary key,
  doc jsonb not null,
  updated_at timestamptz not null default now()
);
alter table public.noticias_config enable row level security;
revoke all on public.noticias_config from anon;
grant select, insert, update, delete on public.noticias_config to authenticated;

drop policy if exists noticias_cfg_select on public.noticias_config;
drop policy if exists noticias_cfg_insert on public.noticias_config;
drop policy if exists noticias_cfg_update on public.noticias_config;
drop policy if exists noticias_cfg_delete on public.noticias_config;
create policy noticias_cfg_select on public.noticias_config for select to authenticated using ((select public.is_member()));
create policy noticias_cfg_insert on public.noticias_config for insert to authenticated with check ((select public.is_member()));
create policy noticias_cfg_update on public.noticias_config for update to authenticated using ((select public.is_member())) with check ((select public.is_member()));
create policy noticias_cfg_delete on public.noticias_config for delete to authenticated using ((select public.is_member()));

alter publication supabase_realtime add table public.noticias_config;
