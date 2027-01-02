# Colours

The landing page drawings share a small set of colours, and everything a player sees before the game uses them: the landing page, the sign-in screens and the favicon.

| Role         | Colour    | Used for                              |
| ------------ | --------- | ------------------------------------- |
| Night        | `#0d0f1c` | backgrounds, text on a golden button  |
| Dusk         | `#323544` | input fields                          |
| Mist         | `#6f7291` | borders                               |
| Paper        | `#ece6d4` | text on dark, the card in the favicon |
| Ink          | `#1d1b26` | text on light paper                   |
| Spirit light | `#c9a227` | the main button, the favicon's light  |
| Bright light | `#e0c56a` | titles, a button under the cursor     |
| Ember        | `#e59a8c` | errors                                |

**Gold is only for the light.**
It marks the title, the one main button and the favicon.
Anything else in gold makes the light ordinary; the first set of prologue pictures failed on that.

Night to Spirit light come from the drawings or the landing page.
Ember does not: no drawing has a red, and errors need one.

Colours inside the game that carry meaning (rarity, damage, health) are not part of this.

The client reads the colours from `client/src/palette.ts`.
The Keycloak theme (`deploy/keycloak/themes/spiritbound`) cannot import that file, so a unit test compares the two.
