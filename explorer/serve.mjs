#!/usr/bin/env node
// Local dev server for the explorer. Node 20 or later, no dependencies.
//
//   node explorer/serve.mjs [--port 8417] [--host 127.0.0.1]
//                           [--compare [label=]<git ref or folder>]...
//
// - Serves the repository root, so the page reads the working tree:
//   /explorer/index.html, /explorer/model/..., /specs/portolan/requirements.yaml
// - Sends a reload event over /__events (server-sent events) when a file
//   under explorer/ or specs/ changes.
// - Each --compare adds another version of the spec for the page to show
//   beside the working tree: a git ref (origin/main, a tag, a branch) or a
//   folder that holds another checkout, such as a worktree. /__compare
//   lists the versions. /__compare/<n>/<path> serves a file of version n.
//   The server reads a ref at each request, so a branch that moves shows
//   on the next reload. It checks each ref every 2 seconds and sends a
//   reload event when one moves.

import http from "node:http";
import { readFile, stat } from "node:fs/promises";
import { statSync, watch } from "node:fs";
import { execFile, execFileSync } from "node:child_process";
import { promisify } from "node:util";
import path from "node:path";
import { fileURLToPath } from "node:url";

const run = promisify(execFile);
const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.resolve(here, "..");

const args = process.argv.slice(2);
const opt = (name, dflt) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 && args[i + 1] ? args[i + 1] : dflt;
};
const port = Number(opt("port", process.env.PORT || 8417));
const host = opt("host", "127.0.0.1");

const git = (...a) => {
  try { return execFileSync("git", ["-C", repo, ...a], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim(); } catch { return null; }
};
const isCheckout = (dir) => {
  try { return statSync(path.join(dir, "explorer/model/index.yaml")).isFile(); } catch { return false; }
};
const isDir = (dir) => {
  try { return statSync(dir).isDirectory(); } catch { return false; }
};

// A version is a folder or a git ref. "label=source" names it. A source
// that contains "=" itself takes no label.
function version(value, n) {
  const tryOne = (label, source) => {
    const dir = path.resolve(source);
    if (isDir(dir)) {
      if (!isCheckout(dir)) throw new Error(`--compare ${value}: ${dir} is not a checkout of this repository (no explorer/model/index.yaml)`);
      return { id: String(n), label: label || path.basename(dir), dir };
    }
    if (git("rev-parse", "--verify", "--quiet", `${source}^{commit}`)) return { id: String(n), label: label || source, ref: source };
    return null;
  };
  const at = value.indexOf("=");
  const found = tryOne("", value) || (at > 0 ? tryOne(value.slice(0, at), value.slice(at + 1)) : null);
  if (!found) throw new Error(`--compare ${value}: not a folder and not a git ref`);
  return found;
}

const compares = [];
try {
  args.forEach((a, i) => { if (a === "--compare" && args[i + 1]) compares.push(version(args[i + 1], compares.length + 1)); });
} catch (e) {
  process.stderr.write(`${e.message}\n`);
  process.exit(2);
}
const branch = git("rev-parse", "--abbrev-ref", "HEAD");
const selfLabel = branch && branch !== "HEAD" ? `Working tree (${branch})` : "Working tree";

const TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".yaml": "text/yaml; charset=utf-8",
  ".yml": "text/yaml; charset=utf-8",
  ".md": "text/markdown; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
};
const typeOf = (p) => TYPES[path.extname(p).toLowerCase()] || "application/octet-stream";
const fail = (msg, code) => Object.assign(new Error(msg), { code });

// The path of a request inside a version, or an error for a hidden file.
// Normalizing an absolute path stops at the root, so ".." cannot leave
// the version.
function inside(p) {
  if (p.endsWith("/")) p += "index.html";
  const rel = path.posix.normalize(p).replace(/^\/+/, "");
  if (rel.split("/").some((s) => s.startsWith(".") || s === "node_modules")) throw fail("hidden path", 404);
  return rel;
}

