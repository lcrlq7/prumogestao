/*
 * Prumo — Avisos de movimento (empresa com movimento)
 *
 * Qualquer gestor ou diretor avisa que uma empresa está com movimento (precisa de atenção);
 * o aviso fica visível para todo mundo (não é de um departamento só). Não é uma tarefa que uma
 * pessoa só resolve para todo mundo: cada gestor, gerente do escritório e diretor precisa marcar
 * "ciente" individualmente. Funcionários só acompanham (sem ação).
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
  const mustAck = u => !!u && u.active !== false && !u.hidden && (u.role === 'admin' || u.role === 'office' || u.role === 'manager');
  const ackRequired = () => db().users.filter(mustAck);
  const ackedBy = (m, userId) => (m.cientes || []).find(c => c.userId === userId);
  const allAcked = m => { const req = ackRequired(); return req.length > 0 && req.every(ru => ackedBy(m, ru.id)); };

  P.movAlert = {
    badge: () => {
      const u = U();
      if (!mustAck(u)) return 0;
      return list().filter(m => !ackedBy(m, u.id)).length;
    }
  };

  const list = () => (db().movAlerts = db().movAlerts || []);
  const st = () => (S().movv = S().movv || { tab: 'pendentes', q: '' });
  const missing = () => !!P.movAlertsMissing;

  V.movalerts = u => {
    const s = st(), q = (s.q || '').toLowerCase();
    const all = list().slice().sort((a, b) => a.at < b.at ? 1 : -1);
    const filt = all.filter(m => !q || [m.client, m.text].some(x => String(x || '').toLowerCase().includes(q)));
    const pendentes = filt.filter(m => !allAcked(m));
    const cientes = filt.filter(m => allAcked(m));
    const shown = s.tab === 'cientes' ? cientes : pendentes;
    const req = ackRequired();
    const warn = missing() ? `<div class="banner warn">${icon('alert')}<div><b>Os avisos de movimento ainda não estão ativos.</b> Falta criar a tabela <code>mov_alerts</code> no banco (script em <code>modelos/mov-alerts.sql</code>).</div></div>` : '';
    const row = m => {
      const mine = ackedBy(m, u.id);
      const n = (m.cientes || []).length;
      const action = mustAck(u)
        ? (mine ? `<span class="fine" style="color:var(--good)">${icon('check')} Você já está ciente</span>` : V.btn('Marcar ciente', { act: 'movAck', cls: 'sm ok', icon: 'check', attrs: `data-id="${m.id}"` }))
        : '';
      return `<tr><td><b>${esc(m.client)}</b></td><td>${esc(m.text)}</td><td>${esc(P.actorName(m.by))}</td><td class="nowrap">${esc(m.at)}</td>
        <td class="nowrap">${n}/${req.length} ciente${req.length === 1 ? '' : 's'}</td>
        <td class="actions-col"><div class="row-actions">${action}${V.btn('Ver', { act: 'movDetails', cls: 'sm ghost', icon: 'eye', attrs: `data-id="${m.id}"` })}</div></td></tr>`;
    };
    return `${V.pageHead('Avisos de movimento', 'Empresas com movimento que precisam de atenção de todo mundo — gestores, gerente e diretoria precisam marcar ciente; qualquer um acompanha.', canCreate(u) ? V.btn('Novo aviso', { act: 'movCreate', icon: 'plus', cls: 'primary' }) : '')}
      ${warn}
      <section class="card"><div class="card-b"><div class="filters">
        <label class="field"><span>Buscar</span><input type="search" value="${esc(s.q)}" data-set="movv.q" data-live placeholder="Empresa ou mensagem"></label>
      </div></div></section>
      <div class="toolbar">${V.tabs([['pendentes', 'Pendentes', pendentes.length], ['cientes', 'Todos cientes', cientes.length]], s.tab, 'movv.tab')}</div>
      ${V.card('', shown.length ? `<div class="table-wrap"><table class="tbl"><thead><tr><th>Empresa</th><th>Aviso</th><th>Avisado por</th><th>Quando</th><th>Ciente</th><th class="actions-col"></th></tr></thead><tbody>
        ${shown.map(row).join('')}
      </tbody></table></div>` : V.empty(s.tab === 'cientes' ? 'Nenhum aviso com todo mundo ciente ainda.' : 'Nenhuma empresa com aviso de movimento no momento.', 'alert'), { cls: 'flush' })}`;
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
        const rec = { id: P.uid('mov'), client, text, by: u.id, at: D.stamp(), cientes: [], history: [{ at: D.stamp(), by: u.id, action: 'Criado' }] };
        list().push(rec);
        P.audit(u, 'Aviso de movimento criado', rec.id, client + ' · ' + text);
        P.store.save(); P.toast('Aviso registrado para todo mundo ver.'); P.render();
      }
    });
    P.companyPicker(compList, 'mov-co');
  };
  A.movAck = el => {
    const u = U(), m = list().find(x => x.id === el.dataset.id);
    if (!m || !mustAck(u) || ackedBy(m, u.id)) return;
    (m.cientes = m.cientes || []).push({ userId: u.id, at: D.stamp() });
    (m.history = m.history || []).push({ at: D.stamp(), by: u.id, action: 'Ciente' });
    P.audit(u, 'Aviso de movimento: ciente', m.id, m.client);
    P.store.save(); P.toast('Marcado como ciente.'); P.render();
  };
  A.movDetails = el => {
    const m = list().find(x => x.id === el.dataset.id);
    if (!m) return;
    const req = ackRequired().slice().sort((a, b) => a.name.localeCompare(b.name));
    const rows = req.map(ru => {
      const c = ackedBy(m, ru.id);
      return `<li>${icon(c ? 'check' : 'clock')}<div><b>${esc(ru.name)}</b>${c ? `<br><small class="muted">Ciente em ${esc(c.at)}</small>` : '<br><small class="muted">Pendente</small>'}</div></li>`;
    }).join('');
    P.ui.modal({ title: 'Quem está ciente · ' + m.client, body: `<p class="fine">${esc(m.text)}</p><ul class="wr-list">${rows || '<li class="muted">Nenhum gestor, gerente ou diretor cadastrado.</li>'}</ul>` });
  };
})(window.P);
