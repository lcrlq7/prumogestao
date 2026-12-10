/*
 * Prumo — Painel de notícias contábeis e fiscais
 *
 * Mural automático: uma Edge Function (fora deste arquivo, ver modelos/noticias.sql e
 * supabase/functions/noticias-coletar) coleta notícias de fontes oficiais e portais privados e grava
 * aqui. Esta tela só lê e filtra o que já foi coletado — visível para todos os departamentos.
 */
'use strict';
(function (P) {
  const D = P.date, esc = P.esc, V = P.V, icon = V.icon, A = P.ext.actions;
  const db = () => P.store.db;
  const S = () => P.state;
  const U = () => S().user;
  const $ = (s, r = document) => r.querySelector(s);
  const norm = P.norm;

  P.PAGES.noticias = ['admin', 'office', 'manager', 'employee'];

  const DEFAULT_SECTOR_KEYWORDS = {
    'DP': ['esocial', 'fgts', 'dctfweb', 'folha de pagamento', 'salario', 'ferias do trabalhador', '13o salario', 'clt', 'inss', 'rescisao', 'det', 'mercado de trabalho', 'reforma trabalhista', 'previdencia social', 'escala 6x1', 'escala 5x2', 'jornada de trabalho', 'folga remunerada', 'abono salarial', 'pis/pasep'],
    'Fiscal': ['icms', 'iss', 'nf-e', 'nfs-e', 'nfc-e', 'simples nacional', 'cbs', 'ibs', 'reforma tributaria', 'sped', 'efd', 'nota tecnica', 'pis', 'cofins', 'irpj', 'csll', 'dctf'],
    'Contábil': ['cfc', 'nbc', 'cpc', 'ecd', 'ecf', 'balanco patrimonial', 'demonstracoes contabeis', 'auditoria contabil', 'auditoria independente'],
    'Legalização': ['jucerja', 'drei', 'cnpj', 'redesim', 'alvara', 'licenca de funcionamento', 'alvara sanitario', 'cnae', 'contrato social'],
    'BPO': ['bpo', 'conciliacao', 'contas a pagar', 'contas a receber', 'pix', 'boleto', 'pgfn', 'parcelamento', 'transacao tributaria']
  };
  const DEFAULT_ALERT_TERMS = ['prorroga', 'prazo', 'vence', 'vencimento', 'obrigatorio', 'obrigatoriedade', 'a partir de', 'indisponivel', 'fora do ar', 'instabilidade', 'multa', 'exclusao'];
  const SECTORS = ['DP', 'Fiscal', 'Contábil', 'Legalização', 'BPO'];
  const ALERT_DAYS = 7, WINDOW_DAYS = 30;

  const missing = () => !!P.noticiasMissing;
  const list = () => (db().noticias = db().noticias || []);
  const cfgList = () => (db().noticiasConfig = db().noticiasConfig || []);
  const cfg = () => cfgList().find(c => c.id === 'cfg') || { id: 'cfg', sectorKeywords: DEFAULT_SECTOR_KEYWORDS, alertTerms: DEFAULT_ALERT_TERMS, sourceStatus: {} };
  const st = () => (S().noticiasv = S().noticiasv || { tab: 'ativas', sector: 'all', q: '' });

  const daysSince = iso => { if (!iso) return Infinity; const ms = Date.now() - new Date(iso).getTime(); return ms / 86400000; };
  const isArchived = n => daysSince(n.publishedAt || n.collectedAt) > WINDOW_DAYS;
  const isAlertActive = n => !!n.isAlert && daysSince(n.publishedAt || n.collectedAt) <= ALERT_DAYS;

  P.noticias = {
    canSee: () => true,
    badge: () => list().filter(n => isAlertActive(n) && !isArchived(n)).length
  };

  const staleSources = () => {
    const c = cfg(), out = [];
    Object.entries(c.sourceStatus || {}).forEach(([name, s]) => {
      if ((s.failCount || 0) >= 3) out.push({ name, lastOk: s.lastOk });
    });
    return out;
  };

  const lastUpdate = () => {
    const c = cfg();
    if (c.lastRun) return c.lastRun;
    const dates = list().map(n => n.collectedAt).filter(Boolean).sort();
    return dates.length ? dates[dates.length - 1] : null;
  };

  const sectorTag = s => `<span class="chip-dept" style="margin-right:4px">${esc(s)}</span>`;
  // "08/12/2026 14:30", como no exemplo da especificação — em vez da data ISO crua (dia, hora e
  // milissegundos tudo junto), que é o que vinha aparecendo
  const fmtDT = iso => {
    if (!iso) return '';
    const d = new Date(iso);
    if (isNaN(d)) return esc(iso);
    const p2 = n => String(n).padStart(2, '0');
    return `${p2(d.getDate())}/${p2(d.getMonth() + 1)}/${d.getFullYear()} ${p2(d.getHours())}:${p2(d.getMinutes())}`;
  };

  // cartão quadrado em grid (tipo feed), em vez de linha cheia — fica mais fácil "escanear"
  // várias notícias de uma vez, no estilo que o usuário escolheu entre as opções testadas
  const card = n => {
    const alertOn = isAlertActive(n);
    const border = alertOn ? 'border:1px solid var(--crit)' : 'border:1px solid var(--line-2)';
    return `<div class="card news-card ${alertOn ? 'alert' : ''}" style="aspect-ratio:1;padding:12px;display:flex;flex-direction:column;justify-content:space-between;background:var(--surface-2);box-shadow:none;overflow:hidden;${border}">
      <div style="overflow:hidden">
        ${alertOn ? `<span class="chip" style="background:var(--crit-soft);color:var(--crit);font-size:10px;font-weight:600;padding:2px 6px;border-radius:5px">ALERTA</span>` : ''}
        <div style="font-weight:500;line-height:1.3;font-size:13px;margin-top:${alertOn ? '8px' : '0'}">${esc(n.title)}</div>
      </div>
      <div>
        <div style="margin-bottom:6px">${(n.sectors || []).map(sectorTag).join('')}</div>
        <div class="fine" style="font-size:11px">${esc(n.source)}${n.official ? ' (oficial)' : ''}<br>${esc(fmtDT(n.publishedAt || n.collectedAt))}</div>
        <div class="fine" style="font-size:11px"><a href="${esc(n.link)}" target="_blank" rel="noopener">Abrir na fonte</a></div>
      </div>
    </div>`;
  };

  V.noticias = u => {
    const s = st(), q = norm(s.q || '');
    const all = list().slice();
    const notArchived = all.filter(n => !isArchived(n));
    const bySector = s.sector === 'all' ? notArchived : notArchived.filter(n => (n.sectors || []).includes(s.sector));
    const filt = bySector.filter(n => !q || norm(n.title).includes(q));
    const archived = all.filter(isArchived);
    const shown = (s.tab === 'arquivadas' ? archived : filt).slice().sort((a, b) => {
      const aa = isAlertActive(a), bb = isAlertActive(b);
      if (aa !== bb) return aa ? -1 : 1;
      return (b.publishedAt || b.collectedAt || '') < (a.publishedAt || a.collectedAt || '') ? -1 : 1;
    });
    const warn = missing() ? `<div class="banner warn">${icon('alert')}<div><b>O painel de notícias ainda não está ativo.</b> Falta criar as tabelas no banco (script em <code>modelos/noticias.sql</code>).</div></div>` : '';
    const stale = staleSources();
    const lu = lastUpdate();
    return `${V.pageHead('Painel de Notícias', 'Notícias contábeis e fiscais coletadas automaticamente, de todos os setores.', P.isGlobal(u) ? V.btn('Editar palavras-chave', { act: 'noticiasConfigEdit', icon: 'edit', cls: 'ghost' }) : '')}
      ${warn}
      ${stale.map(src => `<div class="banner warn" style="padding:8px 12px;font-size:12.5px">${icon('alert')}<div>Fonte ${esc(src.name)} sem atualização${src.lastOk ? ' desde ' + esc(fmtDT(src.lastOk)) : ''}</div></div>`).join('')}
      <section class="card"><div class="card-b"><div class="filters">
        <label class="field"><span>Setor</span><select data-set="noticiasv.sector">
          <option value="all" ${s.sector === 'all' ? 'selected' : ''}>Todos os setores</option>
          ${SECTORS.map(x => `<option value="${esc(x)}" ${s.sector === x ? 'selected' : ''}>${esc(x)}</option>`).join('')}
        </select></label>
        <label class="field"><span>Buscar</span><input type="search" value="${esc(s.q)}" data-set="noticiasv.q" data-live placeholder="Palavra no título"></label>
        <span class="fine" style="align-self:center;margin-left:auto">${lu ? 'Última atualização: ' + esc(fmtDT(lu)) : 'Ainda sem coleta.'}</span>
      </div></div></section>
      <div class="toolbar">${V.tabs([['ativas', 'Ativas', filt.length], ['arquivadas', 'Arquivadas', archived.length]], s.tab, 'noticiasv.tab')}</div>
      ${shown.length ? `<div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(220px,1fr));gap:14px">${shown.map(card).join('')}</div>` : V.empty('Nenhuma notícia por aqui ainda.', 'bell')}`;
  };

  /* ---------- Ações ---------- */
  A.noticiasConfigEdit = () => {
    const u = U();
    if (!P.isGlobal(u)) return P.toast('Só a diretoria e a gerência podem editar as palavras-chave.', 'err');
    const c = cfg();
    P.ui.modal({
      title: 'Palavras-chave por setor e alertas', wide: true, submit: 'Salvar',
      body: `<p class="prose">Uma palavra por linha ou separada por vírgula. Sem diferenciar maiúsculas, minúsculas ou acentos.</p>
        <div class="fgrid">
          ${SECTORS.map(sec => `<label class="field span3"><span>${esc(sec)}</span><textarea id="nc-${esc(sec)}" rows="2">${esc((c.sectorKeywords[sec] || []).join(', '))}</textarea></label>`).join('')}
          <label class="field span3"><span>Termos de alerta</span><textarea id="nc-alert" rows="2">${esc((c.alertTerms || []).join(', '))}</textarea></label>
        </div>`,
      onSubmit: m => {
        const split = v => v.split(/[,\n]/).map(x => norm(x.trim())).filter(Boolean);
        const sectorKeywords = {};
        SECTORS.forEach(sec => { sectorKeywords[sec] = split($('#nc-' + sec, m).value); });
        const alertTerms = split($('#nc-alert', m).value);
        const rec = Object.assign({}, c, { id: 'cfg', sectorKeywords, alertTerms });
        const i = cfgList().findIndex(x => x.id === 'cfg');
        if (i >= 0) cfgList()[i] = rec; else cfgList().push(rec);
        P.audit(u, 'Palavras-chave do painel de notícias atualizadas', '', '');
        P.store.save(); P.toast('Palavras-chave salvas.'); P.render();
      }
    });
  };
})(window.P);
