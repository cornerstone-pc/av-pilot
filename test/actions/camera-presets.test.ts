import { afterEach, beforeEach, describe, expect, it } from "bun:test";
import { once } from "node:events";
import { createServer, type AddressInfo } from "node:net";
import { createCameraClients, type CameraProfile } from "../../src/actions/camera-clients";
import { createCameraPresets, type PresetFailure } from "../../src/actions/camera-presets";
import { createPtzOpticsClient } from "../../src/devices/ptzoptics";
import { recordCameraKey } from "../fakes/camera-key";
import { startPtzOpticsServer } from "../fakes/ptzoptics-server";

const host = "127.0.0.1";
const recallPacket = Buffer.from("8101043f0205ff", "hex");
const settings = { device: "Camera 1", preset: 5 };

function profile(port: number, name = "Camera 1"): CameraProfile {
  return { kind: "ptzoptics", name, host, port, protocol: "visca-tcp" };
}

describe("createCameraPresets", () => {
  let camera: Awaited<ReturnType<typeof startPtzOpticsServer>>;
  let failures: PresetFailure[];
  let cameras: ReturnType<typeof createCameraClients>;
  let presets: ReturnType<typeof createCameraPresets>;

  beforeEach(async () => {
    camera = await startPtzOpticsServer();
    failures = [];
    cameras = createCameraClients((address) =>
      createPtzOpticsClient({ ...address, timeoutMs: 100 }),
    );
    presets = createCameraPresets("recallPreset", {
      cameras,
      reportFailure: (failure) => failures.push(failure),
    });
    cameras.setProfiles([profile(camera.tcpPort)]);
  });

  afterEach(async () => {
    await camera.stop();
  });

  it("recalls the preset for a key that never appeared", async () => {
    const key = recordCameraKey();
    await presets.run(key.port, settings);

    expect(camera.log().map((entry) => "raw" in entry && entry.raw)).toEqual([recallPacket]);
    expect(camera.state().lastPreset).toBe(5);
    expect(key.marks()).toEqual(["ok"]);
    expect(failures).toEqual([]);
  });

  it("sends each press to the camera of its settings", async () => {
    const second = await startPtzOpticsServer();
    cameras.setProfiles([profile(camera.tcpPort), profile(second.tcpPort, "Camera 2")]);
    await presets.run(recordCameraKey().port, settings);
    await presets.run(recordCameraKey().port, { device: "Camera 2", preset: 7 });
    const lastPresets = [camera.state().lastPreset, second.state().lastPreset];
    await second.stop();

    expect(lastPresets).toEqual([5, 7]);
  });

  it.each<[string, object, PresetFailure["error"]["kind"]]>([
    ["no settings", {}, "invalid-settings"],
    ["no device", { ...settings, device: "" }, "invalid-settings"],
    ["an invalid preset", { ...settings, preset: 90 }, "invalid-settings"],
    ["a device with no profile", { ...settings, device: "Camera 3" }, "unknown-device"],
  ])("shows the alert and sends nothing with %s", async (_case, invalid, kind) => {
    cameras.setProfiles([profile(camera.tcpPort), profile(camera.tcpPort, "Camera 2")]);
    const key = recordCameraKey();
    await presets.run(key.port, invalid);

    expect(key.marks()).toEqual(["alert"]);
    expect(failures.map(({ error }) => error.kind)).toEqual([kind]);
    expect(camera.log()).toEqual([]);
  });

  it.each(["visca-udp", "http"] as const)(
    "shows the alert and sends nothing with the protocol %s",
    async (protocol) => {
      cameras.setProfiles([{ ...profile(camera.tcpPort), protocol }]);
      const key = recordCameraKey();
      await presets.run(key.port, settings);

      expect(key.marks()).toEqual(["alert"]);
      expect(failures).toEqual([
        { command: "recallPreset", error: { kind: "unsupported-protocol", protocol }, settings },
      ]);
      expect(camera.log()).toEqual([]);
    },
  );

  it("shows the alert when the camera is stopped", async () => {
    const stopped = await startPtzOpticsServer();
    await stopped.stop();
    cameras.setProfiles([profile(stopped.tcpPort)]);
    const key = recordCameraKey();
    await presets.run(key.port, settings);

    expect(key.marks()).toEqual(["alert"]);
    expect(failures).toEqual([
      {
        command: "recallPreset",
        error: { kind: "connection-failed", reason: "ECONNREFUSED" },
        settings,
      },
    ]);
  });

  it.each<[string, string, PresetFailure["error"]]>([
    ["does not answer", "", { kind: "timeout", timeoutMs: 100 }],
    ["answers with an error", "906141ff", { kind: "not-executable" }],
  ])("shows the alert when the camera %s", async (_case, reply, error) => {
    const server = createServer((connection) => {
      connection.once("data", () => connection.write(Buffer.from(reply, "hex")));
    });
    server.listen(0, host);
    await once(server, "listening");
    cameras.setProfiles([profile(portOf(server.address()))]);
    const key = recordCameraKey();
    await presets.run(key.port, settings);
    const closed = once(server, "close");
    server.close();
    await closed;

    expect(key.marks()).toEqual(["alert"]);
    expect(failures).toEqual([{ command: "recallPreset", error, settings }]);
  });
});

function portOf(address: AddressInfo | string | null): number {
  if (address === null || typeof address === "string") {
    throw new Error("The server has no network port");
  }
  return address.port;
}
