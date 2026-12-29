import { afterEach, beforeEach, describe, expect, it } from "bun:test";
import { createCameraClients } from "../../src/actions/camera-clients";
import type { PresetFailure } from "../../src/actions/camera-presets";
import { createSavePresetKeys } from "../../src/actions/save-preset-keys";
import { createPtzOpticsClient } from "../../src/devices/ptzoptics";
import { recordCameraKey } from "../fakes/camera-key";
import { startPtzOpticsServer } from "../fakes/ptzoptics-server";

const device = "Camera 1";
const settings = { device, preset: 5 };

function savePacket(preset: number): Buffer {
  return Buffer.from([0x81, 0x01, 0x04, 0x3f, 0x01, preset, 0xff]);
}

describe("createSavePresetKeys", () => {
  let camera: Awaited<ReturnType<typeof startPtzOpticsServer>>;
  let failures: PresetFailure[];
  let keys: ReturnType<typeof createSavePresetKeys>;

  beforeEach(async () => {
    camera = await startPtzOpticsServer();
    failures = [];
    const cameras = createCameraClients(createPtzOpticsClient);
    keys = createSavePresetKeys({
      cameras,
      reportFailure: (failure) => failures.push(failure),
      holdLimitMs: 50,
    });
    cameras.setProfiles([
      {
        kind: "ptzoptics",
        name: device,
        host: "127.0.0.1",
        port: camera.tcpPort,
        protocol: "visca-tcp",
      },
    ]);
  });

  afterEach(async () => {
    await camera.stop();
  });

  function packets() {
    return camera.log().map((entry) => "raw" in entry && entry.raw);
  }

  async function holdOtherKey(preset: number): Promise<void> {
    const other = recordCameraKey();
    keys.press("other", other.port, { device, preset });
    await other.firstMark;
    keys.release("other", other.port);
    expect(other.marks()).toEqual(["ok"]);
  }

  it("saves the preset at the limit while the key is down", async () => {
    const key = recordCameraKey();
    keys.press("key", key.port, settings);
    await key.firstMark;

    expect(packets()).toEqual([savePacket(5)]);
    expect(camera.state().presets).toEqual(new Map([[5, { pan: 0, tilt: 0, zoom: 0 }]]));
    expect(key.marks()).toEqual(["ok"]);
    expect(failures).toEqual([]);
  });

  it("saves one time in a hold that continues after the limit", async () => {
    const key = recordCameraKey();
    keys.press("key", key.port, settings);
    await key.firstMark;
    await holdOtherKey(6);
    await holdOtherKey(7);
    keys.release("key", key.port);
    await holdOtherKey(8);

    expect(packets()).toEqual([5, 6, 7, 8].map(savePacket));
    expect(key.marks()).toEqual(["ok"]);
  });

  it("saves nothing and shows the alert on a release before the limit", async () => {
    const key = recordCameraKey();
    keys.press("key", key.port, settings);
    keys.release("key", key.port);
    expect(key.marks()).toEqual(["alert"]);
    await holdOtherKey(6);

    expect(packets()).toEqual([savePacket(6)]);
    expect(key.marks()).toEqual(["alert"]);
    expect(failures).toEqual([{ command: "savePreset", error: { kind: "released-early" } }]);
  });

  it("cancels the hold of a key that disappears", async () => {
    const key = recordCameraKey();
    keys.press("key", key.port, settings);
    keys.hide("key");
    keys.release("key", key.port);
    await holdOtherKey(6);

    expect(packets()).toEqual([savePacket(6)]);
    expect(key.marks()).toEqual([]);
  });

  it("shows the alert at the limit with invalid settings", async () => {
    const key = recordCameraKey();
    keys.press("key", key.port, { device, preset: 90 });
    await key.firstMark;

    expect(key.marks()).toEqual(["alert"]);
    expect(failures.map(({ error }) => error.kind)).toEqual(["invalid-settings"]);
    expect(packets()).toEqual([]);
  });
});
