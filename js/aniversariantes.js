/*
 * Prumo — Aniversariantes do mês (data de nascimento, não confundir com tempo de empresa).
 * Mostra no Dashboard, pra todo mundo, quem faz aniversário no mês corrente, ordenado por dia.
 * Usa o mesmo padrão do js/novidades.js: embrulha V.dashboard para acrescentar um cartão no topo.
 */
'use strict';
(function (P) {
  const D = P.date, esc = P.esc, V = P.V;

  const monthBirthdays = () => {
    const t = P.today(), month = t.getMonth();
    return (P.store.db.users || [])
      .filter(x => x.birthdate && x.active !== false && !x.hidden)
      .map(x => { const b = D.parse(x.birthdate); return { x, day: b.getDate(), month: b.getMonth() }; })
      .filter(r => r.month === month)
      .sort((a, b) => a.day - b.day);
  };

  const origDash = V.dashboard;
  V.dashboard = u => {
    const html = origDash(u);
    const list = monthBirthdays();
    if (!list.length) return html;
    const today = P.today().getDate();
    const body = `<ul class="bday-list">${list.map(r => `<li class="bday-item${r.day === today ? ' bday-today' : ''}">${V.avatar(r.x)}<div><b>${esc(r.x.name)}</b><small class="muted">${String(r.day).padStart(2, '0')}/${String(r.month + 1).padStart(2, '0')}${r.day === today ? ' · hoje! 🎂' : ''}</small></div></li>`).join('')}</ul>`;
    const card = V.card('Aniversariantes do mês', body, { cls: 'flush-b' });
    return card + html;
  };
})(window.P);
