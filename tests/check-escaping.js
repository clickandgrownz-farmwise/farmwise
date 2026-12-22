// Finds stored or typed values that are placed into page HTML without fwEsc / fwJs / fwUrl.
//   node tests/check-escaping.js          report, exit 1 if anything is found
//   node tests/check-escaping.js --fix    wrap plain values automatically, then report what is left
// Needs: npm install acorn acorn-walk
const fs = require('fs'), path = require('path'), acorn = require('acorn'), walk = require('acorn-walk');
const FILE = path.join(__dirname, '..', 'index.html'), FIX = process.argv.includes('--fix');
let html = fs.readFileSync(FILE, 'utf8');

// Return numbers, or text the app makes itself. Each was read before being listed here.
const SAFE_CALLS = new Set(['fwEsc', 'fwH', 'fwJs', 'fwUrl', 'encodeURIComponent', 'fwMoney2', 'fwMoney', 'parseInt', 'parseFloat', 'Number', 'Boolean', 'fwIcon']);
const SAFE_METHODS = new Set(['toFixed', 'toLocaleString', 'toLocaleDateString', 'toLocaleTimeString', 'getFullYear', 'getDate', 'getMonth', 'getTime', 'indexOf', 'round', 'floor', 'ceil', 'max', 'min', 'abs']);
const SAFE_MEMBERS = new Set(['length', 'size']);
// Fixed text written in the code (menus, icons, labels), never stored data.
const SAFE_EXPR = JSON.parse(fs.readFileSync(path.join(__dirname, 'escaping-allowed.json'), 'utf8'));
const HTML = /<\/?[a-z!][^]*|&[a-z]+;|&#\d+;/i;

