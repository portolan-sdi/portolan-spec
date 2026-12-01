// The explorer page. Left: the questions. Right: the catalog that the
// answers produce, as files or as JSON. Point at a row to see the spec
// rules that apply to it. The rules come from `applies_to` in the
// requirements manifest (see targets.js). The page holds no rule links.
//
// Mount: <div id="explorer"
//   data-model="model/index.yaml"            the model index
//   data-requirements="requirements.yaml"    the requirements manifest
//   data-spec-text="../{file}"               the spec Markdown; {file} is a
//                                            requirement's file, {name} its base name
//   data-spec-pages="../"                    the spec site root, for links
//   data-mode="site|local">                  local: reload on file changes

import { loadModel, parseRequirements, resolveCatalog, causesOf, effectiveAnswers, completeAnswers, scopeOf } from "./engine.js";
import { indexRequirements, idsFor, idsForLine, treeTargets, pointerTokens, sectionsOf, groupRules, SERVER, READER } from "./targets.js";
import { validateModel } from "./validate.js";
import { parseHash, toHash } from "./state.js";

const root = document.getElementById("explorer");
const cfg = {
  model: root.dataset.model || "model/index.yaml",
  requirements: root.dataset.requirements || "requirements.yaml",
  specText: root.dataset.specText || "../{file}",
  specPages: root.dataset.specPages || "https://spec.portolan-sdi.org/next/",
  local: root.dataset.mode === "local",
};

const esc = (s) => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const abs = (u) => new URL(u, location.href).href;
const fetchText = async (u) => {
  const r = await fetch(u, { cache: "no-store" });
  if (!r.ok) throw new Error(`${r.status} ${r.statusText}: ${u}`);
  return r.text();
};

let model = null;
let requirements = {};
let reqIndex = new Map();   // target → requirement IDs
let sections = {};          // requirement ID → {file, anchor, title}
let errors = [];
let state = { catalog: {}, collections: [{}] };
let result = null;

// The anchor that the site makes from a heading.
const slug = (t) => t.toLowerCase().replace(/[^\w\s-]/g, "").trim().replace(/\s/g, "-");

// ------------------------------------------------------------ loading

async function load() {
  errors = [];
  try {
    const reqText = await fetchText(abs(cfg.requirements));
    requirements = parseRequirements(reqText);
    reqIndex = indexRequirements(requirements);
    model = await loadModel(abs(cfg.model), fetchText);
    errors.push(...validateModel(model, requirements));
    const files = [...new Set(Object.values(requirements).map((r) => r.file))];
    const texts = {};
    await Promise.all(files.map(async (f) => {
      const u = cfg.specText.replace("{file}", f).replace("{name}", f.split("/").pop().replace(/\.md$/, ""));
      try { texts[f] = await fetchText(abs(u)); } catch { /* refs then show the raw section */ }
    }));
    sections = sectionsOf(requirements, texts, slug);
  } catch (e) {
    errors.push(String(e.message || e));
  }
  readHash();
  render();
}

function readHash() {
  if (!model) return;
  const s = parseHash(location.hash, model);
  state = { catalog: s.catalog, collections: s.collections.length ? s.collections : [{}] };
}

function writeHash() {
  history.replaceState(null, "", toHash(state, model));
}

// ------------------------------------------------------------ render

let side = "files";         // the face of the figure: "files" or "json"
let flipped = false;        // the face changed, so the next render turns it over
let openMulti = null;       // the multi-select that is open, by question key
let openGlobal = false;     // the list of rules for software is open
let pinned = null;          // the path of the row whose rules stay open
let fresh = null;           // {paths}: what the last change added
let pending = null;         // the state before a change
let lastRows = null;        // {main, out}: the tree rows of the last render
let lastTexts = null;       // the JSON lines of the last render, to mark what changed
let view = null;            // per-render lookups

const strip = (pair) => pair.slice(pair.indexOf(":") + 1);
const uniq = (list) => [...new Set(list)];

