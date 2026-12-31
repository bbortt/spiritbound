# Spiritbound (working title) — Game Design Document

A 2D/2.5D online RPG where **cards define your abilities, spirits guard your soul, and death is (almost) permanent**.

## Vision

A PvE-focused MMO RPG blending:

- **Aion** — fantasy world, progression depth (without the pay-to-win)
- **Skylords Reborn / BattleForge** — cards as the source of power
- **Hearthstone** — deck-building as the core build/meta loop
- **Souls-likes** — permadeath tension, preparation, meaningful loss
- **Realm of the Mad God** — existence proof: permadeath MMO, 2D, items define power, PvE co-op

**Core fantasy:** Your equipped cards ARE your build.
Your spirit is your soul's insurance policy.
Your body (gear) is always lost on death.

## Design Pillars

1. **Cards are your soul, gear is your body.** Cards can survive death (via spirits); physical equipment never does.
2. **Preparation over reaction.** You commit to a hand before venturing out (souls-like loop).
   Spirits are the "bonfires."
3. **PvE-first.** No open PvP nuking.
   If PvP ever exists, it is strictly level-and-zone gated.
4. **Every drop has value.** Duplicate cards are merge fuel or spirit sacrifices.
   Gear loss keeps the crafting economy alive forever.
5. **A game for friends.** Every zone is playable solo, but the game is never
   _only_ solo: grouping is rewarded, never required (see Social & Group Play).
6. **Skill first, grind second.** Playing well decides a fight; time spent only
   prepares you for it (see the next section).

## Skill first, grind second

Spiritbound is a soulslike that happens to be an MMO RPG, not a classic MMO RPG
with permadeath added.
The reasons to come back are fun, the community, the friends made along the way,
and getting better at the game.
Grinding is part of it, but never the whole of it.

**The difficulty rises.**
The first levels may be easy, because they teach.
From there each step asks for more: better aim, better reading of telegraphs,
better preparation, and later better teamwork.
Harder means enemies that demand more of the player, not only enemies with more
HP.

**Risk is everywhere, because death is real.
But risk is also rewarded.**
The better reward belongs in the more dangerous place, not at the end of the
longer routine.

**What grinding may do.**
It may prepare a character: a level, a card, a piece of gear, some marks.
It may open new ways to play, such as another race.
It must not make a fight winnable for someone who has not learned it, and it must
not be the only way forward.

**Gathering and crafting have no levels.**
Better materials grow in more dangerous places, so what a character can gather
depends on where the player dares to go.
Crafting progress is knowing more recipes, not having crafted more often.

**Questions for every feature that rewards repetition:**

1. Does playing well get you there faster or better than playing long?
2. Does it end, or does it ask for the same thing forever?
3. If a player skips it, are they missing an option or missing required power?
4. What does it leave behind after death, and does that make the next life
   easier or only different?
5. Could a bot do it just as well as a person?

A feature with bad answers is not forbidden, but it has to be reshaped before it
is built.
Endless content such as the Hollow tiers passes only if each tier is _harder_,
not just longer.

## Character Systems

### Race (base stats)

Classic race system providing base stat distribution.
No classes — your equipped cards define your role.

### Gear (additive stats)

Equipment adds stats on top of race base, and carries the **stat types** that feed
your cards' scaling tags (a mage naturally accumulates magic-damage gear, which
quietly steers them away from swords — soft incentive, never a hard lock).
**All physical gear is lost on death, always.** This is the permanent economy sink.

**Equipment slots:** head, chest, hands, legs, boots, main-hand, off-hand,
necklace, 2× ring, 2× earring.

- **Main-hand** is the most mechanically important item — the weapon carries a
  stat type AND a **geometry modifier** (skinny vs wide area).
  See Combat & Mechanics.
- **Off-hand** (shield / focus) is a natural home for ward-style defensive stats.

**Armor weight classes** (cloth / chain / plate) telegraph an armor piece's
defensive bias — plate leans physical def, cloth leans magic def, chain in between.
This is a _readability_ aid (you can see a tank at a glance) and **not** a wear
restriction: anyone can wear anything, so a full-plate mage is a legal, intentionally
fun oddity.
Consistent with no-classes design.

**Set effects:** gear pieces can belong to a set; wearing N pieces grants tiered
bonuses (2-piece, 4-piece, …).
Because gear is lost on death, sets **re-form each
life**, which keeps players re-chasing pieces (good economy churn) — so sets must be
_repeatably_ attainable, never one-time grinds.
Set bonus stats feed card scaling
(item-balancer seam).

### Cards (abilities)

- Cards grant **active abilities** and **passive abilities**.
- **Anyone can learn, carry, and trade any card** — there are no class or weapon
  restrictions on which cards you can equip.
  Identity is _emergent_, not assigned
  (see Combat & Mechanics → emergent classes).
- Each card declares a **scaling tag**: which stat its power reads from (e.g.
  attack damage, magic damage).
  The same card performs differently depending on
  the weapon/gear feeding that stat — "the mighty swing" hits hard with a sword
  (high attack damage) and soft-but-wide with a staff.
- The equipped set is your **Hand**, capped at **10 active + 5 passive**.
  You
  **start at 2 active / 1 passive** (the tutorial hands you a pre-filled 1/1 so you
  learn the basics).
  - **Slots are granted by your personal spirit's level — not character level.**
    Leveling your character is the _means_ (easier farming → find & level spirits
    faster); the spirit is the _gate_.
- Some cards carry a **minimum character-level requirement** to equip.
  Permadeath
  wrinkle: your spirit may preserve a high-level card through death, but you must
  re-earn the level before you can wield it again.
- An active card declares what its cast **does**: **damage** (the default — the
  card's power number, scaled as below) or **taunt** (spends the cast on
  attention: it raises the caster's threat on that enemy to parity with
  whoever leads it, forces the enemy onto the caster for a few seconds, and
  deals none, so it carries no power number at all).
- **Passives** come in two kinds: **wards** (protective — mitigation, shields,
  resistances) and **triggered** (fire on a condition, e.g. every 3rd hit).
  A ward adds its stats for as long as it is held in a passive slot (`SW-091`).
  Triggered passives do not exist yet.
- Unequipped cards live in inventory; the equipped Hand lives in the **deck**
  (separate from inventory, swapped at spirits — see Spirit System).
- Card numbers (damage, healing, etc.) scale with **character level** so old cards never become dead loot.
- **Card merging** (e.g. 3-to-1 ladder): merge level adds _effects_ (extra projectile, longer duration, passive riders) rather than raw numbers — horizontal power, avoids double-dip power creep with character level.
- **Combo chains:** a card can be a _chain link_ off another — casting the opener
  opens a brief window where the follow-up gains a bonus (Aion-style chain skills).
  One opener can branch into different follow-ups.
  This makes the 10-active hand a
  _sequencing_ skill, not ten independent buttons.
