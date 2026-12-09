
export const Role = {
  Delta7: 14,
  Dna01: 3,
  Dna02: 4,
  Dng11: 7,
  Dnp09: 6,
  Epg: 12,
  Escw: 8,
  Gf: 2,
  Hdb: 25,
  Kc: 18,
  Lc10a: 16,
  Lc11: 17,
  Lc16: 11,
  Lc4: 0,
  Lc6: 10,
  Lplc2: 1,
  Mbaux: 22,
  Mbon: 19,
  Mdn: 5,
  Other: 9,
  Pam: 21,
  Peg: 15,
  Pen: 13,
  Pfn: 24,
  Pn: 23,
  Ppl1: 20,
} as const;

export type Role = (typeof Role)[keyof typeof Role];

export const Side = {
  Center: 2,
  Left: 0,
  Right: 1,
} as const;

export type Side = (typeof Side)[keyof typeof Side];

type Neuron = {
  angle?: number;
  cellType: string;
  role: Role;
  side: Side;
};

export type Circuit = {
  edgeCount: number;
  edgePost: Uint16Array;
  edgePre: Uint16Array;
  edgeSyn: Int16Array;
  neurons: Neuron[];
};

const MAGIC = 0x464c5943;
const HEADER_BYTES = 12;
const NEURON_BYTES = [0, 5];
const EDGE_BYTES = 6;
const NO_ANGLE = 0x7fff;

const CLASS_NAMES = ["other", "sensory", "ascending"];

export const isLooming = (role: Role): boolean =>
  role === Role.Lc4 || role === Role.Lplc2;

export const isCompass = (role: Role): boolean =>
  role === Role.Epg ||
  role === Role.Pen ||
  role === Role.Delta7 ||
  role === Role.Peg;

export const decodeCircuit = (buffer: ArrayBuffer): Circuit => {
  const view = new DataView(buffer);

  if (view.getUint32(0, false) !== MAGIC) {
    throw new Error("desktop-fly: bad circuit magic");
  }

  const version = view.getUint8(4);
  const stride = NEURON_BYTES[version];

  if (!stride) {
    throw new Error(`desktop-fly: unsupported circuit format ${version}`);
  }

  const neuronCount = view.getUint16(6, true);
  const edgeCount = view.getUint32(8, true);
  const neurons: Neuron[] = [];
  let offset = HEADER_BYTES;

  for (let i = 0; i < neuronCount; i += 1) {
    const role = view.getUint8(offset) as Role;
    const side = view.getUint8(offset + 1) as Side;
    const cellClass = view.getUint8(offset + 2);
    const rawAngle = view.getInt16(offset + 3, true);

    neurons.push({
      ...(rawAngle === NO_ANGLE ? {} : { angle: rawAngle / 10_000 }),
      cellType: CLASS_NAMES[cellClass] ?? "other",
      role,
      side,
    });
    offset += stride;
  }

  const aligned =
    offset % 2 === 0
      ? buffer
      : buffer.slice(offset, offset + edgeCount * EDGE_BYTES);
  const base = aligned === buffer ? offset : 0;
  const words = new Uint16Array(aligned, base, edgeCount * 3);
  const signed = new Int16Array(aligned, base, edgeCount * 3);
  const edgePre = new Uint16Array(edgeCount);
  const edgePost = new Uint16Array(edgeCount);
  const edgeSyn = new Int16Array(edgeCount);

  for (let i = 0, k = 0; i < edgeCount; i += 1, k += 3) {
    edgePre[i] = words[k];
    edgePost[i] = words[k + 1];
    edgeSyn[i] = signed[k + 2];
  }

  return { edgeCount, edgePost, edgePre, edgeSyn, neurons };
};
