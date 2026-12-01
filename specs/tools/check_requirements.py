# /// script
# requires-python = ">=3.12"
# dependencies = ["pyyaml>=6"]
# ///
"""Verify requirements.yaml and the spec prose agree, both directions.

The manifest (specs/portolan/requirements.yaml) assigns a stable ID to every
normative statement in the spec. Each entry anchors its ID to the exact
sentence it governs, so the check needs no markup inside the markdown:

1. Every manifest quote must appear verbatim (whitespace-normalized) in its
   spec file. Editing a normative sentence without updating the manifest
   fails here.
2. Every RFC 2119 keyword occurrence (MUST, MUST NOT, SHOULD, SHOULD NOT,
   MAY, REQUIRED, RECOMMENDED, OPTIONAL, uppercase) in a spec file must fall
   inside the span of some matched quote or exclusion. Adding a normative
   sentence without a manifest entry fails here.

3. The newest requirements census in CHANGELOG.md must match the manifest.
   The census is the "**Requirements manifest**: N requirements, now A MUST,
   B SHOULD, and C MAY." line a release writes. Nothing else reads the
   changelog, so before this check the census drifted every time a
   requirement landed without a release (#150).

4. Every requirement states what it applies to. ``applies_to`` is a list of
   targets, and it is the last key of the entry. The spec explorer shows a
   requirement on each target, so a requirement without the key is invisible
   there. An empty list is correct for a requirement that no target shows.

An entry with ``status: incubating`` anchors a requirement in a document under
specs/incubating/. Checks 1 and 2 cover it. The census in check 3 leaves it
out, because it is outside the conformance surface.

Exclusions cover uppercase keyword mentions that are not requirements (for
example, prose explaining the RFC 2119 conventions themselves).

Downstream, the rashid validator vendors this manifest and enforces that every
MUST and SHOULD ID maps to at least one rule and one test.

Usage::

    uv run specs/tools/check_requirements.py
"""

from __future__ import annotations

import collections
import re
import sys
from pathlib import Path

import yaml

# specs/tools/check_requirements.py -> repo root is three levels up
ROOT = Path(__file__).resolve().parent.parent.parent
MANIFEST = ROOT / "specs" / "portolan" / "requirements.yaml"
CHANGELOG = ROOT / "CHANGELOG.md"

# The census line a release writes, matched against whitespace-normalized text
# because the changelog wraps it across two lines.
CENSUS = re.compile(
    r"\*\*Requirements manifest\*\*: (\d+) requirements, now (\d+) MUST, "
    r"(\d+) SHOULD, and (\d+) MAY\."
)

KEYWORD = re.compile(
    r"\b(MUST NOT|MUST|SHOULD NOT|SHOULD|MAY|REQUIRED|RECOMMENDED|OPTIONAL)\b"
)
SEVERITIES = {"MUST", "SHOULD", "MAY"}
ID_PATTERN = re.compile(r"^PORTO-(CORE|FMT|ZARR)-\d{3}$")
ENFORCEMENTS = {"validator", "process"}
# A target names what a requirement applies to: a key in a STAC document
# ("collection:/assets/*/alternate", or "collection:" for the whole document),
# a file or folder ("file:AGENTS.md"), the storage location ("server"), or
# software that reads the catalog ("reader"). explorer/app/targets.js reads
# the same form, and `pnpm targets` in explorer/ lists the values in use.
TARGET = re.compile(
    r"^(?:server|reader|file:[^\s]+|(?:catalog|collection|item):(?:/[^\s]*)?)$"
)
# rashid reads the manifest with a pattern that expects this key order.
KEY_ORDER = ["id", "severity", "enforcement", "status", "file", "quote", "applies_to"]
# An incubating requirement is outside the conformance surface, so the
# changelog census does not count it.
INCUBATING = "incubating"


def normalize(text: str) -> str:
    return " ".join(text.split())


def spans_of(needle: str, haystack: str) -> list[tuple[int, int]]:
    spans = []
    start = 0
    while (idx := haystack.find(needle, start)) != -1:
        spans.append((idx, idx + len(needle)))
        start = idx + 1
    return spans