- **Evolution branches:** merging is a _tree_, not just a ladder — a card can evolve
  down different branches (e.g. fire vs frost) depending on catalyst/choice.
  Combined
  with combos, this gives skill-tree-like depth **without a point-buy tree**, so the
  loot-defines-build pillar stays intact (the "tree" emerges from collecting +
  merging, not spending points).

## Stats & Attributes

Adapted from Aion, reconciled with cursor-aimed combat.
Sources stack **additively**:
race seeds primary attributes, gear adds combat stats directly, passive (ward) cards
can add stats, level scales resources.
There are no class locks — your stat spread
is the soft, emergent class.

### Primary attributes (race-seeded; the only innate lean)

- **Power** → physical attack (scales physical-school cards + weapon damage)
- **Knowledge** → magic attack (scales magic-school cards)
- **Health** → max HP + HP regen
- **Will** → max MP + MP regen, magic resist, healing boost — the _caster-sustain_
  stat, so a healer/support itemizes differently from a nuker even though both are "magic"
- **Agility** → evasion, parry, attack speed
- **Precision** → accuracy, magic accuracy, crit chance

### Resources

- **HP** (current/max) + regen — at 0 you die (permadeath).
- **MP** (current/max) + regen — active cards cost MP; if you can't pay, the card
  won't fire (Aion rule).
  Optional: some cards cost HP (blood-magic flavor).
- **Move speed** (multiplier, 1.0 = base).

### Offensive (gear + primaries; what cards/weapons read)

- **Weapon damage** — weapon-only, base for basic attacks; school routed by the weapon.
- **Physical attack / Magic attack** — boost physical- / magic-school card damage
  (these are the card scaling tags).
  Healing reads magic attack × healing boost.
- **Physical crit / Magic crit** (+ optional crit-damage multiplier).
- **Accuracy / Magic accuracy** — counter the defender's evasion-parry / magic
  resist, and gate whether secondary status effects land.
- **Attack speed / Casting speed** — multipliers, higher = faster (we drop Aion's
  inverted "lower is better" convention for clarity).
- **Healing boost** — scales healing-card output.

### Defensive (gear + primaries)

- **Physical def / Magic def** — flat mitigation per school.
  Optional Aion-style
  weight classes: plate biases physical def, cloth biases magic def — a per-slot tradeoff.
- **Parry** — reduce a connected physical hit (capped), countered by accuracy.
- **Evasion** — avoid a connected hit (capped low), countered by accuracy.
- **Magic resist** — resist connected magic + reduce secondary-effect application,
  countered by magic accuracy.
- **Block** — off-hand shields.

### The cursor-aim reconciliation (key combat rule)

Because combat is cursor-aimed, **hitting is skill, mitigation is stats**:

1. **Connect** — your aim + weapon geometry vs the target's position decides if you
   geometrically land it.
   No "accuracy to land" RNG on your own shots.
2. **Resolve** — once connected, defense applies: def mitigates, then
   evasion/parry/resist may roll; the attacker's accuracy lowers the defender's
   effective avoidance.

**Decided (permadeath feel):** evasion is a **glancing blow** (partial damage
reduction), **not** a full negation, with **low caps**.
Full-negation dodges
produce feel-bad deaths in both directions under permadeath, so they're out.

## Combat & Mechanics

### Control scheme — cursor-aimed (Path of Exile style)

- **Click to move**; abilities fire **toward the cursor**.
  Aim matters — you can
  miss.
  This is a deliberate skill-based choice that reinforces the souls-like feel.
- **Fixed camera**, Diablo-style: a tilted view from the south, without rotation (oblique, not isometric).
  The ground is drawn at 0.65 of its height and figures stand upright; see `ARCHITECTURE.md`.
- Hotbar plan: left/right mouse for move + basic attack, the 10 active abilities on
  keys (1–0) cast toward the cursor.
  A radial or two-row hotbar is on the table —
  10 actives is a lot of inputs and needs a conscious UI plan.

### Weapons are attack geometry + stat carriers

Every weapon is an **area of effect** with a shape, plus a stat type:

- Dagger → short, skinny cone (precise, must be aimed tight, high single-target).
- Wider/longer weapons → broader arcs or lines.
- Staff → large area (forgiving aim), but channels magic damage.
- A weapon does two jobs: (1) it carries a **stat type** (attack vs magic damage,
  etc.) that feeds whatever card you cast, and (2) it applies a **geometry
  modifier** that bends an ability's **range and width** (e.g. a melee swing reaches
  _further and wider_ — but weaker — when swung with a staff).
  How that modifier composes with a card's own shape is pinned down in the next
  section.

The examples above are the weapon's _own_ swing.
When a card is cast, the weapon does not replace the card's area, it bends it.

### Spells define the area, weapons define the reach

**Decided:** the card decides the _kind_ of area, the weapon decides how far and
how wide it reaches.
Daggers deal more damage on smaller areas, and two-hand weapons reach further and
wider for less damage.

A card cast composes the two in a fixed order:

1. **The card picks the shape.**
   `line`, `cone`, `arc` or `circle`, from the card's `shape`.
   The weapon never changes the shape of a card cast.
2. **The shape's table entry is the base area.**
   `SW-064` gives each shape one base reach and one base half-angle (`circle`
   has no angle, only a reach).
   That is the card's area under a neutral weapon, and it is the only place a
   card's geometry is stored.
3. **The main-hand weapon scales the base.**
   It carries a **reach modifier** and a **width modifier**, each a _relative_
   factor where neutral leaves the card untouched.
   Reach is the base reach times the reach modifier.
   Half-angle is the base half-angle times the width modifier.
   A relative factor is chosen over a flat addend because the base values differ
   severalfold between shapes, so the same addend would mean something different
   on a `line` than on an `arc`.
4. **The result is what the client hit-tests.**
   An angle never exceeds a full circle, which `coneHitsCircle` already clamps.

Two edges follow from that order, and an implementer should not have to guess
either:

- A `circle` has no half-angle, so the width modifier does nothing to a `circle`
  card.
  A wide weapon widens a `circle` only through reach, which is its radius.
- A character with no main-hand item equipped has a neutral weapon, not a
  missing one: the card keeps its base area.

**Reach and width are paid for in power, and the price is the weapon's stat
line.**
The weapon is already the stat carrier for every card you cast, so a weapon that
reaches further or wider carries a smaller stat line, and a weapon that reaches
less carries a larger one.
The trade is therefore paid on every cast of every card at once, which is what
makes the balance rule below hold per card rather than per weapon.

| Weapon   | Reach modifier | Width modifier | Stat line |
| -------- | -------------- | -------------- | --------- |
| Dagger   | below neutral  | below neutral  | high      |
| Two-hand | above neutral  | above neutral  | low       |

The table gives directions only.
**No modifier value exists yet, and none is set here.**

#### What is not decided

