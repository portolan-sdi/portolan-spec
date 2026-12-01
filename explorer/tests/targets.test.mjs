// Tests for the targets module. Run with `pnpm test` from explorer/.

import test from "node:test";
import assert from "node:assert/strict";
import {
  isTarget, jsonTargets, pointerTokens, fileTarget, treeTargets, indexRequirements,
  idsFor, idsForLine, sectionsOf, groupRules, universe, allTargets, unlinked, SERVER, READER,
} from "../app/targets.js";
import { parseRequirements, resolveCatalog } from "../app/engine.js";

const doc = {
  id: "c",
  links: [{ rel: "self", href: "./collection.json" }, { rel: "agents", href: "./AGENTS.md" }],
  assets: {
    data: { href: "./c.parquet", roles: ["data"], alternate: { s3: { href: "s3://b/c.parquet" } } },
    thumbnail: { href: "./t.png", roles: ["thumbnail", "overview"] },
  },
  "cube:dimensions": { time: { type: "temporal" } },
};

test("a target has one of five forms", () => {
  for (const t of [SERVER, READER, "file:*.parquet", "file:styles/", "catalog:", "item:/assets/*/href", "collection:/links/[rel=self]"]) assert.ok(isTarget(t), t);
  for (const t of ["", "servers", "file:", "file:a b", "collection:assets", "dataset:/id", 3, null]) assert.ok(!isTarget(t), String(t));
});

test("a JSON location has a target for each way to name it", () => {
  assert.deepEqual(jsonTargets("collection", doc, ["id"]), ["collection:/id"]);
  assert.deepEqual(jsonTargets("collection", doc, ["links", "1", "href"]), ["collection:/links/*/href", "collection:/links/[rel=agents]/href"]);
  assert.deepEqual(jsonTargets("collection", doc, ["assets", "thumbnail"]), ["collection:/assets/*", "collection:/assets/[roles=thumbnail]", "collection:/assets/[roles=overview]"]);
  // The keys of `assets` and of `alternate` are names that the publisher chooses.
  assert.deepEqual(jsonTargets("item", doc, ["assets", "data", "alternate", "s3", "href"]), ["item:/assets/*/alternate/*/href", "item:/assets/[roles=data]/alternate/*/href"]);
  assert.deepEqual(jsonTargets("collection", doc, ["cube:dimensions", "time", "type"]), ["collection:/cube:dimensions/*/type"]);
  assert.deepEqual(pointerTokens("/assets/a~1b/x~0y"), ["assets", "a/b", "x~y"]);
  assert.deepEqual(pointerTokens(""), []);
});

test("a file name that the spec fixes stays, and an example name becomes a pattern", () => {
  const n = (name, extra = {}) => ({ name, dir: false, fixed: false, ...extra });
  assert.equal(fileTarget(n("catalog.json", { fixed: true })), "file:catalog.json");
  assert.equal(fileTarget(n("<collection>.parquet")), "file:*.parquet");
  assert.equal(fileTarget(n("<collection>.copc.laz")), "file:*.copc.laz");
  assert.equal(fileTarget(n("part-0.parquet")), "file:*.parquet");
  assert.equal(fileTarget(n("default.json"), "styles"), "file:styles/*.json");
  assert.equal(fileTarget(n("styles", { dir: true, fixed: true })), "file:styles/");
  assert.equal(fileTarget(n("year=<year>", { dir: true })), "file:*=*/");
  assert.equal(fileTarget(n("<collection>.zarr", { dir: true })), "file:*.zarr/");
  assert.equal(fileTarget(n("<collection>", { dir: true })), "file:*/");
});

const model = {
  questions: [],
  examples: { defaults: { catalog: "cat", collection: "c", collection_dir: "{collection}" }, names: [] },
  contributions: [
    { id: "root", title: "root", files: [{ path: "catalog.json", fixed: true }], stac: { catalog: { id: "{catalog}", links: [{ rel: "root", href: "./catalog.json" }] } } },
    { id: "col", title: "col", files: [{ path: "{collection_dir}/collection.json", fixed: true }, { path: "{collection_dir}/{collection}.parquet" }, { path: "https://data.example.org/{catalog}/" }], stac: { collection: { id: "{collection}", assets: { data: { href: "./c.parquet", roles: ["data"] } } } } },
  ],
  cases: [{ id: "one", title: "one", answers: {} }],
};

