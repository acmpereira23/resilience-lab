Demos.push({
  id: 'fallback',
  n: '04',
  title: 'Fallback',
  lede: 'Ter um plano B quando algo falha.',
  problem: 'Uma parte pequena do sistema sai do ar. Sem plano B, o usuário vê um erro na página inteira, mesmo que o resto funcione.',
  solution: 'Mostra uma alternativa: o último valor conhecido, uma lista padrão ou simplesmente esconde aquela parte. A página continua de pé.',
  analogy: 'O GPS perde o sinal. Em vez de desligar, ele mostra a última posição conhecida até o sinal voltar.',
  observe: [
    'Desative o fallback, derrube qualquer serviço e clique em "Carregar página". A página inteira dá erro por causa de um item secundário.',
    'Ative o fallback e derrube o preço. Aparece o último preço conhecido, marcado como "em cache" e com a idade do dado.',
    'Derrube as recomendações: entra uma lista padrão no lugar.',
    'Derrube as avaliações: a seção some. Aqui o melhor plano B é não mostrar nada.',
    'O cache é mantido em memória apenas enquanto esta demonstração está aberta. Trocar de laboratório ou recarregar a página apaga esses dados.',
  ],

  mount({ controls, stage, scope }) {
    const { h, segmented, button, log } = UI;
    const RECS = ['Teclado mecânico', 'Mouse sem fio', 'Hub USB-C', 'Webcam Full HD', 'Headset', 'Suporte de notebook', 'Monitor 27"', 'Mousepad XL'];
    const DEFAULT_RECS = ['Mouse sem fio', 'Hub USB-C', 'Headset'];
    const cache = { price: null, recs: null };
    let loadSeq = 0;

    const up = (label) => segmented({ label, options: [{ value: 'up', label: 'Online' }, { value: 'down', label: 'Fora' }], value: 'up' });
    const deps = { price: up('Serviço de preço'), recs: up('Serviço de recomendações'), reviews: up('Serviço de avaliações') };
    const fb = segmented({ label: 'Fallback', options: [{ value: 'on', label: 'Ativado' }, { value: 'off', label: 'Desativado' }], value: 'on' });
    controls.append(fb.el, deps.price.el, deps.recs.el, deps.reviews.el,
      h('div', { class: 'actions' }, button('Carregar página', load)));

    const page = h('div', { class: 'shop' });
    const events = log();
    stage.append(page, h('h3', { class: 'stage-h' }, 'O que aconteceu em cada serviço'), events.el);

    const brl = (v) => 'R$ ' + v.toFixed(2).replace('.', ',');
    const age = (at) => 'há ' + Math.max(1, Math.round((Date.now() - at) / 1000)) + ' s';
    const badge = (cls, text) => h('span', { class: 'src ' + cls }, text);

    function resolve(key, label, live, fallback) {
      if (deps[key].get() === 'up') {
        const value = live();
        if (key in cache) cache[key] = { value, at: Date.now() };
        events.add('ok', label + ': serviço respondeu');
        return { src: 'live', value };
      }
      if (fb.get() === 'off') {
        events.add('bad', label + ': falhou e não há fallback, o erro sobe para a página');
        throw new Error(label);
      }
      const r = fallback();
      events.add('warn', label + ': serviço fora, ' + r.note);
      return r;
    }

    async function load() {
      const mine = ++loadSeq;
      page.className = 'shop loading';
      page.replaceChildren(h('p', { class: 'skeleton' }, 'Montando a página…'));
      await scope.sleep(450);
      if (mine !== loadSeq) return;

      const out = {};
      let failed = null;
      const attempt = (key, fn) => { try { out[key] = fn(); } catch (e) { failed = failed || e.message; } };

      attempt('price', () => resolve('price', 'Preço', () => +(79 + Math.random() * 30).toFixed(2), () => (cache.price
        ? { src: 'cache', value: cache.price.value, at: cache.price.at, note: 'usando o último preço em cache (' + age(cache.price.at) + ')' }
        : { src: 'none', note: 'sem cache, mostrando "Consulte o preço"' })));
      attempt('recs', () => resolve('recs', 'Recomendações', () => [...RECS].sort(() => Math.random() - 0.5).slice(0, 3), () => (cache.recs
        ? { src: 'cache', value: cache.recs.value, at: cache.recs.at, note: 'usando recomendações em cache (' + age(cache.recs.at) + ')' }
        : { src: 'default', value: DEFAULT_RECS, note: 'usando a lista padrão de mais vendidos' })));
      attempt('reviews', () => resolve('reviews', 'Avaliações', () => ({ stars: (4.1 + Math.random() * 0.8).toFixed(1), count: 90 + Math.floor(Math.random() * 80) }), () => ({ src: 'hidden', note: 'seção ocultada' })));

      if (failed) {
        page.className = 'shop error';
        page.replaceChildren(
          h('b', { class: 'err-code' }, 'Erro 500'),
          h('p', {}, 'A página inteira falhou porque o serviço de ' + failed.toLowerCase() + ' está fora.'),
          h('p', { class: 'hint' }, 'Um dado secundário derrubou tudo. Ative o fallback e carregue de novo.'));
        return;
      }

      page.className = 'shop';
      const p = out.price;
      const priceText = p.src === 'none' ? 'Consulte o preço' : brl(p.value);
      const priceTag = p.src === 'cache' ? badge('cache', 'em cache · ' + age(p.at)) : p.src === 'none' ? badge('none', 'indisponível') : badge('live', 'ao vivo');

      const r = out.recs;
      const recTag = r.src === 'cache' ? badge('cache', 'em cache · ' + age(r.at)) : r.src === 'default' ? badge('default', 'lista padrão') : badge('live', 'ao vivo');

      const rv = out.reviews;
      page.replaceChildren(
        h('div', { class: 'shop-top' },
          h('div', {}, h('p', { class: 'ctl-label' }, 'Loja Aurora'), h('h2', {}, 'Notebook Aurora 14')),
          h('div', { class: 'shop-price' }, h('strong', {}, priceText), priceTag)),
        h('div', { class: 'shop-sec' },
          h('div', { class: 'shop-sec-head' }, h('h4', {}, 'Quem viu também gostou'), recTag),
          h('ul', {}, r.value.map((n) => h('li', {}, n)))),
        rv.src === 'hidden'
          ? h('p', { class: 'shop-hidden' }, 'A seção de avaliações foi ocultada porque o serviço está fora.')
          : h('div', { class: 'shop-sec' },
            h('div', { class: 'shop-sec-head' }, h('h4', {}, 'Avaliações'), badge('live', 'ao vivo')),
            h('p', { class: 'stars' }, '★ ' + rv.value.stars, h('span', {}, ' · ' + rv.value.count + ' avaliações'))));
    }

    load();
  },
});