- **The modifiers do not exist.**
  Nothing in `content/equipment.json`, its validator or `docs/BALANCE.md`
  carries a reach or width modifier today.
  Their values belong to `docs/BALANCE.md`, owned by `item-balancer`, and are
  deliberately left empty until that is written.
  The multiplicative form above is the structure, and BALANCE may revise it if
  playtest shows a flat addend reads better.
- **Weapons carry absolute geometry, which is a different kind of number.**
  The four shipped weapons store a shape, a range and a width: cone/120/0.3,
  arc/140/0.5, circle/280/1.8 and line/320/0.6.
  Those are _absolute_ values in their own units, not relative factors, and
  they do not share a unit with a card's half-angle in degrees.
  They cannot be read as modifiers by relabelling, so what the four weapons
  become under this model is a BALANCE decision.
- **The bare swing keeps the weapon's own absolute geometry.**
  A swing with no card has no card area to bend, so `SW-008` stands unchanged:
  the weapon's own shape, range and width, falling back to the bare-handed
  defaults.
  Wiring the client to it is #117.
  Whether a weapon ends up carrying both an absolute set for the swing and a
  modifier set for cards, or one set from which the other is derived, is open.
- **The power-vs-area validator rule is stated in absolute terms.**
  It caps the stat line of any weapon whose `geometryWidth` is above 1.0 (see
  `docs/BALANCE.md`).
  It will need restating in modifier terms once the modifiers exist.

### PvP

**None at launch — PvE only.** Roadmap (later, in order of difficulty): instanced
**arena** first, then someday **open-world PvP** (acknowledged hard: permadeath +
open PvP is a serious griefing and netcode problem, deliberately deferred).

### Emergent classes (no hard classes)

Identity is not assigned — it emerges from the intersection of:

- which **cards** you've learned/invested in (each has a scaling tag),
- which **weapon** you wield (stat type + geometry), and
- the **stat types** your accumulated gear provides.

Anyone can wield anything and learn any card; scaling simply rewards synergy.
This
keeps builds open, makes hybrid/off-meta builds genuinely discoverable, and gives
**every card trade value** — junk for one build is a keystone for another.

### The self-balancing tradeoff (balance rule)

Because the weapon trades **power for area** (skinny+strong vs wide+weak), it is a
built-in balance axis. **No single weapon may give both high damage and wide shape
on the same card** — that would break the tradeoff. (Enforced by the
`ability-balancer` skill.)

### Casting is a different technique from attacking

Today a spell and an attack differ in one way: `school` picks which stat scales
the damage.
Same key, same cursor aim, same four shapes, same cooldown, same MP.
**Decided:** casting should _feel_ different.
The shape of the answer is three kinds of card, and the rest of this section
pins down how the second and third behave:

- **Instant cards**, exactly as a card is today.
- **Cast-time cards**, which commit the caster for a duration before they
  resolve.
- **A long-cast tier** of cast-time cards, whose payoff scales with how much the
  caster commits.
  The longer and more exposed the cast, the more it pays, up to a payoff that
  can take most of a target's life in one release.

**Every duration, every interrupt threshold and every damage figure in this
section is a placeholder owned by the balancer, and none is set here.**
Any length quoted below is an illustration of the shape, never a target.
Whether a very long cast can be survived at all is something playtests will
show, and the design does not promise it.

#### Cast time is a per-card property

- An **instant** card is exactly what a card is today: one press, the shape is
  read at that moment, the damage lands in the same call.
- A **cast-time** card carries a duration.
  Pressing its key **commits** the character for that long, and the shape is read
  when the cast **completes**, not when it starts.
- A cast-time card commits once per press.
  Held-key quick cast repeats instant cards only, otherwise a finished cast
  would silently start the next one.
- The duration is divided by the caster's `castingSpeed`, the stat that already
  exists as "higher is faster" and that nothing reads today.
  It is fixed at commit from the caster's stats at that moment.
- This is a cast, not a channel: it resolves once, at the end.
  Damage over a held duration is not part of this decision.

#### The caster is committed and rooted

- **Movement input is ignored, not a cancel.**
  A stray click is routine in a click-to-move game, and a cancel on every click
  would make a long cast unusable.
  Ignored input is dropped, never queued, so nothing executes when the cast ends.
- Leaving the cast is a separate, deliberate input: the **cancel**.
  It costs what an interruption costs, which is the MP already paid (see below).
- Aim stays live.
  The caster cannot move but can turn, and the shape is read from the cursor at
  completion, against where enemies are at completion.
  A boss that moves during a long cast is still a target.
- While casting there are no other cards, no basic swing and no second cast, and
  equipment changes are refused.
  Otherwise a long cast is a free bar to fill while spamming instants, or a
  window to swap into a better weapon at the last second.

#### What interrupts a cast

**Decided: a hit interrupts a cast when the damage it deals is above a
threshold.**
Not any damage, and not only specific enemy abilities.
A chip hit does not break a cast, and a real one does.

- The comparison is on the damage the hit actually deals to the caster, after
  mitigation, and it is strictly greater than: a hit that equals the threshold
  does not break the cast.
  A hit that is fully absorbed deals nothing and breaks nothing.
- **The threshold scales with the card's level, and/or the skill level behind
  it, rather than being a constant.**
  That is the rule.
  The curve, and which of those levels it reads, is a balance number and is not
  set here.
- Also ending a cast: the caster's own cancel, the caster's death, and a
  disconnect.
  Healing, buffs and an enemy dying do not.
- The check is per hit, not a running total, so it reads as one number against
  one hit.

**The consequence is the point: a long cast is survivable through mitigation,
not through luck.**
Because only hits above the threshold break a cast, a protected caster is
protected by their allies absorbing or preventing the big hits:

- A tank who stands where the enemy chooses to hit, and takes the big hit
  instead of the caster.
- A ward or a shield on the caster that drops a big hit below the threshold.
- A group that kills or controls the enemy that would deliver the big hit before
  it lands.

The small hits that get through are survivable by design, so the cast does not
depend on nothing touching the caster.
That is what makes the tank-protects-the-caster fantasy work mechanically and
not just thematically: the group has something to do about each threat, and a
failure is one a player can point at.
It also gives an enemy's telegraphed cast, which already hits harder than its
swing by design, a second job: a hit worth stopping is one that can break a cast.

