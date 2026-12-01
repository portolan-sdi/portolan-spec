// Unit tests for the explorer engine and URL state.
// Run with `pnpm test` (node --test).

import { test } from "node:test";
import assert from "node:assert/strict";
import {
  holds, effectiveAnswers, completeAnswers, exampleVars, fill,
  resolve, resolveCatalog, causesOf, splitAnswers, caseSpec, checkExpect, parentOf,
} from "../app/engine.js";
import { parseHash, toHash } from "../app/state.js";

const model = {
  questions: [
    { id: "host", scope: "catalog", kind: "one", default: "s3", options: [{ id: "s3" }, { id: "https" }] },
    { id: "kind", kind: "one", default: "vector", options: [{ id: "vector" }, { id: "raster" }] },
    { id: "layout", kind: "one", when: { kind: "vector" }, options: [{ id: "one" }, { id: "partitioned" }] },
    { id: "extras", kind: "many", default: [], options: [{ id: "styles" }, { id: "versioned" }] },
  ],
  examples: {
    defaults: { catalog: "cat", catalog_title: "Cat", collection: "c", collection_title: "C", collection_dir: "{collection}", bbox: [0, 1, 2, 3], item_geometry: "{bbox_polygon}" },
    names: [
      { when: { kind: "raster" }, values: { catalog: "rcat", collection: "r" } },
      { when: { layout: "partitioned" }, values: { collection: "big" } },
    ],
  },
  contributions: [
    {
      id: "root", title: "root",
      files: [{ path: "catalog.json", fixed: true, note: "root" }],
      stac: { catalog: { id: "{catalog}", links: [{ rel: "root" }] } },
    },
    {
      id: "col", title: "col",
      files: [{ path: "{collection_dir}/collection.json", fixed: true }],
      stac: { catalog: { links: [{ rel: "child", href: "./{collection_dir}/collection.json" }] }, collection: { id: "{collection}", extent: { spatial: { bbox: ["{bbox}"] } } } },
    },
    {
      id: "license", title: "license",
      stac: { collection: { license: "CC-BY-4.0" } },
    },
    {
      id: "one-file", title: "one file",
      when: { kind: "vector", layout: "one" },
      files: [{ path: "{collection_dir}/{collection}.parquet", note: "data" }],
    },
    {
      id: "partitioned", title: "partitioned",
      when: { layout: "partitioned" },
      files: [{ path: "{collection_dir}/part=*/x.parquet" }, { path: "s3://bucket/big/" }],
      breaks: ["PORTO-FMT-065"],
    },
    { id: "cors", title: "cors", when: { host: "s3" } },
  ],
  cases: [],
};

test("conditions", () => {
  const a = { kind: "vector", extras: ["styles"] };
  assert.equal(holds(null, a), true);
  assert.equal(holds({ kind: "vector" }, a), true);
  assert.equal(holds({ kind: ["raster", "vector"] }, a), true);
  assert.equal(holds({ kind: "raster" }, a), false);
  assert.equal(holds({ extras: "styles" }, a), true);
  assert.equal(holds({ layout: "one" }, a), false, "unanswered matches nothing");
  assert.equal(holds({ not: { layout: "one" } }, a), true);
  assert.equal(holds({ any: [{ kind: "raster" }, { extras: "styles" }] }, a), true);
  assert.equal(holds({ all: [{ kind: "vector" }, { extras: "versioned" }] }, a), false);
  assert.equal(holds({ answered: "kind" }, a), true);
  assert.throws(() => holds([1], a));
});

test("answers: hidden questions drop, defaults fill, scopes split", () => {
  assert.deepEqual(effectiveAnswers(model, { kind: "raster", layout: "one" }).answers, { kind: "raster" });
  assert.deepEqual(completeAnswers(model, {}), { host: "s3", kind: "vector", layout: "one", extras: [] });
  assert.deepEqual(splitAnswers(model, { host: "https", kind: "raster" }), { catalog: { host: "https" }, collection: { kind: "raster" } });
});

test("example vars: order, overrides, raw values, polygons", () => {
  const v = exampleVars(model, { layout: "partitioned" }, { catalog: "x" });
  assert.equal(v.collection, "big");
  assert.equal(v.catalog, "x");
  assert.deepEqual(v.item_geometry.coordinates[0][2], [2, 3]);
  assert.deepEqual(fill({ b: "{bbox}", s: "a {collection}" }, v), { b: [0, 1, 2, 3], s: "a big" });
  assert.equal(fill("{unknown}", v), "{unknown}");
});

