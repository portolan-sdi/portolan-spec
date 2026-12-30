# Incubating — Layer Styles

**Status: incubating ([#235](https://github.com/portolan-sdi/portolan-spec/issues/235)).
This document replaces the self-contained style requirement in
[`formats.md` → PMTiles](../portolan/formats.md#pmtiles) when it graduates into
`core.md` and `formats.md`.**

A **layer style** is a style document that holds portrayal and nothing else: it
tells a consumer how to draw a dataset, and it does not say where the data lives,
where the camera starts, or what the map around it looks like. It is defined as a
profile of the [MapLibre style spec](https://maplibre.org/maplibre-style-spec/),
so MapLibre tooling reads it once a source is bound. The definition is not
Portolan-specific and is intended to incubate into an independent specification
that Portolan references; the same profile is defined in the
[Cloud-Native Map spec](https://github.com/cholmes/cng-map-spec), and the two
definitions stay identical.

## Requirement

Every vector visualization style registered with the `style` role (per
[`core.md` → Visualization Styles](../portolan/core.md#visualization-styles))
MUST be a layer style.

Self-contained MapLibre styles — styles that carry `sources` with data
locations — are deprecated as `style` assets. Consumers SHOULD continue to
accept them during the transition, applying the binding rules below to their
`layers` and ignoring everything else.

## Layer style

A layer style is a JSON document with these properties and no others:

| Property     | Rule |
| ------------ | ---- |
| `version`    | **REQUIRED.** `8`, per the MapLibre style spec. |
| `name`       | **REQUIRED.** A human-readable name. |
| `layers`     | **REQUIRED.** MapLibre style layers, with the constraints below. |
| `metadata`   | Optional, per the MapLibre style spec. |
| `sprite`     | Optional, per the MapLibre style spec. |
| `glyphs`     | Optional, per the MapLibre style spec. |
| `font-faces` | Optional, per the MapLibre style spec. |

`sources`, `center`, `zoom`, `bearing`, `pitch`, `projection`, `terrain`,
`sky`, and `light` MUST NOT be present.

Every style layer MUST set `source` to the reserved name `data`. The name
binds to whatever source the consumer supplies; it never names a `sources`
entry in the file. Style layers MUST keep `source-layer` where the data has
named layers (vector tiles).

```json
{
  "version": 8,
  "name": "Places — theme colors",
  "layers": [
    {
      "id": "places",
      "type": "circle",
      "source": "data",
      "source-layer": "places",
      "paint": {
        "circle-color": "#D9664E",
        "circle-radius": 4
      }
    }
  ]
}
```

## Binding

A consumer applies a layer style to a source as follows:

- It supplies a source and binds the reserved name `data` to it.
- If the source has named layers (vector tiles), only the style layers whose
  `source-layer` exists in the data apply.
- If the source has a single set of features (GeoParquet, GeoJSON,
  FlatGeobuf), `source-layer` is ignored and all style layers that can draw
  the data apply.

One layer style therefore serves both the PMTiles and the GeoParquet of the
same data. The consumer finds the source through the collection's assets
(`visual` and `data` roles); the style never repeats it. These binding rules
match the [STAC maps extension](https://github.com/stac-extensions/maps),
so a layer style is consumable there without change.

## Validation

The strict MapLibre validator requires root `sources`, so a layer style file
alone does not pass it. Validate the bound form: inject a stub source and run
the standard validator.

```js
import { validateStyleMin } from "@maplibre/maplibre-gl-style-spec";

const bound = {
  ...layerStyle,
  sources: { data: { type: "vector", tiles: [] } },
};
const errors = validateStyleMin(bound);
```

Profile conformance itself is two checks on top of that: the forbidden root
properties are absent, and every style layer's `source` is `data`.

## Media type

Layer styles keep the media type currently required by
[`formats.md`](../portolan/formats.md#pmtiles),
`application/vnd.mapbox.style+json`, until a MapLibre media type exists
(requested in
[opengeospatial/ogcapi-styles#58](https://github.com/opengeospatial/ogcapi-styles/issues/58)).

## Raster

This profile covers vector portrayal. Raster portrayal remains with
[`raster-styling.md`](raster-styling.md).
