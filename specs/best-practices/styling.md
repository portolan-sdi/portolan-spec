# Styling and thumbnails

## Styling

Styling is a big part of what makes or breaks "nice" geospatial data catalogs.
It's what most users will first notice about your catalog. It's worth investing
some time in making nicely styled catalogs.

- Try to create more than one style per collection by exploring the data and
  generating an additional style file for any noteworthy categorical or
  numerical attributes (e.g., buildings by age, use, or height).
- Vary color palettes across a catalog so you don't end up with every collection
  having the same styling.
- Use the collection theme or subject as guidance for styling (e.g., blues for
  water, greens for vegetation, warm tones for built environment data).
- If the collection's features have names (e.g., roads, monuments, admin areas),
  include a label layer or a dedicated "with labels" style variant.

## Thumbnails

Thumbnails are meant as a nice preview of your data before someone opens it in
the map. We strongly recommend spending some time getting these right (e.g., a
clean basemap, a high enough resolution that they don't look blurry, etc.). A
good way of doing this is opening your catalog in a local dev server of the
[Portolan browser](https://github.com/portolan-sdi/portolan-browser) and seeing
how they render.
