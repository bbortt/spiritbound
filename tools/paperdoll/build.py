# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (c) 2026 Timon Borter. See LICENSE at the repository root.
"""Builds paper-doll layers for every item in content/equipment.json.

Usage: python tools/paperdoll/build.py   (needs Pillow; see README.md)
"""

import json
import shutil
import urllib.error
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from functools import lru_cache
from pathlib import Path

from PIL import Image, ImageDraw

HERE = Path(__file__).parent
CACHE, PREVIEWS = HERE / "cache", HERE / "out"
ART = HERE / "../../client/public/paperdoll"
SPEC = json.loads((HERE / "layers.json").read_text("utf8"))
UPSTREAM = (
    "https://raw.githubusercontent.com/LiberatedPixelCup/"
    f"Universal-LPC-Spritesheet-Character-Generator/{SPEC['commit']}/"
)
BODIES = ("male", "female")
# name -> (frames, facings); facings are ordered up, left, down, right.
ANIMS = {
    "walk": (9, 4),
    "slash": (6, 4),
    "thrust": (8, 4),
    "spellcast": (7, 4),
    "hurt": (6, 1),
}
COLS, ROWS = 9, sum(rows for _, rows in ANIMS.values())
# The two licence options that can live inside a CC BY-NC-SA asset set.
FREE = ("OGA-BY", "CC0")
DOWN = 2


def anim_rows():
    row = 0
    for anim, (frames, facings) in ANIMS.items():
        yield anim, frames, facings, row
        row += facings


@lru_cache(maxsize=None)
def fetch(path):
    """Cached upstream file, or None where upstream has no such file."""
    local = CACHE / SPEC["commit"] / path
    # An empty file records that upstream has nothing at this path.
    if local.exists():
        return local if local.stat().st_size else None
    try:
        with urllib.request.urlopen(UPSTREAM + path, timeout=30) as res:
            data = res.read()
    except urllib.error.HTTPError as err:
        with err:
            if err.code != 404:
                raise
        data = b""
    local.parent.mkdir(parents=True, exist_ok=True)
    local.write_bytes(data)
    return local if data else None


def fetch_json(path):
    local = fetch(path)
    assert local, f"missing upstream: {path}"
    return json.loads(local.read_text("utf8"))


def rgb(hex_color):
    return tuple(bytes.fromhex(hex_color.lstrip("#")))


@lru_cache(maxsize=None)
def palettes():
    return {
        f"{m}.{name}": [rgb(c) for c in colors]
        for m in ("metal", "cloth", "hair")
        for name, colors in fetch_json(
            f"palette_definitions/{m}/{m}_ulpc.json"
        ).items()
    }


def recolor(img, target):
    """Swap the palette the art was drawn in for `target`, shade by shade."""
    counts = {c[:3]: n for n, c in img.getcolors(1 << 16) if c[3]}
    source = max(
        palettes().values(), key=lambda p: sum(counts.get(c, 0) for c in set(p))
    )
    covered = sum(counts.get(c, 0) for c in set(source)) / sum(counts.values())
    assert covered > 0.5, f"no source palette fits, best covers {covered:.0%}"
    swap = dict(zip(source, palettes()[target]))
    img.putdata(
        [(*swap.get(p[:3], p[:3]), p[3]) for p in img.get_flattened_data()]
    )
    return img


def upstream_layers(entry, body):
    """Yields (z, anim, source path) for one layers.json entry."""
    ref = entry["def"]
    ref = ref if isinstance(ref, str) else ref[body]
    definition = fetch_json(f"sheet_definitions/{ref}.json")
    for key, layer in definition.items():
        if not key.startswith("layer_"):
            continue
        assert body in layer, f"{ref} does not fit the {body} body"
        folder = layer[body]
        credit = max(
            (c for c in definition["credits"] if folder.startswith(c["file"])),
            key=lambda c: len(c["file"]),
        )
        assert any(l.startswith(FREE) for l in credit["licenses"]), (
            f"{folder} is only offered under {credit['licenses']}"
        )
        CREDITS[credit["file"]] = credit
        custom = layer.get("custom_animation")
        for anim in ANIMS:
            if custom and custom.rsplit("_", 1)[0] != anim:
                continue
            stem = folder if custom else f"{folder}{anim}"
            name = f"/{entry['variant']}" if "variant" in entry else ""
            yield layer["zPos"], anim, f"spritesheets/{stem.rstrip('/')}{name}.png"


