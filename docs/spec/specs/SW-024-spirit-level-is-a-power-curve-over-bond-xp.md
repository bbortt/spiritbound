**Title**
Spirit level is a power curve over bond XP, grown by sacrificing cards

**Lens**: SW

**Status**: active

**Description**
`computeSpiritLevel(bondXp) = clamp(1, 50, floor(sqrt(bondXp / 100)))` —
quadratic thresholds, where level L costs 100·L² bond XP: 100 XP = level
1, 10,000 = level 10, 250,000 = the level-50 cap.
Sacrificing a card
(`sacrificeCard`) grants bond XP by the burned card's rarity
(`SACRIFICE_XP`: common 20, uncommon 100, rare 400, epic 1600, legendary
6000), deletes the card, and recomputes the spirit's level — all in the
same reducer call.

**Rationale**
Levelling a spirit is meant to be costly: it is account-wide progression
that survives permadeath, so it should outlast many characters rather
than track one.
Quadratic thresholds make each level cost 100·(2L+1) more
than the last — 300 XP for level 2, 9,900 for level 50 — so depth is
expensive rather than merely distant, and the hand-slot and attunement
growth gated on spirit level arrives slowly by design.
A legendary
sacrifice being worth 300× a common's XP is what makes burning one a
real, felt decision.

The curve this replaces, `floor(log10(bondXp+1) * 17)`, was documented
with these same three anchors but implemented none of them: it reached
the level-50 cap at 872 bond XP, so one common sacrifice landed the
spirit at level 17 and every anchor above ~900 XP was unreachable.
Its
verification passed because the test asserted only the clamp bounds and
monotonicity, never the anchors.

**Verification Description**
A unit test asserts the curve's clamp bounds, monotonicity, and the exact
level at each of the three anchor points this spec names (100 XP → 1,
10,000 → 10, 250,000 → 50), plus that one common sacrifice (20 XP) leaves
the spirit at level 1 — the regression the previous curve failed.
A test
calling the sacrifice logic asserts the exact `SACRIFICE_XP` value is
added per rarity and the card no longer exists afterward.

## Relations

**Realizes**

- [SYS-006](SYS-006-death-destroys-gear-and-un-attuned-cards-keeps-only-what-was-attuned.md)
