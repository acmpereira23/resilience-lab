Demos.push({
  id: 'circuit-breaker',
  n: '03',
  title: 'Circuit Breaker',
  lede: 'Parar de bater numa porta que está trancada.',
  problem: 'Um serviço quebrou. Continuar chamando só deixa tudo mais lento, porque cada chamada espera para falhar, e ainda atrapalha a recuperação dele.',
  solution: 'Depois de várias falhas, o disjuntor abre e as chamadas são recusadas na hora. Passado um tempo, ele testa uma chamada. Se funcionou, volta ao normal.',
  analogy: 'O disjuntor da sua casa desarma quando há um curto, para proteger a instalação. Depois você liga de novo para testar se resolveu.',
  observe: [
    'Ligue o tráfego automático e troque a dependência para "Falhando". Os quadrados ficam vermelhos e, depois de algumas falhas, o disjuntor abre e eles passam a ficar cinzas: recusados na hora.',
    'Compare as duas médias: recusas imediatas reduzem o tempo percebido pelo cliente, mas não a latência das chamadas ao serviço. Isso não significa que a dependência se recuperou.',
    'Com o disjuntor aberto, volte a dependência para "Saudável". Ele só volta ao normal quando o tempo acaba e a chamada de teste (borda tracejada) dá certo.',
    'Se o teste falhar, ele abre de novo e a contagem recomeça.',
  ],

  mount({ controls, stage, scope }) {
    const { h, slider, segmented, button, log } = UI;
    const WINDOW = 10;
    const FAIL_MS = 1500;
    const OK_MS = 150;

    let state = 'closed';
    let win = [];
    let probing = false;
    let openTimer = null;
    let openStart = 0;
    let openMs = 0;
    let seq = 0;
    let generation = 0;
    const stats = { sent: 0, passed: 0, rejected: 0, done: 0, latSum: 0 };

    const health = segmented({ label: 'Dependência', options: [{ value: 'up', label: 'Saudável' }, { value: 'down', label: 'Falhando' }], value: 'up' });
    const enabled = segmented({
      label: 'Circuit breaker',
      options: [{ value: 'on', label: 'Ativado' }, { value: 'off', label: 'Desativado' }],
      value: 'on',
      onChange: () => reset(),
    });
    const thr = slider({ label: 'Abre com falhas na janela de ' + WINDOW, min: 2, max: 10, value: 5, format: (v) => v + ' falhas' });
    const openFor = slider({ label: 'Tempo aberto', min: 1, max: 10, value: 4, format: (v) => v + ' s' });
    const auto = segmented({ label: 'Tráfego automático', options: [{ value: 'off', label: 'Desligado' }, { value: 'on', label: '2 req/s' }], value: 'off' });
    controls.append(health.el, enabled.el, thr.el, openFor.el, auto.el,
      h('div', { class: 'actions' }, button('Enviar requisição', send), button('Zerar', reset, 'ghost')),
      h('small', { class: 'hint' }, 'As médias consideram chamadas concluídas; recusas têm tempo simulado de 0 ms. Alterar a ativação reinicia o experimento.'));

    const NODES = [
      ['closed', 'Fechado', 'As chamadas passam e as falhas são contadas.'],
      ['open', 'Aberto', 'As chamadas são recusadas na hora, sem tocar no serviço.'],
      ['half', 'Semi-aberto', 'Uma única sonda testa se o serviço voltou.'],
    ];
    const nodeEls = {};
    const diagram = h('div', { class: 'cb-diagram' });
    NODES.forEach(([id, name, text], i) => {
      nodeEls[id] = h('div', { class: 'cb-node', 'data-s': id }, h('b', {}, name), h('p', {}, text));
      diagram.append(nodeEls[id]);
      if (i < NODES.length - 1) diagram.append(h('span', { class: 'cb-arrow', 'aria-hidden': 'true' }, '→'));
    });
    const countdown = h('div', { class: 'countdown' }, h('i', {}));
    const winEl = h('div', { class: 'win' });
    const strip = h('div', { class: 'strip' });
    const metrics = h('dl', { class: 'metrics' });
    const events = log();
    stage.append(
      diagram,
      h('div', { class: 'cb-row' }, h('span', { class: 'ctl-label' }, 'Tempo até a sonda'), countdown),
      h('div', { class: 'cb-row' }, h('span', { class: 'ctl-label' }, 'Janela das últimas ' + WINDOW + ' chamadas'), winEl),
      h('div', { class: 'cb-row' }, h('span', { class: 'ctl-label' }, 'Requisições'), strip,
        h('p', { class: 'legend' }, h('span', { class: 'lg ok' }, 'sucesso'), h('span', { class: 'lg bad' }, 'falha'), h('span', { class: 'lg rej' }, 'recusada pelo breaker'), h('span', { class: 'lg probe' }, 'sonda'))),
      metrics,
      h('h3', { class: 'stage-h' }, 'Eventos'),
      events.el);

    function resetBreaker() {
      generation++;
      if (openTimer != null) scope.cancel(openTimer);
      openTimer = null;
      state = 'closed';
      win = [];
      probing = false;
    }

    function reset() {
      resetBreaker();
      stats.sent = stats.passed = stats.rejected = stats.done = stats.latSum = 0;
      strip.replaceChildren();
      events.clear();
      render();
    }

    function toOpen(why) {
      state = 'open';
      openMs = openFor.get() * 1000;
      openStart = performance.now();
      events.add('bad', why + ': breaker ABRIU por ' + openFor.get() + ' s');
      openTimer = scope.after(() => {
        state = 'half';
        probing = false;
        events.add('warn', 'Tempo esgotado: SEMI-ABERTO, próxima chamada será a sonda');
        render();
      }, openMs);
      render();
    }

    function toClosed() {
      state = 'closed';
      win = [];
      events.add('ok', 'Sonda deu certo: breaker FECHOU');
      render();
    }

    function send() {
      const currentGeneration = generation;
      stats.sent++;
      seq++;
      const cell = h('i', { class: 'cell pending', title: '#' + seq });
      strip.append(cell);
      while (strip.children.length > 40) strip.firstChild.remove();

      const on = enabled.get() === 'on';
      let isProbe = false;
      if (on && state === 'open') return reject(cell);
      if (on && state === 'half') {
        if (probing) return reject(cell);
        probing = true;
        isProbe = true;
        cell.classList.add('probe');
        events.add('warn', 'Sonda enviada ao serviço');
      }

      stats.passed++;
      const ok = health.get() === 'up';
      const dur = ok ? OK_MS : FAIL_MS;
      scope.after(() => {
        if (currentGeneration !== generation) return;
        cell.classList.remove('pending');
        cell.classList.add(ok ? 'ok' : 'bad');
        stats.latSum += dur;
        stats.done++;
        if (on && enabled.get() === 'on') {
          if (isProbe) {
            probing = false;
            if (state === 'half') { if (ok) toClosed(); else toOpen('Sonda falhou'); }
          } else if (state === 'closed') {
            win.push(!ok);
            if (win.length > WINDOW) win.shift();
            if (win.filter(Boolean).length >= thr.get()) toOpen('Limiar de falhas atingido');
          }
        }
        render();
      }, dur);
      render();
    }

    function reject(cell) {
      cell.classList.remove('pending');
      cell.classList.add('rej');
      stats.rejected++;
      render();
    }

    function render() {
      const on = enabled.get() === 'on';
      Object.entries(nodeEls).forEach(([id, el]) => {
        el.classList.toggle('active', on && state === id);
        el.classList.toggle('dim', !on);
      });
      winEl.replaceChildren(...Array.from({ length: WINDOW }, (_, i) => {
        const v = win[i];
        return h('i', { class: 'pip' + (v === undefined ? '' : v ? ' bad' : ' ok') });
      }));
      const answered = stats.rejected + stats.done;
      const clientAvg = answered ? Math.round(stats.latSum / answered) + ' ms' : '—';
      const serviceAvg = stats.done ? Math.round(stats.latSum / stats.done) + ' ms' : '—';
      metrics.replaceChildren(
        ...[['Enviadas', stats.sent], ['Chegaram ao serviço', stats.passed], ['Recusadas na hora', stats.rejected], ['Latência média no serviço', serviceAvg], ['Tempo médio do cliente (inclui recusas)', clientAvg]]
          .flatMap(([k, v]) => [h('dt', {}, k), h('dd', {}, String(v))]));
    }

    scope.every(() => { if (auto.get() === 'on') send(); }, 500);
    scope.frame(() => {
      const bar = countdown.firstChild;
      if (enabled.get() === 'on' && state === 'open') {
        const left = Math.max(0, 1 - (performance.now() - openStart) / openMs);
        bar.style.transform = 'scaleX(' + left + ')';
      } else {
        bar.style.transform = 'scaleX(0)';
      }
    });
    render();
  },
});
