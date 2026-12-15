Demos.push({
  id: 'isolation',
  n: '06',
  title: 'Isolamento',
  lede: 'Um problema em um lugar não pode derrubar o resto.',
  problem: 'Vários serviços dividem os mesmos recursos. Se um deles trava, ele ocupa tudo e os serviços saudáveis ficam sem nada.',
  solution: 'Separa os recursos em compartimentos. O serviço com problema só esgota o compartimento dele.',
  analogy: 'Um navio com compartimentos separados. Se um enche de água, os outros continuam secos e o navio não afunda.',
  observe: [
    'Com "Compartilhado" e o Serviço A travado, as 10 vagas se enchem de pedidos do A. A taxa de sucesso do B cai, mesmo ele estando saudável.',
    'Mude para "Isolados". O A enche só as 5 vagas dele e o B continua em 100%.',
    'O isolamento não conserta o A. Ele só impede que o problema se espalhe. Os pedidos recusados do A são o preço de proteger o B.',
    'Volte o A para saudável. Com o tempo as vagas presas terminam e tudo se normaliza.',
  ],

  mount({ controls, stage, scope }) {
    const { h, slider, segmented, button } = UI;
    const SIZE = 10;
    const WINDOW_MS = 10000;
    const HEALTHY_MS = 600;
    const HUNG_MS = 8000;

    let mode = 'shared';
    let slots = [];
    let slotEls = [];
    let events = [];
    const acc = { A: 0, B: 0 };
    const total = { A: { ok: 0, bad: 0, rej: 0 }, B: { ok: 0, bad: 0, rej: 0 } };

    const iso = segmented({
      label: 'Estratégia de pool',
      options: [{ value: 'shared', label: 'Compartilhado' }, { value: 'isolated', label: 'Isolados' }],
      value: 'shared',
      onChange: (v) => { mode = v; reset(); },
    });
    const aState = segmented({ label: 'Serviço A', options: [{ value: 'ok', label: 'Saudável' }, { value: 'hung', label: 'Travado' }], value: 'ok' });
    const rate = slider({ label: 'Carga por serviço', min: 1, max: 10, value: 4, format: (v) => v + ' req/s' });
    controls.append(iso.el, aState.el, rate.el,
      h('div', { class: 'actions' }, button('Reiniciar', reset, 'ghost')),
      h('small', { class: 'hint' }, 'O pool tem ' + SIZE + ' threads. Requisição saudável leva 0,6 s. Travada, 8 s. Sem vaga, a requisição é recusada.'));

    const grid = h('div', { class: 'bulk' });
    const rowA = h('div', { class: 'svc a' });
    const rowB = h('div', { class: 'svc b' });
    stage.append(grid, h('h3', { class: 'stage-h' }, 'Resultado dos últimos 10 s'), rowA, rowB);

    function poolOf(svc) {
      if (mode === 'shared') return Array.from({ length: SIZE }, (_, i) => i);
      const half = SIZE / 2;
      return Array.from({ length: half }, (_, i) => (svc === 'A' ? i : half + i));
    }

    function buildGrid() {
      slotEls = [];
      const mk = (i) => {
        const prog = h('i', { class: 'prog' });
        const el = h('div', { class: 'tslot' }, prog, h('span', {}));
        slotEls[i] = { el, prog, label: el.lastChild };
        return el;
      };
      const group = (title, from, to) => h('div', { class: 'pgroup' }, h('p', { class: 'ctl-label' }, title),
        h('div', { class: 'pslots' }, Array.from({ length: to - from }, (_, k) => mk(from + k))));
      grid.replaceChildren(mode === 'shared'
        ? group('Pool compartilhado · ' + SIZE + ' threads', 0, SIZE)
        : h('div', { class: 'pgroups' }, group('Pool do A · ' + SIZE / 2 + ' threads', 0, SIZE / 2), group('Pool do B · ' + SIZE / 2 + ' threads', SIZE / 2, SIZE)));
    }

    function reset() {
      slots = Array.from({ length: SIZE }, () => ({ svc: null, left: 0, total: 0 }));
      events = [];
      acc.A = acc.B = 0;
      ['A', 'B'].forEach((s) => { total[s].ok = total[s].bad = total[s].rej = 0; });
      buildGrid();
      summarize();
    }

    function record(svc, kind) {
      total[svc][kind]++;
      events.push({ t: performance.now(), svc, ok: kind === 'ok' });
    }

    function spawn(svc) {
      const free = poolOf(svc).find((i) => !slots[i].svc);
      if (free === undefined) { record(svc, 'rej'); return; }
      const hung = svc === 'A' && aState.get() === 'hung';
      const dur = hung ? HUNG_MS : HEALTHY_MS * (0.8 + Math.random() * 0.4);
      slots[free] = { svc, left: dur, total: dur, hung };
    }

    scope.frame((dt) => {
      ['A', 'B'].forEach((svc) => {
        acc[svc] += rate.get() * dt;
        while (acc[svc] >= 1) { acc[svc] -= 1; spawn(svc); }
      });
      slots.forEach((s, i) => {
        if (!s.svc) return;
        s.left -= dt * 1000;
        if (s.left <= 0) { record(s.svc, s.hung ? 'bad' : 'ok'); slots[i] = { svc: null, left: 0, total: 0 }; }
      });
      slots.forEach((s, i) => {
        const e = slotEls[i];
        if (!e) return;
        e.el.dataset.svc = s.svc || '';
        e.label.textContent = s.svc || '';
        e.prog.style.transform = 'scaleX(' + (s.svc ? 1 - s.left / s.total : 0) + ')';
      });
    });

    function summarize() {
      const cutoff = performance.now() - WINDOW_MS;
      events = events.filter((e) => e.t >= cutoff);
      const line = (el, svc, name) => {
        const evs = events.filter((e) => e.svc === svc);
        const okN = evs.filter((e) => e.ok).length;
        const pct = evs.length ? Math.round((okN / evs.length) * 100) : 100;
        const t = total[svc];
        el.className = 'svc ' + svc.toLowerCase() + (pct < 60 ? ' hurt' : '');
        el.replaceChildren(
          h('span', { class: 'svc-name' }, name),
          h('span', { class: 'svc-bar' }, h('i', { style: { transform: 'scaleX(' + pct / 100 + ')' } })),
          h('span', { class: 'svc-pct' }, pct + '% ok'),
          h('span', { class: 'svc-n' }, t.ok + ' ok · ' + t.bad + ' travadas · ' + t.rej + ' recusadas'));
      };
      line(rowA, 'A', 'Serviço A');
      line(rowB, 'B', 'Serviço B');
    }

    scope.every(summarize, 250);
    reset();
  },
});
