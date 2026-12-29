import { afterEach, beforeEach, describe, expect, it } from "bun:test";
import { createX32Clients } from "../../src/actions/x32-clients";
import { describeConnection, testConnection } from "../../src/config/connection-test";
import type { DeviceProfile } from "../../src/config/devices";
import { createPtzOpticsClient } from "../../src/devices/ptzoptics";
import { createX32Client } from "../../src/devices/x32";
import { startPtzOpticsServer } from "../fakes/ptzoptics-server";
import { startX32Server } from "../fakes/x32-server";

const host = "127.0.0.1";
const mixerAddress = { kind: "x32", host: "192.168.1.201", port: 10023 } as const;
const cameraAddress = { kind: "ptzoptics", host: "192.168.1.88", port: 5678 } as const;

describe("testConnection", () => {
  let mixer: Awaited<ReturnType<typeof startX32Server>>;
  let camera: Awaited<ReturnType<typeof startPtzOpticsServer>>;
  let x32Clients: ReturnType<typeof createX32Clients>;

  async function run(
    device: string,
    {
      mixerPort = mixer.port,
      cameraPort = camera.tcpPort,
      protocol = "visca-tcp",
    }: { mixerPort?: number; cameraPort?: number; protocol?: "visca-tcp" | "http" } = {},
  ) {
    const mixerProfile = { kind: "x32", name: "X32", host, port: mixerPort } as const;
    const profiles: DeviceProfile[] = [
      mixerProfile,
      { kind: "ptzoptics", name: "Camera 1", host, port: cameraPort, protocol },
      { kind: "spotify", name: "Spotify", clientId: "client" },
    ];
    x32Clients.setProfiles([mixerProfile]);
    return await testConnection(
      { event: "testConnection", device },
      { profiles, x32Clients, openCamera: createPtzOpticsClient },
    );
  }

  beforeEach(async () => {
    mixer = await startX32Server();
    camera = await startPtzOpticsServer();
    x32Clients = createX32Clients((profile) =>
      createX32Client({ ...profile, queryTimeoutMs: 100 }),
    );
  });

  afterEach(async () => {
    x32Clients.setProfiles([]);
    await mixer.stop();
    await camera.stop();
  });

  it("connects to the mixer", async () => {
    expect(await run("X32")).toEqual({
      event: "connectionTested",
      device: "X32",
      ok: true,
      message: `Connected to ${host} port ${mixer.port}: X32.`,
    });
  });

  it("gets no answer from a port with no mixer", async () => {
    const stopped = await startX32Server();
    await stopped.stop();

    expect(await run("X32", { mixerPort: stopped.port })).toMatchObject({
      device: "X32",
      ok: false,
      message: expect.stringContaining(`No answer from ${host} port ${stopped.port}.`),
    });
  });

  it("connects to the camera and leaves its state", async () => {
    const before = camera.state();

    expect(await run("Camera 1")).toEqual({
      event: "connectionTested",
      device: "Camera 1",
      ok: true,
      message: `Connected to ${host} port ${camera.tcpPort}.`,
    });
    expect(camera.state()).toEqual(before);
  });

  it("names a refused connection of the camera", async () => {
    const stopped = await startPtzOpticsServer();
    await stopped.stop();

    expect(await run("Camera 1", { cameraPort: stopped.tcpPort })).toMatchObject({
      device: "Camera 1",
      ok: false,
      message: expect.stringContaining(
        `${host} refused the connection on port ${stopped.tcpPort}.`,
      ),
    });
  });

  it("sends nothing to a camera with an unsupported protocol", async () => {
    expect(await run("Camera 1", { protocol: "http" })).toMatchObject({
      ok: false,
      message: expect.stringContaining("The plugin does not support the protocol http."),
    });
    expect(camera.log()).toEqual([]);
  });

  it.each(["Unknown", "Spotify"])(
    "answers for the device %s that it cannot test",
    async (device) => {
      expect(await run(device)).toMatchObject({ device, ok: false });
    },
  );
});

describe("describeConnection", () => {
  it.each([
    ["X32C", "Connected to 192.168.1.201 port 10023: X32C."],
    [undefined, "Connected to 192.168.1.201 port 10023."],
  ])("describes a mixer with the model %p", (model, message) => {
    expect(describeConnection(mixerAddress, { ok: true, model })).toBe(message);
  });

  it("describes a mixer that does not answer", () => {
    expect(describeConnection(mixerAddress, { ok: false, error: { kind: "timeout" } })).toBe(
      "No answer from 192.168.1.201 port 10023. Check the address, the cable, and that the PC is on the network of the mixer.",
    );
  });

  it.each([
    [
      { kind: "timeout", timeoutMs: 2000 },
      "No answer from 192.168.1.88 port 5678. Check the address and the network.",
    ],
    [
      { kind: "connection-failed", reason: "ECONNREFUSED" },
      "192.168.1.88 refused the connection on port 5678. Check the VISCA TCP port of the camera.",
    ],
    [
      { kind: "connection-failed", reason: "EHOSTUNREACH" },
      "The connection to 192.168.1.88 port 5678 failed: EHOSTUNREACH. Check the address and the network.",
    ],
    [
      { kind: "unsupported-protocol", protocol: "http" },
      "The plugin does not support the protocol http. Choose Edit, then the protocol visca-tcp.",
    ],
  ] as const)("describes the camera error %j", (error, message) => {
    expect(describeConnection(cameraAddress, { ok: false, error })).toBe(message);
  });

  it("gives the cause of a failed send to the mixer", () => {
    const error = { kind: "send-failed", message: "send ENETUNREACH" } as const;

    expect(describeConnection(mixerAddress, { ok: false, error })).toBe(
      "The connection to 192.168.1.201 port 10023 failed: send ENETUNREACH. Check the address and the network.",
    );
  });
});
