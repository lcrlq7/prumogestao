/*
 * Prumo — Aviso com a mascote
 *
 * Botão em Comunicação para chamar a atenção de uma pessoa específica ou de todo mundo: quem recebe,
 * se estiver com o Prumo aberto, vê a tela sacudir e a capivara entrar acenando com um balão; clicar nela
 * (ou no balão) abre a conversa com quem avisou. Se a pessoa não estiver online, o aviso fica pendente e
 * aparece na próxima vez que ela abrir o Prumo.
 */
'use strict';
(function (P) {
  const D = P.date, esc = P.esc, V = P.V, icon = V.icon, A = P.actions;
  const db = () => P.store.db;
  const S = () => P.state;
  const U = () => S().user;
  const dmId = (a, b) => 'dm:' + [a, b].sort().join('|');

  const list = () => (db().mascoteAvisos = db().mascoteAvisos || []);
  const missing = () => !!P.mascoteMissing;
  const active = () => db().users.filter(x => x.active !== false && !x.hidden);
  const canBroadcast = u => !!u && (P.isGlobal(u) || u.role === 'manager');
  const seenBy = (a, userId) => (a.seenBy || []).includes(userId);
  const pendingFor = u => list().filter(a => a.from !== u.id && (a.to === 'all' || a.to === u.id) && !seenBy(a, u.id));

  /* ---------- Botão em Comunicação ---------- */
  const prev = V.comunicacao;
  V.comunicacao = function (u) {
    let html = prev.apply(this, arguments);
    html = html.replace(/(<div class="chat-side-h">[\s\S]*?)(<button type="button" class="ibtn" data-act="chatNewDm")/,
      '$1' + V.ibtn('bell', 'Enviar aviso', { act: 'mascoteSend' }) + '$2');
    return html;
  };

  A.mascoteSend = () => {
    const u = U();
    if (missing()) return P.toast('O aviso ainda não está ativo: falta criar a tabela no banco.', 'err');
    const people = active().filter(x => x.id !== u.id).sort((a, b) => a.name.localeCompare(b.name));
    if (!people.length) return P.toast('Não há outras pessoas ativas no sistema.', 'err');
    const opts = (canBroadcast(u) ? '<option value="all">Todo mundo</option>' : '') +
      people.map(x => `<option value="${esc(x.id)}">${esc(x.name)}</option>`).join('');
    P.ui.modal({
      title: 'Enviar aviso', submit: 'Avisar',
      body: `<div class="fgrid">
        <label class="field span3"><span>Para</span><select id="masc-to">${opts}</select></label>
        <label class="field span3"><span>Mensagem</span><textarea id="masc-tx" rows="3" maxlength="200" placeholder="O que você quer avisar"></textarea></label>
      </div>`,
      onSubmit: m => {
        const to = m.querySelector('#masc-to').value, text = m.querySelector('#masc-tx').value.trim();
        if (to === 'all' && !canBroadcast(u)) throw new Error('Só gestores e diretoria avisam todo mundo.');
        if (text.length < 2) throw new Error('Escreva o aviso.');
        const rec = { id: P.uid('masc'), from: u.id, to, text, ts: Date.now(), seenBy: [] };
        list().push(rec);
        P.store.save(); P.toast('Aviso enviado.'); P.render();
      }
    });
  };

  /* ---------- Entrega ao vivo (sacode a tela de quem recebe) ---------- */
  const shownIds = new Set();
  let busy = false;
  function check() {
    const u = U();
    if (!u || busy) return;
    const pend = pendingFor(u).filter(a => !shownIds.has(a.id)).sort((a, b) => a.ts - b.ts);
    if (!pend.length) return;
    const a = pend[0];
    shownIds.add(a.id);
    (a.seenBy = a.seenBy || []).push(u.id);
    P.store.save();
    busy = true;
    showMascote(a, () => { busy = false; check(); });
  }

  function showMascote(a, done) {
    const from = P.user(a.from) || { name: 'Alguém' };
    const screen = document.createElement('div');
    screen.className = 'masc-ov';
    screen.innerHTML = `<img class="masc-img" src="img/mascote.png" alt="Mascote do Prumo">
      <div class="masc-balloon"><b>${esc(P.firstName(from.name))}</b> te chamou<span class="fine">${esc(a.text)}</span><small class="fine">Clique para abrir a conversa</small></div>`;
    document.body.appendChild(screen);
    document.body.classList.add('masc-shake');
    requestAnimationFrame(() => screen.classList.add('play'));
    const open = () => {
      if (a.to !== 'all') { S().chat = S().chat || { conv: null, q: '', drafts: {} }; S().chat.conv = dmId(a.from, U().id); P.go('comunicacao'); }
      close();
    };
    const close = () => {
      screen.remove(); document.body.classList.remove('masc-shake');
      document.removeEventListener('keydown', onKey);
      done();
    };
    const onKey = ev => { if (ev.key === 'Escape') close(); };
    document.addEventListener('keydown', onKey);
    screen.addEventListener('click', open);
    setTimeout(close, 9000);
  }

  window.addEventListener('prumo:remote', check);
  setInterval(check, 6000);
  setTimeout(check, 2500);
})(window.P);