function render() {
  if (!model) {
    root.innerHTML = `<div class="x-error"><b>The explorer could not load.</b><ul>${errors.map((e) => `<li>${esc(e)}</li>`).join("")}</ul></div>`;
    return;
  }
  try {
    result = resolveCatalog(model, state);
  } catch (e) {
    errors = [...errors, String(e.message || e)];
    result = null;
  }
  fresh = null;
  let gone = null;
  if (pending && result) {
    fresh = { paths: new Set(result.tree.map((n) => n.path).filter((p) => !pending.paths.has(p))) };
    gone = pending.rows;
  }
  pending = null;
  view = result ? buildView(gone) : null;
  if (pinned !== null && !view?.byPath.has(pinned)) pinned = null;

  const focus = document.activeElement?.dataset?.f;
  root.innerHTML = `
    ${errors.length ? `<div class="x-error"><b>The model has ${errors.length} problem${errors.length > 1 ? "s" : ""}.</b> Run <code>pnpm check</code> in explorer/.<ul>${errors.slice(0, 8).map((e) => `<li>${esc(e)}</li>`).join("")}</ul></div>` : ""}
    <div class="x-grid">
      <svg class="x-links" aria-hidden="true"></svg>
      <div class="x-left">${renderLeft()}</div>
      <div class="x-right">${result ? renderFigure() : ""}</div>
    </div>`;
  if (focus) for (const el of root.querySelectorAll("[data-f]")) if (el.dataset.f === focus) { el.focus({ preventScroll: true }); break; }
  if (pinned !== null) showTip(pinned);
}

function before() {
  if (result) pending = { paths: new Set(result.tree.map((n) => n.path)), rows: lastRows };
}

// Rows that the last change removed stay in place for a moment. Each one
// goes after the nearest row before it that is still there.
function withGhosts(list, prev) {
  if (!prev) return list;
  const have = new Set(list.map((r) => r.path));
  const after = new Map();
  let anchor = "^";
  for (const r of prev) {
    if (have.has(r.path)) { anchor = r.path; continue; }
    if (!after.has(anchor)) after.set(anchor, []);
    after.get(anchor).push({ ...r, gone: true, doc: null });
  }
  const out = [...(after.get("^") || [])];
  for (const r of list) out.push(r, ...(after.get(r.path) || []));
  return out;
}

