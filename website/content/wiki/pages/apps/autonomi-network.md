---
title: The Autonomi network
description: Reading files by address for free, files the OS downloads and saves for the app, uploads the user pays for in the OS's own dialog (several files for one payment), how uploads ended, and documents kept at lasting addresses. The app never sees the wallet.
---

## Addresses

A file on the Autonomi network is read by its address: 64 hexadecimal characters, either case. `os.autonomi` takes the bare address. A link such as `autonomi://<address>` or `ant://<address>`, a `0x` in front or a space around it answers `invalid` ("That is not an Autonomi address (an address is 64 characters, each 0-9 or a-f)"), so clean what people paste first:

```js
const addressOf = (text) => {
  const bare = text.trim().replace(/^(?:autonomi|ant):\/\//i, "").replace(/\/$/, "");

  return /^[0-9a-f]{64}$/i.test(bare) ? bare.toLowerCase() : undefined;
};
```

Give an input that takes an address the placeholder "Autonomi Address", as every such input in the OS has. Addresses the OS gives back are lower case.

## Reading files

Reading is free and needs no wallet, only the `autonomi.read` permission.

### head

`os.autonomi.head(address, options)` answers `{ contentType, size }`: the file's size, from its map on the network, and its type, from its first bytes (`application/octet-stream` when they say nothing). An app reads one head at a time; it takes at most two minutes.

### download

`os.autonomi.download(address, options)` answers `{ bytes, contentType, size }`, the whole file in an `ArrayBuffer`.

- Up to 1 GB (1,000,000,000 bytes); `options.maxBytes` lowers that cap. A larger file is refused before anything is downloaded, with `too-large` and its size in `error.size`.
- An app may have two downloads running, adding up to 1.5 GB at most; another one answers `busy`.
- A download may take ten minutes before it answers `unreachable`.

```js
const reading = new AbortController();

cancelButton.onclick = () => reading.abort();
try {
  const { bytes, contentType } = await os.autonomi.download(address, {
    maxBytes: 20 * 1000 * 1000,
    signal: reading.signal,
    onProgress: ({ phase, loaded, total }) => {
      status.textContent = phase === "downloading" ? `${Math.round((100 * loaded) / total)}%` : `${phase}…`;
    },
  });

  picture.src = URL.createObjectURL(new Blob([bytes], { type: contentType }));
} catch (error) {
  status.textContent = error.code === "too-large" ? "That file is larger than this app reads." : error.message;
}
```

### frame

`os.autonomi.frame(address, options)` answers a picture of one frame of a video, `{ bytes, contentType: "image/jpeg", width, height, duration }`, which the OS reads by streaming only the parts of the file it needs. It suits a thumbnail.

- `options.at`: where, from 0 (the start) to 1 (the end), the middle when left out.
- `options.maxWidth`: the picture's longest side, from 1 to 1920 pixels, 640 when left out.
- One frame at a time per app; a video of up to 8 GB; a minute at most. A file that is not a video answers `failed`, and a page of the OS that cannot stream answers `unsupported`.

An app cannot stream a file itself. To play a video or a song, have the OS play it: [Video and sound](/developers/apps/media/).

### When a read fails

| Code | Message, and what to do |
| --- | --- |
| `invalid` | Not an address. Check what the user typed. |
| `not-found` | "Not found on the Autonomi network": nothing is stored there. |
| `unreachable` | "Could not reach the Autonomi network", "The Autonomi network took too long to answer", or "The nodes that hold that file on the Autonomi network are busy; try again shortly". Offer to try again. |
| `too-large` | Over the cap; `error.size` says how large the file is. |
| `busy` | As many reads of this kind run for the app as it may have. |
| `cancelled` | The app's signal stopped it. |
| `failed` | "The download from the Autonomi network failed", or why the file is not what was asked for. |
| `denied` | The permission is off, or Connections are set to None. |

### Downloads the OS runs

`os.autonomi.downloadFiles(files, options)` has the OS download up to 100 public files and save them itself, where `options.to` says, so that their bytes never pass through the app. `files` is `[{ address, name? }]`, and `to` is one of:

- `"downloads"`: the OS's Downloads folder, with the `downloads` permission;
- `"computer"`: the browser's downloads on this computer, with the `downloads` permission;
- a folder the user granted the app (`files.folder`): one of `os.grants.folders`, or `{ folder, path }` with one of them and a folder in it, made when it is not there.

