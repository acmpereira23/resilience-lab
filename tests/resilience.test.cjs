const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const vm = require('node:vm');

// DOM mínimo: executa o código real dos controles e das demonstrações.
class Element {
  constructor(tag) {
    this.tag = tag;
    this.children = [];
    this.attributes = {};
    this.listeners = {};
    this.style = { setProperty() {} };
    this.dataset = {};
    this.clientWidth = 0;
    this.classList = {
      add: (...names) => { this.className = [...new Set([...(this.className || '').split(' '), ...names])].join(' '); },
      remove: (...names) => { this.className = (this.className || '').split(' ').filter(n => !names.includes(n)).join(' '); },
      toggle: (name, on) => on ? this.classList.add(name) : this.classList.remove(name),
    };
  }
  setAttribute(key, value) { this.attributes[key] = String(value); if (key === 'value') this.value = String(value); }
  addEventListener(name, fn) { (this.listeners[name] ||= []).push(fn); }
  dispatch(name) { for (const fn of this.listeners[name] || []) fn(); }
  append(...nodes) { for (const node of nodes) { node.parent = this; this.children.push(node); } }
  prepend(node) { node.parent = this; this.children.unshift(node); }
  replaceChildren(...nodes) { this.children = []; this._text = ''; this.append(...nodes); }
  remove() { this.parent.children.splice(this.parent.children.indexOf(this), 1); }
  get firstChild() { return this.children[0]; }
  get lastChild() { return this.children.at(-1); }
  get textContent() { return (this._text || '') + this.children.map(n => n.textContent).join(''); }
  set textContent(value) { this.children = []; this._text = String(value); }
}

function walk(root) { return [root, ...root.children.flatMap(walk)]; }
function harness(name) {
  let now = 0;
  let nextId = 0;
  const timers = new Map();
  const frames = [];
  const schedule = (fn, delay) => { const id = ++nextId; timers.set(id, { fn, at: now + delay }); return id; };
  const context = vm.createContext({
    Math: Object.assign(Object.create(Math), { random: () => 0.5 }),
    Node: Element, window: { addEventListener() {}, removeEventListener() {} },
    document: { createElement: tag => new Element(tag), createTextNode: text => { const n = new Element('#text'); n.textContent = text; return n; } },
    performance: { now: () => now }, requestAnimationFrame() {},
  });
  vm.runInContext(readFileSync(join(__dirname, '../js/core.js'), 'utf8'), context);
  context.UI = context.window.UI;
  context.Demos = context.window.Demos;
  vm.runInContext(readFileSync(join(__dirname, '../js/demos', name + '.js'), 'utf8'), context);
  const controls = new Element('controls');
  const stage = new Element('stage');
  const intervals = [];
  context.Demos[0].mount({ controls, stage, scope: {
    after: schedule, cancel: id => timers.delete(id),
    sleep: delay => new Promise(resolve => schedule(resolve, delay)),
    frame: fn => frames.push(fn), every: (fn, ms) => intervals.push({ fn, ms }),
  } });
  return {
    stage,
    button(text, label) {
      const root = label ? walk(controls).find(n => n.className === 'ctl' && n.textContent.includes(label)) : controls;
      assert.ok(root, label);
      const el = walk(root).find(n => n.tag === 'button' && n.textContent === text); assert.ok(el, text); el.dispatch('click');
    },
    slider(label, value) {
      const el = walk(controls).find(n => n.tag === 'label' && n.textContent.includes(label));
      const input = walk(el).find(n => n.tag === 'input'); input.value = String(value); input.dispatch('input');
    },
    metric(label) { const dt = walk(stage).find(n => n.tag === 'dt' && n.textContent === label); assert.ok(dt, label); return dt.parent.children[dt.parent.children.indexOf(dt) + 1].textContent; },
    frames(seconds) { for (let i = 0; i < Math.round(seconds / 0.05); i++) { now += 50; frames.forEach(fn => fn(0.05)); } },
    refresh() { intervals.forEach(({ fn }) => fn()); },
    suspend(ms) { now += ms; },
    async advance(ms) {
      const end = now + ms;
      for (;;) {
        const pending = [...timers].filter(([, t]) => t.at <= end).sort((a, b) => a[1].at - b[1].at)[0];
        if (!pending) break;
        const [id, timer] = pending; timers.delete(id); now = Math.max(now, timer.at); timer.fn();
        // Retoma continuations async da VM e dos 12 clientes antes do próximo timer.
        for (let i = 0; i < 10; i++) await Promise.resolve();
      }
      now = end;
    },
  };
}