function run(src) {
  const found = [], edits = [];
  // Each string that contains HTML is checked on its own first, so a variable holding built HTML can never hide what went into it.
  const re = /<script(?![^>]*\bsrc=)(?![^>]*ld\+json)[^>]*>([^]*?)<\/script>/gi;
  const blocks = []; let m;
  while ((m = re.exec(src))) blocks.push({ code: m[1], at: m.index + m[0].indexOf('>') + 1 });
  const fns = {};           // function name -> does it build HTML itself?
  blocks.forEach(b => {
    b.ast = acorn.parse(b.code, { ecmaVersion: 2022, allowReturnOutsideFunction: true });
    walk.full(b.ast, n => {
      const f = n.type === 'FunctionDeclaration' ? [n.id.name, n] : n.type === 'AssignmentExpression' && n.left.type === 'Identifier' && /Function/.test(n.right.type) ? [n.left.name, n.right] : null;
      if (f) (fns[f[0]] = fns[f[0]] || []).push({ n: f[1], b });
    });
  });
  const seen = new Set();
  function returnsOf(fn) {
    if (fn.body.type !== 'BlockStatement') return [fn.body];
    const out = []; walk.simple(fn.body, { ReturnStatement(r) { if (r.argument) out.push(r.argument); } }, Object.assign({}, walk.base, { Function() {} })); return out;
  }
  function check(b, n, ctx, anc, depth) {
    const text = () => b.code.slice(n.start, n.end);
    const flag = () => {
      const key = b.at + n.start; if (seen.has(key)) return; seen.add(key);
      if (SAFE_EXPR.includes(text())) return;
      const js = /\son\w+\s*=\s*("[^"]*|'[^']*|\\"[^"]*)$/i.test(ctx.s), url = /\s(href|src)\s*=\s*["']?$/i.test(ctx.s);
      found.push({ key, line: src.slice(0, key).split('\n').length, text: text().slice(0, 110), js, url, type: n.type });
      edits.push({ s: key, e: b.at + n.end, fn: js ? 'fwJs' : url ? 'fwUrl' : 'fwEsc', auto: n.type === 'MemberExpression' || n.type === 'ChainExpression' });
    };
    if (depth > 12) return flag();
    switch (n.type) {
      case 'Literal': ctx.s += String(n.value); return;
      case 'TemplateLiteral':
        n.quasis.forEach((q, i) => { ctx.s += q.value.cooked; if (n.expressions[i]) check(b, n.expressions[i], ctx, anc, depth); }); return;
      case 'BinaryExpression':
        if (n.operator !== '+') return;
        check(b, n.left, ctx, anc, depth); check(b, n.right, ctx, anc, depth); return;
      case 'ParenthesizedExpression': return check(b, n.expression, ctx, anc, depth);
      case 'ConditionalExpression': { const s0 = ctx.s; check(b, n.consequent, ctx, anc, depth); const s1 = ctx.s; ctx.s = s0; check(b, n.alternate, ctx, anc, depth); if (s1.length > ctx.s.length) ctx.s = s1; return; }
      case 'LogicalExpression': { const s0 = ctx.s; if (n.operator !== '&&') check(b, n.left, ctx, anc, depth); ctx.s = s0; check(b, n.right, ctx, anc, depth); return; }
      case 'UnaryExpression': case 'UpdateExpression': return;
      case 'AssignmentExpression': return check(b, n.right, ctx, anc, depth);
      case 'SequenceExpression': return check(b, n.expressions[n.expressions.length - 1], ctx, anc, depth);
      case 'ArrayExpression': n.elements.forEach(e => e && check(b, e, { s: ctx.s }, anc, depth)); return;
      case 'MemberExpression': case 'ChainExpression': {
        const p = n.type === 'ChainExpression' ? n.expression : n;
        if (p.type === 'MemberExpression' && !p.computed && SAFE_MEMBERS.has(p.property.name)) return;
        if (p.type === 'CallExpression') return check(b, p, ctx, anc, depth);
        return flag();
      }
      case 'CallExpression': {
        const c = n.callee;
        if (c.type === 'Identifier') {
          if (SAFE_CALLS.has(c.name)) return;
          if (c.name === 'String') return n.arguments[0] ? check(b, n.arguments[0], ctx, anc, depth) : undefined;
          const f = fns[c.name];
          if (f && f.length && f.every(x => returnsOf(x.n).some(r => HTML.test(x.b.code.slice(r.start, r.end)) || r.type === 'Identifier'))) {
            f.forEach(x => { if (!seen.has(x.n)) { seen.add(x.n); const a = ancestors(x.b, x.n); returnsOf(x.n).forEach(r => check(x.b, r, { s: '' }, ancestors(x.b, r) || a, depth + 1)); } });
            return;
          }
          return flag();
        }
        if (c.type === 'MemberExpression') {
          const name = c.property.name;
          if (SAFE_METHODS.has(name)) return;
          if (name === 'join' || name === 'filter' || name === 'slice' || name === 'concat' || name === 'reverse' || name === 'sort') { check(b, c.object, ctx, anc, depth); if (name === 'concat') n.arguments.forEach(a => check(b, a, { s: ctx.s }, anc, depth)); return; }
          if (name === 'map' && n.arguments[0]) {
            const fn = n.arguments[0];
            if (/Function/.test(fn.type)) { returnsOf(fn).forEach(r => check(b, r, { s: ctx.s }, anc.concat(fn), depth)); return; }
            if (fn.type === 'Identifier') return check(b, { type: 'CallExpression', callee: fn, arguments: [], start: n.start, end: n.end }, ctx, anc, depth);
          }
        }
        return flag();
      }
      case 'Identifier': {
        if (/^(FW|BRAND)[A-Z_]*$/.test(n.name) || n.name === 'undefined') return;
        const vals = [];
        for (let i = anc.length - 1; i >= 0; i--) {
          const fn = anc[i];
          if (/Function/.test(fn.type)) {
            const pi = fn.params.findIndex(p => p.type === 'Identifier' && p.name === n.name);
            if (pi >= 0) { if (pi === 1 && fn.isIter) return; return flag(); }
            if (fn.params.some(p => b.code.slice(p.start, p.end).match(new RegExp('\\b' + n.name + '\\b')))) return flag();
          }
          const body = Array.isArray(fn.body) ? fn : fn.body;
          walk.simple(body, {
            VariableDeclarator(d) { if (d.id.type === 'Identifier' && d.id.name === n.name) vals.push(d.init || null); },
            AssignmentExpression(a) { if (a.left.type === 'Identifier' && a.left.name === n.name) vals.push(a.right); }
          }, Object.assign({}, walk.base, i === 0 && fn.type === 'Program' ? { Function() {} } : {}));
          if (vals.length) break;
        }
        if (!vals.length) return flag();
        const k = b.at + ':' + n.name + ':' + (vals[0] ? vals[0].start : 0);
        if (seen.has(k)) return; seen.add(k);
        vals.forEach(v => {
          if (!v || v.type === 'NewExpression') return;
          if (v.type === 'MemberExpression' || v.type === 'CallExpression' && !/map|join/.test(b.code.slice(v.start, v.end)) && !(v.callee.type === 'Identifier' && (SAFE_CALLS.has(v.callee.name) || fns[v.callee.name]))) {
            if (v.type === 'CallExpression' && v.callee.type === 'MemberExpression' && (SAFE_METHODS.has(v.callee.property.name) || v.callee.property.name === 'reduce')) return;
            if (v.type === 'MemberExpression' && !v.computed && SAFE_MEMBERS.has(v.property.name)) return;
            seen.delete(k); return flag();
          }
          const before = found.length, eb = edits.length; const part = { s: ctx.s };
          if (HTML.test(b.code.slice(v.start, v.end)) ) return check(b, v, { s: '' }, anc, depth + 1);
          check(b, v, part, anc, depth + 1);
          // A plain value kept in a variable is escaped where it is used, not where it is set.
          if (found.length > before) { found.splice(before).forEach(f => seen.delete(f.key)); edits.length = eb; seen.delete(k); flag(); }
        });
        return;
      }
      default: return flag();
    }
  }
  function ancestors(b, node) {
    let r = null;
    walk.fullAncestor(b.ast, (n, s, a) => { if (n === node && !r) r = (a || s).slice(); });
    return (r || [b.ast]).filter(x => /Function|Program/.test(x.type));
  }
  blocks.forEach(b => {
    walk.full(b.ast, n => { if (n.type === 'CallExpression' && n.callee.type === 'MemberExpression' && /^(map|forEach)$/.test(n.callee.property.name) && n.arguments[0] && /Function/.test(n.arguments[0].type)) n.arguments[0].isIter = true; });
    walk.fullAncestor(b.ast, (n, s, a) => {
      const anc = (a || s), up = anc[anc.length - 2];
      if (n.type === 'AssignmentExpression' && n.left.type === 'MemberExpression' && /^(innerHTML|outerHTML)$/.test(n.left.property.name)) check(b, n.right, { s: '' }, anc.filter(x => /Function|Program/.test(x.type)), 0);
      else if (n.type === 'CallExpression' && n.callee.type === 'MemberExpression' && /^(insertAdjacentHTML|write)$/.test(n.callee.property.name)) check(b, n.arguments[n.arguments.length - 1], { s: '' }, anc.filter(x => /Function|Program/.test(x.type)), 0);
      else if ((n.type === 'BinaryExpression' && n.operator === '+' && !(up && up.type === 'BinaryExpression' && up.operator === '+')) || n.type === 'TemplateLiteral') {
        let own = ''; (function lit(x) { if (x.type === 'Literal') own += x.value + ' '; else if (x.type === 'TemplateLiteral') own += x.quasis.map(q => q.value.cooked).join(' '); else if (x.type === 'BinaryExpression') { lit(x.left); lit(x.right); } })(n);
        if (/<\/?[a-z][a-z0-9]*[\s>\/]|<[a-z]+$/i.test(own)) check(b, n, { s: '' }, anc.filter(x => /Function|Program/.test(x.type)), 0);
      }
    });
  });
  return { found, edits };
}
let r = run(html);
if (FIX) {
  for (let pass = 0; pass < 6; pass++) {
    const e = r.edits.filter(x => process.argv.includes('--all') || x.auto).sort((a, b) => b.s - a.s); if (!e.length) break;
    let last = Infinity;
    e.forEach(x => { if (x.e > last) return; html = html.slice(0, x.s) + x.fn + '(' + html.slice(x.s, x.e) + ')' + html.slice(x.e); last = x.s; });
    r = run(html);
  }
  fs.writeFileSync(FILE, html);
}
r.found.sort((a, b) => a.line - b.line).forEach(f => console.log('index.html:' + f.line + (f.js ? ' [inside onclick]' : f.url ? ' [link]' : '') + '  ' + f.text));
console.log(r.found.length ? r.found.length + ' value(s) are placed in the page without escaping.' : 'All stored and typed values are escaped.');
process.exit(r.found.length ? 1 : 0);
