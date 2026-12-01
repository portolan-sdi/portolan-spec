// The explorer engine. It is pure: no DOM, no fetch. The page and
// check.mjs import the same functions, so the check runs the code the
// page runs.
//
// A model is plain data loaded from explorer/model/ (see AGENTS.md):
//   { questions, contributions, examples, cases }
// Answers map a question ID to an option ID ("one" questions) or to a
// list of option IDs ("many" questions). A missing key means unanswered.
//
// A catalog is described by catalog answers (questions with
// `scope: catalog`) plus one set of collection answers per dataset.

import { load as parseYaml } from "./vendor/js-yaml.mjs";

// ------------------------------------------------------------ loading

// readText(url) returns a Promise of the file text. The browser passes a
// fetch wrapper. check.mjs passes a file-system reader.
export async function loadModel(indexUrl, readText) {
  const index = parseYaml(await readText(indexUrl));
  const rel = (p) => new URL(p, indexUrl).href;
  const read = async (p) => parseYaml(await readText(rel(p)));

  const qdoc = await read(index.questions);
  const questions = qdoc.questions;
  const groups = qdoc.groups || [];
  // `examples` may be one file or a list. Defaults merge in list order,
  // and `names` entries concatenate in list order.
  const examples = { defaults: {}, names: [] };
  for (const p of [].concat(index.examples || [])) {
    const doc = (await read(p)) || {};
    Object.assign(examples.defaults, doc.defaults || {});
    examples.names.push(...(doc.names || []));
  }
  const contributions = [];
  for (const p of index.contributions || []) {
    const doc = await read(p);
    for (const c of doc.contributions || []) contributions.push({ ...c, file: p });
  }
  // A case file holds one case, or a list under `cases:`.
  const cases = [];
  for (const p of index.cases || []) {
    const doc = await read(p);
    for (const c of doc.cases || [doc]) cases.push({ ...c, file: p });
  }
  return { questions, groups, contributions, examples, cases };
}

// requirements.yaml → { "PORTO-CORE-001": {id, severity, enforcement, file,
// quote, status, applies_to} }. `applies_to` lists the targets that the
// requirement applies to (see targets.js).
export function parseRequirements(text) {
  const doc = parseYaml(text);
  const out = {};
  for (const r of doc.requirements || []) {
    out[r.id] = {
      id: r.id,
      severity: r.severity,
      enforcement: r.enforcement,
      file: r.file,
      quote: String(r.quote || "").replace(/\s+/g, " ").trim(),
      status: r.status || null,
      applies_to: Array.isArray(r.applies_to) ? r.applies_to.map(String) : [],
    };
  }
  return out;
}

export const scopeOf = (q) => q.scope || "collection";

// ------------------------------------------------------------ conditions

// A condition is an object. Every key must hold.
//   {kind: vector}                  one-question equals the option
//   {kind: [vector, tabular]}       one-question is any of the options
//   {extras: styles}                many-question includes the option
//   {extras: [styles, logo]}        many-question includes any of them
//   {answered: files}               the question has an answer
//   {all: [c, ...]} {any: [c, ...]} {not: c}
// A missing or null condition is true. An unanswered or hidden question
// matches nothing.
export function holds(cond, answers) {
  if (cond == null) return true;
  if (typeof cond !== "object" || Array.isArray(cond)) throw new Error(`bad condition: ${JSON.stringify(cond)}`);
  for (const [k, v] of Object.entries(cond)) {
    if (k === "all") { if (!v.every((c) => holds(c, answers))) return false; continue; }
    if (k === "any") { if (!v.some((c) => holds(c, answers))) return false; continue; }
    if (k === "not") { if (holds(v, answers)) return false; continue; }
    if (k === "answered") {
      if (![].concat(v).every((id) => answers[id] !== undefined)) return false;
      continue;
    }
    const a = answers[k];
    if (a === undefined) return false;
    const want = [].concat(v).map(String);
    const have = [].concat(a).map(String);
    if (!want.some((w) => have.includes(w))) return false;
  }
  return true;
}

