**Title**
The sign-in screens share the landing page's colours

**Lens**: SW

**Status**: active

**Description**
The client's sign-in screen and the login server's page use the same colours as the landing page: night behind, paper for text, and gold only for the title and the main button.
Every text on them has a contrast of at least 4.5:1 to what is behind it.
The login server's page shows the shrine drawing, always the same one, and looks the same whether the system prefers light or dark.
Its theme changes colours, font, title and background, and leaves the form itself to the login server.

**Rationale**
A player passes from the landing page through the login into the game, and a page in a foreign style at the password field looks like a fake.
The form is left alone so that updates of the login server keep working.

**Verification Description**
A unit test asserts that both places declare the same colours, and the contrast of every text and background pair.
The login page is checked in a browser, wide and narrow, with and without an error.

## Relations

**Related**

- [SW-100](SW-100-a-landing-page-stands-before-the-game.md) — where the colours come from
- [SW-098](SW-098-the-client-signs-in-with-the-login-server-when-one-is-configured.md) — when the sign-in screens appear

## Changes

- **2027-01-02** — Set active: implementation of GitHub issue #225 began.
  The owner approved the colours.
