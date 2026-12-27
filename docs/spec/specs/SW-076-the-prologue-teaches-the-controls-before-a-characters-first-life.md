**Title**
The prologue teaches the controls before a character's first life

**Lens**: SW

**Status**: active

**Description**
The prologue's beat manifest (`client/src/prologueBeats.ts`) ends with a
controls beat: a black card — no plate, no image — carrying four lines that
say how to move, how to swing, what a red circle is and how to take a drop
before it fades.
It is the last entry in the manifest: no beat follows it at all, so nothing
after it can presume a fight the player has not had.
The four lines occur verbatim in `docs/PROLOGUE.md` under "Before the First
Step", which is where the verse lives; the manifest is a copy of the document
and never a second author of it.
`PrologueScene` plays the manifest in order — click, the space key and the
hold timer all advance the same index, and a skip exits through the same
`onDone` — so a sequence played to its end puts the controls in front of the
player immediately before `startLife`, rather than after a first death has
already cost them something.
A player who skips never reads them: skip and finish are indistinguishable to
the server by design (`SW-054`), and this spec does not change that.
The controls beat is identified by its last line rather than by its position,
so the other three lines can be reworded without losing the check.

**Rationale**
A new player meets the controls at the same moment they meet the world, which
is the only place a permadeath game can afford to teach them: the first
mistake is the cheapest one it will ever be.
`docs/PROLOGUE.md` already carries the four lines as a section written to be
lifted out whole — an NPC can say them verbatim later, when the prologue beat
is gone — so the beat that renders them belongs in the manifest beside every
other line the sequence speaks rather than in a separate overlay that would
need its own copy of the text.
Making it the last beat is what makes it land after the images and before the
life: the poem has finished, the screen has gone dark, and the only thing
left to read is what to do next.
Keeping it in the manifest rather than in the scene is also what makes it
testable, since the scene has no harness and the manifest does.
The rule that nothing after it may speak is stated as a test rather than as a
convention because the natural next edit — appending a closing stanza — would
otherwise push the controls off the end of the sequence and leave the player
reading poetry after they have already been told to go and fight.

**Verification Description**
`client/src/prologueBeats.test.ts` asserts that every line of every beat
occurs in `docs/PROLOGUE.md`, so the controls cannot drift from the document
that owns them.
The same file asserts the controls beat appears exactly once in the manifest,
carries all four topics — the ground you click, the right-click swing, the
red circles as enemies, and `F` on a drop — and is followed by no beat with
any lines at all, with a named list of markers a later beat would use if it
presumed a fight.
It does not assert that the controls beat is the last entry: a silent beat
appended after it satisfies every assertion above while leaving beats in the
manifest after the controls.
`client/src/scenes/PrologueScene.ts` renders the manifest in index order and
calls `onDone` once, which is the path the prologue gate (`SW-054`)
withholds `startLife` behind; Phaser rendering has no harness in this
repository (`.claude/.ai-project-context/005-testing-contract.md` §0), so the
ordering the scene performs is held by review of the manifest it walks and by
the test above constraining what may follow the controls beat.

## Relations

**Related**

- [SYS-017](SYS-017-the-tutorial-arc-explains-each-mechanic-once-per-account-as-it-first-occurs.md) — the tutorial obligation this meets once, up front, instead of on the mechanic's first occurrence
- [ARCH-014](ARCH-014-the-verse-lives-in-the-document-and-the-manifest-is-tested-against-it.md) — why the lines are asserted against `docs/PROLOGUE.md` at all
- [SW-054](SW-054-the-first-life-is-withheld-until-the-prologue-ends-but-the-death-return-is-not.md) — the gate this sequence plays in front of
- [STR-015](../stories/STR-015-the-prologue-plays-once-per-account-before-the-first-life.md) — the story this behaviour ships in
