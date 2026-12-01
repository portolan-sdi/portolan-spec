// Targets: the things a requirement can apply to. Each requirement in
// specs/portolan/requirements.yaml lists its targets under `applies_to`.
// The page shows a requirement on every row whose target is in that list.
//
//   catalog:/links/[rel=agents]/href   a key in a STAC document
//   collection:                        the document as a whole
//   file:AGENTS.md  file:*.parquet     a file or a folder
//   server                             the storage location
//   reader                             software that reads the catalog
//
// In a pointer, `*` stands for one array index or one key of a map, and
// `[rel=x]` or `[roles=x]` stands for the member whose `rel` is x or whose
// `roles` include x. This file is pure: no DOM, no fetch.

import { caseSpec, resolveCatalog } from "./engine.js";

export const SERVER = "server";
export const READER = "reader";
const KINDS = ["catalog", "collection", "item"];
const TARGET_RE = /^(?:server|reader|file:[^\s]+|(?:catalog|collection|item):(?:\/[^\s]*)?)$/;

export const isTarget = (t) => typeof t === "string" && TARGET_RE.test(t);

// STAC fields whose keys are names that the publisher chooses.
const MAPS = new Set(["assets", "item_assets", "cube:dimensions", "cube:variables", "storage:schemes", "alternate"]);

const escTok = (k) => String(k).replace(/~/g, "~0").replace(/\//g, "~1");
const unescTok = (k) => k.replace(/~1/g, "/").replace(/~0/g, "~");
export const pointerTokens = (ptr) => (ptr ? ptr.slice(1).split("/").map(unescTok) : []);

// Every target that names the location `tokens` in `doc`.
export function jsonTargets(kind, doc, tokens) {
  let forms = [""];
  let value = doc;
  let parentKey = null;
  for (const tok of tokens) {
    const isIndex = Array.isArray(value);
    const child = value == null ? undefined : value[tok];
    let alts;
    if (isIndex || MAPS.has(parentKey)) {
      alts = ["*"];
      if (child && typeof child === "object" && !Array.isArray(child)) {
        if (typeof child.rel === "string") alts.push(`[rel=${child.rel}]`);
        for (const r of Array.isArray(child.roles) ? child.roles : []) alts.push(`[roles=${r}]`);
      }
    } else alts = [escTok(tok)];
    forms = forms.flatMap((f) => alts.map((a) => `${f}/${a}`));
    parentKey = isIndex ? parentKey : tok;
    value = child;
  }
  return forms.map((f) => `${kind}:${f}`);
}

// The target of a file or a folder: "file:<name>". A name that the spec
// fixes stays as it is. An example name becomes a pattern.
export function fileTarget(node, fixedParent = false) {
  const name = node.name;
  let pat;
  if (node.fixed) pat = name;
  else if (node.dir) {
    if (name.includes("=")) pat = "*=*";
    else if (name.endsWith(".zarr")) pat = "*.zarr";
    else if (name.includes("<")) pat = "*";
    else pat = name;
  } else {
    const bare = name.replace(/<[^>]*>/g, "");
    const dot = bare.indexOf(".");
    pat = dot < 0 ? name : `*${bare.slice(dot)}`;
  }
  return `file:${fixedParent ? `${fixedParent}/` : ""}${pat}${node.dir ? "/" : ""}`;
}

// The targets of each tree row, by path. A JSON document also carries the
// whole-document target of its kind. The first part of an outside address
// (the host) is the storage location.
export function treeTargets(result) {
  const byPath = new Map(result.tree.map((n) => [n.path, n]));
  const out = new Map();
  for (const n of result.tree) {
    if (n.root && n.dir && n.depth === 0) { out.set(n.path, [SERVER]); continue; }
    const trimmed = n.path.endsWith("/") ? n.path.slice(0, -1) : n.path;
    const cut = trimmed.lastIndexOf("/");
    const parent = cut < 0 ? null : byPath.get(trimmed.slice(0, cut + 1));
    const t = [fileTarget(n, parent && parent.fixed && !n.fixed ? parent.name : false)];
    if (n.doc) t.push(`${n.doc.type}:`);
    out.set(n.path, t);
  }
  return out;
}

// requirement ID lists by target: Map(target → [id, ...]) in manifest order.
export function indexRequirements(requirements) {
  const idx = new Map();
  for (const r of Object.values(requirements)) {
    for (const t of r.applies_to || []) {
      if (!idx.has(t)) idx.set(t, []);
      idx.get(t).push(r.id);
    }
  }
  return idx;
}

export function idsFor(idx, targets) {
  const out = [];
  for (const t of targets) for (const id of idx.get(t) || []) if (!out.includes(id)) out.push(id);
  return out;
}

// The requirement IDs of one JSON line: the rules for its own location,
// or for its nearest parent that has any. The document as a whole is not
// a parent here, because its rules belong to the file row.
export function idsForLine(idx, kind, doc, tokens) {
  for (let n = tokens.length; n > 0; n--) {
    const ids = idsFor(idx, jsonTargets(kind, doc, tokens.slice(0, n)));
    if (ids.length) return ids;
  }
  return [];
}

// The spec section of each requirement: {id: {file, anchor, title}}.
// `texts` maps a spec file to its Markdown. A requirement is in the first
// section that holds its quote. `slug` makes the anchor from a heading.
export function sectionsOf(requirements, texts, slug) {
  const norm = (t) => t.replace(/\s+/g, " ").trim();
  const byFile = {};
  for (const [file, md] of Object.entries(texts)) {
    const list = [{ title: "", anchor: "", body: [] }];
    let fence = false;
    for (const line of md.split("\n")) {
      if (/^\s*(```|~~~)/.test(line)) fence = !fence;
      const h = !fence && line.match(/^#{1,6}\s+(.*?)\s*#*\s*$/);
      if (h) list.push({ title: h[1].replace(/`/g, ""), anchor: slug(h[1]), body: [] });
      else list[list.length - 1].body.push(line);
    }
    byFile[file] = list.map((s) => ({ title: s.title, anchor: s.anchor, text: norm(s.body.join("\n")) }));
  }
  const out = {};
  for (const r of Object.values(requirements)) {
    const hit = (byFile[r.file] || []).find((s) => s.text.includes(r.quote));
    if (hit) out[r.id] = { file: r.file, anchor: hit.anchor, title: hit.title };
  }
  return out;
}

