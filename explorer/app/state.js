// Page state in the URL hash, so a layout can be linked from an issue.
//
//   #host=s3&logo=yes&c=kind:vector,vector-layout:one&c=kind:raster
//
// Catalog answers are plain `question=option` pairs. Each `c` parameter is
// one dataset: `question:option` pairs joined by commas. A "many" answer
// joins its options with "+", and "-" is an empty list. URLSearchParams
// reads "+" as a space, so the parser splits on both.

export function parseHash(hash, model) {
  const p = new URLSearchParams(String(hash || "").replace(/^#/, ""));
  const kinds = Object.fromEntries(model.questions.map((q) => [q.id, q.kind]));
  const value = (q, v) => (kinds[q] === "many" ? (v === "-" ? [] : v.split(/[+ ]/).filter(Boolean)) : v);
  const catalog = {};
  const collections = [];
  for (const [k, v] of p) {
    if (k === "c") {
      const col = {};
      for (const pair of v.split(",").filter(Boolean)) {
        const i = pair.indexOf(":");
        if (i > 0) col[pair.slice(0, i)] = value(pair.slice(0, i), pair.slice(i + 1));
      }
      collections.push(col);
    } else if (k in kinds) {
      catalog[k] = value(k, v);
    }
  }
  return { catalog, collections };
}

export function toHash(state, model) {
  const order = model.questions.map((q) => q.id);
  const enc = (v) => (Array.isArray(v) ? (v.length ? v.join("+") : "-") : String(v));
  const parts = [];
  for (const k of order) if (state.catalog[k] !== undefined) parts.push(`${k}=${encodeURIComponent(enc(state.catalog[k]))}`);
  for (const col of state.collections) {
    const pairs = order.filter((k) => col[k] !== undefined).map((k) => `${k}:${enc(col[k])}`);
    parts.push(`c=${encodeURIComponent(pairs.join(",")).replace(/%2C/g, ",").replace(/%3A/g, ":").replace(/%2B/g, "+")}`);
  }
  return "#" + parts.join("&");
}
