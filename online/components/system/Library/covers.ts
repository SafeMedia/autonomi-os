
export const bytesToBase64 = (bytes: Uint8Array): string => {
  let text = "";

  for (const byte of bytes) text += String.fromCodePoint(byte);

  return btoa(text);
};

export const bitmapDataUrl = (
  width: number,
  height: number,
  rgb: Uint8Array
): string => {
  const rowBytes = Math.ceil((width * 3) / 4) * 4;
  const pixelBytes = rowBytes * height;
  const file = new Uint8Array(54 + pixelBytes);
  const view = new DataView(file.buffer);

  file[0] = 0x42;
  file[1] = 0x4d;
  view.setUint32(2, file.length, true);
  view.setUint32(10, 54, true);
  view.setUint32(14, 40, true);
  view.setInt32(18, width, true);
  view.setInt32(22, height, true);
  view.setUint16(26, 1, true);
  view.setUint16(28, 24, true);
  view.setUint32(34, pixelBytes, true);

  for (let y = 0; y < height; y += 1) {
    const row = 54 + (height - 1 - y) * rowBytes;

    for (let x = 0; x < width; x += 1) {
      const at = (y * width + x) * 3;

      file[row + x * 3] = rgb[at + 2];
      file[row + x * 3 + 1] = rgb[at + 1];
      file[row + x * 3 + 2] = rgb[at];
    }
  }

  return `data:image/bmp;base64,${bytesToBase64(file)}`;
};

export const tileColors = (title: string): [string, string] => {
  let hash = 0;

  for (const character of title) {
    hash = (hash * 31 + (character.codePointAt(0) ?? 0)) % 360;
  }

  return [`hsl(${hash} 70% 42%)`, `hsl(${(hash + 40) % 360} 75% 28%)`];
};