// Keys a condition reads, for model validation.
export function conditionKeys(cond, out = []) {
  if (cond == null) return out;
  for (const [k, v] of Object.entries(cond)) {
    if (k === "all" || k === "any") v.forEach((c) => conditionKeys(c, out));
    else if (k === "not") conditionKeys(v, out);
    else if (k === "answered") [].concat(v).forEach((id) => out.push([id, null]));
    else out.push([k, [].concat(v).map(String)]);
  }
  return out;
}

// ------------------------------------------------------------ answers

// Drops answers to hidden questions and answers that name a missing
// option. Returns {answers, visible: [{question, answer}], next}.
export function effectiveAnswers(model, raw) {
  const answers = {};
  const visible = [];
  let next = null;
  for (const q of model.questions) {
    if (!holds(q.when, answers)) continue;
    let a = raw[q.id];
    const ids = new Set(q.options.map((o) => o.id));
    if (q.kind === "many") {
      if (a !== undefined) a = [].concat(a).filter((x) => ids.has(x));
    } else if (a !== undefined && !ids.has(a)) a = undefined;
    if (a !== undefined) answers[q.id] = a;
    visible.push({ question: q, answer: a });
    if (a === undefined && next === null) next = q;
  }
  return { answers, visible, next };
}

// Fills every visible unanswered question with its default (or the first
// option for "one", [] for "many"), so a configuration is always complete.
export function completeAnswers(model, raw) {
  const out = { ...raw };
  for (let guard = 0; guard < model.questions.length + 1; guard++) {
    const { next } = effectiveAnswers(model, out);
    if (!next) break;
    out[next.id] = next.default !== undefined ? next.default : next.kind === "many" ? [] : next.options[0].id;
  }
  return effectiveAnswers(model, out).answers;
}

// Splits flat answers into catalog answers and collection answers.
export function splitAnswers(model, flat) {
  const catalog = {}, collection = {};
  const scope = Object.fromEntries(model.questions.map((q) => [q.id, scopeOf(q)]));
  for (const [k, v] of Object.entries(flat || {})) (scope[k] === "catalog" ? catalog : collection)[k] = v;
  return { catalog, collection };
}

// ------------------------------------------------------------ templates

// Example names come from examples*.yaml: `defaults`, then each entry in
// `names` whose `when` holds, later entries winning, then `overrides`.
// Values may reference other values: "{collection}.parquet".
export function exampleVars(model, answers, overrides = {}) {
  const ex = model.examples || {};
  const vars = { ...(ex.defaults || {}) };
  for (const e of ex.names || []) if (holds(e.when, answers)) Object.assign(vars, e.values);
  Object.assign(vars, overrides);
  const settle = () => { for (let i = 0; i < 5; i++) for (const k of Object.keys(vars)) vars[k] = fill(vars[k], vars); };
  settle();
  // Every bbox-like value [west, south, east, north] also gets a GeoJSON
  // polygon under "<name>_polygon", so an item geometry can follow its bbox.
  for (const [k, v] of Object.entries(vars)) {
    if (Array.isArray(v) && v.length === 4 && v.every((x) => typeof x === "number")) {
      const [w, s, e, n] = v;
      vars[`${k}_polygon`] = { type: "Polygon", coordinates: [[[w, s], [e, s], [e, n], [w, n], [w, s]]] };
    }
  }
  settle();
  return vars;
}

// A string that is exactly "{name}" takes the raw value, so an example
// value can be a number, a list, or an object (a bbox, table columns).
// Inside a longer string, the value is formatted as text.
export function fill(v, vars) {
  if (typeof v === "string") {
    const whole = v.match(/^\{([a-z_][a-z0-9_]*)\}$/i);
    if (whole && whole[1] in vars && typeof vars[whole[1]] !== "string") return structuredClone(vars[whole[1]]);
    return v.replace(/\{([a-z_][a-z0-9_]*)\}/gi, (m, k) => (k in vars ? String(vars[k]) : m));
  }
  if (Array.isArray(v)) return v.map((x) => fill(x, vars));
  if (v && typeof v === "object") {
    const o = {};
    for (const [k, x] of Object.entries(v)) o[fill(k, vars)] = fill(x, vars);
    return o;
  }
  return v;
}

