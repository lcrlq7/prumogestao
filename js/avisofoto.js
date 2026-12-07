/* Prumo — aviso para pedir foto de perfil: aparece pra quem ainda não tem foto, a cada login,
 * e não pode ser fechado nos primeiros 10 segundos (dá tempo de ler antes de poder dispensar). */
'use strict';
(function (P) {
  const V = P.V, A = P.actions, icon = V.icon;
  const SEC = 10;

  function showPhotoNag() {
    if (document.getElementById('pf-nag')) return;
    const el = document.createElement('div');
    el.className = 'pf-nag'; el.id = 'pf-nag';
    el.setAttribute('role', 'alertdialog'); el.setAttribute('aria-modal', 'true'); el.setAttribute('aria-labelledby', 'pfn-h');
    el.innerHTML = `<div class="pf-nag-card">
      <span class="pf-nag-ic">${icon('image')}</span>
      <h2 id="pfn-h">Coloque sua foto de perfil</h2>
      <p>Ajuda todo mundo a reconhecer quem é quem no Prumo. Leva menos de 1 minuto.</p>
      <div class="pf-nag-btns">
        <button type="button" class="btn primary" data-act="pfNagGo">${icon('edit')}<span>Adicionar foto agora</span></button>
        <button type="button" class="btn ghost" id="pf-nag-x" data-act="pfNagClose" disabled>Fechar (${SEC})</button>
      </div>
    </div>`;
    document.body.appendChild(el);
    let left = SEC;
    const btn = el.querySelector('#pf-nag-x');
    const tick = setInterval(() => {
      if (!btn.isConnected) { clearInterval(tick); return; }
      left--;
      if (left <= 0) { clearInterval(tick); btn.disabled = false; btn.textContent = 'Fechar'; }
      else btn.textContent = `Fechar (${left})`;
    }, 1000);
  }
  function closePhotoNag() { const el = document.getElementById('pf-nag'); if (el) el.remove(); }
  A.pfNagClose = () => closePhotoNag();
  A.pfNagGo = () => { closePhotoNag(); P.go('configuracoes'); };

  const origOnLogin = P.fx.onLogin;
  P.fx.onLogin = (user, boot) => {
    origOnLogin(user, boot);
    const u = P.user(user.id);
    if (u && !u.photo) setTimeout(() => { if (P.state.user && P.state.user.id === u.id) showPhotoNag(); }, boot ? 3400 : 2800);
  };
})(window.P);