// Requirements grouped by spec section, for the popup, in manifest order:
// [{file, anchor, title, rules: [requirement]}].
export function groupRules(requirements, sections, ids) {
  const groups = new Map();
  for (const r of Object.values(requirements)) {
    if (!ids.includes(r.id)) continue;
    const s = sections[r.id] || { file: r.file, anchor: "", title: "" };
    const key = `${s.file}#${s.anchor}`;
    if (!groups.has(key)) groups.set(key, { ...s, rules: [] });
    groups.get(key).rules.push(r);
  }
  return [...groups.values()];
}

// Every target that the model can show, across its cases:
// {json: {catalog, collection, item: Set}, files: Set, lines: [...]}.
// `lines` lists each shown JSON location once per distinct target set, for
// the check that every line has a rule.
export function universe(model) {
  const json = { catalog: new Set(), collection: new Set(), item: new Set() };
  const files = new Set();
  const docs = [];
  const walk = (kind, doc, value, tokens) => {
    if (tokens.length) for (const t of jsonTargets(kind, doc, tokens)) json[kind].add(t);
    if (Array.isArray(value)) value.forEach((x, i) => walk(kind, doc, x, [...tokens, String(i)]));
    else if (value && typeof value === "object") for (const [k, x] of Object.entries(value)) walk(kind, doc, x, [...tokens, k]);
  };
  for (const c of model.cases) {
    const r = resolveCatalog(model, caseSpec(model, c));
    const add = (kind, doc) => { if (doc && Object.keys(doc).length) { docs.push({ case: c.id, kind, doc }); walk(kind, doc, doc, []); } };
    add("catalog", r.catalog);
    for (const col of r.collections) { add("collection", col.stac.collection); add("item", col.stac.item); }
    for (const t of treeTargets(r).values()) for (const x of t) if (x.startsWith("file:")) files.add(x);
  }
  for (const k of KINDS) json[k].add(`${k}:`);
  return { json, files, docs };
}

export function allTargets(model) {
  const u = universe(model);
  return new Set([...u.json.catalog, ...u.json.collection, ...u.json.item, ...u.files, SERVER, READER]);
}

// What the model shows that no requirement names: each file row and each
// JSON line with no rule of its own and none from a parent. Returns the
// first target of each, sorted. A long list points at missing links.
export function unlinked(model, requirements) {
  const idx = indexRequirements(requirements);
  const out = new Set();
  const scalar = (x) => x === null || typeof x !== "object";
  const walk = (kind, doc, value, tokens) => {
    if (tokens.length && !idsForLine(idx, kind, doc, tokens).length) out.add(jsonTargets(kind, doc, tokens)[0]);
    // A list of plain values is one line on the page.
    if (Array.isArray(value)) { if (!value.every(scalar)) value.forEach((x, i) => walk(kind, doc, x, [...tokens, String(i)])); }
    else if (value && typeof value === "object") for (const [k, x] of Object.entries(value)) walk(kind, doc, x, [...tokens, k]);
  };
  for (const c of model.cases) {
    const r = resolveCatalog(model, caseSpec(model, c));
    for (const t of treeTargets(r).values()) if (!idsFor(idx, t).length) out.add(t[0]);
    walk("catalog", r.catalog, r.catalog, []);
    for (const col of r.collections) {
      if (col.stac.collection) walk("collection", col.stac.collection, col.stac.collection, []);
      if (col.stac.item) walk("item", col.stac.item, col.stac.item, []);
    }
  }
  return [...out].sort();
}