test("resolve one collection: files, docs, broken rules, unplaced", () => {
  const r = resolve(model, { host: "s3", kind: "vector", layout: "partitioned", extras: [] });
  assert.deepEqual(r.active, ["root", "col", "license", "partitioned", "cors"]);
  assert.equal(r.docPaths.collection, "big/collection.json");
  assert.deepEqual(r.stac.collection.extent.spatial.bbox, [[0, 1, 2, 3]]);
  assert.deepEqual(r.breaks, ["PORTO-FMT-065"]);
  assert.deepEqual(r.unplaced, ["cors"]);
});

test("resolve a catalog of two datasets", () => {
  const r = resolveCatalog(model, { catalog: { host: "s3" }, collections: [{ kind: "vector" }, { kind: "raster" }, { kind: "vector" }] });
  const paths = r.tree.map((n) => n.path);
  assert.deepEqual(paths, ["catalog.json", "c/", "c/collection.json", "c/c.parquet", "r/", "r/collection.json", "c-2/", "c-2/collection.json", "c-2/c-2.parquet"]);
  assert.equal(r.vars.catalog, "cat", "the first dataset names the catalog");
  assert.equal(r.collections[1].vars.catalog, "cat");
  assert.equal(r.catalog.links.filter((l) => l.rel === "child").length, 3);
  const catNode = r.tree.find((n) => n.path === "catalog.json");
  assert.deepEqual(catNode.doc, { type: "catalog", index: null });
  assert.ok(catNode.from.includes("col"), "contributions that write the catalog JSON count");
  const colNode = r.tree.find((n) => n.path === "r/collection.json");
  assert.deepEqual(colNode.doc, { type: "collection", index: 1 });
  assert.ok(colNode.from.includes("license"));
  assert.deepEqual(r.rootFrom, ["cors"]);
  assert.equal(r.tree.find((n) => n.path === "c/").depth, 0);
});

test("a repeated placeholder name is numbered inside the brackets", () => {
  const m = structuredClone(model);
  m.examples.defaults.collection = "<collection>";
  const r = resolveCatalog(m, { catalog: {}, collections: [{ kind: "vector" }, { kind: "vector" }] });
  assert.ok(r.tree.some((n) => n.path === "<collection-2>/collection.json"));
});

test("causes: the answers each node depends on", () => {
  const r = resolveCatalog(model, { catalog: { host: "s3" }, collections: [{ kind: "vector", layout: "one" }, { kind: "vector", layout: "partitioned" }] });
  const keys = (path) => causesOf(model, r, r.tree.find((n) => n.path === path).by).map((c) => c.key).sort();
  assert.deepEqual(keys("c/c.parquet"), ["c:0:kind", "c:0:layout"]);
  assert.deepEqual(keys("big/part=*/"), ["c:1:layout"], "the second dataset's answers");
  assert.deepEqual(keys("catalog.json"), [], "every catalog has a root");
  assert.deepEqual(causesOf(model, r, r.rootBy).map((c) => c.key), ["cat::host"]);
  assert.equal(causesOf(model, r, r.rootBy)[0].answer, "s3");
});

test("tree: patterns, external roots, parents", () => {
  const r = resolveCatalog(model, { catalog: {}, collections: [{ kind: "vector", layout: "partitioned" }] });
  const byPath = Object.fromEntries(r.tree.map((n) => [n.path, n]));
  assert.equal(byPath["big/part=*/"].pattern, true);
  assert.equal(byPath["s3://bucket/"].depth, 0);
  assert.equal(byPath["s3://bucket/big/"].depth, 1);
  assert.equal(r.tree.at(-1).path, "s3://bucket/big/", "external roots come last");
  assert.equal(parentOf("big/part=*/x.parquet"), "big/part=*/");
  assert.equal(parentOf("s3://bucket/"), "");
});

test("cases and expect", () => {
  const spec = caseSpec(model, { answers: { host: "https", kind: "raster" } });
  assert.deepEqual(spec, { catalog: { host: "https" }, collections: [{ kind: "raster" }] });
  const r = resolveCatalog(model, caseSpec(model, { answers: { kind: "vector", layout: "partitioned" } }));
  assert.deepEqual(checkExpect(r, { files: { present: ["catalog.json"], absent: ["c/c.parquet"] }, breaks: ["PORTO-FMT-065"] }), []);
  assert.equal(checkExpect(r, { breaks: [] }).length, 1, "a break that the case does not expect");
  assert.equal(checkExpect(r, { breaks: ["PORTO-FMT-065", "PORTO-FMT-016"] }).length, 1, "an expected break that is not there");
});

test("URL state round-trips", () => {
  const state = { catalog: { host: "https" }, collections: [{ kind: "vector", extras: ["styles", "versioned"] }, { kind: "raster", extras: [] }] };
  const h = toHash(state, model);
  assert.equal(h, "#host=https&c=kind:vector,extras:styles+versioned&c=kind:raster,extras:-");
  assert.deepEqual(parseHash(h, model), state);
  assert.deepEqual(parseHash("", model), { catalog: {}, collections: [] });
});
