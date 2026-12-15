/* Utilidades compartilhadas: criação de DOM, controles e escopo de timers. */
window.Demos = [];

window.UI = (function () {
  function h(tag, props, ...kids) {
    const el = document.createElement(tag);
    for (const [k, v] of Object.entries(props || {})) {
      if (v === false || v == null) continue;
      if (k === 'class') el.className = v;
      else if (k === 'style' && typeof v === 'object') Object.assign(el.style, v);
      else if (k.startsWith('on')) el.addEventListener(k.slice(2).toLowerCase(), v);
      else if (v === true) el.setAttribute(k, '');
      else el.setAttribute(k, v);
    }
    for (const kid of kids.flat()) {
      if (kid == null || kid === false) continue;
      el.append(kid instanceof Node ? kid : document.createTextNode(String(kid)));
    }
    return el;
  }

  const fmtS = (ms) => (ms / 1000).toFixed(1) + ' s';
  const fmtS2 = (ms) => (ms / 1000).toFixed(2) + ' s';

  function slider(o) {
    const out = h('output', { class: 'val' });
    const input = h('input', { type: 'range', min: o.min, max: o.max, step: o.step || 1, value: o.value });
    const fmt = o.format || String;
    const sync = () => {
      out.textContent = fmt(+input.value);
      input.style.setProperty('--p', ((input.value - o.min) / (o.max - o.min)) * 100 + '%');
    };
    input.addEventListener('input', () => { sync(); if (o.onInput) o.onInput(+input.value); });
    sync();
    const el = h('label', { class: 'ctl' },
      h('span', { class: 'ctl-head' }, h('span', { class: 'ctl-label' }, o.label), out),
      input,
      o.hint ? h('small', { class: 'hint' }, o.hint) : null);
    return { el, get: () => +input.value, set(v) { input.value = v; sync(); } };
  }

  function segmented(o) {
    let value = o.value;
    const btns = new Map();
    const group = h('div', { class: 'seg', role: 'group', 'aria-label': o.label });
    function set(v, fire) {
      value = v;
      btns.forEach((b, k) => b.setAttribute('aria-pressed', String(k === v)));
      if (fire && o.onChange) o.onChange(v);
    }
    o.options.forEach((opt) => {
      const b = h('button', { type: 'button', class: 'seg-btn', 'aria-pressed': String(opt.value === value), onclick: () => set(opt.value, true) }, opt.label);
      btns.set(opt.value, b);
      group.append(b);
    });
    const el = h('div', { class: 'ctl' },
      h('span', { class: 'ctl-head' }, h('span', { class: 'ctl-label' }, o.label)),
      group,
      o.hint ? h('small', { class: 'hint' }, o.hint) : null);
    return { el, get: () => value, set: (v) => set(v, false) };
  }

  function button(label, onClick, variant) {
    return h('button', { type: 'button', class: 'btn ' + (variant || 'primary'), onclick: onClick }, label);
  }

  function log(max = 40) {
    const el = h('ol', { class: 'log', 'aria-live': 'polite' });
    const t0 = performance.now();
    return {
      el,
      add(kind, text) {
        const t = ((performance.now() - t0) / 1000).toFixed(1);
        el.prepend(h('li', { class: 'log-' + kind }, h('time', {}, '+' + t + 's'), h('span', {}, text)));
        while (el.children.length > max) el.lastChild.remove();
      },
      clear() { el.replaceChildren(); },
    };
  }

  /* Agrupa timers e frames de uma demo para limpar tudo ao trocar de página. */
  function scope() {
    const timers = new Set();
    const ints = new Set();
    const frames = [];
    let raf = 0;
    let last = 0;
    function step(now) {
      const dt = Math.min((now - last) / 1000, 0.1);
      last = now;
      frames.forEach((f) => f(dt, now));
      raf = requestAnimationFrame(step);
    }
    const api = {
      after(fn, ms) {
        const id = setTimeout(() => { timers.delete(id); fn(); }, ms);
        timers.add(id);
        return id;
      },
      cancel(id) { clearTimeout(id); timers.delete(id); },
      every(fn, ms) { const id = setInterval(fn, ms); ints.add(id); return id; },
      sleep(ms) { return new Promise((r) => api.after(r, ms)); },
      frame(fn) {
        frames.push(fn);
        if (!raf) { last = performance.now(); raf = requestAnimationFrame(step); }
      },
      dispose() {
        timers.forEach(clearTimeout);
        ints.forEach(clearInterval);
        cancelAnimationFrame(raf);
        frames.length = 0;
        raf = 0;
      },
    };
    return api;
  }

  return { h, slider, segmented, button, log, scope, fmtS, fmtS2 };
})();
