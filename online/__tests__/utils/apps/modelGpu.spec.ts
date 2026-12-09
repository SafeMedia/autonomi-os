import {
  gpuShortfalls,
  otherBrowserMayHelp,
  shortfallText,
  webLlmShortfall,
} from "utils/apps/modelGpu";


const SAFARI =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Safari/605.1.15";
const CHROME =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/142.0.0.0 Safari/537.36";

describe("the graphics limits a model needs", () => {
  it("are short where the adapter offers less, and not where it says nothing", () => {
    expect(
      gpuShortfalls({
        maxBufferSize: 4 * 1024 ** 3,
        maxComputeWorkgroupStorageSize: 16 * 1024,
        maxStorageBuffersPerShaderStage: 9,
      })
    ).toStrictEqual([
      {
        has: 16 * 1024,
        limit: "maxComputeWorkgroupStorageSize",
        needs: 32 * 1024,
      },
      { has: 9, limit: "maxStorageBuffersPerShaderStage", needs: 10 },
    ]);
    expect(
      gpuShortfalls({ maxStorageBuffersPerShaderStage: 10 })
    ).toStrictEqual([]);
    expect(gpuShortfalls(undefined)).toStrictEqual([]);
  });

  it("say what the graphics allow and what the model needs", () => {
    expect(
      shortfallText({
        has: 9,
        limit: "maxStorageBuffersPerShaderStage",
        needs: 10,
      })
    ).toBe("allow 9 storage buffers per shader, and the model needs 10");
    expect(
      shortfallText({
        has: 64 * 1024 ** 2,
        limit: "maxStorageBufferBindingSize",
        needs: 128 * 1024 ** 2,
      })
    ).toBe("allow storage buffers of 64 MB, and the model needs 128 MB");
  });

  it("are read back from web-llm's refusal, its sizes in MB", () => {
    expect(
      webLlmShortfall(
        "Cannot initialize runtime because of requested maxStorageBuffersPerShaderStage exceeds limit. requested=10, limit=9. "
      )
    ).toStrictEqual({
      has: 9,
      limit: "maxStorageBuffersPerShaderStage",
      needs: 10,
    });
    expect(
      webLlmShortfall(
        "Cannot initialize runtime because of requested maxBufferSize exceeds limit. requested=256MB, limit=128MB. Consider upgrading your browser."
      )
    ).toStrictEqual({
      has: 128 * 1024 ** 2,
      limit: "maxBufferSize",
      needs: 256 * 1024 ** 2,
    });
    expect(webLlmShortfall("Device was lost")).toBeUndefined();
    expect(
      webLlmShortfall(
        "requested maxTextureDimension2D exceeds limit. requested=9, limit=8"
      )
    ).toBeUndefined();
  });

  it("send a computer's other browsers to Chrome or Edge, not Chrome's nor a phone's", () => {
    expect(otherBrowserMayHelp(SAFARI)).toBe(true);
    expect(otherBrowserMayHelp(CHROME)).toBe(false);
    expect(otherBrowserMayHelp(`${CHROME} Edg/142.0.0.0`)).toBe(false);
    expect(
      otherBrowserMayHelp(
        "Mozilla/5.0 (iPhone; CPU iPhone OS 26_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Mobile/15E148 Safari/604.1"
      )
    ).toBe(false);
  });
});
