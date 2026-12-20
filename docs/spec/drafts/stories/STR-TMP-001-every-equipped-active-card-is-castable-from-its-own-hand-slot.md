**Title**
Every equipped active card is castable from its own hand slot, and the server identifies the card by that slot

**Status**: planned

**Business Value**
The Hand is already described as "currently-castable active cards"
([SYS-007](../specs/SYS-007-the-hand-is-a-spirit-level-gated-card-loadout.md)),
and the spirit gates how many of them a player earns.
Today exactly one
of those slots can be cast from, so the whole build-crafting loop — find
a card, attune it, equip it, use it — terminates in a card the player
can hold and look at but never fire.
Every card shipped past the first
is inert content until this lands, which makes it the gate in front of
the alpha rather than one feature among several.

**Problem / Context**
`GameScene` keeps a single `emberDef` field, filled only when a
subscribed `card_definition` row has `slug === 'ember-strike'`, and a
single `CastController` bound to the `ONE` key whose range, half-angle
and indicator colour are module constants.
`_executeEmberStrike` is the
only cast path in the client.
The HUD draws ten active and five passive
slot outlines and then fills slot one with a hardcoded rectangle and the
literal string `'Ember\nStrike'`.

The server half is worse than incomplete.
`damageEnemy` takes a
`cardDefId` straight from the client and looks the definition up with no
check that the caller owns the card, has equipped it, meets its level
gate, or is off cooldown — so the reducer will resolve a hit using any
card definition in the database.
`basePower` is read from that
definition, which means a client chooses the damage it deals.
That is a
standing violation of
[SYS-002](../specs/SYS-002-server-resolves-damage-client-only-confirms-geometry.md)'s
"never from a number the client supplies", not a new gap this story
invents: the equip gate
[SW-028](../specs/SW-028-equip-card-enforces-level-gate-and-hand-slot-cap-replacing-only-the-exact-slot.md)
enforces at equip time is simply absent at cast time.

Separately, a card's `shape` has never done anything.
`resolveHit`
destructures `cardBaseShape` and never reads it, and the client has only
`coneHitsCircle`.
With the pool widened to fifteen cards, ten of the
twelve new actives declare `line`, `arc` or `circle` and would every one
of them hit-test as the weapon's cone.

**Solution Approach**
Change what the client is trusted to say.
`damageEnemy` stops taking a
`cardDefId` and takes the **hand slot index** instead; the server reads
the caller's own `equipped_card` row at that `(slotType, slotIndex)`,
follows it to the `card_instance` and then the definition.
Casting a
card you have not equipped stops being a rejected request and becomes an
unrepresentable one — there is no field left to forge.
Slot `-1` keeps
the bare weapon swing that `cardDefId: 0` means today — which makes the
argument signed (`t.i32()`, against today's `t.u32()`), so the generated
client bindings must be regenerated as part of the work.
Nothing in CI
builds the client, so a stale binding would not fail a check; it would
fail silently inside `callReducer` at runtime.
The client's
geometry role is unchanged, so
[ARCH-003](../specs/ARCH-003-client-confirms-hit-geometry-server-resolves-damage.md)
still holds exactly as written.

On the client, `CastController` already carries every per-card parameter
it needs — key, range, half-angle, colour, cooldown, MP cost, slot
position, and an `onFire` callback.
It is instantiated once.
Build one
per active hand slot from the subscribed `equipped_card` rows, keyed `1`
through `N` where `N` is the spirit's active-slot cap, and rebuild the
set when the hand changes.

Cast geometry comes from the card's `shape`, through a four-entry table
rather than new per-card columns.
`coneHitsCircle` already takes a
half-angle and already clamps it to π, so `circle` is that function at a
full-circle angle and `arc` is it at a wider one — all four shapes are
the geometry that already ships, parameterised, not four new hit tests.

**Acceptance Criteria**

- Equipping a card into active slot `n` and pressing key `n + 1` (slot 9
  binds key `0`) casts that
  card: the server applies damage derived from that card's `basePower`
  and the enemy's HP falls by the amount `resolveHit` computes.
- Calling `damageEnemy` with a slot the caller has nothing equipped in
  is rejected with a `SenderError`, and no damage is applied.
- Calling `damageEnemy` can no longer apply a card the caller has not
  equipped, by any argument the reducer accepts.
- A bare weapon swing still works and still resolves through
  `resolveHit` with the weapon's own stats.
- A `circle` card hits every enemy within its range regardless of aim
  direction, asserted across a sweep of bearings rather than one; a
  `cone` card does not.
- The HUD renders each occupied active slot from its equipped card's
  name, and an empty slot renders empty, with no card's name appearing
  as a literal anywhere in the scene.
- An integration test drives the whole path against a published module —
  equip into a slot, call `damageEnemy` for that slot, assert the HP
  drop — so the behaviour is proven reachable from a reducer and not
  only in unit tests (`005-testing-contract.md` §0).

**Out of scope**

- MP is still never spent server-side (`spendMp` remains a no-op), so
  `mpCost` keeps gating only the client's own cast permission.
  Making
  MP a real resource is its own story.
- Cooldown stays client-held, as it is today for the one castable card.
  A server-side cooldown needs a per-slot timestamp column and belongs
  with the MP work.
- Passive cards.
  This story is the active slots' cast path — up to ten, two
  to four through the alpha's spirit range; the five passive slots stay
  decorative.
- Bounding `slotIndex` at equip time.
  `equipCard` caps the row count
  and never the index, so an out-of-cap index is accepted today and this
  story only refuses to cast it
  ([CON-TMP-001](../specs/CON-TMP-001-a-cast-from-an-unequipped-hand-slot-is-rejected-not-ignored.md)).
- Clearing the `equipped_card` row that `sacrificeCard` leaves dangling
  when it deletes an equipped instance.
  This story refuses to panic on
  it; fixing it at source is `sacrificeCard`'s.
- Any change to how many slots the spirit grants
  ([SW-027](../specs/SW-027-hand-slot-caps-grow-with-spirit-level-independently-for-active-and-passive.md)
  is unaffected).

## Relations

**Realizes**

- [SYS-007](../specs/SYS-007-the-hand-is-a-spirit-level-gated-card-loadout.md) — the "currently-castable active cards" half, which has never been delivered past the first slot
- [SYS-002](../specs/SYS-002-server-resolves-damage-client-only-confirms-geometry.md) — closes the standing violation, since `basePower` is currently chosen by the client

**Related**

- [ARCH-003](../specs/ARCH-003-client-confirms-hit-geometry-server-resolves-damage.md) — unchanged by this story; the client still confirms geometry, it just no longer names the card
- [SW-028](../specs/SW-028-equip-card-enforces-level-gate-and-hand-slot-cap-replacing-only-the-exact-slot.md) — the equip-time gate whose cast-time counterpart is missing
- [SW-008](../specs/SW-008-bare-weapon-swing-substitutes-weapon-stats-for-a-card.md) — the bare-swing path the new slot argument has to keep
- [SW-027](../specs/SW-027-hand-slot-caps-grow-with-spirit-level-independently-for-active-and-passive.md) — the cap that decides how many keys bind
