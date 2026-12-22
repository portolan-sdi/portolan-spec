# Incubating — GTFS feeds

**Status: Open — draft profile, one implementation in progress.**

This profile says how a catalog publishes a
[GTFS Schedule](https://gtfs.org/documentation/schedule/reference/) feed. A
GTFS feed is a zip of related CSV tables. The tables are consistent with each
other only inside one release. A `trip_id` in one release does not have to
match the same `trip_id` in the next release. The profile therefore keeps all
the tables of one release together, and versions them as one unit.

Nothing here is part of the conformance surface for the current Portolan
version.

## Scope

The profile applies to GTFS Schedule feeds. GTFS Realtime is out of scope,
because it is a stream and not a file.

A **feed** is one GTFS zip whose root holds `agency.txt` and the other feed
files. Some publishers ship more than one feed in one download. For example,
SEPTA's `gtfs_public.zip` holds `google_bus.zip` and `google_rail.zip`. Each
inner zip is one feed.

A **release** is the content of a feed at one time. A new release starts when
the bytes of the feed zip change.

## Collection

- A catalog MUST publish each feed as one collection.
- A catalog MUST NOT split the tables of one feed across collections.
- A catalog SHOULD NOT combine two feeds in one collection. Two feeds can use
  the same IDs for different things.

This is an exception to the single-file rule in
[core.md](../portolan/core.md#single-file-collections) and to the single
Parquet asset rule in
[formats.md](../portolan/formats.md#tabular-non-geospatial). A GTFS collection
has one collection-level `data` asset for each table.

## Tables

- The collection MUST have one `data` asset for each file in the feed. This
  includes files that the GTFS reference does not define, such as SEPTA's
  `route_stops.txt` and `lines.txt`.
- The asset key SHOULD be the file name without `.txt`. For example, the key
  for `stop_times.txt` is `stop_times`.
- Each table MUST keep every column and every row of its source file.
- Each asset SHOULD carry `table:columns` from the
  [table extension](https://github.com/stac-extensions/table).

### Types

The GTFS reference gives a type to each field. A catalog SHOULD use these
Parquet types:

| GTFS type | Parquet type | Why |
|---|---|---|
| ID, Text, URL, Email, Phone number | `STRING` | An ID such as `00123` loses its leading zeros as a number. |
| Date (`YYYYMMDD`) | `DATE` | |
| Time (`HH:MM:SS`) | `STRING` | A trip that runs past midnight has a time such as `24:00:36`. Most time types reject it. |
| Enum, Integer, Non-negative integer | `INT32` or `INT64` | |
| Float, Latitude, Longitude | `DOUBLE` | |

A column that the reference does not define keeps the type that the
publisher's converter infers. A catalog MAY store it as `STRING`.

### Geometry

- `stops` SHOULD be GeoParquet, with a point geometry built from `stop_lat` and
  `stop_lon`. It MUST keep `stop_lat` and `stop_lon`.
- `shapes` SHOULD be GeoParquet, with one point for each row. It MUST keep its
  rows. A line for each `shape_id` is a derivative, and it MUST NOT replace the
  table.
- Every other table is plain Parquet.

A collection MAY link one PMTiles archive that draws shapes as lines and stops
as points.

## Versions

- A new release MUST produce a new version of the whole collection.
- When a catalog publishes a version, it MUST replace every table. It MUST NOT
  keep a table from an earlier release beside tables from the new one.
- A catalog that keeps earlier versions MUST archive all the tables of one
  release together. Example layout: `versions/<version>/<table>.parquet`.
- The version id SHOULD be `feed_version` from `feed_info.txt` when the feed
  has it. Otherwise, use the date the catalog found the release. Versions follow
  the [version extension](https://github.com/stac-extensions/version), as
  [core.md](../portolan/core.md#conformance-and-versioning) requires.
- A catalog MUST NOT compare IDs across versions. AGENTS.md MUST say that joins
  are valid only inside one version.

## Source

The collection SHOULD carry the feed zip as a `source` asset (PORTO-FMT-002).
A catalog that keeps earlier versions SHOULD archive each release's zip with
its tables. GTFS tools such as validators and routing engines read the zip,
not Parquet.

## Extent

- `extent.spatial.bbox` is the bounds of `stops`.
- `extent.temporal` SHOULD come from `feed_start_date` and `feed_end_date` in
  `feed_info.txt`. When the feed has no `feed_info.txt`, use the first and last
  dates of `calendar` and `calendar_dates`.

## Documentation

AGENTS.md MUST name the join keys between the tables, as
[formats.md](../portolan/formats.md#tabular-non-geospatial) requires for
tables in separate files. At minimum:

| From | To | Key |
|---|---|---|
| `routes` | `agency` | `agency_id` |
| `trips` | `routes` | `route_id` |
| `trips` | `calendar`, `calendar_dates` | `service_id` |
| `trips` | `shapes` | `shape_id` |
| `stop_times` | `trips` | `trip_id` |
| `stop_times` | `stops` | `stop_id` |

## Open questions

1. Should a validator detect a GTFS collection by its asset keys, or by an
   explicit marker?
2. Should the profile define a `gtfs:` field for the version that
   `feed_info.txt` states, apart from the catalog version?
   [#288](https://github.com/portolan-sdi/portolan-spec/issues/288) covers
   source release dates in general.
3. Should the `shapes` table keep its rows as points, or should the profile
   allow a line table as the `data` asset?
