**Title**
A visitor is greeted before the game starts

**Status**: done

**Business Value**
The first thing a visitor sees says what Spiritbound is and looks like its story.

**Problem / Context**
Opening the address starts the game at once: no title, no introduction, and a character nobody asked for.
This is GitHub issue #222, the landing page of #214.

**Solution Approach**
Show a full-window drawing in the prologue's ink style with the title, two short lines and a button.
Pick one of five drawings at random on every load.
Load the game behind the page, and start it on the button.

**Acceptance Criteria**

- A load shows one of the five drawings, and repeated loads show different ones.
- Title, lines and button are readable on every drawing, on a wide and on a narrow screen.
- No connection to the server exists before the button is pressed.
- The button starts the game.

**Out of scope**

- The login itself, GitHub issue #214.
- Scaling the game to the window, GitHub issue #183.

## Relations

**Realizes**

- [SW-100](../specs/SW-100-a-landing-page-stands-before-the-game.md)
