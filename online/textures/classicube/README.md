# ClassiCube texture pack sources

`scripts/makeClassiCubeTextures.js` builds the texture pack of the ClassiCube
pack, `apps/ClassiCube/default.zip` (21 files), and the player's skin,
`apps/ClassiCube/skin/Singleplayer.png`, from the files in this folder and
from drawings in the script itself. Both outputs used to be textures drawn by
Goodlyay for ClassiCube's web client, which carry no licence
(CONTENT_REPLACEMENT_PLAN.md 3.3); they were replaced on 2026-10-05.

The script writes the same bytes on every run: seeded noise, no clock, zip
entries in a fixed order with one fixed time.

```
node scripts/makeClassiCubeTextures.js            # writes both files in place
node scripts/makeClassiCubeTextures.js --check    # exits 1 if either differs
node scripts/makeClassiCubeTextures.js --out dir  # every picture, unzipped
```

## What is in this folder

- `kenney/` holds 23 unmodified tiles of Kenney's
  [Voxel Pack](https://kenney.nl/assets/voxel-pack), version 1.0, by Kenney
  Vleugels, 128 by 128 pixels each, and its `License.txt`. The pack is
  **CC0 1.0**: no conditions; Kenney is credited with thanks. The script
  scales them to 16 pixels for the blocks that have a match (grass, dirt,
  stone, cobblestone, planks, brick, water, lava, sand, gravel, log, leaves,
  the two mushrooms, the three ores, snow, ice, stone brick and the snowy
  grass side).
- `font8x8_basic.h` is the unmodified ASCII half of
  [font8x8](https://github.com/dhepper/font8x8) by Daniel Hepper, which its
  header declares **public domain** (based on Marcel Sondaar's and IBM's
  public domain VGA fonts). The script reads its 128 glyphs into
  `default.png`, the game's bitmap font, one 8 by 8 cell each.

## What the script draws itself

Everything else is drawn in the script from pixel maps and seeded noise,
without reference to the old files or to any other game's art: the other
block tiles (the 21 wool and colour blocks, slabs, TNT, rope, the flowers and
the sapling, bedrock, the iron and gold blocks, sandstone, the pillar,
bookshelf, mossy rocks, obsidian, fire, sponge, glass, crate, ceramic tile and
magma), the water, lava and fire animations, the upper half of code page 437
in the font (accents composed on the font8x8 letters, box drawing and shades
drawn procedurally, Greek letters and symbols as our own bitmaps), the
creature skins (a steel robot for the player, a moss golem, a tin stick
figure, a cactus critter, a pink pup, a cloud lamb with its fleece, a yellow
chirper and a charcoal crawler), the hotbar, selection frame and menu buttons
of `gui.png` and `gui_classic.png`, the crosshair, particles, clouds, rain,
snow and the touch controls.

These drawings and the script are this project's own work and are
**MIT-licensed** like the rest of the repository (decided 2026-10-04). The
pack ships the credits and licence texts in
`packs/classicube/THIRD_PARTY_NOTICES.txt`.

## Layout notes (what the game samples)

- `terrain.png`: 16 by 16 tiles of 16 pixels; the block to tile table is
  ClassiCube's own (`BLOCKS` in the script, from Block.c of 1.3.4). Tiles no
  default block uses hold a plain grey checker, so a server-defined block on
  one of them is still visible.
- `gui.png` and `gui_classic.png`: hotbar at (0, 0) 182x22 with nine 20 px
  slots, selection frame at (0, 22) 24x22, buttons at (0, 46), (0, 66) and
  (0, 86), 200x20 each (disabled, normal, hovered). The game shows
  `gui_classic.png` unless its "classic GUI" option is turned off.
- `icons.png`: only the 15 by 15 corner (the crosshair) is drawn.
- `particles.png`: the rain splash is the pixels (2..4, 14..15).
- `touch.png`: two 512x256 wedges (at rest, pressed) that the game lays out
  points-outward as a direction pad.
- `default.png`: 16 by 16 cells of 8 pixels, white glyphs, code page 437
  order; the game multiplies them by the text colour.
- `animations.txt`: water (tile 14) 8 frames, lava (tile 30) 16 frames, fire
  (tile 38) 31 frames, at rows 0, 16 and 32 of `animations.png`.
