import { afterEach, beforeEach, describe, expect, it } from "bun:test";
import { once } from "node:events";
import { createServer, type Socket } from "node:net";
import { createCameraClients, type CameraProfile } from "../../src/actions/camera-clients";
import { createPtzOpticsClient } from "../../src/devices/ptzoptics";
import { boundPort, startPtzOpticsServer } from "../fakes/ptzoptics-server";

const host = "127.0.0.1";
const device = "Camera 1";
const acknowledged = Buffer.from("9041ff", "hex");

function profile(port: number, changes: Partial<CameraProfile> = {}): CameraProfile {
  return { kind: "ptzoptics", name: device, host, port, protocol: "visca-tcp", ...changes };
}

describe("the last preset of createCameraClients", () => {
  let camera: Awaited<ReturnType<typeof startPtzOpticsServer>>;
  let cameras: ReturnType<typeof createCameraClients>;

  beforeEach(async () => {
    camera = await startPtzOpticsServer();
    cameras = createCameraClients((address) =>
      createPtzOpticsClient({ ...address, timeoutMs: 1000 }),
    );
    cameras.setProfiles([profile(camera.tcpPort)]);
  });

  afterEach(async () => {
    await camera.stop();
  });

  it("is unknown at the start", () => {
    expect(cameras.lastPreset(device)).toBeUndefined();
  });

  it.each(["recallPreset", "savePreset"] as const)("is the preset of a %s", async (command) => {
    expect(await cameras.send(command, { device, preset: 3 })).toEqual({ ok: true });

    expect(cameras.lastPreset(device)).toBe(3);
    expect(cameras.lastPreset("Camera 2")).toBeUndefined();
  });

  it("belongs to the only camera when the key has a stale device name", async () => {
    const stale = { device: "Old camera", preset: 3 };
    expect(await cameras.send("recallPreset", stale)).toEqual({ ok: true });

    expect(cameras.lastPreset(device)).toBe(3);
  });

  it("is the preset of a started move", async () => {
    const move = await cameras.startMove({ device, preset: 3 }, 100);

    expect(cameras.lastPreset(device)).toBe(3);
    expect(move.ok && (await move.moveEnd)).toMatchObject({ cause: "limit" });
  });

  it("is unknown after a command that fails", async () => {
    await cameras.send("recallPreset", { device, preset: 3 });
    await camera.stop();
    const result = await cameras.send("recallPreset", { device, preset: 4 });
    camera = await startPtzOpticsServer();

    expect(result.ok).toBe(false);
    expect(cameras.lastPreset(device)).toBeUndefined();
  });

  it("stays when the profiles load again with the same address", async () => {
    await cameras.send("recallPreset", { device, preset: 3 });
    cameras.setProfiles([profile(camera.tcpPort), profile(5678, { name: "Camera 2" })]);

    expect(cameras.lastPreset(device)).toBe(3);
  });

  it.each<[string, (port: number) => CameraProfile[]]>([
    ["host", (port) => [profile(port, { host: "localhost" })]],
    ["port", (port) => [profile(port + 1)]],
    ["name", (port) => [profile(port, { name: "Camera 2" })]],
  ])("is unknown after a change of the %s", async (_field, change) => {
    await cameras.send("recallPreset", { device, preset: 3 });
    cameras.setProfiles(change(camera.tcpPort));
    cameras.setProfiles([profile(camera.tcpPort)]);

    expect(cameras.lastPreset(device)).toBeUndefined();
  });

  it("is the preset of the later command when the earlier reply comes last", async () => {
    const connections: Socket[] = [];
    const server = createServer((connection) => connections.push(connection.resume()));
    server.listen(0, host);
    await once(server, "listening");
    cameras.setProfiles([profile(boundPort(server.address()))]);

    const earlierConnected = once(server, "connection");
    const earlier = cameras.send("recallPreset", { device, preset: 1 });
    await earlierConnected;
    const laterConnected = once(server, "connection");
    const later = cameras.send("recallPreset", { device, preset: 3 });
    await laterConnected;
    expect(cameras.lastPreset(device)).toBeUndefined();
    connections[1]?.write(acknowledged);
    await later;
    connections[0]?.write(acknowledged);
    await earlier;
    const closed = once(server, "close");
    server.close();
    await closed;

    expect(cameras.lastPreset(device)).toBe(3);
  });
});