function buildView(gone) {
  const rootRow = { path: "", name: `${result.vars.catalog}/`, depth: 0, dir: true, note: "", fixed: false, from: result.rootFrom, by: result.rootBy };
  // Every block starts with the place its files live, as one full
  // address. The catalog's public address is the first row of the page.
  const base = `${String(result.vars.https_base || "").replace(/\/$/, "")}/`;
  let main = [rootRow, ...result.tree.filter((n) => !n.root).map((n) => ({ ...n, depth: n.depth + 1 }))];
  const out = [];
  const aliases = [];
  const outside = result.tree.filter((n) => n.root);
  for (let i = 0; i < outside.length;) {
    let end = i + 1;
    while (end < outside.length && outside[end].depth > 0) end++;
    const block = outside.slice(i, end);
    i = end;
    // Folders that only lead to the next folder join into one address.
    let k = 0;
    const kids = (at) => block.filter((n, x) => x > at && n.depth === block[at].depth + 1 && n.path.startsWith(block[at].path)).length;
    while (k + 1 < block.length && !block[k].note && kids(k) === 1) k++;
    const head = { ...block[k], name: block[k].path, depth: 0 };
    const rest = block.slice(k + 1).map((n) => ({ ...n, depth: n.depth - block[k].depth }));
    // The model gives the catalog folder its addresses. The public one
    // ({https_base}) is the first row. Any other, such as s3://, goes
    // under it, above the files.
    const same = !rest.length && head.dir && block[k].name.replace(/\/$/, "") === result.vars.catalog;
    // An address is a place, not a file. It goes in a bar above its files,
    // and the files start at the left edge.
    head.addr = true;
    const up = (list) => list.map((n) => ({ ...n, depth: n.depth - 1 }));
    if (same && head.path === base) main[0] = { ...rootRow, addr: true, name: head.name, note: head.note, from: [...rootRow.from, ...head.from], by: [...rootRow.by, ...head.by] };
    else if (same) aliases.push(head);
    else out.push(head, ...up(rest));
  }
  if (main[0].addr) main = [main[0], ...aliases, ...main.slice(1).map((n) => ({ ...n, depth: n.depth - 1 }))];
  else main = [main[0], ...aliases.map((n) => ({ ...n, addr: false })), ...main.slice(1)];
  const byPath = new Map();
  const whenOf = new Map(model.contributions.map((c) => [c.id, c.when]));
  const targets = treeTargets(result);
  for (const n of [...main, ...out]) {
    n.cids = uniq([...(n.from || []), ...(n.by || []).map(strip)]);
    // An address bar is the storage location. Any other row is a file.
    n.rids = idsFor(reqIndex, n.addr ? [SERVER] : targets.get(n.path) || []);
    // A question accounts for a file when every contribution behind the
    // file has a condition. One without a condition puts it in every catalog.
    const added = n.cids.length > 0 && n.cids.every((id) => whenOf.get(id));
    n.keys = added ? causesOf(model, result, n.by).map((c) => c.key) : [];
    byPath.set(n.path, n);
  }
  // The JSON face: each document as lines. A line takes the contributions
  // that wrote its JSON pointer, or those of the nearest parent that has any.
  const docs = [];
  const texts = new Set();
  for (const n of [...main, ...out]) {
    if (!n.doc) continue;
    const i = n.doc.index;
    const prov = n.doc.type === "catalog" ? result.catalogProv : result.collections[i].prov[n.doc.type];
    const pairs = (cids) => (n.doc.type === "catalog"
      ? cids.flatMap((id) => result.collections.flatMap((c, x) => (c.active.includes(id) ? [`${x}:${id}`] : [])))
      : cids.map((id) => `${i}:${id}`));
    const doc = docOf(result, n);
    const lines = jsonLines(doc, prov).map((l) => {
      const id = `${n.path}#${l.ptr}${l.close ? "#end" : ""}`;
      const added = l.cids.length > 0 && l.cids.every((cid) => whenOf.get(cid));
      const rids = l.ptr ? idsForLine(reqIndex, n.doc.type, doc, pointerTokens(l.ptr)) : idsFor(reqIndex, [`${n.doc.type}:`]);
      const row = { path: id, name: l.text.trim(), text: l.text, cids: l.cids, rids, keys: added ? causesOf(model, result, pairs(l.cids)).map((c) => c.key) : [], doc: null };
      row.isNew = Boolean(lastTexts) && Boolean(gone) && !lastTexts.has(`${id}|${l.text}`);
      texts.add(`${id}|${l.text}`);
      byPath.set(id, row);
      return row;
    });
    docs.push({ path: n.path, lines });
  }
  lastTexts = texts;
  const rows = { main: withGhosts(main, gone?.main), out: withGhosts(out, gone?.out) };
  lastRows = { main, out };
  return { rows, byPath, docs };
}

