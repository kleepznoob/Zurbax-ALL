/* Zurbax OS - Calculator (safe tokenizer + shunting-yard, no eval). */
(function () {
  'use strict';
  const Z = window.Z;
  const el = Z.el;

  function evaluate(src) {
    const t = []; let i = 0;
    const s = src.replace(/×/g, '*').replace(/÷/g, '/').replace(/−/g, '-').replace(/π/g, 'p');
    while (i < s.length) {
      const c = s[i];
      if (/\s/.test(c)) { i++; continue; }
      if (/[\d.]/.test(c)) { let j = i; while (j < s.length && /[\d.]/.test(s[j])) j++; const n = parseFloat(s.slice(i, j)); if (isNaN(n)) throw new Error('bad number'); t.push(n); i = j; continue; }
      if (c === 'p') { t.push(Math.PI); i++; continue; }
      if (s.startsWith('√', i)) { t.push('√'); i++; continue; }
      if ('+-*/%^()'.includes(c)) { t.push(c); i++; continue; }
      throw new Error('bad input');
    }
    const prec = { '+': 1, '-': 1, '*': 2, '/': 2, '%': 2, 'u': 2.5, '√': 2.5, '^': 3 };
    const right = { '^': 1, 'u': 1, '√': 1 };
    const out = [], ops = []; let prev = null;
    for (const tok of t) {
      if (typeof tok === 'number') out.push(tok);
      else if (tok === '(') ops.push(tok);
      else if (tok === ')') { while (ops.length && ops[ops.length - 1] !== '(') out.push(ops.pop()); if (!ops.length) throw new Error('()'); ops.pop(); }
      else {
        let op = tok;
        if (op === '-' && (prev === null || (typeof prev !== 'number' && prev !== ')'))) op = 'u';
        // prefix operators never pop: they wait for their operand
        while (op !== 'u' && op !== '√' && ops.length) { const top = ops[ops.length - 1]; if (top === '(' ) break; if (prec[top] > prec[op] || (prec[top] === prec[op] && !right[op])) out.push(ops.pop()); else break; }
        ops.push(op);
      }
      prev = tok;
    }
    while (ops.length) { const o = ops.pop(); if (o === '(') throw new Error('()'); out.push(o); }
    const st = [];
    for (const x of out) {
      if (typeof x === 'number') { st.push(x); continue; }
      if (x === 'u' || x === '√') { const a = st.pop(); if (a === undefined) throw new Error('syntax'); st.push(x === 'u' ? -a : Math.sqrt(a)); continue; }
      const b = st.pop(), a = st.pop(); if (a === undefined || b === undefined) throw new Error('syntax');
      st.push(x === '+' ? a + b : x === '-' ? a - b : x === '*' ? a * b : x === '/' ? a / b : x === '%' ? a % b : Math.pow(a, b));
    }
    if (st.length !== 1 || !isFinite(st[0])) throw new Error('Can’t divide by zero');
    return +st[0].toPrecision(12);
  }
  Z.calc = evaluate;

  Z.registerApp({
    id: 'calculator', name: 'Calculator', icon: 'calc', hue: 260, w: 360, h: 600, keywords: 'math',
    launch(win) {
      let expr = '';
      const ex = el('div', { class: 'calc-expr' }), outEl = el('div', { class: 'calc-out', text: '0' });
      const keys = ['C', '(', ')', '÷', '7', '8', '9', '×', '4', '5', '6', '−', '1', '2', '3', '+', '√', '0', '.', '=', '^', '%', 'π', '⌫'];
      const grid = el('div', { class: 'calc-keys' });
      keys.forEach((k) => grid.appendChild(el('button', { class: k === '=' ? 'eq' : '÷×−+'.includes(k) ? 'op' : 'C⌫()√^%π'.includes(k) ? 'fn' : '', text: k, onclick: () => press(k) })));
      win.body.appendChild(el('div', { class: 'calc' }, [el('div', { class: 'calc-display' }, [ex, outEl]), grid]));
      function show() {
        ex.textContent = expr;
        let v = '';
        try { v = expr ? String(evaluate(expr)) : '0'; } catch (e) { v = ''; }
        outEl.textContent = v || outEl.textContent;
        outEl.style.fontSize = (outEl.textContent.length > 12 ? 2 : 3) + 'rem';
      }
      function press(k) {
        if (k === 'C') { expr = ''; outEl.textContent = '0'; return show(); }
        if (k === '⌫') { expr = expr.slice(0, -1); return show(); }
        if (k === '=') { try { const v = evaluate(expr); ex.textContent = expr + ' ='; expr = String(v); outEl.textContent = expr; } catch (e) { outEl.textContent = e.message === 'Can’t divide by zero' ? e.message : 'Error'; } return; }
        expr += k; show();
      }
      win.el.addEventListener('keydown', (e) => {
        const map = { '*': '×', '/': '÷', '-': '−', Enter: '=', '=': '=', Backspace: '⌫', Escape: 'C' };
        const k = map[e.key] || e.key;
        if (keys.includes(k) || /^[\d.()+^%]$/.test(k)) { e.preventDefault(); press(k); }
      });
      win.el.tabIndex = -1; setTimeout(() => win.el.focus(), 50);
    },
  });
})();