const manifest = `
requirements:
  - id: PORTO-CORE-001
    severity: MUST
    enforcement: validator
    file: specs/portolan/core.md
    quote: The root MUST be a catalog.
    applies_to: ["catalog:", "file:catalog.json"]
  - id: PORTO-CORE-022
    severity: MUST
    enforcement: validator
    file: specs/portolan/core.md
    quote: An asset MUST have an href.
    applies_to: ["collection:/assets/*"]
  - id: PORTO-CORE-044
    severity: MUST
    enforcement: process
    file: specs/portolan/core.md
    quote: A server MUST support HTTP/1.1.
    applies_to: [server]
  - id: PORTO-FMT-058
    severity: SHOULD
    enforcement: process
    file: specs/portolan/formats.md
    quote: Clients SHOULD render that class as transparent.
    applies_to: [reader]
  - id: PORTO-FMT-005
    severity: SHOULD
    enforcement: process
    file: specs/portolan/formats.md
    quote: Files SHOULD be compressed.
    applies_to: []
`;

test("the manifest gives each row its requirements", () => {
  const reqs = parseRequirements(manifest);
  assert.deepEqual(reqs["PORTO-FMT-005"].applies_to, []);
  const idx = indexRequirements(reqs);
  const r = resolveCatalog(model, { catalog: {}, collections: [{}] });
  const targets = treeTargets(r);
  assert.deepEqual(targets.get("catalog.json"), ["file:catalog.json", "catalog:"]);
  assert.deepEqual(targets.get("c/c.parquet"), ["file:*.parquet"]);
  assert.deepEqual(targets.get("https://data.example.org/"), [SERVER], "the host of an outside address is the storage location");
  assert.deepEqual(idsFor(idx, targets.get("catalog.json")), ["PORTO-CORE-001"]);
  assert.deepEqual(idsFor(idx, [SERVER]), ["PORTO-CORE-044"]);
  assert.deepEqual(idsFor(idx, [READER]), ["PORTO-FMT-058"]);
  const col = r.collections[0].stac.collection;
  assert.deepEqual(idsForLine(idx, "collection", col, ["assets", "data"]), ["PORTO-CORE-022"]);
  assert.deepEqual(idsForLine(idx, "collection", col, ["assets", "data", "href"]), ["PORTO-CORE-022"], "a line with no rule takes its parent's");
  assert.deepEqual(idsForLine(idx, "collection", col, ["id"]), [], "the whole document is not a parent");
});

test("rules group by the spec section that holds the quote", () => {
  const reqs = parseRequirements(manifest);
  const texts = {
    "specs/portolan/core.md": "# Core\n\n## Structure\n\nThe root MUST be\na catalog.\n\n```\n# not a heading\n```\n\n## Assets\n\nAn asset MUST have an href. A server MUST support HTTP/1.1.\n",
    "specs/portolan/formats.md": "# Formats\n\nClients SHOULD render that class as transparent.\n",
  };
  const sections = sectionsOf(reqs, texts, (t) => t.toLowerCase());
  assert.deepEqual(sections["PORTO-CORE-001"], { file: "specs/portolan/core.md", anchor: "structure", title: "Structure" });
  assert.equal(sections["PORTO-CORE-044"].anchor, "assets");
  assert.equal(sections["PORTO-FMT-005"], undefined, "a quote that is in no section");
  const groups = groupRules(reqs, sections, ["PORTO-CORE-044", "PORTO-CORE-001", "PORTO-CORE-022"]);
  assert.deepEqual(groups.map((g) => [g.title, g.rules.map((x) => x.id)]), [["Structure", ["PORTO-CORE-001"]], ["Assets", ["PORTO-CORE-022", "PORTO-CORE-044"]]]);
});

test("the universe lists every target that a case shows", () => {
  const u = universe(model);
  assert.ok(u.files.has("file:*.parquet") && u.files.has("file:collection.json"));
  assert.ok(u.json.collection.has("collection:/assets/[roles=data]/href"));
  assert.ok(u.json.catalog.has("catalog:/links/[rel=root]"));
  const all = allTargets(model);
  for (const t of [SERVER, READER, "catalog:", "collection:", "item:"]) assert.ok(all.has(t), t);
  assert.ok(!all.has("file:versions.json"));
});

test("unlinked lists what no requirement names", () => {
  const list = unlinked(model, parseRequirements(manifest));
  assert.ok(list.includes("file:collection.json") && list.includes("collection:/id"));
  assert.ok(!list.includes("file:catalog.json"), "a requirement names it");
  assert.ok(!list.includes("collection:/assets/*/href"), "its parent has a rule");
});