const ptrKey = (k) => String(k).replace(/~/g, "~0").replace(/\//g, "~1");

// Serializes a document to lines of text: [{text, ptr, cids, close}].
function jsonLines(doc, prov) {
  const out = [];
  const walk = (v, ptr, pad, key, comma, parent) => {
    const cids = prov[ptr] || parent;
    const head = `${pad}${key}`;
    const scalar = (x) => x === null || typeof x !== "object";
    if (scalar(v)) { out.push({ text: `${head}${JSON.stringify(v)}${comma}`, ptr, cids }); return; }
    const isList = Array.isArray(v);
    const entries = isList ? v.map((x, i) => [i, x]) : Object.entries(v);
    const [open, close] = isList ? ["[", "]"] : ["{", "}"];
    if (!entries.length || (isList && v.every(scalar))) {
      out.push({ text: `${head}${isList ? JSON.stringify(v).replace(/,/g, ", ") : "{}"}${comma}`, ptr, cids });
      return;
    }
    out.push({ text: `${head}${open}`, ptr, cids });
    entries.forEach(([k, x], i) => walk(x, `${ptr}/${ptrKey(k)}`, `${pad}  `, isList ? "" : `${JSON.stringify(k)}: `, i < entries.length - 1 ? "," : "", cids));
    out.push({ text: `${pad}${close}${comma}`, ptr, cids, close: true });
  };
  walk(doc, "", "", "", "", []);
  return out;
}

function answersFor(scope, index) {
  const cat = completeAnswers(model, { ...state.catalog });
  return scope === "cat" ? cat : completeAnswers(model, { ...cat, ...state.collections[index] });
}

const groupRank = (q) => {
  const i = (model.groups || []).findIndex((g) => g.id === q.group);
  return i < 0 ? 99 : i;
};

function partQuestions(scope, index) {
  const want = scope === "cat" ? "catalog" : "collection";
  const answers = answersFor(scope, index);
  return effectiveAnswers(model, answers).visible
    .filter((v) => scopeOf(v.question) === want)
    .map((v, n) => ({ ...v, n, key: scope === "cat" ? `cat::${v.question.id}` : `c:${index}:${v.question.id}`, scope, index }))
    .sort((a, b) => groupRank(a.question) - groupRank(b.question) || a.n - b.n);
}

function parts() {
  const many = state.collections.length > 1;
  // The spec's own terms: one catalog, which holds collections.
  const out = [{ title: "Catalog", scope: "cat", index: 0 }];
  for (let i = 0; i < state.collections.length; i++) out.push({ title: many ? `Collection ${i + 1}` : "Collection", scope: "c", index: i });
  return out.map((p) => ({ ...p, questions: partQuestions(p.scope, p.index) }));
}

// One question: a label and a dropdown. A "many" question has a dropdown
// of checkboxes. An option's hint is its tooltip.
function renderQuestion(part, entry) {
  const q = entry.question;
  const name = `${part.scope}:${part.index}:${q.id}`;
  const id = `x-q-${name.replace(/[^\w-]/g, "-")}`;
  const have = new Set([].concat(entry.answer ?? []));
  const tip = (o) => (o.hint ? ` title="${esc(o.hint)}"` : "");
  const label = (o) => `${esc(o.label)}${o.status === "incubating" ? " (incubating)" : ""}`;
  let control;
  if (q.kind === "many") {
    const chosen = q.options.filter((o) => have.has(o.id)).map((o) => o.label).join(", ") || "None";
    control = `<details class="x-multi" data-multi="${esc(entry.key)}"${openMulti === entry.key ? " open" : ""}>
      <summary id="${id}" data-f="m|${esc(name)}" aria-label="${esc(q.text)}: ${esc(chosen)}">${esc(chosen)}</summary>
      <div class="x-multi-list">${q.options.map((o) => `<label${tip(o)}><input type="checkbox" data-toggle="${esc(name)}" value="${esc(o.id)}" data-f="o|${esc(name)}|${esc(o.id)}"${have.has(o.id) ? " checked" : ""}>${label(o)}</label>`).join("")}</div>
    </details>`;
  } else {
    control = `<select id="${id}" data-pick="${esc(name)}" data-f="s|${esc(name)}">${q.options.map((o) => `<option value="${esc(o.id)}"${tip(o)}${have.has(o.id) ? " selected" : ""}>${label(o)}</option>`).join("")}</select>`;
  }
  return `<div class="x-q" data-key="${esc(entry.key)}"${q.hint ? ` title="${esc(q.hint)}"` : ""}><label for="${id}">${esc(q.text)}</label>${control}</div>`;
}

function renderLeft() {
  const many = state.collections.length > 1;
  const html = parts().map((p) => {
    const remove = p.scope === "c" && many ? `<button type="button" class="x-act" data-remove="${p.index}" data-f="rm|${p.index}">Remove</button>` : "";
    return `<fieldset class="x-part"><legend><span>${esc(p.title)}</span>${remove}</legend>${p.questions.map((e) => renderQuestion(p, e)).join("")}</fieldset>`;
  }).join("");
  return `${html}<div class="x-done"><button type="button" class="x-act" data-add data-f="add">Add a collection</button><button type="button" class="x-act" data-reset data-f="reset">Start over</button></div>`;
}

function breaksOf(ids) {
  const out = [];
  for (const c of model.contributions) {
    if (!ids.includes(c.id)) continue;
    for (const id of c.breaks || []) if (!out.includes(id)) out.push(id);
  }
  return out;
}

const docOf = (r, n) => (n.doc.type === "catalog" ? r.catalog : r.collections[n.doc.index]?.stac[n.doc.type]);

function cells(rows, i) {
  const d = rows[i].depth;
  const later = (level) => {
    for (let j = i + 1; j < rows.length; j++) {
      if (rows[j].gone) continue;
      if (rows[j].depth < level) return false;
      if (rows[j].depth === level) return true;
    }
    return false;
  };
  let out = "";
  for (let k = 1; k <= d; k++) out += `<span class="x-cell ${k < d ? (later(k) ? "pipe" : "") : later(d) ? "tee" : "elbow"}"></span>`;
  return out;
}

const dirName = (n) => `${n.name}${n.dir && !n.name.endsWith("/") ? "/" : ""}`;

function renderFigure() {
  const html = (list) => list.map((n, i) => {
    const inner = `${cells(list, i)}<span class="x-name">${esc(dirName(n))}</span>${n.note && !n.addr ? `<span class="x-lead"></span><span class="x-note">${esc(n.note)}</span>` : ""}`;
    if (n.gone) return `<li class="x-row is-gone${n.addr ? " is-addr" : ""}" aria-hidden="true"><span class="x-row-btn">${inner}</span></li>`;
    const broken = breaksOf(n.cids).length > 0;
    const cls = ["x-row", n.addr ? "is-addr" : "", broken ? "is-broken" : "", fresh?.paths.has(n.path) ? "is-new" : ""].filter(Boolean).join(" ");
    return `<li class="${cls}" data-path="${esc(n.path)}" data-causes="${esc(n.keys.join(" "))}"><button type="button" class="x-row-btn" data-file="${esc(n.path)}" data-f="row|${esc(n.path)}" aria-expanded="${pinned === n.path}">${inner}</button></li>`;
  }).join("");
  const { main, out } = view.rows;
  const face = (id, label) => `<button type="button" class="x-face" data-side="${id}" data-f="side|${id}" aria-pressed="${side === id}">${label}</button>`;
  const faces = `<div class="x-faces">${face("files", "Files")}${face("json", "JSON")}</div>`;
  // Rules for the products that consume a catalog. They are not about
  // anything in the catalog, so they sit in their own box, below it.
  const readers = idsFor(reqIndex, [READER]);
  const global = readers.length ? `<details class="x-global"${openGlobal ? " open" : ""}><summary data-f="global">Click to view separate conformance rules for products that consume Portolan catalogs.</summary>${rulesHtml(readers)}</details>` : "";
  const turn = flipped ? " is-turned" : "";
  flipped = false;
  if (side === "json") {
    // The other face: every STAC document the answers produce, in tree
    // order. Each line is a row, so it tints and opens its rules as a file does.
    const line = (l) => `<li class="x-row x-jline${l.isNew ? " is-new" : ""}" data-path="${esc(l.path)}" data-causes="${esc(l.keys.join(" "))}"><button type="button" class="x-row-btn" data-file="${esc(l.path)}" data-f="row|${esc(l.path)}" aria-expanded="${pinned === l.path}"><span class="x-name">${esc(l.text)}</span></button></li>`;
    return `${faces}<div class="x-fig is-json${turn}">${view.docs.map((d) => `<section class="x-doc" data-doc-path="${esc(d.path)}"><h3>${esc(d.path)}</h3><ul class="x-tree">${d.lines.map(line).join("")}</ul></section>`).join("")}<div class="x-tip" role="dialog" aria-label="Spec rules" hidden></div></div>${global}`;
  }
  return `${faces}<div class="x-fig${turn}"><div class="x-fig-body"><ul class="x-tree">${html(main)}</ul>${out.length ? `<ul class="x-tree x-tree-out">${html(out)}</ul>` : ""}</div><div class="x-tip" role="dialog" aria-label="Spec rules" hidden></div></div>${global}`;
}

function inlineMd(text) {
  return esc(text)
    .replace(/`([^`]+)`/g, "<code>$1</code>")
    .replace(/\[([^\]]+)\]\((https?:[^)\s]+)\)/g, '<a href="$2" target="_blank" rel="noopener">$1</a>')
    // A link inside the spec page has no target here, so only its text stays.
    .replace(/\[([^\]]+)\]\([^)\s]+\)/g, "$1");
}

// ------------------------------------------------------------ rules of a row

const pageOf = (file) => `${cfg.specPages}${file.replace(/\.md$/, "/")}`;

// Only what the spec holds: section headings, rule IDs, severities, and
// rule text. Each heading and ID links to the spec. A long list shows its
// headings first, and each heading opens its rules.
function rulesHtml(ids, broken = new Set()) {
  const groups = groupRules(requirements, sections, ids);
  const open = ids.length <= 4 ? " open" : "";
  return groups.map((g) => {
    const head = g.anchor ? `<a href="${esc(`${pageOf(g.file)}#${g.anchor}`)}" target="_blank" rel="noopener">${esc(g.title)}</a>` : esc(g.title || g.file.split("/").pop());
    return `<details class="x-sec"${open}><summary><span class="x-sec-title">${head}</span><span class="x-count">${g.rules.length}</span></summary>${g.rules.map((r) => `
      <p class="x-rule${broken.has(r.id) ? " is-broken" : ""}"><a href="${esc(`${cfg.specPages}requirements/#${r.id.toLowerCase()}`)}" target="_blank" rel="noopener">${esc(r.id)}</a> <span class="x-sev">${esc([r.severity, r.status === "incubating" ? "incubating" : "", broken.has(r.id) ? "broken" : ""].filter(Boolean).join(", "))}</span><br>${inlineMd(r.quote)}</p>`).join("")}</details>`;
  }).join("");
}

