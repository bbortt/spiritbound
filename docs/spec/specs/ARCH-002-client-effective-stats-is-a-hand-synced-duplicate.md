**Title**
The client's effective-stats formula is a hand-synced duplicate of the server's, not a shared module

**Lens**: ARCH

**Status**: active

**Description**
`client/src/effectiveStats.ts` re-implements
`spacetimedb/src/rules/stats.ts#computeRaceBase`/`computeEffectiveStats`
byte-for-byte in a second file, rather than the client importing the
server's `rules/` module.
Both copies carry a comment pointing at the
other file.
There is no compiler or test that enforces the two stay
identical — a person changing one must remember to change the other.

**Rationale**
SpacetimeDB has no query-style RPC (only table subscriptions and reducer
calls), and effective stats are explicitly never persisted (`SW-004`),
so the client has no way to ask the server "what are my effective stats" —
it must compute a display copy locally.
This is the first of three
instances of the same duplication risk class in this codebase (the others
are `client/src/levelCurve.ts`'s copy of `computeCharacterLevel`, and
`CollectionPanel.ts`'s copy of `computeHandSlots`/`computeAttunementSlots`
— see the Hand/Card Management and XP & Leveling stories).
No shared
package or server-computed-row alternative has been built yet; this spec
records the accepted tradeoff, not a recommendation to leave it
unaddressed forever.

**Verification Description**
Reviewed by diffing `client/src/effectiveStats.ts#computeEffectiveStats`
against `spacetimedb/src/rules/stats.ts#computeEffectiveStats` (and their
respective race-base constants) on any change to either — the two must
compute identical output for identical input.
No automated equality test
exists across the module boundary (client and server are separate
TypeScript projects, per `004-technology-contract.md`); this remains a
manual review gate, named explicitly here as a deferred point that a
future shared-`rules/`-package effort would resolve.

## Relations

**Related**

- [SW-004](SW-004-effective-stats-stack-race-base-with-gear-additively.md) — the formula being duplicated
- [SW-068](SW-068-a-bag-row-costs-marks-and-the-price-climbs-with-each-row-bought.md) — the first rule to cross the boundary this spec defers

## Changes

- **2026-12-25** — The boundary this spec treats as uncrossable turned out to be crossable for a pure rules module, and the bag-row rules now cross it: `client/src/bagRows.ts` imports `spacetimedb/src/rules/inventory.ts` directly, and `vite build` bundles it.
  Nothing about client and server being separate TypeScript projects stops the client importing a rules file that has no SpacetimeDB imports of its own — the client's own tests had already been importing `rules/stats.ts` and `rules/leveling.ts` across the same boundary to assert the duplicates agree.
  What forced the question was Sonar's duplication gate, which failed the first bag-row copy at 12.5% against a 3% threshold.
  The three duplicates named above are therefore addressable rather than accepted indefinitely, and the shared-`rules`-package effort deferred to here is not needed for the pure ones: an import is enough.
  They are left standing for now because each needs its own verification that the shared version computes what the copy did, not because the tradeoff still holds.
  The half that genuinely cannot be shared is the operator's numbers, which stay duplicated rather than shipping `content/config.json` to every browser.
