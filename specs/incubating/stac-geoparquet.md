# Incubating: STAC-GeoParquet catalog index

**Status: experimental, in use, and can change with upstream.**

A **catalog index** is one GeoParquet file with one row for each catalog and
each collection in one catalog tree. It contains the whole catalog except the
items. A client filters collections by place, time, and keywords with one
query, and fetches no `collection.json`.

Item mirrors contain the items. Raster item mirrors are normative. See [Raster
§ Item mirror](../portolan/formats.md#raster). Do not call the catalog index a
collection mirror. The upstream `collection-mirror` role names the item mirror.
A provenance mirror, a catalog that republishes data it did not produce, is a
different concept. See [Source
Provenance](../portolan/core.md#source-provenance).

## Status

The catalog index is experimental. It uses the Catalog and Collection layout
proposed in
[stac-geoparquet-spec#52](https://github.com/radiantearth/stac-geoparquet-spec/pull/52),
which comes from the discussion in
[stac-geoparquet-spec#17](https://github.com/radiantearth/stac-geoparquet-spec/issues/17).
Upstream has not released this layout, and its columns can change. When
upstream changes the layout, this document changes with it. Portolan adds only
the columns and rules below.

A catalog MAY publish a catalog index now. When the layout changes, the
publisher rebuilds the file. A client SHOULD read the catalog JSON when the
file is missing or its columns do not match this layout.

## Link from the catalog

The catalog at the top of the indexed tree links to the file:

```json
{
  "rel": "data",
  "href": "./collections.parquet",
  "type": "application/vnd.apache.parquet",
  "title": "Catalogs and collections as GeoParquet"
}
```

The link MUST have `rel: "data"` and `type: "application/vnd.apache.parquet"`.
A client MUST match both values. Other `data` links, such as the one on a STAC
API landing page, point to JSON.

A catalog SHOULD publish the file as `collections.parquet` in its root
directory. Clients find the file by its link, not by its name.

## Columns

The upstream layout defines the columns, so this document does not repeat
them. A catalog index MUST follow the upstream table for Catalogs and
Collections. Some fields, such as `id`, `links`, `bbox`, and `license`, have
their own column. The `content` column stores every other field as JSON.

Clients filter and display rows with the optional upstream columns, such as
`title`, `keywords`, `start_datetime`, and `end_datetime`. A writer SHOULD fill
each optional upstream column when the document has the field.

Portolan adds two columns:

| Column | Type | Requirement | Value |
|--------|------|-------------|-------|
| `href` | string | MUST | URL of the `catalog.json` or `collection.json` of the row |
| `parents` | list of struct of `id`, `href` | MAY | The ancestors, from the root to the direct parent |

A client that finds a row opens the document of the row, and upstream has no
column for its URL. So every row fills `href`:

- `href` is absolute, or relative to the index file.
- Resolve a relative `href` in the `links` or `assets` of a row against the
  `href` of the row.

STAC does not require unique catalog ids, and an index that merges several
catalogs can repeat an id. Identify a row by its `href`, not by its `id`.

`parents` lets a client select a subtree with one filter. The links stay the
source of truth for the tree, and `parents` copies them:

- When a file has `parents`, every row fills it. The root catalog row has an
  empty list.
- An ancestor `href` matches the `href` of a `Catalog` row in the file, or
  points to a document outside the file.
- Filter ancestors by `href`, not by `id`.

## Values

Upstream lets a writer choose some values. Portolan fixes them, so that a
client reads every catalog index in the same way:

- The `geometry` of a `Collection` row is `extent.spatial.bbox[0]` as a
  polygon.
- When `bbox[0]` crosses the antimeridian, `west` is greater than `east`.
  Split the geometry into a multipolygon at the antimeridian.
- `bbox` stores the 2D values of `extent.spatial.bbox[0]`, as `xmin`, `ymin`,
  `xmax`, and `ymax`.
- `start_datetime` and `end_datetime` store `extent.temporal.interval[0]` in
  UTC. Each one is null when the interval is open at that end.

## Publication

The index MUST match the catalog and collection JSON at publication time. The
JSON stays the normative representation.

The geometry column follows the [Parquet requirements](../portolan/formats.md#parquet)
for vector data. GeoArrow cannot mix polygons and multipolygons in one column.
So a file that uses a GeoArrow encoding stores every geometry as a
multipolygon.

The file MUST be valid GeoParquet with the `bbox` column declared as its
covering. Rows SHOULD be spatially ordered. The file SHOULD use one row group.
Collections that cover a whole region or the world occur in each row group,
so smaller row groups let no query skip a row group. The search columns are
small, so a client reads each of them in one request.

## Example queries

These DuckDB queries need the spatial extension. The first returns the
collections under `transport` that intersect an area and have data from 2020
or later:

```sql
INSTALL spatial;
LOAD spatial;

SELECT id, title, href
FROM read_parquet('https://example.org/catalog/collections.parquet')
WHERE type = 'Collection'
  AND ST_Intersects(geometry, ST_MakeEnvelope(-3.9, 40.3, -3.5, 40.6))
  AND (end_datetime IS NULL OR end_datetime >= TIMESTAMP '2020-01-01')
  AND list_contains(list_transform(parents, lambda p: p.href),
                    'https://example.org/catalog/transport/catalog.json');
```

The second returns the sub-catalogs under `transport`. Catalog rows have no
geometry or time, so this query has no spatial or temporal filter:

```sql
SELECT id, title, href
FROM read_parquet('https://example.org/catalog/collections.parquet')
WHERE type = 'Catalog'
  AND list_contains(list_transform(parents, lambda p: p.href),
                    'https://example.org/catalog/transport/catalog.json');
```

The ancestor URL in the filter must match the `href` as the file stores it.

A field without its own column is in `content`. The third query reads the
full temporal extent of each collection:

```sql
SELECT id, content->'$.extent.temporal.interval' AS intervals
FROM read_parquet('https://example.org/catalog/collections.parquet')
WHERE type = 'Collection';
```