Before files go onto the computer, the OS asks once, in its own window: "*App* wants to download *N* files from the Autonomi network and save them on this computer.", with **Download** and **Cancel**, unless the user lets the app save without asking (the switch under its downloads permission in the App Store). Into Downloads no question comes, as nothing saved in the OS runs by itself, and a granted folder needs none either: the user chose it for the app.

The download is the OS's from then on. A notice titled with the app's name shows it while it runs, with the file under way, a bar and **Cancel**, and says at the end what came of it, with **Open folder**. It goes on when the app's window closes.

Each file is downloaded whole, at most 1 GB, one after another. It is saved under its `name`, or else under a name the OS makes from its first bytes, as its own Download from Autonomi window does. When that name is taken, it gets a free one ("song (1).mp3"). The OS keeps the file's address with it, so it knows the copy is on the network.

It answers `{ files }`, one result per file in the order given. Each is `{ name, size, path? }`: the name the file was saved under, and in a granted folder its path from that folder, for `folder.read`. Or it is `{ failure: { code, message } }`, with a read's code (`not-found`, `unreachable`, `too-large`) or `cancelled`. The request rejects with `cancelled` when the user answers Cancel to the question, with `busy` while another download of files of the app's runs, and with the refusals `bad-request`, `invalid`, `denied` and `unsupported`.

The progress is each file's in turn: `connecting`, `locating` and `downloading` with `loaded` and `total`, and `file`, its place in the request. The app's `signal`, or **Cancel** on the notice, stops the file under way. The files not downloaded yet end as `cancelled`, and those saved stay.

```js
const [music] = os.grants.folders;
const { files } = await os.autonomi.downloadFiles(
  album.songs.map((song) => ({ address: song.address, name: `${song.title}.mp3` })),
  { to: { folder: music, path: album.title } }
);
```

An older OS has no `os.autonomi.downloadFiles`. Check `typeof os.autonomi.downloadFiles === "function"`, and otherwise download each file with `download` and save it with `pick.save` or a folder's `write`.

## Progress and canceling

The requests of `os.autonomi` that read or write the network (`head`, `download`, `downloadFiles`, `frame`, `upload`, `uploadFiles` and the pointers), and `os.media.open`, take `options`:

- `onProgress(event)`: called with `{ requestId, phase, loaded?, total?, file? }`; `file` is the place of the file a step is about, in a request of several files. Reads go through `connecting`, `locating` and `downloading` (with `loaded` and `total` in bytes). Uploads go through `connecting-wallet` (only when no wallet is connected yet), `preparing`, `quoting`, `awaitingConfirmation` (the price is on show), `paying`, `uploading` (with `loaded` and `total`) and `verifying`. `head` and the pointers send none.
- `signal`: an `AbortSignal`. Aborting it stops the request, which then rejects with `cancelled`; an upload can be stopped this way only until the user has pressed Pay. A signal aborted already rejects at once.
- `requestId`: 1 to 64 letters, digits, `_`, `-`, `.` or `:`, unique among the app's requests running in the window. The bootstrap makes one when it is left out; give uploads your own (see [Upload outcomes](#upload-outcomes)).

The same progress arrives as `autonomi.progress` events, for whoever listens with `os.on`.

## Uploads

With `autonomi.upload`, an app can put a file on the Autonomi network. The user pays, in the OS: the app asks, the OS shows the price in its own dialog, and nothing is paid until the user presses Pay. The app never sees the wallet, its address, the price or any key; it learns only how the upload went.

> [!WARNING]
> An upload is public and permanent. Anyone with the address can read the file, and nobody can delete it, its uploader included. Say so before the user starts one.

### What the user sees

1. If no wallet is connected, the OS connects one first.
2. The OS asks the network for the price and shows, under the app's name and icon: "*App* wants to upload *name* (*size*). Uploading costs about *N* ANT. The file becomes a public file on Autonomi; it cannot be deleted.", with **Pay** and **Cancel**. Cancel is in focus, so Enter declines.
3. After Pay, the wallet asks to approve the payment, the upload runs, and it shows in the OS's Uploads window under the app's name, where the user can follow it.

On a phone or tablet, newer releases of the OS first ask whether to upload a file of more than 100 MB at all, as it may need more memory than the browser allows there.

### Upload a file

`os.autonomi.upload(file, options)` takes exactly one of:

