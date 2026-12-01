/*
 * Prumo — Aniversário de empresa (tempo de casa).
 *
 * Ao entrar (ou reabrir o site com a sessão já logada), se algum colaborador ativo completa hoje
 * um ano de empresa (1, 2, 3... todo ano, com base em "Data de contratação"):
 *   1. publica automaticamente no Mural de reconhecimentos, pra todo mundo ver, curtir e comentar
 *      (uma vez só por pessoa/ano, não importa quem logou primeiro: o id do post é sempre o mesmo);
 *   2. além disso, pra diretoria especificamente, mostra um aviso cheio de confete que não dá pra
 *      fechar nos primeiros 15 segundos — pra garantir que não passe em branco. Esse aviso aparece
 *      uma vez por dia por diretor, neste navegador.
 */
'use strict';
(function (P) {
  const D = P.date, esc = P.esc;
  const db = () => P.store.db;

  const todayAnniversaries = () => {
    const t = P.today();
    return (P.store.db.users || [])
      .filter(x => x.hiredAt && x.active !== false && !x.hidden)
      .map(x => { const h = D.parse(x.hiredAt); return { x, years: t.getFullYear() - h.getFullYear(), h }; })
      .filter(r => r.years >= 1 && r.h.getMonth() === t.getMonth() && r.h.getDate() === t.getDate())
      .sort((a, b) => b.years - a.years);
  };

  function showOverlay(list) {
    if (document.getElementById('tempo-empresa-ov')) return;
    const box = document.createElement('div');
    box.id = 'tempo-empresa-ov';
    box.className = 'tempoempresa-ov';
    box.innerHTML = `<div class="tempoempresa-card" role="dialog" aria-modal="true" aria-label="Aniversário de empresa">
      <div class="tempoempresa-emoji">🎉</div>
      <h2>${list.length > 1 ? 'Aniversários de empresa hoje!' : 'Aniversário de empresa hoje!'}</h2>
      <ul class="tempoempresa-list">${list.map(r => `<li><b>${esc(r.x.name)}</b> completa <b>${r.years}</b> ano${r.years > 1 ? 's' : ''} de empresa hoje.</li>`).join('')}</ul>
      <p class="tempoempresa-hint">Não deixe passar em branco — um parabéns rápido faz diferença.</p>
      <button type="button" id="tempo-empresa-close" class="btn primary" disabled>Fechar (15)</button>
    </div>`;
    document.body.appendChild(box);
    const btn = box.querySelector('#tempo-empresa-close');
    let left = 15;
    const tick = () => {
      left--;
      if (left <= 0) { btn.disabled = false; btn.textContent = 'Fechar'; }
      else { btn.textContent = 'Fechar (' + left + ')'; setTimeout(tick, 1000); }
    };
    setTimeout(tick, 1000);
    btn.addEventListener('click', () => box.remove());
    if (P.fx) { P.fx.confetti(); setTimeout(() => P.fx.confetti(), 5000); setTimeout(() => P.fx.confetti(), 10000); }
  }

  // Mensagem especial: marco redondo (5, 10, 15, 20...) ganha um texto mais festivo que o ano comum.
  const msgFor = r => {
    const nome = P.firstName(r.x.name), anos = r.years;
    if (anos % 5 === 0) return `🏆✨ ${anos} ANOS DE CONSULTEC! ✨🏆 Hoje é um daqueles dias que merecem ser celebrados de verdade: ${nome} completa ${anos} anos de empresa! Foram anos de dedicação, confiança e muita história construída juntos. Parabéns, ${nome}, e muito obrigado por tanto tempo de parceria! 🎉🥳`;
    return `🎉 Hoje é um dia especial no Prumo! ${nome} completa ${anos} ano${anos > 1 ? 's' : ''} de empresa. Ao longo desse tempo, foram muitas entregas, aprendizados e parcerias construídas dia após dia. Obrigado por fazer parte dessa caminhada — que venham muitos anos mais! 👏`;
  };

  // Publica no mural (uma vez por pessoa/ano): id fixo evita duplicar mesmo se mais de um diretor
  // logar no mesmo dia, antes de sincronizar. Grava em nome de quem logou (a diretoria), porque o
  // banco exige um autor válido; a tela sempre mostra "Consultec" como quem reconheceu (ver views2.js).
  function postToMural(list, u) {
    const recs = db().recognitions = db().recognitions || [];
    let added = false;
    list.forEach(r => {
      const id = 'tempoempresa-' + r.x.id + '-' + r.years;
      if (recs.some(x => x.id === id)) return;
      recs.push({
        id, userId: r.x.id, deptId: r.x.deptId, by: u.id, at: D.stamp(), date: D.iso(P.today()),
        category: 'tempoempresa', text: msgFor(r),
        visible: true, shared: true, wall: 'all', source: 'tempoempresa'
      });
      added = true;
    });
    if (added) P.store.save();
  }

  const origOnLogin = P.fx.onLogin;
  P.fx.onLogin = (user, boot) => {
    origOnLogin(user, boot);
    const u = P.user(user.id);
    if (!u || u.role !== 'admin') return;
    const list = todayAnniversaries();
    if (!list.length) return;
    postToMural(list, u);
    const iso = D.iso(P.today()), key = 'prumo.tempoempresa.' + u.id + '.' + iso;
    if (P.ui.ls.get(key) === '1') return;
    P.ui.ls.set(key, '1');
    setTimeout(() => showOverlay(list), boot ? 900 : 1200);
  };
})(window.P);
