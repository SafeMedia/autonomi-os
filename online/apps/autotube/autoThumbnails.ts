import { loadPictures } from "apps/autotube/pictures";
import { cachedPicture } from "apps/autotube/thumbnailCache";


export const PICTURES_AT_A_TIME = 1;
export const PICTURE_TRIES = 2;

const NOTHING = (): void => {
  // empty
};

export type PictureLoaderOptions = {
  isSetAside: (address: string) => boolean;
  onSetAside: (address: string) => void;
};

export class PictureLoader {
  private readonly asks: string[] = [];

  private readonly options: PictureLoaderOptions;

  private readonly running = new Map<string, AbortController>();

  private readonly tries = new Map<string, number>();

  private readonly wanted = new Map<string, number>();

  public constructor(options: PictureLoaderOptions) {
    this.options = options;
  }

  public want(address: string): () => void {
    if (this.given(address)) return NOTHING;

    this.wanted.set(address, (this.wanted.get(address) ?? 0) + 1);
    if (!this.asks.includes(address) && !this.running.has(address)) {
      this.asks.push(address);
    }
    this.pump();

    let withdrawn = false;

    return () => {
      if (withdrawn) return;

      withdrawn = true;

      const left = (this.wanted.get(address) ?? 1) - 1;

      if (left > 0) {
        this.wanted.set(address, left);
        return;
      }

      this.wanted.delete(address);

      const at = this.asks.indexOf(address);

      if (at !== -1) this.asks.splice(at, 1);
    };
  }

  public stop(): void {
    this.running.forEach((controller) => controller.abort());
  }

  private given(address: string): boolean {
    return (
      (this.tries.get(address) ?? 0) >= PICTURE_TRIES ||
      this.options.isSetAside(address)
    );
  }

  private async load(
    address: string,
    controller: AbortController
  ): Promise<void> {
    if (cachedPicture(address) !== undefined || controller.signal.aborted) {
      return;
    }

    const tried = (this.tries.get(address) ?? 0) + 1;

    this.tries.set(address, tried);

    const { failed } = await loadPictures([address], {
      signal: controller.signal,
    });

    if (failed === 0 || controller.signal.aborted) return;

    if (tried >= PICTURE_TRIES) {
      this.options.onSetAside(address);
    } else if (this.wanted.has(address) && !this.asks.includes(address)) {
      this.asks.push(address);
    }
  }

  private pump(): void {
    while (this.running.size < PICTURES_AT_A_TIME && this.asks.length > 0) {
      const address = this.asks.shift() as string;

      if (!this.given(address)) {
        const controller = new AbortController();

        this.running.set(address, controller);
        this.load(address, controller)
          .catch(() => {
            // empty
          })
          .finally(() => {
            this.running.delete(address);
            this.pump();
          });
      }
    }
  }
}
