/*
 * Prumo — Central de pendências cadastrais (Legalização)
 *
 * Lista compartilhada do departamento de Legalização: qualquer pessoa do setor registra uma pendência
 * cadastral de uma empresa (o que falta regularizar) e qualquer pessoa do setor pode marcar como resolvida.
 * Sem dono fixo — não é uma tarefa atribuída a alguém, é um aviso válido para o departamento todo.
 * Diretoria e gerência (perfil global) também veem, para acompanhar.
 */
'use strict';
(function (P) {
  const D = P.date, esc = P.esc, V = P.V, icon = V.icon, A = P.ext.actions;
  const db = () => P.store.db;
  const S = () => P.state;
  const U = () => S().user;
  const $ = (s, r = document) => r.querySelector(s);
  const deny = m => { throw new P.AccessError(m); };
  const norm = P.norm;

  P.PAGES.pendencias = ['admin', 'office', 'manager', 'employee'];

  // o departamento é identificado pelo nome ("Legalização"), não por um id fixo: funciona mesmo se o
  // departamento for recriado, e some sozinho se um dia o nome mudar (ninguém mais vê a página)
  const legalDept = () => (db().departments || []).find(d => norm(d.name).includes('legaliza'));
  const inDept = u => { const d = legalDept(); return !!u && !!d && u.deptId === d.id; };
  const canSee = u => P.isGlobal(u) || inDept(u);
  P.pend = {
    canSee,
    badge: u => canSee(u) ? list().filter(p => p.status !== 'resolvida').length : 0
  };

  const list = () => (db().pendencias = db().pendencias || []);
  const st = () => (S().pendv = S().pendv || { tab: 'abertas', q: '', open: '' });
  const missing = () => !!P.pendMissing;
  /* quando a pendência veio de um item do checklist do relacionamento com o cliente, resolver/reabrir
     aqui reflete direto no status desse item, sem precisar ir lá marcar de novo */
  const syncRelacItem = (p, status, u) => {
    if (!p.relacId || !p.relacItemId) return;
    const r = (db().clientOnboarding || []).find(x => x.id === p.relacId);
    const i = r && (r.checklist || []).find(x => x.id === p.relacItemId);
    if (!i) return;
    i.status = status; i.by = u.id; i.at = D.stamp();
  };

  const notesThread = p => {
    const notes = p.notes || [];
    return `<tr class="pend-notes-row"><td colspan="5"><div class="wr-thread">
      ${notes.length ? `<ul class="wr-list">${notes.map(n => { const x = P.user(n.by) || { id: '?', name: 'Pessoa removida' };
      return `<li>${V.avatar(x, 'sm')}<div class="wr-c"><div class="wr-ch"><b>${esc(x.name)}</b><small class="muted">${esc(n.at)}</small>${n.by === U().id || P.isGlobal(U()) ? V.ibtn('trash', 'Excluir observação', { act: 'pendNoteDel', cls: 'wr-del', attrs: `data-id="${p.id}" data-nid="${n.id}"` }) : ''}</div><p>${esc(n.text).replace(/\n/g, '<br>')}</p></div></li>`; }).join('')}</ul>` : '<p class="fine">Nenhuma observação ainda.</p>'}
      <div class="wr-form"><input type="text" id="pend-note-${esc(p.id)}" maxlength="400" placeholder="Escreva uma observação…" autocomplete="off">${V.btn('Enviar', { act: 'pendNoteSend', cls: 'sm primary', icon: 'right', attrs: `data-id="${p.id}"` })}</div>
    </div></td></tr>`;
  };

  V.pendencias = u => {
    if (!canSee(u)) deny('Esta central é específica do departamento de Legalização.');
    const s = st(), q = (s.q || '').toLowerCase();
    const all = list().slice().sort((a, b) => a.at < b.at ? 1 : -1);
    const filt = all.filter(p => !q || [p.client, p.text].some(x => String(x || '').toLowerCase().includes(q)));
    const abertas = filt.filter(p => p.status !== 'resolvida');
    const resolvidas = filt.filter(p => p.status === 'resolvida');
    const shown = s.tab === 'resolvidas' ? resolvidas : abertas;
    const warn = missing() ? `<div class="banner warn">${icon('alert')}<div><b>A central de pendências ainda não está ativa.</b> Falta criar a tabela <code>pendencias</code> no banco (script em <code>modelos/pendencias.sql</code>).</div></div>` : '';
    return `${V.pageHead('Central de pendências', 'Pendências cadastrais das empresas da Legalização: registre o que falta regularizar e marque como resolvida quando sanar.', V.btn('Nova pendência', { act: 'pendCreate', icon: 'plus', cls: 'primary' }))}
      ${warn}
      <section class="card"><div class="card-b"><div class="filters">
        <label class="field"><span>Buscar</span><input type="search" value="${esc(s.q)}" data-set="pendv.q" data-live placeholder="Empresa ou descrição"></label>
      </div></div></section>
      <div class="toolbar">${V.tabs([['abertas', 'Abertas', abertas.length], ['resolvidas', 'Resolvidas', resolvidas.length]], s.tab, 'pendv.tab')}</div>
      ${V.card('', shown.length ? `<div class="table-wrap"><table class="tbl"><thead><tr><th>Empresa</th><th>Pendência</th><th>Aberta por</th><th>Quando</th><th class="actions-col"></th></tr></thead><tbody>
        ${shown.map(p => `<tr><td><b>${esc(p.client)}</b></td><td>${esc(p.text)}</td><td>${esc(P.actorName(p.by))}</td><td class="nowrap">${esc(p.at)}</td>
          <td class="actions-col"><div class="row-actions">${V.btn('Observações' + ((p.notes || []).length ? ' · ' + p.notes.length : ''), { act: 'pendNotesToggle', cls: 'sm ' + (s.open === p.id ? 'on' : 'ghost'), icon: 'message', attrs: `data-id="${p.id}"` })}${p.status !== 'resolvida'
        ? V.btn('Resolver', { act: 'pendResolve', cls: 'sm ok', icon: 'check', attrs: `data-id="${p.id}"` })
        : V.btn('Reabrir', { act: 'pendReopen', cls: 'sm ghost', icon: 'undo', attrs: `data-id="${p.id}"` })}</div></td></tr>${s.open === p.id ? notesThread(p) : ''}`).join('')}
      </tbody></table></div>` : V.empty(s.tab === 'resolvidas' ? 'Nenhuma pendência resolvida ainda.' : 'Nenhuma pendência aberta. Use "Nova pendência".', 'alert'), { cls: 'flush' })}`;
  };

  /* ---------- Ações ---------- */
  A.pendCreate = () => {
    const u = U();
    if (!canSee(u)) return P.toast('Esta central é específica da Legalização.', 'err');
    if (missing()) return P.toast('A central ainda não está ativa: falta criar a tabela no banco.', 'err');
    const compList = P.api.companies(u).filter(c => c.active !== false).sort((a, b) => a.name.localeCompare(b.name));
    const comps = compList.map(c => c.name);
    P.ui.modal({
      title: 'Nova pendência cadastral', submit: 'Registrar', wide: true,
      body: `<div class="fgrid">
        <div class="field span2"><span>Empresa</span>${P.companyPickerHtml('pend-co')}</div>
        <label class="field span3"><span>Pendência cadastral</span><textarea id="pend-tx" rows="3" maxlength="500" placeholder="O que falta regularizar nessa empresa"></textarea></label>
      </div>`,
      onSubmit: m => {
        const client = $('#pend-co', m).value.trim(), text = $('#pend-tx', m).value.trim();
        if (!comps.includes(client)) throw new Error('Escolha uma empresa do cadastro (digite e selecione na lista).');
        if (text.length < 3) throw new Error('Descreva a pendência cadastral.');
        const p = { id: P.uid('pend'), client, text, deptId: (legalDept() || {}).id, by: u.id, at: D.stamp(), status: 'aberta', history: [{ at: D.stamp(), by: u.id, action: 'Criada' }] };
        list().push(p);
        P.audit(u, 'Pendência cadastral criada', p.id, client + ' · ' + text);
        P.store.save(); P.toast('Pendência registrada.'); P.render();
      }
    });
    P.companyPicker(compList, 'pend-co');
  };
  A.pendResolve = el => {
    const u = U(), p = list().find(x => x.id === el.dataset.id);
    if (!p || !canSee(u)) return;
    if (!confirm('Marcar esta pendência como resolvida?')) return;
    p.status = 'resolvida'; p.resolvedBy = u.id; p.resolvedAt = D.stamp();
    (p.history = p.history || []).push({ at: D.stamp(), by: u.id, action: 'Resolvida' });
    syncRelacItem(p, 'concluido', u);
    P.audit(u, 'Pendência cadastral resolvida', p.id, p.client);
    P.store.save(); P.toast('Pendência marcada como resolvida.'); P.render();
  };
  A.pendNotesToggle = el => { const s = st(); s.open = s.open === el.dataset.id ? '' : el.dataset.id; P.render(); };
  A.pendNoteSend = el => {
    const u = U(), p = list().find(x => x.id === el.dataset.id);
    if (!p || !canSee(u)) return;
    const inp = $('#pend-note-' + p.id);
    const text = (inp ? inp.value : '').trim();
    if (!text) return P.toast('Escreva a observação.', 'err');
    (p.notes = p.notes || []).push({ id: P.uid('pn'), by: u.id, at: D.stamp(), text: text.slice(0, 400) });
    P.audit(u, 'Observação na pendência', p.id, p.client + ' · ' + text);
    P.store.save(); P.toast('Observação registrada.'); P.render();
    setTimeout(() => { const n = document.getElementById('pend-note-' + p.id); if (n) n.focus(); }, 0);
  };
  A.pendNoteDel = el => {
    const u = U(), p = list().find(x => x.id === el.dataset.id);
    if (!p) return;
    const n = (p.notes || []).find(x => x.id === el.dataset.nid);
    if (!n || !(n.by === u.id || P.isGlobal(u))) return P.toast('Você só exclui as próprias observações.', 'err');
    p.notes = p.notes.filter(x => x.id !== n.id);
    P.store.save(); P.render();
  };
  document.addEventListener('keydown', ev => {
    const t = ev.target;
    if (ev.key === 'Enter' && !ev.shiftKey && t && t.matches && t.matches('[id^="pend-note-"]')) { ev.preventDefault(); A.pendNoteSend({ dataset: { id: t.id.replace('pend-note-', '') } }); }
  });
  A.pendReopen = el => {
    const u = U(), p = list().find(x => x.id === el.dataset.id);
    if (!p || !canSee(u)) return;
    p.status = 'aberta'; p.resolvedBy = null; p.resolvedAt = null;
    (p.history = p.history || []).push({ at: D.stamp(), by: u.id, action: 'Reaberta' });
    syncRelacItem(p, 'andamento', u);
    P.audit(u, 'Pendência cadastral reaberta', p.id, p.client);
    P.store.save(); P.toast('Pendência reaberta.'); P.render();
  };
})(window.P);
