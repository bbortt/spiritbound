**Title**
The client confirms hit geometry; the server is sole authority on the resulting damage

**Lens**: ARCH

**Status**: active

**Description**
The client determines only whether an attack geometrically connects
(cursor aim vs. weapon shape vs. target position) and tells the server
which target it hit and which of its own hand slots it used.
The server — via
`resolveHit`/`_resolveAndApplyDamage` — is the sole authority on how much
damage that connection becomes, and the only thing that ever writes
`currentHp`.
The client never supplies, and the server never trusts, a
client-computed damage number.

**Rationale**
Matches the design pillar "hitting is skill, mitigation is stats": aim is
naturally cheap and immediate to check client-side, but trusting the
client with the damage number itself would make the server
non-authoritative over a permadeath-relevant value.
Costs one extra
round-trip per landed hit (client confirms geometry → server resolves
damage) versus a fully client-authoritative model — an accepted tradeoff.

**Verification Description**
Reviewed by confirming every `currentHp`-writing path
(`_resolveAndApplyDamage`, called from `damageEnemy`, `applyDamage`, and
`_fireCast`) routes through `resolveHit` with server-computed
`attackerStats`/`defenderStats`, never a client-supplied damage number.

## Relations

**Related**

- [STR-002](../stories/STR-002-combat-resolution.md)
- [SW-007](SW-007-resolve-hit-combines-scaling-mitigation-and-crit-into-one-damage-number.md)

## Changes

- **2026-12-20** — The client now reports the hand slot it cast from rather than the card it cast.
  The original wording ("which target and card (if any) it hit with") described the client naming a `cardDefId`, which let it name any card in the database and so choose its own `basePower` — the damage authority this spec exists to hold server-side.
  Reporting the slot instead means the server derives the card from the caller's own equipped row, so the forgery is unrepresentable rather than unchecked.
  The decision this spec pins is unchanged; only the field the client sends has.
