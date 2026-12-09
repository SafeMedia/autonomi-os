const { existsSync, readFileSync, statSync, writeFileSync } = require("fs");
const { join } = require("path");

const ROOT = join(__dirname, "..");
const RATE = 44100;
const AMPLITUDE = 0.25;
const ATTACK_SECONDS = 0.01;
const RELEASE_SECONDS = 0.02;

const SOUNDS = [
  {
    description:
      "a soft C major chord (C5, E5, G5, each 20 ms after the one before), 1 s",
    name: "chord.wav",
    notes: [
      [523.25, 0, 0.9],
      [659.25, 0.02, 0.9],
      [783.99, 0.04, 0.9],
    ],
    path: "apps/jspaint/audio/chord.wav",
    seconds: 1,
  },
];

const renderNotes = (notes, seconds) => {
  const samples = new Float64Array(Math.round(RATE * seconds));

  for (const [frequency, start, length] of notes) {
    const from = Math.round(start * RATE);
    const count = Math.round(length * RATE);

    for (let i = 0; i < count && from + i < samples.length; i += 1) {
      const t = i / RATE;
      const attack = Math.min(1, t / ATTACK_SECONDS);
      const decay = Math.exp((-4 * t) / length);
      const release = Math.min(1, (length - t) / RELEASE_SECONDS);

      samples[from + i] +=
        Math.sin(2 * Math.PI * frequency * t) *
        AMPLITUDE *
        attack *
        decay *
        release;
    }
  }

  return samples;
};

const wavBytes = (samples) => {
  const data = Buffer.alloc(samples.length * 2);

  samples.forEach((sample, index) =>
    data.writeInt16LE(
      Math.round(Math.max(-1, Math.min(1, sample)) * 32767),
      index * 2
    )
  );

  const header = Buffer.alloc(44);

  header.write("RIFF", 0, "ascii");
  header.writeUInt32LE(36 + data.length, 4);
  header.write("WAVE", 8, "ascii");
  header.write("fmt ", 12, "ascii");
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(1, 22);
  header.writeUInt32LE(RATE, 24);
  header.writeUInt32LE(RATE * 2, 28);
  header.writeUInt16LE(2, 32);
  header.writeUInt16LE(16, 34);
  header.write("data", 36, "ascii");
  header.writeUInt32LE(data.length, 40);

  return Buffer.concat([header, data]);
};

const soundBytes = ({ notes, seconds }) =>
  wavBytes(renderNotes(notes, seconds));

/**
 * @param {{ outDir?: string, root?: string }} [options]
 * @returns {{ bytes: Buffer, file: string }[]}
 */
const generateSounds = ({ outDir, root = ROOT } = {}) =>
  SOUNDS.map((sound) => {
    const file = outDir ? join(outDir, sound.name) : join(root, sound.path);
    const bytes = soundBytes(sound);

    writeFileSync(file, bytes);

    return { bytes, file };
  });

const staleSounds = (root = ROOT) =>
  SOUNDS.filter(({ path, ...sound }) => {
    const file = join(root, path);

    return (
      !existsSync(file) ||
      !readFileSync(file).equals(soundBytes({ path, ...sound }))
    );
  });

module.exports = {
  RATE,
  SOUNDS,
  generateSounds,
  renderNotes,
  soundBytes,
  staleSounds,
  wavBytes,
};

if (require.main === module) {
  const args = process.argv.slice(2);

  try {
    if (args.length === 1 && args[0] === "--check") {
      const stale = staleSounds();

      for (const { path } of stale) {
        console.error(`[sounds] ${path} differs from what this script makes`);
      }
      if (stale.length === 0) console.info("[sounds] every file is current");
      process.exitCode = stale.length === 0 ? 0 : 1;
    } else if (
      args.length === 0 ||
      (args.length === 2 && args[0] === "--out")
    ) {
      const outDir = args[1];

      if (
        outDir !== undefined &&
        !(existsSync(outDir) && statSync(outDir).isDirectory())
      ) {
        throw new Error("--out must name an existing folder");
      }
      for (const { bytes, file } of generateSounds({ outDir })) {
        console.info(`[sounds] wrote ${file} (${bytes.length} bytes)`);
      }
    } else {
      throw new Error(
        "usage: node scripts/generateSounds.js [--out <folder> | --check]"
      );
    }
  } catch (error) {
    console.error(`[sounds] ${error.message}`);
    process.exitCode = 1;
  }
}
