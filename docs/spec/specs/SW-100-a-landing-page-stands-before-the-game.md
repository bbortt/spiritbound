**Title**
A landing page stands before the game

**Lens**: SW

**Status**: active

**Description**
Opening the client shows a landing page that fills the window: one drawing, the title "Spiritbound", the lines "Cards are your soul." and "Gear is your body.", a button, and a link to the guide.
The drawing is picked at random from a fixed set on every load.
The game connects to the server only once the button is pressed, so looking at the page creates no identity and no character.
The button removes the page and starts the game, signing the player in first where a login server is configured (`SW-098`).
The return leg from that login server shows no landing page: the player pressed the button one redirect ago, and the code in the address bar is good for that load only.
Nor does the reload that recovers from a stale token (`CON-055`), which continues a start the player has already asked for.
A build with no login server ignores callback parameters it could not have caused, and greets the visitor as on any other load.
While the sign-in runs and the game's code is still arriving, a message stands in place of the page, so nothing is blank between the button and the first frame.
On a narrow screen the drawing is cropped to its subject.
Text is dark on a drawing with light paper, and pale or golden on the others.

**Rationale**
Without the page, a visitor who only follows a link is already a player with a character.
The button is also the place where a login starts once there is one.

**Verification Description**
A unit test asserts that every drawing can be picked, the ends of the random range included, and that its file exists.
A unit test asserts which page loads are the return leg from the login server, and so show no page.
A unit test asserts that the reload mark is read by the load it was left for and spent by it.
The page itself is checked in a browser, wide and narrow, with every drawing.

## Relations

**Related**

- [SW-098](SW-098-the-client-signs-in-with-the-login-server-when-one-is-configured.md) — the sign-in the button starts
- [CON-055](CON-055-a-login-server-token-is-never-replaced-by-a-server-issued-one.md) — the stale-token reload this does not greet

## Changes

- **2027-01-01** — Set active: implementation of GitHub issue #222 began.
- **2027-01-02** — The login server landed first (`SW-098`), so the button starts the sign-in and the return leg from it skips the page.
