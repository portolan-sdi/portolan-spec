#!/usr/bin/env node
// Prints every target that the explorer can show. A requirement's
// `applies_to` in specs/portolan/requirements.yaml takes its values from
// this list. Run with `pnpm targets` from explorer/. Add `--json` for JSON.
// `--unlinked` prints only the targets that no requirement names yet.
// `--unshown` prints the targets in the manifest that no case shows.

import { readFile } from "node:fs/promises";
import { fileURLToPath, pathToFileURL } from "node:url";
import path from "node:path";
import { loadModel, parseRequirements } from "./app/engine.js";
import { universe, unlinked, SERVER, READER } from "./app/targets.js";
import { coverage } from "./app/validate.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const readText = (url) => readFile(fileURLToPath(url), "utf8");
const model = await loadModel(pathToFileURL(path.join(here, "model/index.yaml")).href, readText);
const u = universe(model);
const requirements = parseRequirements(await readFile(path.join(here, "../specs/portolan/requirements.yaml"), "utf8"));
const list = process.argv.includes("--unshown") ? coverage(model, requirements).unshown : process.argv.includes("--unlinked") ? unlinked(model, requirements) : [
  SERVER,
  READER,
  ...[...u.files].sort(),
  ...[...u.json.catalog].sort(),
  ...[...u.json.collection].sort(),
  ...[...u.json.item].sort(),
];
process.stdout.write((process.argv.includes("--json") ? JSON.stringify(list, null, 2) : list.join("\n")) + "\n");
