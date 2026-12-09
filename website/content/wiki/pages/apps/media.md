---
title: Video and sound
description: An app cannot stream from the Autonomi network itself, so the OS plays a video or a song for it, in an element of its own placed over the app's frame, and the app controls it.
---

## Why the OS plays it

An app's frame cannot stream a file from the network, and downloading a large video whole is slow and heavy. With `autonomi.read`, `os.media.open(address)` has the OS open the file as its own Video Player does: streamed where the page can stream, otherwise downloaded whole, up to 256 MB. The OS shows it in a video element of its own, with the browser's controls, over the app's frame, where the app places it, and plays it as the app asks.

```js
const stage = document.querySelector("#stage");
const media = await os.media.open(address, { onProgress: ({ phase }) => (status.textContent = phase) });
const place = () => media.place(stage.getBoundingClientRect());

place();
new ResizeObserver(place).observe(stage);
window.addEventListener("scroll", place, { passive: true });
media.on(({ name, state }) => {
  if (name === "timeupdate") clock.textContent = `${Math.floor(state.currentTime)} s`;
  if (name === "ended") status.textContent = "The end.";
});
await media.play();
```

## Opening a file

`os.media.open(address, options)` takes the `options` of every network request (`onProgress`, `signal`, `requestId`: see [Progress and canceling](/developers/apps/autonomi-network/#progress-and-canceling)) and answers a media object:

| Property | What it is |
| --- | --- |
| `id` | The file's id in this window. |
| `kind` | `"audio"` or `"video"`. |
| `mime` | The type the browser plays it as. |
| `size` | The file's size in bytes. |
| `streamed` | `true`: it plays part by part from the network and can seek anywhere. `false`: the whole file was downloaded into the OS's page. |

An app may have two files open for playing at a time (`busy`). The OS plays MP4 (and M4V, MOV, 3GP), WebM and Matroska, and Ogg video; AAC, FLAC, M4A, MP3, Ogg and Opus, and WAV sound.

> [!UNCLEAR]
> AVI, WMV, FLV, MPEG and MPEG-TS files are recognized but downloaded whole, and the OS's element may not be able to play them: its own decoder for those formats is not used for apps.

## Placing it

`media.place(rect)` puts the element at `{ x, y, width, height }`, in CSS pixels from the frame's top left corner, as `getBoundingClientRect()` gives them; `media.place(null)` hides it. The OS does not follow the app's layout: place the element again whenever the box it fills moves or changes size. Nothing of the app's page shows over the element, and it takes clicks only while the window is in front.

## Playing it

| Method | What it does |
| --- | --- |
| `play()` | Answers `{ playing }` once it plays, `false` when the browser wants a click first (below). Your other requests, a `pause()` among them, are answered meanwhile. |
| `pause()` | Pauses it. |
| `seek(time)` | Goes to `time`, in seconds. |
| `set({ volume, muted, rate })` | `volume` from 0 to 1, `muted` true or false, `rate` from 0.25 to 4. |
| `state()` | The element's state (below). |
| `frame({ maxWidth })` | A JPEG of the frame it shows: `{ bytes, contentType, width, height }`. `failed` for sound. |
| `fullscreen(on)` | The element full screen (`true`), back (`false`), or the other way (left out), with the `fullscreen` permission, after a click. Answers `{ fullscreen }`. |
| `on(handler)` | Calls `handler({ id, name, state })` for each of the element's events, and returns the function that stops it. |
| `close()` | Closes the file. Closing the window closes every one. |

The state is `{ currentTime, duration, paused, ended, buffered, volume, muted, rate, videoWidth, videoHeight, fullscreen, error? }`: `duration` is `NaN` until it is known and `Infinity` for a file with no end; `buffered` is the end, in seconds, of what is buffered around the current time; `error` is the browser's `{ code, message }` once an `error` event has come.

Browsers start sound only after a click on the page, and a click in your app does not count as one on the OS's page in every browser. So when `play()` answers `false`, the OS shows a Play button of its own over your app's window, and a click on it starts the element; you hear `play` and `playing` as usual. The OS does the same when you turn the sound on (`set({ muted: false })`) and the browser pauses the element for it. The element's own controls start it too.

The events are the browser's own: `durationchange`, `ended`, `error`, `fullscreenchange`, `loadeddata`, `loadedmetadata`, `pause`, `play`, `playing`, `ratechange`, `seeked`, `timeupdate`, `volumechange` and `waiting`. They also arrive as `media.event` events through `os.on`.

## When it fails

| Code | Why |
| --- | --- |
| `failed` | "The file at that address is not a video or sound file", or a file the browser cannot play. |
| `too-large` | The page cannot stream, and the file is over the 256 MB it downloads whole. `error.size` has the size. |
| `unsupported` | The OS cannot play files for apps on this page. |
| `busy` | Two files are open for playing already. |
| `invalid`, `not-found`, `unreachable`, `cancelled`, `denied` | As for [a read](/developers/apps/autonomi-network/#when-a-read-fails). |

A media method with an `id` that is not open in the window answers `not-found` ("no file with that id is open in this window").
