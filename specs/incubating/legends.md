# Incubating — Legends

**Status: incubating ([#339](https://github.com/portolan-sdi/portolan-spec/issues/339)).
Graduates into [`core.md` → Visualization Styles](../portolan/core.md#visualization-styles).**

A **legend** is authored content: the publisher states exactly the entries a
reader should see. Clients show the authored entries; they MAY derive entries
from a style only when no legend is provided. Derivation is a fallback, not
the model — a MapLibre style is a drawing program, and a data-driven
expression does not say which few entries a reader should see.

The definition is not Portolan-specific and is intended to incubate into an
independent specification that Portolan references. The same object is
defined in the [Cloud-Native Map spec](https://github.com/cholmes/cng-map-spec),
and the two definitions stay identical (as with the
[layer styles proposal](https://github.com/portolan-sdi/portolan-spec/blob/incubate-style-profile/specs/incubating/layer-styles.md),
PR [#338](https://github.com/portolan-sdi/portolan-spec/pull/338)).

## Legend object

| Property | Rule |
| -------- | ---- |
| `title`  | Optional. A short title, often the unit or the classified attribute. |
| `field`  | Optional. The attribute (vector) or band (raster) the entries classify. A hint that lets a client wire the legend to filtering or highlighting without parsing style expressions. |
| `entries` | **REQUIRED,** at least one entry, in display order. |

Each entry:

| Property | Rule |
| -------- | ---- |
| `label`  | **REQUIRED.** |
| `symbol` | **REQUIRED.** One of the symbol objects below, discriminated by `type`. |

## Symbols

Colors are CSS color strings. Lengths are CSS pixels.

| `type` | Required | Optional |
| ------ | -------- | -------- |
| `fill` | `color` | `opacity` (0–1), `outline` (color), `outline_width` |
| `line` | `color` | `width` (default 2), `dash` (\[number]), `opacity` |
| `circle` | `color` | `radius` (default 5), `outline` (color), `outline_width`, `opacity` |
| `gradient` | `stops` (≥ 2 of `{color, value?}`, in order; give `value` on all stops or none) | — |
| `image` | `href` (absolute URL, or relative to the carrying document) | — |

Unknown properties MUST be ignored.

```json
{
  "title": "Land cover",
  "field": "class",
  "entries": [
    { "label": "Forest", "symbol": { "type": "fill", "color": "#2d6a4f" } },
    { "label": "Water", "symbol": { "type": "fill", "color": "#4ea8de" } },
    {
      "label": "Road",
      "symbol": { "type": "line", "color": "#f2c200", "width": 2 }
    },
    {
      "label": "Elevation (m)",
      "symbol": {
        "type": "gradient",
        "stops": [
          { "color": "#deebf7", "value": 0 },
          { "color": "#08519c", "value": 3000 }
        ]
      }
    }
  ]
}
```

## Carriers

The same object travels three ways:

1. **A standalone asset.** A JSON document that is the legend object,
   registered as a collection-level STAC asset with the role `legend` and
   type `application/json`, beside the style it describes. When a collection
   has more than one style, the legend asset names its style: a root
   property `style` carries the style asset's key.
2. **Embedded in a style.** A MapLibre style document MAY carry the object
   at `metadata.legend` (the direction PR
   [#129](https://github.com/portolan-sdi/portolan-spec/pull/129) explored).
   The embedded form binds to its own style and omits the root `style`
   property.
3. **Referenced by other specifications.** A spec that composes layers (the
   Cloud-Native Map spec, the STAC maps extension's open legend issue
   [stac-extensions/maps#5](https://github.com/stac-extensions/maps/issues/5))
   uses the same object per layer or per map.

If both carriers are present for one style, the standalone asset wins.

## Requirement

A collection that provides styles SHOULD provide a legend for each style
whose portrayal encodes classes or a ramp. When a legend is provided it MUST
be this object. Clients MUST show authored entries as given — same order,
same labels — and MUST NOT replace them with derived ones.

## Raster

For classified rasters, legend *content* can come from
`classification:classes` and the embedded color table (see
[Raster](../portolan/formats.md#raster)); a publisher who wants different
entries than the classes authors a legend, which wins. Continuous-raster
ramps use the `gradient` symbol; the relationship to the render extension's
colormap stops is part of [`raster-styling.md`](raster-styling.md).
