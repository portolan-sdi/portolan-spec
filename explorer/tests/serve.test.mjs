// Tests for the local dev server's --compare option. They start the
// server on a free port and need the repository's git history.
// Run with `pnpm test` (node --test).

import { test, after } from "node:test";
import assert from "node:assert/strict";
import { spawn, execFileSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.resolve(here, "../..");
const serve = path.join(here, "../serve.mjs");

function start(...extra) {
  const child = spawn(process.execPath, [serve, "--port", "0", ...extra], { stdio: ["ignore", "pipe", "pipe"] });
  const ready = new Promise((resolve, reject) => {
    let out = "";
    child.stdout.on("data", (d) => {
      out += d;
      const m = /http:\/\/([\d.]+:\d+)\//.exec(out);
      if (m) resolve(`http://${m[1]}`);
    });
    child.on("exit", (code) => reject(new Error(`server exited with ${code}`)));
  });
  return { child, ready };
}

const server = start("--compare", "HEAD", "--compare", `here=${repo}`);
after(() => server.child.kill());

test("the server lists the versions with their labels", async () => {
  const base = await server.ready;
  const c = await (await fetch(`${base}/__compare`)).json();
  assert.match(c.self, /^Working tree/);
  assert.deepEqual(c.versions, [{ id: "1", label: "HEAD" }, { id: "2", label: "here" }]);
});

test("a git ref version serves the file at that ref", async () => {
  const base = await server.ready;
  const res = await fetch(`${base}/__compare/1/explorer/model/index.yaml`);
  assert.equal(res.status, 200);
  const want = execFileSync("git", ["-C", repo, "show", "HEAD:explorer/model/index.yaml"], { encoding: "utf8" });
  assert.equal(await res.text(), want);
});

test("a folder version serves the file in that folder", async () => {
  const base = await server.ready;
  const res = await fetch(`${base}/__compare/2/explorer/model/index.yaml`);
  assert.equal(res.status, 200);
});

test("a version serves nothing outside it and no hidden paths", async () => {
  const base = await server.ready;
  // URL parsing removes "..", but an encoded slash reaches the server. It
  // must resolve inside the version: explorer/serve.mjs, not a file above.
  const up = "x%2F..%2F..%2F..%2Fexplorer%2Fserve.mjs";
  for (const p of [`__compare/1/${up}`, `__compare/2/${up}`, up]) {
    const res = await fetch(`${base}/${p}`);
    assert.equal(res.status, 200, p);
    assert.match(await res.text(), /Local dev server for the explorer/);
  }
  assert.equal((await fetch(`${base}/__compare/1/x%2F..%2F..%2Fno-such-file`)).status, 404);
  assert.equal((await fetch(`${base}/__compare/2/.git/config`)).status, 404);
  assert.equal((await fetch(`${base}/__compare/9/explorer/index.html`)).status, 404);
});

test("an unknown --compare source stops the server", async () => {
  const bad = start("--compare", "no-such-ref-or-folder-xyz");
  await assert.rejects(bad.ready, /exited with 2/);
});
