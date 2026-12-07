# Spec explorer

Pick answers about a catalog and its collections. The explorer shows the
folder layout the Portolan spec asks for. Point at a file to read the spec
rules behind it, with links into the spec. Click the file to keep the rules
open. The JSON button turns the figure over to show the STAC documents.

The spec site serves one explorer for each version, built from that
version's files. Old releases have none.

## Run it locally

```sh
cd explorer
pnpm install
pnpm serve
```

`pnpm serve` prints the local address. The page reloads when a file under
`explorer/` or `specs/` changes.

```sh
pnpm check
pnpm test
```

`pnpm check` validates the model against
`specs/portolan/requirements.yaml` and the Portolan JSON schema.
`pnpm test` runs the engine, diff, and server tests. `pnpm targets`
lists what a requirement can apply to.

## Compare a proposed change

Clone the repository and change the spec in your working tree, or ask an
agent to do it. Then show your version beside the one it starts from:

```sh
pnpm serve --compare origin/main
```

The page shows the two catalogs side by side and marks only what
differs. `--compare` takes a git ref or a folder with another checkout,
and it can repeat. Two dropdowns pick the versions. The website has no
compare mode. It runs only on a local server.

## Change it

The layout comes from YAML in `model/`. Requirement text, and the link
from each requirement to the rows that show it, come from
`specs/portolan/requirements.yaml`, never from the model. To see how a
change to the spec would change the layout, ask an agent to edit the
model. [AGENTS.md](AGENTS.md) tells it how.
