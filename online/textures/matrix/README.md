# Matrix wallpaper letter atlas sources

`scripts/buildMatrixAtlas.js` builds the letter atlas of the "Matrix 2D" and
"Matrix 3D" wallpapers, `public/System/Matrix/assets/matrixcode_msdf.png`,
from `glyphs.json` in this folder. The atlas it replaced came with
[Rezmason/matrix](https://github.com/Rezmason/matrix) (MIT code) and had
letter shapes taken from Warner Bros. promotional material
(CONTENT_REPLACEMENT_PLAN.md 3.12); it was replaced on 2026-10-06.

The script writes the same bytes on every run: pure arithmetic on the
outlines (no canvas, no clock), PNG encoding by sharp with fixed settings.

```
node scripts/buildMatrixAtlas.js            # writes the atlas in place
node scripts/buildMatrixAtlas.js --check    # exits 1 if the file differs
node scripts/buildMatrixAtlas.js --out dir  # the atlas, a contact sheet of
                                            # the glyphs (shapes.png) and
                                            # index.json (cell -> glyph)
```

## Where the glyphs come from

`glyphs.json` holds the outlines of 57 glyphs of **Noto Sans JP Bold**,
version 2.004, the static OTF of the
[notofonts/noto-cjk](https://github.com/notofonts/noto-cjk) repository:

- File: `Sans/SubsetOTF/JP/NotoSansJP-Bold.otf` at tag `Sans2.004`, from
  <https://raw.githubusercontent.com/notofonts/noto-cjk/Sans2.004/Sans/SubsetOTF/JP/NotoSansJP-Bold.otf>
- Size: 4,656,448 bytes; sha256
  `1b0edfb500b73a4fa8a4fcaae1bbbd403994e08e73e3e0da37e70d3853f42c5f`
- Copyright: © 2014-2021 Adobe (<http://www.adobe.com/>), from the font's
  name table; "Noto is a trademark of Google Inc." (the same table).
- Licence: **SIL Open Font License, Version 1.1**. `OFL.txt` here is the
  repository's `LICENSE` file at the same tag
  (<https://raw.githubusercontent.com/notofonts/noto-cjk/Sans2.004/LICENSE>,
  4,301 bytes, sha256
  `6a73f9541c2de74158c0e7cf6b0a58ef774f5a780bf191f2d7ec9cc53efe2bf2`),
  copied byte for byte. It declares **no Reserved Font Name**: the file is
  the licence text alone, without a copyright line, and the font's name
  table carries only the licence notice and <http://scripts.sil.org/OFL>.

The font file itself is not in the repository. `glyphs.json` is a **subset**
of it: the path commands (in font units, 1000 per em, y up) and advance
widths of the 57 glyphs, written by
`node scripts/extractMatrixGlyphs.js --font NotoSansJP-Bold.otf` with
opentype.js. That subset is a Modified Version of the font under the OFL, and
so is the atlas built from it; the OFL applies to both, which is why
`OFL.txt` sits next to them. The subset is **not named Noto**: it is called
**matrix-glyphs** here. The OFL itself only keeps Reserved Font Names from
modified versions, and this font declares none, but "Noto" is Google's
trademark, so the name stays with the original. Neither the subset nor the
atlas is endorsed by Adobe or Google.

The 57 glyphs, in atlas order (cell 0 is the top-left cell of the 8 by 8
grid, cell 1 to its right; cells 57 to 63 stay empty): 42 half-width
katakana, U+FF71 ｱ to U+FF9D ﾝ in code point order without ｿ, ﾂ and ﾉ (which
double ﾝ, ｼ and a plain slash at small sizes); the digits 0 to 9; and ･ : = +
\*. Half-width katakana, digits and small symbols are the kinds of letters the
Matrix rain is known for.

## What the script does to them

- Scales every glyph by the same factor, so that the tallest glyph's ink is
  48 px high in its 64 px cell (the old atlas's letters covered about px 8 to
  55 of their cells).
- Widens them 1.6 times. Half-width katakana are about half as wide as they
  are tall, while the Matrix rain's letters, and the old atlas's, are about
  as wide as tall.
- Mirrors them left to right. The film's rain shows reversed katakana, and
  so did the old atlas; users who pick the wallpaper expect that look
  (decided 2026-10-06).
- Moves the outline one pixel outward, so every stroke is 2 px thicker (Noto
  Sans JP Bold's strokes come out about 6.5 px wide at this size, the old
  atlas's were about 8 px). Measured in the locked test browser, the rain is
  then nearly as bright as before.
- Centres each glyph's ink in its cell and writes a signed distance field
  (the exact distance from each pixel centre to the flattened outline, the
  sign from the non-zero winding rule, 0.5 + d / 4 as Chlumsky's msdfgen
  encodes it with a range of 4 px) into all three channels. The wallpaper's
  shader reads the median of the three channels, which for three equal
  channels is the field itself, so the file is a drop-in for the multi-channel
  one it replaced.

`__tests__/wallpapers/matrixAtlas.spec.ts` rebuilds the atlas and compares
it byte for byte with the file on disk.
