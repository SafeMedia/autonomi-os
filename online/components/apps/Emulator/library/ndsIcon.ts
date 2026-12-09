import { bitmapDataUrl } from "components/system/Library/covers";


const NDS_BANNER_OFFSET_AT = 0x68;
const NDS_ICON_AT = 0x20;
const NDS_PALETTE_AT = 0x220;
const NDS_ICON_SIZE = 32;

export const ndsIcon = (bytes: Uint8Array): string | undefined => {
  if (bytes.length < NDS_BANNER_OFFSET_AT + 4) return undefined;

  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const banner = view.getUint32(NDS_BANNER_OFFSET_AT, true);

  if (banner === 0 || banner + NDS_PALETTE_AT + 32 > bytes.length) {
    return undefined;
  }

  const palette: number[][] = [];

  for (let index = 0; index < 16; index += 1) {
    const color = view.getUint16(banner + NDS_PALETTE_AT + index * 2, true);

    palette.push([
      ((color % 32) * 255) / 31,
      ((Math.floor(color / 32) % 32) * 255) / 31,
      ((Math.floor(color / 1024) % 32) * 255) / 31,
    ]);
  }

  const rgb = new Uint8Array(NDS_ICON_SIZE * NDS_ICON_SIZE * 3);

  for (let tile = 0; tile < 16; tile += 1) {
    const tileX = (tile % 4) * 8;
    const tileY = Math.floor(tile / 4) * 8;

    for (let pixel = 0; pixel < 64; pixel += 1) {
      const byte =
        bytes[banner + NDS_ICON_AT + tile * 32 + Math.floor(pixel / 2)];
      const index = pixel % 2 === 0 ? byte % 16 : Math.floor(byte / 16);
      const x = tileX + (pixel % 8);
      const y = tileY + Math.floor(pixel / 8);
      const at = (y * NDS_ICON_SIZE + x) * 3;
      const [r, g, b] = index === 0 ? [24, 24, 32] : palette[index];

      rgb[at] = Math.round(r);
      rgb[at + 1] = Math.round(g);
      rgb[at + 2] = Math.round(b);
    }
  }

  return bitmapDataUrl(NDS_ICON_SIZE, NDS_ICON_SIZE, rgb);
};
