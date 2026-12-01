/*
 * Prumo — Aviso de aniversário de empresa (tempo de casa), só para a diretoria.
 *
 * Ao entrar (ou reabrir o site com a sessão já logada), se algum colaborador ativo completa hoje
 * um número redondo de anos de empresa (1, 2, 3... todo ano, com base em "Data de contratação"),
 * mostra um aviso cheio de confete que não dá pra fechar nos primeiros 15 segundos — pra garantir
 * que a diretoria não deixe passar em branco. Aparece uma vez por dia (por diretor, neste navegador).
 */
'use strict';
(function (P) {
  const D = P.date, esc = P.esc;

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

  const origOnLogin = P.fx.onLogin;
  P.fx.onLogin = (user, boot) => {
    origOnLogin(user, boot);
    const u = P.user(user.id);
    if (!u || u.role !== 'admin') return;
    const iso = D.iso(P.today()), key = 'prumo.tempoempresa.' + u.id + '.' + iso;
    if (P.ui.ls.get(key) === '1') return;
    const list = todayAnniversaries();
    if (!list.length) return;
    P.ui.ls.set(key, '1');
    setTimeout(() => showOverlay(list), boot ? 900 : 1200);
  };
})(window.P);