function tipHtml(n) {
  const broken = breaksOf(n.cids);
  const doc = n.doc ? `<button type="button" class="x-act" data-doc="${esc(n.path)}">JSON</button>` : "";
  return doc + rulesHtml(uniq([...n.rids, ...broken]), new Set(broken));
}

let tipPath = null;
let tipTimer = 0;

function showTip(path) {
  clearTimeout(tipTimer);
  const tip = root.querySelector(".x-tip");
  const n = view?.byPath.get(path);
  const row = [...root.querySelectorAll(".x-row")].find((el) => el.dataset.path === path);
  const html = n && row && tip ? tipHtml(n) : "";
  if (!html) { hideTip(true); return; }
  if (tipPath !== path || tip.hidden) { tip.innerHTML = html; tip.scrollTop = 0; }
  tipPath = path;
  tip.hidden = false;
  tip.classList.toggle("is-pinned", pinned === path);
  const fig = tip.parentElement.getBoundingClientRect();
  const btn = row.querySelector(".x-row-btn").getBoundingClientRect();
  const name = row.querySelector(".x-name").getBoundingClientRect();
  const width = Math.min(460, fig.width - 16);
  const left = Math.max(8, Math.min(name.left - fig.left, fig.width - width - 8));
  tip.style.width = `${width}px`;
  tip.style.left = `${left}px`;
  const below = window.innerHeight - btn.bottom;
  const h = tip.offsetHeight;
  const up = below < h + 8 && btn.top > below;
  tip.style.top = up ? "" : `${btn.bottom - fig.top}px`;
  tip.style.bottom = up ? `${fig.bottom - btn.top}px` : "";
  tip.style.maxHeight = `${Math.max(160, (up ? btn.top : below) - 12)}px`;
}