CREDITS = {}


def orb_sheets(colors):
    """The Spirit Focus: a floating orb. LPC has none, so it is drawn here."""
    shades = [rgb(c) for c in colors]
    front, back = (
        Image.new("RGBA", (COLS * 64, ROWS * 64)) for _ in range(2)
    )
    # Off-hand side of the body for up, left, down, right.
    spots = [(14, 36), (48, 36), (14, 34), (16, 36)]
    for _, frames, facings, row in anim_rows():
        for facing in range(facings):
            x, y = spots[facing if facings == 4 else DOWN]
            behind = facings == 4 and facing == 0
            draw = ImageDraw.Draw(back if behind else front)
            for frame in range(frames):
                cx = frame * 64 + x
                cy = (row + facing) * 64 + y + (0, -1, -1, 0, 1, 1)[frame % 6]
                for r, shade in zip((5, 4, 3), shades):
                    draw.ellipse((cx - r, cy - r, cx + r, cy + r), fill=shade)
                draw.rectangle((cx - 2, cy - 2, cx - 1, cy - 1), fill=shades[3])
    return {140: front, 9: back}


def pixels(tile):
    """{(x, y): rgb} of the opaque pixels."""
    data = tile.load()
    return {
        (x, y): data[x, y][:3]
        for y in range(tile.height)
        for x in range(tile.width)
        if data[x, y][3]
    }


def centre(points):
    xs, ys = zip(*points)
    return round(sum(xs) / len(xs)), round(sum(ys) / len(ys))


@lru_cache(maxsize=None)
def hands(body, side):
    """{(row, frame): (x, y)} of one hand, in 64px cell coordinates.

    LPC publishes no hand positions, so read them off art that has them: the
    gloves for either hand, and the dagger's hilt for the hand that wields.
    """
    names = [("arms/arms_gloves", None)]
    if side == "main":
        names.append(("weapons/sword/weapon_sword_dagger", "dagger"))
    spots = {}
    for ref, variant in names:
        entry = {"def": ref, **({"variant": variant} if variant else {})}
        found = {}
        for _, anim, path in upstream_layers(entry, body):
            if not (local := fetch(path)):
                continue
            img = Image.open(local).convert("RGBA")
            _, frames, facings, row = next(a for a in anim_rows() if a[0] == anim)
            for facing in range(facings):
                for frame in range(frames):
                    x, y = frame * 64, facing * 64
                    px = pixels(img.crop((x, y, x + 64, y + 64)))
                    if variant:
                        px = {p for p, c in px.items() if c in HILT}
                    elif px:
                        # The wielding hand is on the right, or leads leftwards.
                        rightmost = (side != "off") != (facings == 4 and facing == 1)
                        px = blobs(px)[-1 if rightmost else 0]
                    found.setdefault((row + facing, frame), set()).update(px)
            if variant:  # the hilt decides, also where it is out of sight
                for key in [k for k in spots if row <= k[0] < row + facings]:
                    del spots[key]
        spots.update({k: centre(p) for k, p in found.items() if p})
    return spots


HILT = {rgb("#723e2a"), rgb("#411e05")}


def blobs(points):
    """Connected groups of pixels, left to right."""
    left, out = set(points), []
    while left:
        todo, blob = [left.pop()], set()
        while todo:
            x, y = todo.pop()
            blob.add((x, y))
            near = {(x + i, y + j) for i in (-1, 0, 1) for j in (-1, 0, 1)} & left
            left -= near
            todo += near
        out.append(blob)
    return sorted(out, key=lambda b: centre(b)[0])


