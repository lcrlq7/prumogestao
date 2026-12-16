/* Prumo — Subtarefas dentro de uma tarefa (tela "Minhas tarefas"/"Atividades"): um checklist do que precisa
 * ser feito para cumprir a tarefa (ex.: Admissão → coletar documentos, eSocial, exame admissional...).
 * Começa vazio; o gestor cadastra o modelo em "Modelos de subtarefas" ou adiciona item por item.
 * Marcar subtarefa é só acompanhamento — concluir a tarefa (e registrar os pontos) continua direto, com ou sem
 * marcar nada do checklist: "baixa direta" ou "baixa por partes" funcionam igual.
 */
'use strict';
(function (P) {
  const V = P.V, esc = P.esc, icon = V.icon;
  const A = P.actions;
  const db = () => P.store.db;
  const U = () => P.state.user;
  const $ = (s, r = document) => r.querySelector(s);

  const canManage = (u, deptId) => !!u && (P.isGlobal(u) || (u.role === 'manager' && u.deptId === deptId));
  const canHandle = (u, t) => !!u && !!t && canManage(u, t.deptId);
  // criar/preencher o checklist é só do gestor; marcar os itens também é de quem recebeu a tarefa
  const canCheck = (u, t) => !!u && !!t && (t.userId === u.id || canHandle(u, t));

  const api = P.api;

  // preenche o checklist uma vez, na primeira vez que a tarefa aparece na tela — se não tem nada salvo ainda.
  // Só usa o modelo que o próprio gestor cadastrou em "Modelos de subtarefas" para a atividade (outras
  // atividades já cadastradas, marcadas como subtarefas dela); sem isso, começa vazio e o gestor preenche.
  // Tarefas pendentes acompanham o modelo: se o gestor cadastrou/ampliou o modelo depois que a tarefa já
  // tinha aparecido (e ficado com a lista vazia), os itens que faltam são incluídos. Itens manuais e já
  // marcados são preservados; tarefas concluídas não mudam.
  const ensureSubtasks = t => {
    const act = t.activityId ? P.act(t.activityId) : null;
    const refs = act && Array.isArray(act.subtaskTemplate) ? act.subtaskTemplate.map(id => P.act(id)).filter(Boolean) : [];
    if (!Array.isArray(t.subtasks)) t.subtasks = [];
    else if (t.status && t.status !== 'pendente') return;
    const have = new Set(t.subtasks.map(x => x.refActivityId).filter(Boolean));
    refs.forEach(ref => { if (!have.has(ref.id)) t.subtasks.push({ id: P.uid('sb'), text: ref.name, done: false, refActivityId: ref.id }); });
  };

  const origExtra = V.taskExtra;
  V.taskExtra = (u, t) => {
    const base = origExtra ? origExtra(u, t) : '';
    ensureSubtasks(t);
    const subs = t.subtasks, handle = canHandle(u, t), check = canCheck(u, t);
    if (!subs.length && !handle) return base;
    const done = subs.filter(s => s.done).length, pct = subs.length ? Math.round(done / subs.length * 100) : 0;
    return base + `<div class="task-sub">
      ${subs.length ? `<div class="task-sub-bar" title="${done} de ${subs.length} concluída(s)"><i style="width:${pct}%"></i></div>
      <ul class="task-sub-list">${subs.map(s => `<li><label><input type="checkbox" data-act="toggleSubtask" data-id="${t.id}" data-sid="${s.id}" ${s.done ? 'checked' : ''} ${check ? '' : 'disabled'}><span class="${s.done ? 'done' : ''}">${esc(s.text)}</span></label></li>`).join('')}</ul>` : ''}
      ${handle ? V.btn('Adicionar subtarefa', { act: 'addSubtask', cls: 'sm ghost', icon: 'plus', attrs: `data-id="${t.id}"` }) : ''}
    </div>`;
  };

  // baixa direta: ao concluir e registrar a tarefa, o checklist inteiro fecha junto (sem precisar marcar item por item)
  const origCreateEntry = api.createEntry;
  api.createEntry = (u, data) => {
    const e = origCreateEntry(u, data);
    if (e.taskId) {
      const t = db().tasks.find(x => x.id === e.taskId);
      if (t) { ensureSubtasks(t); t.subtasks.forEach(s => { s.done = true; }); P.store.save(); }
    }
    return e;
  };

  A.toggleSubtask = el => {
    const t = db().tasks.find(x => x.id === el.dataset.id), u = U();
    if (!canCheck(u, t)) return;
    const s = (t.subtasks || []).find(x => x.id === el.dataset.sid); if (!s) return;
    s.done = !s.done;
    P.store.save(); P.render();
  };

  A.addSubtask = el => {
    const t = db().tasks.find(x => x.id === el.dataset.id), u = U();
    if (!canHandle(u, t)) return P.toast('Você não pode alterar esta tarefa.', 'err');
    P.ui.modal({
      title: 'Adicionar subtarefa', submit: 'Adicionar',
      body: `<p class="prose"><b>${esc(t.title)}</b></p>
        <label class="field span3"><span>O que precisa ser feito (uma por linha)</span><textarea id="st-new" rows="4" placeholder="Ex.: Conferir dados bancários do colaborador"></textarea></label>`,
      onSubmit: m => {
        const lines = $('#st-new', m).value.split('\n').map(s => s.trim()).filter(Boolean);
        if (!lines.length) throw new Error('Escreva pelo menos uma subtarefa.');
        ensureSubtasks(t);
        t.subtasks = t.subtasks.concat(lines.map(text => ({ id: P.uid('sb'), text, done: false })));
        P.store.save(); P.toast(lines.length > 1 ? 'Subtarefas adicionadas.' : 'Subtarefa adicionada.'); P.render();
      }
    });
  };

  /* ---------- Modelos de subtarefas (menu Administração) ---------- */
  P.PAGES.submodelos = ['admin', 'office', 'manager'];
  const canEditDept = (u, deptId) => P.isGlobal(u) || (u.role === 'manager' && u.deptId === deptId);
  V.submodelos = u => {
    const S = P.state, global = P.isGlobal(u);
    const deptId = global ? (S.subModDept || (api.departments(u)[0] || {}).id) : u.deptId;
    if (global) S.subModDept = deptId;
    const acts = api.activities(u, deptId, true);
    const rows = acts.map(a => `<tr><td><b>${esc(a.name)}</b></td><td class="num">${(a.subtaskTemplate || []).length}</td>
      <td class="actions-col">${V.btn('Editar modelo', { act: 'editSubtaskTemplate', cls: 'sm ghost', icon: 'edit', attrs: `data-id="${a.id}"` })}</td></tr>`).join('');
    return `${V.pageHead('Modelos de subtarefas', 'O checklist que já vem pronto quando alguém atribui uma tarefa de cada atividade. Editar aqui não muda tarefas já atribuídas.')}
      ${global ? `<div class="toolbar">${V.tabs(api.departments(u).map(d => [d.id, esc(d.name), api.activities(u, d.id, true).length]), deptId, 'subModDept')}</div>` : ''}
      ${V.card('Atividades · ' + esc((P.dept(deptId) || { name: '—' }).name), acts.length ? `<div class="table-wrap"><table class="tbl"><thead><tr><th>Atividade</th><th class="num">Itens no modelo</th><th class="actions-col">Ações</th></tr></thead><tbody>${rows}</tbody></table></div>` : V.empty('Nenhuma atividade cadastrada neste departamento.'), { cls: 'flush-b' })}`;
  };

  A.editSubtaskTemplate = el => {
    const u = U(), a = P.act(el.dataset.id);
    if (!a || !canEditDept(u, a.deptId)) return P.toast('Você não pode editar esta atividade.', 'err');
    const cur = new Set(Array.isArray(a.subtaskTemplate) ? a.subtaskTemplate : []);
    const others = api.activities(u, a.deptId, true).filter(x => x.id !== a.id).sort((x, y) => String(x.name).localeCompare(String(y.name)));
    P.ui.modal({
      title: 'Modelo de subtarefas · ' + a.name, submit: 'Salvar modelo',
      body: `<p class="fine">${icon('info')} Marque as atividades que vão aparecer como checklist dentro de "${esc(a.name)}". Elas continuam existindo normalmente — só ganham esse uso extra como subtarefa.</p>
        <div class="checklist">${others.map(o => `<label class="field check"><input type="checkbox" class="stt-chk" value="${esc(o.id)}" ${cur.has(o.id) ? 'checked' : ''}><span>${esc(o.name)}</span></label>`).join('') || '<p class="muted">Nenhuma outra atividade cadastrada neste departamento.</p>'}</div>`,
      onSubmit: () => {
        const ids = [...document.querySelectorAll('.stt-chk:checked')].map(i => i.value);
        a.subtaskTemplate = ids;
        P.audit(u, 'Modelo de subtarefas atualizado', a.id, a.name + ': ' + ids.length + ' item(ns)');
        P.store.save(); P.toast('Modelo salvo.'); P.render();
      }
    });
  };
})(window.P);