// ------------------------------------------------------------ merge

// Objects merge key by key. Arrays append, and an element already present
// (same JSON) is not added again. Scalars: the later value wins.
// `prov` maps a JSON pointer to the contribution IDs that wrote it.
function merge(target, src, from, prov, ptr) {
  for (const [k, v] of Object.entries(src)) {
    const p = `${ptr}/${esc(k)}`;
    if (Array.isArray(v)) {
      if (!Array.isArray(target[k])) target[k] = [];
      for (const el of v) {
        const s = JSON.stringify(el);
        let i = target[k].findIndex((x) => JSON.stringify(x) === s);
        if (i < 0) { target[k].push(structuredClone(el)); i = target[k].length - 1; }
        mark(prov, `${p}/${i}`, from);
      }
      mark(prov, p, from);
    } else if (v && typeof v === "object") {
      if (!target[k] || typeof target[k] !== "object" || Array.isArray(target[k])) target[k] = {};
      mark(prov, p, from);
      merge(target[k], v, from, prov, p);
    } else {
      target[k] = v;
      mark(prov, p, from);
    }
  }
}
const esc = (k) => String(k).replace(/~/g, "~0").replace(/\//g, "~1");
function mark(prov, p, from) {
  const l = prov[p] || (prov[p] = []);
  for (const f of [].concat(from)) if (!l.includes(f)) l.push(f);
}

// ------------------------------------------------------------ resolve one collection

export const DOCS = ["catalog", "collection", "item"];

// Resolves one collection in its catalog. Returns:
//   answers, vars     the effective answers and the filled example names
//   active            contribution IDs whose `when` holds, in model order
//   files             [{path, note, fixed, from}] in the order added
//   stac, prov        {catalog, collection, item} JSON and pointer → IDs
//   docPaths          {catalog, collection, item} file path of each document
//   breaks            requirement IDs that these answers violate
//   unplaced          contribution IDs that add no file and no JSON
export function resolve(model, rawAnswers, overrides = {}) {
  const { answers } = effectiveAnswers(model, rawAnswers);
  const vars = exampleVars(model, answers, overrides);
  const active = model.contributions.filter((c) => holds(c.when, answers));

  const stac = { catalog: {}, collection: {}, item: {} };
  const prov = { catalog: {}, collection: {}, item: {} };
  const files = [];
  const breaks = [];
  const unplaced = [];
  let itemPath = null;

  for (const c0 of active) {
    const c = fill(c0, vars);
    for (const doc of DOCS) if (c.stac && c.stac[doc]) merge(stac[doc], c.stac[doc], c.id, prov[doc], "");
    for (const f of c.files || []) {
      files.push({ path: String(f.path), note: f.note || "", fixed: !!f.fixed, from: c.id });
      if (c.stac?.item && !itemPath && /\.json$/.test(f.path)) itemPath = String(f.path);
    }
    for (const id of c.breaks || []) if (!breaks.includes(id)) breaks.push(id);
    if (!(c.files || []).length && !c.stac) unplaced.push(c.id);
  }

  return {
    answers, vars,
    active: active.map((c) => c.id),
    files,
    stac: {
      catalog: stac.catalog,
      collection: Object.keys(stac.collection).length ? stac.collection : null,
      item: Object.keys(stac.item).length ? stac.item : null,
    },
    prov,
    docPaths: {
      catalog: "catalog.json",
      collection: fill("{collection_dir}/collection.json", vars),
      item: itemPath,
    },
    breaks,
    unplaced,
  };
}

// ------------------------------------------------------------ resolve a catalog

// spec = {catalog: {answers}, collections: [{answers}, ...]}
// Returns:
//   vars          catalog-level names (catalog, catalog_title)
//   collections   [resolve() result per collection, in order]
//   tree          flat list of nodes in display order:
//                 {path, name, depth, dir, root, fixed, note, pattern,
//                  from[], doc: {type, index}|null}
//   catalog       the merged catalog.json, with catalogProv
//   rootFrom      contribution IDs with no file and no JSON (hosting and
//                 other whole-catalog rules); the page shows them on the root
//   breaks        requirement IDs that the answers violate, across the catalog
export function resolveCatalog(model, spec) {
  const catAnswers = spec.catalog || {};
  const list = spec.collections && spec.collections.length ? spec.collections : [{}];
  const results = [];
  const seen = new Map();
  let catVars = null;

  list.forEach((col, i) => {
    const answers = completeAnswers(model, { ...catAnswers, ...col });
    // The first collection names the catalog. A repeated collection name
    // gets a number, so two datasets of the same kind stay apart.
    const natural = exampleVars(model, effectiveAnswers(model, answers).answers);
    const over = {};
    if (catVars) { over.catalog = catVars.catalog; over.catalog_title = catVars.catalog_title; }
    const n = (seen.get(natural.collection) || 0) + 1;
    seen.set(natural.collection, n);
    if (n > 1) {
      over.collection = numbered(natural.collection, n);
      over.collection_title = `${natural.collection_title} ${n}`;
      if (natural.item) over.item = numbered(natural.item, n);
    }
    const r = resolve(model, answers, over);
    if (!catVars) catVars = r.vars;
    results.push(r);
  });

  const nodes = new Map();
  const catalog = {};
  const catalogProv = {};
  const breaks = [];
  const rootFrom = [];
  const catalogBy = [];
  const rootBy = [];
  const add = (list, item) => { if (!list.includes(item)) list.push(item); };
  results.forEach((r, i) => {
    for (const f of r.files) addFile(nodes, f, i);
    merge(catalog, r.stac.catalog, [], {}, "");
    for (const [p, ids] of Object.entries(r.prov.catalog)) {
      mark(catalogProv, p, ids);
      for (const id of ids) add(catalogBy, `${i}:${id}`);
    }
    for (const id of r.breaks) add(breaks, id);
    for (const id of r.unplaced) { add(rootFrom, id); add(rootBy, `${i}:${id}`); }
    // Documents: the node for each JSON file also lists every contribution
    // that wrote that document.
    const docs = [["collection", r.docPaths.collection, r.prov.collection], ["item", r.docPaths.item, r.prov.item]];
    for (const [type, path, prov] of docs) {
      if (!path || !nodes.has(path) || !r.stac[type]) continue;
      const node = nodes.get(path);
      node.doc = { type, index: i };
      for (const ids of Object.values(prov)) for (const id of ids) { add(node.from, id); add(node.by, `${i}:${id}`); }
    }
  });
  const catNode = nodes.get("catalog.json");
  if (catNode) {
    catNode.doc = { type: "catalog", index: null };
    for (const ids of Object.values(catalogProv)) for (const id of ids) add(catNode.from, id);
    for (const b of catalogBy) add(catNode.by, b);
  }

  return {
    vars: catVars,
    collections: results,
    tree: flatten(nodes),
    catalog,
    catalogProv,
    rootFrom,
    rootBy,
    breaks,
  };
}

// The answers that put a tree node in place. `by` lists "dataset:contribution"
// pairs (a node's `by`, or `rootBy`). Each answer that a contribution's `when`
// reads counts. Returns [{key, scope, index, question, answer}], where key is
// "cat::<question>" or "c:<dataset>:<question>". A contribution with no
// `when` adds nothing, so a node that every catalog has returns [].
export function causesOf(model, result, by) {
  const qById = new Map(model.questions.map((q) => [q.id, q]));
  const cById = new Map(model.contributions.map((c) => [c.id, c]));
  const out = new Map();
  for (const pair of by || []) {
    const [i, cid] = [Number(pair.slice(0, pair.indexOf(":"))), pair.slice(pair.indexOf(":") + 1)];
    const c = cById.get(cid);
    if (!c) continue;
    const answers = result.collections[i]?.answers || {};
    for (const [qid] of conditionKeys(c.when)) {
      const q = qById.get(qid);
      if (!q || answers[qid] === undefined) continue;
      const scope = scopeOf(q);
      const key = scope === "catalog" ? `cat::${qid}` : `c:${i}:${qid}`;
      if (!out.has(key)) out.set(key, { key, scope, index: scope === "catalog" ? null : i, question: q, answer: answers[qid] });
    }
  }
  return [...out.values()];
}

// "<collection>" becomes "<collection-2>"; "roads" becomes "roads-2".
const numbered = (name, n) => (/>$/.test(name) ? name.replace(/>$/, `-${n}>`) : `${name}-${n}`);

// ------------------------------------------------------------ tree

// A file path is relative to the catalog root ("catalog.json",
// "{collection}/data.parquet"), or an absolute URL ("s3://bucket/x.parquet")
// for files that live elsewhere. A path that ends in "/" is a directory.
// Parent directories are implied.
function addFile(nodes, f, index = 0) {
  const raw = f.path;
  const m = raw.match(/^([a-z][a-z0-9+.-]*:\/\/[^/]+)\/?(.*)$/i);
  const root = m ? m[1] : "";
  const rest = m ? m[2] : raw;
  const parts = rest.split("/").filter(Boolean);
  const isDir = raw.endsWith("/");
  let acc = root ? root + "/" : "";
  if (root && !nodes.has(acc)) nodes.set(acc, node(acc, root, 0, true, root));
  parts.forEach((part, i) => {
    const last = i === parts.length - 1;
    acc += part + (last && !isDir ? "" : "/");
    if (!nodes.has(acc)) {
      nodes.set(acc, node(acc, part, i + (root ? 1 : 0), !last || isDir, root));
      // A folder that a file implies takes its cause from that file.
      if (!last) nodes.get(acc).by.push(`${index}:${f.from}`);
    }
    const n = nodes.get(acc);
    if (last) {
      if (f.note && !n.note) n.note = f.note;
      if (f.fixed) n.fixed = true;
      if (!n.from.includes(f.from)) n.from.push(f.from);
      if (!n.by.includes(`${index}:${f.from}`)) n.by.push(`${index}:${f.from}`);
    }
  });
}

function node(path, name, depth, dir, root) {
  return { path, name, depth, dir, root, fixed: false, note: "", pattern: /[*[]/.test(name), from: [], by: [], doc: null };
}

// Local tree first, then each external root. Inside a directory, entries
// keep the order in which contributions added them.
function flatten(nodes) {
  const children = new Map();
  for (const n of nodes.values()) {
    const parent = parentOf(n.path);
    if (!children.has(parent)) children.set(parent, []);
    children.get(parent).push(n);
  }
  const out = [];
  const walk = (p) => {
    for (const n of children.get(p) || []) {
      out.push(n);
      if (n.dir) walk(n.path);
    }
  };
  // At the top level, files in the catalog come before external locations.
  const top = children.get("") || [];
  children.set("", [...top.filter((n) => !n.root), ...top.filter((n) => n.root)]);
  walk("");
  return out;
}

export function parentOf(path) {
  const trimmed = path.endsWith("/") ? path.slice(0, -1) : path;
  if (/^[a-z][a-z0-9+.-]*:\/\/[^/]+$/i.test(trimmed)) return "";
  const i = trimmed.lastIndexOf("/");
  return i < 0 ? "" : trimmed.slice(0, i + 1);
}

// ------------------------------------------------------------ cases

// Turns a case into a catalog spec. A case has flat `answers` (one
// collection) or `catalog` + `collections`.
export function caseSpec(model, c) {
  if (c.collections) return { catalog: c.catalog || {}, collections: c.collections };
  const { catalog, collection } = splitAnswers(model, c.answers || {});
  return { catalog, collections: [collection] };
}

// Checks a case's `expect` block. Returns failure messages. `breaks`
// lists every requirement that the case's answers violate, and no other.
export function checkExpect(result, expect) {
  const errs = [];
  if (!expect) return errs;
  const paths = new Set(result.tree.map((n) => n.path));
  for (const p of expect.files?.present || []) if (!paths.has(p)) errs.push(`expected file ${p}`);
  for (const p of expect.files?.absent || []) if (paths.has(p)) errs.push(`unexpected file ${p}`);
  const want = expect.breaks || [];
  for (const id of want) if (!result.breaks.includes(id)) errs.push(`${id}: expected breaks`);
  for (const id of result.breaks) if (!want.includes(id)) errs.push(`${id}: breaks, but the case does not expect it`);
  return errs;
}
