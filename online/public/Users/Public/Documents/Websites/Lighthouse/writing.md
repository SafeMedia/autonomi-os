# Writing in Markdown

![Writing in Markdown: Headings, lists, quotes, code and tables, with nothing to install](data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHdpZHRoPSIxMjAwIiBoZWlnaHQ9IjIwMCIgdmlld0JveD0iMCAwIDEyMDAgMjAwIiByb2xlPSJpbWciIGFyaWEtbGFiZWw9IldyaXRpbmcgaW4gTWFya2Rvd24iPgogIDxkZWZzPgogICAgPGxpbmVhckdyYWRpZW50IGlkPSJza3kiIHgxPSIwIiB5MT0iMCIgeDI9IjEiIHkyPSIxIj4KICAgICAgPHN0b3Agb2Zmc2V0PSIwIiBzdG9wLWNvbG9yPSIjMGIxYjMzIi8+CiAgICAgIDxzdG9wIG9mZnNldD0iMSIgc3RvcC1jb2xvcj0iIzBmNWI2ZSIvPgogICAgPC9saW5lYXJHcmFkaWVudD4KICAgIDxsaW5lYXJHcmFkaWVudCBpZD0iYmVhbSIgeDE9IjAiIHkxPSIwIiB4Mj0iMSIgeTI9IjAiPgogICAgICA8c3RvcCBvZmZzZXQ9IjAiIHN0b3AtY29sb3I9IiNmZmQxNjYiIHN0b3Atb3BhY2l0eT0iMC40NSIvPgogICAgICA8c3RvcCBvZmZzZXQ9IjEiIHN0b3AtY29sb3I9IiNmZmQxNjYiIHN0b3Atb3BhY2l0eT0iMCIvPgogICAgPC9saW5lYXJHcmFkaWVudD4KICA8L2RlZnM+CiAgPHJlY3Qgd2lkdGg9IjEyMDAiIGhlaWdodD0iMjAwIiByeD0iMjAiIGZpbGw9InVybCgjc2t5KSIvPgogIDxnIGZpbGw9IiNmZmZmZmYiIG9wYWNpdHk9IjAuNiI+CiAgICA8Y2lyY2xlIGN4PSI0MjAiIGN5PSIzMCIgcj0iMS40Ii8+CiAgICA8Y2lyY2xlIGN4PSI3NjAiIGN5PSIyMiIgcj0iMS4yIi8+CiAgICA8Y2lyY2xlIGN4PSI5ODAiIGN5PSI0OCIgcj0iMS41Ii8+CiAgICA8Y2lyY2xlIGN4PSIxMTIwIiBjeT0iMjYiIHI9IjEuMiIvPgogICAgPGNpcmNsZSBjeD0iNjQwIiBjeT0iNjAiIHI9IjEiLz4KICA8L2c+CiAgPHBvbHlnb24gcG9pbnRzPSIxMTgsNjYgNzYwLDE0IDc2MCwxMTgiIGZpbGw9InVybCgjYmVhbSkiLz4KICA8cGF0aCBkPSJNMCAxNzYgQyAxNTAgMTYyLCAzMDAgMTkwLCA0NjAgMTc2IFMgNzYwIDE2MiwgOTIwIDE4MCBTIDExMjAgMTkyLCAxMjAwIDE3OCBMMTIwMCAyMDAgTDAgMjAwIFoiIGZpbGw9IiMwYjNmNTIiIG9wYWNpdHk9IjAuOCIvPgogIDxwYXRoIGQ9Ik03MCAxNzIgQyA5MCAxNTYsIDE0NiAxNTYsIDE2NiAxNzIgTDE3MCAxODIgTDY2IDE4MiBaIiBmaWxsPSIjMTAyYTNiIi8+CiAgPHBhdGggZD0iTTEwNCA4OCBMMTMyIDg4IEwxMzggMTcyIEw5OCAxNzIgWiIgZmlsbD0iI2Y0ZjdmYiIvPgogIDxwYXRoIGQ9Ik0xMDYgMTA2IEwxMzAgMTA2IEwxMzEgMTIyIEwxMDUgMTIyIFoiIGZpbGw9IiNlNjM5NDYiLz4KICA8cGF0aCBkPSJNMTAzIDE0MCBMMTMzIDE0MCBMMTM0IDE1NiBMMTAyIDE1NiBaIiBmaWxsPSIjZTYzOTQ2Ii8+CiAgPHJlY3QgeD0iOTkiIHk9IjgyIiB3aWR0aD0iMzgiIGhlaWdodD0iNyIgcng9IjIiIGZpbGw9IiMxZDM1NTciLz4KICA8cmVjdCB4PSIxMDgiIHk9IjYwIiB3aWR0aD0iMjAiIGhlaWdodD0iMjIiIHJ4PSIzIiBmaWxsPSIjZmZkMTY2Ii8+CiAgPHJlY3QgeD0iMTA2IiB5PSI1NiIgd2lkdGg9IjI0IiBoZWlnaHQ9IjUiIHJ4PSIxLjUiIGZpbGw9IiMxZDM1NTciLz4KICA8cGF0aCBkPSJNMTA4IDU2IFExMTggNDAgMTI4IDU2IFoiIGZpbGw9IiNlNjM5NDYiLz4KICA8Y2lyY2xlIGN4PSIxMTgiIGN5PSIzOCIgcj0iMi41IiBmaWxsPSIjZmZkMTY2Ii8+CiAgPHRleHQgeD0iMjEwIiB5PSI5OCIgZm9udC1mYW1pbHk9InVpLXNhbnMtc2VyaWYsIHN5c3RlbS11aSwgLWFwcGxlLXN5c3RlbSwgJ1NlZ29lIFVJJywgUm9ib3RvLCBIZWx2ZXRpY2EsIEFyaWFsLCBzYW5zLXNlcmlmIiBmb250LXNpemU9IjQwIiBmb250LXdlaWdodD0iNzAwIiBmaWxsPSIjZjRmN2ZiIj5Xcml0aW5nIGluIE1hcmtkb3duPC90ZXh0PgogIDx0ZXh0IHg9IjIxMCIgeT0iMTM2IiBmb250LWZhbWlseT0idWktc2Fucy1zZXJpZiwgc3lzdGVtLXVpLCAtYXBwbGUtc3lzdGVtLCAnU2Vnb2UgVUknLCBSb2JvdG8sIEhlbHZldGljYSwgQXJpYWwsIHNhbnMtc2VyaWYiIGZvbnQtc2l6ZT0iMTkiIGZpbGw9IiNjZmU3ZWUiPkhlYWRpbmdzLCBsaXN0cywgcXVvdGVzLCBjb2RlIGFuZCB0YWJsZXMsIHdpdGggbm90aGluZyB0byBpbnN0YWxsPC90ZXh0PgogIDx0ZXh0IHg9IjExNTAiIHk9IjE3OCIgZm9udC1mYW1pbHk9InVpLXNhbnMtc2VyaWYsIHN5c3RlbS11aSwgLWFwcGxlLXN5c3RlbSwgJ1NlZ29lIFVJJywgUm9ib3RvLCBIZWx2ZXRpY2EsIEFyaWFsLCBzYW5zLXNlcmlmIiBmb250LXNpemU9IjEzIiBmaWxsPSIjOWZkOGUzIiB0ZXh0LWFuY2hvcj0iZW5kIiBsZXR0ZXItc3BhY2luZz0iMSI+TElHSFRIT1VTRSDCtyBQQUdFIDIgT0YgNzwvdGV4dD4KPC9zdmc+Cg== "Writing in Markdown")

