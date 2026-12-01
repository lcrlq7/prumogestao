/*
 * Prumo — Avisos de movimento (empresa com movimento)
 *
 * Qualquer gestor ou diretor avisa que uma empresa está com movimento (precisa de atenção);
 * o aviso fica visível para todo mundo (não é de um departamento só), até ser marcado como
 * resolvido por quem criou ou pela diretoria. Mesmo padrão de tela da Central de pendências,
 * mas global em vez de restrito a um departamento.
 */
'use strict';
(function (P) {
  const D = P.date, esc = P.esc, V = P.V, icon = V.icon, A = P.ext.actions;
  const db = () => P.store.db;
  const S = () => P.state;
  const U = () => S().user;
  const $ = (s, r = document) => r.querySelector(s);
  const deny = m => { throw new P.AccessError(m); };

  P.PAGES.movalerts = ['admin', 'office', 'manager', 'employee'];

  const canCreate = u => u.role === 'admin' || u.role === 'manager';
  const canResolve = (u, m) => u.role === 'admin' || m.by === u.id;
  P.movAlert = {
    badge: () => list().filter(m => m.status !== 'resolvida').length
  };

  const list = () => (db().movAlerts = db().movAlerts || []);
  const st = () => (S().movv = S().movv || { tab: 'abertas', q: '' });
  const missing = () => !!P.movAlertsMissing;

  V.movalerts = u => {
    const s = st(), q = (s.q || '').toLowerCase();
    const all = list().slice().sort((a, b) => a.at < b.at ? 1 : -1);
    const filt = all.filter(m => !q || [m.client, m.text].some(x => String(x || '').toLowerCase().includes(q)));
    const abertas = filt.filter(m => m.status !== 'resolvida');
    const resolvidas = filt.filter(m => m.status === 'resolvida');
    const shown = s.tab === 'resolvidas' ? resolvidas : abertas;
    const warn = missing() ? `<div class="banner warn">${icon('alert')}<div><b>Os avisos de movimento ainda não estão ativos.</b> Falta criar a tabela <code>mov_alerts</code> no banco (script em <code>modelos/mov-alerts.sql</code>).</div></div>` : '';
    return `${V.pageHead('Avisos de movimento', 'Empresas com movimento que precisam de atenção de todo mundo — gestores e diretoria avisam, e qualquer um acompanha.', canCreate(u) ? V.btn('Novo aviso', { act: 'movCreate', icon: 'plus', cls: 'primary' }) : '')}
      ${warn}
      <section class="card"><div class="card-b"><div class="filters">
        <label class="field"><span>Buscar</span><input type="search" value="${esc(s.q)}" data-set="movv.q" data-live placeholder="Empresa ou mensagem"></label>
      </div></div></section>
      <div class="toolbar">${V.tabs([['abertas', 'Abertas', abertas.length], ['resolvidas', 'Resolvidas', resolvidas.length]], s.tab, 'movv.tab')}</div>
      ${V.card('', shown.length ? `<div class="table-wrap"><table class="tbl"><thead><tr><th>Empresa</th><th>Aviso</th><th>Avisado por</th><th>Quando</th><th class="actions-col"></th></tr></thead><tbody>
        ${shown.map(m => `<tr><td><b>${esc(m.client)}</b></td><td>${esc(m.text)}</td><td>${esc(P.actorName(m.by))}</td><td class="nowrap">${esc(m.at)}</td>
          <td class="actions-col"><div class="row-actions">${m.status !== 'resolvida'
        ? (canResolve(u, m) ? V.btn('Resolver', { act: 'movResolve', cls: 'sm ok', icon: 'check', attrs: `data-id="${m.id}"` }) : '')
        : V.btn('Reabrir', { act: 'movReopen', cls: 'sm ghost', icon: 'undo', attrs: `data-id="${m.id}"` })}</div></td></tr>`).join('')}
      </tbody></table></div>` : V.empty(s.tab === 'resolvidas' ? 'Nenhum aviso resolvido ainda.' : 'Nenhuma empresa com aviso de movimento no momento.', 'alert'), { cls: 'flush' })}`;
  };

  /* ---------- Ações ---------- */
  A.movCreate = () => {
    const u = U();
    if (!canCreate(u)) return P.toast('Só gestores e diretoria avisam sobre movimento.', 'err');
    if (missing()) return P.toast('Os avisos ainda não estão ativos: falta criar a tabela no banco.', 'err');
    const compList = P.api.companies(u).filter(c => c.active !== false).sort((a, b) => a.name.localeCompare(b.name));
    const comps = compList.map(c => c.name);
    P.ui.modal({
      title: 'Nova empresa com movimento', submit: 'Avisar', wide: true,
      body: `<div class="fgrid">
        <div class="field span2"><span>Empresa</span>${P.companyPickerHtml('mov-co')}</div>
        <label class="field span3"><span>Mensagem</span><textarea id="mov-tx" rows="3" maxlength="500" placeholder="O que está acontecendo com essa empresa"></textarea></label>
      </div>`,
      onSubmit: m => {
        const client = $('#mov-co', m).value.trim(), text = $('#mov-tx', m).value.trim();
        if (!comps.includes(client)) throw new Error('Escolha uma empresa do cadastro (digite e selecione na lista).');
        if (text.length < 3) throw new Error('Descreva o aviso de movimento.');
        const rec = { id: P.uid('mov'), client, text, by: u.id, at: D.stamp(), status: 'aberta', history: [{ at: D.stamp(), by: u.id, action: 'Criado' }] };
        list().push(rec);
        P.audit(u, 'Aviso de movimento criado', rec.id, client + ' · ' + text);
        P.store.save(); P.toast('Aviso registrado para todo mundo ver.'); P.render();
      }
    });
    P.companyPicker(compList, 'mov-co');
  };
  A.movResolve = el => {
    const u = U(), m = list().find(x => x.id === el.dataset.id);
    if (!m || !canResolve(u, m)) return;
    if (!confirm('Marcar essa empresa como sem movimento (resolvido)?')) return;
    m.status = 'resolvida'; m.resolvedBy = u.id; m.resolvedAt = D.stamp();
    (m.history = m.history || []).push({ at: D.stamp(), by: u.id, action: 'Resolvido' });
    P.audit(u, 'Aviso de movimento resolvido', m.id, m.client);
    P.store.save(); P.toast('Aviso marcado como resolvido.'); P.render();
  };
  A.movReopen = el => {
    const u = U(), m = list().find(x => x.id === el.dataset.id);
    if (!m || !canResolve(u, m)) return;
    m.status = 'aberta'; m.resolvedBy = null; m.resolvedAt = null;
    (m.history = m.history || []).push({ at: D.stamp(), by: u.id, action: 'Reaberto' });
    P.audit(u, 'Aviso de movimento reaberto', m.id, m.client);
    P.store.save(); P.toast('Aviso reaberto.'); P.render();
  };
})(window.P);
