// Model checks shared by the page (shown in an error banner, so a broken
// local edit is visible at once) and by check.mjs (which fails on them).
// Each function returns a list of message strings. Empty means good.

import { conditionKeys, resolveCatalog, checkExpect, caseSpec, scopeOf } from "./engine.js";
import { allTargets, isTarget } from "./targets.js";

const Q_KEYS = new Set(["id", "text", "hint", "kind", "when", "options", "default", "status", "scope", "group"]);
const O_KEYS = new Set(["id", "label", "hint", "status"]);
const C_KEYS = new Set(["id", "title", "when", "files", "stac", "breaks", "file"]);
const F_KEYS = new Set(["path", "note", "fixed"]);
const ID_RE = /^[a-z0-9][a-z0-9-]*$/;

function unknownKeys(obj, allowed, where, errs) {
  for (const k of Object.keys(obj || {})) if (!allowed.has(k)) errs.push(`${where}: unknown key "${k}"`);
}

export function validateModel(model, requirements) {
  const errs = [];
  const qs = new Map();
  const groupIds = new Set((model.groups || []).map((g) => g.id));
  let sawCollection = false;
  for (const q of model.questions) {
    const w = `question ${q.id}`;
    unknownKeys(q, Q_KEYS, w, errs);
    if (!ID_RE.test(q.id || "")) errs.push(`${w}: bad id`);
    if (qs.has(q.id)) errs.push(`${w}: duplicate id`);
    if (!q.text) errs.push(`${w}: missing text`);
    if (!["one", "many"].includes(q.kind)) errs.push(`${w}: kind must be one or many`);
    if (!["catalog", "collection"].includes(scopeOf(q))) errs.push(`${w}: scope must be catalog or collection`);
    if (scopeOf(q) === "catalog" && sawCollection) errs.push(`${w}: catalog questions must come before dataset questions`);
    if (scopeOf(q) === "collection") sawCollection = true;
    if (!groupIds.has(q.group)) errs.push(`${w}: group must be one of ${[...groupIds].join(", ")}`);
    if (!Array.isArray(q.options) || !q.options.length) errs.push(`${w}: no options`);
    const oids = new Set();
    for (const o of q.options || []) {
      unknownKeys(o, O_KEYS, `${w} option ${o.id}`, errs);
      if (!ID_RE.test(String(o.id ?? ""))) errs.push(`${w}: bad option id "${o.id}" (quote "yes" and "no")`);
      if (oids.has(o.id)) errs.push(`${w}: duplicate option ${o.id}`);
      if (!o.label) errs.push(`${w} option ${o.id}: missing label`);
      oids.add(o.id);
    }
    if (q.default !== undefined) for (const d of [].concat(q.default)) if (!oids.has(d)) errs.push(`${w}: default "${d}" is not an option`);
    checkCond(q.when, qs, `${w} when`, errs);
    qs.set(q.id, { options: oids });
  }

  const cids = new Set();
  for (const c of model.contributions) {
    const w = `contribution ${c.id} (${c.file})`;
    unknownKeys(c, C_KEYS, w, errs);
    if (!ID_RE.test(c.id || "")) errs.push(`${w}: bad id`);
    if (cids.has(c.id)) errs.push(`${w}: duplicate id`);
    cids.add(c.id);
    if (!c.title) errs.push(`${w}: missing title`);
    checkCond(c.when, qs, `${w} when`, errs, true);
    for (const f of c.files || []) {
      unknownKeys(f, F_KEYS, `${w} file`, errs);
      if (!f.path) errs.push(`${w}: file without path`);
    }
    for (const id of c.breaks || []) if (!requirements[id]) errs.push(`${w}: ${id} is not in requirements.yaml`);
    if (c.stac) for (const k of Object.keys(c.stac)) if (!["catalog", "collection", "item"].includes(k)) errs.push(`${w}: stac key must be catalog, collection, or item, not "${k}"`);
  }
  return errs;
}

// `anyOrder`: contributions may read any question. Questions may only read
// earlier ones.
function checkCond(cond, qs, where, errs, anyOrder = false) {
  if (cond == null) return;
  let keys;
  try { keys = conditionKeys(cond); } catch (e) { errs.push(`${where}: ${e.message}`); return; }
  for (const [qid, vals] of keys) {
    const q = qs.get(qid);
    if (!q) { errs.push(`${where}: unknown ${anyOrder ? "" : "or later "}question "${qid}"`); continue; }
    for (const v of vals || []) if (!q.options.has(v)) errs.push(`${where}: "${v}" is not an option of ${qid}`);
  }
}

// The links between the manifest and the page. Returns {errs, unshown,
// linked, empty, total}. `unshown` lists the targets that no case shows:
// rashid reports a rule there, but the model has no example of it yet.
export function coverage(model, requirements) {
  const errs = [];
  const unshown = new Set();
  const all = allTargets(model);
  let linked = 0, empty = 0;
  for (const r of Object.values(requirements)) {
    if (r.applies_to.length) linked++; else empty++;
    for (const t of r.applies_to) {
      if (!isTarget(t)) errs.push(`${r.id}: applies_to has a malformed target "${t}"`);
      else if (!all.has(t)) unshown.add(t);
    }
  }
  return { errs, unshown: [...unshown].sort(), linked, empty, total: Object.keys(requirements).length };
}

// Cases. Returns {errs, results: [{case, result}]}.
export function validateCases(model) {
  const errs = [];
  const results = [];
  const seen = new Set();
  const qById = new Map(model.questions.map((q) => [q.id, q]));
  for (const c of model.cases) {
    const w = `case ${c.id} (${c.file})`;
    if (!c.id || !ID_RE.test(c.id)) errs.push(`${w}: bad id`);
    if (seen.has(c.id)) errs.push(`${w}: duplicate id`);
    seen.add(c.id);
    if (!c.title) errs.push(`${w}: missing title`);
    const spec = caseSpec(model, c);
    for (const ans of [spec.catalog, ...spec.collections]) {
      for (const [qid, v] of Object.entries(ans || {})) {
        const q = qById.get(qid);
        if (!q) { errs.push(`${w}: unknown question "${qid}"`); continue; }
        for (const x of [].concat(v)) if (!q.options.some((o) => o.id === x)) errs.push(`${w}: "${x}" is not an option of ${qid}`);
      }
    }
    let result;
    try { result = resolveCatalog(model, spec); } catch (e) { errs.push(`${w}: ${e.message}`); continue; }
    for (const e of checkExpect(result, c.expect)) errs.push(`${w}: ${e}`);
    results.push({ case: c, result });
  }
  return { errs, results };
}
