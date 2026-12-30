# Portolan Specification — Core

*The keywords MUST, MUST NOT, REQUIRED, SHALL, SHALL NOT, SHOULD, SHOULD NOT,
RECOMMENDED, MAY, and OPTIONAL in this document are to be interpreted as
described in BCP 14 [RFC 2119][] [RFC 8174][] when, and only when, they appear in all
capitals, as shown here.*

This document defines the requirements that apply to every Portolan catalog,
regardless of data format. Format-specific requirements live in
[`formats.md`](formats.md).

## Introduction

The goal of Portolan is to make it easier and cheaper for data providers to publish
their data, and to make that data more accessible to both humans and agents. If
Portolan is successful then all the world's spatial data will be much easier to
query and utilize in decisions that affect all of our lives.

The center of Portolan is the [SpatioTemporal Asset Catalog](https://stacspec.org/) 
specification - every Portolan implementation is a STAC catalog, and can be used 
with any STAC tooling. But where STAC can be used with any data format and can 
be implemented as an API or files on cloud storage, Portolan requires well-formed 
cloud-native formats, stored as files on browser-accessible online services. All
Portolan implementations are [static catalogs](https://github.com/radiantearth/stac-spec/blob/master/best-practices.md#static-catalogs)

- there is no 'Portolan API' like the STAC API, as many of the key benefits of Portolan,
like scalability and lower cost, are achieved by the full embrace of cloud-native geospatial.

Portolan further requires that all catalogs follow the best practices to guide
AI agents to make use of them. Today that means adding an agents.md file to every
catalog and collection and building up a set of 
['skills'](https://github.com/portolan-sdi/portolan-skills) that guide agents to
make use of the cloud-native formats. In the future this will likely evolve as
the general best practices for agents continue to advance.

The specification aims to standardize the minimum requirements for a 'great' catalog,
and to provide guidance to go beyond that. But really the hope is that everyone 
goes well beyond the minimum and tries to make each catalog better than before. The 
aspiration of the authors of the specification is to build a real community of
collaborators who are all working together to build great data catalogs and share
tools and best practices so all can benefit.

## Core Structure

A Portolan catalog is a directory of STAC metadata and cloud-native geospatial
data. It MUST be a valid STAC catalog following STAC 1.1.0, with a root
`catalog.json` always required, even for a single collection.

A catalog is a tree of catalogs, collections, items, and assets: catalogs and
collections are internal nodes, items are leaves, and assets (data files) MUST sit
at the collection or item level. Catalogs organize only and MAY nest into
sub-catalogs; collections MUST be one level deep, containing only items or assets,
never nested collections. Every catalog and sub-catalog MUST contain a
`catalog.json`, an `AGENTS.md`, and a `README.md`; every collection MUST contain a
`collection.json`, an `AGENTS.md`, and a `README.md`.

A catalog has two entry points: `catalog.json` for machines (required at the root)
and `README.md` for humans. It is fully navigable; every catalog, collection, and
item links to the rest, so any object is reachable from any other (see
[Links](#links)).

```
project/
├── catalog.json
├── AGENTS.md
├── README.md
└── {collection_id}/
    ├── collection.json
    ├── AGENTS.md
    ├── README.md
    └── {item_id}/
        └── data.parquet
```

## Conformance and Versioning

A Portolan object declares conformance through the Portolan STAC extension, whose
versioned schema URI carries the specification version the object was authored
against.

Every catalog and collection MUST declare the versioned Portolan schema URI (e.g.
`https://schemas.portolan-sdi.org/portolan/v0.4.0/schema.json`) in its `stac_extensions`
array. The schema URI is the single signal of specification version; no separate
version property is defined. Declaration happens at the catalog and collection
level only, since assets cannot carry `stac_extensions`, and items inherit
conformance from their collection.

The specification version MUST NOT be conflated with the dataset version. Dataset
versioning, where used, MUST use the STAC [version
extension](https://github.com/stac-extensions/version).

All objects within a catalog SHOULD declare the same Portolan schema URI. A
validator MUST flag any catalog or collection whose declared URI differs from the
root catalog's; such a mismatch is a warning, not an error, and a mixed-version
catalog remains valid.

A validator applies the requirements of one specification version to a whole
catalog. A validator MAY apply the requirements of the newest version it
supports, whatever version an object declares. A validator that does this
reports the version whose requirements it applied and the version the object
declares.

Declaring the Portolan extension is a claim of conformance, not proof of it. An
object conforms to this specification only by passing the Portolan validator.
Validation runs in separable passes:

- **Structural validation** against the STAC 1.1.0 schemas, and against the
  schemas of the STAC extensions each object declares. An object that declares
  an extension makes a claim about its own shape; this pass checks the claim.
  The extension registry governs which version's schema applies.
- **Portolan metadata validation**, covering every requirement checkable from
  metadata alone.
- **Portolan data validation**, covering requirements that require reading asset
  bytes, such as GeoParquet spatial ordering, row-group statistics, and embedded
  COG statistics.

The metadata passes MUST be executable without reading asset data; the data pass
MAY be run independently.

Portolan schemas are published at `schemas.portolan-sdi.org`. `versions.json` is a tooling
artifact and is NOT REQUIRED in a catalog.

### Bump policy

The specification is versioned with [SemVer](https://semver.org/), starting
pre-1.0. While pre-1.0, any breaking change bumps the MINOR version (e.g.
`0.1.0` → `0.2.0`), and non-breaking changes bump PATCH. Once the specification
reaches `1.0.0`, normal SemVer applies, with the carve-out below.

A change is **breaking** when a catalog that conformed to the previous version
may no longer conform, or when a tool built against the previous version may
misvalidate. A tool **misvalidates** when it reports an error against a
conforming catalog, or reports no error against a non-conforming one. A change
is **non-breaking** when neither test finds anything. Previously-conforming
catalogs still conform, and a tool built against the previous version returns
the verdicts it returned before.

| Change | What an old tool does | Verdict |
| --- | --- | --- |
| Raise a rule's severity | misses an error that is now due | breaking |
| Add a required field | misses an error that is now due | breaking |
| Remove or rename a field or accepted value | misses an error that is now due | breaking |
| Relax a constraint | reports an error against a catalog that now conforms | breaking |
| Add a warning | emits no warning, and no error was due | non-breaking |
| Clarify wording | returns the same verdicts | non-breaking |

**After `1.0.0`, a relaxation bumps MINOR, not MAJOR.** Normal SemVer maps a
break to MAJOR. A relaxation breaks tools alone, and every catalog that
conformed still conforms, so MINOR carries the signal at the right cost.

**A released schema is immutable.** The schema served at a released URI never
changes, so a catalog validates the same way in a year as on the day it was
published.

## Recommended STAC Extensions

Consistent with the reuse-first approach, Portolan datasets use established STAC
extensions wherever they apply rather than re-encoding the same information in
`portolan`. Which extensions are required versus recommended, the exact schema
URIs and versions to pin, and their usage are defined normatively by the Portolan
STAC Profile (see [`stac/`](../../stac/)), not restated here.

## Catalogs

The canonical entrypoint is a STAC `catalog.json` in the catalog root, which MUST
be valid. Catalogs MAY use nested sub-catalogs for organization but MUST NOT use
nested collections.

## Collections

Each collection lives in a subdirectory named with its collection ID. For a nested
collection the ID is a POSIX path (e.g. `environment/air-quality`) and the
directory sits under one or more intermediate catalog directories (see [Nested
Catalogs, Flat Collections](#nested-catalogs-flat-collections)). A collection
directory MUST contain a `collection.json` and holds one subdirectory per item.
Collection IDs SHOULD contain only lowercase letters, numbers, hyphens, and
underscores, start with a letter, and be unique within the catalog.

A collection MUST refer to its primary data. Use one of these references:

- An asset with the `data` role, on the collection or its items.
- `partition:glob`, for a partitioned collection (see
  [Partitioned Collections](formats.md#partitioned-collections)).

Thumbnail, style, metadata, and PMTiles assets alone are not sufficient.
Clients need a reference to the primary data files.

### Single-File Collections

When a collection holds a single data file (e.g. one GeoParquet file), that data
MUST be represented as a collection-level asset — no item directory or item JSON
is needed (see [Vector](formats.md#vector)). Alongside the `collection.json` and
the `.parquet`, such a collection may optionally carry a `.pmtiles`, a
`thumbnail.png`, and a `styles/` directory.

### Raster Collections

A collection holding multiple raster scenes MUST model each scene as an item
carrying its COG as an item-level asset; scene COGs MUST NOT be listed as
collection-level assets. Per-scene items are what let each scene carry its own
footprint and acquisition time, which a flat asset list cannot express. A
collection holding a single COG follows the single-file rule above: it MUST
expose that COG as a collection-level asset with no item directory (see
[Raster](formats.md#raster)).

## Nested Catalogs, Flat Collections

Portolan organizes hierarchy with nested catalogs, not nested collections:
intermediate levels are catalogs (`catalog.json`) and collections are always
leaves. A collection MUST NOT contain a child collection. This keeps collections
flat for STAC API compatibility while still allowing thematic organization above
them. A nested collection's ID is its POSIX path from the catalog root (e.g.
`environment/air-quality`); `portolan add` writes a `catalog.json` at each
intermediate level and links parent to child down to the leaf `collection.json`.

In directory terms, the root holds the root `catalog.json`, a level above a
collection holds an intermediate (thematic) `catalog.json`, a data directory holds
the leaf `collection.json`, and a subdirectory within a collection may hold a
`catalog.json` that organizes many items. Deep nesting is allowed, with every
level above the leaf a catalog; a catalog may also appear below a collection to
organize its items (for example, a raster collection grouping items by year). A
catalog or collection with twenty or more children SHOULD organize them into
subcatalogs, thematic or otherwise, so users can browse the data.

```
environment/
├── catalog.json              ← intermediate catalog
├── air-quality/
│   ├── collection.json       ← leaf collection (data)
│   └── pm25.parquet
└── water-quality/
    ├── collection.json       ← leaf collection (data)
    └── turbidity.parquet
```

A `collection.json` with a child collection subdirectory beneath it is invalid.

## Items

Most collections represent their data as one or more STAC items, each with its own
metadata and assets. Portolan adds nothing to the STAC 1.1 Item beyond core: an
item MUST be a valid STAC item, carrying an `id`, a `geometry` and `bbox` (or null
geometry for non-spatial data), a `datetime` or a `start_datetime`/`end_datetime`
interval, its assets, and the structural links defined under [Links](#links).
The `datetime` clause restates STAC 1.1 core validity and is enforced by
structural validation; the Portolan-level guidance to carry an explicit
`datetime` lives under [Temporal Metadata](#temporal-metadata) as a SHOULD.
Item-level detail that other extensions already cover — file, raster, vector —
MUST use those extensions rather than being re-specified here.

Items are not always required. A single-file collection has none: its data is a
collection-level asset (see [Single-File Collections](#single-file-collections)).
A partitioned collection MAY represent each partition as an item, but this is not
required — see [Partitioned Collections](formats.md#partitioned-collections) for
when it is worthwhile. An ordinary collection with multiple distinct data files represents
each as an item.

Where items do exist, each one MUST carry at least one asset with the `data`
role. An item exists to attach per-file metadata to a data file, so an item
without one describes nothing.

## Assets

Every asset MUST have an `href`. The `href` MAY be relative or absolute.
Because browsers can't open `s3://` URLs or other bucket URLs, publishers
SHOULD use `https` for an absolute `href`. If an absolute `href` uses another
scheme, publishers MUST also add an HTTPS URL for the same data to the asset’s
[`alternate`](https://github.com/stac-extensions/alternate-assets) field. If
the `href` is an `https` URL or a relative path, and the same data also has an
`s3://` or other bucket URL, publishers SHOULD add that URL to `alternate` too.
Every asset MUST also have a `type` and at least one role. Every asset SHOULD
have a `title` and a `description`.

The required media type for each core format is:

| Format | Media type |
|--------|------------|
| GeoParquet and plain Parquet | `application/vnd.apache.parquet` |
| COG | `image/tiff; application=geotiff; profile=cloud-optimized` |
| PMTiles | `application/vnd.pmtiles` |
| COPC | `application/vnd.laszip+copc` |
| Thumbnail | `image/png`, `image/jpeg`, or `image/webp` |

Roles describe what each asset is for. Portolan uses the standard STAC role names
wherever they fit and requires at least one per asset: `data` for the primary
GeoParquet, COG, or Parquet; `visual` for the PMTiles rendering derivative;
`thumbnail` for the preview image; `metadata` for sidecar metadata, with
`iso-19115` used specifically for an ISO 19115 file. Multiple roles on one asset
are fine — use all that apply. The `style` role, used for MapLibre style files, is
a Portolan-defined role rather than a standard STAC one (see [Visualization
Styles](#visualization-styles)).

The `source` role identifies an upstream original from which a cloud-native asset in this catalog was derived. For example, a publisher that converts an upstream Shapefile or GeoPackage to GeoParquet may include the original file as a `source` asset. PORTO-FMT-002 says that a mirror SHOULD include the original when it is directly downloadable rather than available only through an API. This means linking to the upstream file; the publisher does not need to retain, rehost, or redistribute it. A `source` asset is exempt from the format requirements because it represents the upstream original and may use a non-cloud-native format. A catalog that provides metadata for data that is already available upstream in a cloud-native format does not need a `source` asset; its `data` asset points directly to the upstream data. `collection-mirror` identifies the STAC-GeoParquet copy of a collection's items, as specified under Item mirror in formats.md.

Portolan reuses existing extensions rather than restating their fields: `file` for
`file:values`, `table` for schema and columns, `raster` and `vector` for band and
layer detail, `license` for per-asset license, and `scientific` for citation or
DOI.

If an asset's `href` points to the STAC object that contains it, the publisher
MUST omit `file:size` and `file:checksum` from that asset's metadata.
Adding a checksum to the same `collection.json` changes the file.
The checksum would then be incorrect.

Other assets SHOULD include `file:size` and `file:checksum` from the [file
extension](https://github.com/stac-extensions/file). Clients use the size to
plan a download and the checksum to verify the downloaded bytes.

Publishers can compute both at little cost for files they upload.
They cannot always compute them for data they catalog but do not host.
The fields are optional. Omit a field if a valid value is unavailable.

A `file:checksum` MUST use multihash encoding, not a raw sha256 string. Any
`file:size` and `file:checksum` an asset carries MUST match the bytes its `href`
resolves to. A stale value is a conformance failure, so a publisher that cannot
keep one current should omit it.

**Primary-vs-alternate.** A non-cloud-native representation MAY be included as an
alternate asset as long as an equivalent cloud-native primary asset exists (e.g. a
GeoJSON alongside the required GeoParquet). The cloud-native asset is the primary;
the rest are alternates.

## Links

Every catalog, collection, and item MUST include the structural links that make
the tree navigable: a catalog or collection MUST include `root` and `parent` links
(except the root catalog, which has no parent) and a `child` or `item` link for
every object it contains; an item MUST include `root`, `parent`, and `collection`
links. Every structural link MUST carry a `type` of `application/json` (or
`application/geo+json` for links to items).

Structural links can be relative or absolute; Portolan takes no position.
Relative links keep a catalog portable, so the same tree of files validates
locally, in staging, and in production without a rewrite. Absolute links name
their location outright, which some hosts and clients handle more reliably.
The [STAC best practices on the use of
links](https://github.com/radiantearth/stac-best-practices/blob/main/best-practices-catalog-and-collection.md#use-of-links)
walk through the choice.

A catalog served over the internet from a single fixed URL SHOULD carry an
absolute `self` link on its root catalog. The link records the canonical
location, so someone holding a downloaded copy can see where it came from, and
a tool can resolve the catalog's relative references into URLs from the
metadata alone. STAC requires that a `self` link be
[absolute](https://github.com/radiantearth/stac-spec/blob/master/commons/links.md#relation-types).

Every link in a catalog MUST resolve. A validator MUST resolve each relative link
against the catalog's own file tree, whether on a local filesystem or on object
storage, and confirm the referenced file is present and is the correct object,
rather than merely checking that the `href` is present or well-formed. A link that
fails to resolve, or resolves to the wrong object, is a conformance failure.

A validator resolves an absolute structural link through the base that the root
`self` link names. It strips that base from the `href`. It then resolves the
remainder against the file tree, as it does for a relative href.

A catalog that carries absolute structural links without a root `self` link
gives a validator no base. The validator reports nothing for those links,
because it cannot place them. An `href` that does not start with the base gets
the same treatment. A root catalog that links a child in a different bucket
therefore gets no check on that link.

The requirement to resolve still holds. A publisher who wants the check keeps a
root `self` link.

Provenance (`via`) links are covered under [Source Provenance](#source-provenance).

### Alternate-Language Trees

A catalog MAY publish one STAC object tree for each language. The root catalog links
to each translated root with an `alternate` link, as defined by the STAC
[Language](https://github.com/stac-extensions/language) extension. The profile's
extension registry pins the version of that extension to declare.

A translated tree represents the same catalog in another language. It is not part of
the containment tree. A catalog MUST NOT link to a translated root with `child` or
`item`.

Each language tree has its own root catalog. That root has no `parent` link. Every
`root` link in the tree points to that root catalog. Equivalent objects keep the same
ID across language trees.

A validator MUST treat a translated root as the start of a separate language tree. It
MUST NOT report missing containment links or duplicate IDs between language trees.

Publishers choose which languages and objects to translate. [Multilingual
Catalogs](../best-practices/multilingual-catalogs.md) gives maintenance guidance.

## Human-Readable Titles

STAC Browser and other clients render `child` and `item` link titles directly;
without them a client must fetch every child just to display its name. Portolan
therefore requires human-readable titles throughout: every `catalog.json` and
`collection.json` MUST have a non-empty `title` and `description`; titles MUST be
human-readable, so a raw slug (`snake_case`) or a technical namespace prefix
(`ns:LayerName`) is not acceptable; and every `child` and `item` link MUST include
a `title`. A validator checks readability heuristically; it MUST flag a title that
fails the check, and because heuristics misfire, the finding is a warning, not an
error.

## Bounding Boxes and Spatial Extent

Bounding boxes carry the spatial footprint that drives extent unions and map-UI
browsing, and garbage coordinates poison the catalog-level extent and break
viewers. So every `bbox` — catalog extent, collection extent, and item — MUST:

- contain no `NaN` or infinite values (including 3D elevation coordinates);
- contain no sentinel "effectively infinite" values (e.g. `±1.79e308`);
- use only WGS84 coordinates in range (longitude -180 to 180, latitude -90 to 90)
  with south ≤ north; and
- in a 3D bbox, order the vertical axis with minimum elevation ≤ maximum
  elevation.

STAC requires `extent.spatial.bbox` for collections; for tabular (non-geospatial)
collections it represents the area of interest the data pertains to, not a
geometric footprint (see [Tabular](formats.md#tabular-non-geospatial)).

## Temporal Metadata

Items SHOULD carry an explicit `datetime` (or a `start_datetime` /
`end_datetime` interval) describing when the data applies.

## Data Storage

Clients read some formats in parts. They use byte-range requests to fetch only
the bytes they need. The byte-range rules below apply to files with these
partial-read media types:

- COG: `image/tiff; application=geotiff; profile=cloud-optimized`
- GeoParquet and Parquet: `application/vnd.apache.parquet`
- PMTiles: `application/vnd.pmtiles`
- COPC: `application/vnd.laszip+copc`

Clients read other files in full, such as STAC JSON, Markdown, PNG thumbnails,
and style JSON. Byte-range support is optional for those files.

A metadata-only catalog on GitHub Pages that contains only STAC JSON and
Markdown can conform without byte-range support. Its files still need
to meet the CORS requirements below.

These requirements apply only to metadata and asset files that the publisher
uploads and controls.

### Byte-range requests

For a file with a partial-read media type, the server MUST honor
byte-range requests for that file, return `206 Partial Content` for successful
range requests, and advertise `Accept-Ranges: bytes`. The server MUST also
return an accurate `Content-Length` for `HEAD` requests for that file.

A server that hosts any metadata or asset files MUST support HTTP/1.1 or later. HTTP/2 or
HTTP/3 is RECOMMENDED.
Endpoints that compress or transform responses in ways that break range
semantics are not conformant.

### Cross-origin resource sharing (CORS)

To let browsers read files directly, servers MUST allow cross-origin `GET` and
`HEAD` requests for all metadata and asset files. Use
`Access-Control-Allow-Origin: *` or an equivalent policy that permits reads.

For a file with a partial-read media type, the server MUST also:

- Allow `Range`, `If-Match`, `If-Modified-Since`, `If-None-Match`, and
  `If-Unmodified-Since` through `Access-Control-Allow-Headers`.
- Expose `Content-Range`, `Accept-Ranges`, and `ETag` through
  `Access-Control-Expose-Headers`.

Browsers can already read `Content-Type` and `Content-Length` across origins,
so these headers don't need to be exposed.

The conditional-request headers let a browser revalidate a cached range instead
of refetching it, which keeps tile and range readers cheap on repeat views.
Provider-specific headers such as `x-amz-*` and `x-goog-*` fall outside this
requirement, since reading a public catalog takes no signed request. Portolan
leaves cloud-specific configuration to separate guidance.

### Validation

Catalogs also reference bytes that the publisher does not host, including
upstream sources that a mirror complements and original files carried over from
an upstream source. Because those servers are operated by third parties and are
outside the publisher's control, the requirements above do not apply to them.

A validator MUST probe the servers that host the publisher's metadata and asset
files. It MUST NOT require third-party servers to meet these requirements for
upstream copies.

If an upstream server lacks byte-range support or CORS headers, clients may
have fewer ways to access that copy. The catalog's conformance depends on the
publisher's copies.

## Providers

Every collection MUST identify the parties responsible for its data through the
STAC `providers` field. The list MUST include at least one provider with the
`producer` role, the organization that originally captured or created the data,
and exactly one provider with the `host` role, listed as the last element. The
host is the organization responsible for operating and maintaining this copy of
the catalog and its data, not the underlying cloud vendor whose storage it happens
to sit on; a catalog on S3 maintained by a city GIS office lists the office as
host, not AWS. Providers with the `processor` and `licensor` roles SHOULD be
included where they apply. A single organization MAY hold multiple roles; a
self-published dataset will typically list one provider as both producer and host.
Catalogs MAY also declare providers, but the collection-level declaration is
authoritative.

The host provider MUST include contact information: a `url` pointing to a page
where the maintainer can be reached, or an `email` field with a maintainer
address. `email` is not a core STAC field but is a valid extension of the provider
object, and the Portolan schema enforces that at least one of the two is present.
This is the maintainer-contact requirement for every Portolan catalog; a catalog
whose host provides neither is non-conformant. A collection MAY additionally use
the [contacts](https://github.com/stac-extensions/contacts) extension for richer
contact information, but doing so does not replace the url-or-email requirement on
the host provider.

## Source Provenance

Often a Portolan catalog is a mirror that complements an official source with
cloud-native formats rather than being the source itself, and users need to trace
back to the original. Every Portolan catalog is therefore one of two kinds:

- **Official** — published by the originating authority for the data. The catalog
  is a canonical home for the data, not a copy of one.
- **Mirror** — a cloud-native copy that complements a source maintained elsewhere.
  The mirror exists to add open formats, better access, or discoverability; the
  authoritative copy lives at the source.

Which kind a catalog is, is derived from its providers, not declared through any
dedicated property. A catalog is official when its producer and host are the same
organization; it is a mirror when they differ. An organization hosting data it did
not produce is a mirror under this definition even when it is the primary
distributor; the `via` link then simply records where the data originated.

A mirror MUST include at least one `via` link to the original source's HTML
page, with `type` set to `text/html`. Additional `via` links MAY reference
upstream services that supply the data, with `type` set to the media type
returned by each service.

If the original source publishes a STAC catalog, the mirror MUST also include
a `canonical` link to that catalog. Users and agents can follow this link to
the authoritative metadata.

A validator cannot determine from the mirror's metadata alone whether the
source publishes a STAC catalog. A validator MAY report a missing `canonical`
link as informational, but never as a failure.

The `via` and `canonical` links MAY both be present and point to different
targets, such as a human-readable page and a STAC root.

An official catalog has no upstream `via` or `canonical` link because its
publisher is the original source.

During a mirror sync, the tool MUST set the top-level `updated` field on every
catalog and collection it checks. Use the sync time in RFC 3339 format.
Set the value even if the source has not changed.
Leave `updated` unchanged on catalogs and collections outside that sync.

Syncing updates the metadata, so the existing STAC field is sufficient.
Consumers can compare `updated` with the source to check how current the copy is.
Sync frequency and more detailed source-freshness metadata are deferred to a
future version.

## License

Every collection MUST declare a `license` in its `collection.json`. The value MUST
be an SPDX license identifier (e.g. `CC-BY-4.0`, `Apache-2.0`), or the STAC value
`other` when no SPDX identifier fits, in which case the collection MUST include a
license link (`rel: license`) pointing to the license text. The deprecated STAC
1.1 value `proprietary` MUST NOT be used. A collection whose data is genuinely
restricted still declares its license explicitly rather than omitting it.

## AGENTS.md

Every catalog and collection MUST include an `AGENTS.md` in Markdown, referenced in
the STAC `links` array (`rel: "agents"`, `type: text/markdown`). It is a link, not
an asset — it describes the data, it is not the data. Beyond existing and being
linked, its content is open-ended; the aim is to help agents use the data well,
covering access patterns (base URLs, S3 paths, code examples), useful aggregations
and queries, data-quality notes, related collections, and schema or
coordinate-system conventions — anything non-obvious. See
[best-practices](../best-practices/) for guidance on what makes a good `AGENTS.md`.

## README.md

Every catalog and collection MUST have a `README.md` in Markdown, referenced in the
STAC `links` array (`rel: "describedby"`, `type: text/markdown`). Like `AGENTS.md` it
is a link, not an asset — it describes the data, it is not the data. `describedby` is
the IANA-registered relation for a resource carrying a description of the linked
resource, and is already common in STAC. The `README.md` MUST contain at minimum a
title, description, license, and data provenance.

## Catalog Logo

Logos help readers recognize catalogs in a registry listing. A catalog,
collection, or item MAY include a logo link with `rel: "icon"`.

STAC defines no `logo` relation. `icon` is registered with IANA, and stac-js and
STAC Browser already read it. STAC uses `preview` for a preview of the data
itself, so `preview` is not the relation for a logo. A collection publishes its
data preview as a `thumbnail` asset, described under
[Visualization](#visualization).

An `icon` link MUST declare a `type`, and that type MUST be one of `image/apng`,
`image/avif`, `image/gif`, `image/jpeg`, `image/png`, `image/svg+xml`, or
`image/webp`. A client drops an icon whose media type it does not recognize, so an
undeclared type renders nowhere. stac-js rejects `image/svg+xml`. STAC Browser
therefore does not show an SVG logo.

An `icon` link SHOULD carry a `title`. A page that renders the logo needs the
title as the image's accessible label. Only the publisher knows what the logo
shows.

The `href` SHOULD be relative, which keeps the catalog portable for the reason
[Links](#links) gives. A catalog stores the image under `_assets/` beside the root
`catalog.json`. An absolute `href` to an external host stays valid, and a publisher
who serves one logo across several catalogs will use one.

## Metadata

Collections SHOULD include machine-readable metadata (e.g. [Apache
Ossie](https://ossie.apache.org/)) when they have many coded or categorical
variables or complex classification schemes, and SHOULD include column
descriptions, which will likely become a requirement as tooling matures.

## Visualization

Every geospatial collection MUST provide a way to render its data with zero
infrastructure, either by:

- **rendering from source** — the data asset is small and simple enough for
  clients to draw directly (e.g. a small GeoParquet, or a COG that is already
  display-ready, whether through an embedded color table or as a continuous raster
  colorized at draw time via the render extension and the required min/max
  statistics); or
- **a visualization derivative** — an additional cloud-native product optimized
  for rendering, published as a collection-level asset with `roles: ["visual"]`;
  PMTiles is the recommended vector format today.

[Raster](formats.md#raster) describes overview COGs for collections of
multiple rasters.

A consumer decides by inspection: use a `visual` asset if present, otherwise render
from source. Non-geospatial collections are exempt. Whether an asset is small and
simple enough to render from source is not decidable from metadata, so a validator
cannot enforce this requirement directly; it MAY advise, as informational, when a
large vector collection lacks a `visual` derivative. Collections MUST include a
thumbnail generated from default styling and MUST provide visualization styles as
standalone STAC assets appropriate to the render path, except where the render path
is self-rendering (a display-ready COG or a small GeoParquet drawn directly), which
needs no separate style file.

### Visualization Styles

When a collection provides a render path it MUST provide at least one style telling
clients how to draw it, in a format appropriate to that render path. Style files are
STAC assets: each style MUST be registered as a collection-level asset carrying the
`style` role, alongside the data and thumbnail. A client or agent discovers a
collection's styles by filtering assets on that role, so no separate manifest is
needed and this specification defines none. Because STAC assets are an unordered
JSON object, and because STAC states that asset keys carry no meaning a client is
expected to understand, the default style is identified by a second role rather
than by position or key: when a collection provides more than one style, exactly
one style asset MUST carry both `style` and `default` in its `roles`. STAC
encourages multiple roles per asset, so this needs no extension. Asset keys stay
free-form — `style-<variant>` keys such as `style-labeled` are the convention —
and every style carries a human-readable name in its `title`. Where a collection
provides exactly one style, that style is the default and needs no marker, though
carrying the `default` role there too is encouraged so a client can find the
default the same way everywhere.

The choice of style format depends on the data format (see
[`formats.md`](formats.md)). For vector data (i.e., PMTiles), it is a MapLibre
GL style file. A classified raster uses the color table embedded in its COG,
with its classes described as in [Classified rasters](formats.md#raster).
Styling for continuous and multiband rasters is still under discussion (see
[`specs/incubating/raster-styling.md`](../incubating/raster-styling.md)).

Layer styles — a pure-portrayal profile of the MapLibre style format that
carries drawing rules only, with no data location or map state — are
incubating as the required form for vector styles (see
[`specs/incubating/layer-styles.md`](../incubating/layer-styles.md)).

[RFC 2119]: https://www.rfc-editor.org/info/rfc2119
[RFC 8174]: https://www.rfc-editor.org/info/rfc8174