Everything on this page is plain text with a little punctuation. The Autonomi Browser reads it with the same renderer as Marked, the Markdown viewer of Autonomi OS, cleans it, and lays it out in its own typography. You write; it dresses.

## Headings

The first heading of a page names the window and its tab, so start with one. Level one and two headings get a rule under them; the rest are smaller, down to level six.

### A third-level heading

#### A fourth-level heading

## Paragraphs and emphasis

A paragraph is a block of lines; a blank line starts the next one. Inside it you can write *italics*, **bold**, ***both***, ~~crossed out~~ and `inline code`. End a line with two spaces  
to break it without starting a new paragraph.

A little plain HTML survives the cleaning, for the things Markdown has no mark for: press <kbd>Ctrl</kbd>+<kbd>T</kbd> for a new tab, water is H<sub>2</sub>O, 2<sup>10</sup> is 1,024, <mark>this is highlighted</mark>, and <abbr title="Autonomi Network Token">ANT</abbr> shows what it stands for when you rest the pointer on it.

## Lists

1. Numbered lists count for you.
2. Nested items indent under their parent:
   - as bullets,
   - or as numbers,
     1. as deep as you like,
     2. within reason.
3. And the count carries on.

- Bullets are for things that have no order:
- the Autonomi Browser,
- Marked,
- you.

