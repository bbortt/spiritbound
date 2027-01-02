**Title**
The sign-in screens share the landing page's colours

**Lens**: SW

**Status**: active

**Description**
The client's sign-in screen and the login server's page use the same colours as the landing page: night behind, paper for text, and gold only for the title and the main button.
Every text that stands on a flat colour — a panel, a field or a button — has a contrast of at least 4.5:1 to it.
The login page's title is the one text that does not: it stands on the drawing, where the crop decides what is behind each letter, so it carries a shadow in night instead of a ratio that could be checked.
The login server's page shows the shrine drawing, always the same one, and looks the same whether the system prefers light or dark.
Its theme changes colours, font, title and background, and leaves the form itself to the login server.

**Rationale**
A player passes from the landing page through the login into the game, and a page in a foreign style at the password field looks like a fake.
The form is left alone so that updates of the login server keep working.

**Verification Description**
A unit test asserts that both places declare the same colours, and the contrast of every flat text-and-background pair.
The title over the drawing is not a pair a test can compute, so it is checked in a browser like the rest of the page.
The login page is checked in a browser, wide and narrow, with and without an error — an invalid field keeps its ember underline while focused, and the button greys out when it is disabled.

## Relations

**Related**

- [SW-100](SW-100-a-landing-page-stands-before-the-game.md) — where the colours come from
- [SW-098](SW-098-the-client-signs-in-with-the-login-server-when-one-is-configured.md) — when the sign-in screens appear

## Changes

- **2027-01-02** — Set active: implementation of GitHub issue #225 began.
  The owner approved the colours.
- **2027-01-02** — The contrast claim now covers text on flat colours only.
  It had promised 4.5:1 against "what is behind it" for every text, which the
  title over the drawing cannot satisfy and no unit test ever checked; the
  title carries a night shadow and is checked by eye instead.
