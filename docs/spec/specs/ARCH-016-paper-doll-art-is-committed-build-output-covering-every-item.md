**Title**
Paper-doll art is committed build output, and a test holds it to every item and to compatible licences

**Lens**: ARCH

**Status**: active

**Description**
`tools/paperdoll/build.py` writes the layer sheets, `manifest.json` and `CREDITS.txt` to `client/public/paperdoll/`, and those files are committed.
The previews stay in the tool's gitignored output folder.
Python and Pillow are needed only to change the art, never to build, test or run the game.

The manifest is the only contract between the tool and the client.
For each body and piece it lists the sheets with their depth and cell size, and the animations that actually contain art.

`content/equipment.json` gains no art field: an item finds its art by slug.

Three things hold at all times:

- every slug in `equipment.json` has art on every body, with both halves for rings and earrings;
- every sheet the manifest lists exists on disk;
- every licence in `CREDITS.txt` is OGA-BY or CC0.

**Rationale**
The generated map is gitignored because plain `node` rebuilds it.
This art needs Python, an image library and a download from a third party, so rebuilding it in every checkout and in CI would make the client build depend on all three.
Both bodies together are about 1 MB.

The repository's art is CC BY-NC-SA.
CC BY-SA and GPL art cannot be combined with that, and the upstream library offers much of its art only under those two, so one careless addition would be a licence breach.

**Verification Description**
A unit test reads the committed manifest, credits and `content/equipment.json` from disk, and asserts the three rules above.
It also asserts that each file is non-empty, so a moved file fails instead of passing vacuously.

## Relations

**Related**

- [ARCH-014](ARCH-014-the-verse-lives-in-the-document-and-the-manifest-is-tested-against-it.md) — the precedent for two files kept in step by a test
- [SYS-008](SYS-008-content-is-authored-as-json-validated-then-idempotently-seeded.md) — the item content the art must cover

## Changes

- **2026-12-27** — Set active: implementation of STR-021 began.