def hold(sheets, drawn, body, side):
    """Put a held item in the hand for every animation upstream left out."""
    spots, top = hands(body, side), sheets[max(sheets)]
    cell = top.width // COLS
    rows = {anim: row for anim, _, _, row in anim_rows()}
    for anim, frames, facings, row in anim_rows():
        if anim in drawn:
            continue
        for facing in range(facings):
            # The pose at the end of a swing, arm out, suits every facing.
            pose = rows["slash"] + (facing if facings == 4 else DOWN), 5
            at = pose[1] * cell, pose[0] * cell
            art = Image.new("RGBA", (cell, cell))
            for _, sheet in sorted(sheets.items()):
                art.alpha_composite(
                    sheet.crop((*at, at[0] + cell, at[1] + cell))
                )
            spot = None
            for frame in range(frames):
                # A hand hidden for a frame or two stays where it last was.
                spot = spots.get((row + facing, frame), spot)
                if not spot:
                    continue
                dx, dy = (a - b for a, b in zip(spot, spots[pose]))
                moved = Image.new("RGBA", (cell, cell))
                moved.paste(art, (dx, dy))
                top.alpha_composite(moved, (frame * cell, (row + facing) * cell))


def split_pair(sheet, kind, body):
    """A pair drawn as one -> (ordinal 0, ordinal 1), left to right from the front."""
    halves = tuple(Image.new("RGBA", sheet.size) for _ in range(2))
    for _, frames, facings, row in anim_rows():
        for facing in range(facings):
            for frame in range(frames):
                x, y = frame * 64, (row + facing) * 64
                tile = sheet.crop((x, y, x + 64, y + 64))
                if facings == 4 and facing in (1, 3):  # profile: one side shows
                    halves[facing == 1].paste(tile, (x, y))
                elif kind == "ears":
                    flip = facings == 4 and facing == 0
                    halves[flip].paste(tile.crop((0, 0, 32, 64)), (x, y))
                    halves[not flip].paste(tile.crop((32, 0, 64, 64)), (x + 32, y))
                else:
                    # Upstream only draws the ring on one hand: copy it across.
                    halves[0].paste(tile, (x, y))
                    here = hands(body, "off").get((row + facing, frame))
                    there = hands(body, "glove").get((row + facing, frame))
                    if tile.getbbox() and here and there:
                        rx, ry = centre(pixels(tile))
                        mirrored = tile.transpose(Image.Transpose.FLIP_LEFT_RIGHT)
                        spot = Image.new("RGBA", (64, 64))
                        dx = there[0] + here[0] - rx - (63 - rx)
                        spot.paste(mirrored, (dx, there[1] - here[1]))
                        halves[1].paste(spot, (x, y))
    return halves


