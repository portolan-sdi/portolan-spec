# Incubating — Portolan style profile

**Status: draft proposal, under discussion
([#235](https://github.com/portolan-sdi/portolan-spec/issues/235); context in
[#207](https://github.com/portolan-sdi/portolan-spec/issues/207) and
[#41](https://github.com/portolan-sdi/portolan-spec/issues/41)).**

This document proposes a **Portolan style**: a profile of the
[MapLibre style spec](https://maplibre.org/maplibre-style-spec/) that holds
portrayal and nothing else. A Portolan style tells a client how to draw a
dataset. It does not say where the data lives, where the camera starts, or
what the map around it looks like.

## Problem

Today [`formats.md`](../portolan/formats.md#pmtiles) requires a complete,
self-contained MapLibre style whose `sources.data.url` points at the PMTiles
file. That works for one narrow case — load the style directly in MapLibre
GL JS — but it couples three things that change on different schedules:

- **The data location lives inside the style.** When the PMTiles file moves,
  or the collection is mirrored, every style breaks. The same data served two
  ways (PMTiles and GeoParquet) needs two styles that differ only in
  `sources`.
- **A full MapLibre style can carry map state**, not only portrayal:
  `center`, `zoom`, `bearing`, `pitch`, `projection`, `terrain`, `sky`,
  `light`, and `sources`. Nothing in the current text forbids these, so a
  consumer that is not MapLibre GL JS — a thumbnail renderer, a legend
  builder, a style converter, a map-composition tool — must guess which
  parts of the file to honor.
- **Styles cannot be reused across contexts.** An item cannot cleanly fall
  back to its collection's style ([#207](https://github.com/portolan-sdi/portolan-spec/issues/207)),
  and a map that composes several collections cannot apply a collection's
  style to its own source without stripping the style first
  ([#235](https://github.com/portolan-sdi/portolan-spec/issues/235)).

## Proposal

A **Portolan style** is a valid MapLibre style document that a publisher
promises is pure portrayal:

1. The document contains only these root properties: `version`, `name`,
   `metadata`, `layers`, and optionally `sprite`, `glyphs`, and
   `font-faces`.
2. The document does not contain `sources`, `center`, `zoom`, `bearing`,
   `pitch`, `projection`, `terrain`, `sky`, or `light`.
3. Every style layer sets `source` to the reserved name `data` (the
   convention [`formats.md`](../portolan/formats.md#pmtiles) already uses).
   The name binds to whatever source the consumer supplies; it never names a
   `sources` entry in the file.
4. Style layers keep `source-layer` where the data has named layers (vector
   tiles). For data with a single set of features (GeoParquet, GeoJSON,
   FlatGeobuf), consumers ignore `source-layer`.

### Binding rules

A consumer applies a Portolan style to a source as follows:

- It binds the reserved source name `data` to the source at hand.
- If the source has named layers, only the style layers whose
  `source-layer` exists in the data apply.
- If the source has a single set of features, all style layers that can
  draw the data apply.

One style therefore serves both the PMTiles and the GeoParquet of the same
data. These rules match the ones adopted by the
[STAC maps extension](https://github.com/stac-extensions/maps) (its PR #10
also reduces an applied stylesheet to `layers`, `sprite`, `glyphs`, and
`font-faces`), so a Portolan style is consumable there without change.

### Why a profile, not a new format

A Portolan style is a MapLibre style minus its `sources`, not a dialect.
MapLibre tools read the file once a consumer injects a `data` source, which
is one JSON assignment. One caveat is stated rather than hidden: the strict
MapLibre validator requires root `sources`, so a profile file on its own
fails that check. Validating a profile style therefore means injecting a stub
`data` source first, or using a profile-aware validator. Whether the profile
should instead keep a stub `sources` entry in the file is an open question
below. Validation of the profile itself is cheap: check that the forbidden
root properties are absent and that every style layer's `source` is `data`.

## What this changes in the main text

If this graduates, [`formats.md`](../portolan/formats.md#pmtiles) stops
requiring `sources.data.url` inside the style. The collection's STAC assets
already say where the data is (`visual` and `data` roles); the style stops
repeating it. Open questions for the transition:

- **Direct loading.** A Portolan style is not directly loadable by MapLibre
  GL JS, because it has no `sources`. Options: (a) clients compose the
  source from the collection's assets, which Portolan clients already
  resolve by role; (b) publishers MAY additionally publish a self-contained
  "preview" style in the current form, marked with a distinct role; (c) keep
  the current self-contained requirement and add the profile as a second,
  preferred form during a deprecation window.
- **Media type.** The current text uses `application/vnd.mapbox.style+json`,
  which is unregistered and ambiguous between Mapbox and MapLibre (they have
  diverged). A MapLibre media type has been requested upstream
  ([opengeospatial/ogcapi-styles#58](https://github.com/opengeospatial/ogcapi-styles/issues/58)).
  This profile keeps the current media type until that settles; the profile
  itself could be signaled with a `metadata` key or a `profile` parameter.
- **Raster.** This profile covers vector portrayal. Raster portrayal remains
  with [`raster-styling.md`](raster-styling.md); the two should graduate
  with compatible shapes.
- **Strict-validator shape.** Whether a profile file should carry a stub
  `sources` entry (for example `{"data": {"type": "vector", "tiles": []}}`)
  so the unmodified MapLibre validator passes it, at the cost of a little
  noise in every file.
- **Validation.** Whether the profile check becomes a normative requirement
  that validators enforce, and where the profile's JSON Schema lives.

## Use cases

- A user wants one style to work for a collection's PMTiles and its
  GeoParquet, so a browser and a desktop GIS draw the data the same way.
- A user wants to compose a map from several collections and apply each
  collection's default style to layers the map defines, without hand-editing
  `sources` out of each style.
- A publisher wants to mirror a catalog to another bucket without rewriting
  the URL inside every style file.
- A tool wants to generate a legend or a thumbnail from a style without
  guessing which parts of the file are portrayal.