function hideTip(now) {
  clearTimeout(tipTimer);
  const close = () => {
    const tip = root.querySelector(".x-tip");
    if (tip) tip.hidden = true;
    tipPath = null;
    if (pinned !== null) showTip(pinned);
  };
  if (now) close(); else tipTimer = setTimeout(close, 180);
}

function clearTint() {
  for (const el of root.querySelectorAll(".is-tint")) el.classList.remove("is-tint");
  drawLinks();
}

// Joins the tinted questions to the tinted files with a line in the gap
// between the columns: out of each question, along a vertical run, and
// into each row.
function drawLinks() {
  const svg = root.querySelector(".x-links");
  if (!svg) return;
  const qs = [...root.querySelectorAll(".x-q.is-tint")];
  const rows = [...root.querySelectorAll(".x-row.is-tint .x-row-btn")];
  const fig = root.querySelector(".x-fig")?.getBoundingClientRect();
  if (!qs.length || !rows.length || !fig || getComputedStyle(svg).display === "none") { svg.innerHTML = ""; return; }
  const grid = svg.parentElement.getBoundingClientRect();
  svg.setAttribute("width", grid.width);
  svg.setAttribute("height", grid.height);
  const px = (v) => Math.round(v) + 0.5;
  const mid = (r) => px(r.top + r.height / 2 - grid.top);
  const from = qs.map((el) => el.getBoundingClientRect());
  const right = Math.max(...from.map((r) => r.right));
  const busX = px((right + fig.left) / 2 - grid.left);
  const ys = [...from.map(mid), ...rows.map((el) => mid(el.getBoundingClientRect()))];
  let d = `M${busX} ${Math.min(...ys)}V${Math.max(...ys)}`;
  for (const r of from) d += `M${px(r.right - grid.left)} ${mid(r)}H${busX}`;
  for (const el of rows) d += `M${busX} ${mid(el.getBoundingClientRect())}H${px(fig.left - grid.left)}`;
  svg.innerHTML = `<path d="${d}"/>`;
}