Protection is positional where a fight begins, and by threat for the rest of it.
An idle enemy still aggroes onto the closest living character in range
(`SW-010` is unchanged), so standing nearer the enemy than the caster is still
how a fight starts, and it starts where the tank is standing.
Once it has started, accumulated damage decides who the enemy fights: a
challenger takes the held target only by exceeding that target's threat by ten
percent, and the band exists because the decision is re-made every 500 ms and
would otherwise hand the enemy back and forth forever.
Armor weight shifts the same figure through ordinary stat modifiers rather than
a rule of its own — cloth draws less attention, plate more — so holding an enemy
is paid for in gear the character already wears.
A taunt is a card effect in that same shape and not a global command: it forces
_one_ enemy, for a limited window, and only while the character it names is one
that enemy could turn on.
It writes the caster's threat at parity with the most _damage_ any other
challenger has dealt to that enemy — never above it — and stamps a forced target
onto the enemy, which `enemyTick` reads ahead of both the proximity rule and the
threat band.
Measuring from damage and writing at parity is what keeps two taunters from
inflating each other without end: neither cast can raise the figure the next one
reads, so the exchange settles instead of growing.
It also means a taunt takes the enemy outright rather than out-bidding for it, so
a tank swap works — tank B's taunt forces the enemy onto B even though A holds
the same standing, and the two sit level rather than each needing to exceed the
other.
Once the window closes the ordinary rule takes over again: the taunter is
incumbent at the leader's own figure and inside the ten percent band, so it keeps
the enemy until somebody actually out-damages it.
DPS are expected to manage threat, so a caster who out-damages the tank does take
the mob, and a tank beaten on its own group's damage has been outplayed rather
than failed by a bug.
An opening taunt now works against an enemy nobody has damaged yet — the forced
target does not read the ledger at all — which closes the gap this section used
to record as not working: the ledger still starts empty, but a taunt no longer
needs a floor in it to take an enemy.

#### What a failed cast costs

**Decided: MP is deducted up front, when the cast starts, and an interrupted
cast still costs it.**
There is no refund and no partial refund.

- **MP is paid at the start.**
  Pressing the key checks the MP and deducts it once, at that moment.
- **An interrupted cast, a cancelled cast and a cast that ends in the caster's
  death have all paid.**
  Nothing is returned.
- **A completed cast costs the card's MP**, which it has already paid, and
  starts its cooldown as an instant card does.
- Cooldown is not decided by the above.
  The position here is that it starts on completion only, since a cooldown meters
  successful output.
  That position is the one part of this subsection the owner has not ruled on.

This is consistent with `CON-040` as it stands, which deducts MP once, in one
transaction, with no refund path for a cast that has been applied.
What a cast time changes is that "paid" and "resolved" are no longer the same
moment.
`CON-040` fuses them: it checks MP, deducts it and applies the damage in one
transaction, so a rejection anywhere rolls the MP back.
A cast time puts a duration between the two, so for a cast-time card the check
and the deduction happen at **commit**, atomic with creating the cast, and the
damage at **release** deducts nothing.
Payment lands at the start.
A release the server rejects, for example a listed enemy in another zone, does
not consume the cast.
Instant cards keep `CON-040` verbatim, and amending it for cast-time cards
belongs to the implementing story, not to this document.

#### The long-cast payoff is a group mechanic

The long-cast tier exists for a card with a long cast that, if it completes,
takes most of its target's life, while the rest of the group keeps the caster
alive for the whole duration.
How long, and how much, is the balancer's to find.

This is **Design Pillar 5 ("A game for friends")** on the combat side.
Group quests are the lever in Social & Group Play that makes grouping attractive
without making it mandatory, and a long cast is the same lever inside a fight: a
moment that is strictly better with other people and never required.
That holds only if three things stay true:

- No zone, quest or boss requires a cast-time card, so a hand without one is
  never locked out.
- A solo player can still attempt a long cast, by clearing the adds or kiting
  them out of aggro first.
  It is hard alone and easier with company, which is the same shape as a group
  quest's pace gap.
- The dependency runs both ways.
  The caster is nothing without the group's protection, and the protectors are
  nothing without a caster whose payoff is worth guarding.
  That gives a support or defensive build something to do in a fight that is not
  dealing damage, which is the emergent-class idea applied to combat.

It also answers the anti-goal above from the other end.
A fight where one person's long cast depends on five other people is something to
do _together_, in the middle of the content, not around it.

The group needs to see it.
Cast state is visible to nearby players, so the protectors can see who is
casting and how long remains.

#### Permadeath

**Decided and accepted: a long cast near the end can cost a player their
character, and that is part of the game.**
Standing still through a long cast in a game where death is permanent is an
enormous commitment, and that commitment is what the long-cast tier is.
A cast interrupted near its end, by a hit that kills the rooted caster, loses the
character and every second spent on the cast.
This is a known cost of the souls-like frame, taken deliberately, and the design
does not soften it.

#### The server owns the cast

**The server must own cast state; a client-side cast bar is cosmetic.**
A client that reports "cast complete" is a client that one-shots bosses for free.
The reasoning is the one that made `damageEnemy` derive the card from the
caller's own equipped row instead of trusting a `cardDefId` (`SW-062`): the
client may assert what it sees, never what it is owed.

- **Commit** resolves the card from the caller's own equipped slot, checks and
  deducts the MP, and records the start and end on the server's clock.
- **Interruption** is evaluated where damage lands on a character, so the check
  lives in the server's hit path.
- **Release** is accepted only for a cast whose server-side end has passed and
  that was not interrupted.
  The client's timestamps are never consulted.
- Cooldown is client-side today (`CON-040`), so this is the first server-side
  clock on a player's own action.
  Whether cooldown joins it is left to the specs.

One exposure gets more expensive.
`ARCH-003` has the client confirm which enemies a cast connected with and the
server validate no geometry, an accepted exposure for a hit worth one card's
damage.
A long-cast payoff makes the same claim worth far more, so the story that
implements this should look again at a server-side range check on the listed
enemies.

#### Deliberately unset

None of these are decided, and none belong in this document.
Each is the balancer's:

- how long any cast takes, and the longest one allowed
- how much damage a cast pays, how a long cast scales with its commitment, and how
  it compares to the same time spent on instants
- the interrupt threshold's curve against card or skill level, and how it relates
  to enemy swing and telegraph damage
- how much `castingSpeed` is worth against a long cast
- how long a completed cast stays releasable before it lapses
- which input is the cancel
- whether a cast-time card can open a combo chain, and when its window starts

They are balance numbers and belong in `docs/BALANCE.md` once the mechanism
exists.

### What an enemy does in a fight

An enemy has exactly one attack today: a telegraphed cast, fired on a fixed
3-second timer, that hits **every** character within its attack range.
Nothing else.
A lone player fighting one mob sees the same slam over and over; a group of five
all take it at once, every time.

That is the whole of it, and it is wrong in three separate ways.

#### An enemy needs a basic attack — **shipped**

The swing is the baseline a fight is built on — the thing that happens while
nothing special is happening.
Without it, an enemy is idle between casts and the fight is a metronome: dodge,
wait, dodge, wait.

The swing is **locked on, single target, untelegraphed**: it hits the enemy's
current `targetCharacterId` and nobody else, on a faster timer than the cast, for
less damage.
Locked rather than aimed, because an enemy that could miss would make tanking a
dice roll rather than a position.
Single-target, because this is the damage a tank is supposed to be _taking_, and
an AoE auto-attack makes the tank's job meaningless.

