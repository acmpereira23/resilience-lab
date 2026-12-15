/* Navegação por hash e montagem de cada laboratório. */
(function () {
  const { h } = UI;
  const nav = document.getElementById('nav');
  const main = document.getElementById('main');
  let scope = null;

  Demos.forEach((d) => {
    nav.append(h('a', { href: '#' + d.id, 'data-id': d.id },
      h('span', { class: 'nav-n' }, d.n),
      h('span', { class: 'nav-t' }, d.title)));
  });

  function show() {
    const id = location.hash.slice(1) || Demos[0].id;
    const demo = Demos.find((d) => d.id === id) || Demos[0];

    if (scope) scope.dispose();
    scope = UI.scope();

    nav.querySelectorAll('a').forEach((a) => {
      if (a.dataset.id === demo.id) a.setAttribute('aria-current', 'page');
      else a.removeAttribute('aria-current');
    });

    const controls = h('div', { class: 'controls' });
    const stage = h('div', { class: 'stage' });

    main.replaceChildren(
      h('header', { class: 'head' },
        h('span', { class: 'big-n', 'aria-hidden': 'true' }, demo.n),
        h('h1', {}, demo.title),
        h('p', { class: 'lede' }, demo.lede)),
      h('section', { class: 'plain', 'aria-label': 'Explicação simples' },
        h('div', {}, h('h2', {}, 'O problema'), h('p', {}, demo.problem)),
        h('div', {}, h('h2', {}, 'O que o mecanismo faz'), h('p', {}, demo.solution)),
        h('div', {}, h('h2', {}, 'No dia a dia'), h('p', {}, demo.analogy))),
      h('h2', { class: 'lab-title' }, 'Experimente'),
      h('section', { class: 'lab', 'aria-label': 'Laboratório de ' + demo.title }, controls, stage),
      h('section', { class: 'notes' },
        h('div', {}, h('h2', {}, 'O que observar'), h('ol', {}, demo.observe.map((t) => h('li', {}, t))))));

    document.title = demo.title + ' · Resilience Lab';
    window.scrollTo(0, 0);
    demo.mount({ controls, stage, scope });
  }

  window.addEventListener('hashchange', show);
  show();
})();
