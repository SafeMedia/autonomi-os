import { browserBridgeUi } from "utils/apps/bridgeHost";


describe("the OS page's own actions for an app's bridge", () => {
  const heard: string[] = [];
  const listeners: [EventTarget, EventListener, boolean][] = [];
  const hear = (target: EventTarget, where: string): void => {
    const listener: EventListener = () => heard.push(where);

    [true, false].forEach((capture) => {
      target.addEventListener("click", listener, capture);
      listeners.push([target, listener, capture]);
    });
  };

  beforeEach(() => {
    heard.length = 0;
    jest.useFakeTimers();
    Object.assign(URL, {
      createObjectURL: jest.fn(() => "blob:null/1"),
      revokeObjectURL: jest.fn(),
    });
    hear(window, "window");
    hear(document, "document");
    hear(document.body, "body");
  });

  afterEach(() => {
    listeners
      .splice(0)
      .forEach(([target, listener, capture]) =>
        target.removeEventListener("click", listener, capture)
      );
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  it("saves a download through an anchor outside the page, whose click reaches no listener of the OS page", () => {
    const clicked: { connected: boolean; download: string; href: string }[] =
      [];
    const record = (event: Event): void => {
      const link = event.currentTarget as HTMLAnchorElement;

      clicked.push({
        connected: link.isConnected,
        download: link.download,
        href: link.href,
      });
      event.preventDefault();
    };
    const { click } = HTMLAnchorElement.prototype;

    jest
      .spyOn(HTMLAnchorElement.prototype, "click")
      .mockImplementation(function clickAnchor(this: HTMLAnchorElement) {
        this.addEventListener("click", record, { once: true });
        click.call(this);
      });

    browserBridgeUi().saveFile("clip.mp4", new Blob(["clip"]));
    jest.runOnlyPendingTimers();

    expect(clicked).toStrictEqual([
      { connected: false, download: "clip.mp4", href: "blob:null/1" },
    ]);
    expect(heard).toStrictEqual([]);
    expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:null/1");
  });
});
