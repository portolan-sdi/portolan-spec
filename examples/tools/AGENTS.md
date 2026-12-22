# examples/tools/, Portolan reference catalog generator

This directory contains the generator, a minimal open-source tool that turns YAML
manifests into complete, conformant Portolan STAC catalogs. It is a small
set of plain sibling modules run through the `build.py` entrypoint. The manifests
it reads and the catalog it produces live one level up under `examples/`. Read
this before editing the generator.

## Layout

The generator has modules in `examples/tools/` with separate responsibilities.

The build entrypoint is `build.py`.

Use `check_catalogs.py` to check committed catalogs.

Use `publish_catalogs.py` to publish catalogs.

Files in `tests/` are entrypoints too. The entrypoints run through `uv run`
and each has a PEP 723 header.

The remaining files are plain modules imported as flat names. For this,
`build.py` adds its own directory to `sys.path`.

Outside `tests/`, entrypoints import no sibling modules and can run on their own.

| Module | Responsibility |
|--------|----------------|
| `build.py` | Entrypoint. PEP 723 header, argparse, `main`, resolves paths from the repo root |
| `config.py` | Static constants, extension URIs, media types, GDAL band-type map, palette |
| `common.py` | Shared helpers, subprocess runner, checksums, value formatting |
| `fetch.py` | Downloads sources into `.cache` and unpacks zipped shapefiles |
| `convert.py` | Format conversions, vector to GeoParquet, raster to COG, CSV to Parquet |
| `scenes.py` | The `raster-scenes` path. Cuts a raster into a grid of scene COGs. Each scene is an Item with its valid-data footprint, and `items.parquet` is their Hilbert-sorted item mirror |
| `derivatives.py` | PMTiles tiles and data-driven MapLibre styles |
| `thumbnails.py` | Web Mercator preview rendering over the tile basemap fetched by `tiles.py` |
| `tiles.py` | XYZ basemap tile fetch and mosaic for thumbnails |
| `stacio.py` | STAC assembly, manifest, providers, assets, links, sidecars, catalog builders |
| `translations.py` | Alternate-language trees. Writes the Language extension, the `alternate` links, and one subtree per locale |
| `validate.py` | Thin adapter over rashid, the canonical validator. Runs its metadata, structural, schema, and data passes over the built catalog |
| `check_catalogs.py` | Entrypoint. Runs rashid over every committed catalog with the data pass on, reading the rashid pin out of `build.py`'s PEP 723 header |
| `publish_catalogs.py` | Entrypoint. Uploads a built catalog to Source Cooperative, and tears a pull request's preview down |
| `tests/` | Standalone `uv run` checks, `check_compliance.py`, `check_web_output.py`, `check_validate.py`, `check_tiles.py`, `check_thumb_geoms.py`, `check_thumbnails.py`, `check_cog.py`, `check_scenes.py`, `check_docs.py`, `check_fetch.py`, `check_styles.py`, `check_multilingual.py`, `check_translation_guards.py`, and `check_readme_version.py`, plus `run_all.py` which runs the lot |

Inputs and outputs live under `examples/`, not here.

| Path | What it is |
|------|------------|
| `../manifests/*.yaml` | Inputs. One file describes one whole catalog. Named after the `id` it declares |
| `../catalog/<stem>/` | Output. One STAC tree per manifest, named after the file stem, which equals the catalog id |
| `../.cache/` | Downloaded upstream sources, git-ignored, safe to delete |

## Running it

```bash
uv run examples/tools/build.py                                # build every manifest
uv run examples/tools/build.py --catalog portolan-reference   # one manifest by stem
uv run examples/tools/build.py --only boundaries/us-counties  # one Collection, skips the whole-tree steps
uv run examples/tools/build.py --styles-only                  # re-author styles only
uv run examples/tools/build.py --docs-only                    # regenerate README/AGENTS only
```

`--styles-only` re-authors every style variant against the committed tree,
touching only `styles/*.json` and each collection.json's style assets. Values
are sampled from the committed GeoParquet, so nothing is fetched or converted,
and thumbnails are not re-rendered, which is safe exactly when the default
variant's paint is unchanged.

Every mode, `--docs-only` and `--styles-only` included, writes the declared
specification version into the `<!-- spec-version -->` span of
`examples/README.md`. `check_readme_version.py` fails CI when that span and the
version each committed root `catalog.json` declares disagree.

`--docs-only` rewrites every README.md and AGENTS.md from the manifest against
the committed tree, refreshes the manifest-owned collection.json fields (title,
description, license, keywords, temporal, `table:columns` descriptions, and the
mirrored metadata asset), and fetches nothing else. Documentation iterates far
more often than data, and a full rebuild refetches the live upstream endpoints,
churning binary assets under a prose change.

`uv` reads the PEP 723 header at the top of `build.py` and resolves the Python
deps (pyyaml, duckdb, jsonschema, pyarrow, rasterio, rio-cogeo, and the pinned
geoparquet-io) on the fly. The whole generator, data path and thumbnails
alike, runs on DuckDB spatial, rasterio, and rio-cogeo, none of it shells out
to the GDAL CLI. The only prerequisites on PATH are `tippecanoe` and `uv`.

