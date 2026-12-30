# Incubating Specs

This folder holds ad-hoc specifications that are being formalized but are not yet
stable enough to be normative in [`specs/portolan/`](../portolan/). They range from
requirements whose exact encoding is still settling to whole areas (like point
clouds) that are waiting on a reference implementation.

Content here is **not** part of the conformance surface for the current Portolan
version. When a topic stabilizes, it graduates into `core.md` or `formats.md` and
its incubating doc is removed. Debate happens in GitHub issues and PRs.

| Doc | Status |
|-----|--------|
| [`layer-styles.md`](layer-styles.md) | Incubating — layer styles, a pure-portrayal profile of the MapLibre style format, to replace self-contained styles ([#235](https://github.com/portolan-sdi/portolan-spec/issues/235)) |
| [`raster-styling.md`](raster-styling.md) | Open — how raster styles are expressed ([#41](https://github.com/portolan-sdi/portolan-spec/issues/41)) |
| [`point-cloud.md`](point-cloud.md) | Deferred — awaiting a COPC reference implementation |
| [`geotiff-stats-headers.md`](geotiff-stats-headers.md) | Encoding detail for the (normative) COG statistics requirement |
| [`spatial-order.md`](spatial-order.md) | Open — how a validator measures spatial order; graduates after the v0.3 release ([#188](https://github.com/portolan-sdi/portolan-spec/pull/188)) |
| [`zarr.md`](zarr.md) | Open — draft profile for Zarr raster stores, awaiting implementations ([#132](https://github.com/portolan-sdi/portolan-spec/issues/132)) |
| [`iceberg.md`](iceberg.md) | Open — how a catalog publishes an Iceberg table over its GeoParquet ([#200](https://github.com/portolan-sdi/portolan-spec/issues/200)) |
| [`stac-geoparquet.md`](stac-geoparquet.md) | Partly graduated — raster item mirrors are normative; the catalog index is experimental, in use, and follows upstream ([#44](https://github.com/portolan-sdi/portolan-spec/issues/44)) |
