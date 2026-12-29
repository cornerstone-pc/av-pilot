import { afterEach, beforeEach, describe, expect, it } from "bun:test";
import { readObsScenes } from "../../src/config/obs-scenes";
import { createObsClient } from "../../src/devices/obs";
import { startObsServer } from "../fakes/obs-server";

const host = "127.0.0.1";
const device = "Booth OBS";
const password = "booth-password";

describe("readObsScenes", () => {
  let obs: ReturnType<typeof startObsServer>;
  let failures: string[];

  function read(requested = device, savedPassword = password) {
    return readObsScenes(
      { event: "readObsScenes", device: requested },
      {
        profiles: [{ kind: "obs", name: device, host, port: obs.port, password: savedPassword }],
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

  it("answers with the cause when no OBS has the name", async () => {
    expect(await read("Lobby OBS")).toMatchObject({
      device: "Lobby OBS",
      ok: false,
      message: "The plugin has no OBS with the name Lobby OBS. Save the device again.",
    });
    expect(failures).toEqual([]);
  });
});