`publish-catalogs.yaml` uploads the committed tree as is and builds nothing. A
data refresh is a reviewed pull request that runs
`uv run --locked --script examples/tools/build.py` with `tippecanoe` 2.79.0 and
commits the result. `build.py.lock` pins every package, so the run is
repeatable. After you change the header, run
`uv lock --script examples/tools/build.py`. Ubuntu's apt package is older, so
build `tippecanoe` from its tag:

```bash
git clone --depth 1 --branch 2.79.0 https://github.com/felt/tippecanoe.git
make -C tippecanoe -j && sudo make -C tippecanoe install
tippecanoe --version   # tippecanoe v2.79.0
```

The test scripts run the same way, and `run_all.py` runs all of them, reporting
every result rather than stopping at the first failure. That is what CI runs.

```bash
uv run examples/tools/tests/run_all.py           # all of them
uv run examples/tools/tests/check_compliance.py  # or one at a time
uv run examples/tools/tests/check_web_output.py
uv run examples/tools/tests/check_validate.py
uv run examples/tools/tests/check_tiles.py
uv run examples/tools/tests/check_thumb_geoms.py
uv run examples/tools/tests/check_thumbnails.py
uv run examples/tools/tests/check_cog.py
uv run examples/tools/tests/check_scenes.py
uv run examples/tools/tests/check_docs.py
uv run examples/tools/tests/check_fetch.py
uv run examples/tools/tests/check_styles.py
uv run examples/tools/tests/check_multilingual.py
uv run examples/tools/tests/check_translation_guards.py
uv run examples/tools/tests/check_readme_version.py
```

`check_docs.py` executes every ```sql and ```python fence in the committed
README.md and AGENTS.md files with the doc's own directory as the working
directory, which is the CI test of example queries that the best-practices
documentation page recommends. Blocks that reference a URL are skipped to avoid network calls, and fences in other languages are illustration. When
authoring a recipe in the manifest, include `INSTALL spatial; LOAD spatial;`
in every spatial SQL block, each block runs in a fresh connection, and never
state an output in a comment without having run the query, the check proves
blocks execute, not that quoted numbers are true.

Publishing a built catalog to Source Cooperative needs credentials that the
Source Cooperative data proxy issued, in
`AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY`, and `AWS_SESSION_TOKEN`. The proxy
seals the credentials it issues, so they work against `https://data.source.coop`
and nowhere else. The Amazon Web Services (AWS) CLI comes from the script's
own dependency header, so you install nothing else. Always dry-run first, the sync deletes what
the local tree does not have.

```bash
uv run examples/tools/publish_catalogs.py --list                     # the publishable stems
uv run examples/tools/publish_catalogs.py --catalog portolan-reference --dry-run
uv run examples/tools/publish_catalogs.py --catalog portolan-reference
```

## The core principle

Everything catalog-specific lives in the manifest, never in the generator. That
includes the catalog id and title, the nested-catalog titles, thumbnail colors,
and the basemap. If you find yourself adding a catalog-specific value to the
Python, put it in the manifest instead and read it back.

The CRS runs the other way, and it is the one exception. It is
detected from the source, not declared, so no manifest states one in prose
either. `crs.py` reads the code, the CRS name, whether it is geographic or
projected, and the axis unit out of the CRS registry, and `{{crs}}` turns that
into the block the best-practices documentation page asks every AGENTS.md for.
A manifest keeps only the advice a registry cannot know, which upstream layer
shares the CRS, which equal-area CRS to transform into, which DuckDB function
returns an incorrect result for this geometry.

## Manifest schema

Top level of each file in `manifests/`.

- `id`, `title`, `description`. Root Catalog identity.
- `schema_uri`. Must equal the pinned v0.4.0 URI. `load_manifest` asserts this.
- `host`. `{name, url, email}`. Appended as the `host`-role provider on mirror Collections.
- `catalogs`. Map from the first id segment to `{title, description, readme?, agents?}` for each nested Catalog. The optional `readme` and `agents` are markdown templates like the per-collection `docs` below.
- `docs?`. `{readme?, agents?}` markdown templates for the root Catalog sidecars. Catalog-level templates may use `{{collections}}` (a table of contents of the child collections), `{{sources}}` (licenses, provenance, upstream list), and `{{agents_index}}` (per-child pointers to each AGENTS.md). Without a template a default skeleton with those blocks is emitted.
- `logo?`. `{source, type, title?}`. The catalog logo, emitted as the root `rel: icon` link core.md's Catalog Logo section describes. `source` is a path relative to the manifest file, and the image is copied into `_assets/` beside the root `catalog.json` to make the href relative. `type` must be one a browser renders in an `<img>` element (`config.ICON_TYPES`), and the build raises on one that is not. `title` becomes the image's accessible label. Omit the block and the catalog has no logo.
- `language?`. `{code, name, alternate?, dir?}`. The language of the source tree. Required when `translations` is set.
- `translations?`. A list of language codes. Each code loads `<manifest stem>.locales/<code>.yaml` and builds one more tree. See Language Trees below.
- `thumbnails`. `{size, ocean_color, pad_vector?, pad_raster?, basemap: {url, attribution?}}`. The basemap is an XYZ raster tile URL template with `{z}/{x}/{y}` placeholders, CARTO light by default.
- `output_crs?`. Optional output CRS for the canonical assets, such as `EPSG:4326`. Source-preserving by default, set at the top level for the whole catalog, or per collection to override just that one.
- `collections`. The list below.

