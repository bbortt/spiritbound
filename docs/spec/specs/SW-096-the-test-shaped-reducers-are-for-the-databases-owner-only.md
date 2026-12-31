**Title**
The test-shaped reducers are for the database's owner only

**Lens**: SW

**Status**: active

**Description**
`spawn_enemy`, `grant_xp` and `spawn_item_drop` exist so the integration suite can put the world into a known state, and `seed_cards`, `seed_items` and `seed_zones` exist so an operator can load content into one.
Each of the six refuses a caller that is not the identity which published the database, and a refused call writes nothing.

`grant_xp` and `spawn_item_drop` take the character they act on.
The owner has no character: the identity that publishes a database does not play on it, so a hook that read the caller's own character could do nothing at all.
A scheduled reducer or procedure is allowed, because it calls as the database itself.

The owner is recorded in `module_owner` by `init`, whose sender is the publishing identity.
`init` runs once per database, so a database published before that table existed holds no owner and refuses all three from everybody, including its operator.
That is deliberate: the reducers are a test fixture, and no owner recorded means no caller is the owner.

**Rationale**
All three bypass the rules the game is made of.
`grant_xp` hands out levels, which decide stats, hand slots and zone access; `spawn_item_drop` conjures any item, which is the economy sink death is supposed to be; `spawn_enemy` writes a fighting enemy into a shared zone at a position of the caller's choosing.
A playtest where any participant can call them produces balance and progression feedback about a game nobody played.

The seeding reducers belong to the same rule for a different reason: each one rewrites every content row and pushes those updates to every subscribed client, so an identity calling one in a loop is a load generator pointed at everybody.

The owner is the only privileged identity this module can recognise.
There is no login service — `docs/ARCHITECTURE.md` records that decision as deferred — every player identity is minted anonymously by whoever asks, and a reducer sees only `ctx.sender`.
`init`'s sender is the one exception, and it is exactly the identity an operator publishes with.

The integration suite keeps all three by publishing as an identity it mints and holds, over the same HTTP route the CLI uses.
Publishing anonymously, as it did before, left the owner a throwaway nobody could act as.

**Verification Description**
An integration test calls each of the three test hooks as an ordinary player identity and expects a rejection naming the hook, with the world unchanged.
The suite's own use of all three keeps passing, because it calls them as the publishing identity.
Reviewed by confirming the three reducer bodies ask `_requireOwner` before anything else.

## Relations

**Related**

- [ARCH-007](ARCH-007-hand-changes-only-at-a-spirit-is-enforced-client-side-only.md) — the other recorded hole in the same trust boundary
- [SW-094](SW-094-apply-damage-only-damages-the-callers-own-character.md) — the same boundary, for the reducer that could kill somebody else's character
- [SW-019](SW-019-grant-xp-raises-per-life-xp-and-lifetime-xp-in-one-call.md) — the XP path one of these three reaches

## Changes

- **2026-12-31** — Set active: the fix for GitHub issue #160 began.
  The reducers were public and checked no caller; this records the rule that closes them.
