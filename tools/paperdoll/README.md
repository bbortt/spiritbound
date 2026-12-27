# Paper doll

Builds stackable, animated character layers for every item in `content/equipment.json`, on a male and a female body.

```sh
pip install "pillow>=12.1"
python tools/paperdoll/build.py
```

The first run downloads about 1 MB of source art into `cache/`; later runs are offline.
Python is only needed to change the art: the result is committed, and the game reads it as static files.

## What comes out

Committed, in `client/public/paperdoll/`:

- `<body>/<item>.<z>.png` — one sheet per item and depth, 9 columns by 17 rows.
- `manifest.json` — every sheet's depth and cell size (64 or 128), the animation rows, and which animations an item has art for.
- `CREDITS.txt` — must ship with the art.

Gitignored, in `out/`: `items-*.png`, `sets-*.png` and `sets-*.gif`, for looking at.

To draw a character, stack the sheets of everything worn by `z`, aligned on the cell centre, all on the same frame.
Facings are ordered up, left, down, right.
There is no idle animation, because upstream weapons have none: frame 0 of `walk` is the standing pose.

## Adding an item

Add its slug to `layers.json`; the build and the unit tests fail while an item is missing.
`def` is a file under `sheet_definitions/` in the [Universal LPC generator](https://github.com/LiberatedPixelCup/Universal-LPC-Spritesheet-Character-Generator), which also has a [browser preview](https://liberatedpixelcup.github.io/Universal-LPC-Spritesheet-Character-Generator/) for picking pieces.
`color` recolours it to a palette from `palette_definitions/`; `variant` picks a ready-made colour file instead.
`hold` (`main` or `off`) carries a weapon or shield into the animations upstream never drew it for, by following the hand.
`pair` (`ears` or `hands`) splits an item into `<item>.0` and `<item>.1`, matching `slotOrdinal`; from the front, 0 is on the left of the picture.
Upstream never draws rings from behind.

## Licence

The build refuses any layer that is not offered under OGA-BY or CC0.
Most of LPC is also offered under CC BY-SA or GPL, neither of which combines with this repository's CC BY-NC-SA asset licence.
This is why the muscular body is not available.