test('breaker separa latência do serviço de recusas imediatas', async () => {
  const h = harness('circuit-breaker');
  h.button('Falhando'); h.slider('Abre com falhas', 2);
  h.button('Enviar requisição'); await h.advance(1500);
  h.button('Enviar requisição'); await h.advance(1500);
  h.button('Enviar requisição'); h.button('Enviar requisição');
  assert.equal(h.metric('Recusadas na hora'), '2');
  assert.equal(h.metric('Latência média no serviço'), '1500 ms');
  assert.equal(h.metric('Tempo médio do cliente (inclui recusas)'), '750 ms');
  await h.advance(4000);
  h.button('Saudável'); h.button('Enviar requisição');
  h.button('Enviar requisição'); // apenas uma sonda pode passar
  await h.advance(150);
  assert.equal(h.metric('Chegaram ao serviço'), '3');
  assert.equal(h.metric('Recusadas na hora'), '3');
  h.button('Enviar requisição'); await h.advance(150);
  assert.equal(h.metric('Chegaram ao serviço'), '4');
});

test('timeout recusa a quinta chamada e libera as quatro conexões no prazo', async () => {
  const h = harness('timeout');
  for (let i = 0; i < 5; i++) h.button('Enviar requisição');
  assert.match(h.stage.textContent, /Sem conexão livre/);
  assert.equal(walk(h.stage).find(n => n.className === 'rows').children.length, 4);
  await h.advance(2000);
  assert.match(h.stage.textContent, /0 de 4 em uso/);
  assert.equal(walk(h.stage).filter(n => n.className === 'outcome' && n.textContent.startsWith('Timeout:')).length, 4);
  h.button('Desativado'); h.button('Enviar requisição');
  await h.advance(2000);
  assert.match(h.stage.textContent, /1 de 4 em uso/);
  await h.advance(2000);
  assert.match(h.stage.textContent, /0 de 4 em uso/);
  assert.match(h.stage.textContent, /Respondeu, mas a conexão ficou presa/);
});

test('fallback preserva preço em cache e oculta avaliações; desativado propaga erro', async () => {
  const h = harness('fallback');
  await h.advance(450);
  const shop = walk(h.stage).find(n => n.className === 'shop');
  const initialPrice = walk(shop).find(n => n.tag === 'strong').textContent;
  h.button('Fora', 'Serviço de preço');
  h.button('Fora', 'Serviço de avaliações');
  h.button('Carregar página'); await h.advance(450);
  assert.match(shop.textContent, /em cache/);
  assert.equal(walk(shop).find(n => n.tag === 'strong').textContent, initialPrice);
  assert.match(shop.textContent, /seção de avaliações foi ocultada/);
  h.button('Desativado'); h.button('Carregar página'); await h.advance(450);
  assert.match(shop.textContent, /Erro 500/);
  h.button('Ativado'); h.button('Carregar página'); await h.advance(450);
  assert.doesNotMatch(shop.textContent, /Erro 500/);
});

test('fallback sem cache usa preço indisponível e recomendações padrão', async () => {
  const h = harness('fallback');
  h.button('Fora', 'Serviço de preço');
  h.button('Fora', 'Serviço de recomendações');
  await h.advance(450);
  const shop = walk(h.stage).find(n => n.className === 'shop');
  assert.match(shop.textContent, /Consulte o preço/);
  assert.match(shop.textContent, /lista padrão/);
  assert.doesNotMatch(shop.textContent, /Erro 500/);
});

test('isolamento preserva serviço B quando A esgota suas vagas', () => {
  const h = harness('isolation');
  h.button('Travado'); h.frames(6); h.refresh();
  const serviceB = () => walk(h.stage).find(n => (n.className || '').split(' ').includes('b') && n.className.startsWith('svc '));
  assert.match(serviceB().textContent, /[1-9]\d* recusadas/);
  h.button('Isolados'); h.frames(6); h.refresh();
  assert.match(serviceB().textContent, /100% ok/);
  assert.match(serviceB().textContent, /0 recusadas/);
  assert.match(h.stage.textContent, /[1-9]\d* recusadas/);
});