The column and the number already exist: `enemy.damagePerHit`,
`config.enemies.baseDamage`, and the `castDamageRatio` that keeps a cast harder
than a swing (`CON-034`).
`computeEnemyStats` scales both by level and rarity.
Nothing reads `damagePerHit` at runtime yet.

#### Approach distance and cast radius are not the same number

`attackRangePx` names both: the config key is where `decideChasing` stops the
enemy, and the enemy row's column of the same name is the radius `_fireCast`
damages within.
The row is currently seeded as the config value times `castRadiusRatio`, which
keeps the circle wider than the stop (`CON-043`) without the two being one
number — but it still ties them together, and it is the reason the stopping
distance had to drop to 100px once weapons supplied their own reach (`CON-042`).

They are different things:

- **approach distance** is how close this enemy wants to be, and belongs to its
  archetype — a melee mob closes to swinging range, an archer holds at 400px, a
  caster kites.
- **cast radius** belongs to the spell being cast, the same way a player card's
  area comes from its shape and not from the caster.

Splitting them is the precondition for ranged enemies existing at all.
Until then, every enemy is a melee mob whose slam happens to reach exactly as
far as it walks.

#### A cast should be a choice from a list, not a property of the row

`castShape`, `castDamage` and `castDurationSeconds` are columns on the enemy
row, so an enemy _is_ its one spell.
An enemy that casts two different things cannot be expressed.

What it should be: an enemy definition names a **list** of abilities, and each
tick the enemy picks from the ones currently off cooldown.
That makes all of the following authorable rather than structural:

- a mob with two spells, one of them rare
- an AoE that deliberately hits one target (a single-target nuke is just a spell
  whose shape is a point), so "telegraphed" stops implying "everyone"
- a spell that targets someone other than the current aggro target — the
  furthest player, the lowest-HP player, a random one — which is where group
  fights get their shape
- harder mobs casting _more often_ and _more kinds_, rather than just casting
  the same thing for a bigger number: rarity and boss flags select a longer
  ability list, not only a damage multiplier

The enemy ability list is the same shape as the player's card pool and should
reuse `content/`'s authoring and validation rather than inventing a parallel
one.

#### Two bugs that belong to the first slice

Both are in the branch the basic attack has to rewrite anyway, and both became
easier to hit when the fighting distance dropped to 100px.

- ~~**Stepping out of range refunds the cast cooldown.**~~ Fixed with the swing: arrival now routes through `cooldown`, which owns the timer.
  The description below is kept for the shape of the bug.
  The `chasing` branch enters `casting` the moment `decideChasing` reports
  `inAttackRange`, without consulting `lastAttackAt` or
  `attackCooldownSeconds` — only the `cooldown` branch does that.
  A character who leaves the circle and returns sends the enemy
  `cooldown → reengage → chasing → casting` with its timer never checked, so
  the cast lands on its 1.8s duration rather than its 3s cooldown.
  Entering `casting` should go through the same timer the `cooldown` branch
  reads.
- **Enemies seeded before a retune keep the old numbers.**
  Both write sites are creation-only (`db.init` seeding and `spawnEnemy`), and
  `respawnEnemy` preserves the row, so a database published before a tuning
  change keeps serving the values it was seeded with.
  Nothing asserts on the rows, only on the config they came from.
  Until enemy definitions are authored content with a re-seed path, a tuning
  change needs a republish to reach an existing world.

#### Order

1. ~~The basic attack.~~ Shipped (`SW-070`).
   Needed no new content pipeline, read a column that already existed, and is
   what makes a fight feel like a fight.
2. Split approach distance from cast radius.
   One new column, unblocks ranged archetypes.
3. Enemy ability lists in `content/`, with target selection.
   The real work, and the thing that makes elites and bosses different rather
   than larger.

#### Deliberately unset (enemy combat)

- swing timer, and its ratio to the cast timer
- how many abilities an elite or boss carries, and the per-rarity cadence
- whether target selection is per-ability or per-enemy
- whether an enemy's swing can crit, and against what stat
- whether approach distance varies with the ability the enemy intends to use

### Inventory vs deck

- **Inventory** holds _physical_ items: gear, potions, quest items, crafting
  materials, and any cards not currently equipped.
  Standard MMO inventory.
- **Deck** holds your equipped Hand (10 active + 5 passive).
  It is **separate from
  inventory** and is only changed at spirits (see Spirit System).
  Cards are soul;
  everything in inventory is body.

## Spirit System

Spirits are the heart of the game — part bonfire, part bank, part progression tree.
They grant your **hand slots** and your death-time **attunement slots** (see below),
so spirit progression is the spine of character power.

### Location Spirits (fixed, public)

- Bound to places in the world; anyone can use them.
- Generally **higher level** than personal spirits.
- Role: **power & access** — swapping high-rarity cards (only legendary spirits can swap legendary cards), card merging, possibly local buffs.
- Legendary spirits are very rare → pilgrimage destinations, natural social hubs.

### Personal Spirit (travels with you)

- Always with you; generally **lower level**.
- Lower-level spirits may allow swapping only **minor cards** while traveling.
- Role: **death insurance** (see Death Rules).
- Survives your death — it is the meta-progression anchor across lives.

### The two spirit gates (don't confuse them)

A spirit imposes **two separate rarity gates**, and passing one never implies
passing the other:

- **Rarity ceiling** — what the spirit can **EQUIP** (or attune) _at all_.
  Common below spirit level 5, then uncommon at 5, rare at 12, epic at 25,
  legendary at 40.
  Above the ceiling the card is simply unusable: the server
  rejects both `equipCard` and `toggleAttune`, and the client shows it locked.
- **Attunement slots** — what survives **DEATH**.
  A rarity-tiered budget that
  grows with spirit level (legendary unlocks at 30).

**A spirit can equip a rare card long before it can protect one.** That gap is
deliberate: for a stretch of spirit levels an above-tier card is a _risk_ — you
can fight with it, and death still destroys it.
Levelling the spirit first buys
access, then buys insurance.

### Spirit Leveling — Card Sacrifice

- Feed cards to a spirit to level it up.
  A sacrifice that **adds up over time**.
- Burning a rare/legendary card for permanent spirit progression is a deliberate, weighty decision.

## Social & Group Play

- **Groups:** 2–6 players, cooperative (PvE).
  Shared XP/loot rules TBD.
- **Alliances:** up to 6 groups federated (≤ 36 players) for large content (world
  bosses, raids).
- Grouping is over **active characters**; a member who dies (permadeath) drops from
  the group and rejoins with their next character.
- **Permadeath × grouping (open):** does a group get any revive, or is death final
  even in a party?
  A rez softens the core stakes; no rez makes group content brutal.
  Possible middle: revive only at a spirit, or at a steep cost.
  To be decided.
- **Persistent social identity** (guild names, rosters that survive death) should
  live at the **account** level, separate from the transient character-level group/
  alliance.
  Whether alliances are transient coalitions or persistent guilds: open.
