import {
  backgroundSlot,
  resetBackgroundSlot,
} from "apps/autotube/backgroundSlot";


const settle = async (): Promise<void> => {
  for (let round = 0; round < 5; round += 1) {
    // eslint-disable-next-line no-await-in-loop
    await Promise.resolve();
  }
};

describe("the slot of what AutoTube downloads by itself", () => {
  beforeEach(() => {
    resetBackgroundSlot();
  });

  it("is had by one at a time: the next waits until it is given back", async () => {
    const order: string[] = [];
    const release = await backgroundSlot("picture");

    backgroundSlot("picture").then(() => order.push("second"));
    await settle();
    order.push("released");
    release();
    await settle();

    expect(order).toStrictEqual(["released", "second"]);
  });

  it("goes to a picture waiting before a frame waiting longer", async () => {
    const order: string[] = [];
    const release = await backgroundSlot("frame");

    const frame = backgroundSlot("frame");
    const picture = backgroundSlot("picture");

    frame.then(() => order.push("frame"));
    picture.then(() => order.push("picture"));
    release();
    await settle();
    (await picture)();
    await settle();

    expect(order).toStrictEqual(["picture", "frame"]);
  });

  it("lets a wait be given up: it rejects, and leaves its place to the next", async () => {
    const controller = new AbortController();
    const release = await backgroundSlot("picture");
    const given = backgroundSlot("picture", controller.signal);
    let next = false;

    backgroundSlot("frame").then(() => {
      next = true;
    });
    controller.abort(new Error("Stopped"));

    await expect(given).rejects.toThrow("Stopped");

    release();
    await settle();

    expect(next).toBe(true);
  });

  it("is given back once however often its release is called", async () => {
    const release = await backgroundSlot("picture");
    const second = jest.fn();
    const third = jest.fn();

    backgroundSlot("picture").then(second);
    backgroundSlot("picture").then(third);
    release();
    release();
    await settle();

    expect([second.mock.calls.length, third.mock.calls.length]).toStrictEqual([
      1, 0,
    ]);
  });
});
