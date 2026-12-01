#!/usr/bin/env node
// Local dev server for the explorer. Node 20 or later, no dependencies.
//
//   node explorer/serve.mjs [--port 8417] [--host 127.0.0.1]
//
// - Serves the repository root, so the page reads the working tree:
//   /explorer/index.html, /explorer/model/..., /specs/portolan/requirements.yaml
// - Sends a reload event over /__events (server-sent events) when a file
//   under explorer/ or specs/ changes.

import http from "node:http";
import { readFile, stat } from "node:fs/promises";
import { watch } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.resolve(here, "..");

const args = process.argv.slice(2);
const opt = (name, dflt) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 && args[i + 1] ? args[i + 1] : dflt;
};
const port = Number(opt("port", process.env.PORT || 8417));
const host = opt("host", "127.0.0.1");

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

    if (p.endsWith("/")) p += "index.html";
    const file = path.resolve(repo, "." + p);
    if (!file.startsWith(repo + path.sep)) throw Object.assign(new Error("outside the repository"), { code: 403 });
    const rel = path.relative(repo, file);
    if (rel.split(path.sep).some((s) => s.startsWith(".") || s === "node_modules")) throw Object.assign(new Error("hidden path"), { code: 404 });
    const st = await stat(file).catch(() => null);
    if (!st || !st.isFile()) throw Object.assign(new Error("not found"), { code: 404 });
    res.writeHead(200, { "content-type": typeOf(file), "cache-control": "no-store" });
    res.end(await readFile(file));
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
function watchDir(dir) {
  try {
    const w = watch(path.join(repo, dir), { recursive: true }, (_ev, f) => {
      if (f && !String(f).includes("node_modules")) changed(path.join(dir, String(f)));
    });
    w.on("error", () => { w.close(); setTimeout(() => watchDir(dir), 500); });
  } catch {
    setTimeout(() => watchDir(dir), 500);
  }
}
watchDir("explorer");
watchDir("specs");

server.listen(port, host, () => {
  process.stdout.write(`explorer: http://${host}:${port}/explorer/\n`);
});
