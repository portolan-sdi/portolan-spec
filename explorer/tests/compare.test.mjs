// Unit tests for the side-by-side diff of the compare view.
// Run with `pnpm test` (node --test).

import { test } from "node:test";
import assert from "node:assert/strict";
import { alignDoc, visibleRows, marked, placeOf } from "../app/compare.js";
import { diffSeq } from "../app/diff.js";

const text = (c) => (c ? `${c.pad}${c.key}${c.val}${c.tail}` : null);
const flagged = (rows) => rows.filter(marked).map((r) => [r.l?.flag ?? null, text(r.l)?.trim() ?? null, r.r?.flag ?? null, text(r.r)?.trim() ?? null]);

test("diffSeq puts removed items before added items", () => {
  assert.deepEqual(diffSeq(["a", "b", "c"], ["a", "x", "c"]).map((o) => o.op), ["=", "-", "+", "="]);
});

test("key order, commas, and brackets are not differences", () => {
  const rows = alignDoc({ a: 1, b: { c: [1, 2] }, d: "x" }, { d: "x", b: { c: [1, 2] }, a: 1 });
  assert.deepEqual(flagged(rows), []);
});

test("a changed value marks both sides and nothing else", () => {
  const rows = alignDoc({ id: "c", extent: { bbox: [0, 0, 1, 1] }, href: "./a" }, { id: "c", extent: { bbox: [0, 0, 1, 1] }, href: "s3://b/a" });
  assert.deepEqual(flagged(rows), [["chg", '"href": "./a"', "chg", '"href": "s3://b/a"']]);
});

test("a key that one side has is removed or added", () => {
  const rows = alignDoc({ a: 1, gone: true }, { a: 1, added: { x: 1 } });
  assert.deepEqual(flagged(rows), [
    ["del", '"gone": true', null, null],
    [null, null, "add", '"added": {'],
    [null, null, "add", '"x": 1'],
    [null, null, "add", "}"],
  ]);
});

test("links pair up by rel and columns by name, not by position", () => {
  const left = { links: [{ rel: "self", href: "a" }, { rel: "root", href: "r" }], cols: [{ name: "x", type: "int" }, { name: "y", type: "str" }] };
  const right = { links: [{ rel: "root", href: "r" }, { rel: "self", href: "a2" }], cols: [{ name: "y", type: "str" }, { name: "x", type: "int" }] };
  assert.deepEqual(flagged(alignDoc(left, right)), [["chg", '"href": "a"', "chg", '"href": "a2"']]);
});

test("an object that moved pairs with itself and marks only what differs", () => {
  const cols = [{ name: "h8", type: "string" }];
  const left = { links: [{ rel: "self", href: "c.json" }], assets: { data: { href: "d" }, hex: { href: "./hex/*", title: "The hex table at resolution 8", roles: ["data"], cols } } };
  const right = { links: [{ rel: "self", href: "c.json" }, { rel: "partition", href: "s3://b/hex/*", title: "The hex table at resolution 8", cols }], assets: { data: { href: "d" } } };
  const rows = alignDoc(left, right);
  const moved = rows.filter((r) => r.l?.flag === "move" || r.r?.flag === "move");
  assert.equal(moved[0].l.tag, "was at assets.hex");
  assert.equal(moved[0].r.tag, "moved here");
  const stub = rows.find((r) => r.l?.tag?.startsWith("moved to"));
  assert.equal(stub.l.tag, "moved to links[rel=partition]");
  assert.equal(stub.r, null);
  const inner = flagged(rows).filter(([lf, , rf]) => lf !== "move" && rf !== "move");
  assert.deepEqual(inner, [
    [null, null, "add", '"rel": "partition",'],
    ["chg", '"href": "./hex/*",', "chg", '"href": "s3://b/hex/*",'],
    ["del", '"roles": ["data"],', null, null],
  ]);
  // The title and the columns are the same on both sides, so they carry no mark.
  assert.ok(rows.some((r) => !marked(r) && text(r.r)?.includes('"title"')));
});

test("two unrelated objects are not a move", () => {
  const rows = alignDoc({ assets: { a: { type: "x", title: "A" } } }, { assets: { b: { type: "x", title: "B" } } });
  assert.ok(!rows.some((r) => r.l?.flag === "move" || r.r?.flag === "move"));
  assert.ok(rows.some((r) => r.l?.flag === "del") && rows.some((r) => r.r?.flag === "add"));
});

test("a document that one side lacks is all added", () => {
  const rows = alignDoc(undefined, { a: [1, 2] });
  assert.ok(rows.every((r) => r.l === null && r.r.flag === "add"));
});

test("visibleRows keeps changes, context, and the objects around them", () => {
  const big = Object.fromEntries(Array.from({ length: 20 }, (_v, i) => [`k${i}`, i]));
  const rows = alignDoc({ outer: { ...big, x: 1 } }, { outer: { ...big, x: 2 } });
  const show = visibleRows(rows, 1);
  const shown = [...show].sort((a, b) => a - b).map((i) => text(rows[i].r).trim());
  assert.deepEqual(shown, ["{", '"outer": {', '"k19": 19,', '"x": 2', "}", "}"]);
});

test("placeOf names array members by rel or name", () => {
  const doc = { links: [{ rel: "root" }], table: [{ name: "id" }], list: [3] };
  assert.equal(placeOf(doc, "/links/0"), "links[rel=root]");
  assert.equal(placeOf(doc, "/table/0"), "table[name=id]");
  assert.equal(placeOf(doc, "/list/0"), "list[0]");
});
