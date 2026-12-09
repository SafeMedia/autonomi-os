import { type Fingerprint } from "components/apps/AutoScan/functions";


export type ScanRequest = { bytes: ArrayBuffer; id: number };

export type ScanReply =
  | { id: number; problem: string }
  | (Omit<Fingerprint, "sha256"> & { id: number });

type Waiting = {
  reject: (error: Error) => void;
  resolve: (reply: Omit<Fingerprint, "sha256">) => void;
};

const CLOSED_TEXT = "The scan was stopped.";

const hexOf = (buffer: ArrayBuffer): string =>
  Array.from(new Uint8Array(buffer), (byte) =>
    byte.toString(16).padStart(2, "0")
  ).join("");

const ownBuffer = (bytes: Uint8Array): ArrayBuffer =>
  bytes.byteOffset === 0 &&
  bytes.byteLength === bytes.buffer.byteLength &&
  bytes.buffer instanceof ArrayBuffer
    ? bytes.buffer
    : new Uint8Array(bytes).buffer;

export class Fingerprinter {
  private next = 0;

  private readonly waiting = new Map<number, Waiting>();

  private worker?: Worker;

  public async run(bytes: Uint8Array): Promise<Fingerprint> {
    const buffer = ownBuffer(bytes);
    const sha256 = hexOf(await crypto.subtle.digest("SHA-256", buffer));
    const worker = this.workerNow();
    this.next += 1;

    const id = this.next;
    const reply = new Promise<Omit<Fingerprint, "sha256">>(
      (resolve, reject) => {
        this.waiting.set(id, { reject, resolve });
      }
    );

    worker.postMessage({ bytes: buffer, id } satisfies ScanRequest, [buffer]);

    return { ...(await reply), sha256 };
  }

  public close(): void {
    this.worker?.terminate();
    this.worker = undefined;
    this.waiting.forEach(({ reject }) => reject(new Error(CLOSED_TEXT)));
    this.waiting.clear();
  }

  private workerNow(): Worker {
    if (this.worker) return this.worker;

    const worker = new Worker(
      new URL("components/apps/AutoScan/scan.worker", import.meta.url),
      { name: "AutoScan" }
    );

    worker.addEventListener("message", ({ data }: MessageEvent<ScanReply>) => {
      const waiting = this.waiting.get(data.id);

      if (!waiting) return;

      this.waiting.delete(data.id);

      if ("problem" in data) waiting.reject(new Error(data.problem));
      else {
        const { id: _id, ...fingerprint } = data;

        waiting.resolve(fingerprint);
      }
    });
    worker.addEventListener("error", (event) => {
      event.preventDefault();
      this.waiting.forEach(({ reject }) =>
        reject(new Error(event.message || "The scan's worker stopped."))
      );
      this.waiting.clear();
      this.worker?.terminate();
      this.worker = undefined;
    });
    this.worker = worker;

    return worker;
  }
}