Each entry in `collections`.

- `id`. A path like `boundaries/us-counties`. The first segment is the nested Catalog, the last is the Collection id.
- `kind`. One of `vector`, `raster`, `raster-scenes`, `tabular`. Selects the conversion path.
- `geometry`. `polygon`, `point`, or `line`. Vector only, drives style and thumbnail paint.
- `title`, `description`, `keywords`, `license`, `attribution?`.
- `license_url?`. Required only when `license` is `other`. The URL of the license text. The generator emits the mandatory `rel: license` link from it.
- `source`. `{url, media_type, title, layer?, stable}`. The true original upstream file. `stable: false` marks a live endpoint.
- `providers`. List of `{name, url, roles}`. Roles are `producer`, `licensor`, `processor`, `host`.
- `provenance`. `{via?, canonical?, updated?}`.
- `temporal`. `[start, end_or_null]`. A `raster-scenes` Collection needs a closed `[start, end]`. Each Item gets it as `start_datetime` and `end_datetime`.
- `grid`. `{columns, rows}`. `raster-scenes` only. The source raster is cut into this grid, and each cell with a valid pixel becomes one Item.
- `item_title`. `raster-scenes` only. The Item title template, with `{row}` and `{column}` placeholders. Each locale overlay gives its own `item_title`.
- `item_data_description`. `raster-scenes` only. The description of the `data` asset of each Item. Each locale overlay gives its own.
- `asset_descriptions?`. `{asset key: description}`. One sentence per asset that says what the file contains, which core.md asks of every asset. A key the Collection does not have fails the build. Style assets take theirs from `style.variants`.
- `thumbnail_bbox?`. `[minx, miny, maxx, maxy]`. Frames the preview only, not the data. Use it for antimeridian-spanning data.
- `derivatives`. `{pmtiles, thumbnail}`. Booleans that toggle the PMTiles and thumbnail outputs.
- `style?`. Per-Collection paint, `{color, outline, opacity, variants}`. Drives both the MapLibre styles and the thumbnail paint. Each entry in `variants` is a dict, `{name, title?, description?, type, ...}`, becoming one `styles/<name>.json` and one `style-<name>` asset with the `title` and `description` copied onto the asset and into the style body. The FIRST variant defines the default style rendered by the thumbnail. Its asset has both the `default` and `style` roles. Variant types:
  - `flat`. The base paint, optional `color` and `opacity` overrides.
  - `categorical`. `{field, palette?, sort?}`. A `match` over the field's real values from the shared palette. `sort: value` orders by the field's own ordering, for ordinals like income groups, the default orders most-common-first.
  - `graduated`. `{field, breaks?, ramp?, radius_range?}`. A binned `step`, not a continuous interpolate, because classed fills read better and a `step` is mechanically summarizable into a legend, which portolan-browser derives from the style body. `breaks` default to the sampled quartiles, `ramp` needs one colour per class (breaks plus one), and `radius_range` on points also steps the circle radius.
  - `heatmap`. A MapLibre heatmap layer over points, optional `heatmap_radius`.
  - `outline`. A line layer over polygons, optional `color` and `width`. The layer has no fill.
  - `expression`. `{paint: {key: raw MapLibre expression}}`. The escape hatch for what no shorthand covers, a case over a flag, an arithmetic ratio, a highlight. Favor legend-derivable shapes, `match` and `step`, and relabel coded columns with an inner match so the legend reads in words (see spec issue #118).
  - Any variant may add `labels: {field, size?, filter?}` for a symbol layer.
- `columns?`. `{column_name: description}`. Merged into `table:columns` by `describe_columns`. The Parquet footer contains the column names and types but no semantics, so the prose has to come from the manifest. Required in spirit for `tabular`, where the column schema is the only semantic handle a consumer gets. Also feeds the `{{schema}}` table in the README, one authored description generates both surfaces.
- `bbox?`. Tabular only. The area of interest the table pertains to, which core.md asks for in place of a geometric footprint. Absent, the fallback is the whole world, correct only for a global table.
- `join?`. Tabular only. `{column, target, target_column, target_file, note?}`. Emits the README join section and a runnable DuckDB example, which formats.md requires whenever geometry and attributes live in separate files. `target_file` is relative to the Collection directory.
- `blurb?`. One line for the catalog-level collections tables. Falls back to the first sentence of `description`.
- `metadata?`. `{url, media_type, title, standard?, filename?}`. Mirrors an upstream machine-readable metadata record, such as an ISO 19115 record from a GeoNetwork registry, into the Collection directory and attaches it as a `metadata`-role asset with real `file:size` and `file:checksum`. Mirrored rather than linked because a registry regenerates its XML and a checksum pinned to bytes the catalog does not control rots, the live-endpoint rule again. The fetch happens once, an existing local copy is reused.
- `docs?`. `{readme?, agents?, agents_heading?}`. `agents_heading` replaces the first heading of AGENTS.md, for a Collection that needs sentence case there. Markdown templates for the Collection sidecars, the heart of the golden-example documentation. Each is near-final markdown whose structure and voice the manifest author controls per collection, with `{{placeholder}}` lines expanding to generated blocks that cannot drift from the built assets. README templates may use `{{quickstart}}` (the one tested open-it snippet, chosen by kind), `{{schema}}` (a table of the described columns from `table:columns`), `{{join}}` (the tabular join section), and `{{provenance}}` (the block of license and provenance information required by core.md, appended automatically when the template omits it). AGENTS templates may use `{{access}}` (the one-line access guidance). Both surfaces may use `{{crs}}` (the coordinate reference system and what follows from it), which is offered only where the built `data` asset has a `proj:code`. A placeholder the README or AGENTS template does not offer fails the build, whether it is a typo or a `{{crs}}` on a non-geospatial Collection, since either would otherwise publish literally or silently vanish. Without templates a minimal default skeleton is emitted, so a bare manifest still builds a conformant catalog.

## Provenance is derived, not declared

`resolve_providers` decides official versus mirror from the provider roles, there
is no explicit flag.

- If any provider has the `host` role, the Collection is official. The Portolan host is not appended.
- Otherwise it is a mirror. The `host` block is appended with a `host` role, and `check_provenance` requires `provenance.via` and `provenance.updated`. It raises if either is missing.

Mirrors get a `via` link, and any Collection with `provenance.canonical` gets a
`canonical` link.

Every Collection in the reference manifest is a mirror, and no `canonical` link
is emitted anywhere. Both follow from the spec rather than from convenience.
core.md ties `host` to whoever operates *this copy* and says an organization
hosting data it did not produce is a mirror "even when it is the primary
distributor". Portolan SDI serves every asset in the tree and produced none of
the data, so naming an upstream producer as host would be false. The official
branch can only be exercised by a catalog whose publisher originates the data.
`canonical` is owed only when the upstream publishes its own STAC, and none of
these nine do, so the nine PTL-PRO-002 infos are the correct outcome, not
something to silence with a link to a landing page or an ISO record.

- `resolve_providers` guarantees exactly one host provider, moved to the last position, and raises if a manifest lists more than one. `validate` gates both this host-order rule and the `license: other` link rule, failing the build if either is violated.

## Pipeline per kind

Every path downloads the source into `.cache` and produces a cloud-native
canonical `data` Asset. When the manifest marks the source `stable: true`, it
also emits a `source`-role Asset that points at the upstream URL with the real
`file:size` and multihash `file:checksum` of the fetched file. A `stable: false`
source (a live endpoint) is referenced by URL in the sidecars only,
because pinned checksums on bytes the catalog does not control are guaranteed to
rot. `add_source_asset` enforces this rule.

- `vector`. `to_geoparquet` converts with DuckDB spatial, preserving the source CRS or the manifest `output_crs`, and also builds a WGS84 GeoPackage for the bbox, the PMTiles feed, the thumbnail, and style sampling. It then writes the canonical asset as a web-optimized GeoParquet 2.0 file with geoparquet-io's web profile (native geometry type, per row group GeospatialStatistics, a retained covering bbox column for page-level pruning, a Parquet page index, Hilbert ordering, and byte-targeted fetch-sized row groups). Derivatives read the WGS84 GeoPackage, not the 2.0 output. Optional PMTiles come from a DuckDB GeoJSONSeq export into tippecanoe, with a web-map-links `pmtiles` link. Optional MapLibre styles are authored by `author_styles` from the real field values and read the PMTiles. The collection has `table:columns` from a DuckDB `DESCRIBE`, geometry column included, alongside `table:primary_geometry` and `table:row_count`; the table extension scopes those to Collection fields and Item Properties, and `PORTO-FMT-046` asks a vector collection for them there rather than on the asset. The `data` asset has `proj:code` derived from the real output CRS. Both the table and projection extensions are declared.
- `raster`. `to_cog` builds the COG with rasterio, preserving the source CRS or warping to the manifest `output_crs`. Band statistics come from rasterio and numpy and go in STAC 1.1 core `bands`, minimum, maximum, mean, stddev, and percentage of valid pixels, and `proj:code` records the real output CRS through the projection extension. The same values are embedded as GDAL `STATISTICS_*` band tags, which is where rashid reads them. Overview depth is left to rio-cogeo rather than pinned, see the gotcha below.
- `raster-scenes`. `build_items` cuts the source into the manifest `grid` and writes one Item per cell that has a valid pixel, each in its own directory with its COG as the `data` asset, which is how core.md asks a multi-scene raster Collection to be modeled. Each scene goes through the same `to_cog` as the `raster` kind, so it keeps the source CRS and nodata and carries embedded statistics. The Item geometry is the valid-data footprint, the convex hull of the valid pixels, per `PORTO-FMT-074`. `write_items_parquet` then writes the stac-geoparquet item mirror at `items.parquet`, with the rows in Hilbert curve order, registered with the `collection-mirror` role per `PORTO-FMT-040` to `043`. `write_overview` writes `overview.tif`, the overview COG that `PORTO-FMT-067` to `072` ask for, with the `visual` and `overview` roles. It is the source at a quarter of its resolution, warped to Web Mercator, with the scenes' time range. The Collection has no `data` asset.
- `tabular`. `to_table_parquet` reads the CSV with DuckDB and writes Parquet. Columns are described with the table extension. No geometry, the spatial extent is the whole world and spatial rules are relaxed.

A Collection whose manifest sets `attribution` declares the attribution extension and has a top-level `attribution` field.

## Output structure

Per manifest, the tree is `catalog/<stem>/`.

- Root `catalog.json` at the top, one nested `catalog.json` per id segment, one `collection.json` per Collection.
- `_assets/` beside the root `catalog.json` when the manifest declares a `logo`, holding the copied image the root `rel: icon` link points at. Root only, nested Catalogs and Collections get no logo.
- Links are relative for structure (`root`, `parent`, `child`) and absolute https for upstream. Child links are titled. There are no `self` links.
- Nodes have an `agents` link to their `AGENTS.md` and a `describedby` link to their `README.md`, both generated. The Collection README includes runnable open-it code chosen by kind. GeoParquet examples use GeoPandas or DuckDB. Parquet examples use pandas or DuckDB. COG examples use rioxarray or rasterio.

## Language trees

`translations.py` writes the Language extension for the whole catalog. It writes
the `language` and `languages` fields, the `alternate` links, and one subtree
per locale under `catalog/<stem>/<code>/`. It also removes them again when a
manifest drops a locale, so a committed tree always matches the manifest that
built it. The source tree stays at the root, and no locale may take a code that
matches a group directory, because the locale tree would replace that group.

Each locale overlay is one YAML file with the same node IDs as the manifest.

- `language`. `{code, name, alternate?, dir?}`. The `code` must equal the file stem. Arabic sets `dir: rtl`.
- `messages`. The strings the generator writes rather than the manifest. `collections`, `data_files`, `license`, `source`, `last_synced`, `detailed_english`, `agent_heading`, `agent_intro`, `crs_heading`, `crs_note`, plus the three tables below.
- `messages.link_titles`. `{rel: title}`. Must include each link rel with a title, and no other. A missing rel fails the build instead of producing an English title.
- `messages.asset_titles`. `{role: title}`. The title of an asset whose role is unique in its node.
- `messages.language_names`. `{code: name}`. Names every other language in the current locale. Alternate links use these names.
- `catalog`, `catalogs`, `collections`. `{title, description, keywords?, assets?, links?, columns?}` per node. Every node the manifest declares needs an entry.
- `collections.<id>.assets`. `{asset key: {title?, description?}}`. A shared role requires a per-key title. Each source asset description requires a translated description.
- `<node>.links`. `{rel: {source href: title}}`. Repeated titled links with one relation require per-link titles.
- `collections.<id>.item_title`. Required for a Collection that has Items. The translated Item title template, with `{row}` and `{column}`.
- `collections.<id>.item_data_description`. Required for a Collection that has Items. The translated description of each Item's `data` asset.
- `collections.<id>.columns`. `{column name: description}`. Required for every described `table:columns` entry. Column names are unchanged.

A locale tree holds only `.json` and `.md` files, and its assets point back at
the data beside the English node. A Collection that has Items gets one
translated Item per source Item, because a validator requires an `item` link to
point at an Item the Collection contains. It translates `table:columns` descriptions and
concise sidecars. Each localized AGENTS.md states the CRS of its `data` asset
and links the detailed English guidance.

## Thumbnails

Thumbnails render in Web Mercator (EPSG:3857) at the data's true aspect ratio
over a CARTO light XYZ tile basemap, so they read as real maps rather than
stretched squares. `_thumb_grid` pads the bbox, clamps latitude to the
Mercator-valid range, and sizes the canvas to the projected aspect.
`tiles.fetch_basemap` fetches and mosaics the covering XYZ tiles into a numpy
RGB canvas, caching each tile under `.cache`, or the canvas fills flat ocean
when no basemap is set. `_mercator_geoms` reprojects and clips the WGS84
vector source into EPSG:3857 with DuckDB spatial, returning the feature and
outline geometries. `_burn` rasterizes those features and polygon outlines
onto the canvas with `rasterio.features`. Rasters are warped on top with
`rasterio.warp.reproject`. Pillow writes the final PNG.

## Gotchas, learned the hard way

- An Item file has hrefs relative to its own directory, and a mirror row has no directory of its own. `mirror_row` rewrites each row so its hrefs resolve against `items.parquet`, and adds a `self` link to the Item file. `tests/check_scenes.py` checks that each row href resolves to a file, in the source tree and in each language tree.
- Each language tree has its own `items.parquet`, because `PORTO-FMT-042` requires the mirror to contain the Items of its Collection, and the translated Items have translated titles. `translations._write_mirror` writes it. This is the one non-JSON, non-Markdown file in a language tree, and `tests/check_multilingual.py` allows it only as a `collection-mirror` asset.
- An item mirror with fewer than 200 rows gets no spatial-order verdict from rashid, so a wrong row order passes. `tests/check_scenes.py` compares the committed mirror rows with the Hilbert order of the Items.
- The final vector write goes through geoparquet-io, pinned to the PR #573 fork commit, the only path that emits a Parquet page index together with native GeoParquet 2.0 GeospatialStatistics. DuckDB and ogr2ogr cannot write the page index.
- GeoJSON is always WGS84 and silently drops any target SRS. The thumbnail path reads the WGS84 GeoPackage intermediate and reprojects it to EPSG:3857 with DuckDB spatial in `_mercator_geoms`. This preserves the Mercator projection.
- Zip sources are extracted before reading, because GDAL `/vsizip` keys off a `.zip` suffix that the cached filename does not have.
- The raster extension v2.0.0 is not declared, its schema conflicts with Collection-level assets (spec issues #52 and #41). Statistics are still written in core `bands`.
- COG overview depth is never pinned. `to_cog` omits `overview_level` so rio-cogeo derives it from the raster size and the 512px output blocksize, halving until the coarsest level fits inside one tile. That is OGC 21-026's `/req/optimized_geotiff/number`, which formats.md raises to a MUST and rashid enforces as PTL-DAT-011. A fixed level, which this used to carry, under-builds overviews on a large raster and builds pointless ones on a raster smaller than a tile. Note the requirement reads "one tile across or down", so the bar is the shorter side, which is what rio-cogeo measures.
- A MapLibre style's PMTiles url is relative to the `styles/` directory containing the file, so it is `../name.pmtiles`, never `./name.pmtiles`. The `./` form resolves to `styles/name.pmtiles`, which does not exist, and the style then loads no tiles and renders an empty map. Only `check_styles.py` checks this: it asserts every url resolves to a real file. rashid does not read style bodies and the STAC validators skip style files for having no `stac_version`. The source key and every `layers[].source` are `data` per formats.md, while `source-layer` stays the tippecanoe layer name.
- A collection that renders from source, no PMTiles, gets styles too, sourcing the GeoParquet itself (`../name.parquet`) with no `source-layer`. MapLibre cannot load that url, and does not need to. A Portolan client binds the style onto the data it loaded, which portolan-browser does for GeoParquet from its PR #28, and check_styles.py asserts the url still resolves to the real file.
- Legends are derived from style bodies by clients, and only `match` and binned `step` expressions on a fill layer summarize into one. That is why `graduated` emits `step` rather than a continuous interpolate, and why coded columns are relabeled through an inner match. The gaps, `case`, circle, line, and heatmap layers, and numeric label formatting, are spec issue #118.
- The thumbnail is painted from the DEFAULT style (the variant listed first in `style.variants`), which is also the variant `stacio` publishes with the `default` role that core.md requires. `stacio` passes `default_variant` into the thumbnail context and `thumbnails.py` only reaches for the category palette when that variant is in `CATEGORICAL_VARIANTS`. So a Collection with a category-coloured preview lists `categorical` first, before any flat `default`. Previously the thumbnail branched on `category_field` alone and three Collections had previews with zero pixels in common with their own default style.
- tippecanoe records both `--name` and the verbatim command line in the archive metadata, so it runs with `cwd` set to the Collection directory and bare filenames. Passing absolute paths embeds the builder's home directory inside every published `.pmtiles`.
- A nested Collection's STAC `id` is its full POSIX path from the catalog root, `boundaries/us-counties`, not the leaf segment. Filenames still use the leaf, a slash cannot appear in one. Validation does not cover this: rashid has no id rules and the profile schema has no id constraint. This is easy to regress.
- The `source` asset does not have the `data` role. core.md scopes `data` to the primary GeoParquet, COG, or Parquet and says the cloud-native asset is primary while the rest are alternates, so rolling a zipped Shapefile `data` leaves a client filtering on that role unable to tell which asset is canonical.
- The Boston, San Francisco, and Eurostat sources are live endpoints (`stable: false`), so they have no `source`-role Asset and each README says so. Pinning a checksum on a live query URL guarantees a validator failure once upstream changes, and formats.md scopes the rule to an original that is directly downloadable rather than an API. `fetch` still refetches them instead of reusing the cache, because the canonical Asset is converted from those bytes and a stale cached copy would publish a `data` Asset that no longer matches upstream. That is how spec issue #80 happened, and the build's own validator cannot catch it, since the local-only reader skips remote assets. The DataSF URL also includes `$order=:id` so the 5k window does not reshuffle between fetches.

## Validation

`validate` runs after each catalog unless `--only` or `--no-validate` is set. It
calls rashid, the canonical Portolan validator, and fails the build on any error
finding. Warnings and infos print without failing.

Validation uses four passes. The metadata pass checks the Portolan rules. The structural
pass checks STAC 1.1.0 core validity and degrades to a warning when its
schemas are unreachable. The schema pass validates Catalogs, Collections, and Items against the
working-copy schema at `../../stac/json-schema/schema.json`, injected
so the build tests this repo's schema rather than the published one. The data
pass reads the built assets and checks checksum, size, format, COG internal
overviews, COG band statistics including valid percent, and GeoParquet ordering,
statistics, and row-group size, through a local-only reader that skips remote
source assets to avoid network calls during the build.

Because the build skips remote assets, the remote `source` checksums are only
proven by running rashid directly, without the adapter. Do that before publishing a
rebuild.

```bash
uv run --with "rashid[data]>=0.4.0,<0.5.0" \
  rashid check --schema examples/catalog/portolan-reference
```

The build is clean apart from nine infos, which are expected and terminal. Do
not try to make the output silent.

- `PTL-PRO-002` on all nine Collections, a missing `canonical` link. core.md
  makes `canonical` a conditional MUST, owed only when the upstream publishes its
  own STAC catalog. None of these eight upstreams does, checked directly and
  against all of STAC Index, so the condition never triggers and there is no URL
  to point at. rashid scores it info precisely because metadata cannot determine whether the condition applies. Inventing a link would be worse than the finding.

A ninth finding used to be terminal and no longer is. `PTL-DAT-005` warned on
`netherlands-provinces` because rashid derived its comparison bbox by reprojecting
only the four corners of the asset's native EPSG:28992 bbox, which is not a bound
under a non-affine projection. Filed as portolan-sdi/rashid#26 and fixed in
portolan-sdi/rashid#28, which brackets the reprojected extent between a densified
outer bound and an inner bound instead. Collections that preserve a projected
source CRS validate cleanly from rashid
`7bb322961dc7fa4d49744604ee227346561f7f64` onward.

rashid's live-hosting pass (`--live`, PTL-LIV) is deliberately not wired in. It
probes the servers behind absolute `https` asset hrefs. The catalog does have
eight of those, one `source` asset per Collection, so the pass would find
targets. It skips them anyway, because `rashid/src/rashid/live.py` exempts any
`source` or `alternate` asset on the grounds that the publisher does not run
that server. So the pass has nothing left to probe until the catalog is
published at a real base URL and its own relative hrefs become absolute.
Revisit then.

rashid defines this exemption. core.md's Data Storage
section says "Servers MUST support range requests" and requires CORS with
`Access-Control-Expose-Headers`, unqualified, with no carve-out for upstream
servers. Measured against the eight upstream sources, two ignore `Range`
entirely, four send no CORS header, and none sends
`Access-Control-Expose-Headers`. Nothing the generator can fix, those are third
party servers. The spec scopes those MUSTs to the catalog's own assets as of
PORTO-CORE-073, so a validator does not probe an upstream host.

rashid is pinned in `build.py`'s PEP 723 header, currently
`rashid[data]>=0.4.0,<0.5.0`. Bumping the Portolan schema is a
coordinated change across this repo and rashid, update the local schema,
regenerate the reference catalog, re-vendor fixtures into rashid, then bump the
rashid pin here.

## What CI runs, and why it is split in three

The committed catalogs used to be checked by nothing, so they could drift out of
conformance between rebuilds unnoticed. The check workflows (two in total) are split by whether they need the network. A separate
workflow publishes what they check.

`.github/workflows/spec-checks.yaml` runs `tests/run_all.py` on every push
and pull request, with no path filter. Every check in there is offline and
deterministic and the suite takes about twelve seconds, so there is no reason to
filter, and an unfiltered workflow is the only kind that can be a required
status check. A path-filtered one stays pending on the PRs it skips.

`.github/workflows/catalog-upstream.yaml` runs `examples/tools/check_catalogs.py`
weekly and on demand. That is the one that refetches the upstream sources and
proves their `file:size` and `file:checksum`. It is not a PR gate on purpose. It
depends on five third-party servers, so gating merges on it would block work
whenever one of them is briefly down, which says nothing about the PR. A failure
opens an issue instead, or comments on the open one.

`.github/workflows/publish-catalogs.yaml` uploads each committed catalog tree as
is to the `portolan-mirrors/portolan-spec-examples` product on Source Cooperative with
`examples/tools/publish_catalogs.py`, so an example is readable at a real URL rather
than only in git. It runs when a manifest, a generator module, or a committed
rebuild lands on main, on every pull request, and on demand for one catalog or
as a dry run. Transfers go through the AWS CLI, pinned in the script's header
and run as `python -m awscli`. Nothing reaches a public URL
unvalidated, the same `check_catalogs.py` gate runs before the
upload, and afterwards the published `catalog.json` is refetched over HTTPS and
its `id` checked.

The product contains only these example catalogs. `data.source.coop` resolves a path
through a product record, so the product must exist for the public URL to serve
what the S3 prefix holds. The layout is `<catalog id>/<namespace>`.

Both jobs sign in with GitHub OpenID Connect (OIDC), through
`aws-actions/configure-aws-credentials`, as the Source Cooperative service
account `portolan-mirrors--spec-examples`. The role is
`arn:aws:iam::portolan-mirrors--spec-examples:role/FullAccess`, the audience is
`https://data.source.coop`, and the STS endpoint is
`https://data.source.coop/.sts`. The service account trusts the subject
`repo:portolan-sdi/portolan-spec:environment:source-coop`, so both jobs must
keep `environment: source-coop`, and a rename there breaks the sign-in. The
repository stores no keys, and the `SOURCE_COOP_ACCESS_KEY_ID` and
`SOURCE_COOP_SECRET_ACCESS_KEY` environment secrets are no longer read. The
credentials last one hour and nothing renews them. The publish job signs in
after the build, right before the upload.

The credentials work only against the data proxy. Each transfer goes to
`https://data.source.coop`. Through the proxy the account is the S3 bucket and
the product is the first key segment, so a preview is at
`s3://portolan-mirrors/portolan-spec-examples/<id>/PRs/<n>/`, the same path as
its public URL. The proxy behaviours below fix that choice, and each one rules
out s5cmd, which published here before.

- The proxy's list response contains keys relative to the account,
  `portolan-spec-examples/<id>/<rest>`, even when the product is in the URL path.
  With the product as the bucket, a client reads every key as outside its
  prefix. s5cmd then sees an empty remote, so `sync --delete` would keep stale
  files and the teardown would delete nothing and pass.
- A batch delete under the account alone, `POST /portolan-mirrors?delete`, gets
  `NoSuchBucket`. s5cmd deletes only in batches. The AWS CLI deletes one object
  at a time, at `/portolan-mirrors/portolan-spec-examples/<key>`, which maps.
- The proxy forwards a plain PutObject to S3 on a presigned URL that signs
  only the host, and S3 refused all 134 s5cmd uploads with "There were headers present
  in the request which were not signed". The AWS CLI sends each upload
  `aws-chunked`, which the proxy re-signs with its headers.
  `publish_catalogs.py` pins `AWS_REQUEST_CHECKSUM_CALCULATION=when_supported`
  for that reason.

`publish_catalogs.py` does not trust a listing. It fails on a malformed one or
one with keys outside the prefix, before a sync and before a teardown. After a
sync the remote keys must equal the built files, and after a teardown the
prefix must list empty. `check_publish_proxy.py` runs the real sync and
teardown against a local stand-in that routes the way the proxy does. The
stand-in serves HTTPS, since the CLI sends `aws-chunked` only over HTTPS. The
check requires that form on every upload and part, no `Content-MD5`, and
decoded bytes equal to the source files. A second sync with checksums set to
`when_required` must fail that requirement.

| git context | published prefix |
| --- | --- |
| push to `main` or `master` | `<id>/main/` |
| push to any other branch | `<id>/branches/<slug>/` |
| pull request N | `<id>/PRs/N/`, deleted when it closes |

The scheme depends on the following details, which are easy to get wrong. The key is
the catalog **id** from the manifest, not the manifest file name. Manifest filenames match the ids they declare, so `portolan-reference.yaml` publishes to
`portolan-reference/` and the two never drift. A slug collapses every run
of characters outside `[a-z0-9._-]` to one dash, so `feat/x` becomes `feat-x`
and stays a single path segment. And the default-branch test runs on the raw
ref, so a branch named `Main` lands in `branches/main` rather than overwriting
the canonical catalog. That last one reads like an upstream oversight and is the
safer behaviour, so it is kept deliberately. `check_publish_urls.py` covers the URL derivation.

A pull request from a fork is skipped rather than run, since GitHub issues no
OIDC token there and the build would burn its full runtime only to fail at the
sign-in. `.github/workflows/teardown-previews.yaml` deletes a PR's previews when
it closes, guarded so that only a numeric PR number resolving to a path that
still contains `/PRs/<n>/` is ever deleted.

A published preview is also commented onto the pull request, so review looks at
a rendered catalog rather than at a diff of Parquet, COG, and PMTiles. The
comment is marked `<!-- portolan-publish:<stem> -->` and rewritten in place, one
per catalog, so ten pushes leave one comment rather than ten. `review_urls` in
`publish_catalogs.py` derives both links from the public URL the run actually
uploaded to rather than reassembling them from the parts, so a link cannot point
at a prefix this run did not write. The STAC Browser form drops the scheme,
`https://browser.portolan-sdi.org/#/external/data.source.coop/...`, and the file
browser serves the same path from the bare `source.coop` domain.

`check_catalogs.py` reads the rashid requirement out of `build.py`'s PEP 723
header with `tomllib`, so the validator that checks a catalog is the validator
that built it and there is no second pin to drift. It is generic over every tree
under `examples/catalog/`, so a new manifest is covered as soon as its output is
committed. Its gate is errors and warnings, since rashid's own exit code fires
on errors alone and a warning in a reference example is a real defect. The one
accepted warning is `PTL-DAT-020` on the Natural Earth columns that the source
does not describe. The infos above (nine in total) are advisory and do not fail it.

`check_catalogs.py` also passes the working-copy schema to rashid with
`--schema-map <$id>=stac/json-schema/schema.json`, the same schema `validate.py`
injects. On `main` that `$id` names the next, unreleased version, and no rashid
wheel bundles it, so the bundled schema would only report `PTL-SCH-000`.

One known gap. `check_validate.py` hardcodes the `portolan-reference` tree. A
second catalog gets weekly coverage immediately but per-PR coverage only once
that script is generalized.

## Conventions

- Use the official STAC names everywhere, Catalog, nested Catalog, Collection, Item, Asset. Never write "dataset".
- Generated prose in `README.md` and `AGENTS.md` avoids em dashes, colons, and semicolons, matching the project writing style. Keep new generated copy the same.
- Keep the generator dependency-light, small modules each with one responsibility. Prefer the manifest and standard FOSS tools over new Python dependencies. When code moves between modules, use explicit imports instead of wildcard imports.
