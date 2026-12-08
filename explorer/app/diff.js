// Line diff for the compare view, in the order git prints it.
//
// diffSeq(a, b, key) returns the longest common subsequence of two lists as
// ops: {op: "=", a, b}, {op: "-", a}, or {op: "+", b}. In a changed run the
// removed lines come before the added lines.

export function diffSeq(a, b, key = (x) => x) {
  const ka = a.map(key);
  const kb = b.map(key);
  const n = a.length;
  const m = b.length;
  // The common head and tail need no table.
  let s = 0;
  while (s < n && s < m && ka[s] === kb[s]) s++;
  let e = 0;
  while (e < n - s && e < m - s && ka[n - 1 - e] === kb[m - 1 - e]) e++;
  const A = ka.slice(s, n - e);
  const B = kb.slice(s, m - e);
  const L = Array.from({ length: A.length + 1 }, () => new Uint32Array(B.length + 1));
  for (let i = A.length - 1; i >= 0; i--) {
    for (let j = B.length - 1; j >= 0; j--) {
      L[i][j] = A[i] === B[j] ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1]);
    }
  }
  const ops = [];
  for (let i = 0; i < s; i++) ops.push({ op: "=", a: a[i], b: b[i] });
  let i = 0;
  let j = 0;
  while (i < A.length && j < B.length) {
    if (A[i] === B[j]) { ops.push({ op: "=", a: a[s + i], b: b[s + j] }); i++; j++; }
    else if (L[i + 1][j] >= L[i][j + 1]) { ops.push({ op: "-", a: a[s + i] }); i++; }
    else { ops.push({ op: "+", b: b[s + j] }); j++; }
  }
  while (i < A.length) ops.push({ op: "-", a: a[s + i++] });
  while (j < B.length) ops.push({ op: "+", b: b[s + j++] });
  for (let k = 0; k < e; k++) ops.push({ op: "=", a: a[n - e + k], b: b[m - e + k] });
  return ops;
}
