# Portolan

<!-- human-written -->

Portolan is an open-source specification and toolkit for publishing geospatial data as files in S3-compatible cloud storage. You can read more about the philosophy behind Portolan in our [Introducing Portolan](https://www.portolan-sdi.org/blog/introducing-portolan) and [Portolan and the Great Retooling](https://www.portolan-sdi.org/blog/portolan-and-the-great-retooling) blog posts on the [Portolan website](https://www.portolan-sdi.org/). A couple of key points:

- Our main priority is that using a Portolan catalog should be a really good experience for both people and agents.
- The spec is deliberately opinionated and aimed at what we think of as “most” users. It does not try to cover every single edge case of geospatial data publishing.
- The spec is evolving and is meant to move more quickly than core standards like STAC and GeoParquet.
- Portolan incubates new specifications and writes down practices that have been informal until now. Whenever possible, we try to contribute upstream (e.g., to existing STAC extensions or GeoParquet tooling) rather than keeping these developments in Portolan codebases.

## Organization and access

The normative Portolan spec is laid out in [`specs/portolan/`](specs/portolan/). Specs that we are incubating but have not promoted to core are in [`specs/incubating/`](specs/incubating/). Non-binding best practices are in [`specs/best-practices/`](specs/best-practices/).

[`examples/catalog/portolan-reference/`](examples/catalog/portolan-reference/) contains a reference catalog implemented with real data, which shows the major cases in the spec and is used as a test fixture for [`rashid`](https://github.com/portolan-sdi/rashid).

## Validation

[`rashid`](https://github.com/portolan-sdi/rashid) is the canonical validator that proves conformance with the Portolan spec. All normative MUST or SHOULD changes to the spec must be paired with a corresponding change in `rashid`.

## Versioning

The Portolan spec is versioned and deployed to [spec.portolan-sdi.org](https://spec.portolan-sdi.org/). See our [versioning policy](specs/portolan/core.md#bump-policy) for more information.

## Contributing

See our [contributing](https://github.com/portolan-sdi/portolan-ops/blob/main/policies/CONTRIBUTING.md) and [development](DEVELOPMENT.md) guides.

Please note that this repository prohibits AI text in the spec. Contributors may use coding agents to help prepare a pull request, but, in order to keep the specification reliable, readable, and maintainable, any actual changes to the spec text must be written entirely by the human contributor. (Translation from a human-written text in another language into English with help from AI is acceptable.)

<!-- /human-written -->

<!-- ops-sync:begin — synced from portolan-sdi/portolan-ops. Edit there. -->
[![CI by RunsOn](https://img.shields.io/badge/CI%20by-RunsOn-blue)](https://runs-on.com/)
<!-- ops-sync:end -->
