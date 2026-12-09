import { createHash } from "crypto";


export type ServedCatalog = {
  app: string;
  autonomi?: string;
  id: string;
  kind: string;
  sha256?: string;
  text: string;
  title: string;
};

const served = new Map<string, string>();

export const serveCatalogs = (catalogs: readonly ServedCatalog[]): void => {
  served.clear();
  served.set(
    "/catalogs/index.json",
    JSON.stringify({
      catalogs: catalogs.map(
        ({ app, autonomi, id, kind, sha256, text, title }) => ({
          app,
          ...(autonomi && { autonomi }),
          id,
          kind,
          path: `${app}/${id}.json`,
          sha256:
            sha256 ??
            createHash("sha256").update(Buffer.from(text)).digest("hex"),
          size: Buffer.byteLength(text),
          title,
        })
      ),
      version: 1,
    })
  );
  catalogs.forEach(({ app, id, text }) =>
    served.set(`/catalogs/${app}/${id}.json`, text)
  );
};

export const servedFetch = jest.fn(
  (url: string, _init?: RequestInit): Promise<Response> => {
    const text = served.get(url);

    return Promise.resolve(
      (text === undefined
        ? { ok: false, status: 404 }
        : {
            arrayBuffer: () =>
              Promise.resolve(Uint8Array.from(Buffer.from(text)).buffer),
            ok: true,
            status: 200,
          }) as unknown as Response
    );
  }
);

export const installServedFetch = (): (() => void) => {
  Object.assign(globalThis, { fetch: servedFetch });

  return () => {
    delete (globalThis as { fetch?: unknown }).fetch;
  };
};