// Pointing at a question tints the files it accounts for. Pointing at a
// file tints its questions and opens its rules.
root.addEventListener("mouseover", (e) => {
  if (e.target.closest(".x-tip")) { clearTimeout(tipTimer); return; }
  clearTint();
  const t = e.target.closest(".x-q, .x-row:not(.is-gone)");
  if (!t) { if (tipPath !== null && tipPath !== pinned) hideTip(); return; }
  const tint = (sel) => root.querySelectorAll(sel).forEach((el) => el.classList.add("is-tint"));
  t.classList.add("is-tint");
  if (t.dataset.key) {
    tint(`.x-row[data-causes~="${CSS.escape(t.dataset.key)}"]`);
    drawLinks();
    if (tipPath !== null && tipPath !== pinned) hideTip();
    return;
  }
  for (const k of t.dataset.causes.split(" ").filter(Boolean)) tint(`.x-q[data-key="${CSS.escape(k)}"]`);
  drawLinks();
  showTip(t.dataset.path);
});
root.addEventListener("mouseleave", () => { clearTint(); if (tipPath !== pinned) hideTip(); });

function setAnswer(name, value) {
  const [scope, i, qid] = name.split(":");
  const target = scope === "cat" ? state.catalog : state.collections[Number(i)];
  target[qid] = value;
}

