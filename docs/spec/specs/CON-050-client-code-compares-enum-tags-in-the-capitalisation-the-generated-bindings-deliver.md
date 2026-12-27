**Title**
Client code compares enum tags in the capitalisation the generated bindings deliver

**Lens**: CON

**Status**: active

**Description**
Client code must compare an enum tag with the capitalisation the generated
bindings deliver, never the lower case the server module declares.
The module declares `damage`, `taunt` and `active`; the bindings hand the
client `Damage`, `Taunt` and `Active`.
Every enum column behaves this way, because the casing is a property of the
generator rather than of any one column.
A comparison written in the module's casing against a value typed loosely
typechecks — a `string` equals a `string` — and then matches nothing at
runtime, so the branch is dead code that still builds and still passes any
test written against fixtures invented in the same wrong casing.
Client code must therefore take its tags from the generated types rather than
from a loose string: typing the row's `slotType` as the generated `CardType`
is what makes the compiler able to object the next time the two disagree.
An unset column — a row written before the column existed — reads as the
capitalised tag the bindings would have produced for it, not as the module's
lower case default, and a fallback written in the module's casing fails the
same way a comparison does.
This constraint is about client code reading generated bindings.
Server reducers compare their own rows against their own declarations and are
not affected.

**Rationale**
This has shipped broken in this repository more than once, and it never fails
loudly.
The first occurrence emptied the action bar: a mapping in
`client/src/castSlots.ts` was written against lower-case tags, every test
invented fixtures in that same lower case, and the real mapping matched no
row at all — a feature that was complete, reviewed and absent.
The second was subtler: `client/src/ui/CollectionPanel.ts` read an unset
`effectKind` fallback in the module's casing, so a card that had never
declared the column rendered as no effect at all rather than as damage.
Both were found by reading, not by a test, which is exactly why the rule
belongs in the corpus rather than in a comment.
Stating it as a constraint also fixes the shape of the fix: the answer is not
to remember the casing, it is to stop typing the value as a bare string where
a wrong casing is indistinguishable from a right one.
A loose string is what let a lower-case comparison typecheck against a
PascalCase tag in the first place, so requiring the generated type is what
turns the next occurrence into a compile error instead of a silent no-op.

**Verification Description**
`client/src/castSlots.test.ts` pins the casing at both ends of the mapping:
it asserts `Object.keys(CardType.variants)` contains `Active` and that
`ShapeType.variants` contains `Cone`, `Line`, `Arc` and `Circle`, then
feeds rows to `buildCastDescriptors` and asserts a descriptor comes back with
the expected shape and range.
Those rows are literals of the test's own writing — `{ tag: 'Active' }`,
`{ tag: 'Cone' }` — not values drawn from the generated enums; they hold
because each is declared as the generated `CardType` or `ShapeType`, so a
literal in the module's lower case does not compile.
A change to the generator's casing therefore fails the suite rather than
quietly emptying the action bar.
That is the whole of the automated coverage this constraint gets: it covers
`castSlots.ts` and any other comparison the compiler can type against the
generated enums, and it exercises nothing that only runs in a browser.
`client/src/ui/CollectionPanel.ts` renders through the DOM, which has no
harness here (`.claude/.ai-project-context/005-testing-contract.md` §0), so
its half is held by review of `effectKindOf` against the generated types and
by manual browser QA: a card that declares `taunt` names its effect, and a
card that declares nothing reads as damage.

## Relations

**Related**

- [SW-063](SW-063-one-cast-controller-per-active-hand-slot-built-from-the-equipped-rows.md) — the builder whose lower-case mapping first failed this way
- [SW-074](SW-074-the-effectkind-discriminator-decides-what-a-cast-does-and-absent-means-damage.md) — the column whose unset fallback is read under this same rule
- [STR-020](../stories/STR-020-a-taunt-card-spends-a-cast-on-attention-instead-of-damage.md) — the story whose card tooltip reads `effectKind` under this same rule
- [STR-018](../stories/STR-018-every-equipped-active-card-is-castable-from-its-own-hand-slot.md) — the story the failing mapping shipped with
