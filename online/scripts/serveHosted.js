const fs = require("fs");
const http = require("http");
const path = require("path");

const root = path.resolve(process.argv[2] || "out");
const port = Number(process.argv[3] || 3020);
const BASE = "/autonomi-os";
const TYPES = {
  ".bin": "application/octet-stream",
  ".css": "text/css",
  ".gif": "image/gif",
  ".html": "text/html; charset=utf-8",
  ".ico": "image/x-icon",
  ".jpeg": "image/jpeg",
  ".jpg": "image/jpeg",
  ".js": "text/javascript",
  ".json": "application/json",
  ".md": "text/markdown; charset=utf-8",
  ".mjs": "text/javascript",
  ".mp3": "audio/mpeg",
  ".mp4": "video/mp4",
  ".ogg": "audio/ogg",
  ".pdf": "application/pdf",
  ".png": "image/png",
  ".svg": "image/svg+xml",
  ".ttf": "font/ttf",
  ".txt": "text/plain; charset=utf-8",
  ".wasm": "application/wasm",
  ".wav": "audio/wav",
  ".webm": "video/webm",
  ".webp": "image/webp",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
  ".xml": "application/xml",
  ".zip": "application/zip",
};
const HEADERS = {
  "Cross-Origin-Embedder-Policy": "credentialless",
  "Cross-Origin-Opener-Policy": "same-origin",
  "X-Content-Type-Options": "nosniff",
};

const fileFor = (pathname) => {
  const relative = decodeURIComponent(pathname.slice(BASE.length)).replace(
    /^\/+/,
    ""
  );
  const target = path.resolve(root, relative);
  if (target !== root && !target.startsWith(`${root}${path.sep}`))
    return undefined;
  for (const candidate of [
    target,
    path.join(target, "index.html"),
    `${target}.html`,
  ]) {
    try {
      if (fs.statSync(candidate).isFile()) return candidate;
    } catch {
      // empty
    }
  }
  return undefined;
};

const send = (request, response, file, status = 200) => {
  const { size } = fs.statSync(file);
  const headers = {
    ...HEADERS,
    "Accept-Ranges": "bytes",
    "Content-Type":
      TYPES[path.extname(file).toLowerCase()] || "application/octet-stream",
  };
  const range = /^bytes=(\d*)-(\d*)$/.exec(request.headers.range || "");
  if (range && status === 200 && (range[1] || range[2])) {
    const start = range[1]
      ? Number(range[1])
      : Math.max(0, size - Number(range[2]));
    const end =
      range[1] && range[2] ? Math.min(Number(range[2]), size - 1) : size - 1;
    if (start >= size || start > end) {
      response
        .writeHead(416, { ...headers, "Content-Range": `bytes */${size}` })
        .end();
      return;
    }
    response.writeHead(206, {
      ...headers,
      "Content-Length": end - start + 1,
      "Content-Range": `bytes ${start}-${end}/${size}`,
    });
    if (request.method === "HEAD") response.end();
    else fs.createReadStream(file, { end, start }).pipe(response);
    return;
  }
  response.writeHead(status, { ...headers, "Content-Length": size });
  if (request.method === "HEAD") response.end();
  else fs.createReadStream(file).pipe(response);
};

http
  .createServer((request, response) => {
    const { pathname } = new URL(request.url, "http://localhost");
    if (pathname === BASE) {
      response.writeHead(308, { Location: `${BASE}/` }).end();
      return;
    }
    const file = pathname.startsWith(`${BASE}/`)
      ? fileFor(pathname)
      : undefined;
    if (file) {
      send(request, response, file);
      return;
    }
    const notFound = path.join(root, "404.html");
    if (fs.existsSync(notFound)) send(request, response, notFound, 404);
    else response.writeHead(404, HEADERS).end("Not found");
  })
  .listen(port, "127.0.0.1", () =>
    console.log(`The hosted build at http://127.0.0.1:${port}${BASE}/`)
  );
