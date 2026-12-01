# /// script
# requires-python = ">=3.12"
# dependencies = ["pyyaml>=6"]
# ///
"""Exercise the per-requirement checks in check_requirements.py.

Usage::

    uv run specs/tools/test_check_requirements.py
"""

from __future__ import annotations

import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import check_requirements as checker  # noqa: E402

GOOD = {
    "id": "PORTO-CORE-001",
    "severity": "MUST",
    "enforcement": "validator",
    "file": "specs/portolan/core.md",
    "quote": "A quote.",
    "applies_to": ["catalog:", "file:catalog.json"],
}


def entry(**changes: object) -> dict:
    """GOOD with keys replaced. A value of ``...`` removes the key."""
    out = {key: value for key, value in GOOD.items() if changes.get(key) is not ...}
    out.update({key: value for key, value in changes.items() if value is not ...})
    return out


def reordered(*keys: str) -> dict:
    return {key: GOOD[key] for key in keys}


def expect(item: dict, message: str | None) -> None:
    errors = checker.shape_errors(item)
    if message is None:
        assert errors == [], errors
    else:
        assert any(message in error for error in errors), errors


def main() -> int:
    expect(GOOD, None)
    expect(entry(applies_to=[]), None)
    for target in (
        "server",
        "reader",
        "file:*.parquet",
        "file:styles/",
        "collection:/assets/*/alternate",
        "item:/links/[rel=self]/href",
        "collection:/assets/[roles=data]/file:checksum",
    ):
        expect(entry(applies_to=[target]), None)

    expect(entry(applies_to=...), "missing applies_to")
    expect(entry(applies_to="server"), "must be a list")
    expect(entry(applies_to=["server", "server"]), "repeats a target")
    for target in (
        "",
        "servers",
        "dataset:/id",
        "collection:assets",
        "file:",
        "file:a b",
        3,
    ):
        expect(entry(applies_to=[target]), "malformed target")

    expect(entry(enforcement="manual"), "enforcement")
    expect(entry(enforcement=...), "enforcement")
    expect(entry(note="x"), "unknown key")

    # rashid reads the manifest with a pattern that needs this order.
    expect(
        reordered("id", "severity", "enforcement", "applies_to", "file", "quote"),
        "keys must be in the order",
    )
    with_status = {"id": GOOD["id"], "severity": "MUST", "enforcement": "validator"}
    with_status.update(status="incubating", file=GOOD["file"], quote="q", applies_to=[])
    expect(with_status, None)
    late_status = dict(GOOD, status="incubating")
    expect(late_status, "keys must be in the order")

    print("OK: check_requirements.py entry checks behave as expected.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
