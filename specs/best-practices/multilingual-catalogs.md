# Multilingual catalogs

The Portolan spec uses the STAC [Language](https://github.com/stac-extensions/language)
extension for multilingual catalogs, as
[Alternate-Language Trees](../portolan/core.md#alternate-language-trees) describes.
Here are some additional considerations that we find helpful.

## What and how to translate

As a rule of thumb, we recommend translating anything human-facing, e.g., the
READMEs, the titles and descriptions in `catalog.json` and `collection.json`, and
the column descriptions under `table:columns`. These show up in the
[Portolan browser](https://github.com/portolan-sdi/portolan-browser), and a human
user will reasonably expect to have them translated. `AGENTS.md` and other
agent-only documentation need not be translated, since agents are good at
handling this. Values that need to stay consistent regardless of language (e.g.,
data column names, layer IDs, asset keys, CRS identifiers, license identifiers)
should never be translated.

For ease and reliability, we suggest picking one canonical source language and
deriving all translations from that. When editing metadata and docs, it's easiest
to modify the canonical source and then use Git diffs to see what parts of the
derived translations need to be updated, rather than regenerate the translations
from scratch every time. We also recommend keeping a glossary of key terms to
ensure that translations are consistent and reliable, especially regarding
precise technical language.

## Layout

We recommend keeping the source-language catalog at the root. Each translation
then goes in a subdirectory named with its
[RFC 5646](https://www.rfc-editor.org/rfc/rfc5646) language tag. In this example,
Romanian is the source language, and Russian and English are translations.
Directory names and paths stay consistent across trees, regardless of language.
For example, `en/cadastru/collection.json` is the English version of
`cadastru/collection.json`, and is *not* rendered as `en/cadastre/collection.json`.

```text
national-geodata/
├── catalog.json
├── README.md
├── AGENTS.md
├── cadastru/
│   ├── collection.json
│   ├── README.md
│   └── AGENTS.md
├── en/
│   ├── catalog.json
│   ├── README.md
│   ├── AGENTS.md
│   └── cadastru/
│       ├── collection.json
│       ├── README.md
│       └── AGENTS.md
└── ru/
    └── ...
```

In this layout, only the metadata are duplicated. The data remain untouched in the
source tree, and the translated metadata point at them with relative links. Each
language tree is a complete, self-contained catalog of metadata. We recommend
linking each `catalog.json` and `collection.json` to its equivalents in the other
trees with relative hrefs, so that users can navigate between them. Here's an
example of the root `catalog.json` in Romanian. The two `hreflang` attributes
indicate, using the RFC 5646 language tag, that the links go to the English and
Russian equivalents, respectively, and `title` indicates the same thing for a
user reading in Romanian.

```json
{
  "links": [
    {
      "rel": "alternate",
      "href": "./en/catalog.json",
      "type": "application/json",
      "hreflang": "en",
      "title": "Engleză"
    },
    {
      "rel": "alternate",
      "href": "./ru/catalog.json",
      "type": "application/json",
      "hreflang": "ru",
      "title": "Rusă"
    }
  ]
}
```

The equivalent file in the English translation, `en/catalog.json`, links to the
Romanian and Russian `catalog.json` files. It uses the same RFC 5646 language
tags for `hreflang`, plus English for the `title` attributes:

```json
{
  "links": [
    {
      "rel": "alternate",
      "href": "../catalog.json",
      "type": "application/json",
      "hreflang": "ro",
      "title": "Romanian"
    },
    {
      "rel": "alternate",
      "href": "../ru/catalog.json",
      "type": "application/json",
      "hreflang": "ru",
      "title": "Russian"
    }
  ]
}
```

## `AGENTS.md`

Agents read across languages, so they don't need translated copies of
`AGENTS.md`. However, the Portolan spec requires all catalogs and collections to
have an [`AGENTS.md`](../portolan/core.md#agentsmd). The simplest way to handle
this is a stub file that links to the source-language `AGENTS.md`. For example,
`en/AGENTS.md` would just say `See [AGENTS.md](../AGENTS.md) (Romanian).`