- **Group quests:** a quest kind whose objective cannot be completed alone and
  which pays _massively_ more XP than the solo quests around it (#106 owns the
  format; the multiplier is a balance number, not fixed here).
  This is the lever that makes grouping attractive instead of mandatory: a solo
  player always has a route to the level cap, a grouped player gets there
  faster.
  Group quests are therefore always _optional_ content — never on the path
  through a zone, never holding a zone unlock behind them.
  "Playable solo" is about access; the XP gap is about pace.
- **Long casts:** the same lever, inside a fight.
  A cast-time card whose payoff depends on the group protecting the caster is
  content that is strictly better with other people and never required (see
  Combat & Mechanics → Casting is a different technique from attacking).

### Anti-goal: the dead-MMO loop

The failure mode this design is aimed against, observed first-hand in Aion 2:
solo-grind to the cap, then run the same dungeons in speedrun mode forever.
Three things made it hollow, and each has a counter here:

- **Nothing to do together on the way up.** Levelling was a private activity, so
  the social layer never formed.
  Counter: group quests, above.
- **Only the boss mattered.** Trash was an obstacle to run past, so "playing" the
  dungeon meant skipping it.
  Counter: every mob drops (see Dungeons).
- **Engagement patches made it worse.** "Clear dungeon X twenty times for the
  gear set" turned the last remaining content into a chore counter.
  Counter: rewards come from drops and tiers, never from
  repeat-the-same-content counters.
  Cumulative account XP (race unlocks, below) is not that shape — it accrues
  from whatever you choose to play; "clear dungeon X twenty times" is the shape
  to refuse.
  If a retention mechanic is ever proposed that way, it is the symptom — fix the
  content instead.

## Death Rules (souls-like, softened)

- **Gear:** always lost.
  No exceptions. (This is the permanent economy sink.)
- **Cards:** preserved via your personal spirit's **attunement slots** — attuned
  cards are _guaranteed_ to survive death; everything un-attuned is lost.
  This
  replaces rage-inducing RNG with a souls-style loadout decision made _before_ you
  venture out.
- **Attunement slots are rarity-tiered.** Your spirit grants slots bucketed by
  rarity (e.g. a few common slots, fewer rare, one legendary at high spirit level),
  so you **cannot hoard 10 legendaries** through death — you choose _which_
  legendary is worth saving.
- Slot counts scale with personal-spirit level, so feeding/leveling your spirit
  directly buys death-insurance capacity.
- PvE-only prevents high-level players from griefing permadeath characters.

## Opening / Tutorial

No amnesia trope.
Instead:

> You had a falling-out with your previous spirit.
> Furious, it **purged all your cards and threw you off a cliff**.
> You wake at the bottom with nothing.

- Explains the empty start AND teaches the spirit system in the first 30 seconds.
- The angry spirit is a recurring character: rival, questline, possible late-game reconciliation (win back your original purged cards).
- Early tutorial: find/bond a weak stray personal spirit.

## Economy Notes

- Gear destruction on death → permanent demand for crafting and gear drops.
- Card merging + spirit sacrifice → card sinks; duplicates always have value.
- **Trading:** cards are freely tradeable (every card has value to _some_ build —
  see emergent classes).
  Gear trading rules TBD.
  No card _drops_ on death (loss only, mitigated by spirit retention).

### Marks: money that dies with whoever is carrying it

Marks are the only currency in the game, and they are deliberately not an
account asset.
A kill that pays XP also pays marks, the balance lives on the character row,
and death zeroes that row along with everything else on it, so the next life
opens at zero whatever the corpse was carrying.
`account_progress` holds no currency column at all (`CON-041`): money that
survives permadeath is money nobody has any reason to spend before venturing
out, which is precisely the preparation loop pillar two is built on.
A corpse that kept its purse would also make the dead row dishonest — it
would hold money that no living character can reach.

Paying only on a kill that also paid XP is the same gate XP already has:
zone mastery and the level-gap falloff stop a kill earning experience, and
they stop it earning money in the same breath, so a character cannot farm a
zone it has outgrown for currency.
The rate itself is a first pass rather than a tuned number, and it is
recorded with the rest of them in `BALANCE.md` — with no vendor and no
trade there is nothing else for it to be measured against today.

The sink is what makes it a currency instead of a score.
Marks buy bag rows, and bag rows are currently the only thing they buy: the
bag opens each life at `inventory.startRows`, each further row costs
`inventory.rowCostMarks` more than the one before it, and the rows a life
bought die with that life (`SW-068`).
A climbing price rather than a flat one is the point of it — at a flat price
the answer would always be "buy every row the moment you can afford the
first", which is a chore rather than a decision, and the last row is meant to
cost a real share of what a life earns.

This is the "every drop has value" pillar working through money as well as
through gear.
Gear loss is a sink that fires once per death, and only when the character
was carrying something worth losing; marks are a sink that fires on every
kill that pays and drains at a rate the player chooses — and a kill is a
currency event far more often than a death is a currency event.
Neither of them can inflate, because nothing mints currency without a kill
and nothing carries a balance across a death.
The stockpile a player can hold is bounded by the life holding it, so value
has somewhere permanent to go instead of piling up until the numbers stop
meaning anything.
When a second sink lands, the per-kill rate is the number that has to move —
not the price of a row (`BALANCE.md`).

## Leveling & Progression

### Philosophy

Permadeath is only fun if _getting back_ is fast.
The frustration equation is:
**time lost on death = hours to re-reach prior level**.
The spirit system
covers what you _keep_ (cards); the leveling design covers how fast you _recover_.
Both must work together to make death feel tense rather than catastrophic.

### Level Cap: 50

Three arcs, each with a distinct feel:

#### Levels 1–10: The Foundation (tutorial arc)

- Estimated time first playthrough: ~3–5 hours.
- Introduces combat, the spirit system, card equipping, and the first zone.
- **Skippable on all subsequent lives** once completed on the account.
  Skipping starts the character at level 10 with a curated starter kit
  (basic gear set, a couple of common cards, a weak personal spirit bond) —
  not comfortable, just past the tutorial floor.
- **Implementation stopgap: graduates currently start at level 8, not 10.**
  Zone 2 does not exist yet, so a graduated life is still routed back into
  the tutorial zone, whose `maxLevel` is 10 — and a character sitting at its
  zone's max level earns no XP at all (`SW-050`).
  Starting at the ceiling would hand every graduate a permanently frozen
  character.
  Level 8 keeps the promise of the design (past the floor, two levels of
  headroom, immediately earning) while zone 2 is missing.
  **This returns to 10 when zone 2 ships**; `CON-035` pins the rule that
  survives either way — a graduate starts strictly below the max level of
  whatever zone it actually lands in.
- Unlocks: 4 active / 2 passive hand slots, spirit bonding, first open zone.
- Level 10 is a **soft account milestone**: the game remembers you did this.

