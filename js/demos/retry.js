Demos.push({
  id: 'retry',
  n: '02',
  title: 'Retry',
  lede: 'Se deu errado, tente de novo, mas sem atropelar.',
  problem: 'Muitas falhas são passageiras, como uma oscilação na rede. Uma segunda tentativa funcionaria, mas sem ela o usuário vê um erro à toa.',
  solution: 'Tenta de novo algumas vezes, esperando um pouco mais a cada vez. Um sorteio no tempo de espera (jitter) evita que todos voltem juntos.',
  analogy: 'Você liga para um amigo e dá ocupado. Espera um pouco e tenta de novo. Se 100 pessoas ligarem no mesmo segundo, vai dar ocupado para todas outra vez.',
  observe: [
    'Em "Uma chamada", blocos vermelhos são tentativas que falharam, o verde é o sucesso e os listrados são a espera entre elas.',
    'No modo Exponencial, a espera dobra a cada falha: damos mais tempo para o serviço se recuperar.',
    'Em "Tempestade", 12 clientes falham juntos e voltam juntos. Com espera fixa ou exponencial, as tentativas chegam em picos que podem derrubar o servidor de novo.',
    'Escolha Exp. + jitter e rode a tempestade outra vez. As tentativas se espalham no tempo e o pico diminui.',
  ],

  mount({ controls, stage, scope }) {
    const { h, slider, segmented, button, fmtS2 } = UI;
    const ATTEMPT = 300; // duração simulada de cada tentativa (ms)
    const PX = 0.1; // pixels por ms na linha do tempo
    const DOWN = 2000; // duração da queda na tempestade (ms)
    const BUCKET = 200;
    const NB = 40;

    const failRate = slider({ label: 'Taxa de falha do servidor', min: 0, max: 100, step: 5, value: 70, format: (v) => v + '%', hint: 'Vale para "Uma chamada". Na tempestade o servidor fica fora por 2 s.' });
    const max = slider({ label: 'Máximo de tentativas', min: 1, max: 8, value: 5 });
    const strat = segmented({
      label: 'Espera entre tentativas',
      options: [{ value: 'fixed', label: 'Fixa' }, { value: 'exp', label: 'Exponencial' }, { value: 'jitter', label: 'Exp. + jitter' }],
      value: 'exp',
    });
    const base = slider({ label: 'Espera base', min: 100, max: 1500, step: 50, value: 400, format: (v) => v + ' ms' });

    const callBtn = button('Chamar serviço', singleCall);
    const stormBtn = button('Tempestade: 12 clientes', storm, 'ghost');
    controls.append(failRate.el, max.el, strat.el, base.el, h('div', { class: 'actions' }, callBtn, stormBtn));

    const timeline = h('div', { class: 'tl' });
    const summary = h('p', { class: 'summary' }, 'Clique em "Chamar serviço".');
    const hist = h('div', { class: 'hist', 'aria-hidden': 'true' });
    const histAxis = h('div', { class: 'hist-axis' });
    const histSummary = h('p', { class: 'summary' }, 'Clique em "Tempestade" para ver quando os 12 clientes batem no servidor.');
    stage.append(
      h('h3', { class: 'stage-h' }, 'Uma chamada'),
      timeline, summary,
      h('h3', { class: 'stage-h' }, 'Tempestade: requisições por ' + BUCKET + ' ms'),
      hist,
      histAxis,
      h('p', { class: 'hint' }, 'O servidor volta em 2 s. Cada coluna representa 200 ms; o eixo se amplia para incluir tentativas tardias.'),
      histSummary);

    const snapshot = () => ({ max: max.get(), strat: strat.get(), base: base.get() });

    function delayFor(cfg, failures) {
      if (cfg.strat === 'fixed') return cfg.base;
      const exp = Math.min(cfg.base * 2 ** (failures - 1), 8000);
      return cfg.strat === 'exp' ? exp : Math.random() * exp;
    }

    async function runRetry(cfg, serverOk, hooks) {
      for (let n = 1; n <= cfg.max; n++) {
        hooks.start(n);
        await scope.sleep(ATTEMPT);
        const ok = serverOk();
        hooks.end(n, ok);
        if (ok) return { ok: true, attempts: n };
        if (n === cfg.max) break;
        const d = delayFor(cfg, n);
        hooks.wait(n, d);
        await scope.sleep(d);
      }
      return { ok: false, attempts: cfg.max };
    }

    function seg(cls, ms, label) {
      const el = h('div', { class: 'seg-t ' + cls }, h('span', {}, label));
      el.style.width = '0px';
      el.style.transition = 'width ' + ms + 'ms linear';
      timeline.append(el);
      requestAnimationFrame(() => requestAnimationFrame(() => { el.style.width = ms * PX + 'px'; }));
      return el;
    }

    let calling = false;
    async function singleCall() {
      if (calling) return;
      calling = true;
      callBtn.disabled = true;
      timeline.replaceChildren();
      summary.textContent = 'Chamando…';
      const cfg = snapshot();
      const p = failRate.get() / 100;
      const t0 = performance.now();
      let cur = null;
      const res = await runRetry(cfg, () => Math.random() >= p, {
        start: (n) => { cur = seg('try', ATTEMPT, String(n)); },
        end: (n, ok) => cur.classList.add(ok ? 'ok' : 'bad'),
        wait: (n, d) => seg('wait', d, d >= 600 ? Math.round(d) + ' ms' : ''),
      });
      const total = performance.now() - t0;
      summary.textContent = res.ok
        ? 'Sucesso na tentativa ' + res.attempts + ' após ' + fmtS2(total) + '.'
        : 'Desistiu após ' + res.attempts + ' tentativas (' + fmtS2(total) + '). O erro chega ao usuário.';
      calling = false;
      callBtn.disabled = false;
    }

    function renderHist(buckets) {
      hist.style.gridTemplateColumns = 'repeat(' + buckets.length + ', minmax(0, 1fr))';
      hist.style.gap = buckets.length > 80 ? '0px' : '2px';
      const duration = buckets.length * BUCKET;
      histAxis.replaceChildren(...Array.from({ length: 5 }, (_, i) => h('span', {}, fmtS2(duration * i / 4))));
      const top = Math.max(12, ...buckets.map((b) => b.ok + b.bad));
      hist.replaceChildren(...buckets.map((b, i) => {
        const col = h('div', { class: 'hcol' + (i * BUCKET < DOWN ? ' down' : '') });
        col.append(h('div', { class: 'hb ok', style: { height: (b.ok / top) * 100 + '%' } }));
        col.append(h('div', { class: 'hb bad', style: { height: (b.bad / top) * 100 + '%' } }));
        return col;
      }));
    }

    let storming = false;
    async function storm() {
      if (storming) return;
      storming = true;
      stormBtn.disabled = true;
      const cfg = snapshot();
      const buckets = Array.from({ length: NB }, () => ({ ok: 0, bad: 0 }));
      renderHist(buckets);
      histSummary.textContent = 'Em andamento…';
      const t0 = performance.now();
      const up = () => performance.now() - t0 >= DOWN;
      const bucketNow = () => {
        const idx = Math.floor((performance.now() - t0) / BUCKET);
        while (buckets.length <= idx) buckets.push({ ok: 0, bad: 0 });
        return idx;
      };

      const clients = Array.from({ length: 12 }, async () => {
        let idx = 0;
        const r = await runRetry(cfg, up, {
          start: () => { idx = bucketNow(); },
          end: (n, ok) => { buckets[idx][ok ? 'ok' : 'bad']++; renderHist(buckets); },
          wait: () => {},
        });
        return r;
      });
      const results = await Promise.all(clients);
      const peak = Math.max(...buckets.map((b) => b.ok + b.bad));
      const total = buckets.reduce((s, b) => s + b.ok + b.bad, 0);
      const okCount = results.filter((r) => r.ok).length;
      histSummary.textContent = okCount + ' de 12 clientes conseguiram. Pico de ' + peak + ' requisições em ' + BUCKET + ' ms, ' + total + ' no total.';
      storming = false;
      stormBtn.disabled = false;
    }

    renderHist(Array.from({ length: NB }, () => ({ ok: 0, bad: 0 })));
  },
});
