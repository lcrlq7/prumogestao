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

  // favoritas e arquivadas à mão: preferência de cada pessoa, guardada neste navegador
  const prefKey = k => 'prumo.noticias.' + k + '.' + ((U() || {}).id || '');
  const prefGet = k => { try { return JSON.parse(P.ui.ls.get(prefKey(k)) || '[]'); } catch (e) { return []; } };
  const prefToggle = (k, id) => { const a = prefGet(k), i = a.indexOf(id); if (i >= 0) a.splice(i, 1); else a.push(id); P.ui.ls.set(prefKey(k), JSON.stringify(a)); return i < 0; };
  const nid = n => String(n.id || n.link || n.title);
  // gestor, gerente e diretoria arquivam para todo mundo (fica gravado na própria notícia); o funcionário arquiva só para si
  const canArqAll = u => !!u && u.role !== 'employee';
  const arqAll = n => !!n.archivedAt;
  const isArq = n => arqAll(n) || prefGet('arq').includes(nid(n));
  const whenTxt = iso => { if (!iso) return ''; const d = new Date(iso); if (isNaN(d)) return esc(iso); const t = new Date(), y = new Date(t); y.setDate(t.getDate() - 1); const hh = String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0'); return d.toDateString() === t.toDateString() ? 'hoje, ' + hh : d.toDateString() === y.toDateString() ? 'ontem, ' + hh : fmtDT(iso); };

  // cartão no visual do Prumo: sem cores de setor; só o alerta ganha a faixa vermelha à esquerda
  // no máximo 50 ativas: as que passam do limite (as mais antigas, alertas primeiro) aparecem em Arquivadas
  const MAX_ATIVAS = 50;
  let overSet = new Set();
  const isOver = n => overSet.has(nid(n));
  const byOrder = (a, b) => {
    const aa = isAlertActive(a), bb = isAlertActive(b);
    if (aa !== bb) return aa ? -1 : 1;
    return (b.publishedAt || b.collectedAt || '') < (a.publishedAt || a.collectedAt || '') ? -1 : 1;
  };

  const card = n => {
    const alertOn = isAlertActive(n), id = esc(nid(n)), fav = prefGet('fav').includes(nid(n)), arq = isArq(n), over = isOver(n) && !arq, lock = (arqAll(n) && !canArqAll(U())) || over;
    const resumo = n.summary || n.resumo || n.description || '';
    const meta = [alertOn ? '<span class="nw-alert">Alerta</span>' : '', esc((n.sectors || []).join(' · ') || 'Geral'), esc(n.source) + (n.official ? ' (oficial)' : ''), whenTxt(n.publishedAt || n.collectedAt), arqAll(n) ? 'arquivada por ' + esc(P.actorName(n.archivedBy)) : over ? 'arquivada pelo limite de ' + MAX_ATIVAS + ' ativas' : ''].filter(Boolean).join(' · ');
    return `<article class="nw-card${alertOn ? ' alert' : ''}">
      <div class="nw-body">
        <div class="nw-meta">${meta}</div>
        <div class="nw-title">${esc(n.title)}</div>
        ${resumo ? `<p class="nw-sum">${esc(resumo)}</p>` : ''}
      </div>
      <div class="nw-acts">
        ${V.ibtn('star', fav ? 'Tirar das favoritas' : 'Favoritar', { act: 'noticiaFav', cls: fav ? 'on' : '', attrs: `data-id="${id}" aria-pressed="${fav}"` })}
        ${V.ibtn('send', 'Enviar no chat', { act: 'noticiaShare', attrs: `data-id="${id}"` })}
        ${lock ? '' : V.ibtn('archive', arq ? 'Desarquivar' : (canArqAll(U()) ? 'Arquivar para todos' : 'Arquivar'), { act: 'noticiaArq', cls: arq ? 'on' : '', attrs: `data-id="${id}"` })}
        <a class="ibtn nw-open" href="${esc(n.link)}" target="_blank" rel="noopener" aria-label="Abrir na fonte" title="Abrir na fonte">${icon('external')}</a>
      </div>
    </article>`;
  };

  V.noticias = u => {
    const s = st(), q = norm(s.q || '');
    const all = list().slice();
    overSet = new Set(all.filter(n => !isArchived(n) && !isArq(n)).sort(byOrder).slice(MAX_ATIVAS).map(nid));
    const notArchived = all.filter(n => !isArchived(n) && !isOver(n));
    const bySector = s.sector === 'all' ? notArchived : notArchived.filter(n => (n.sectors || []).includes(s.sector));
    const arqSet = prefGet('arq'), favSet = prefGet('fav');
    const filt = bySector.filter(n => (!q || norm(n.title).includes(q)) && !isArq(n));
    const archived = all.filter(n => isArchived(n) || isArq(n) || isOver(n));
    const favs = all.filter(n => favSet.includes(nid(n)));
    const shown = (s.tab === 'arquivadas' ? archived : s.tab === 'favoritas' ? favs : filt).slice().sort(byOrder);
    const warn = missing() ? `<div class="banner warn">${icon('alert')}<div><b>O painel de notícias ainda não está ativo.</b> Falta criar as tabelas no banco (script em <code>modelos/noticias.sql</code>).</div></div>` : '';
    const stale = staleSources();
    const lu = lastUpdate();
    // 12 notícias por página; volta para a 1ª quando muda a aba, o setor ou a busca
    const PER = 12, sig = [s.tab, s.sector, s.q].join('|');
    if (s.pgSig !== sig) { s.pgSig = sig; s.pg = 1; }
    const pages = Math.max(1, Math.ceil(shown.length / PER)), pg = Math.min(Math.max(s.pg || 1, 1), pages);
    s.pg = pg;
    const from = (pg - 1) * PER, page = shown.slice(from, from + PER);
    const nav = (dir, label, off) => V.btn(label, { act: 'noticiasPg', cls: 'sm ghost', attrs: `data-dir="${dir}" ${off ? 'disabled' : ''}` });
    const bar = pages > 1 ? `<div class="pager"><span class="fine">${from + 1}–${from + page.length} de ${shown.length}</span>
      <span class="pager-nav">${nav(-1, '‹ Anterior', pg <= 1)}<span class="fine">Página ${pg} de ${pages}</span>${nav(1, 'Próxima ›', pg >= pages)}</span></div>` : '';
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
      <div class="toolbar">${V.tabs([['ativas', 'Ativas', filt.length], ['favoritas', 'Favoritas', favs.length], ['arquivadas', 'Arquivadas', archived.length]], s.tab, 'noticiasv.tab')}</div>
      ${shown.length ? '<div class="nw-list">' + page.map(card).join('') + '</div>' + bar : V.empty('Nenhuma notícia por aqui ainda.', 'bell')}`;
  };

  /* ---------- Ações ---------- */
  const byId = id => list().find(n => nid(n) === id);
  A.noticiasPg = el => { const s = st(); s.pg = (s.pg || 1) + Number(el.dataset.dir); P.render(); window.scrollTo(0, 0); };
  A.noticiaFav = el => { const on = prefToggle('fav', el.dataset.id); P.toast(on ? 'Notícia nas favoritas.' : 'Notícia tirada das favoritas.'); P.render(); };
  A.noticiaArq = el => {
    const u = U(), n = byId(el.dataset.id); if (!n) return;
    if (canArqAll(u)) {
      if (arqAll(n)) { delete n.archivedAt; delete n.archivedBy; P.toast('Notícia de volta às ativas para todos.'); }
      else { n.archivedAt = D.stamp(); n.archivedBy = u.id; P.toast('Notícia arquivada para todos.'); }
      // se ela também estava arquivada só no navegador de quem arquivou, limpa para não confundir
      if (prefGet('arq').includes(nid(n))) prefToggle('arq', nid(n));
      P.audit(u, arqAll(n) ? 'Notícia arquivada para todos' : 'Notícia desarquivada', nid(n), n.title);
      P.store.save(); P.render(); return;
    }
    if (arqAll(n)) return;
    const on = prefToggle('arq', nid(n)); P.toast(on ? 'Notícia arquivada.' : 'Notícia de volta às ativas.'); P.render();
  };
  A.noticiaShare = el => {
    const u = U(), n = byId(el.dataset.id); if (!n) return;
    const people = (P.chat && P.chat.contacts ? P.chat.contacts(u) : []).slice().sort((x, y) => x.name.localeCompare(y.name));
    if (!people.length) return P.toast('Nenhum colega disponível no chat.', 'err');
    P.ui.modal({
      title: 'Enviar notícia no chat', submit: 'Enviar',
      body: `<p class="prose"><b>${esc(n.title)}</b></p>
        <label class="field"><span>Para</span><select id="nw-to">${people.map(x => `<option value="${esc(x.id)}">${esc(x.name)}</option>`).join('')}</select></label>
        <label class="field"><span>Mensagem (opcional)</span><input id="nw-msg" maxlength="300" placeholder="Olha essa notícia"></label>`,
      onSubmit: m => {
        const to = $('#nw-to', m).value, msg = $('#nw-msg', m).value.trim();
        P.chat.send(u, 'dm:' + [u.id, to].sort().join('|'), (msg ? msg + '\n\n' : '') + '📰 ' + n.title + '\n' + n.link);
        P.toast('Notícia enviada para ' + P.firstName((P.user(to) || { name: '' }).name) + '.');
      }
    });
  };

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
