import { afterEach, beforeEach, describe, expect, it } from "bun:test";
import { createX32Clients } from "../../src/actions/x32-clients";
import { describeConnection, testConnection } from "../../src/config/connection-test";
import type { DeviceProfile } from "../../src/config/devices";
import { createObsClient } from "../../src/devices/obs";
import { createPtzOpticsClient } from "../../src/devices/ptzoptics";
import { createX32Client } from "../../src/devices/x32";
import { startObsServer } from "../fakes/obs-server";
import { startPtzOpticsServer } from "../fakes/ptzoptics-server";
import { startX32Server } from "../fakes/x32-server";

const host = "127.0.0.1";
const mixerAddress = { kind: "x32", host: "192.168.1.201", port: 10023 } as const;
const cameraAddress = { kind: "ptzoptics", host: "192.168.1.88", port: 5678 } as const;
const obsAddress = { kind: "obs", host: "192.168.1.30", port: 4455 } as const;
const obsPassword = "example-password";

describe("testConnection", () => {
  let mixer: Awaited<ReturnType<typeof startX32Server>>;
  let camera: Awaited<ReturnType<typeof startPtzOpticsServer>>;
  let obs: ReturnType<typeof startObsServer>;
  let x32Clients: ReturnType<typeof createX32Clients>;

  async function run(
    device: string,
    {
      mixerPort = mixer.port,
      cameraPort = camera.tcpPort,
      protocol = "visca-tcp",
      password = obsPassword,
    }: {
      mixerPort?: number;
      cameraPort?: number;
      protocol?: "visca-tcp" | "http";
      password?: string;
    } = {},
  ) {
    const mixerProfile = { kind: "x32", name: "X32", host, port: mixerPort } as const;
    const profiles: DeviceProfile[] = [
      mixerProfile,
      { kind: "ptzoptics", name: "Camera 1", host, port: cameraPort, protocol },
      { kind: "spotify", name: "Spotify", clientId: "client" },
      { kind: "obs", name: "OBS", host, port: obs.port, password },
    ];
    x32Clients.setProfiles([mixerProfile]);
    return await testConnection(
      { event: "testConnection", device },
      { profiles, x32Clients, openCamera: createPtzOpticsClient, openObs: createObsClient },
    );
  }

  beforeEach(async () => {
    mixer = await startX32Server();
    camera = await startPtzOpticsServer();
    obs = startObsServer({ password: obsPassword });
    x32Clients = createX32Clients((profile) =>
      createX32Client({ ...profile, queryTimeoutMs: 100 }),
    );
  });

  afterEach(async () => {
    x32Clients.setProfiles([]);
    await mixer.stop();
    await camera.stop();
    await obs.stop();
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

  it("connects to OBS and sends no request", async () => {
    expect(await run("OBS")).toEqual({
      event: "connectionTested",
      device: "OBS",
      ok: true,
      message: `Connected to ${host} port ${obs.port}: OBS 30.2.2.`,
    });
    expect(obs.log()).toMatchObject([{ message: { op: 1 } }]);
  });

  it("names a refused password of OBS and does not show it", async () => {
    const reply = await run("OBS", { password: "wrong-password-text" });

    expect(reply).toEqual({
      event: "connectionTested",
      device: "OBS",
      ok: false,
      message:
        "OBS refused the password. Check the password in OBS: Tools, then WebSocket Server Settings.",
    });
  });

  it("names a stopped OBS", async () => {
    await obs.stop();

    expect(await run("OBS")).toMatchObject({
      device: "OBS",
      ok: false,
      message: expect.stringContaining(`No OBS WebSocket server at ${host} port ${obs.port}.`),
    });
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

  it.each([
    ["OBS 30.2.2", "Connected to 192.168.1.30 port 4455: OBS 30.2.2."],
    [undefined, "Connected to 192.168.1.30 port 4455."],
  ])("describes OBS with the version %p", (model, message) => {
    expect(describeConnection(obsAddress, { ok: true, model })).toBe(message);
  });

  it.each([
    [
      { kind: "wrong-password" },
      "OBS refused the password. Check the password in OBS: Tools, then WebSocket Server Settings.",
    ],
    [
      { kind: "timeout", timeoutMs: 2000 },
      "No answer from 192.168.1.30 port 4455. Check the address and that OBS runs.",
    ],
    [
      { kind: "connection-failed", reason: "close code 1006" },
      "No OBS WebSocket server at 192.168.1.30 port 4455. Start OBS, and turn on the server: Tools, then WebSocket Server Settings.",
    ],
    [
      { kind: "connection-failed", reason: "close code 4010: Unsupported RPC version" },
      "The connection to 192.168.1.30 port 4455 failed: close code 4010: Unsupported RPC version. Check the address and the network.",
    ],
    [
      { kind: "unexpected-reply", message: "hello" },
      "The connection to 192.168.1.30 port 4455 failed: unexpected-reply. Check the address and the network.",
    ],
  ] as const)("describes the OBS error %j", (error, message) => {
    expect(describeConnection(obsAddress, { ok: false, error })).toBe(message);
  });

  it("gives the cause of a failed send to the mixer", () => {
    const error = { kind: "send-failed", message: "send ENETUNREACH" } as const;

    expect(describeConnection(mixerAddress, { ok: false, error })).toBe(
      "The connection to 192.168.1.201 port 10023 failed: send ENETUNREACH. Check the address and the network.",
    );
  });
});