- `bytes`: an `ArrayBuffer`, moved to the OS (it is empty in the app afterwards);
- `file`: a `File` or `Blob`, which the OS uploads a part at a time, without a copy of the whole file in memory: the best way for a file the user chose. It is new: see below;
- `handle`: a file handle the app holds (from `pick.open`, a launch, a drop, `fs.create` or a folder's `fileHandle`), whose file the OS reads.

with `name` (the file's name, shown in the price dialog and the Uploads window) and `contentType` (a type such as `"text/plain"`, with no parameters; `application/octet-stream` when left out). It answers `{ address, size }`: the file's address, 64 lower-case hexadecimal characters, and its size. The network keeps no name or type with the file, only its bytes.

A file must have at least 3 bytes and at most 1 GB. An app uploads one file at a time, from all its windows (`busy`).

```js
const publish = async (note) => {
  const bytes = new TextEncoder().encode(note.text).buffer;
  const { address } = await os.autonomi.upload(
    { bytes, name: `${note.title}.txt`, contentType: "text/plain" },
    { requestId: `note-${note.id}-${Date.now()}`, onProgress: ({ phase }) => (status.textContent = phase) }
  );

  return address;
};
```

### Large files: `file`, and its fallback

`file` comes with newer releases of the OS. An OS from before it answers `bad-request` to an upload that sends one ("autonomi.upload needs either bytes or a handle"): the app then sends the same file as `bytes`.

```js
const uploadFile = async (file, options) => {
  const named = { name: file.name, contentType: file.type || undefined };

  try {
    return await os.autonomi.upload({ ...named, file }, options);
  } catch (error) {
    if (error.code !== "bad-request") throw error;

    return os.autonomi.upload({ ...named, bytes: await file.arrayBuffer() }, options);
  }
};
```

A `bad-request` for another reason (a bad name, too few bytes) fails the same way the second time, so the error still reaches the app.

### A file uploaded before

An upload by `handle` of a file of the OS that was uploaded before, as a public file and as it is now, answers at once with `{ address, size, known: true }`: no price is asked and nothing is paid.

### When an upload fails

| Code | Message, and what it means |
| --- | --- |
| `cancelled` | "Cancelled. Nothing was paid.": the user pressed Cancel or closed the dialog, the app's signal stopped it, or the window closed before Pay. The app cannot tell these apart. |
| `retained` | "It was paid for: Resume it in the Uploads window.": the payment went out, and the upload stopped before it finished. Tell the user to resume it there; it then ends as uploaded. |
| `failed` | Why, in words: "The wallet refused the payment.", "The wallet has too little ETH for the network's fee, so nothing was paid.", "No wallet was found in this browser, so nothing was paid.", "Connect a wallet to pay for the upload.", "Could not reach the Autonomi network.", "The upload failed: …". |
| `busy` | Another upload of the app's has not ended. |
| `too-large` | Over 1 GB. |
| `bad-request` | The request itself: a name that is not usable as a file name, a type with parameters, fewer than 3 bytes, or more than one of `bytes`, `file` and `handle`. |
| `denied` | The permission is off, or Connections are set to None. |

Once the user has pressed Pay, the upload cannot be stopped by the app, and it goes on when the window closes.

### Upload outcomes

The OS keeps how each of the app's uploads ended, under its `requestId`, for seven days (100 at most), until the app acknowledges it. So an upload that ends after its window has closed, or one the user resumed later, is not lost:

- the `launch` event brings those not acknowledged yet, as `uploads`, while the app has `autonomi.upload`;
- `os.autonomi.outcomes()` gives them at any time;
- `os.autonomi.ack(requestId)` forgets one, and answers `true` if it was kept.

Each outcome is `{ requestId, name, size, at, address }` for a file uploaded, or `{ requestId, name, size, at, failure: { code, message } }` for one that failed after it had started. A `retained` outcome becomes the uploaded one, under the same `requestId`, once the user resumes it. Refusals before an upload starts (a bad request, `busy`) are not kept.

```js
os.on("launch", async ({ uploads = [] }) => {
  for (const outcome of uploads) {
    const note = notes.find((n) => outcome.requestId.startsWith(`note-${n.id}-`));

    if (note && outcome.address) note.address = outcome.address;
    if (outcome.failure?.code !== "retained") await os.autonomi.ack(outcome.requestId);
  }
});
```

Give each upload a `requestId` that leads back to what it belongs to, and acknowledge an outcome once the app has recorded it (a `retained` one only once it has ended).

### Several files for one payment

`os.autonomi.uploadFiles(files, options)` uploads up to 100 files for one price and one payment, as the OS's own Add files to Autonomi window does. Each file is given as `upload` takes one: `bytes`, `file` or `handle`, with `name` and `contentType`. Each may also name a `requestId` of its own, and its outcome is kept under it, as one upload's is; the bootstrap makes one when it is left out. The `requestId` in `options` is the request's own, for its progress and its signal.

- The OS asks the price once, in its own dialog: "*App* wants to upload *N* files (*size*). Uploading costs about *N* ANT. The files become public files on Autonomi; they cannot be deleted." Nothing is paid before Pay.
- While they go up, the files show as one row in the OS's Uploads window, under the app's name.
- A file of the OS uploaded before, as it is now, is answered at once with `known: true`, and is left out of the price. A file paid for and waiting for Resume is never paid for twice: it answers `retained`.
- Each file has 3 bytes to 1 GB. Files sent as `bytes` or by `handle`, which the OS reads whole, add up to 1 GB at most. A `File` or `Blob` is read a part at a time.
- When the browser's storage cannot hold the prepared records of all the files at once, the OS uploads them in turns, and asks a price for each turn.

It answers `{ files }`, one result per file in the order given: `{ address, size, known? }`, or `{ failure: { code, message } }` with `cancelled`, `failed`, `retained`, or the code of a file that could not be read (`not-found`, `denied`). It rejects only when the request itself is refused: `bad-request` (the message names the file, as in `files[2]: …`), `too-large`, `busy` (another upload of the app's runs), `denied` or `unsupported`.

The progress is the request's: `preparing` with `file`, the place of the file being prepared, then `quoting`, `awaitingConfirmation`, `paying`, and `uploading` with `loaded` and `total` for all the files together.

```js
const uploadAlbum = async (songs) => {
  const { files } = await os.autonomi.uploadFiles(
    songs.map((song) => ({ file: song.file, name: song.file.name, contentType: song.file.type || undefined, requestId: `song-${song.id}` })),
    { onProgress: ({ phase }) => (status.textContent = phase) }
  );

  files.forEach((result, index) => {
    if ("address" in result) songs[index].address = result.address;
  });
};
```

An older OS has no `os.autonomi.uploadFiles`. Check `typeof os.autonomi.uploadFiles === "function"`, and otherwise upload the files one at a time.

## Pointers: lasting addresses

A pointer is an address that stays the same while what it leads to changes: the app saves a document, and later versions of it, behind one address it can share.

- `os.autonomi.pointer.create({ bytes, name, contentType }, options)` uploads the bytes and makes a new pointer to them. It answers `{ id, pointer, address }`: `id`, 32 hexadecimal characters to keep with the document; `pointer`, the lasting address to share; and `address`, this version's own file.
- `os.autonomi.pointer.update(id, { bytes, name, contentType }, options)` uploads a new version and moves the pointer of `id` to it (making it if it is not there yet), with the same answer.
- `os.autonomi.pointer.resolve(address, options)`, with `autonomi.read` only, answers `{ address }`: the file a pointer leads to now, free. One that is not a pointer answers `not-found` ("no pointer is on the Autonomi network at that address").

```js
const doc = { bytes: listBytes, name: "list.json", contentType: "application/json" };
const saved = await os.autonomi.pointer.create(doc);

localStorage.setItem("list", JSON.stringify({ id: saved.id, pointer: saved.pointer }));
```

What the user sees and pays: the first save in a page asks the wallet to sign a fixed message, which costs nothing (the first time in a browser it may ask twice); then one price dialog with the total of the upload and the pointer, and nothing is paid before Pay. A price that rises by more than a tenth before payment is asked again.

Who owns a pointer: a key the OS derives from the user's wallet, the app's id and the document's id. The same wallet can update it from any computer, and no other app can reach it.

Pointers take `bytes` only, save one version at a time per app (`busy`), send no progress, and keep no outcome: if the window closes, the app learns nothing more of that save.

> [!NOTE]
> A pointer save's messages name the file: a cancelled save of `cat.png` says "Saving cat.png was cancelled. Nothing was paid." An older OS says the OS snapshot's words instead ("Saving the OS snapshot was cancelled. Nothing was paid."), as the two share their saving code: to show the same words on every OS, show your own for `cancelled` and `failed`.

## Autonomi files (.ant) and links

- `os.request("autonomi.antFile", { address, name, size })`, with `autonomi.read`, answers the bytes of an Autonomi file (`.ant`) for a public file at that address, the small file the OS's own Save Autonomi file makes; nothing is asked of the network. Save it with `pick.save` or `download.save`.
- A link to `autonomi://<address>` (or `ant://`) that the user clicks opens the file in the OS's Autonomi Browser, with the `links` permission; so does `os.request("shell.open", { url: "autonomi://<address>" })` after a click. See [Links](/developers/apps/links-and-dialogs/#links).