test('retry encerra no limite de falhas e conclui quando servidor responde', async () => {
  const h = harness('retry');
  h.slider('Taxa de falha', 100); h.slider('Máximo de tentativas', 2);
  h.button('Chamar serviço'); await h.advance(1000);
  assert.match(h.stage.textContent, /Desistiu após 2 tentativas/);
  h.slider('Taxa de falha', 0);
  h.button('Chamar serviço'); await h.advance(300);
  assert.match(h.stage.textContent, /Sucesso na tentativa 1/);
});

test('HTML referencia scripts e estilos existentes e registra as seis demos', () => {
  const root = join(__dirname, '..');
  const html = readFileSync(join(root, 'index.html'), 'utf8');
  const scripts = [...html.matchAll(/<script src="([^"]+)"/g)].map(m => m[1]);
  assert.equal(scripts.length, 8);
  const context = vm.createContext({ Demos: [] });
  for (const script of scripts) {
    const source = readFileSync(join(root, script), 'utf8');
    if (script.startsWith('js/demos/')) vm.runInContext(source, context);
  }
  assert.equal(context.Demos.length, 6);
  assert.equal(new Set(context.Demos.map(d => d.id)).size, 6);
  assert.ok(readFileSync(join(root, 'styles.css'), 'utf8').length);
});

test('zerar ou desativar breaker invalida conclusões pendentes', async () => {
  for (const action of ['Zerar', 'Desativado']) {
    const h = harness('circuit-breaker');
    h.button('Falhando'); h.button('Enviar requisição'); h.button(action);
    await h.advance(2000);
    assert.equal(h.metric('Enviadas'), '0');
    assert.equal(h.metric('Latência média no serviço'), '—');
    assert.equal(h.metric('Tempo médio do cliente (inclui recusas)'), '—');
  }
});

test('retry preserva tentativas após oito segundos no eixo correto', async () => {
  const h = harness('retry');
  h.slider('Espera base', 1500);
  h.button('Tempestade: 12 clientes');
  // Após a primeira falha, uma aba suspensa atrasa a próxima tentativa até 9,3 s.
  await h.advance(300);
  h.suspend(9000);
  await h.advance(0);
  await h.advance(300);
  const hist = walk(h.stage).find(n => n.className === 'hist');
  assert.equal(hist.children.length, 47);
  assert.equal(hist.children[46].children[0].style.height, '100%');
  assert.equal(hist.children[39].children[0].style.height, '0%');
  const axis = walk(h.stage).find(n => n.className === 'hist-axis');
  assert.equal(axis.lastChild.textContent, '9.40 s');
  assert.match(h.stage.textContent, /12 de 12 clientes conseguiram/);
});

test('backpressure reinicia imediatamente ao trocar estratégia ou reduzir capacidade', () => {
  const h = harness('backpressure');
  h.frames(5); h.refresh();
  assert.ok(Number(h.metric('Na fila')) > 20);
  h.button('Backpressure');
  assert.equal(h.metric('Na fila'), '0');
  assert.equal(h.metric('Processados'), '0');
  h.frames(5); h.refresh();
  assert.ok(Number(h.metric('Na fila')) <= 20);
  assert.equal(h.metric('Descartados'), '0');
  h.slider('Capacidade do buffer', 5);
  assert.equal(h.metric('Na fila'), '0');
  assert.equal(h.metric('Processados'), '0');
  assert.equal(h.metric('Produtor efetivo'), '0 itens/s');
  h.frames(5); h.refresh();
  assert.ok(Number(h.metric('Na fila')) <= 5);
  assert.equal(h.metric('Descartados'), '0');
  assert.doesNotMatch(h.stage.textContent, /itens estão sendo descartados/);
  h.button('Descartar novos'); h.frames(5); h.refresh();
  assert.ok(Number(h.metric('Descartados')) > 0);
  assert.ok(Number(h.metric('Na fila')) <= 5);
});