#### Levels 10–30: The Awakening (open-world arc)

- Estimated time: ~15–20 hours from level 10.
- New zones open roughly every 5 levels (mix of soft recommendation and hard
  gates for a few key regions).
- Card pool expands significantly; uncommon and rare cards become attainable.
- Hand slots grow toward 8 active / 4 passive via spirit leveling.
- This is the heart of the game — most deaths happen here; most re-runs start here.

#### Levels 30–50: The Deep Game (endgame arc)

- Estimated time: ~25–35 hours from level 30.
- Dungeons become the primary driver (see Dungeons below).
- Epic and legendary cards require level 35+ to equip.
- Full hand (10 active / 5 passive) unlocked around level 40–45 via spirit.
- At 50, open-world content is "solved" — dungeons are the endless endgame loop.

### XP Curve Design Goals

- Levels 1–10: fast and forgiving.
  Each level feels like a few quests.
- Levels 10–30: medium pace.
  A level per solid play session.
- Levels 30–50: slower, but dungeon rewards make it feel earned not ground.
- **After death, re-reaching your prior level should take ~40–50% of the
  original time** — you know what you're doing, the tutorial is skipped,
  and your attuned cards give you a head start.

### Dungeons

Instanced group (or solo) content separate from the open world.

**Difficulty tiers** (names provisional):

1. **Delve** (recommended level 20+) — introductory dungeon, normal drops.
2. **Vault** (recommended level 30+) — rare/epic drops, punishing mechanics.
3. **Abyss** (recommended level 40+) — epic/legendary drops, brutal.
4. **Hollow** (level 50 only) — endgame loop; legendary gear, best spirits.
   Multiple Hollow tiers (Hollow I → Hollow V, etc.) give infinite scaling
   goals post-cap.
   Higher tiers require a "Hollow Key" (rare drop) to enter.

**Every mob drops (design rule):** every enemy in a dungeon, trash included, can
drop something worth stopping for.
Today that is the flat global drop chance in `content/config.json`, which
already satisfies the rule; whether dungeon enemies ever get drop tables of
their own is open.
A group that sprints to the last boss gives up most of the run's value,
so the optimal way to play a dungeon is to play it.
This is the direct counter to the speedrun loop in the anti-goal above, and it
makes dungeon length a content decision rather than a tax.

**Permadeath in dungeons:** death is still permanent.
However, two softeners
apply _inside dungeons only_ (see Revival Systems below).

**Why dungeons solve the endgame:** gear is always lost on death.
A level-50
player running Hollow V for legendary gear drops has the same gear-churn
incentive as a level-20 player.
The economy never stagnates.

### Revival Systems

Two safety valves — both deliberately scarce and dungeon-friendly:

**Soul Ember** _(rare consumable, non-tradeable)_

- A one-time-use item that prevents the _next_ death this life.
- On what would be a killing blow: HP locks at 1, the Ember is consumed.
- Rare world/dungeon drop; cannot be bought, sold, or traded.
  Non-tradeable prevents a pay-to-not-die market.
- Carrying one is a meaningful inventory decision (it takes a slot).
- Effect is visible to group members ("Ember-lit" status) — no surprises.

**Revive** _(legendary passive card — healer archetype only)_

- A passive TRIGGERED card that activates on a group member's death.
- Pulls them back with partial HP once per dungeon run (long internal cooldown).
- **Self-revive is explicitly impossible** — forces co-op identity.
- Only fires inside instanced dungeons; has no effect in the open world.
- Equipping it costs a precious passive slot — a real hand trade-off.
- This is the primary mechanical identity for a support/healer build.

### Account-Level Milestones

Permanent progress that survives every death — _access and cosmetics, never power_:

- **Tutorial skip** — unlocked at level 10 (first life only).
- **Race unlocks** — additional races become available as you hit account XP
  thresholds (total XP across all lives).
  Human, dwarf and elf are planned to be available from the start; other
  races are unlocked.
  A race is a different starting point, never a better one: every race spends the
  same stat budget, so an unlock is a new way to play and not a reward in power.
- **Cosmetics** — titles, spirit appearances, character skins earned by
  account milestones.
  Pure vanity; never affect power.
- These exist so a long-term player feels that _nothing is ever fully wasted_.

> **Note — no legacy vault:** the personal spirit is the sole cross-death retention
> mechanism.
> The spirit's `bond_xp` accumulates across every life and never resets,
> so a veteran player's spirit is meaningfully stronger than a fresh account's —
> this _is_ the meta-progression.
> A separate vault would duplicate that function.

## Open Questions

