/*
 * Prumo — Relacionamento com o Cliente (Legalização)
 *
 * Acompanhamento do onboarding e do relacionamento das empresas que entram na Consultec: um checklist
 * dos principais tópicos do onboarding, observações e marcos de retorno (30/60/90 dias). Mesmo padrão de
 * visibilidade da Central de pendências: departamento de Legalização e diretoria/gerência acompanham.
 * Todo mundo do setor vê e escreve observações; só o responsável e a direção concluem o onboarding.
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

  P.PAGES.relacionamento = ['admin', 'office', 'manager', 'employee'];

  const legalDept = () => (db().departments || []).find(d => norm(d.name).includes('legaliza'));
  const inDept = u => { const d = legalDept(); return !!u && !!d && u.deptId === d.id; };
  const canSee = u => P.isGlobal(u) || inDept(u);
  const canConclude = (u, r) => P.isGlobal(u) || (r && r.responsibleId === u.id);

  const CHECKLIST_TEMPLATE = [
    'Cadastro nos sistemas (PHD e outros)',
    'Mensagem de boas-vindas e canal de contato definido',
    'Contrato assinado',
    'Certificado digital',
    'Alvará',
    'Licença sanitária e vigilância (quando houver)',
    'Documentos da contabilidade anterior (se for transferência)',
    'Emissão de notas fiscais (quem emite e se já emitiu a primeira)'
  ];
  // itens que só algumas empresas têm: ficam fora do checklist padrão e aparecem como atalho em "Adicionar item"
  const OPTIONAL_ITEMS = ['Certidões negativas (CNDs)'];
  const STATUS_CYCLE = ['pendente', 'andamento', 'concluido', 'na'];
  const STATUS_LABEL = { pendente: 'Pendente', andamento: 'Em andamento', concluido: 'Concluído', na: 'Não se aplica' };
  const STATUS_ICON = { pendente: 'clock', andamento: 'refresh', concluido: 'check', na: 'x' };
  const SOCIO_TIPO_LABEL = { administrador: 'Sócio administrador', normal: 'Sócio' };
  const SOCIO_MAX = { administrador: 2, normal: 5 };
  /* registros antigos tinham "socios" como texto livre; migra pra lista estruturada na primeira abertura */
  const sociosOf = r => {
    if (!Array.isArray(r.socios)) {
      const legacy = typeof r.socios === 'string' ? r.socios.trim() : '';
      r.socios = legacy ? [{ id: P.uid('soc'), name: legacy, phone: '', tipo: 'normal' }] : [];
    }
    return r.socios;
  };

  P.relac = {
    canSee,
    badge: u => canSee(u) ? list().filter(r => r.status !== 'concluido' && atrasado(r)).length : 0
  };

  const list = () => (db().clientOnboarding = db().clientOnboarding || []);
  const st = () => (S().relacv = S().relacv || { tab: 'onboarding', q: '', responsavel: '', regime: '', status: '' });
  const missing = () => !!P.relacMissing;
  const companyOf = r => P.api.companies(U()).find(c => c.name === r.client);
  const atrasado = r => !!r.nextReturn && r.nextReturn < D.iso(P.today());
  const statusOf = r => r.status === 'concluido' ? 'concluido' : atrasado(r) ? 'atrasado' : 'em-dia';
  const STATUS_TXT = { 'em-dia': 'Em dia', atrasado: 'Atrasado', concluido: 'Concluído' };
  const STATUS_CLS = { 'em-dia': 'es-aprovado', atrasado: 'es-recusado', concluido: 'st-sem' };
  const progress = r => {
    const items = r.checklist || [], relevant = items.filter(i => i.status !== 'na');
    return { done: relevant.filter(i => i.status === 'concluido').length, total: relevant.length || items.length };
  };

  /* ---------- Lista ---------- */
  V.relacionamento = u => {
    if (!canSee(u)) deny('Esta página é específica do departamento de Legalização.');
    const s = st(), q = (s.q || '').toLowerCase();
    const all = list().slice().sort((a, b) => (a.nextReturn || '') < (b.nextReturn || '') ? -1 : 1);
    const filt = all.filter(r => (!q || r.client.toLowerCase().includes(q))
      && (!s.responsavel || r.responsibleId === s.responsavel)
      && (!s.regime || (companyOf(r) || {}).regime === s.regime)
      && (!s.status || statusOf(r) === s.status));
    const onboarding = filt.filter(r => r.status !== 'concluido');
    const concluidos = filt.filter(r => r.status === 'concluido');
    const shown = s.tab === 'concluidos' ? concluidos : onboarding;
    const warn = missing() ? `<div class="banner warn">${icon('alert')}<div><b>O relacionamento com o cliente ainda não está ativo.</b> Falta criar a tabela <code>client_onboarding</code> no banco (script em <code>modelos/relacionamento-cliente.sql</code>).</div></div>` : '';
    const responsaveis = [...new Map(all.map(r => [r.responsibleId, P.user(r.responsibleId)]).filter(([, x]) => x)).values()].sort((a, b) => a.name.localeCompare(b.name));
    const regFilters = Object.entries(P.REGIMES);
    const row = r => {
      const c = companyOf(r), pg = progress(r), stt = statusOf(r), resp = P.user(r.responsibleId);
      return `<tr class="${stt === 'atrasado' ? 'row-attn' : ''}">
        <td class="relac-co"><div class="relac-cell">${V.btn('Abrir', { act: 'relacOpen', cls: 'sm ghost', icon: 'eye', attrs: `data-id="${r.id}"` })}<div class="relac-name"><b>${esc(r.client)}</b>${c && c.code ? `<small class="muted"> · cód. ${esc(c.code)}</small>` : ''}</div></div></td>
        <td class="mono nowrap">${c && c.cnpj ? esc(c.cnpj) : '<span class="muted">—</span>'}</td>
        <td class="nowrap">${esc(D.fmt(r.entryDate))}</td>
        <td>${c ? V.regime(c.regime) : '<span class="muted">—</span>'}</td>
        <td>${resp ? esc(resp.name) : '<span class="muted">—</span>'}</td>
        <td class="nowrap">${pg.done}/${pg.total}</td>
        <td class="nowrap">${r.nextReturn ? esc(D.fmt(r.nextReturn)) : '<span class="muted">—</span>'}</td>
        <td><span class="badge ${STATUS_CLS[stt]}">${icon(stt === 'concluido' ? 'check' : stt === 'atrasado' ? 'alert' : 'clock')}${STATUS_TXT[stt]}</span></td>
      </tr>`;
    };
    const actions = canSee(u) ? `${V.btn('Importar planilha', { act: 'relacImport', icon: 'file', cls: 'ghost' })}${V.btn('Exportar Excel', { act: 'relacExport', icon: 'download', cls: 'ghost' })}${V.btn('Nova empresa em onboarding', { act: 'relacCreate', icon: 'plus', cls: 'primary' })}` : '';
    return `${V.pageHead('Relacionamento com o Cliente', 'Onboarding e relacionamento das empresas que entram na Consultec: checklist, observações e retornos.', actions)}
      ${warn}
      <section class="card"><div class="card-b"><div class="filters">
        <label class="field"><span>Buscar</span><input type="search" value="${esc(s.q)}" data-set="relacv.q" data-live placeholder="Empresa"></label>
        <label class="field ${s.responsavel ? 'on' : ''}"><span>Responsável</span><select data-set="relacv.responsavel"><option value="">Todos</option>${responsaveis.map(x => `<option value="${x.id}" ${s.responsavel === x.id ? 'selected' : ''}>${esc(x.name)}</option>`).join('')}</select></label>
        <label class="field ${s.regime ? 'on' : ''}"><span>Regime tributário</span><select data-set="relacv.regime"><option value="">Todos</option>${regFilters.map(([k, r]) => `<option value="${k}" ${s.regime === k ? 'selected' : ''}>${esc(r.label)}</option>`).join('')}</select></label>
        <label class="field ${s.status ? 'on' : ''}"><span>Status</span><select data-set="relacv.status"><option value="">Todos</option><option value="em-dia" ${s.status === 'em-dia' ? 'selected' : ''}>Em dia</option><option value="atrasado" ${s.status === 'atrasado' ? 'selected' : ''}>Atrasado</option><option value="concluido" ${s.status === 'concluido' ? 'selected' : ''}>Concluído</option></select></label>
      </div></div></section>
      <div class="toolbar">${V.tabs([['onboarding', 'Em onboarding', onboarding.length], ['concluidos', 'Concluídos', concluidos.length]], s.tab, 'relacv.tab')}</div>
      ${V.card('', shown.length ? `<div class="table-wrap"><table class="tbl relac-tbl"><thead><tr><th class="relac-co">Empresa</th><th>CNPJ</th><th>Entrada</th><th>Regime</th><th>Responsável</th><th>Checklist</th><th>Próximo retorno</th><th>Status</th></tr></thead><tbody>
        ${shown.map(row).join('')}
      </tbody></table></div>` : V.empty(s.tab === 'concluidos' ? 'Nenhum onboarding concluído ainda.' : 'Nenhuma empresa em onboarding. Use "Nova empresa em onboarding".', 'alert'), { cls: 'flush' })}`;
  };

  /* ---------- Criar ---------- */
  A.relacCreate = () => {
    const u = U();
    if (!canSee(u)) return P.toast('Esta página é específica da Legalização.', 'err');
    if (missing()) return P.toast('O relacionamento ainda não está ativo: falta criar a tabela no banco.', 'err');
    const compList = P.api.companies(u).filter(c => c.active !== false).sort((a, b) => a.name.localeCompare(b.name));
    const comps = compList.map(c => c.name);
    const dept = legalDept();
    const people = (db().users || []).filter(x => x.active !== false && !x.hidden).sort((a, b) => a.name.localeCompare(b.name));
    const defResp = (dept && dept.managerId) || u.id;
    P.ui.modal({
      title: 'Nova empresa em onboarding', submit: 'Criar', wide: true,
      body: `<div class="fgrid">
        <div class="field span2"><span>Empresa</span>${P.companyPickerHtml('relac-co')}</div>
        <label class="field"><span>Data de abertura da empresa</span><input type="date" id="relac-open"></label>
        <label class="field"><span>Data de entrada na Consultec</span><input type="date" id="relac-entry" value="${esc(D.iso(P.today()))}"></label>
        <label class="field"><span>Origem</span><select id="relac-origin"><option value="consultec">Aberta pela Consultec</option><option value="outro">Veio de outro escritório</option></select></label>
        <label class="field span3"><span>Responsável pelo relacionamento</span><select id="relac-resp">${people.map(x => `<option value="${esc(x.id)}" ${x.id === defResp ? 'selected' : ''}>${esc(x.name)}</option>`).join('')}</select></label>
        <label class="field span2"><span>Contato do cliente</span><input type="text" id="relac-contact" placeholder="Nome do contato"></label>
        <label class="field"><span>Canal preferido</span><select id="relac-channel"><option value="whatsapp">WhatsApp</option><option value="email">E-mail</option><option value="outro">Outro</option></select></label>
      </div>
      <p class="fine">Os sócios são cadastrados depois de criar, dentro do onboarding da empresa.</p>`,
      onSubmit: m => {
        const client = $('#relac-co', m).value.trim(), entryDate = $('#relac-entry', m).value;
        if (!comps.includes(client)) throw new Error('Escolha uma empresa do cadastro (digite e selecione na lista).');
        if (!entryDate) throw new Error('Informe a data de entrada.');
        const r = {
          id: P.uid('relac'), client, entryDate, openDate: $('#relac-open', m).value || null, by: u.id, at: D.stamp(), status: 'andamento',
          responsibleId: $('#relac-resp', m).value, origin: $('#relac-origin', m).value,
          contactName: $('#relac-contact', m).value.trim(), contactChannel: $('#relac-channel', m).value,
          socios: [],
          nextReturn: D.iso(D.add(D.parse(entryDate), 30)),
          checklist: CHECKLIST_TEMPLATE.map(text => ({ id: P.uid('rc'), text, status: 'pendente' })),
          obs: [], history: [{ at: D.stamp(), by: u.id, action: 'Criado' }]
        };
        list().push(r);
        P.audit(u, 'Onboarding de cliente criado', r.id, client);
        P.store.save(); P.toast('Empresa adicionada ao onboarding.'); P.render();
      }
    });
    P.companyPicker(compList, 'relac-co');
  };

  /* ---------- Detalhe (modal) ---------- */
  const reopenDetail = id => A.relacOpen({ dataset: { id } });
  A.relacOpen = el => {
    const r = list().find(x => x.id === el.dataset.id);
    if (!r) return;
    const u = U(), c = companyOf(r), resp = P.user(r.responsibleId), pg = progress(r), stt = statusOf(r);
    const socios = sociosOf(r);
    const nAdmin = socios.filter(s => s.tipo === 'administrador').length;
    const nNormal = socios.length - nAdmin;
    const socioFull = nAdmin >= SOCIO_MAX.administrador && nNormal >= SOCIO_MAX.normal;
    const sociosRows = socios.map(s => `<li>
      <div><b>${esc(s.name)}</b><small class="muted">${SOCIO_TIPO_LABEL[s.tipo] || 'Sócio'}${s.phone ? ' · ' + esc(s.phone) : ''}</small></div>
      ${V.ibtn('trash', 'Remover sócio', { act: 'relacSocioDel', cls: 'wr-del', attrs: `data-id="${r.id}" data-sid="${s.id}"` })}
    </li>`).join('');
    const checklistRows = (r.checklist || []).map(i => {
      const pend = i.pendId ? (db().pendencias || []).find(p => p.id === i.pendId) : null;
      const pendOpen = pend && pend.status !== 'resolvida';
      const pendNote = pend ? `<small class="muted"> · ${pendOpen ? 'pendência aberta na Central' : 'pendência resolvida na Central'}</small>` : '';
      return `<li class="st-${i.status}">
      <button type="button" class="ibtn" title="Clique para mudar o status" data-act="relacItemCycle" data-id="${r.id}" data-iid="${i.id}">${icon(STATUS_ICON[i.status])}</button>
      <div><b>${esc(i.text)}</b><small class="muted">${STATUS_LABEL[i.status]}${i.by ? ' · ' + esc(P.firstName((P.user(i.by) || {}).name || '—')) + (i.at ? ' em ' + esc(i.at) : '') : ''}</small>${pendNote}</div>
      ${pendOpen ? '' : V.ibtn('alert', 'Criar pendência na Central de pendências', { act: 'relacItemToPend', attrs: `data-id="${r.id}" data-iid="${i.id}"` })}
      ${V.ibtn('trash', 'Remover item', { act: 'relacItemDel', cls: 'wr-del', attrs: `data-id="${r.id}" data-iid="${i.id}"` })}
    </li>`;
    }).join('');
    const obsList = (r.obs || []).map(n => { const x = P.user(n.by) || { id: '?', name: 'Pessoa removida' };
      return `<li>${V.avatar(x, 'sm')}<div class="wr-c"><div class="wr-ch"><b>${esc(x.name)}</b><small class="muted">${esc(n.at)}</small>${n.by === u.id || P.isGlobal(u) ? V.ibtn('trash', 'Excluir observação', { act: 'relacObsDel', cls: 'wr-del', attrs: `data-id="${r.id}" data-nid="${n.id}"` }) : ''}</div><p>${esc(n.text).replace(/\n/g, '<br>')}</p></div></li>`; }).join('');
    P.ui.modal({
      title: r.client, wide: true, cancel: 'Fechar', submit: '',
      body: `<div class="fgrid">
        ${c ? `<p class="prose span3"><b>${esc(c.name)}</b>${c.tradeName && c.tradeName !== c.name ? ' · ' + esc(c.tradeName) : ''}${c.cnpj ? ' · ' + esc(c.cnpj) : ''}${c.since ? ' · cliente desde ' + esc(D.fmt(c.since)) : ''} · ${V.regime(c.regime)}</p>` : ''}
        <p class="prose span3">${r.openDate ? 'Aberta em <b>' + esc(D.fmt(r.openDate)) + '</b> · ' : ''}Entrada na Consultec em <b>${esc(D.fmt(r.entryDate))}</b> · Origem: ${r.origin === 'outro' ? 'veio de outro escritório' : 'aberta pela Consultec'}</p>
        <p class="prose span3">Responsável: <b>${resp ? esc(resp.name) : '—'}</b> · Contato: ${r.contactName ? esc(r.contactName) : '<span class="muted">não informado</span>'}${r.contactChannel ? ' (' + ({ whatsapp: 'WhatsApp', email: 'E-mail', outro: 'Outro' }[r.contactChannel] || r.contactChannel) + ')' : ''}</p>
        <p class="prose span3">Próximo retorno: <b>${r.nextReturn ? esc(D.fmt(r.nextReturn)) : '—'}</b> ${V.btn('Definir retorno', { act: 'relacReturnEdit', cls: 'sm ghost', icon: 'calendar', attrs: `data-id="${r.id}"` })} · Status: <span class="badge ${STATUS_CLS[stt]}">${STATUS_TXT[stt]}</span></p>
      </div>
      <h4 class="sub-h">Sócios</h4>
      <ul class="wr-list relac-socios">${sociosRows || '<li class="fine">Nenhum sócio cadastrado.</li>'}</ul>
      ${V.btn('Adicionar sócio', { act: 'relacSocioAdd', cls: 'sm ghost', icon: 'plus', attrs: `data-id="${r.id}" ${socioFull ? 'disabled title="Limite de sócios atingido (2 administradores e 5 normais)."' : ''}` })}
      <h4 class="sub-h">Checklist de onboarding · ${pg.done}/${pg.total}</h4>
      <ul class="wr-list relac-checklist">${checklistRows}</ul>
      ${V.btn('Adicionar item', { act: 'relacItemAdd', cls: 'sm ghost', icon: 'plus', attrs: `data-id="${r.id}"` })}
      <h4 class="sub-h">Observações</h4>
      <div class="wr-thread">
        ${obsList ? `<ul class="wr-list">${obsList}</ul>` : '<p class="fine">Nenhuma observação ainda.</p>'}
        <div class="wr-form"><input type="text" id="relac-obs-${esc(r.id)}" maxlength="400" placeholder="Escreva uma observação…" autocomplete="off">${V.btn('Enviar', { act: 'relacObsSend', cls: 'sm primary', icon: 'right', attrs: `data-id="${r.id}"` })}</div>
      </div>
      <footer class="relac-detail-foot">
        ${r.status !== 'concluido'
        ? (canConclude(u, r) ? V.btn('Concluir onboarding', { act: 'relacConclude', cls: 'ok', icon: 'check', attrs: `data-id="${r.id}"` }) : '<p class="fine">Só o responsável e a direção concluem o onboarding.</p>')
        : V.btn('Reabrir', { act: 'relacReopen', cls: 'ghost', icon: 'undo', attrs: `data-id="${r.id}"` })}
      </footer>
      ${(r.history || []).length ? `<details class="relac-history"><summary>Histórico de status</summary><ul class="fine">${r.history.map(h => `<li>${esc(h.at)} · ${esc(h.action)}${h.by ? ' · ' + esc((P.user(h.by) || {}).name || '—') : ''}</li>`).join('')}</ul></details>` : ''}`
    });
  };
  document.addEventListener('keydown', ev => {
    const t = ev.target;
    if (ev.key === 'Enter' && !ev.shiftKey && t && t.matches && t.matches('[id^="relac-obs-"]')) { ev.preventDefault(); A.relacObsSend({ dataset: { id: t.id.replace('relac-obs-', '') } }); }
  });

  A.relacItemCycle = el => {
    const u = U(), r = list().find(x => x.id === el.dataset.id);
    if (!r || !canSee(u)) return;
    const i = (r.checklist || []).find(x => x.id === el.dataset.iid); if (!i) return;
    i.status = STATUS_CYCLE[(STATUS_CYCLE.indexOf(i.status) + 1) % STATUS_CYCLE.length];
    i.by = u.id; i.at = D.stamp();
    P.store.save(); P.render(); reopenDetail(r.id);
  };
  A.relacSocioAdd = el => {
    const u = U(), r = list().find(x => x.id === el.dataset.id);
    if (!r || !canSee(u)) return;
    const socios = sociosOf(r);
    const nAdmin = socios.filter(s => s.tipo === 'administrador').length;
    const nNormal = socios.length - nAdmin;
    if (nAdmin >= SOCIO_MAX.administrador && nNormal >= SOCIO_MAX.normal) return P.toast('Limite de sócios atingido (2 administradores e 5 normais).', 'err');
    P.ui.modal({
      title: 'Adicionar sócio', submit: 'Adicionar',
      body: `<div class="fgrid">
        <label class="field span2"><span>Nome</span><input type="text" id="relac-socio-nome" maxlength="120"></label>
        <label class="field"><span>Telefone</span><input type="tel" id="relac-socio-tel" maxlength="20" placeholder="(00) 00000-0000"></label>
        <label class="field span3"><span>Tipo de sócio</span><select id="relac-socio-tipo">
          <option value="normal" ${nNormal >= SOCIO_MAX.normal ? 'disabled' : ''}>Sócio${nNormal >= SOCIO_MAX.normal ? ' (limite atingido)' : ''}</option>
          <option value="administrador" ${nAdmin >= SOCIO_MAX.administrador ? 'disabled' : ''}>Sócio administrador${nAdmin >= SOCIO_MAX.administrador ? ' (limite atingido)' : ''}</option>
        </select></label>
      </div>`,
      onSubmit: m => {
        const name = $('#relac-socio-nome', m).value.trim();
        if (!name) throw new Error('Informe o nome do sócio.');
        const tipo = $('#relac-socio-tipo', m).value, phone = $('#relac-socio-tel', m).value.trim();
        const cur = sociosOf(r), curAdmin = cur.filter(s => s.tipo === 'administrador').length, curNormal = cur.length - curAdmin;
        if (tipo === 'administrador' && curAdmin >= SOCIO_MAX.administrador) throw new Error('Máximo de 2 sócios administradores.');
        if (tipo !== 'administrador' && curNormal >= SOCIO_MAX.normal) throw new Error('Máximo de 5 sócios normais.');
        r.socios = cur.concat([{ id: P.uid('soc'), name, phone, tipo }]);
        P.store.save(); P.render(); reopenDetail(r.id);
        return false;
      }
    });
  };
  A.relacSocioDel = el => {
    const u = U(), r = list().find(x => x.id === el.dataset.id);
    if (!r || !canSee(u)) return;
    r.socios = sociosOf(r).filter(s => s.id !== el.dataset.sid);
    P.store.save(); P.render(); reopenDetail(r.id);
  };
  A.relacItemAdd = el => {
    const u = U(), r = list().find(x => x.id === el.dataset.id);
    if (!r || !canSee(u)) return;
    P.ui.modal({
      title: 'Adicionar item ao checklist', submit: 'Adicionar',
      body: `<label class="field span3"><span>O que precisa ser feito (uma por linha)</span><textarea id="relac-item-tx" rows="3" placeholder="Ex.: Enviar contrato social atualizado"></textarea></label>
        ${(() => { const has = new Set((r.checklist || []).map(i => norm(i.text))), opt = OPTIONAL_ITEMS.filter(t => !has.has(norm(t)));
          return opt.length ? `<div class="relac-opt"><small class="muted">Itens opcionais:</small>${opt.map(t => V.btn('+ ' + t, { act: 'relacItemOpt', cls: 'sm ghost', attrs: `data-text="${esc(t)}"` })).join('')}</div>` : ''; })()}`,
      onSubmit: m => {
        const lines = $('#relac-item-tx', m).value.split('\n').map(s => s.trim()).filter(Boolean);
        if (!lines.length) throw new Error('Escreva pelo menos um item.');
        r.checklist = (r.checklist || []).concat(lines.map(text => ({ id: P.uid('rc'), text, status: 'pendente' })));
        P.store.save(); P.render(); reopenDetail(r.id);
        return false;
      }
    });
  };
  // atalho de item opcional: coloca o texto no campo (sem repetir)
  A.relacItemOpt = el => {
    const ta = $('#relac-item-tx'); if (!ta) return;
    const t = el.dataset.text, lines = ta.value.split('\n').map(s => s.trim()).filter(Boolean);
    if (!lines.includes(t)) ta.value = lines.concat(t).join('\n');
    el.disabled = true; ta.focus();
  };
  A.relacItemDel = el => {
    const u = U(), r = list().find(x => x.id === el.dataset.id);
    if (!r || !canSee(u)) return;
    r.checklist = (r.checklist || []).filter(x => x.id !== el.dataset.iid);
    P.store.save(); P.render(); reopenDetail(r.id);
  };
  A.relacReturnEdit = el => {
    const u = U(), r = list().find(x => x.id === el.dataset.id);
    if (!r || !canSee(u)) return;
    const base = D.parse(r.entryDate);
    P.ui.modal({
      title: 'Definir próximo retorno', submit: 'Salvar',
      body: `<div class="fgrid">
        <label class="field span3"><span>Rever em</span><input type="date" id="relac-ret" value="${esc(r.nextReturn || '')}"></label>
        <div class="field span3"><span>Marcos a partir da entrada (${esc(D.fmt(r.entryDate))})</span><div class="btn-row">
          ${[30, 60, 90].map(n => V.btn(n + ' dias', { cls: 'sm ghost', attrs: `type="button" data-days="${n}"` })).join('')}
        </div></div>
      </div>`,
      onSubmit: m => {
        r.nextReturn = $('#relac-ret', m).value || null;
        P.store.save(); P.toast('Retorno atualizado.'); P.render(); reopenDetail(r.id);
        return false;
      }
    });
    document.querySelectorAll('[data-days]').forEach(b => b.addEventListener('click', () => {
      $('#relac-ret').value = D.iso(D.add(base, Number(b.dataset.days)));
    }));
  };
  A.relacObsSend = el => {
    const u = U(), r = list().find(x => x.id === el.dataset.id);
    if (!r || !canSee(u)) return;
    const inp = $('#relac-obs-' + r.id);
    const text = (inp ? inp.value : '').trim();
    if (!text) return P.toast('Escreva a observação.', 'err');
    (r.obs = r.obs || []).push({ id: P.uid('ro'), by: u.id, at: D.stamp(), text: text.slice(0, 400) });
    P.audit(u, 'Observação no relacionamento com o cliente', r.id, r.client + ' · ' + text);
    P.store.save(); P.render(); reopenDetail(r.id);
  };
  A.relacObsDel = el => {
    const u = U(), r = list().find(x => x.id === el.dataset.id);
    if (!r) return;
    const n = (r.obs || []).find(x => x.id === el.dataset.nid);
    if (!n || !(n.by === u.id || P.isGlobal(u))) return P.toast('Você só exclui as próprias observações.', 'err');
    r.obs = r.obs.filter(x => x.id !== n.id);
    P.store.save(); reopenDetail(r.id);
  };
  A.relacConclude = el => {
    const u = U(), r = list().find(x => x.id === el.dataset.id);
    if (!r || !canConclude(u, r)) return P.toast('Só o responsável e a direção concluem o onboarding.', 'err');
    if (!confirm('Concluir o onboarding desta empresa?')) return;
    r.status = 'concluido'; r.concludedBy = u.id; r.concludedAt = D.stamp();
    (r.history = r.history || []).push({ at: D.stamp(), by: u.id, action: 'Concluído' });
    P.audit(u, 'Onboarding de cliente concluído', r.id, r.client);
    P.store.save(); P.toast('Onboarding concluído.'); P.render(); P.ui.closeModal();
  };
  A.relacReopen = el => {
    const u = U(), r = list().find(x => x.id === el.dataset.id);
    if (!r || !canConclude(u, r)) return;
    r.status = 'andamento'; r.concludedBy = null; r.concludedAt = null;
    (r.history = r.history || []).push({ at: D.stamp(), by: u.id, action: 'Reaberto' });
    P.audit(u, 'Onboarding de cliente reaberto', r.id, r.client);
    P.store.save(); P.toast('Onboarding reaberto.'); P.render(); reopenDetail(r.id);
  };

  /* ---------- Criar pendência a partir de um item do checklist ---------- */
  A.relacItemToPend = el => {
    const u = U(), r = list().find(x => x.id === el.dataset.id);
    if (!r || !canSee(u)) return;
    const i = (r.checklist || []).find(x => x.id === el.dataset.iid); if (!i) return;
    if (!P.pend) return P.toast('A Central de pendências não está disponível.', 'err');
    if (P.pendMissing) return P.toast('A Central de pendências ainda não está ativa: falta criar a tabela no banco.', 'err');
    P.ui.modal({
      title: 'Criar pendência na Central de pendências', submit: 'Registrar',
      body: `<p class="prose">Empresa: <b>${esc(r.client)}</b></p>
        <label class="field span3"><span>Pendência cadastral</span><textarea id="relac-pend-tx" rows="3" maxlength="500">${esc(i.text)}</textarea></label>`,
      onSubmit: m => {
        const text = $('#relac-pend-tx', m).value.trim();
        if (text.length < 3) throw new Error('Descreva a pendência cadastral.');
        const dept = legalDept();
        const p = { id: P.uid('pend'), client: r.client, text, deptId: dept ? dept.id : null, by: u.id, at: D.stamp(), status: 'aberta', history: [{ at: D.stamp(), by: u.id, action: 'Criada' }], relacId: r.id, relacItemId: i.id };
        (db().pendencias = db().pendencias || []).push(p);
        i.pendId = p.id;
        P.audit(u, 'Pendência cadastral criada a partir do onboarding', p.id, r.client + ' · ' + text);
        P.store.save(); P.toast('Pendência registrada na Central de pendências.'); P.render(); reopenDetail(r.id);
        return false;
      }
    });
  };

  /* ---------- Exportar em Excel ---------- */
  A.relacExport = () => {
    const u = U();
    if (!canSee(u)) return;
    const rows = list().slice().sort((a, b) => a.client.localeCompare(b.client)).map(r => {
      const c = companyOf(r), pg = progress(r), resp = P.user(r.responsibleId);
      return {
        'Empresa': r.client, 'Código': (c && c.code) || '', 'CNPJ': (c && c.cnpj) || '',
        'Data de entrada': D.fmt(r.entryDate), 'Regime tributário': c ? (P.REGIMES[c.regime] || {}).label || '' : '',
        'Responsável': resp ? resp.name : '', 'Checklist': progress(r).done + '/' + pg.total,
        'Próximo retorno': r.nextReturn ? D.fmt(r.nextReturn) : '', 'Status': STATUS_TXT[statusOf(r)]
      };
    });
    if (!rows.length) return P.toast('Não há empresas para exportar.', 'err');
    P.ui.xlsx([['Relacionamento', rows]], 'relacionamento-cliente');
  };

  /* ---------- Importar planilha ---------- */
  const normc = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
  const parseImpDate = s => {
    s = String(s || '').trim(); if (!s) return null;
    let m = s.match(/^(\d{4})-(\d{2})-(\d{2})/); if (m) return m[0].slice(0, 10);
    m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/);
    if (m) return m[3] + '-' + m[2].padStart(2, '0') + '-' + m[1].padStart(2, '0');
    return null;
  };
  /* colunas da planilha de controle que a Legalização já usa: Empresa, Código PHD, Data de entrada,
     Regime, Última atualização, Próxima ação, Prazo, Status (só informativo) e Observações novas */
  const mapRelacImportRows = table => {
    let h = table.findIndex(r => r.some(c => normc(c).includes('empresa')));
    let idx = { empresa: 0, codigo: -1, entrada: -1, regime: -1, atualizacao: -1, proxima: -1, prazo: -1, obsNovas: -1 };
    if (h >= 0) {
      const hdr = table[h].map(normc);
      const find = test => { const i = hdr.findIndex(test); return i; };
      idx = {
        empresa: find(c => c.includes('empresa')),
        codigo: find(c => c.includes('codigo')),
        entrada: find(c => c.includes('entrada')),
        regime: find(c => c.includes('regime')),
        atualizacao: find(c => c.includes('atualiza')),
        proxima: find(c => c.includes('proxim')),
        prazo: find(c => c.includes('prazo')),
        obsNovas: find(c => c.includes('observa'))
      };
    } else h = -1;
    const get = (row, key) => idx[key] >= 0 ? String(row[idx[key]] == null ? '' : row[idx[key]]).trim() : '';
    const rows = [];
    for (let i = h + 1; i < table.length; i++) {
      const row = table[i] || [];
      const empresa = get(row, 'empresa'), codigo = get(row, 'codigo');
      if (!empresa && !codigo) continue;
      rows.push({
        row: i + 1, empresa, codigo, entrada: get(row, 'entrada'), regime: get(row, 'regime'),
        atualizacao: get(row, 'atualizacao'), proxima: get(row, 'proxima'), prazo: get(row, 'prazo'), obsNovas: get(row, 'obsNovas')
      });
    }
    return rows;
  };
  const planRelacImport = rows => {
    const u = U(), compList = P.api.companies(u), dept = legalDept();
    return rows.map(r => {
      const company = (r.codigo && compList.find(c => String(c.code || '') === r.codigo))
        || compList.find(c => normc(c.name) === normc(r.empresa))
        || compList.find(c => normc(c.name).includes(normc(r.empresa)));
      const entryDate = parseImpDate(r.entrada) || D.iso(P.today());
      const nextReturn = parseImpDate(r.prazo);
      const responsibleId = (dept && dept.managerId) || u.id;
      if (!company) return { ...r, status: 'erro', detail: 'Empresa não encontrada no cadastro (confira o código do PHD ou o nome).' };
      if (list().some(x => x.client === company.name && x.status !== 'concluido')) return { ...r, status: 'igual', detail: 'Já está em onboarding.', company };
      return { ...r, status: 'nova', detail: 'Pronta para importar.', company, entryDate, nextReturn, responsibleId };
    });
  };
  A.relacImportTemplate = () => {
    const rows = [
      { 'Empresa': 'Imagina Toys', 'Código PHD': '00657', 'Data de entrada': '11/11/2026', 'Regime': 'Simples', 'Última atualização': 'Alvará em emissão, CNDs passadas para a Ana Clara', 'Próxima ação': 'Marco de 30 dias', 'Prazo': '11/12/2026', 'Status': 'Em dia', 'Observações novas': '' },
      { 'Empresa': '', 'Código PHD': '', 'Data de entrada': '', 'Regime': '', 'Última atualização': '', 'Próxima ação': '', 'Prazo': '', 'Status': '', 'Observações novas': '' }
    ];
    P.ui.xlsx([['Onboarding', rows]], 'modelo-relacionamento-cliente');
  };
  A.relacImport = () => {
    const u = U();
    if (!canSee(u)) return P.toast('Esta página é específica da Legalização.', 'err');
    if (missing()) return P.toast('O relacionamento ainda não está ativo: falta criar a tabela no banco.', 'err');
    A._relacImp = null;
    P.ui.modal({
      title: 'Importar empresas em onboarding', wide: true, submit: 'Importar',
      body: `<p class="prose">Envie uma planilha (.xlsx ou .csv) com as colunas <b>Empresa</b> (ou <b>Código PHD</b>), <b>Data de entrada</b>, <b>Regime</b>, <b>Última atualização</b>, <b>Próxima ação</b> e <b>Prazo</b>. A coluna <b>Status</b> é só informativa (calculamos automaticamente pelo prazo). Cabeçalho na linha 1, empresas a partir da linha 2.</p>
        <div class="btn-row">${V.btn('Baixar planilha modelo', { act: 'relacImportTemplate', icon: 'download', cls: 'ghost' })}</div>
        <label class="drop" for="relac-imp-file">${icon('file')}<span><b>Escolher planilha</b><small>.xlsx, .xls ou .csv</small></span><input type="file" id="relac-imp-file" accept=".xlsx,.xls,.csv" hidden></label>
        <div id="relac-imp-preview"></div>`,
      onSubmit: () => {
        const imp = A._relacImp;
        if (!imp) throw new Error('Escolha a planilha para ver a prévia antes de importar.');
        const novas = imp.filter(r => r.status === 'nova');
        if (!novas.length) throw new Error('Nada a importar: confira as linhas com erro ou já existentes na prévia.');
        novas.forEach(r => {
          const notes = [r.atualizacao, r.proxima ? 'Próxima ação: ' + r.proxima : ''].filter(Boolean).join(' · ');
          const rec = {
            id: P.uid('relac'), client: r.company.name, entryDate: r.entryDate, openDate: null,
            by: u.id, at: D.stamp(), status: 'andamento', responsibleId: r.responsibleId, origin: 'consultec',
            contactName: '', contactChannel: 'whatsapp', socios: [],
            nextReturn: r.nextReturn || D.iso(D.add(D.parse(r.entryDate), 30)),
            checklist: CHECKLIST_TEMPLATE.map(text => ({ id: P.uid('rc'), text, status: 'pendente' })),
            obs: notes ? [{ id: P.uid('ro'), by: u.id, at: D.stamp(), text: notes.slice(0, 400) }] : [],
            history: [{ at: D.stamp(), by: u.id, action: 'Importado' }]
          };
          list().push(rec);
        });
        A._relacImp = null;
        P.audit(u, 'Empresas importadas para o relacionamento com o cliente', '', novas.length + ' empresa(s)');
        P.store.save(); P.toast(novas.length + ' empresa(s) importada(s).'); P.render();
      }
    });
  };
  A.relacImportFile = async file => {
    const box = $('#relac-imp-preview'); if (!box) return;
    box.innerHTML = `<p class="fine rec-loading">${icon('clock')}Lendo ${esc(file.name)}…</p>`;
    try {
      const table = await P.actions._readSheet(file);
      const rows = mapRelacImportRows(table);
      if (!rows.length) throw new Error('Não encontrei linhas preenchidas. Use cabeçalho na linha 1 e empresas a partir da linha 2.');
      const plan = planRelacImport(rows);
      A._relacImp = plan;
      const tag = { nova: ['es-aprovado', 'Incluir'], igual: ['st-sem', 'Já em onboarding'], erro: ['es-recusado', 'Erro'] };
      box.innerHTML = `<div class="table-wrap" data-st="max-height:320px;overflow:auto"><table class="tbl compact"><thead><tr><th>Linha</th><th>Empresa</th><th>Resultado</th><th>Detalhe</th></tr></thead><tbody>
        ${plan.map(r => `<tr><td class="num">${r.row}</td><td>${esc(r.empresa)}</td><td><span class="badge ${tag[r.status][0]}">${tag[r.status][1]}</span></td><td>${esc(r.detail)}</td></tr>`).join('')}
        </tbody></table></div>`;
    } catch (e) {
      A._relacImp = null;
      box.innerHTML = `<div class="banner crit sm">${icon('alert')}<div>${esc(e.message)}</div></div>`;
    }
  };
  document.addEventListener('change', ev => {
    const t = ev.target;
    if (t.id === 'relac-imp-file' && t.files && t.files[0]) A.relacImportFile(t.files[0]);
  });

  /* ---------- Sino: avisa o responsável quando o retorno vence ---------- */
  const remind = () => {
    const u = U(); if (!u || !P.notify || missing()) return;
    if (!canSee(u)) return;
    let seen; try { seen = JSON.parse(localStorage.getItem('prumo.relac.' + u.id) || '{}'); } catch (e) { seen = {}; }
    let n = 0;
    // diretoria e gerência acompanham todos os atrasados; o responsável vê só os seus
    const relevant = P.isGlobal(u) ? list().filter(r => r.status !== 'concluido' && atrasado(r)) : list().filter(r => r.status !== 'concluido' && r.responsibleId === u.id && atrasado(r));
    relevant.forEach(r => {
      const key = r.id + ':' + r.nextReturn;
      if (seen[key]) return;
      seen[key] = 1; n++;
      P.notify([u.id], { type: 'relacionamento', icon: 'alert', link: 'relacionamento', title: 'Retorno vencido: ' + r.client, text: 'O retorno marcado para ' + D.fmt(r.nextReturn) + ' já passou. Dê uma olhada no onboarding dessa empresa.' });
    });
    if (n) { try { localStorage.setItem('prumo.relac.' + u.id, JSON.stringify(seen)); } catch (e) { } P.store.save(); }
  };
  setTimeout(remind, 7000); setInterval(remind, 60 * 60e3);
})(window.P);