def build_piece(entries, body):
    """One item (or base part) on one body -> {z: sheet}."""
    sheets = {}
    for entry in entries:
        if "orb" in entry:
            sheets.update(orb_sheets(entry["orb"]))
            continue
        found = [
            (z, anim, Image.open(local).convert("RGBA"))
            for z, anim, path in upstream_layers(entry, body)
            if (local := fetch(path))
        ]
        cell = max(img.height // ANIMS[anim][1] for _, anim, img in found)
        if "hold" in entry:
            cell = 128  # room for the item to follow an outstretched arm
        rows = {anim: (f, n, row) for anim, f, n, row in anim_rows()}
        for z, anim, img in found:
            if "color" in entry and img.getbbox():
                recolor(img, entry["color"])
            frames, facings, row = rows[anim]
            src = img.height // facings
            if z not in sheets:
                sheets[z] = Image.new("RGBA", (COLS * cell, ROWS * cell))
            pad = (cell - src) // 2
            for facing in range(facings):
                for frame in range(frames):
                    box = (frame * src, facing * src)
                    tile = img.crop((*box, box[0] + src, box[1] + src))
                    # Some upstream frames carry a stray pixel in the corner.
                    for corner in ((0, 0), (src - 1, 0)):
                        tile.putpixel(corner, (0, 0, 0, 0))
                    at = (frame * cell + pad, (row + facing) * cell + pad)
                    sheets[z].alpha_composite(tile, at)
        if "hold" in entry:
            hold(sheets, {anim for _, anim, _ in found}, body, entry["hold"])
    return {z: s for z, s in sheets.items() if s.getbbox()}


def build_all(pieces, body):
    """Every piece by name; one half of a pair is named <item>.<ordinal>."""
    built = {}
    for name, entries in pieces.items():
        sheets = build_piece(entries, body)
        if kind := entries[0].get("pair"):
            halves = {z: split_pair(s, kind, body) for z, s in sheets.items()}
            for i in range(2):
                built[f"{name}.{i}"] = {z: h[i] for z, h in halves.items()}
        else:
            built[name] = sheets
    return built


def compose(pieces, slots, row, frame):
    """One 128px frame of a doll wearing `pieces`, dressed over the base."""
    base = ["body", "head", "hair"]
    # Undergarments give way to the item covering them.
    base += ["shirt"] * ("chest" not in slots) + ["shorts"] * ("legs" not in slots)
    stack = [layer for p in [*base, *pieces] for layer in p_layers(p)]
    out = Image.new("RGBA", (128, 128))
    for _, sheet in sorted(stack, key=lambda layer: layer[0]):
        cell = sheet.width // COLS
        x, y, pad = frame * cell, row * cell, (128 - cell) // 2
        out.alpha_composite(sheet.crop((x, y, x + cell, y + cell)), (pad, pad))
    return out


def p_layers(piece):
    return BUILT[BODY][piece].items()


BUILT, BODY = {}, BODIES[0]


def main():
    global BODY
    content = json.loads((HERE / "../../content/equipment.json").read_text("utf8"))
    items = content if isinstance(content, list) else next(
        v for v in content.values() if isinstance(v, list)
    )
    slot_of = {i["slug"]: i["slot"] for i in items}
    assert set(slot_of) == set(SPEC["items"]), (
        f"layers.json out of step: {set(slot_of) ^ set(SPEC['items'])}"
    )
    pieces = {**SPEC["base"], **SPEC["items"]}

    # Warm the cache in parallel; everything after this is local work.
    with ThreadPoolExecutor(16) as pool:
        entries = [e for p in pieces.values() for e in p if "def" in e]
        paths = pool.map(
            lambda job: [p for _, _, p in upstream_layers(*job)],
            [(e, b) for e in entries for b in BODIES],
        )
        list(pool.map(fetch, {p for group in paths for p in group}))

    for folder in (ART, PREVIEWS):
        shutil.rmtree(folder, ignore_errors=True)
        folder.mkdir(parents=True)
    rows = {anim: row for anim, _, _, row in anim_rows()}
    manifest = {
        "cols": COLS,
        "anims": {
            a: {"row": r, "frames": f, "facings": n} for a, f, n, r in anim_rows()
        },
        "bodies": {},
    }
    for BODY in BODIES:
        BUILT[BODY] = build_all(pieces, BODY)
        folder = ART / BODY
        folder.mkdir()
        listing = manifest["bodies"][BODY] = {}
        for name, sheets in BUILT[BODY].items():
            assert sheets, f"{name} came out empty on {BODY}"
            listing[name] = {"anims": drawn_anims(sheets.values()), "sheets": []}
            for z, sheet in sheets.items():
                file = f"{name}.{z}.png"
                sheet.save(folder / file, optimize=True)
                listing[name]["sheets"].append(
                    {"file": f"{BODY}/{file}", "z": z, "cell": sheet.width // COLS}
                )
        previews(slot_of, rows)
    (ART / "manifest.json").write_text(json.dumps(manifest, indent=2) + "\n", "utf8")
    (ART / "CREDITS.txt").write_text(
        "Paper-doll layers derived from the Universal LPC Spritesheet Character\n"
        "Generator, recoloured and re-packed. Used under the OGA-BY or CC0 option\n"
        "listed for each. spirit-focus is original to this project.\n\n"
        + "\n\n".join(
            "\n".join(
                [
                    c["file"],
                    "  Authors: " + ", ".join(c["authors"]),
                    "  Licence: "
                    + next(l for l in c["licenses"] if l.startswith(FREE)),
                    *("  " + u for u in c["urls"]),
                ]
            )
            for _, c in sorted(CREDITS.items())
        )
        + "\n",
        "utf8",
    )
    print(f"{len(SPEC['items'])} items x {len(BODIES)} bodies -> {ART.resolve()}")


def drawn_anims(sheets):
    """The animations at least one of an item's sheets has art for."""
    return [
        anim
        for anim, _, facings, row in anim_rows()
        if any(
            s.crop((0, row * c, s.width, (row + facings) * c)).getbbox()
            for s in sheets
            for c in [s.width // COLS]
        )
    ]


def previews(slot_of, rows):
    """items-<body>.png, sets-<body>.png and one looping GIF per body."""
    grass = (72, 104, 60, 255)

    def paste(sheet, frame, x, y, scale, crop):
        part = frame.crop(crop)
        size = (part.width * scale, part.height * scale)
        sheet.alpha_composite(part.resize(size, Image.Resampling.NEAREST), (x, y))

    tight, wide = (32, 32, 96, 96), (8, 24, 120, 112)
    names = [n for n in BUILT[BODY] if n not in SPEC["base"]]
    sheet = Image.new("RGBA", (6 * 200, -(-len(names) // 6) * 220), grass)
    draw = ImageDraw.Draw(sheet)
    for i, name in enumerate(names):
        x, y = i % 6 * 200, i // 6 * 220
        frame = compose([name], {slot_of[name.split(".")[0]]}, rows["walk"] + DOWN, 0)
        paste(sheet, frame, x + 4, y, 3, tight)
        draw.text((x + 8, y + 198), name, fill="white")
    sheet.save(PREVIEWS / f"items-{BODY}.png")

    # Facing down, left, up, right, then mid-attack.
    sets = SPEC["sets"]
    sheet = Image.new("RGBA", (6 * 230, len(sets) * 200), grass)
    draw = ImageDraw.Draw(sheet)
    frames = [Image.new("RGBA", (len(sets) * 224, 176), grass) for _ in range(72)]
    for i, (name, worn) in enumerate(sets.items()):
        taken = {slot_of[s.split(".")[0]] + s.partition(".")[2] for s in worn}
        assert len(taken) == len(worn), f"set {name} doubles up a slot"
        slots = {slot_of[s.split(".")[0]] for s in worn}
        attack = "thrust" if "apprentice-staff" in worn else "slash"
        poses = [(rows["walk"] + d, 0) for d in (DOWN, 1, 0, 3)]
        poses += [(rows[attack] + DOWN, 4), (rows[attack] + 3, 4)]
        for col, (row, f) in enumerate(poses):
            frame = compose(worn, slots, row, f)
            paste(sheet, frame, col * 230 + 3, i * 200 + 12, 2, wide)
        draw.text((8, i * 200 + 4), name, fill="white")
        length = ANIMS[attack][0]
        for t, canvas in enumerate(frames):
            if t < 48:  # walk a stretch in each facing, skipping the idle frame
                row, f = rows["walk"] + (2, 1, 0, 3)[t // 12], 1 + t % 8
            else:
                row, f = rows[attack] + DOWN, (t - 48) % 12
                f = f if f < length else 0
            paste(canvas, compose(worn, slots, row, f), i * 224, 0, 2, wide)
    sheet.save(PREVIEWS / f"sets-{BODY}.png")
    frames = [f.convert("RGB") for f in frames]
    frames[0].save(
        PREVIEWS / f"sets-{BODY}.gif", save_all=True, append_images=frames[1:],
        duration=90, loop=0,
    )


if __name__ == "__main__":
    main()