async function fromDir(dir, rel) {
  const file = path.resolve(dir, rel);
  if (!file.startsWith(dir + path.sep)) throw fail("outside the repository", 403);
  const st = await stat(file).catch(() => null);
  if (!st || !st.isFile()) throw fail("not found", 404);
  return readFile(file);
}

async function fromRef(ref, rel) {
  try {
    const { stdout } = await run("git", ["-C", repo, "cat-file", "blob", `${ref}:${rel}`], { encoding: "buffer", maxBuffer: 64 * 1024 * 1024 });
    return stdout;
  } catch {
    throw fail("not found", 404);
  }
}

const clients = new Set();

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, `http://${req.headers.host || "localhost"}`);
    let p = decodeURIComponent(url.pathname);

    if (p === "/__events") {
      res.writeHead(200, { "content-type": "text/event-stream", "cache-control": "no-store", connection: "keep-alive" });
      res.write("retry: 1000\n\n");
      clients.add(res);
      req.on("close", () => clients.delete(res));
      return;
    }
    if (p === "/") {
      res.writeHead(302, { location: "/explorer/" });
      res.end();
      return;
    }
    if (p === "/__compare") {
      res.writeHead(200, { "content-type": TYPES[".json"], "cache-control": "no-store" });
      res.end(JSON.stringify({ self: selfLabel, versions: compares.map(({ id, label }) => ({ id, label })) }));
      return;
    }
    let source = { dir: repo };
    const m = /^\/__compare\/([^/]+)(\/.*)$/.exec(p);
    if (m) {
      source = compares.find((c) => c.id === m[1]);
      if (!source) throw fail("no such version", 404);
      p = m[2];
    }
    const rel = inside(p);
    const body = source.ref ? await fromRef(source.ref, rel) : await fromDir(source.dir, rel);
    res.writeHead(200, { "content-type": typeOf(rel), "cache-control": "no-store" });
    res.end(body);
  } catch (e) {
    res.writeHead(e.code && Number.isInteger(e.code) ? e.code : 500, { "content-type": "text/plain; charset=utf-8" });
    res.end(String(e.message || e));
  }
});

let pending = null;
function changed(where) {
  clearTimeout(pending);
  pending = setTimeout(() => {
    for (const c of clients) c.write(`event: reload\ndata: ${JSON.stringify({ where })}\n\n`);
    process.stdout.write(`changed: ${where} → reload\n`);
  }, 120);
}
// A watcher can fail when a watched folder is deleted. Restart it, so the
// server keeps running while files move.
function watchDir(dir, from) {
  try {
    const w = watch(path.join(from, dir), { recursive: true }, (_ev, f) => {
      if (f && !String(f).includes("node_modules")) changed(path.join(from, dir, String(f)));
    });
    w.on("error", () => { w.close(); setTimeout(() => watchDir(dir, from), 500); });
  } catch {
    setTimeout(() => watchDir(dir, from), 500);
  }
}
for (const from of [repo, ...compares.filter((c) => c.dir).map((c) => c.dir)]) {
  watchDir("explorer", from);
  watchDir("specs", from);
}
const refs = compares.filter((c) => c.ref);
if (refs.length) {
  const heads = new Map(refs.map((c) => [c.id, git("rev-parse", `${c.ref}^{commit}`)]));
  setInterval(() => {
    for (const c of refs) {
      const now = git("rev-parse", `${c.ref}^{commit}`);
      if (now !== heads.get(c.id)) { heads.set(c.id, now); changed(c.ref); }
    }
  }, 2000).unref();
}

server.listen(port, host, () => {
  process.stdout.write(`explorer: http://${host}:${server.address().port}/explorer/\n`);
  for (const c of compares) process.stdout.write(`compare ${c.id}: ${c.label} ← ${c.ref ? `git ref ${c.ref}` : c.dir}\n`);
});
