Demos.push({
  id: 'timeout',
  n: '01',
  title: 'Timeout',
  lede: 'Não esperar para sempre por uma resposta.',
  problem: 'Um serviço demora demais para responder. Quem fez o pedido fica parado esperando e ocupa um lugar que outros pedidos precisariam.',
  solution: 'Define um prazo máximo. Passou do prazo, o cliente desiste e libera o lugar.',
  analogy: 'Você liga para alguém e o telefone toca sem parar. Depois de alguns toques você desliga, em vez de ficar na linha para sempre.',
  observe: [
    'Deixe o timeout desativado, aumente a latência e clique várias vezes. As 4 conexões ficam presas e a próxima requisição é recusada.',
    'Ative o timeout com valor menor que a latência. A barra para na marca vermelha e a conexão volta a ficar livre.',
    'Coloque o timeout maior que a latência. A resposta chega a tempo e o prazo nem é usado.',
    'Um prazo curto demais faz desistir de pedidos que iam dar certo. Ele precisa ser maior que o tempo normal de resposta.',
    'O timeout encerra a espera do cliente. Em um sistema real, isso não garante que o processamento remoto foi cancelado.',
  ],

  mount({ controls, stage, scope }) {
    const { h, slider, segmented, button, fmtS, fmtS2 } = UI;
    const POOL = 4;
    let busy = 0;
    let seq = 0;
    const running = new Set();

    const lat = slider({ label: 'Latência do servidor', min: 200, max: 10000, step: 100, value: 4000, format: fmtS });
    const tmo = slider({ label: 'Timeout do cliente', min: 500, max: 8000, step: 100, value: 2000, format: fmtS });
    const mode = segmented({
      label: 'Timeout',
      options: [{ value: 'on', label: 'Ativado' }, { value: 'off', label: 'Desativado' }],
      value: 'on',
    });
    controls.append(lat.el, mode.el, tmo.el,
      h('div', { class: 'actions' }, button('Enviar requisição', send)),
      h('small', { class: 'hint' }, 'O cliente tem ' + POOL + ' conexões. Cada requisição usa uma até terminar.'));

    const poolText = h('span', { class: 'pool-text' });
    const poolEl = h('div', { class: 'pool', 'aria-hidden': 'true' });
    const rows = h('div', { class: 'rows' });
    stage.append(
      h('div', { class: 'stage-bar' }, h('span', { class: 'ctl-label' }, 'Conexões disponíveis do cliente'), poolEl, poolText),
      rows);

    function renderPool() {
      poolEl.replaceChildren(...Array.from({ length: POOL }, (_, i) => h('i', { class: 'slot' + (i < busy ? ' busy' : '') })));
      poolText.textContent = busy + ' de ' + POOL + ' em uso';
      poolText.classList.toggle('full', busy >= POOL);
    }
    renderPool();

    function send() {
      if (busy >= POOL) {
        poolText.textContent = 'Sem conexão livre: requisição recusada';
        poolText.classList.add('full');
        scope.after(renderPool, 1400);
        return;
      }
      busy++;
      renderPool();

      const latency = lat.get();
      const limit = mode.get() === 'on' ? tmo.get() : null;
      const timedOut = limit != null && limit < latency;
      const end = timedOut ? limit : latency;
      const axis = Math.max(latency, limit || 0) * 1.08;
      const pct = (v) => (v / axis) * 100 + '%';

      const fill = h('div', { class: 'fill' });
      const clock = h('span', { class: 'clock' }, '0.00 s');
      const outcome = h('span', { class: 'outcome' }, 'aguardando…');
      const row = h('div', { class: 'trow' },
        h('div', { class: 'trow-head' }, h('b', {}, '#' + ++seq), clock, outcome),
        h('div', { class: 'track' }, fill,
          h('i', { class: 'mark server', style: { left: pct(latency) } }, h('span', {}, 'resposta ' + fmtS(latency))),
          limit != null ? h('i', { class: 'mark limit', style: { left: pct(limit) } }, h('span', {}, 'timeout ' + fmtS(limit))) : null));
      rows.prepend(row);
      while (rows.children.length > 6) rows.lastChild.remove();

      const s = { t0: performance.now(), end, axis, fill, clock };
      running.add(s);

      scope.after(() => {
        running.delete(s);
        busy--;
        renderPool();
        fill.style.transform = 'scaleX(' + end / axis + ')';
        clock.textContent = fmtS2(end);
        if (timedOut) {
          row.classList.add('fail');
          outcome.textContent = 'Timeout: o cliente desistiu e liberou a conexão';
        } else if (limit == null && latency >= 3000) {
          row.classList.add('slow');
          outcome.textContent = 'Respondeu, mas a conexão ficou presa por ' + fmtS(latency);
        } else {
          row.classList.add('ok');
          outcome.textContent = 'Respondeu dentro do prazo';
        }
      }, end);
    }

    scope.frame(() => {
      const now = performance.now();
      running.forEach((s) => {
        const e = Math.min(now - s.t0, s.end);
        s.fill.style.transform = 'scaleX(' + e / s.axis + ')';
        s.clock.textContent = fmtS2(e);
      });
    });
  },
});
