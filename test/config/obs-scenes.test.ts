import { afterEach, beforeEach, describe, expect, it } from "bun:test";
import type { DeviceProfile } from "../../src/config/devices";
import { readObsScenes } from "../../src/config/obs-scenes";
import { createObsClient } from "../../src/devices/obs";
import { startObsServer } from "../fakes/obs-server";

const host = "127.0.0.1";
const device = "Booth OBS";
const password = "booth-password";

describe("readObsScenes", () => {
  let obs: ReturnType<typeof startObsServer>;
  let failures: string[];

  function read(requested = device, savedPassword = password, otherProfiles: DeviceProfile[] = []) {
    return readObsScenes(
      { event: "readObsScenes", device: requested },
      {
        profiles: [
          { kind: "obs", name: device, host, port: obs.port, password: savedPassword },
          ...otherProfiles,
        ],
        openObs: createObsClient,
        reportFailure: ({ kind }) => failures.push(kind),
      },
    );
  }

  beforeEach(() => {
    failures = [];
    obs = startObsServer({ scenes: ["worship", "preach"], password });
  });

  afterEach(async () => {
    await obs.stop();
  });

  it("answers with the scene names of OBS", async () => {
    expect(await read()).toEqual({
      event: "obsScenes",
      device,
      ok: true,
      scenes: ["worship", "preach"],
    });
    expect(failures).toEqual([]);
  });

  it("answers with the cause when OBS is stopped", async () => {
    await obs.stop();

    expect(await read()).toEqual({
      event: "obsScenes",
      device,
      ok: false,
      message: expect.stringContaining(`No OBS WebSocket server at ${host} port ${obs.port}.`),
    });
    expect(failures).toEqual(["connection-failed"]);
  });

  it("answers with the cause when the password is wrong", async () => {
    expect(await read(device, "wrong")).toMatchObject({
      ok: false,
      message: expect.stringContaining("OBS refused the password."),
    });
    expect(failures).toEqual(["wrong-password"]);
  });

  it("answers with the scenes of the only OBS for a stale device name", async () => {
    const mixer = { kind: "x32", name: "X32", host, port: 10023 } as const;

    expect(await read("Lobby OBS", password, [mixer])).toEqual({
      event: "obsScenes",
      device: "Lobby OBS",
      ok: true,
      scenes: ["worship", "preach"],
    });
  });

  it("answers with the cause when none of two OBS devices has the name", async () => {
    const youthObs = { kind: "obs", name: "Youth OBS", host, port: obs.port, password } as const;

    expect(await read("Lobby OBS", password, [youthObs])).toMatchObject({
      device: "Lobby OBS",
      ok: false,
      message: "The plugin has no OBS with the name Lobby OBS. Save the device again.",
    });
    expect(failures).toEqual([]);
  });
});
