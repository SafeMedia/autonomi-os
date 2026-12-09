# System icons

The OS loads its system icons as PNG and WebP files, in five sizes, from
`public/System/Icons`. The 53 icons listed below are built from the free SVG
sources in this folder, and so is the browser tab icon `public/favicon.ico`.
28 of the icons used to be Windows artwork. Eleven used to be company logos or
pictures of unknown origin (CONTENT_REPLACEMENT_PLAN.md 3.1 and 3.11): the
Visual Studio Code logo (`monaco`), Tiny Technologies' logo (`tinymce`,
replaced on 2026-11-10), VLC's cone (`vlc`), Chromium's
(`chromium`), WAPM's (`wapm`), Winamp's bolt (`webamp`, `audio`), a wine glass
with the Windows flag (`boxedwine`), Stability AI's (`stablediffusion`), a
chess king (`chess`) and a gamepad (`emulator`). The favicon used to be
daedalOS's picture of a head scan.

- `fluent/` holds unmodified pictures from Microsoft's
  [Fluent Emoji](https://github.com/microsoft/fluentui-emoji), which is MIT
  licensed. The licence text is in `fluent/LICENSE`. Each picture is there in
  its colour and its flat style. `spiral_notepad_color.svg` and
  `spiral_notepad_flat.svg` (the `tinymce` icon) are the Color and Flat files
  of
  https://github.com/microsoft/fluentui-emoji/tree/1ffb34c752ecf5d402f04cfb4b392c77f57c54bc/assets/Spiral%20notepad
  (commit 1ffb34c7, fetched on 2026-11-10).
- `custom/` holds seventeen pictures drawn for this project, released under the
  MIT License like the code. `folder_back` reuses the shapes of the Fluent
  folder. `favicon.svg` is the Autonomi OS mark: a hexagonal network cell
  whose nodes and links form an A. `wallet.svg` is the desktop's Connect
  wallet icon (2026-10-06). `autonomi_browser.svg` is the Autonomi
  Browser's: a page with lines of text and a network cell with three linked
  nodes over its corner (2026-10-10). `uploads.svg` is the Uploads window's:
  a network cell with an arrow pointing up, rising out of an open tray
  (2026-10-11). `autonomi_mark.svg` is the Autonomi Browser's network cell
  alone, on a white rim: the badge of an Autonomi file, and, at full size,
  the context menus' Autonomi item (2026-10-12).
  `autonomi_add_file.svg` is the Add files to Autonomi window's: the network
  cell with a plus in a green circle over its corner (2026-10-12).
  `autonomi_sync_pending.svg` and `autonomi_sync_changed.svg` are the badges
  of a file of the user's that is not uploaded to the Autonomi network, and
  of one that has changed since it was: an arrow pointing up in a blue, or
  an amber, circle on a white rim (2026-10-20); the amber one, at full size,
  is also the Files to update window's icon (`files_to_update`).
  `settings.svg` is the Settings window's: a gear of eight teeth, its hub
  ringed in a lighter metal, open in the middle (2026-10-20).
  `restore_files.svg` is the Restore files window's: the network cell with
  an arrow pointing down in a violet circle over its corner (2026-10-20).
  `autotube.svg` is AutoTube's: a white play triangle with rounded corners,
  42% of the side, on the OS's teal-to-blue gradient, in a square whose
  corners are rounded by 22% of its side (2026-10-22).
  `automusic.svg` is AutoMusic's: a white eighth note, 46% of the side,
  on a green gradient (#1ED760 to #169C46) at 135 degrees, in a square
  whose corners are rounded by 22% of its side (2026-10-27).
  `dbviewer.svg` is DBViewer's: a white database (three stacked discs)
  with a small magnifier, on a blue gradient (#1A73E8 to #0B57D0) at 135
  degrees, in a square whose corners are rounded by 22% of its side
  (2026-10-31).
  Nothing in them is traced or copied.
- `scripts/buildIcons.js` combines them and writes every size.
- `custom/autonomi_official_mark.svg` is not one of them: it is Autonomi's
  own mark, a trademark of Autonomi, kept exactly as Autonomi publishes it
  at https://developers.autonomi.com/brand/logo/autonomi-mark-red.svg (the
  site's favicon, in Autonomi's pink `#FF3355`; fetched on 2026-10-24). It is
  not under the MIT License. It is used at the user's request (2026-10-24):
  `components/system/AutonomiMark` draws its path inline, unchanged, as the
  sign of the files not on the network: on the taskbar's warning and in the
  Files to update window's header. No icon of the OS is built from it, and
  the OS's other Autonomi icons (the network cell above) are not changed.

## Rebuilding

```
ICON_BROWSER="/path/to/a/chromium-based/browser" yarn build:icons
```

The script draws each SVG in a Chromium-based browser and saves it as PNG and
lossless WebP. Without `ICON_BROWSER` it uses Playwright's own browser, which
`yarn playwright install chromium` installs. The browser is kept off the
network; it only draws local files. `ICON_BROWSER_ARGS` may hold a JSON array
of extra flags for the browser, for example the lock flags used by the test
benches. The output is deterministic for a given browser build: rendering
twice gives the same bytes. The files in `public/System/Icons` and the
favicon are the ones it draws in Chromium 147 (headless Brave 147.1.89.132),
so `yarn build:icons` with that browser reproduces them byte for byte
(2026-10-12; the `autonomi`, `autonomi_add_file`, `autonomi_badge`,
`autonomi_browser` and `uploads` files, first drawn otherwise, were redrawn
so, and so were the `autonomi_sync_pending`, `autonomi_sync_changed`,
`files_to_update` and `settings` files, first drawn from the same recipes
with sharp (librsvg) on 2026-10-20: the test bench's runs of the script in
that browser drew them, and those files replaced the sharp ones the same
day; the `restore_files` files, drawn with sharp the same day too, were
replaced so on 2026-10-21 by the test bench's run on 173b2770, which found
every other file and the favicon byte-identical). The `autotube` files are
the exception for now: they were drawn from their recipe with sharp
(librsvg) on 2026-10-22, as lossless WebP in the same container, and are to
be redrawn in that browser so.

The 16 pixel size uses the flat style, which stays readable when small. The
larger sizes use the colour style.

The favicon is drawn at 16, 32 and 48 pixels and written as one `.ico` file
with a 32-bit picture per size (`public/favicon.ico`, or `favicon.ico` in the
output folder when one is given).

## What each icon is made from

| Icon                    | Made from                                      |
| ----------------------- | ---------------------------------------------- |
| `audio`                 | Fluent page, lines removed, with the note      |
| `autonomi`              | `custom/autonomi_mark.svg`                     |
| `autonomi_add_file`     | `custom/autonomi_add_file.svg`                 |
| `autonomi_badge`        | `custom/autonomi_mark.svg`, bottom corner      |
| `autonomi_browser`      | `custom/autonomi_browser.svg`                  |
| `autonomi_sync_changed` | `custom/autonomi_sync_changed.svg`, top corner |
| `autonomi_sync_pending` | `custom/autonomi_sync_pending.svg`, top corner |
| `automusic`             | `custom/automusic.svg`                         |
| `dbviewer`              | `custom/dbviewer.svg`                          |
| `autotube`              | `custom/autotube.svg`                          |
| `boxedwine`             | Fluent wine glass                              |
| `chess`                 | Fluent chess pawn                              |
| `chromium`              | Fluent globe with meridians                    |
| `compressed`            | Fluent folder with the clamp                   |
| `copying`               | Fluent bookmark tabs with the right arrow      |
| `desktop`               | Fluent folder with the desktop computer        |
| `details_view`          | `custom/details_view.svg`                      |
| `documents`             | Fluent folder with the page                    |
| `emulator`              | Fluent video game                              |
| `executable`            | `custom/executable.svg`                        |
| `files_to_update`       | `custom/autonomi_sync_changed.svg`, full size  |
| `folder`                | Fluent folder                                  |
| `folder_back`           | `custom/folder_back.svg`                       |
| `folder_front`          | `custom/folder_front.svg`                      |
| `font`                  | Fluent page, lines removed, with the ABCD      |
| `icon_view`             | `custom/icon_view.svg`                         |
| `image`                 | Fluent page, lines removed, with the disc      |
| `monaco`                | Fluent memo (the page with the pencil)         |
| `mounted`               | Fluent folder with the globe                   |
| `music`                 | Fluent folder with the musical note            |
| `new_folder`            | Fluent folder                                  |
| `opentype`              | Fluent ABCD with the magnifying glass          |
| `paint`                 | Fluent artist palette                          |
| `pc`                    | Fluent desktop computer                        |
| `photo`                 | Fluent page, lines removed, with the park      |
| `photos`                | Fluent national park                           |
| `pictures`              | Fluent folder with the framed picture          |
| `pinball`               | `custom/pinball.svg`                           |
| `restore_files`         | `custom/restore_files.svg`                     |
| `run`                   | Fluent play button                             |
| `screensaver`           | Fluent desktop computer with the sparkles      |
| `settings`              | `custom/settings.svg`                          |
| `shortcut`              | Fluent curving arrow, in the bottom corner     |
| `stablediffusion`       | Fluent framed picture with the sparkles        |
| `tinymce`               | Fluent spiral notepad                          |
| `unknown`               | Fluent page, lines removed                     |
| `uploads`               | `custom/uploads.svg`                           |
| `user`                  | Fluent folder with the silhouette              |
| `videos`                | Fluent folder with the film frames             |
| `vlc`                   | Fluent clapper board                           |
| `wallet`                | `custom/wallet.svg`                            |
| `wapm`                  | Fluent package                                 |
| `webamp`                | Fluent headphone                               |
| favicon                 | `custom/favicon.svg`                           |

`details_view` and `icon_view` exist only in the three small sizes. The 16
pixel `shortcut` is an empty picture, as it was before, and so is the 16 pixel
`autonomi_badge`. Like `shortcut`, `autonomi_badge` is laid over another icon:
the Autonomi mark in the bottom-right corner where the shortcut's arrow is in
the bottom-left. `autonomi_sync_pending` and `autonomi_sync_changed` are laid
over the icon of a file of the user's, in the top-right corner, a little
larger than `autonomi_badge` (11 of 32 rather than 9.5) so that they are
drawn at every size: a dot of about five pixels at 16.

The other icons in `public/System/Icons` are logos of the open-source projects
the apps really are (ClassiCube, Kiwi IRC, Ruffle, TIC-80, Vim, xterm.js, v86,
js-dos, Eruda, Marked, PDF.js, Python, the Chrome dino) and the icons
of Quake III and DX-Ball, which are those games' own pictures and go with
their packs (CONTENT_REPLACEMENT_PLAN.md 3.8 and 3.9). They were not changed
(decided on 2026-10-02 and 2026-10-04); TinyMCE's logo was one of them until
2026-11-10. The Monaco and TinyMCE packs carry the `monaco` and `tinymce`
pictures and the Fluent Emoji licence in their `THIRD_PARTY_NOTICES.txt`.

`lucide/` holds the Lucide icons that `scripts/buildPaintAssets.js` draws into
the Paint pack's pictures; see its own `README.md` and `LICENSE`. That script
also uses a few of the Fluent pictures in `fluent/` (the warning, cross mark,
information and question mark). Neither is part of the system icons.