root.addEventListener("change", (e) => {
  const t = e.target;
  if (t.matches("select[data-pick]")) { before(); setAnswer(t.dataset.pick, t.value); writeHash(); render(); return; }
  if (t.matches("input[data-toggle]")) {
    const boxes = root.querySelectorAll(`input[data-toggle="${CSS.escape(t.dataset.toggle)}"]`);
    before();
    setAnswer(t.dataset.toggle, [...boxes].filter((b) => b.checked).map((b) => b.value));
    writeHash();
    render();
  }
});

root.addEventListener("toggle", (e) => {
  if (e.target.matches?.("details.x-global")) { openGlobal = e.target.open; return; }
  const d = e.target.closest?.("details.x-multi");
  if (!d) return;
  if (d.open) {
    openMulti = d.dataset.multi;
    for (const other of root.querySelectorAll("details.x-multi[open]")) if (other !== d) other.open = false;
  } else if (openMulti === d.dataset.multi) openMulti = null;
}, true);

document.addEventListener("click", (e) => {
  if (!e.target.closest?.("details.x-multi")) for (const d of root.querySelectorAll("details.x-multi[open]")) d.open = false;
  if (pinned !== null && !e.target.closest?.(".x-tip, .x-row")) { pinned = null; hideTip(true); root.querySelectorAll('.x-row-btn[aria-expanded="true"]').forEach((b) => b.setAttribute("aria-expanded", "false")); }
});

root.addEventListener("click", (e) => {
  const t = e.target.closest("button");
  if (!t) return;
  if (t.dataset.doc !== undefined) {
    // Turns the figure over to its JSON face, at this document.
    side = "json"; flipped = true; pinned = null; tipPath = null;
    render();
    const doc = [...root.querySelectorAll(".x-doc")].find((el) => el.dataset.docPath === t.dataset.doc);
    doc?.scrollIntoView({ block: "nearest" });
    return;
  }
  if (t.dataset.side) {
    if (side === t.dataset.side) return;
    side = t.dataset.side; flipped = true; pinned = null; tipPath = null;
    render(); return;
  }
  if (t.dataset.file !== undefined) {
    pinned = pinned === t.dataset.file ? null : t.dataset.file;
    root.querySelectorAll(".x-row-btn").forEach((b) => b.setAttribute("aria-expanded", String(b.dataset.file === pinned)));
    if (pinned === null) hideTip(true); else showTip(pinned);
    return;
  }
  if (t.dataset.remove !== undefined) { before(); state.collections.splice(Number(t.dataset.remove), 1); writeHash(); render(); return; }
  if (t.hasAttribute("data-add")) { before(); state.collections.push({}); writeHash(); render(); return; }
  if (t.hasAttribute("data-reset")) { before(); state = { catalog: {}, collections: [{}] }; pinned = null; openMulti = null; writeHash(); render(); }
});

window.addEventListener("keydown", (e) => {
  if (e.key !== "Escape") return;
  for (const d of root.querySelectorAll("details.x-multi[open]")) d.open = false;
  if (pinned !== null || tipPath !== null) { pinned = null; hideTip(true); }
});

window.addEventListener("hashchange", () => { readHash(); render(); });

function fit() {
  root.style.width = "";
  root.style.marginLeft = "";
  const vw = document.documentElement.clientWidth;
  const left = root.getBoundingClientRect().left + window.scrollX;
  // In the site, the page keeps its navigation. The explorer starts at the
  // text column and takes the room of the hidden table of contents.
  const frame = root.closest(".md-main__inner");
  if (frame) {
    const right = Math.min(frame.getBoundingClientRect().right + window.scrollX, vw) - 16;
    if (right - left > root.offsetWidth) root.style.width = `${right - left}px`;
    return;
  }
  const width = Math.min(vw - 32, 1120);
  root.style.width = `${width}px`;
  root.style.marginLeft = `${(vw - width) / 2 - left}px`;
}
window.addEventListener("resize", fit);
window.addEventListener("scroll", drawLinks, { passive: true });
fit();

if (cfg.local && "EventSource" in window) {
  const es = new EventSource("/__events");
  es.addEventListener("reload", () => { before(); load(); });
}

load();
