// Side-by-side diff of two JSON documents for the compare view.
//
// The diff compares values, not text. Key order, commas, and brackets do
// not count. A subtree that is equal on both sides carries no mark. An
// object that one side has in one place and the other side has in another
// place (for example `assets/hex` and a link) is a move: the two are shown
// next to each other, and only their fields that differ carry a mark.
//
// alignDoc(left, right) returns rows: {l, r, anc, close}. `l` and `r` are
// cells or null (the side has nothing on that row). A cell is
// {pad, key, val, tail, ptr, flag, tag}. `flag` is null, "del" (only the
// left has it), "add" (only the right has it), "chg" (a value differs), or
// "move". `anc` lists the indexes of the rows that open the enclosing
// objects. `close` is the index of the row that closes an opening row.
//
// visibleRows(rows, context) keeps every marked row, `context` rows around
// it, and the rows that open and close its enclosing objects.

import { diffSeq } from "./diff.js";

const isObj = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
const isScalar = (v) => v === null || typeof v !== "object";
const canon = (v) => (Array.isArray(v) ? v.map(canon) : isObj(v) ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, canon(v[k])])) : v);
const same = (a, b) => JSON.stringify(canon(a)) === JSON.stringify(canon(b));
const ptrKey = (k) => String(k).replace(/~/g, "~0").replace(/\//g, "~1");
const INLINE_MAX = 48;

function inline(v) {
  if (isScalar(v)) return JSON.stringify(v);
  if (Array.isArray(v)) return v.length ? JSON.stringify(v).replace(/,/g, ", ") : "[]";
  return "{}";
}
const inlineOK = (v) => isScalar(v) || (Array.isArray(v) && (!v.length || (v.every(isScalar) && inline(v).length <= INLINE_MAX))) || (isObj(v) && !Object.keys(v).length);

// The key that matches array elements across the sides: a link by its rel
// (the nth link with that rel), a column or key by its name, a scalar by
// its value, anything else by its whole value.
function elemKeys(list) {
  const seen = new Map();
  return list.map((v) => {
    if (isObj(v) && typeof v.rel === "string") {
      const n = (seen.get(v.rel) || 0) + 1;
      seen.set(v.rel, n);
      return `rel:${v.rel}#${n}`;
    }
    if (isObj(v) && typeof v.name === "string") return `name:${v.name}`;
    if (isObj(v) && typeof v.id === "string") return `id:${v.id}`;
    return `v:${JSON.stringify(canon(v))}`;
  });
}

function matchArrays(l, r) {
  const kl = elemKeys(l);
  const kr = elemKeys(r);
  const ia = l.map((_v, i) => i);
  const ib = r.map((_v, i) => i);
  const ops = diffSeqBy(ia, ib, (i) => kl[i], (j) => kr[j]);
  // Order in these lists carries no meaning, so an element that only
  // changed place pairs with itself where the right side has it.
  const left = new Map();
  for (const o of ops) if (o.op === "-" && !left.has(kl[o.a])) left.set(kl[o.a], o);
  const paired = new Set();
  const out = [];
  for (const o of ops) {
    const m = o.op === "+" ? left.get(kr[o.b]) : null;
    if (m && !paired.has(m)) { paired.add(m); out.push({ op: "=", a: m.a, b: o.b }); }
    else out.push(o);
  }
  return out.filter((o) => !paired.has(o));
}

// diffSeq over two lists with a key function for each side.
function diffSeqBy(a, b, ka, kb) {
  const wrap = (list, side, key) => list.map((x) => ({ x, side, k: key(x) }));
  return diffSeq(wrap(a, "a", ka), wrap(b, "b", kb), (w) => w.k).map((o) => ({ op: o.op, a: o.a?.x, b: o.b?.x }));
}

// Readable place of a pointer in a document: assets.hex, links[rel=partition].
export function placeOf(doc, ptr) {
  let v = doc;
  let out = "";
  for (const raw of ptr.split("/").slice(1)) {
    const k = raw.replace(/~1/g, "/").replace(/~0/g, "~");
    if (Array.isArray(v)) {
      const x = v[Number(k)];
      out += isObj(x) && x.rel ? `[rel=${x.rel}]` : isObj(x) && x.name ? `[name=${x.name}]` : `[${k}]`;
    } else out += out ? `.${k}` : k;
    v = v?.[k];
  }
  return out || "(document)";
}

// Objects that only one side has, anywhere in the document.
function orphans(l, r, pl, pr, out) {
  if (isObj(l) && isObj(r)) {
    for (const k of Object.keys(l)) {
      if (!(k in r)) { if (isObj(l[k])) out.L.push({ ptr: `${pl}/${ptrKey(k)}`, v: l[k], key: `${JSON.stringify(k)}: ` }); }
      else orphans(l[k], r[k], `${pl}/${ptrKey(k)}`, `${pr}/${ptrKey(k)}`, out);
    }
    for (const k of Object.keys(r)) if (!(k in l) && isObj(r[k])) out.R.push({ ptr: `${pr}/${ptrKey(k)}`, v: r[k], key: `${JSON.stringify(k)}: ` });
  } else if (Array.isArray(l) && Array.isArray(r)) {
    for (const o of matchArrays(l, r)) {
      if (o.op === "=") orphans(l[o.a], r[o.b], `${pl}/${o.a}`, `${pr}/${o.b}`, out);
      else if (o.op === "-" && isObj(l[o.a])) out.L.push({ ptr: `${pl}/${o.a}`, v: l[o.a], key: "" });
      else if (o.op === "+" && isObj(r[o.b])) out.R.push({ ptr: `${pr}/${o.b}`, v: r[o.b], key: "" });
    }
  }
}

// How much two objects share: an equal list or object weighs 3, an equal
// long string 2, any other equal field 1.
function shared(a, b) {
  let s = 0;
  for (const k of Object.keys(a)) {
    if (!(k in b) || !same(a[k], b[k])) continue;
    const v = a[k];
    s += !isScalar(v) && JSON.stringify(v).length > 2 ? 3 : typeof v === "string" && v.length > 20 ? 2 : 1;
  }
  return s;
}

function findMoves(L, R) {
  const out = { L: [], R: [] };
  orphans(L, R, "", "", out);
  const pairs = [];
  for (const a of out.L) for (const b of out.R) {
    const s = shared(a.v, b.v);
    if (s >= 4) pairs.push({ a, b, s });
  }
  pairs.sort((x, y) => y.s - x.s);
  const toRight = new Map();
  const fromLeft = new Map();
  for (const { a, b } of pairs) {
    if (toRight.has(a.ptr) || fromLeft.has(b.ptr)) continue;
    toRight.set(a.ptr, b.ptr);
    fromLeft.set(b.ptr, a);
  }
  return { toRight, fromLeft };
}

export function alignDoc(L, R) {
  const rows = [];
  const stack = [];
  const moves = L !== undefined && R !== undefined ? findMoves(L, R) : { toRight: new Map(), fromLeft: new Map() };
  const cell = (pad, key, val, tail, ptr, flag = null, tag = "") => ({ pad, key, val, tail, ptr, flag, tag });
  const push = (l, r) => { rows.push({ l, r, anc: [...stack], close: -1 }); return rows.length - 1; };

  // A value that only one side has.
  function one(side, v, key, pad, tail, ptr, flag, tag = "") {
    const put = (c) => push(side === "l" ? c : null, side === "r" ? c : null);
    if (inlineOK(v)) { put(cell(pad, key, inline(v), tail, ptr, flag, tag)); return; }
    const list = Array.isArray(v);
    const ents = list ? v.map((x, i) => [i, x]) : Object.entries(v);
    const open = put(cell(pad, key, list ? "[" : "{", "", ptr, flag, tag));
    stack.push(open);
    ents.forEach(([k, x], n) => one(side, x, list ? "" : `${JSON.stringify(k)}: `, `${pad}  `, n < ents.length - 1 ? "," : "", `${ptr}/${ptrKey(k)}`, flag));
    stack.pop();
    rows[open].close = put(cell(pad, "", list ? "]" : "}", tail, ptr, flag));
  }

  // A value that the left has here but the right has somewhere else.
  const stub = (lv, key, pad, tail, ptr) => {
    const to = moves.toRight.get(ptr);
    push(cell(pad, key, Array.isArray(lv) ? "[…]" : "{…}", tail, ptr, "move", `moved to ${placeOf(R, to)}`), null);
  };

  function both(l, r, kl, kr, pad, tl, tr, pl, pr, moved = "") {
    if (l === undefined) { one("r", r, kr, pad, tr, pr, "add"); return; }
    if (r === undefined) { one("l", l, kl, pad, tl, pl, "del"); return; }
    if (inlineOK(l) && inlineOK(r)) {
      const f = same(l, r) ? (moved ? "move" : null) : "chg";
      push(cell(pad, kl, inline(l), tl, pl, f, moved ? `was at ${placeOf(L, pl)}` : ""), cell(pad, kr, inline(r), tr, pr, f, moved ? "moved here" : ""));
      return;
    }
    const objs = isObj(l) && isObj(r);
    const lists = Array.isArray(l) && Array.isArray(r);
    if (!objs && !lists) { one("l", l, kl, pad, tl, pl, "del"); one("r", r, kr, pad, tr, pr, "add"); return; }
    const [o, c] = lists ? ["[", "]"] : ["{", "}"];
    const f = moved ? "move" : null;
    const open = push(cell(pad, kl, o, "", pl, f, moved ? `was at ${placeOf(L, pl)}` : ""), cell(pad, kr, o, "", pr, f, moved ? "moved here" : ""));
    stack.push(open);
    const inner = `${pad}  `;
    if (objs) {
      const kL = Object.keys(l);
      const kR = Object.keys(r);
      const tail = (keys, k) => (keys.indexOf(k) < keys.length - 1 ? "," : "");
      for (const op of diffSeq(kL, kR)) {
        const k = op.op === "+" ? op.b : op.a;
        const key = `${JSON.stringify(k)}: `;
        const cl = `${pl}/${ptrKey(k)}`;
        const cr = `${pr}/${ptrKey(k)}`;
        if (op.op === "=") both(l[k], r[k], key, key, inner, tail(kL, k), tail(kR, k), cl, cr);
        else if (op.op === "-") {
          if (k in r) continue; // a key that moved within the object; the "+" side shows it
          if (moves.toRight.has(cl)) stub(l[k], key, inner, tail(kL, k), cl);
          else one("l", l[k], key, inner, tail(kL, k), cl, "del");
        } else if (k in l) both(l[k], r[k], key, key, inner, tail(kL, k), tail(kR, k), cl, cr);
        else if (moves.fromLeft.has(cr)) {
          const m = moves.fromLeft.get(cr);
          both(m.v, r[k], m.key, key, inner, "", tail(kR, k), m.ptr, cr, "yes");
        } else one("r", r[k], key, inner, tail(kR, k), cr, "add");
      }
    } else {
      const tail = (list, i) => (i < list.length - 1 ? "," : "");
      for (const op of matchArrays(l, r)) {
        const cl = `${pl}/${op.a}`;
        const cr = `${pr}/${op.b}`;
        if (op.op === "=") both(l[op.a], r[op.b], "", "", inner, tail(l, op.a), tail(r, op.b), cl, cr);
        else if (op.op === "-") {
          if (moves.toRight.has(cl)) stub(l[op.a], "", inner, tail(l, op.a), cl);
          else one("l", l[op.a], "", inner, tail(l, op.a), cl, "del");
        } else if (moves.fromLeft.has(cr)) {
          const m = moves.fromLeft.get(cr);
          both(m.v, r[op.b], m.key, "", inner, "", tail(r, op.b), m.ptr, cr, "yes");
        } else one("r", r[op.b], "", inner, tail(r, op.b), cr, "add");
      }
    }
    stack.pop();
    rows[open].close = push(cell(pad, "", c, tl, pl, f), cell(pad, "", c, tr, pr, f));
  }

  both(L, R, "", "", "", "", "", "", "");
  return rows;
}

export const marked = (row) => Boolean(row.l?.flag || row.r?.flag || !row.l !== !row.r);

export function visibleRows(rows, context = 2) {
  const show = new Set();
  rows.forEach((row, i) => {
    if (!marked(row)) return;
    for (let k = Math.max(0, i - context); k <= Math.min(rows.length - 1, i + context); k++) show.add(k);
    for (const a of row.anc) { show.add(a); if (rows[a].close >= 0) show.add(rows[a].close); }
  });
  return show;
}
