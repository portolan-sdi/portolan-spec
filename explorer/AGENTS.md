# Changing the spec explorer

The explorer shows the folder layout that the Portolan spec asks for. A
user picks answers about a catalog and its collections from dropdowns. The
page shows the files. Pointing at a file opens the spec rules behind it.
The layout comes from YAML under `model/`. The rule links come from
`applies_to` in `specs/portolan/requirements.yaml`. The model holds none.

A user may ask: "If the spec changed like this, how would the layout
change?" Edit the model to match, run the check, and show the user the
change side by side with the current spec. See [Compare a proposed
change](#compare-a-proposed-change).

## Rule links

Each requirement in `specs/portolan/requirements.yaml` lists what it applies
to under `applies_to`. The page shows the requirement on each of those
targets. `pnpm targets` prints every target that the explorer can show.

| Target | Meaning | Shown on |
|---|---|---|
| `collection:/assets/*/alternate` | A key in a catalog, collection, or item | The JSON line |
| `collection:` | The document as a whole | The file row of the document |
| `file:*.parquet`, `file:AGENTS.md` | A file or folder: its place, its name, or its contents | The file row |
| `server` | The storage location | The address bar |
| `reader` | A product that consumes a catalog: a validator, a client, or a tool | A box of its own, below the catalog |

In a pointer, `*` is one array index or one key of a map such as `assets`.
`[rel=x]` is the link with that `rel`. `[roles=x]` is the member with that role.

**Every pull request that adds or changes a requirement must set its
`applies_to`.** Pick the narrowest targets from `pnpm targets`. Use `[]` when
no target fits. `specs/tools/check_requirements.py` fails on a missing key.

rashid is canonical. Where rashid reports a rule, the rule applies there, and
`applies_to` must name that place. This holds when no explorer case shows the
place yet. `pnpm targets --unshown` lists those targets, and
`pnpm targets --unlinked` lists what the page shows with no rule behind it.

How the first links were made, on 2026-12-01:

1. Three agents chose targets for all 190 requirements from the `pnpm targets`
   list: one Claude Opus agent and two Codex agents. Each one worked alone,
   from the spec text only.
2. A script accepted each target that two or more of the three chose.
3. One more agent reviewed the result and tried to refute each entry. Its
   answer stands only where no target had two votes.
4. A script broke each rashid check and recorded where rashid reported the
   error. Where rashid reported a rule in a place that the vote did not name,
   that place was added.

Use an odd number of voters, so that a vote cannot tie. The voters write no
text. They only choose targets. Use the same steps for a large change.

## Run it

```sh
cd explorer
pnpm install
pnpm serve          # http://127.0.0.1:8417/explorer/
pnpm check          # run after every edit
pnpm test           # engine tests, after an engine change
pnpm targets        # every target that a requirement can apply to
```

The page reloads when a file changes. The URL holds the answers, so give
the user a URL that shows your change, for example
`/explorer/#host=s3&c=kind:vector,vector-layout:partitioned`.

## Compare a proposed change

The local page shows two versions of the spec side by side. The working
tree holds the proposal. `--compare` names the version to compare it with:
a git ref, or a folder with another checkout of this repository.

1. Edit the spec, `specs/portolan/requirements.yaml`, and the model, as
   the rest of this file describes. Give each new or changed requirement
   its `applies_to`.
2. Run `pnpm check` and `pnpm test`.
3. Run `pnpm serve --compare origin/main`. Use the ref that the proposal
   starts from.
4. Give the user a URL with the answers that show the change. With no
   `left` or `right` in the URL, the compared version is on the left and
   the working tree is on the right.

```sh
pnpm serve --compare origin/main
pnpm serve --compare "current=origin/main" \
  --compare "shape A=../spec-shape-a" \
  --compare "shape B=../spec-shape-b"
```

`label=` names a version. Without it, the label is the ref or the folder
name. To compare two proposals with each other, put each one in its own
worktree and name both folders. Two dropdowns above the figure pick the
left and the right version. `left=<n>&right=<n>` in the URL holds the
choice. `0` is the working tree, and `1` is the first `--compare`.
`right=none` shows one version alone.

What the page marks:

- The JSON face compares values, not text. Key order, commas, and
  brackets do not count. Links pair up by `rel`, and columns and keys by
  `name`, so a change of order is not a change.
- Red is only on the left. Green is only on the right. Red beside green is
  a changed value. Hatching is a side with nothing on that line.
- Blue is an object that moved, such as an asset that became a link. The
  two sides pair up, and only their fields that differ carry a mark. A
  short line marks the old place. The match is a guess from the fields
  that both objects share. Two objects that share little stay apart.
- Unchanged runs fold, and a click opens them. A document with no
  difference shows only in a list below the others.
- The Files face pairs files by path. A file on both sides carries no
  mark. A rule that one side breaks shows in red on that side only.
- A click on a line opens the rules of that line's version. Pointing does
  not open them, so that they do not cover the other side.

The page compares the catalogs that the two models produce. It does not
compare the spec text. Use `git diff` for the text.

## Rules for edits

- Never copy requirement text or severity into the model. The page reads
  them from `specs/portolan/requirements.yaml`.
- Do not add explanations, commentary, or notes. The page shows the
  questions, file names, short labels, and the spec's own text. Nothing
  else. Do not add legends, captions, or help text to the page.
- A `hint` on a question or an option is its tooltip. The page never
  shows it as text.
- Give every file a `note` label of a few words, such as
  `GeoParquet · data`. The page shows it beside the name.
- Keep names abstract: `<catalog>`, `<collection>`, `<item>`, `<cell>`.
  Do not name a real dataset or publisher.
- Never put a rule ID in the model to link it to a file or a key. The
  link belongs in `applies_to` in the manifest.

## Files

| File | Holds |
|---|---|
| `model/index.yaml` | The load order of every other file |
| `model/questions.yaml` | The questions, their options, and when each one shows |
| `model/contributions/*.yaml` | What each answer adds: files and STAC JSON |
| `model/examples*.yaml` | Placeholder names and the values the JSON needs |
| `app/targets.js` | The targets, and which requirements each row shows |
| `cases/*.yaml` | Answer sets that `pnpm check` resolves and asserts |

## Questions

```yaml
- id: raster-layout          # lowercase, digits, hyphens
  text: One image, or many scenes?
  scope: catalog             # optional; catalog questions are asked once,
                             # the rest once for each dataset
  group: data                # one of the groups at the top of the file
  when: { kind: raster }     # optional; may read only earlier questions
  kind: one                  # one | many
  default: one               # the answer before the user picks one
  options:
    - id: one
      label: One image
    - id: scenes
      label: Many scenes
```

The `groups` list at the top of `questions.yaml` sets the order of the
groups on the page. Put the questions that change the layout most in the
first groups.

Catalog questions come first in the file. Quote option IDs `"yes"` and
`"no"`, because YAML reads a bare yes as `true`.

## Conditions

A condition is an object, and every key must hold.

| Condition | True when |
|---|---|
| `{kind: vector}` | the answer to `kind` is `vector` |
| `{kind: [vector, tabular]}` | the answer is any of them |
| `{extras: versioned}` | a `many` answer includes `versioned` |
| `{answered: host}` | the question has an answer |
| `{all: [c1, c2]}`, `{any: [c1, c2]}`, `{not: c}` | combinations |

A missing `when` is always true. A dataset sees the catalog answers and its
own answers together.

## Contributions

```yaml
- id: vector-geoparquet               # unique across the model
  title: GeoParquet as the primary data
  when: { kind: vector, vector-layout: one }
  files:
    - path: "{data_dir}/{collection}.parquet"
      note: GeoParquet · data         # shows beside the file name
      fixed: true                     # only when the spec fixes the name
  stac:
    collection:                       # catalog | collection | item
      assets:
        data:
          href: "{data_href}/{collection}.parquet"
          type: application/vnd.apache.parquet
          roles: [data]
  breaks:
    - PORTO-FMT-065                   # only when these answers violate a rule
```

- **Rules popup.** Pointing at a row opens a popup with the requirements
  whose `applies_to` names that row. A click keeps it open. The popup
  shows the spec section headings. Each heading opens its rules: the rule
  ID, its severity, and its text, quoted from `requirements.yaml`. The
  heading and the IDs link to the spec. The page does not show the
  `title`. Write it as one short statement of what the spec asks, for
  readers of the model.
- **JSON face.** The Files and JSON buttons switch the figure. The JSON
  face shows every STAC document that the answers produce, merged from
  the `stac` blocks. Each line belongs to the contributions that wrote
  it, so it tints and links to its questions as a file does. A line shows
  the rules for its own key, or for its nearest parent that has any. The JSON link in a file's popup opens the JSON face at that
  document.
- **Pointing.** The page treats each question in a contribution's `when`
  as a cause of its files. Pointing at a question tints the files it
  causes and draws a line to them. Pointing at a file does the same to
  the questions that cause it. A file that any contribution without a
  `when` also places is in every catalog, so it has no cause. Put in
  `when` only the questions that decide the contribution. A folder that
  only a file implies takes that file's causes.
- **Changes.** After an answer changes, new files come in with a tint.
  Removed files stay for a moment with a strike, then close. The local
  page reloads after a model edit and shows the same marks.
- **`breaks`** marks a combination the spec does not allow. The page
  shows the file name in red and marks the rule "broken" in the popup.
  Use it where a user's answers lead to a layout that breaks a rule.
  These marks show what the spec does not cover.
- **Files.** A path is relative to the catalog root, or an absolute URL
  for files that live elsewhere (`s3://bucket/x.parquet`). A path that
  ends in `/` is a folder. Parent folders are implied.
  An absolute URL is an address: a place where files live, not a file.
  The page shows it in a bar above its files, with no label. A
  contribution places `{https_base}/`, the public address of the catalog,
  and it is the first bar. An absolute URL that ends at the catalog
  folder, such as `{s3_base}/`, is a second address of the same place and
  goes in the same bar. Any other absolute URL starts its own block below
  the catalog. An address bar shows the `server` rules. The reference to
  an address, such as `href` or `alternate`, shows only in the JSON.
- **STAC merge.** Objects merge key by key. Arrays append, and an element
  already present (same JSON) is not added again. For a scalar, the later
  contribution wins. Order is the order in `index.yaml`, then the order in
  each file.
- **Templates.** `{name}` in any string takes its value from the example
  names. A string that is only `{name}` keeps the value's type, so a bbox
  stays a list.

## Names and values

`examples*.yaml` holds `defaults` and `names`. Every entry in `names`
whose `when` holds applies, in file order, and later entries win.

```yaml
names:
  - when: { kind: raster, raster-layout: scenes }
    values:
      item: "<item>"
      item_file: "{item}.tif"
```

A four-number list also gets a GeoJSON polygon named `<name>_polygon`.
These names carry layout meaning: `profile_uri`, `collection_dir`,
`data_dir`, `data_href`, `https_base`, and `s3_base`. The first dataset
names the catalog. A second dataset with the same name gets `-2`, so
`<collection>` becomes `<collection-2>`.

## Cases

```yaml
cases:
  - id: partitioned-pmtiles
    title: Partitioned vector with PMTiles
    answers:                         # one dataset; catalog answers mix in
      host: s3
      kind: vector
      vector-layout: partitioned
    expect:
      files:
        present: [<collection>/]
      breaks: [PORTO-FMT-064]        # every rule that these answers violate
      schema: invalid                # the generated JSON must fail the schema
```

For several datasets, use `catalog:` and `collections:` (a list of
answer sets) in place of `answers:`.

## What the check enforces

`pnpm check` fails when:

- a file has an unknown key, a bad ID, or a duplicate ID
- a condition names an unknown question or option
- a `breaks` rule ID is not in `requirements.yaml`
- an `applies_to` target is malformed
- a requirement's quote is in no section of its spec file
- a case answer names a missing option, or its `expect` block fails
- a generated catalog, collection, or item fails the Portolan JSON schema
  for the version in `stac/package.json`, unless the case sets
  `expect.schema: invalid`

When a requirement applies to something that the model does not show yet,
add it to the model first. Then name it in `applies_to`.
