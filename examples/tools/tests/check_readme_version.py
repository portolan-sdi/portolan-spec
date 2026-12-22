# /// script
# requires-python = ">=3.12"
# ///
"""Check that examples/README.md names the version the catalogs declare.

The README says which specification version the reference catalog conforms
to. build.py writes that version into a `<!-- spec-version -->` span, but a
schema bump that skips the build would leave the prose behind. This check
reads the Portolan schema URI from every committed root catalog.json and
fails unless the span holds the same version.

Run: uv run examples/tools/tests/check_readme_version.py
"""
import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent.parent.parent
README = ROOT / "examples/README.md"
CATALOGS = ROOT / "examples/catalog"

SPAN = re.compile(r"<!-- spec-version -->([^<]*)<!-- /spec-version -->")
SCHEMA = re.compile(r"^https://schemas\.portolan-sdi\.org/portolan/(v[^/]+)/schema\.json$")


def declared_versions() -> dict[str, str]:
    versions = {}
    for root in sorted(CATALOGS.glob("*/catalog.json")):
        exts = json.loads(root.read_text()).get("stac_extensions", [])
        found = [m.group(1) for uri in exts if (m := SCHEMA.match(uri))]
        versions[root.parent.name] = found[0] if len(found) == 1 else f"<{len(found)} Portolan URIs>"
    return versions


def main() -> int:
    spans = SPAN.findall(README.read_text())
    if len(spans) != 1:
        print(f"FAIL {README.relative_to(ROOT)} needs exactly one spec-version span, found {len(spans)}")
        return 1
    stated = spans[0]
    versions = declared_versions()
    if not versions:
        print(f"FAIL no root catalog.json under {CATALOGS.relative_to(ROOT)}")
        return 1
    failures = 0
    for stem, declared in versions.items():
        if declared == stated:
            print(f"ok   {stem} declares {declared}, the README says {stated}")
        else:
            failures += 1
            print(f"FAIL {stem} declares {declared}, the README says {stated}. "
                  "Run `uv run examples/tools/build.py --docs-only`.")
    return 1 if failures else 0


if __name__ == "__main__":
    sys.exit(main())
