-- Agenda as chamadas automáticas da função "noticias-coletar" (ver modelos/noticias-coletar-edge-function.ts).
-- Rode isso DEPOIS de implantar a função no Supabase (Edge Functions → noticias-coletar).
--
-- Preencha antes de rodar:
--   1. SEU_PROJECT_REF: o código do projeto (aparece na URL do painel do Supabase, ex. "abcdefghijklmnop").
--   2. SUA_SERVICE_ROLE_KEY: em Project Settings → API → service_role (chave secreta, não a anon).
create extension if not exists pg_cron;
create extension if not exists pg_net;

-- horário comercial (8h–19h, segunda a sexta): a cada 60 minutos
select cron.schedule(
  'noticias_coletar_comercial',
  '0 8-19 * * 1-5',
  $$
  select net.http_post(
    url := 'https://vspmjifkkahswtqfasii.supabase.co/functions/v1/noticias-coletar',
    headers := jsonb_build_object('Authorization', 'Bearer SUA_SERVICE_ROLE_KEY')
  );
  $$
);

-- fora do horário comercial (madrugada e fins de semana): a cada 4 horas
select cron.schedule(
  'noticias_coletar_fora_horario',
  '0 */4 * * *',
  $$
  select net.http_post(
    url := 'https://vspmjifkkahswtqfasii.supabase.co/functions/v1/noticias-coletar',
    headers := jsonb_build_object('Authorization', 'Bearer SUA_SERVICE_ROLE_KEY')
  );
  $$
);

-- para conferir se os agendamentos foram criados:
-- select * from cron.job;
-- para remover um agendamento, se precisar refazer:
-- select cron.unschedule('noticias_coletar_comercial');
