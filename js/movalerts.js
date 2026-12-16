/*
 * Prumo — Avisos de movimento (empresa com movimento)
 *
 * Qualquer gestor ou diretor avisa que uma empresa está com movimento (precisa de atenção);
 * o aviso fica visível para todo mundo (não é de um departamento só). Não é uma tarefa que uma
 * pessoa só resolve para todo mundo: cada gestor, gerente do escritório e diretor precisa marcar
 * "ciente" individualmente. Funcionários marcam "visto" (informativo, não trava o aviso); só a gestão
 * vê quem está ciente e quem viu (gestor vê a equipe do próprio departamento; gerência e diretoria, todos).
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
  const isStaff = u => !!u && u.role === 'employee';
  const seenBy = (m, userId) => (m.vistos || []).find(c => c.userId === userId);
  // quem viu, do ponto de vista de quem está olhando: gestor vê só o próprio departamento
  const seenFor = (m, u) => (m.vistos || []).map(v => ({ v, x: P.user(v.userId) })).filter(o => o.x && (P.isGlobal(u) || o.x.deptId === u.deptId));
  const allAcked = m => { const req = ackRequired(); return req.length > 0 && req.every(ru => ackedBy(m, ru.id)); };

  P.movAlert = {
    badge: () => {
      const u = U();
      if (isStaff(u)) return list().filter(m => !seenBy(m, u.id)).length;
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
      const vi = seenBy(m, u.id);
      const action = mustAck(u)
        ? (mine ? `<span class="fine" style="color:var(--good)">${icon('check')} Você já está ciente</span>` : V.btn('Marcar ciente', { act: 'movAck', cls: 'sm ok', icon: 'check', attrs: `data-id="${m.id}"` }))
        : isStaff(u) ? (vi ? `<span class="fine" style="color:var(--good)">${icon('check')} Visto por você</span>` : V.btn('Marcar como visto', { act: 'movSeen', cls: 'sm primary', icon: 'eye', attrs: `data-id="${m.id}"` })) : '';
      const gest = !isStaff(u);
      return `<tr><td><b>${esc(m.client)}</b></td><td>${esc(m.text)}</td><td>${esc(P.actorName(m.by))}</td><td class="nowrap">${esc(m.at)}</td>
        ${gest ? `<td class="nowrap">${n}/${req.length} ciente${req.length === 1 ? '' : 's'}</td><td class="nowrap">${(k => k ? k + (k === 1 ? ' pessoa' : ' pessoas') : '<span class="muted">Ninguém</span>')(seenFor(m, u).length)}</td>` : ''}
        <td class="actions-col"><div class="row-actions">${action}${gest ? V.btn('Ver', { act: 'movDetails', cls: 'sm ghost', icon: 'eye', attrs: `data-id="${m.id}"` }) : ''}</div></td></tr>`;
    };
    return `${V.pageHead('Avisos de movimento', isStaff(u) ? 'Empresas com movimento que precisam de atenção. Marque como visto quando ler o aviso.' : 'Empresas com movimento que precisam de atenção de todo mundo — gestores, gerente e diretoria marcam ciente; a equipe marca visto.', canCreate(u) ? V.btn('Novo aviso', { act: 'movCreate', icon: 'plus', cls: 'primary' }) : '')}
      ${warn}
      <section class="card"><div class="card-b"><div class="filters">
        <label class="field"><span>Buscar</span><input type="search" value="${esc(s.q)}" data-set="movv.q" data-live placeholder="Empresa ou mensagem"></label>
      </div></div></section>
      <div class="toolbar">${V.tabs([['pendentes', 'Pendentes', pendentes.length], ['cientes', 'Todos cientes', cientes.length]], s.tab, 'movv.tab')}</div>
      ${V.card('', shown.length ? `<div class="table-wrap"><table class="tbl"><thead><tr><th>Empresa</th><th>Aviso</th><th>Avisado por</th><th>Quando</th>${isStaff(u) ? '' : '<th class="nowrap">Ciente</th><th class="nowrap">Equipe viu</th>'}<th class="actions-col"></th></tr></thead><tbody>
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
  A.movSeen = el => {
    const u = U(), m = list().find(x => x.id === el.dataset.id);
    if (!m || !isStaff(u) || seenBy(m, u.id)) return;
    (m.vistos = m.vistos || []).push({ userId: u.id, at: D.stamp() });
    (m.history = m.history || []).push({ at: D.stamp(), by: u.id, action: 'Visto' });
    P.store.save(); P.toast('Marcado como visto.'); P.render();
  };
  A.movDetails = el => {
    const u = U(), m = list().find(x => x.id === el.dataset.id);
    if (!m || isStaff(u)) return;
    const req = ackRequired().slice().sort((a, b) => a.name.localeCompare(b.name));
    const rows = req.map(ru => {
      const c = ackedBy(m, ru.id);
      return `<li>${icon(c ? 'check' : 'clock')}<div><b>${esc(ru.name)}</b>${c ? `<br><small class="muted">Ciente em ${esc(c.at)}</small>` : '<br><small class="muted">Pendente</small>'}</div></li>`;
    }).join('');
    const seen = seenFor(m, u).sort((a, b) => a.x.name.localeCompare(b.x.name));
    const seenRows = seen.map(o => `<li>${icon('eye')}<div><b>${esc(o.x.name)}</b>${P.dept(o.x.deptId) ? ' · ' + esc(P.dept(o.x.deptId).name) : ''}<br><small class="muted">Viu em ${esc(o.v.at)}</small></div></li>`).join('');
    const ack = req.filter(ru => ackedBy(m, ru.id)).length;
    P.ui.modal({ title: 'Quem está ciente · ' + m.client, body: `<p class="fine">${esc(m.text)}</p>
      <h4 class="mv-sec">Gestão · ${ack} de ${req.length} ciente${req.length === 1 ? '' : 's'}</h4><ul class="wr-list">${rows || '<li class="muted">Nenhum gestor, gerente ou diretor cadastrado.</li>'}</ul>
      <h4 class="mv-sec">Equipe · ${seen.length} ${seen.length === 1 ? 'viu' : 'viram'}${P.isGlobal(u) ? '' : ' (seu departamento)'}</h4><ul class="wr-list">${seenRows || '<li class="muted">Ninguém da equipe marcou visto ainda.</li>'}</ul>` });
  };
})(window.P);
