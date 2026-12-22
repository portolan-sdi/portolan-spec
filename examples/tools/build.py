# /// script
# requires-python = "==3.12.*"
# dependencies = [
#   # Every package that writes catalog bytes is pinned exactly, and build.py.lock
#   # pins the rest, so a local build and the publish workflow write the same
#   # bytes. Run `uv lock --script examples/tools/build.py` after a change here.
#   "pyyaml>=6.0.3",
#   "duckdb==1.5.6",
#   "jsonschema>=4.26.0",
#   "pyarrow==26.0.1",
#   "geoparquet-io @ git+https://github.com/yharby/geoparquet-io.git@f27e53108910f19bd74a9ff4be5c7d97b104753c",
#   "rasterio==1.5.2",
#   "rashid[data]>=0.4.0,<0.5.0",
#   "rio-cogeo==7.0.4",
#   "Pillow==13.0.0",
#   # The thumbnail renderer computes pixels with it.
#   "numpy==2.5.5",
#   # Writes the item mirror. Its Arrow schema and Parquet defaults set the
#   # bytes, and so the file:checksum, of each items.parquet.
#   "stac-geoparquet==0.8.3",
# ]
# ///
"""
Portolan reference catalog generator.

Reads every YAML manifest in a directory and builds each one into its own
complete, conformant Portolan STAC catalog. One manifest file describes one
whole catalog and holds everything catalog-specific, so this script carries no
per-catalog values. For each collection it downloads the true original source
once, converts it to a cloud-native canonical asset (GeoParquet for vector and
tabular, COG for raster), builds derivatives (PMTiles, thumbnail, MapLibre
styles), computes real file:size and sha2-256 multihash file:checksum for every
asset, and also cites the original file as a source-role asset. It validates the
output against the committed Portolan schema.

The generator is a small set of plain sibling modules under examples/tools/, run
through this build.py entrypoint. config holds the static constants, common the
shared helpers, fetch the downloader, convert the format conversions, scenes
the raster-scenes path that cuts one raster into Items with an item mirror,
derivatives the PMTiles and MapLibre styles, thumbnails the previews, stacio the
STAC assembly and catalog builders, translations the alternate-language trees,
and validate the conformance checks.

Prerequisites (FOSS, on PATH): tippecanoe 2.79.0 and uv. The data and thumbnail paths
run on DuckDB spatial, rasterio, and rio-cogeo, which vendor their own GDAL
inside their wheels, so no GDAL command-line install is needed.

Run:
    uv run examples/tools/build.py
    uv run examples/tools/build.py --catalog portolan-reference
    uv run examples/tools/build.py --only boundaries/us-counties
"""
from __future__ import annotations

import argparse
import sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parent))

from stacio import load_manifest, build_catalog, regen_styles, regen_docs, stamp_spec_version
from translations import build_translations
from validate import validate


# ------------------------------------------------------------------------- main
def _repo_root() -> Path:
    # examples/tools/build.py -> repo root is three levels up
    return Path(__file__).resolve().parent.parent.parent


def main() -> int:
    root = _repo_root()
    ap = argparse.ArgumentParser(description="Generate Portolan catalogs from manifests")
    ap.add_argument("--manifests", default=root / "examples/manifests", type=Path,
                    help="directory of *.yaml catalog manifests")
    ap.add_argument("--out", default=root / "examples/catalog", type=Path,
                    help="output root, each manifest builds into <out>/<stem>")
    ap.add_argument("--cache", default=root / "examples/.cache", type=Path)
    ap.add_argument("--catalog", default=None, help="build only the manifest with this file stem")
    ap.add_argument("--only", default=None, help="build only this collection id")
    ap.add_argument("--schema", default=root / "stac/json-schema/schema.json", type=Path)
    ap.add_argument("--no-validate", action="store_true")
    ap.add_argument("--styles-only", action="store_true",
                    help="re-author MapLibre styles and their assets against "
                         "the committed catalog, no fetch, no conversion")
    ap.add_argument("--docs-only", action="store_true",
                    help="regenerate README/AGENTS sidecars and table:columns "
                         "descriptions from the manifest against the committed "
                         "catalog, no fetch, no conversion")
    args = ap.parse_args()

    files = sorted(p for p in args.manifests.glob("*.yaml"))
    files += sorted(p for p in args.manifests.glob("*.yml"))
    if args.catalog:
        files = [p for p in files if p.stem == args.catalog]
    if not files:
        raise SystemExit(f"no manifests found in {args.manifests}")

    for mf in files:
        print(f"=== manifest {mf.name} ===", file=sys.stderr)
        manifest = load_manifest(mf)
        cat_out = args.out / mf.stem
        if args.styles_only:
            regen_styles(manifest, cat_out)
            build_translations(manifest, mf, cat_out)
            continue
        if args.docs_only:
            regen_docs(manifest, cat_out, args.cache)
            build_translations(manifest, mf, cat_out)
            continue
        build_catalog(manifest, cat_out, args.cache, args.only)
        if args.only:
            # --only rebuilds one Collection and leaves the group and root
            # catalogs alone, so the whole-tree steps have nothing complete to
            # read. Run a full build to refresh the language trees.
            print(f"--only skips the language trees for {mf.stem}", file=sys.stderr)
            continue
        build_translations(manifest, mf, cat_out)
        if not args.no_validate:
            validate(cat_out, args.schema)
    # examples/README.md names the version the catalogs declare. Every mode
    # stamps it, because the stamp reads only config.SCHEMA_URI.
    stamp_spec_version(root / "examples/README.md")
    print("done", file=sys.stderr)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