def census_errors(manifest: dict) -> list[str]:
    """Compare the newest CHANGELOG.md census against the manifest.

    The topmost census line is the newest one, so a release that changes the
    requirement set and forgets to write a fresh census fails here rather than
    shipping a stale number. A changelog with no census line at all has nothing
    to drift.
    """
    matches = list(CENSUS.finditer(normalize(CHANGELOG.read_text())))
    if not matches:
        return []
    claimed = tuple(int(group) for group in matches[0].groups())
    counted = [e for e in manifest["requirements"] if e.get("status") != INCUBATING]
    counts = collections.Counter(e["severity"] for e in counted)
    actual = (
        len(counted),
        counts["MUST"],
        counts["SHOULD"],
        counts["MAY"],
    )
    if claimed == actual:
        return []
    return [
        "CHANGELOG.md census reads {} requirements, {} MUST, {} SHOULD, {} MAY; "
        "the manifest holds {}, {}, {}, {}".format(*claimed, *actual)
    ]


def shape_errors(entry: dict) -> list[str]:
    """Check the keys of one requirement: their order, and `applies_to`."""
    rid = entry.get("id", "?")
    errors = []
    unknown = [key for key in entry if key not in KEY_ORDER]
    if unknown:
        errors.append(f"{rid}: unknown key(s) {unknown}")
    known = [key for key in entry if key in KEY_ORDER]
    if known != [key for key in KEY_ORDER if key in entry]:
        errors.append(f"{rid}: keys must be in the order {KEY_ORDER}")
    if entry.get("enforcement") not in ENFORCEMENTS:
        errors.append(
            f"{rid}: enforcement {entry.get('enforcement')!r} not in {sorted(ENFORCEMENTS)}"
        )
    if "applies_to" not in entry:
        errors.append(f"{rid}: missing applies_to (use [] when no target shows it)")
        return errors
    targets = entry["applies_to"]
    if not isinstance(targets, list):
        errors.append(f"{rid}: applies_to must be a list")
        return errors
    for target in targets:
        if not isinstance(target, str) or not TARGET.match(target):
            errors.append(f"{rid}: applies_to has a malformed target {target!r}")
    if len(set(map(str, targets))) != len(targets):
        errors.append(f"{rid}: applies_to repeats a target")
    return errors


def main() -> int:
    errors: list[str] = []
    manifest = yaml.safe_load(MANIFEST.read_text())
    errors.extend(census_errors(manifest))
    for entry in manifest["requirements"]:
        errors.extend(shape_errors(entry))

    seen_ids: set[str] = set()
    per_file_spans: dict[str, list[tuple[int, int]]] = {}
    texts: dict[str, str] = {}

    for entry in manifest["requirements"]:
        rid, sev, rel, quote = (
            entry["id"],
            entry["severity"],
            entry["file"],
            normalize(entry["quote"]),
        )
        if not ID_PATTERN.match(rid):
            errors.append(f"{rid}: malformed ID")
        if rid in seen_ids:
            errors.append(f"{rid}: duplicate ID")
        seen_ids.add(rid)
        if sev not in SEVERITIES:
            errors.append(f"{rid}: severity {sev!r} not in {sorted(SEVERITIES)}")
        status = entry.get("status")
        if status not in (None, INCUBATING):
            errors.append(f"{rid}: status {status!r} is not {INCUBATING!r}")
        if (status == INCUBATING) != rel.startswith("specs/incubating/"):
            errors.append(f"{rid}: status and file disagree about incubation")

        if rel not in texts:
            texts[rel] = normalize((ROOT / rel).read_text())
            per_file_spans[rel] = []
        found = spans_of(quote, texts[rel])
        if not found:
            errors.append(f"{rid}: quote not found verbatim in {rel}")
        per_file_spans[rel].extend(found)

    for entry in manifest.get("exclusions", []):
        rel, quote = entry["file"], normalize(entry["quote"])
        if rel not in texts:
            texts[rel] = normalize((ROOT / rel).read_text())
            per_file_spans[rel] = []
        found = spans_of(quote, texts[rel])
        if not found:
            errors.append(
                f"exclusion quote not found verbatim in {rel}: {quote[:60]}..."
            )
        per_file_spans[rel].extend(found)

    for rel in manifest["files"]:
        if rel not in texts:
            texts[rel] = normalize((ROOT / rel).read_text())
            per_file_spans[rel] = []
        spans = per_file_spans[rel]
        for match in KEYWORD.finditer(texts[rel]):
            if not any(lo <= match.start() and match.end() <= hi for lo, hi in spans):
                context = texts[rel][max(0, match.start() - 60) : match.end() + 60]
                errors.append(
                    f"{rel}: keyword {match.group()!r} outside any manifest "
                    f"quote or exclusion: ...{context}..."
                )

    if errors:
        print(f"{len(errors)} requirement-manifest error(s):\n")
        for err in errors:
            print(f"  - {err}")
        return 1

    count = len(manifest["requirements"])
    print(f"OK: {count} requirements anchored; all keyword occurrences covered.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