A task list keeps its boxes, read-only:

- [x] Write the pages
- [x] Draw the pictures
- [ ] Upload them to Autonomi

A numbered list can start wherever the story does:

<ol start="7">
<li>Seven</li>
<li>Eight</li>
</ol>

## Quotes

> The network never sees readable content: a file is encrypted on your own device before a single byte leaves it.
>
> > Quotes nest, for a reply inside a reply.

## Code

Inline `code` sits in a line. A fenced block keeps every space and names its language, which the browser keeps as a label on the block:

```js
// A link to a file on the Autonomi network
const link = `autonomi://${address}`;
```

```sh
# Reading from the network is free and needs no wallet
ant file download <address> Welcome.md
```

Four spaces in front of a block work too:

    Indented like this,
    the text is kept exactly as it is.

## Tables

| Element | Markdown | Kept? |
|:--|:--|--:|
| Heading | `# Title` | yes |
| Emphasis | `*em*`, `**strong**`, `~~del~~` | yes |
| Table | pipes and dashes | yes |
| Colors and fonts | `<span style="…">` | no: styles are removed |

The divider row under the header is what makes a table, and the header row is required. (Colons in the divider row ask for an alignment, which this browser's layout leaves as it is.)

## Rules and breaks

Three dashes on their own line draw a rule:

---

## Collapsible sections

Plain HTML `<details>` folds a section away until it is wanted:

<details>
<summary>What is removed from a page?</summary>

Scripts, style sheets and `style` attributes, forms and buttons, frames, embedded sound and video, inline SVG and MathML, and every attribute that would load something from the web. The text inside stays, so nothing you wrote is lost.

</details>

<details open>
<summary>And this one starts open</summary>

Because it says `open`.

</details>

## Definitions and figures

<dl>
<dt>Address</dt>
<dd>Sixty-four hexadecimal digits that name a file on the network, made from its content.</dd>
<dt>Chunk</dt>
<dd>A piece of a file, encrypted before upload. A file is stored as chunks on many nodes.</dd>
<dt>Autonomi file</dt>
<dd>A small <code>.ant</code> file in your folders that stands for a file on the network. Opening one opens that file in the Autonomi Browser.</dd>
</dl>

<figure>
<img src="data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHdpZHRoPSIxMjAwIiBoZWlnaHQ9IjE4MCIgdmlld0JveD0iMCAwIDEyMDAgMTgwIiByb2xlPSJpbWciIGFyaWEtbGFiZWw9IlRoZSBzaXRlJ3MgcGFsZXR0ZTogZGVlcCBuYXZ5LCB0ZWFsLCBhbWJlciBhbmQgYSBzb2Z0IHdoaXRlIj4KICA8cmVjdCB3aWR0aD0iMTIwMCIgaGVpZ2h0PSIxODAiIHJ4PSIyNCIgZmlsbD0iI2Y0ZjdmYiIgc3Ryb2tlPSIjZDZlNGVhIi8+CiAgPGcgZm9udC1mYW1pbHk9InVpLXNhbnMtc2VyaWYsIHN5c3RlbS11aSwgLWFwcGxlLXN5c3RlbSwgJ1NlZ29lIFVJJywgUm9ib3RvLCBIZWx2ZXRpY2EsIEFyaWFsLCBzYW5zLXNlcmlmIiBmb250LXNpemU9IjE2IiB0ZXh0LWFuY2hvcj0ibWlkZGxlIj4KICAgIDxyZWN0IHg9IjYwIiB5PSIzNiIgd2lkdGg9IjI0MCIgaGVpZ2h0PSI3MiIgcng9IjE2IiBmaWxsPSIjMGIxYjMzIi8+CiAgICA8dGV4dCB4PSIxODAiIHk9IjgwIiBmaWxsPSIjZjRmN2ZiIiBmb250LXdlaWdodD0iNjAwIj5EZWVwIG5hdnk8L3RleHQ+CiAgICA8dGV4dCB4PSIxODAiIHk9IjE0NiIgZmlsbD0iIzRhNWE2YSIgZm9udC1mYW1pbHk9InVpLW1vbm9zcGFjZSwgU0ZNb25vLVJlZ3VsYXIsIE1lbmxvLCBDb25zb2xhcywgbW9ub3NwYWNlIiBmb250LXNpemU9IjE0Ij4jMGIxYjMzPC90ZXh0PgogICAgPHJlY3QgeD0iMzQwIiB5PSIzNiIgd2lkdGg9IjI0MCIgaGVpZ2h0PSI3MiIgcng9IjE2IiBmaWxsPSIjMTU4MDhmIi8+CiAgICA8dGV4dCB4PSI0NjAiIHk9IjgwIiBmaWxsPSIjZjRmN2ZiIiBmb250LXdlaWdodD0iNjAwIj5UZWFsPC90ZXh0PgogICAgPHRleHQgeD0iNDYwIiB5PSIxNDYiIGZpbGw9IiM0YTVhNmEiIGZvbnQtZmFtaWx5PSJ1aS1tb25vc3BhY2UsIFNGTW9uby1SZWd1bGFyLCBNZW5sbywgQ29uc29sYXMsIG1vbm9zcGFjZSIgZm9udC1zaXplPSIxNCI+IzE1ODA4ZjwvdGV4dD4KICAgIDxyZWN0IHg9IjYyMCIgeT0iMzYiIHdpZHRoPSIyNDAiIGhlaWdodD0iNzIiIHJ4PSIxNiIgZmlsbD0iI2ZmZDE2NiIvPgogICAgPHRleHQgeD0iNzQwIiB5PSI4MCIgZmlsbD0iIzBiMWIzMyIgZm9udC13ZWlnaHQ9IjYwMCI+QW1iZXI8L3RleHQ+CiAgICA8dGV4dCB4PSI3NDAiIHk9IjE0NiIgZmlsbD0iIzRhNWE2YSIgZm9udC1mYW1pbHk9InVpLW1vbm9zcGFjZSwgU0ZNb25vLVJlZ3VsYXIsIE1lbmxvLCBDb25zb2xhcywgbW9ub3NwYWNlIiBmb250LXNpemU9IjE0Ij4jZmZkMTY2PC90ZXh0PgogICAgPHJlY3QgeD0iOTAwIiB5PSIzNiIgd2lkdGg9IjI0MCIgaGVpZ2h0PSI3MiIgcng9IjE2IiBmaWxsPSIjZmZmZmZmIiBzdHJva2U9IiNkNmU0ZWEiLz4KICAgIDx0ZXh0IHg9IjEwMjAiIHk9IjgwIiBmaWxsPSIjMGIxYjMzIiBmb250LXdlaWdodD0iNjAwIj5Tb2Z0IHdoaXRlPC90ZXh0PgogICAgPHRleHQgeD0iMTAyMCIgeT0iMTQ2IiBmaWxsPSIjNGE1YTZhIiBmb250LWZhbWlseT0idWktbW9ub3NwYWNlLCBTRk1vbm8tUmVndWxhciwgTWVubG8sIENvbnNvbGFzLCBtb25vc3BhY2UiIGZvbnQtc2l6ZT0iMTQiPiNmNGY3ZmI8L3RleHQ+CiAgPC9nPgo8L3N2Zz4K" alt="The site's palette: deep navy, teal, amber and a soft white">
<figcaption>A figure keeps its caption with it. These are the four colors every drawing on this site is made of.</figcaption>
</figure>

## What does not work

Front matter (a block between `---` lines at the top) is shown as text, so leave it out: the first heading is the title. Footnotes, `{#custom-ids}`, emoji shortcodes and math are not rendered; HTML `<sup>`, `<sub>` and `<mark>` cover the common cases. Colors, fonts and layout are the browser's, the same for every page, which is part of why a page can be trusted.

Next: [Pictures →](/Users/Public/Documents/Websites/Lighthouse/pictures.md)
