Demos.push({
  id: 'backpressure',
  n: '05',
  title: 'Backpressure',
  lede: 'Quem manda mais rápido do que o outro aguenta precisa ir mais devagar.',
  problem: 'Alguém envia pedidos mais rápido do que o outro lado consegue atender. A fila só cresce, tudo fica cada vez mais lento e, no fim, a memória acaba.',
  solution: 'Ou o lado lento avisa "mais devagar" e quem envia reduz o ritmo, ou a fila ganha um limite e o que passar dele é descartado.',
  analogy: 'A torneira está mais aberta do que o ralo da pia aguenta. Ou você fecha um pouco a torneira, ou a água transborda.',
  observe: [
    'Em "Sem limite", o produtor manda 30 itens por segundo e o consumidor atende 15. A fila e a espera crescem sem parar.',
    'Em "Descartar novos" ou "Descartar antigos", a fila para no limite e o contador de descartados sobe. A espera fica estável, mas há perda de itens.',
    'Em "Backpressure", nada é descartado. O produtor passa a mandar só o que o consumidor consegue atender.',
    'Aumente o consumidor acima do produtor. A fila esvazia e todas as estratégias ficam iguais.',
    'Mudar a estratégia ou a capacidade reinicia o experimento: fila, contadores e gráfico são zerados. As taxas de produtor e consumidor podem ser ajustadas durante a execução.',
  ],

  mount({ controls, stage, scope }) {
    const { h, slider, segmented, button, fmtS } = UI;
    const HISTORY = 120; // amostras de 250 ms = 30 s

    const prod = slider({ label: 'Produtor', min: 1, max: 60, value: 30, format: (v) => v + ' itens/s' });
    const cons = slider({ label: 'Consumidor', min: 1, max: 60, value: 15, format: (v) => v + ' itens/s' });
    const cap = slider({ label: 'Capacidade do buffer', min: 5, max: 50, value: 20, format: (v) => v + ' itens', onInput: () => reset() });
    const strat = segmented({
      label: 'Estratégia',
      options: [
        { value: 'unbounded', label: 'Sem limite' },
        { value: 'dropnew', label: 'Descartar novos' },
        { value: 'dropold', label: 'Descartar antigos' },
        { value: 'backpressure', label: 'Backpressure' },
      ],
      value: 'unbounded',
      onChange: () => reset(),
    });
    controls.append(prod.el, cons.el, strat.el, cap.el, h('div', { class: 'actions' }, button('Reiniciar', reset, 'ghost')),
      h('small', { class: 'hint' }, 'Alterar a estratégia ou a capacidade reinicia a fila, as métricas e o gráfico.'));

    const cellsEl = h('div', { class: 'qcells', 'aria-hidden': 'true' });
    const overflow = h('span', { class: 'q-over' });
    const status = h('p', { class: 'summary' });
    const metrics = h('dl', { class: 'metrics' });
    const canvas = h('canvas', { class: 'chart', height: '150', role: 'img', 'aria-label': 'Tamanho da fila nos últimos 30 segundos' });
    stage.append(
      h('div', { class: 'q-head' }, h('span', { class: 'ctl-label' }, 'Fila entre produtor e consumidor'), overflow),
      cellsEl, status, metrics,
      h('h3', { class: 'stage-h' }, 'Tamanho da fila nos últimos 30 s'),
      canvas);

    let queue, simT, prodCredit, consCredit, produced, processed, dropped, wait, blocked, rate, lastProduced, hist, cells;
    function reset() {
      queue = []; simT = 0; prodCredit = 0; consCredit = 0;
      produced = 0; processed = 0; dropped = 0; wait = 0; blocked = false;
      rate = 0; lastProduced = 0; hist = [];
      buildCells();
      draw();
      chart();
    }

    const VISIBLE_UNBOUNDED = 60;
    function buildCells() {
      const n = strat.get() === 'unbounded' ? VISIBLE_UNBOUNDED : cap.get();
      cells = Array.from({ length: n }, () => h('i', { class: 'qc' }));
      cellsEl.replaceChildren(...cells);
    }

    scope.frame((dt) => {
      simT += dt;
      const mode = strat.get();
      const limit = cap.get();

      prodCredit += prod.get() * dt;
      blocked = false;
      while (prodCredit >= 1) {
        prodCredit -= 1;
        if (mode === 'backpressure' && queue.length >= limit) { prodCredit = 0; blocked = true; break; }
        produced++;
        if (mode === 'dropnew' && queue.length >= limit) { dropped++; continue; }
        if (mode === 'dropold' && queue.length >= limit) { queue.shift(); dropped++; }
        queue.push(simT);
      }

      consCredit += cons.get() * dt;
      while (consCredit >= 1) {
        if (!queue.length) { consCredit = 0; break; }
        consCredit -= 1;
        const w = simT - queue.shift();
        wait = wait * 0.9 + w * 0.1;
        processed++;
      }
    });

    function draw() {
      const mode = strat.get();
      const limit = cap.get();
      const q = queue.length;

      cells.forEach((c, i) => c.classList.toggle('on', i < q));
      cellsEl.classList.toggle('full', mode !== 'unbounded' && q >= limit);
      overflow.textContent = mode === 'unbounded' && q > VISIBLE_UNBOUNDED ? '+' + (q - VISIBLE_UNBOUNDED) + ' itens em memória' : '';

      const newItemWait = q / cons.get();
      status.textContent = mode === 'backpressure' && (blocked || q >= limit)
        ? 'Buffer cheio: o produtor está pausado esperando o consumidor.'
        : mode === 'unbounded' && prod.get() > cons.get()
          ? 'A fila cresce sem controle. Um item novo espera ' + fmtS(newItemWait * 1000) + ' para ser atendido.'
          : mode !== 'unbounded' && q >= limit && prod.get() > cons.get()
            ? 'Buffer cheio: itens estão sendo descartados.'
            : 'O consumidor dá conta do ritmo.';

      metrics.replaceChildren(...[
        ['Na fila', q],
        ['Processados', processed],
        ['Descartados', dropped],
        ['Espera de um item novo', fmtS(newItemWait * 1000)],
        ['Produtor efetivo', rate + ' itens/s'],
      ].flatMap(([k, v]) => [h('dt', {}, k), h('dd', {}, String(v))]));
    }

    function sample() {
      hist.push(queue.length);
      if (hist.length > HISTORY) hist.shift();
      chart();
    }

    function chart() {
      const dpr = window.devicePixelRatio || 1;
      const w = canvas.clientWidth;
      const hgt = 150;
      if (!w) return;
      if (canvas.width !== Math.round(w * dpr)) { canvas.width = Math.round(w * dpr); canvas.height = hgt * dpr; }
      const g = canvas.getContext('2d');
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      g.clearRect(0, 0, w, hgt);
      const bounded = strat.get() !== 'unbounded';
      const limit = cap.get();
      const top = bounded ? limit * 1.2 : Math.max(20, Math.max(...hist, 0) * 1.1);
      const x = (i) => (i / (HISTORY - 1)) * w;
      const y = (v) => hgt - 6 - (v / top) * (hgt - 14);

      g.strokeStyle = '#cfc6b3';
      g.lineWidth = 1;
      g.beginPath(); g.moveTo(0, hgt - 5.5); g.lineTo(w, hgt - 5.5); g.stroke();

      if (bounded) {
        g.setLineDash([5, 4]);
        g.strokeStyle = '#b3402a';
        g.beginPath(); g.moveTo(0, y(limit)); g.lineTo(w, y(limit)); g.stroke();
        g.setLineDash([]);
        g.fillStyle = '#b3402a';
        g.font = '11px "Instrument Sans", sans-serif';
        g.fillText('capacidade', 6, y(limit) - 5);
      }
      if (hist.length > 1) {
        const off = HISTORY - hist.length;
        g.strokeStyle = '#27345a';
        g.lineWidth = 2;
        g.beginPath();
        hist.forEach((v, i) => (i ? g.lineTo(x(i + off), y(v)) : g.moveTo(x(i + off), y(v))));
        g.stroke();
      }
    }

    scope.every(draw, 150);
    scope.every(sample, 250);
    scope.every(() => { rate = produced - lastProduced; lastProduced = produced; }, 1000);
    window.addEventListener('resize', chart);
    const stop = () => window.removeEventListener('resize', chart);
    window.addEventListener('hashchange', stop, { once: true });
    reset();
  },
});
