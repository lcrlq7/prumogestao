/*
 * Prumo — integração com o Supabase (modo 'supabase' em js/config.js)
 *
 * Como funciona
 *  - O app continua trabalhando com a mesma base em memória (P.store.db). Este módulo:
 *      1. carrega do Supabase só o que cada pessoa pode ver (as regras RLS do banco filtram);
 *      2. a cada P.store.save(), envia apenas o que mudou (inclusões, alterações e exclusões por tabela);
 *      3. recebe em tempo real (Realtime) notificações, mensagens, férias, eventos, tarefas e lançamentos.
 *  - Cada coleção vira uma tabela com (id, doc jsonb). Campos sensíveis ficam em tabelas "_private"
 *    com regras de leitura mais restritas (ex.: motivo de desligamento, comentário das férias).
 *  - Login, nova senha e convite usam o Supabase Auth; criar e bloquear acessos passa pela Edge Function
 *    "admin-users" (usa a chave secreta só no servidor).
 * A segurança de verdade está no banco (supabase/schema.sql): o que o app esconde, o banco também bloqueia.
 */
'use strict';
(function (P) {
  if (!P.isLive) return;
  const CFG = P.CONFIG;
  if (!window.supabase || !CFG.supabaseUrl || !CFG.supabaseAnonKey) {
    console.error('Prumo: configure supabaseUrl e supabaseAnonKey em js/config.js');
    P.backendError = 'O sistema ainda não foi configurado (js/config.js). Fale com o administrador.';
    return;
  }
  /* ---------- Guarda de autenticação: TODA requisição ao banco e às funções passa por aqui ----------
   * 1) sem sessão, a requisição nem sai do navegador;
   * 2) se o servidor responder 401 (token vencido ou inválido), renova o token e repete UMA vez; se não der, encerra a sessão e volta ao login;
   * 3) a cada 5 minutos (e ao voltar para a aba) o servidor confirma que a sessão continua valendo (conta apagada ou bloqueada sai na hora).
   * O banco continua sendo a barreira final: as regras de acesso (RLS) conferem o token em cada consulta. */
  const API_BASE = String(CFG.supabaseUrl).replace(/\/$/, '');
  // Chave que o supabase-js usa no localStorage para guardar a sessão. Um token preso ou corrompido
  // nela pode travar getSession() para sempre (sem erro, sem rede) — em vez de deixar a pessoa
  // olhando pra tela de carregamento, essa chamada específica tem um limite de tempo generoso (não
  // cancela a chamada real, só para de esperar por ela); se estourar, só então apaga essa chave.
  // Importante: nunca apagar a chave durante um login ativo (signIn) — a tentativa real pode só estar
  // lenta, não travada, e apagar o token por baixo dela já causou gente sendo deslogada à toa.
  const AUTH_STORAGE_KEY = 'sb-' + new URL(CFG.supabaseUrl).hostname.split('.')[0] + '-auth-token';
  const AUTH_TIMEOUT_MS = 15000;
  function withAuthTimeout(promise) {
    return Promise.race([
      promise,
      new Promise((_, rej) => setTimeout(() => rej(new Error('A verificação demorou demais. Tente de novo.')), AUTH_TIMEOUT_MS))
    ]);
  }
  let refreshing = null;
  function renewOrLeave() {
    if (!refreshing) refreshing = (async () => {
      try { const { data, error } = await sb.auth.refreshSession(); if (error || !data.session) throw error || new Error('sem sessão'); session = data.session; }
      catch (e) { session = null; try { await sb.auth.signOut(); } catch (e2) { } } // o evento SIGNED_OUT leva ao login com o aviso
      finally { refreshing = null; }
    })();
    return refreshing;
  }
  async function guardedFetch(input, init) {
    const url = typeof input === 'string' ? input : (input && input.url) || '';
    const gated = url.startsWith(API_BASE + '/rest/v1/') || url.startsWith(API_BASE + '/functions/v1/');
    if (gated && !session) throw new Error('Sessão encerrada. Entre novamente para continuar.');
    const res = await fetch(input, init);
    if (gated && res.status === 401 && typeof input === 'string') {
      await renewOrLeave();
      if (!session) return res;
      const h = new Headers((init && init.headers) || {}); h.set('Authorization', 'Bearer ' + session.access_token);
      return fetch(input, Object.assign({}, init, { headers: h }));
    }
    return res;
  }
  const sb = window.supabase.createClient(CFG.supabaseUrl, CFG.supabaseAnonKey, {
    auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, flowType: 'pkce' },
    global: { fetch: guardedFetch }
  });
  const site = (CFG.siteUrl || location.origin + location.pathname).replace(/\/$/, '');

  // compara documentos sem depender da ordem dos campos (o banco reordena as chaves do JSON)
  const sortKeys = v => Array.isArray(v) ? v.map(sortKeys) : v && typeof v === 'object' ? Object.keys(v).sort().reduce((o, k) => { if (v[k] !== undefined) o[k] = sortKeys(v[k]); return o; }, {}) : v;
  const sj = v => JSON.stringify(sortKeys(v));

  /* ---------- Mapa coleção → tabela ---------- */
  const COLLECTIONS = [
    { key: 'users', table: 'profiles', priv: { table: 'profiles_private', fields: ['capacity', 'weeklyGoal', 'hours', 'roleHistory', 'dismissals', 'dashLayout', 'tourDone', 'profile', 'photoOrig', 'photoCrop'] }, strip: ['password'] },
    { key: 'departments', table: 'departments' },
    { key: 'activities', table: 'activities' },
    { key: 'weightHistory', table: 'weight_history' },
    { key: 'entries', table: 'entries' },
    { key: 'tasks', table: 'tasks', recent: true }, // no login vêm só as pendentes e as dos últimos meses (as antigas sob demanda)
    { key: 'clientAssignments', table: 'client_assignments' },
    { key: 'goals', table: 'goals' },
    { key: 'events', table: 'events' },
    { key: 'notes', table: 'notes' },
    { key: 'audit', table: 'audit_log', appendOnly: true, limit: 100 }, // só as mais recentes (a tela mostra 60); o histórico completo continua no banco
    { key: 'deptHistory', table: 'dept_history' },
    { key: 'companies', table: 'companies' },
    { key: 'vacations', table: 'vacations', priv: { table: 'vacations_private', fields: ['comment'] } },
    { key: 'recognitions', table: 'recognitions' },
    // curtidas e comentários do mural: se a tabela ainda não existe no banco, o sistema segue sem eles (optional)
    { key: 'muralReactions', table: 'mural_reactions', optional: true, flag: 'muralMissing' },
    // lixeira: o que é excluído fica 30 dias e pode ser restaurado (se a tabela não existir, a exclusão segue definitiva)
    { key: 'trash', table: 'trash', optional: true, flag: 'trashMissing' },
    // grupos personalizados do chat: se a tabela ainda não existe, o chat segue sem grupos (optional)
    { key: 'chatGroups', table: 'chat_groups', optional: true, flag: 'groupsMissing' },
    { key: 'suggestions', table: 'suggestions', optional: true, flag: 'suggMissing' },
    // certificados digitais das empresas (a linha _cfg guarda quem pode editar)
    { key: 'certificates', table: 'certificates', optional: true, flag: 'certMissing' },
    // indicações de eventos do setor: se a tabela ainda não existe, a página avisa (optional)
    { key: 'eventSuggestions', table: 'event_suggestions', optional: true, flag: 'evSugMissing' },
    { key: 'notifications', table: 'notifications' },
    { key: 'messages', table: 'messages' },
    { key: 'reportSchedules', table: 'report_schedules' },
    { key: 'importLogs', table: 'import_logs' },
    { key: 'finProfiles', table: 'fin_profiles' },
    { key: 'finRecurrences', table: 'fin_recurrences' },
    { key: 'finEntries', table: 'fin_entries' },
    { key: 'finClosings', table: 'fin_closings' },
    { key: 'purchases', table: 'purchase_requests' },
    { key: 'serviceOrders', table: 'service_orders' },
    // central de pendências cadastrais (Legalização): se a tabela ainda não existe, a página avisa (optional)
    { key: 'pendencias', table: 'pendencias', optional: true, flag: 'pendMissing' },
    // relacionamento com o cliente (onboarding das empresas da Legalização): se a tabela não existir, a página avisa (optional)
    { key: 'clientOnboarding', table: 'client_onboarding', optional: true, flag: 'relacMissing' },
    { key: 'movAlerts', table: 'mov_alerts', optional: true, flag: 'movAlertsMissing' },
    // painel de notícias contábeis e fiscais: se a tabela não existir, a página avisa (optional)
    { key: 'noticias', table: 'noticias', optional: true, flag: 'noticiasMissing' },
    { key: 'noticiasConfig', table: 'noticias_config', optional: true, flag: 'noticiasMissing' },
    // avisos com a mascote (sacode a tela de quem recebe, ao vivo): se a tabela não existir, o botão avisa (optional)
    { key: 'mascoteAvisos', table: 'mascote_avisos', optional: true, flag: 'mascoteMissing' },
    { key: 'companyFees', table: 'company_fees' },
    { key: 'taskRecurrences', table: 'task_recurrences' },
    { key: 'delinquency', table: 'delinquency', priv: { table: 'delinquency_private', fields: ['items', 'total', 'obs', 'history'] } },
    { key: 'alertsRead', table: 'alerts_read', map: true },
    { key: 'chatReads', table: 'chat_reads', map: true },
    { key: 'settings', table: 'app_settings', single: true }
  ];
  const byTable = Object.fromEntries(COLLECTIONS.flatMap(c => [[c.table, c]].concat(c.priv ? [[c.priv.table, c]] : [])));
  const PAGE = 1000;
  // tarefas: as pendentes, as com prazo nos últimos RECENT_MONTHS meses e as alteradas nesse período
  const RECENT_MONTHS = 3;
  const recentFilter = () => {
    const d = new Date(); d.setMonth(d.getMonth() - RECENT_MONTHS);
    const day = d.toISOString().slice(0, 10);
    return 'doc->>status.eq.pendente,doc->>due.gte.' + day + ',updated_at.gte.' + day + 'T00:00:00Z';
  };

  const split = (c, doc) => {
    const pub = Object.assign({}, doc);
    (c.strip || []).forEach(f => delete pub[f]);
    if (!c.priv) return { pub, priv: null };
    const priv = {};
    c.priv.fields.forEach(f => { if (f in pub) { priv[f] = pub[f]; delete pub[f]; } });
    return { pub, priv };
  };
  // Converte a coleção em memória para linhas {id, doc}
  const rowsOf = c => {
    const v = P.store.db[c.key];
    if (c.single) return [{ id: 'settings', doc: v || {} }];
    if (c.map) return Object.entries(v || {}).map(([id, doc]) => ({ id, doc: Array.isArray(doc) ? { ids: doc } : doc }));
    return (v || []).filter(x => x && x.id).map(x => ({ id: String(x.id), doc: x }));
  };
  const fromRows = (c, rows) => {
    if (c.single) return rows[0] ? rows[0].doc : null;
    if (c.map) return Object.fromEntries(rows.map(r => [r.id, r.doc && Array.isArray(r.doc.ids) ? r.doc.ids : r.doc]));
    return rows.map(r => r.doc);
  };

  /* ---------- Leitura ---------- */
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  // erro que costuma passar sozinho: tempo limite do banco, rede instável ou servidor ocupado (502/503/504)
  const transient = e => /timeout|57014|failed to fetch|networkerror|load failed|\b50[234]\b/i.test(String((e && e.message) || '') + String((e && e.code) || ''));
  const fetchAll = async (table, opts = {}) => {
    // só as mais recentes (ex.: auditoria): uma consulta só
    if (opts.limit) {
      let n = Math.min(PAGE, opts.limit);
      for (let k = 0; ; k++) {
        const { data, error } = await sb.from(table).select('id, doc').order('updated_at', { ascending: false }).order('id').range(0, n - 1);
        if (!error) return data;
        if (transient(error) && k < 3) { n = Math.max(100, Math.floor(n / 3)); await sleep(400 * (k + 1)); continue; }
        throw new Error(table + ': ' + error.message);
      }
    }
    // ordem FIXA por id e paginação "a partir do último id" (não por posição): com milhares de tarefas, pular N linhas a cada página
    // fica cada vez mais lento e estourava o tempo limite do banco no login (statement timeout)
    const out = []; let last = null, size = PAGE, tries = 0;
    for (;;) {
      let q = sb.from(table).select('id, doc');
      if (opts.or) q = q.or(opts.or);
      q = q.order('id').limit(size);
      if (last !== null) q = q.gt('id', last);
      const { data, error } = await q;
      if (error) {
        // tempo limite do banco ou falha passageira de rede: tenta de novo (com páginas menores, a consulta termina antes do limite) em vez de travar o login
        if (transient(error) && tries++ < 6) { if (/timeout|57014/i.test(error.message + (error.code || ''))) size = Math.max(40, Math.floor(size / 3)); else await sleep(500 * tries); continue; }
        throw new Error(table + ': ' + error.message);
      }
      out.push(...data);
      if (data.length < size) break;
      last = data[data.length - 1].id;
    }
    // proteção extra: nunca devolve o mesmo id duas vezes
    const seenIds = new Set();
    return out.filter(r => !seenIds.has(r.id) && seenIds.add(r.id));
  };
  let snap = {}, privSnap = {};
  const remember = (c, rows, privRows) => {
    snap[c.key] = new Map(rows.map(r => [r.id, sj(c.single || c.map ? r.doc : split(c, r.doc).pub)]));
    if (c.priv) privSnap[c.key] = new Map((privRows || []).map(r => [r.id, sj(r.doc)]));
  };
  async function loadAll() {
    const db = P.emptyDb();
    const t0 = performance.now(), stats = []; // diagnóstico: quanto tempo cada tabela leva para chegar (Configurações Gerais)
    await Promise.all(COLLECTIONS.map(async c => {
      const ts = performance.now();
      let rows;
      try {
        c.missing = false;
        const part = c.recent && !P.allTasks;
        try { rows = await fetchAll(c.table, { limit: c.limit, or: part ? recentFilter() : '' }); if (c.recent) P.tasksPartial = part; }
        // se o banco recusar o filtro, carrega tudo (melhor lento do que não entrar)
        catch (e) { if (!part) throw e; console.warn('filtro de tarefas recentes falhou, carregando todas', e); rows = await fetchAll(c.table, { limit: c.limit }); P.tasksPartial = false; }
      }
      catch (e) { if (!c.optional) throw e; c.missing = true; db[c.key] = []; snap[c.key] = new Map(); if (c.flag) P[c.flag] = true; return; }
      if (c.flag) P[c.flag] = false;
      let privRows = [];
      if (c.priv) {
        privRows = await fetchAll(c.priv.table);
        const pm = new Map(privRows.map(r => [r.id, r.doc]));
        rows.forEach(r => { const p = pm.get(r.id); if (p) r.doc = Object.assign({}, r.doc, p); });
      }
      const val = fromRows(c, rows);
      if (c.single) { if (val) db.settings = Object.assign(db.settings, val); }
      else db[c.key] = val;
      // o snapshot guarda o que veio do servidor, para enviar depois só as diferenças
      remember(c, c.single ? rows : rows.map(r => ({ id: r.id, doc: r.doc })), privRows);
      stats.push({ table: c.table, rows: rows.length, ms: Math.round(performance.now() - ts) });
    }));
    P.loadStats = { at: new Date().toLocaleString('pt-BR'), total: Math.round(performance.now() - t0), tables: stats.sort((a, b) => b.ms - a.ms) };
    if (db.audit) db.audit.sort((a, b) => (a.at || '') < (b.at || '') ? -1 : 1);
    P.store.db = db; P.reindex();
    return db;
  }

  /* ---------- Gravação (somente diferenças) ---------- */
  let timer = null, saving = null, again = false;
  const chunk = (arr, n) => { const out = []; for (let i = 0; i < arr.length; i += n) out.push(arr.slice(i, i + n)); return out; };
  async function writeTable(table, ins, upd, del, ups = []) {
    // tarefas trimestrais têm id fixo: se dois navegadores as gerarem juntos, o repetido é ignorado em vez de dar erro e recarregar tudo
    for (const part of chunk(ins, 500)) { const { error } = table === 'tasks' ? await sb.from(table).upsert(part, { onConflict: 'id', ignoreDuplicates: true }) : await sb.from(table).insert(part); if (error) throw new Error(table + ': ' + error.message); }
    // registros da própria pessoa que nascem no primeiro uso (leituras do chat, alertas lidos, configurações): criar ou atualizar
    for (const part of chunk(ups, 500)) { const { error } = await sb.from(table).upsert(part); if (error) throw new Error(table + ': ' + error.message); }
    // Alterações usam UPDATE (não upsert): o upsert também exige permissão de INSERT, que perfis e férias de outras pessoas não têm
    for (const part of chunk(upd, 10)) {
      await Promise.all(part.map(async r => {
        const { id, ...fields } = r;
        const { data, error } = await sb.from(table).update(fields).eq('id', id).select('id');
        if (error) throw new Error(table + ': ' + error.message);
        if (!data || !data.length) throw new Error(table + ': sem permissão para alterar este registro.');
      }));
    }
    for (const part of chunk(del, 200)) {
      const { error } = await sb.from(table).delete().in('id', part);
      if (error) throw new Error(table + ': ' + error.message);
      // o banco NÃO dá erro quando a regra de permissão bloqueia a exclusão: ela só não apaga (e o registro voltava no F5). Confere se ainda existe.
      const left = await sb.from(table).select('id').in('id', part);
      if (!left.error && left.data && left.data.length) throw new Error(table + ': sem permissão para excluir ' + left.data.length + ' registro(s) (o banco não apagou).');
    }
  }
  async function flush() {
    if (!session || !P.store.db || !P.store.db.live) return;
    const me = P.state && P.state.user;
    for (const c of COLLECTIONS) {
      if (c.missing) continue; // tabela opcional que não existe no banco
      // configurações gerais: só gerente e diretoria gravam
      if (c.single && !P.isGlobal(me)) continue;
      const rows = rowsOf(c), old = snap[c.key] || new Map(), oldP = privSnap[c.key] || new Map();
      const ins = [], upd = [], insP = [], updP = [], seen = new Set();
      rows.forEach(r => {
        seen.add(r.id);
        const { pub, priv } = c.single || c.map ? { pub: r.doc, priv: null } : split(c, r.doc);
        const js = sj(pub);
        if (!old.has(r.id)) ins.push({ id: r.id, doc: pub });
        else if (old.get(r.id) !== js) upd.push({ id: r.id, doc: pub });
        if (c.priv) {
          const pj = sj(priv);
          if (!oldP.has(r.id)) { if (Object.keys(priv).length) insP.push({ id: r.id, doc: priv }); }
          else if (oldP.get(r.id) !== pj) updP.push({ id: r.id, doc: priv });
        }
      });
      const del = c.appendOnly || c.single ? [] : [...old.keys()].filter(id => !seen.has(id));
      if (!ins.length && !upd.length && !del.length && !insP.length && !updP.length) continue;
      // tabela principal primeiro (a privada referencia o mesmo id)
      const own = c.map || c.single;
      await writeTable(c.table, own ? [] : ins, own ? [] : upd, del, own ? ins.concat(upd) : []);
      if (c.priv) await writeTable(c.priv.table, insP, updP, []);
      ins.concat(upd).forEach(r => old.set(r.id, sj(r.doc)));
      del.forEach(id => old.delete(id));
      insP.concat(updP).forEach(r => oldP.set(r.id, sj(r.doc)));
      snap[c.key] = old; if (c.priv) privSnap[c.key] = oldP;
    }
  }
  const setSync = st => { document.documentElement.dataset.sync = st; };
  async function runSave() {
    if (saving) { again = true; return; }
    setSync('saving');
    saving = flush().then(() => setSync('ok')).catch(async err => {
      console.error(err); setSync('error');
      // fica na tela até fechar e mostra a mensagem técnica do banco (com a tabela), para dar para copiar e diagnosticar
      (P.syncErrors = P.syncErrors || []).push({ at: new Date().toISOString(), msg: String(err && err.message || err) });
      P.toast && P.toast('Não foi possível salvar no servidor: ' + friendly(err) + ' A sua alteração NÃO foi gravada e os dados foram recarregados. Detalhe técnico: ' + String(err && err.message || err), 'err', true);
      // volta a refletir o servidor para não ficar com dados que o banco recusou
      try { await loadAll(); refreshUser(); P.render && P.render(); } catch (e) { console.error(e); }
    }).finally(() => { saving = null; if (again) { again = false; runSave(); } });
  }
  const friendly = err => {
    const m = String(err && err.message || err);
    if (/row-level security|permission denied|violates row-level/i.test(m)) return 'você não tem permissão para esta alteração.';
    if (/Failed to fetch|NetworkError|network/i.test(m)) return 'sem conexão com a internet.';
    if (/JWT|token/i.test(m)) return 'sua sessão expirou; entre novamente.';
    return m.replace(/^[a-z_]+: /, '') + '.';
  };
  window.addEventListener('beforeunload', ev => { if (timer || saving) { ev.preventDefault(); ev.returnValue = ''; } });

  /* ---------- Tempo real ---------- */
  // tempo real em todas as tabelas (cada pessoa só recebe o que as regras de acesso do banco permitem ver)
  const LIVE = [...new Set(COLLECTIONS.flatMap(c => [c.table].concat(c.priv ? [c.priv.table] : [])))];
  let channel = null, pending = {}, rtTimer = null;
  function subscribe() {
    unsubscribe();
    channel = sb.channel('prumo-live');
    LIVE.filter(table => !(byTable[table] && byTable[table].missing)).forEach(table => channel.on('postgres_changes', { event: '*', schema: 'public', table }, payload => {
      const id = (payload.new && payload.new.id) || (payload.old && payload.old.id);
      if (!id) return;
      (pending[table] = pending[table] || new Set()).add(id);
      clearTimeout(rtTimer); rtTimer = setTimeout(applyRemote, 250);
    }));
    let wasDown = false;
    channel.subscribe(status => {
      if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') wasDown = true;
      // eventos perdidos durante a queda: recarrega do servidor (só com tudo já salvo) para não ficar com dados velhos
      else if (status === 'SUBSCRIBED' && wasDown) { wasDown = false; if (session && !timer && !saving) P.backend.reload().then(() => P.render && P.render()).catch(() => { }); }
    });
  }
  function unsubscribe() { if (channel) { sb.removeChannel(channel); channel = null; } }
  let hiddenAt = 0;
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) { hiddenAt = Date.now(); return; }
    if (hiddenAt && Date.now() - hiddenAt > 5 * 60e3 && session && !timer && !saving) P.backend.reload().then(() => P.render && P.render()).catch(() => { });
    hiddenAt = 0;
  });
  async function applyRemote() {
    // com alteração local ainda sendo salva, espera (para não sobrescrever o que a pessoa acabou de fazer)
    if (timer || saving) { clearTimeout(rtTimer); rtTimer = setTimeout(applyRemote, 600); return; }
    const work = pending; pending = {};
    const added = { notifications: [], messages: [] };
    let changed = false; // só avisa a tela se chegou algo diferente do que este navegador já tem (as próprias gravações voltam como eco)
    for (const [table, idsSet] of Object.entries(work)) {
      const c = byTable[table]; if (!c) continue;
      const ids = [...idsSet];
      // em lotes de 100 ids: uma importação grande gera milhares de ids e estouraria o tamanho da URL
      const selectIn = async table => {
        const rows = [];
        for (let i = 0; i < ids.length; i += 100) {
          const r = await sb.from(table).select('id, doc').in('id', ids.slice(i, i + 100));
          if (r.error) return { data: null, error: r.error };
          rows.push(...r.data);
        }
        return { data: rows, error: null };
      };
      const { data, error } = await selectIn(c.table);
      if (error) { console.warn(error); continue; }
      let privMap = new Map();
      if (c.priv) { const r = await selectIn(c.priv.table); if (!r.error) privMap = new Map(r.data.map(x => [x.id, x.doc])); }
      const got = new Map(data.map(r => [r.id, c.priv && privMap.get(r.id) ? Object.assign({}, r.doc, privMap.get(r.id)) : r.doc]));
      const s = snap[c.key] = snap[c.key] || new Map();
      if (c.single) {
        const row = data[0]; if (row && s.get(row.id) !== sj(row.doc)) { P.store.db.settings = Object.assign(P.store.db.settings || {}, row.doc); s.set(row.id, sj(row.doc)); changed = true; }
        continue;
      }
      if (c.map) {
        const obj = P.store.db[c.key] = P.store.db[c.key] || {};
        ids.forEach(id => { if (got.has(id)) { const d = got.get(id); if (s.get(id) === sj(d)) return; obj[id] = Array.isArray(d.ids) ? d.ids : d; s.set(id, sj(d)); changed = true; } });
        continue;
      }
      // índice por id: antes cada registro recebido varria a lista inteira (lento com milhares de tarefas)
      const cur = P.store.db[c.key] || [];
      const byId = new Map(cur.map(x => [String(x.id), x]));
      ids.forEach(id => {
        if (got.has(id)) {
          const doc = got.get(id), parts = split(c, doc), js = sj(parts.pub), pj = c.priv ? sj(parts.priv) : null;
          // igual ao que já temos (eco da própria gravação): não troca o objeto em memória nem refaz a tela
          if (byId.has(id) && s.get(id) === js && (!c.priv || (privSnap[c.key] || new Map()).get(id) === pj)) return;
          if (!byId.has(id) && added[c.key]) added[c.key].push(doc);
          byId.set(id, doc); changed = true;
          s.set(id, js);
          if (c.priv) { (privSnap[c.key] = privSnap[c.key] || new Map()).set(id, pj); }
        } else if (byId.has(id)) { byId.delete(id); s.delete(id); changed = true; }
      });
      P.store.db[c.key] = [...byId.values()];
    }
    if (!changed) return;
    P.reindex(); refreshUser();
    // chegou registro de alguém que este navegador ainda não conhece (ex.: cadastro novo): busca os perfis
    const db = P.store.db, missing = ['vacations', 'entries', 'tasks', 'clientAssignments'].some(k => (db[k] || []).some(x => x.userId && !P.user(x.userId)));
    if (missing) { const r = await sb.from('profiles').select('id, doc'); if (!r.error) { const have = new Set(db.users.map(x => x.id)); r.data.forEach(row => { if (!have.has(row.id)) { db.users.push(row.doc); (snap.users = snap.users || new Map()).set(row.id, sj(row.doc)); } }); P.reindex(); } }
    window.dispatchEvent(new CustomEvent('prumo:remote', { detail: { added } }));
  }
  // mantém P.state.user apontando para o objeto atualizado da base
  const refreshUser = () => { const S = P.state; if (S && S.user && session) { const me = P.user(session.user.id); if (me) S.user = me; } };

  /* ---------- Autenticação ---------- */
  let session = null;
  // confirmação periódica no servidor de que a sessão ainda vale
  let verifyAt = 0;
  async function verifySession() {
    if (!session || saving || Date.now() - verifyAt < 60e3) return;
    verifyAt = Date.now();
    try { const { data, error } = await sb.auth.getUser(); if ((error && /40[13]|invalid|expired|not found|JWT/i.test(error.status + ' ' + error.message)) || (!error && !data.user)) await renewOrLeave(); } catch (e) { /* sem rede: tenta na próxima */ }
  }
  setInterval(verifySession, 5 * 60e3);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) verifySession(); });
  const toUser = async () => {
    await loadAll();
    const me = P.user(session.user.id);
    if (!me) { await signOutQuiet(); throw new Error('Seu acesso ainda não foi liberado. Peça ao seu gestor para concluir o cadastro.'); }
    if (me.active === false) { await signOutQuiet(); throw new Error('Este acesso está desativado. Fale com a diretoria.'); }
    subscribe();
    return me;
  };
  let leaving = false; // saída pedida pela pessoa (não é sessão expirada)
  const signOutQuiet = async () => { unsubscribe(); leaving = true; try { await sb.auth.signOut(); } catch (e) { } finally { setTimeout(() => { leaving = false; }, 0); } session = null; P.store.db = P.emptyDb(); snap = {}; privSnap = {}; P.reindex(); };
  // Links de convite e de recuperação: guardados antes de o Supabase limpar o endereço
  const urlFlow = /type=invite|[?&]convite=1/.test(location.href) ? 'invite' : /type=recovery|[?&]recuperar=1/.test(location.href) ? 'recovery' : null;

  // hCaptcha (js/captcha.js): token de uso único enviado ao Supabase Auth
  const capToken = () => P.captcha ? P.captcha.token() : undefined;
  const capReset = () => { if (P.captcha) P.captcha.reset(); };
  const CAP_ERR = 'A verificação de segurança falhou ou expirou. Marque "Sou humano" de novo e tente outra vez.';
  P.backend = {
    client: sb,
    rpc(fn, args) { return sb.rpc(fn, args); },
    flow: urlFlow,
    queueSave() { clearTimeout(timer); timer = setTimeout(() => { timer = null; runSave(); }, 350); },
    flushNow() { clearTimeout(timer); timer = null; return runSave(); },
    async signIn(email, password) {
      const captchaToken = capToken();
      const { data, error } = await withAuthTimeout(sb.auth.signInWithPassword({ email, password, options: { captchaToken } }).finally(capReset));
      if (error && /captcha/i.test(error.message)) throw new Error(CAP_ERR);
      if (error) throw new Error(/Invalid login/i.test(error.message) ? 'E-mail ou senha inválidos. Confira os dados e tente de novo.' : /Email not confirmed/i.test(error.message) ? 'Confirme o seu e-mail pelo link que você recebeu.' : error.message);
      session = data.session;
      return toUser();
    },
    async restore() {
      let data;
      try { ({ data } = await withAuthTimeout(sb.auth.getSession())); }
      catch (e) {
        // só chega aqui se a verificação não respondeu em 15s: o token guardado pode estar
        // preso/corrompido. Apaga essa chave (não a chamada em si, que pode seguir rodando sozinha)
        // pra, na pior das hipóteses, a próxima abertura da página já começar limpa.
        try { localStorage.removeItem(AUTH_STORAGE_KEY); } catch (e2) { }
        return null;
      }
      session = data.session;
      if (!session) return null;
      return toUser();
    },
    async signOut() { if (timer || saving) { await this.flushNow(); await saving; } await signOutQuiet(); },
    async resetPassword(email) {
      const captchaToken = capToken();
      const { error } = await sb.auth.resetPasswordForEmail(email, { redirectTo: site + '/?recuperar=1', captchaToken }).finally(capReset);
      if (error && /captcha/i.test(error.message)) throw new Error(CAP_ERR);
      if (error && !/rate limit/i.test(error.message)) throw new Error(error.message);
    },
    async updatePassword(password) {
      const { error } = await sb.auth.updateUser({ password });
      if (error) throw new Error(/should be different/i.test(error.message) ? 'A nova senha precisa ser diferente da anterior.' : /at least/i.test(error.message) ? 'A senha precisa ter pelo menos 8 caracteres.' : error.message);
      const { data } = await sb.auth.getSession(); session = data.session;
      return session ? toUser() : null;
    },
    // Convite de novo usuário (Edge Function com a chave secreta no servidor)
    async invite(data) {
      const { data: res, error } = await sb.functions.invoke('admin-users', { body: Object.assign({ action: 'invite', redirectTo: site + '/?convite=1' }, data) });
      if (error) { let msg = error.message; try { const b = await error.context.json(); msg = b.error || msg; } catch (e) { } throw new Error(msg); }
      return res;
    },
    // Cadastro com código de convite: o banco valida o código, cria o perfil com a função/departamento e consome o código
    async signUpWithCode({ code, name, email, password }) {
      const captchaToken = capToken();
      const { data, error } = await sb.auth.signUp({ email, password, options: { data: { invite_code: code.trim().toUpperCase(), name }, emailRedirectTo: site + '/', captchaToken } }).finally(capReset);
      if (error) {
        const m = error.message || '';
        throw new Error(/captcha/i.test(m) ? CAP_ERR :/already registered|already exists/i.test(m) ? 'Este e-mail já tem acesso. Use "Entrar" ou "Esqueci minha senha".'
          : /convite|invite|403/i.test(m) ? 'Código de convite inválido, vencido ou já utilizado.'
          : /password/i.test(m) ? 'A senha precisa ter pelo menos 8 caracteres, com letras e números.'
          : /signups not allowed|disabled/i.test(m) ? 'O cadastro está desativado no Supabase (Authentication → Sign In / Providers → Allow new users to sign up).' : m);
      }
      session = data.session;
      if (!session && !(P.captcha && P.captcha.enabled)) { // com captcha o token já foi usado: a pessoa entra pelo login
        // sem sessão: tenta entrar direto (o banco já confirma o e-mail de quem usou código válido)
        const r = await sb.auth.signInWithPassword({ email, password });
        if (r.error) return null;
        session = r.data.session;
      }
      return toUser();
    },
    async createInviteCode(role, deptId, days) {
      const { data, error } = await sb.rpc('create_invite_code', { p_role: role, p_dept: deptId || null, p_days: Number(days) || 7 });
      if (error) throw new Error(error.message);
      return data;
    },
    async listInviteCodes() {
      const { data, error } = await sb.from('invite_codes').select('id, hint, role, dept_id, created_by, created_at, expires_at, used_at, used_name').order('created_at', { ascending: false }).limit(100);
      if (error) throw new Error(error.message);
      return data;
    },
    async revokeInviteCode(id) {
      const { error } = await sb.from('invite_codes').delete().eq('id', id);
      if (error) throw new Error(error.message);
    },
    async setAccess(userId, enabled) {
      const { error } = await sb.functions.invoke('admin-users', { body: { action: enabled ? 'enable' : 'disable', userId } });
      if (error) throw new Error(error.message);
    },
    // recarrega só com sessão válida (sem login, o banco recusaria tudo)
    // recarrega do servidor SÓ depois de gravar o que está pendente; senão a recarga traz o valor antigo por cima da edição que acabou de ser feita
    // traz também as tarefas antigas (histórico completo); fica assim até o próximo recarregamento da página
    loadOldTasks: async () => { P.allTasks = true; await P.backend.reload(); },
    reload: async () => {
      if (!session) return;
      if (timer) { clearTimeout(timer); timer = null; await runSave(); }
      while (saving) await saving;
      await loadAll(); refreshUser();
    }
  };
  sb.auth.onAuthStateChange((event, s) => {
    if (event === 'PASSWORD_RECOVERY') { session = s; P.backend.flow = 'recovery'; if (P.state) { P.state.user = null; P.state.authMode = 'newpass'; P.render && P.render(); } }
    else if (event === 'TOKEN_REFRESHED' || event === 'SIGNED_IN') session = s || session;
    else if (event === 'SIGNED_OUT') {
      session = null;
      // sessão expirou com o site aberto: volta ao login avisando (senão as alterações deixariam de ser salvas em silêncio)
      if (!leaving && P.state && P.state.user) {
        unsubscribe(); P.state.user = null; P.state.authMode = 'login';
        P.state.loginErr = 'Sua sessão expirou. Entre novamente para continuar (alterações não salvas podem precisar ser refeitas).';
        P.store.db = P.emptyDb(); snap = {}; privSnap = {}; P.reindex();
        if (P.render) P.render();
      }
    }
  });

  /* ---------- Ajustes de regras de negócio para o modo real ---------- */
  const api = P.api;
  // Novo usuário = convite por e-mail (o acesso nasce no Supabase Auth; o perfil é criado pela Edge Function)
  const origSaveUser = api.saveUser;
  api.saveUser = function (u, data) {
    if (data.id) return origSaveUser.call(api, u, data);
    if (!(P.isGlobal(u) || u.role === 'manager')) throw new P.AccessError('Você não tem permissão para gerenciar usuários.');
    if (!(P.assignableRoles(u).includes(data.role) || (u.role === 'manager' && data.role === 'employee'))) throw new P.AccessError('Você não pode cadastrar uma pessoa com a função ' + (P.ROLES[data.role] || data.role) + '.');
    if (u.role === 'manager') data.deptId = u.deptId;
    const email = String(data.email || '').trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new P.AccessError('Informe um e-mail válido.');
    if (P.store.db.users.some(x => x.email === email && x.active !== false)) throw new P.AccessError('Já existe um usuário ativo com este e-mail.');
    const worker = data.role === 'employee' || data.role === 'manager';
    const cap = Number(data.capacity) || P.store.db.settings.defaultCapacity;
    P.backend.invite({ email, name: data.name, role: data.role, deptId: data.deptId || null, title: data.title || '', capacity: worker ? cap : null, weeklyGoal: worker ? Math.round(cap * 0.94) : null, hours: worker ? Number(data.hours) || 40 : null })
      .then(async res => {
        await P.backend.reload();
        const x = P.user(res && res.id);
        if (x && worker) api._ensureWorker(x);
        if (x && data.role === 'manager' && data.deptId) api._assignManager(P.dept(data.deptId), x.id);
        P.audit(u, 'Usuário convidado', x ? x.id : email, data.name + ' (' + P.ROLES[data.role] + ')');
        P.store.save();
        P.toast('Convite enviado para ' + email + '. A pessoa cria a própria senha pelo link do e-mail.');
        P.render();
      })
      .catch(err => P.toast('Não foi possível enviar o convite: ' + err.message, 'err'));
    return { id: null, name: data.name, email, role: data.role, pending: true };
  };
  // Desligar / readmitir também bloqueia / libera o login no Supabase Auth
  ['dismissUser', 'readmitUser'].forEach(name => {
    const orig = api[name];
    api[name] = function (u, id, ...rest) {
      const r = orig.call(api, u, id, ...rest);
      P.backend.setAccess(id, name === 'readmitUser').catch(err => P.toast('O cadastro foi atualizado, mas o bloqueio do login falhou: ' + err.message, 'err'));
      return r;
    };
  });
})(window.P);