- **Gathering and crafting** (#144, #145): neither has levels (see pillar 6).
  Undecided: whether known recipes survive death, and where crafting happens.
- **Spirit level against pillar 6:** it survives death and grants hand slots,
  attunement slots and rarities, so it is lasting power bought with repetition.
  At today's drop rates it is also the longest grind in the game by far.
  Undecided: how much of a veteran's advantage may come from it.
- **Races:** every character is human today.
  Human, dwarf and elf, the first three peoples in `PROLOGUE_TREATMENT.md`, are
  planned to be open from the start.
  Undecided: which races are unlocked later, and how much account XP each one
  costs.
- World structure: zone layout, exact level gates, spirit territories as zone gates.
- Gear trading rules (cards are tradeable; gear TBD).
- Alliances: transient coalition vs persistent guild; persistent identity at account level.
- Shared XP/loot rules for groups in dungeons.
- Exact Soul Ember drop rate and spawn sources (owned by item-balancer).
- Concrete balance numbers (stat conversion rates, avoidance caps, XP curve, scaling
  curves, gear stat budgets, drop rates) — all pending playtest.
- Weapon reach and width modifiers: the model is decided, the values do not
  exist (see Combat & Mechanics → Spells define the area, weapons define the
  reach).
- Cast-time numbers: durations, damage payoff, the interrupt threshold's curve
  against card or skill level, `castingSpeed` scaling and the release window are
  unset (see Combat & Mechanics → Casting).
- Equipment system: content pipeline + server tables + combat wiring now
  implemented (content/equipment.json → validated → seedItems →
  ItemDefinition/ItemInstance/EquippedItem tables; equipItem/unequipItem
  reducers with proportional HP/MP rescaling; effective_stats = race base
  - gear, computed in rules/stats.ts and wired into resolveHit for both
    damageEnemy and enemy casts; item drops on enemy death (ITEM_DROP_CHANCE,
    rarity-weighted + min_level-gated by killer's level), independent of the
    card roll; gear destroyed on death).
    Not yet
    implemented: a real Race table (computeRaceBase is a single hard-coded
    stub), triggered passives, set bonuses,
    difficulty-based item rarity scaling, and armor weight classes as a wear
    gate check (still bias-only per design — no code path needs one yet).
    Client inventory/equip UI now exists: InventoryPanel (I key, bag grid
    with rarity/armor-weight/slot badges, hover tooltips, click-to-equip/
    replace/unequip) and CharacterSheet (P key, 12-slot body-silhouette
    equipment diagram + grouped stat totals with race-base-vs-gear-bonus
    breakdown). item_instance/equipped_item are now public tables (no
    row-level security yet — see ARCHITECTURE.md) so the client can
    subscribe to them.
    Blocks: gear economy at scale, itemized build
    identity.

**Resolved:** control scheme (cursor-aimed, PoE-style) · weapon = geometry (range

- width) + stat carrier · cards weapon-agnostic with scaling tags (emergent classes)
  · cards freely tradeable · no card drops on death · full equipment slot list · tech
  stack · hand starts 2/1, capped 10/5, slots granted by **spirit** not character
  level · some cards have min-character-level to equip · death retention via
  **rarity-tiered attunement slots** · PvP: none at launch (arena → open-world later)
  · evasion = glancing/partial with low caps · armor weight classes (cloth/chain/plate,
  bias only, no wear restriction) · **level cap 50** · **tutorial skip at level 10
  (account unlock)** · **Soul Ember** (rare non-tradeable revival consumable) ·
  **Revive card** (legendary passive, group-only, dungeon-only, healer archetype) ·
  **dungeons with 4 difficulty tiers + Hollow endgame scaling** · **account milestones**
  (tutorial skip, race unlocks, legacy vault, cosmetics — access/vanity, never power).
  · cards freely tradeable · no card drops on death · full equipment slot list · tech
  stack · hand starts 2/1, capped 10/5, slots granted by **spirit** not character
  level · some cards have min-character-level to equip · death retention via
  **rarity-tiered attunement slots** · PvP: none at launch (arena → open-world later)
  · evasion = glancing/partial with low caps · armor weight classes (cloth/chain/plate,
  bias only, no wear restriction) · content pipeline: cards.json → Zod validator →
  unit tests → SpacetimeDB seeder (slug as idempotency key) · enemy telegraph system
  (cast bar + ground AoE indicator, client visual only, server decides damage) ·
  enemy chase AI (aggro/deaggro ranges, chase speed < player speed so a chase is
  always escapable, HP regen on reset) · card drops (enemy death → CARD_DROP_CHANCE
  (25%) roll, rarity-weighted + min-level-gated by killer's level, legendary
  excluded from trash-mob drops → cardDrop row → 60s despawn; pickup via F key
  within 80px) · collection panel (C,
  always accessible, equip greyed outside spirit range) · spirit panel (E,
  proximity-gated, unlocks hand management) · death summary screen (shows survived
  vs lost cards) · held-key quick cast with live cone indicator · equipment
  content pipeline (equipment.json → Zod validator → unit tests → seedItems,
  slug as idempotency key — mirrors the cards.json pipeline exactly) with
  6 starter items (worn-dagger, apprentice-staff, leather-cap, iron-chestplate,
  traveller-boots, spirit-focus) for the vertical slice · gear stats wired
  into combat (effective_stats = race base + equipped gear, drives
  resolveHit for both player attacks and enemy casts; bare weapon swings
  use the weapon's own weaponDamage stat) · equip/unequip with proportional
  HP/MP rescaling · item drops (ITEM_DROP_CHANCE (20%) per enemy death,
  rarity-weighted + min-level-gated, same despawn/pickup lifecycle as card
  drops) · gear destroyed on death ("gear is your body," no exceptions) ·
  inventory panel (I, bag grid with rarity/armor/slot badges + hover
  tooltips + click-to-equip) · character sheet (P, 3-column/7-row paper-doll
  equipment diagram — weapons top row, earrings flanking head, rings
  flanking hands, body line down the center — + grouped stat totals with
  tooltips) · **XP-from-kills progression loop** (enemy.xpReward, 25 per
  zone-1 kill, granted via a shared `_grantXp` helper; character.xp and
  account_progress.total_xp_all_lives both update, the latter surviving
  death; level-up refills HP/MP and stamps `lastLevelUpAt` for the client's
  golden-flash/"LEVEL N" VFX; client XP bar + floating "+N XP" text) ·
  **level-gated drops** (both card and item drop pools filtered before the
  rarity-weighted pick, so e.g. a level-5-gated card can't drop from a
  level-1 enemy) · **server balance config** (`content/config.json` — drop
  rates and rarity weights, XP tuning, drop despawn/pickup range, enemy AI
  ranges and speeds are operator-tunable, Zod-validated at module load, and
  the module refuses to start on an invalid file) · **spirit rarity
  ceiling** (spirit level caps which card rarities can be equipped or
  attuned at all — common/uncommon/rare/epic/legendary at spirit levels
  1/5/12/25/40 — enforced in `equipCard` and `toggleAttune`, and shown as
  locked cards plus a ceiling line in the collection and spirit panels;
  separate from the attunement slots, see the two-gates note above) ·
  **level-scaled XP** (enemies carry a `level`; the kill reward is computed
  from the level gap — full XP within 2 levels, linear falloff to zero at 8
  levels above, a bonus capped at ×1.5 for killing above your level so
  over-pulling never pays under permadeath — and drop eligibility is keyed
  to the enemy's level + 2 rather than the killer's, so farming trivial mobs
  yields neither XP nor high-level loot; the client shows the enemy's level
  colour-coded by relative difficulty and reads a zero reward as "No XP").

## Tech Stack (decided)

- **Client:** TypeScript + **Phaser** (2D / 2.5D oblique).
  Browser-based.
  Fixed camera, cursor-aimed controls.
- **Game backend:** **SpacetimeDB with TypeScript server modules** (added in v1.6, currently beta).
  - Pros: one language end-to-end; networking, real-time sync, subscriptions, persistence built in; proven at MMO scale (BitCraft Online runs on a single module); hot-swappable modules; auto-generated typed client bindings.
  - Risks: TS modules are beta (performance caveats); architecture lock-in to the reducer/transaction model; metered cloud compute (self-hosting as escape hatch).
  - **Hedge:** keep reducers thin; put game-rules logic in plain TS functions so modules could be ported to Rust/C# if needed.
- **Login / auth server:** a separate, conventional service — owns accounts,
  sessions, token issuance.
  The game module trusts a verified identity, not raw
  credentials.
  Kept separate for security surface, independent scaling, swappable
  auth, and to keep credential handling out of the beta runtime. (See the
  `architect` skill for the seam.)
- Previously considered and dropped: jMonkeyEngine client (3D too heavy for solo dev), Java backend with virtual threads (SpacetimeDB removes the concurrent-I/O problem virtual threads would have solved).

## Next Steps

1. Data model: cards, decks/hands, spirits, players, items (SpacetimeDB tables + reducers).
2. Vertical slice: one zone, a few cards, one location spirit, death + retention loop.
3. Phaser client: movement, ability casting from hand, basic combat readability.
