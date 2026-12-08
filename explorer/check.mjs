#!/usr/bin/env node
// Checks the explorer model. Run with `pnpm check` from explorer/.
//
// It fails when:
// - a question, contribution, or case has a bad shape
// - a requirement's `applies_to` holds a malformed target
// - a requirement's quote is in no section of its spec file
// - a case's `expect` block does not match its result
// - a generated catalog, collection, or item fails the Portolan JSON schema
//   at the version in stac/package.json, unless the case sets
//   `expect.schema: invalid` (then it must fail)
// - examples.yaml `profile_uri` does not match that version
//
// It imports the same engine modules as the page.

import { readFile } from "node:fs/promises";
import { fileURLToPath, pathToFileURL } from "node:url";
import path from "node:path";
import Ajv from "ajv";
import { loadModel, parseRequirements, resolveCatalog } from "./app/engine.js";
import { validateModel, coverage, validateCases } from "./app/validate.js";
import { sectionsOf, unlinked } from "./app/targets.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.resolve(here, "..");
const readText = (url) => readFile(fileURLToPath(url), "utf8");

const errors = [];
const say = (s) => process.stdout.write(s + "\n");

const requirements = parseRequirements(await readFile(path.join(repo, "specs/portolan/requirements.yaml"), "utf8"));
const model = await loadModel(pathToFileURL(path.join(here, "model/index.yaml")).href, readText);

const version = JSON.parse(await readFile(path.join(repo, "stac/package.json"), "utf8")).version;
const profileUri = `https://schemas.portolan-sdi.org/portolan/v${version}/schema.json`;
if (model.examples?.defaults?.profile_uri !== profileUri) errors.push(`examples.yaml: profile_uri must be ${profileUri}`);

errors.push(...validateModel(model, requirements));
const cov = coverage(model, requirements);
errors.push(...cov.errs);
const { errs: caseErrs, results } = validateCases(model);
errors.push(...caseErrs);

// The popup groups rules by spec section, so each quote must be in one.
const texts = {};
for (const f of new Set(Object.values(requirements).map((r) => r.file))) texts[f] = await readFile(path.join(repo, f), "utf8");
const sections = sectionsOf(requirements, texts, (t) => t);
for (const r of Object.values(requirements)) if (!sections[r.id]) errors.push(`${r.id}: quote is in no section of ${r.file}`);

// The page opens with default answers, so they must resolve.
try { resolveCatalog(model, { catalog: {}, collections: [{}] }); } catch (e) { errors.push(`default answers: ${e.message}`); }

const ajv = new Ajv({ allErrors: true, strict: false });
const schema = JSON.parse(await readFile(path.join(repo, "stac/json-schema/schema.json"), "utf8"));
const validate = ajv.compile(schema);
let checkedDocs = 0;
for (const { case: c, result } of results) {
  const wantInvalid = c.expect?.schema === "invalid";
  let anyInvalid = false;
  const docs = [["catalog", result.catalog]];
  result.collections.forEach((r, i) => { docs.push([`collection ${i + 1}`, r.stac.collection], [`item ${i + 1}`, r.stac.item]); });
  for (const [name, obj] of docs) {
    if (!obj || !Object.keys(obj).length) continue;
    checkedDocs++;
    if (!validate(obj)) {
      anyInvalid = true;
      if (!wantInvalid) {
        const detail = validate.errors.slice(0, 4).map((e) => `${e.instancePath || "/"} ${e.message}`).join("; ");
        errors.push(`case ${c.id}: ${name} fails the v${version} schema: ${detail}`);
      }
    }
  }
  if (wantInvalid && !anyInvalid) errors.push(`case ${c.id}: expect.schema is invalid, but every document passes`);
}

say(`explorer model: ${model.questions.length} questions, ${model.contributions.length} contributions, ${model.cases.length} cases`);
say(`requirements: ${cov.linked} with targets, ${cov.empty} with none, ${cov.total} in the manifest`);
say(`targets that no case shows: ${cov.unshown.length} (list them with \`pnpm targets --unshown\`)`);
say(`rows that no requirement names: ${unlinked(model, requirements).length} kinds (list them with \`pnpm targets --unlinked\`)`);
say(`schema v${version}: ${checkedDocs} generated documents checked`);

if (errors.length) {
  for (const e of errors) say(`✗ ${e}`);
  say(`${errors.length} problem${errors.length > 1 ? "s" : ""}`);
  process.exit(1);
}
say("✓ explorer model is consistent");
